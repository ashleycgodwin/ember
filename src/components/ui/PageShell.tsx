import type { ReactNode } from "react";

interface PageShellProps {
  title?: string;
  description?: string;
  /** Tailwind max-width class; forms read better narrower than the card file */
  width?: string;
  children: ReactNode;
}

/** Consistent page width, padding and heading for every screen */
export default function PageShell({
  title,
  description,
  width = "max-w-3xl",
  children,
}: PageShellProps) {
  return (
    <div className={`mx-auto w-full ${width} px-4 py-8 sm:py-12`}>
      {title && (
        <header className="mb-6">
          <h1
            tabIndex={-1}
            data-resurrect-fallback
            className="font-typewriter text-3xl tracking-wide"
            style={{ textShadow: "0 0 24px rgba(245,158,11,0.35)" }}
          >
            {title}
          </h1>
          {description && <p className="text-muted mt-2">{description}</p>}
        </header>
      )}
      {children}
    </div>
  );
}
