import { mutation } from "@/lib/security/request";
import { saveMabar } from "@/lib/services/writes";
import { mabarSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const POST = mutation(mabarSchema, saveMabar);
