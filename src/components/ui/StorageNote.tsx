/** A quiet reminder that contacts live only in this browser */
export default function StorageNote({ className = "" }: { className?: string }) {
  return (
    <p className={`text-faint text-sm ${className}`.trim()}>
      Your cards are saved privately in this browser. They won&apos;t appear on another device or
      browser.
    </p>
  );
}
