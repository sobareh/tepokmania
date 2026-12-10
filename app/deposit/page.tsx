import { LockedPage } from "@/components/tepokmania/admin-pin";
import { DepositForm } from "@/components/tepokmania/deposit-form";
import { PageHeading } from "@/components/tepokmania/sections";
import { todayJakarta } from "@/lib/format";
import { hasGrant } from "@/lib/security/request";
import { getActivePlayers } from "@/lib/services/reads";

export const dynamic = "force-dynamic";
export const metadata = { title: "Top-up deposit" };

export default async function Deposit() {
  const unlocked = await hasGrant();
  return (
    <>
      <PageHeading title="Top-up deposit" description="Catat deposit masuk untuk pemain yang sudah ada atau pemain baru." />
      {unlocked ? <DepositForm players={await getActivePlayers()} today={todayJakarta()} /> : <LockedPage />}
    </>
  );
}
