import PageShell from "@/components/ui/PageShell";
import ClientOnly from "@/components/ui/ClientOnly";
import SampleSeeder from "@/components/samples/SampleSeeder";
import AshesList from "@/components/ashes/AshesList";

export const metadata = { title: "The Ashes · Ember" };

export default function AshesPage() {
  return (
    <PageShell
      title="The Ashes"
      description="Connections that have gone quiet rest here. Any of them can be rekindled."
    >
      <ClientOnly>
        <SampleSeeder />
        <AshesList />
      </ClientOnly>
    </PageShell>
  );
}
