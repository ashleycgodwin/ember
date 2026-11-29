/** A small "Sample" tag shown on demo cards */
export default function SampleBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block rounded-full border border-dashed border-stone-500 bg-stone-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-stone-700 ${className}`.trim()}
    >
      Sample
    </span>
  );
}
