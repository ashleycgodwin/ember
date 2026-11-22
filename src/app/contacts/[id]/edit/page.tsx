import PageShell from "@/components/ui/PageShell";
import ClientOnly from "@/components/ui/ClientOnly";
import EditContact from "./EditContact";

export const metadata = { title: "Edit contact · Ember" };

export default function EditContactPage() {
  return (
    <PageShell>
      <ClientOnly>
        <EditContact />
      </ClientOnly>
    </PageShell>
  );
}
