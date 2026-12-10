import { LockedPage } from "@/components/tepokmania/admin-pin";
import { ExpenseForm } from "@/components/tepokmania/expense-form";
import { PageHeading } from "@/components/tepokmania/sections";
import { todayJakarta } from "@/lib/format";
import { hasGrant } from "@/lib/security/request";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pembelian kok" };

export default async function Pengeluaran() {
  const unlocked = await hasGrant();
  return (
    <>
      <PageHeading title="Pembelian kok" description="Catat pembelian kok dan pengeluaran kas klub lainnya." />
      {unlocked ? <ExpenseForm today={todayJakarta()} /> : <LockedPage />}
    </>
  );
}
