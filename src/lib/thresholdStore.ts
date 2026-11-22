import type { ThresholdConfig } from "@/types/settings";
import {
  DEFAULT_THRESHOLDS,
  isValidThresholdDays,
} from "@/lib/thresholds";
import { createLocalStore } from "@/lib/localStore";

export const THRESHOLDS_KEY = "ember_thresholds";

/**
 * Starts from the defaults and applies any saved values that are valid.
 * New role types added later automatically get their default.
 */
function parseThresholds(raw: unknown): ThresholdConfig {
  const result: ThresholdConfig = { ...DEFAULT_THRESHOLDS };
  if (typeof raw === "object" && raw !== null) {
    const saved = raw as Record<string, unknown>;
    for (const key of Object.keys(DEFAULT_THRESHOLDS) as Array<
      keyof ThresholdConfig
    >) {
      const value = saved[key];
      if (typeof value === "number" && isValidThresholdDays(value)) {
        result[key] = value;
      }
    }
  }
  return result;
}

export const thresholdsStore = createLocalStore<ThresholdConfig>(
  THRESHOLDS_KEY,
  parseThresholds,
  DEFAULT_THRESHOLDS
);

export function loadThresholds(): ThresholdConfig {
  return thresholdsStore.getSnapshot();
}

export function updateThresholds(patch: Partial<ThresholdConfig>): ThresholdConfig {
  const next = { ...loadThresholds(), ...patch };
  thresholdsStore.set(next);
  return next;
}

export function resetThresholds(): ThresholdConfig {
  const next = { ...DEFAULT_THRESHOLDS };
  thresholdsStore.set(next);
  return next;
}
