import { APageBody, AScreenHeader } from "@/components/a";
import { ShieldOpenPanel } from "@/components/shield/shield-open-panel";

export default async function ShieldOpenPage({
  searchParams,
}: {
  searchParams: Promise<{ authvault?: string }>;
}) {
  const params = await searchParams;
  return (
    <div data-constitution="" className="flex min-h-full flex-col">
      <AScreenHeader
        kicker="AUTHORITY SHIELD"
        title="Ouvrir un conteneur"
        description="Association .authvault, ouverture par double-clic, vérification d’intégrité et gestion des copies temporaires."
      />
      <APageBody>
        <ShieldOpenPanel initialPath={params.authvault} />
      </APageBody>
    </div>
  );
}
