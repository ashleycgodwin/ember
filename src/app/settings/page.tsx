import PageShell from "@/components/ui/PageShell";
import ClientOnly from "@/components/ui/ClientOnly";
import SettingsForm from "@/components/settings/SettingsForm";

export const metadata = { title: "Settings · Ember" };

export default function SettingsPage() {
  return (
    <PageShell
      title="Settings"
      description="Tune how often Ember nudges you to stay in touch."
    >
      <ClientOnly>
        <SettingsForm />
      </ClientOnly>
    </PageShell>
  );
}
