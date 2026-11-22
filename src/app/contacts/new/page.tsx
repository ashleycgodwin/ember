import PageShell from "@/components/ui/PageShell";
import ClientOnly from "@/components/ui/ClientOnly";
import NewContact from "./NewContact";

export const metadata = { title: "Add contact · Ember" };

export default function NewContactPage() {
  return (
    <PageShell title="Add a contact" description="Capture the spark while it's fresh.">
      <ClientOnly>
        <NewContact />
      </ClientOnly>
    </PageShell>
  );
}
