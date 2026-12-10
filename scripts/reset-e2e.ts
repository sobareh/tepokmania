import { db } from "@/lib/db/client";
import { assertLoopbackTestDatabase } from "./local-database.mjs";

assertLoopbackTestDatabase(process.env.DATABASE_URL, "tepokmania_e2e");
const client = db();
try {
  await client.$transaction([
    client.cashTransaction.deleteMany(), client.mabarDetail.deleteMany(), client.mabarSession.deleteMany(),
    client.depositTransaction.deleteMany(), client.player.deleteMany(), client.auditLog.deleteMany(),
    client.idempotencyRecord.deleteMany(), client.pinRateLimit.deleteMany(),
    client.setting.update({ where: { key: "price_per_shuttle" }, data: { value: 4500n } }),
  ]);
} finally {
  await client.$disconnect();
}
