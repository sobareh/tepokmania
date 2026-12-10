import { parseArgs } from "node:util";
import { databaseConnectionMode } from "@/lib/db/options";
import { loadEnvironment } from "./environment.mjs";
import { confirmedTarget, DatabaseCommandError, databaseErrorMessage, withVerifiedDatabase } from "./db-connection";

async function main() {
  const { values } = parseArgs({ options: { target: { type: "string" }, prisma: { type: "boolean" } } });
  loadEnvironment("production");
  const target = confirmedTarget(process.env.DATABASE_URL, values.target, "DATABASE_URL");
  await withVerifiedDatabase(target, { caBase64: process.env.DATABASE_CA_PEM_BASE64 }, async (connection) => {
    const [row] = await connection.query<{ ok: number | bigint }[]>("SELECT 1 AS ok");
    if (Number(row?.ok) !== 1) throw new DatabaseCommandError("Direct MariaDB SELECT 1 returned an unexpected result.");
  });
  const mode = databaseConnectionMode(target) === "local" ? "local loopback" : "verified TLS";
  console.log(`Direct MariaDB SELECT 1 passed (${mode}).`);

  if (values.prisma) {
    const { db } = await import("@/lib/db/client");
    const client = db();
    try {
      const [row] = await client.$queryRaw<{ ok: number | bigint }[]>`SELECT 1 AS ok`;
      if (Number(row?.ok) !== 1) throw new DatabaseCommandError("Prisma SELECT 1 returned an unexpected result.");
      console.log("Prisma SELECT 1 passed.");
      await client.mabarSession.findMany({ take: 1, select: { id: true } });
      console.log("Prisma MabarSession.findMany passed.");
    } finally {
      await client.$disconnect();
    }
  }
}

main().catch((error: unknown) => {
  console.error(databaseErrorMessage(error));
  process.exitCode = 1;
});
