import { AppShell } from "@/components/AppShell";
import { DniConsultationWizard } from "@/components/DniConsultationWizard";
import { SetupBanner } from "@/components/SetupBanner";
import { checkDatabaseHealth } from "@/lib/db";
import { listProviderStatuses } from "@/services/providers/registry";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [dbHealth, providers] = await Promise.all([
    checkDatabaseHealth(),
    Promise.resolve(listProviderStatuses()),
  ]);

  return (
    <AppShell activePath="/">
      <div className="max-w-4xl mx-auto space-y-6">
        <SetupBanner dbHealth={dbHealth} />
        <DniConsultationWizard providers={providers} />
      </div>
    </AppShell>
  );
}
