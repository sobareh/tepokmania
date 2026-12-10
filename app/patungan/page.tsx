import { LockedPage } from "@/components/tepokmania/admin-pin";
import { MabarForm } from "@/components/tepokmania/mabar-form";
import { PageHeading } from "@/components/tepokmania/sections";
import { todayJakarta } from "@/lib/format";
import { hasGrant } from "@/lib/security/request";
import { getActivePlayers } from "@/lib/services/reads";
import { getTariff } from "@/lib/services/writes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Catat mabar" };

export default async function Patungan() {
  const unlocked = await hasGrant();
  const [players, tariff] = unlocked ? await Promise.all([getActivePlayers(), getTariff()]) : [[], 0];
  return (
    <>
      <PageHeading title="Catat patungan mabar" description="Atur pemakaian kok dan kontribusi setiap pemain." />
      {unlocked ? <MabarForm today={todayJakarta()} players={players} initialTariff={tariff} /> : <LockedPage />}
    </>
  );
}
