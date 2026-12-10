import { db } from "@/lib/db/client";
import { todayJakarta } from "@/lib/format";
import { saveDeposit, saveExpense, saveMabar } from "@/lib/services/writes";
import { localDatabaseUrl } from "./local-database.mjs";
import { loadEnvironment } from "./environment.mjs";

loadEnvironment("development");
localDatabaseUrl(process.env.DATABASE_URL);
const client = db();
const fixture = (suffix: string) => `22000000-0000-4000-8000-${suffix.padStart(12, "0")}`;

try {
  const marker = await client.idempotencyRecord.findUnique({ where: { key: fixture("1") } });
  const deposit = marker ? await client.depositTransaction.findUniqueOrThrow({ where: { idempotencyKey: fixture("1") } }) : null;
  const date = deposit?.transactionDate.toISOString().slice(0, 10) ?? todayJakarta();
  const topUp = await saveDeposit({ key: fixture("1"), date, amount: "100000", player: { kind: "new", name: "Pemain Contoh A" } });
  const player = await client.depositTransaction.findUniqueOrThrow({ where: { id: topUp.result.id } });
  await saveMabar({ key: fixture("2"), date, displayedTariff: 4500, method: "DEPOSIT", players: [{ id: player.playerId, quantity: 3 }] });
  await saveMabar({ key: fixture("3"), date, displayedTariff: 4500, method: "CASH", players: [{ id: player.playerId, quantity: 2 }] });
  await saveExpense({ key: fixture("4"), date, amount: "90000", category: "SHUTTLECOCK", description: "Pembelian kok contoh" });

  const secondId = fixture("5");
  await client.player.upsert({
    where: { id: secondId }, update: {},
    create: { id: secondId, name: "Pemain Contoh B", normalizedName: "pemain contoh b" },
  });
  await saveMabar({ key: fixture("6"), date, displayedTariff: 4500, method: "DEPOSIT", players: [{ id: secondId, quantity: 1 }] });
  console.log("Fixture lokal tersedia.");
} finally {
  await client.$disconnect();
}
