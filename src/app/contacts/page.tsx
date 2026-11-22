import PageShell from "@/components/ui/PageShell";
import ClientOnly from "@/components/ui/ClientOnly";
import CardFile from "@/components/card/CardFile";

export const metadata = { title: "Card File · Ember" };

export default function ContactsPage() {
  return (
    <PageShell
      title="Card File"
      description="Every connection starts with a spark. Ember keeps it lit."
      width="max-w-4xl"
    >
      <ClientOnly>
        <CardFile />
      </ClientOnly>
    </PageShell>
  );
}
