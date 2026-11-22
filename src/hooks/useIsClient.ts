"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * False on the server and during hydration, true once the page is running in
 * the browser. Anything that reads today's date or localStorage waits for this,
 * because Next.js 16 refuses to pre-build pages that read the current time.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}
