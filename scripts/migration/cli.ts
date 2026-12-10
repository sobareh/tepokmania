import { parseArgs } from "node:util";
import { readPlan, safeImportMessage, sourceOptions } from "./input";
import { writeReport } from "./report";

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "dry-run") args.shift();
  const { values } = parseArgs({ args, options: { ...sourceOptions, out: { type: "string" } } });
  const { source, plan } = await readPlan(values);
  const report = await writeReport(source, plan, values.out);
  const blocks = plan.findings.filter(({ level }) => level === "blocking").length;
  console.log(`Dry-run: ${source.rows.length} rows; ${blocks} blocking findings.`);
  console.log(`Report: ${report}`);
  console.log(`Reconciliation digest: ${plan.reconciliation.digest}`);
  if (plan.ready) console.log(`Approval digest: ${plan.approvalDigest}`);
  else process.exitCode = 2;
}

main().catch((error: unknown) => {
  console.error(safeImportMessage(error) ?? "Dry-run failed. Check the workbook or CSV files, review JSON and report path.");
  process.exitCode = 1;
});
