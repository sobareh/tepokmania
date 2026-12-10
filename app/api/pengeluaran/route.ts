import { mutation } from "@/lib/security/request";
import { saveExpense } from "@/lib/services/writes";
import { expenseSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const POST = mutation(expenseSchema, saveExpense);
