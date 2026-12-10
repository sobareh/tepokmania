import { ImportBlocked } from "./errors";
import { makePlan, reviewSchema } from "./plan";
import { readBounded, readSource } from "./source";

export const sourceOptions = {
  xlsx: { type: "string" },
  "csv-dir": { type: "string" },
  review: { type: "string" },
} as const;

export async function readPlan(values: { xlsx?: string; "csv-dir"?: string; review?: string }) {
  if (!!values.xlsx === !!values["csv-dir"]) throw new ImportBlocked("Provide exactly one of --xlsx and --csv-dir.");
  const source = await readSource(values.xlsx ? { xlsx: values.xlsx } : { csvDir: values["csv-dir"]! });
  let review: unknown = {};
  if (values.review) {
    try {
      review = JSON.parse((await readBounded(values.review)).toString("utf8"));
    } catch {
      throw new ImportBlocked("Review JSON could not be read.");
    }
  }
  const parsed = reviewSchema.safeParse(review);
  if (!parsed.success) throw new ImportBlocked("Review JSON does not conform to the documented format.");
  return { source, plan: makePlan(source, parsed.data) };
}

export function safeImportMessage(error: unknown) {
  if (error instanceof ImportBlocked) return error.message;
  if (error instanceof Error && /^(Invalid header in |Missing sheet |Unexpected extra data in |Invalid CSV in |Sheet exceeds )/.test(error.message)) {
    return error.message;
  }
  return undefined;
}
