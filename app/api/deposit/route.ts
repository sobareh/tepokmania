import { mutation } from "@/lib/security/request";
import { saveDeposit } from "@/lib/services/writes";
import { depositSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const POST = mutation(depositSchema, saveDeposit);
