import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";
import { createConnection } from "mariadb";
import { createDatabaseClient } from "@/lib/db/client";
import { databaseOptions } from "@/lib/db/options";
import { getDashboard } from "@/lib/services/reads";
import { checkLimitedPin } from "@/lib/security/limiter";
import { saveExpense } from "@/lib/services/writes";
import { makePlan, rebuildPolicy } from "./migration/plan";
import { headers, readSource, type Sheet } from "./migration/source";
import { approvedFixture, fixtureDate, rebuildFixture, rebuildReview } from "../tests/fixtures/legacy";

process.env.DATABASE_CONNECTION_MODE = "tls";
const token = randomBytes(5).toString("hex");
const project = `tepokmania-ops-${token}`;
const restoreProject = `${project}-restore`;
const port = Number(process.env.TPK_TEST_MYSQL_PORT ?? "3317");
const testSchema = "tepokmania_oci_fixture";
if (!Number.isInteger(port) || port < 1024 || port > 65534) throw new Error("Choose an available unprivileged test port.");

const passwords = Object.fromEntries(["ROOT", "DDL", "IMPORT", "RUNTIME", "BACKUP"].map((role) => [role, randomBytes(24).toString("hex")]));
const ignored = join(await realpath("."), ".tepokmania");
await mkdir(ignored, { recursive: true });
if (await realpath(ignored) !== ignored) throw new Error("Local test directory must not use a junction.");
const directory = await mkdtemp(join(ignored, "ops-"));
const ca = join(directory, "ca.pem");
const wrongCa = join(directory, "wrong-ca.pem");
const cert = join(directory, "server.pem");
const key = join(directory, "server-key.pem");
const root = join(directory, "root-secret");

function shell(label: string, command: string, args: string[], env = process.env, input?: string | Buffer, expectedCode = 0) {
  const run = spawnSync(command, args, { env, input, maxBuffer: 8 * 1024 * 1024 });
  if (run.error || run.status !== expectedCode) {
    const detail = run.stderr?.toString()?.split(/\r?\n/).filter(Boolean).at(-1) ?? run.error?.message ?? "exit " + run.status;
    const safe = Object.values(passwords).reduce((message, password) => message.replaceAll(password, "[redacted]"), detail);
    throw new Error(`${label}: ${safe}`);
  }
  return expectedCode === 1 ? run.stderr : run.stdout;
}

function openssl(...args: string[]) {
  shell("Synthetic certificate generation", process.env.TPK_TEST_OPENSSL_BIN ?? "openssl", args);
}

function compose(name: string, bindPort: number, ...args: string[]) {
  return shell("Disposable Docker Compose step", "docker", ["compose", "-p", name, "-f", "infra/mysql/compose.production.yaml", ...args], {
    ...process.env,
    TPK_MYSQL_IMAGE: "mysql@sha256:32e5836cf9530d670b55a27114f647c7d6bca27efacb87b47f83b41e7362c378",
    TPK_BIND_IP: "127.0.0.1", TPK_DB_PORT: String(bindPort), TPK_TLS_DIR: directory, TPK_ROOT_SECRET_FILE: root,
  });
}

function mysql(name: string, sql: string | Buffer, ...args: string[]) {
  return shell("Disposable local MySQL socket", "docker", ["compose", "-p", name, "-f", "infra/mysql/compose.production.yaml",
    "exec", "-T", "mysql", "sh", "-c", 'MYSQL_PWD="$(cat /run/secrets/tepokmania_root)" exec mysql --protocol=socket -uroot "$@"', "mysql", ...args], {
    ...process.env,
    TPK_MYSQL_IMAGE: "mysql:8.4", TPK_BIND_IP: "127.0.0.1", TPK_TLS_DIR: directory, TPK_ROOT_SECRET_FILE: root,
  }, sql);
}

function url(role: "ddl" | "import" | "runtime" | "backup", host = "localhost") {
  return `mysql://tepokmania_${role}:${passwords[role.toUpperCase()]}@${host}:${port}/${testSchema}`;
}

async function expectFailure(run: () => Promise<unknown>, message: string) {
  try { await run(); } catch { return; }
  throw new Error(message);
}

async function confirmTls(host: string, certificate: string) {
  const connection = await createConnection(databaseOptions(url("runtime", host), { caPem: await readFile(certificate, "utf8") }));
  try {
    const result: { Value: string }[] = await connection.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
    if (!result[0]?.Value) throw new Error("No TLS cipher negotiated.");
  } finally {
    await connection.end();
  }
}

async function writeSyntheticCas() {
  for (const [prefix, file] of [["ca", ca], ["wrong-ca", wrongCa]]) {
    openssl("req", "-x509", "-newkey", "rsa:2048", "-sha256", "-nodes", "-days", "2",
      "-subj", "/CN=Tepokmania Synthetic " + prefix, "-keyout", join(directory, prefix + "-key.pem"), "-out", file);
  }
  const extensions = join(directory, "extensions.cnf");
  const request = join(directory, "server.csr");
  await writeFile(extensions, "subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\n");
  openssl("req", "-new", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=localhost", "-keyout", key, "-out", request);
  openssl("x509", "-req", "-in", request, "-CA", ca, "-CAkey", join(directory, "ca-key.pem"),
    "-CAcreateserial", "-out", cert, "-days", "2", "-sha256", "-extfile", extensions);
  await writeFile(root, passwords.ROOT + "\n", { mode: 0o600 });
}

let primaryAttempted = false;
let restoreAttempted = false;
try {
  await writeSyntheticCas();
  primaryAttempted = true;
  compose(project, port, "up", "-d", "--wait");
  const bootstrap = (await readFile("infra/mysql/bootstrap.sql", "utf8"))
    .replace(/\btepokmania_prod\b/g, testSchema)
    .replace(/__(DDL|IMPORT|RUNTIME|BACKUP)_PASSWORD__/g, (_, role: string) => passwords[role]);
  mysql(project, bootstrap);
  const target = `localhost:${port}/${testSchema}`;
  function verify(expectedCode: number, options: string[] = []) {
    return shell("Read-only import target check", process.execPath,
      ["--import", "tsx", "scripts/migration/verify-cli.ts", "--target", target, ...options], {
        ...process.env, MIGRATION_DATABASE_URL: url("import"), MIGRATION_DB_CA_FILE: ca,
      }, undefined, expectedCode).toString();
  }
  mysql(project, `GRANT SELECT ON ${testSchema}.* TO 'tepokmania_import'@'%';`);
  if (!verify(1).includes("Required tables missing")) throw new Error("Missing schema tables were not reported.");
  function migrate(host: string, certificate: string) {
    shell("Explicit Prisma TLS schema deployment", process.execPath,
      ["--import", "tsx", "scripts/db-deploy.ts", "--target", `${host}:${port}/${testSchema}`], {
        ...process.env, MIGRATION_DDL_DATABASE_URL: url("ddl", host), MIGRATION_DB_CA_FILE: certificate,
      });
  }
  await expectFailure(async () => migrate("localhost", wrongCa), "Prisma deployment accepted an untrusted CA.");
  await expectFailure(async () => migrate("127.0.0.1", ca), "Prisma deployment accepted the wrong hostname.");
  migrate("localhost", ca);
  if (!verify(1).includes("SELECT/INSERT privileges")) throw new Error("Missing INSERT privilege was not reported.");
  mysql(project, `REVOKE SELECT ON ${testSchema}.* FROM 'tepokmania_import'@'%';`);
  mysql(project, (await readFile("infra/mysql/runtime-grants.sql", "utf8")).replace(/\btepokmania_prod\b/g, testSchema));
  if (!verify(0).includes('"status":"empty"')) throw new Error("Expected an empty verified ledger.");
  const playerId = randomUUID();
  mysql(project, `INSERT INTO ${testSchema}.Player (id,name,normalizedName,updatedAt) VALUES ('${playerId}','Fixture','fixture',UTC_TIMESTAMP(3));`);
  if (!verify(2).includes('"status":"occupied"')) throw new Error("Existing ledger rows were not reported.");
  mysql(project, `DELETE FROM ${testSchema}.Player WHERE id = '${playerId}';`);
  await confirmTls("localhost", ca);
  await expectFailure(() => confirmTls("localhost", wrongCa), "TLS accepted an untrusted CA.");
  await expectFailure(() => confirmTls("127.0.0.1", ca), "TLS accepted the wrong server hostname.");

  const { source: fixture } = rebuildFixture();
  for (const sheet of Object.keys(headers) as Sheet[]) {
    const rows = fixture.rows.filter((row) => row.sheet === sheet).map((row) => row.cells.map(({ value }) => value));
    await writeFile(join(directory, `${sheet}.csv`), [[...headers[sheet]], ...rows].map((row) => row.join(",")).join("\r\n"));
  }
  const importedSource = await readSource({ csvDir: directory });
  const reviewed = approvedFixture(importedSource);
  const plan = makePlan(importedSource, rebuildReview(reviewed));
  const reviewFile = join(directory, "review.json");
  await writeFile(reviewFile, JSON.stringify(plan.review));
  const runImport = () => shell("Synthetic import CLI", process.execPath, [
    "--conditions=react-server", "--import", "tsx", "scripts/migration/apply-cli.ts",
    "--csv-dir", directory, "--review", reviewFile, "--approve", plan.approvalDigest, "--target", target,
  ], { ...process.env, MIGRATION_DATABASE_URL: url("import"), MIGRATION_DB_CA_FILE: ca }).toString();
  if (!runImport().includes("committed") || !runImport().includes("No rows added")) {
    throw new Error("Synthetic CLI import and replay did not return the expected results.");
  }
  if (!verify(2).includes('"status":"existing-import"') || !verify(0, ["--approve", plan.approvalDigest]).includes('"status":"matching-import"')) {
    throw new Error("Import target did not distinguish an existing ledger from a matching approval.");
  }
  const verification = mysql(project, await readFile("scripts/migration/verify-import.sql", "utf8"), "--database", testSchema, "--batch").toString();
  if (!verification.includes(plan.approvalDigest) || !verification.includes(rebuildPolicy) || !verification.includes("82000\t4500\t1\t19000") ||
      /(?:TOP_UP_RECEIPT_MISMATCH|CASH_SESSION_RECEIPT_MISMATCH|DEPOSIT_SESSION_HAS_CASH_RECEIPT)/.test(verification)) {
    throw new Error("Post-import SQL did not reconcile the approved ledger.");
  }
  const caPem = await readFile(ca, "utf8");
  process.env.DATABASE_URL = url("runtime");
  process.env.DATABASE_CA_PEM_BASE64 = Buffer.from(caPem).toString("base64");
  const probe = ["--conditions=react-server", "--import", "tsx", "scripts/db-check.ts", "--prisma", "--target"];
  const good = shell("Runtime connection check", process.execPath, [...probe, target]).toString();
  if (!good.includes("Direct MariaDB SELECT 1 passed") || !good.includes("Prisma MabarSession.findMany passed")) {
    throw new Error("Runtime check must verify the direct and Prisma connection in order.");
  }
  const wrongPassword = new URL(url("runtime"));
  wrongPassword.password = "synthetic-incorrect-password";
  const denied = shell("Direct runtime authentication check", process.execPath, [...probe, target], {
    ...process.env, DATABASE_URL: wrongPassword.toString(),
  }, undefined, 1).toString();
  if (!denied.includes("ER_ACCESS_DENIED_ERROR") || denied.includes(wrongPassword.password)) {
    throw new Error("Runtime check did not report the original authentication code safely.");
  }
  const wrongName = shell("Direct runtime hostname check", process.execPath, [...probe, `127.0.0.1:${port}/${testSchema}`], {
    ...process.env, DATABASE_URL: url("runtime", "127.0.0.1"),
  }, undefined, 1).toString();
  if (!/ERR_TLS_CERT_ALTNAME_INVALID|ER_TLS_IDENTITY_ERROR/.test(wrongName)) {
    throw new Error("Runtime check did not report the original TLS hostname error.");
  }
  shell("Runtime rejects a different target", process.execPath, ["--import", "tsx", "scripts/db-check.ts",
    "--target", `localhost:${port}/wrong_schema`], process.env, undefined, 1);
  const runtime = createDatabaseClient(databaseOptions(url("runtime"), { caPem }), 1);
  try {
    if ((await getDashboard()).balance !== 19000n) throw new Error("Unexpected imported balance.");
    await expectFailure(() => runtime.player.deleteMany(), "Runtime can delete financial data.");
    await expectFailure(() => runtime.legacyImportBatch.findMany(), "Runtime can read import manifests.");
    await checkLimitedPin("a".repeat(64), async () => false);
    await saveExpense({ key: randomUUID(), date: fixtureDate, amount: "1", category: "OPERASIONAL", description: "Uji akses runtime" });
    if ((await getDashboard()).balance !== 18999n) throw new Error("Runtime expense did not reconcile.");
  } finally {
    await runtime.$disconnect();
    const { db } = await import("@/lib/db/client");
    await db().$disconnect();
  }
  console.log("TLS, strict Prisma deploy, import CLI replay, and database grants passed.");

  const dump = shell("Least-privilege backup", "docker", ["compose", "-p", project, "-f", "infra/mysql/compose.production.yaml", "exec", "-T", "-e", "TPK_TEST_BACKUP_PASSWORD", "mysql",
    "sh", "-c",
    'MYSQL_PWD="$TPK_TEST_BACKUP_PASSWORD" exec mysqldump --host=localhost --protocol=TCP --ssl-mode=VERIFY_IDENTITY --ssl-ca=/etc/mysql/tls/ca.pem -utepokmania_backup --single-transaction --skip-lock-tables --skip-triggers --no-tablespaces --set-gtid-purged=OFF --databases "$1"', "dump", testSchema], {
    ...process.env, TPK_TEST_BACKUP_PASSWORD: passwords.BACKUP, TPK_MYSQL_IMAGE: "mysql:8.4", TPK_BIND_IP: "127.0.0.1", TPK_TLS_DIR: directory, TPK_ROOT_SECRET_FILE: root,
  });
  restoreAttempted = true;
  compose(restoreProject, port + 1, "up", "-d", "--wait");
  mysql(restoreProject, dump);
  const summary = mysql(restoreProject,
    `SELECT SUM(IF(type='IN',amount,-amount)), COUNT(*) FROM ${testSchema}.CashTransaction;`, "-N", "-B").toString().trim();
  if (summary !== "18999\t4") throw new Error("Restored ledger does not match source totals.");
  console.log("Backup restored to a separate disposable instance with matching cash and row count.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Production rehearsal failed.");
  process.exitCode = 1;
} finally {
  try {
    if (restoreAttempted) compose(restoreProject, port + 1, "down", "--volumes");
  } finally {
    if (primaryAttempted) compose(project, port, "down", "--volumes");
    if (dirname(directory) === ignored && await realpath(directory) === directory) await rm(directory, { recursive: true });
  }
}
