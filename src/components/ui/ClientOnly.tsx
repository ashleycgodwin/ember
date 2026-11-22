"use client";

import type { ReactNode } from "react";
import { useIsClient } from "@/hooks/useIsClient";

interface ClientOnlyProps {
  children: ReactNode;
  fallback?: ReactNode;
}

/**
 * Holds back anything that depends on localStorage or today's date until the
 * page is running in the browser. (Next.js 16 won't pre-build pages that read
 * the current time, and the server has no localStorage anyway.)
 */
export default function ClientOnly({ children, fallback }: ClientOnlyProps) {
  const isClient = useIsClient();
  if (isClient) return <>{children}</>;
  return (
    <>
      {fallback ?? (
        <p role="status" className="text-muted py-12 text-center">
          Warming up the card file…
        </p>
      )}
    </>
  );
}
