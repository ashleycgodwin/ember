"use client";

import { useSyncExternalStore } from "react";
import {
  thresholdsStore,
  updateThresholds,
  resetThresholds,
} from "@/lib/thresholdStore";

/** The one place components read "goes cold" days from. Falls back to defaults. */
export function useThresholds() {
  const config = useSyncExternalStore(
    thresholdsStore.subscribe,
    thresholdsStore.getSnapshot,
    thresholdsStore.getServerSnapshot
  );

  return { config, update: updateThresholds, reset: resetThresholds };
}
