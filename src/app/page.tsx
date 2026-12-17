import { AppShell } from "@/components/AppShell";
import { PersonalImportWorkspace } from "@/components/PersonalImportWorkspace";
import { SetupBanner } from "@/components/SetupBanner";
import { checkDatabaseHealth } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const dbHealth = await checkDatabaseHealth();

  return (
    <AppShell activePath="/">
      <div className="max-w-4xl mx-auto space-y-6">
        <SetupBanner dbHealth={dbHealth} />
        <PersonalImportWorkspace />
      </div>
    </AppShell>
  );
}
