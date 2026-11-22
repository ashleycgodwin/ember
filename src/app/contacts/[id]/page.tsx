import PageShell from "@/components/ui/PageShell";
import ClientOnly from "@/components/ui/ClientOnly";
import ContactView from "./ContactView";

export const metadata = { title: "Contact · Ember" };

export default function ContactPage() {
  return (
    <PageShell>
      <ClientOnly>
        <ContactView />
      </ClientOnly>
    </PageShell>
  );
}
