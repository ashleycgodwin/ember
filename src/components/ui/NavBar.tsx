"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/contacts", label: "Card File" },
  { href: "/ashes", label: "The Ashes" },
  { href: "/settings", label: "Settings" },
];

/** The nav itself. `pathname` decides which link is marked as the current page. */
function NavBarView({ pathname }: { pathname: string }) {
  return (
    <header className="border-b border-[rgba(245,158,11,0.2)] bg-[rgba(15,13,11,0.85)]">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
        <Link
          href="/contacts"
          className="font-typewriter text-2xl uppercase tracking-[0.18em]"
          style={{ textShadow: "0 0 18px rgba(245,158,11,0.4)" }}
        >
          Ember
        </Link>

        <nav aria-label="Main">
          <ul className="flex items-center gap-1 sm:gap-3">
            {LINKS.map(({ href, label }) => {
              const current = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={current ? "page" : undefined}
                    className={[
                      "block px-2 py-1.5 text-sm tracking-wide border-b-2",
                      current
                        ? "border-amber-400 font-semibold text-[#f5f0e8]"
                        : "border-transparent text-muted hover:text-[#f5f0e8]",
                    ].join(" ")}
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </header>
  );
}

/** Top navigation. The current page is underlined and announced as "current page". */
export default function NavBar() {
  return <NavBarView pathname={usePathname()} />;
}

/**
 * Shown while the real nav waits to learn the current URL (on pages like
 * /contacts/[id]). Same links, just without the "current page" highlight.
 */
export function NavBarFallback() {
  return <NavBarView pathname="" />;
}
