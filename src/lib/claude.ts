import "server-only";

/** The ONE place the model is chosen. A one-line change. No environment override,
 *  because thinking settings differ per model (see MODEL_SETTINGS). */
export const DRAFT_MODEL = "claude-haiku-5-5" as const;

type ThinkingSetting = { type: "disabled" } | { type: "between_tools" };

export const MODEL_SETTINGS: Record<
  string,
  { thinking: ThinkingSetting; effort: "low" }
> = {
  "claude-haiku-5-5": { thinking: { type: "disabled" }, effort: "low" },
  // Documented upgrade path. Sonnet 5.5 REJECTS "disabled" with a 400, so it needs this instead.
  "claude-sonnet-5-5": { thinking: { type: "between_tools" }, effort: "low" },
};

/** One shared countdown for the whole request, in milliseconds. */
export const DEADLINE_MS = 20_000;

export interface Deadline {
  signal: AbortSignal;
  remainingMs(): number;
  expired(): boolean;
  clear(): void;
}

/** A single countdown. `signal` aborts when it runs out. Call `clear()` in a `finally`. */
export function createDeadline(ms: number): Deadline {
  const controller = new AbortController();
  const endsAt = Date.now() + ms;
  let timer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
    timer = null;
    controller.abort();
  }, ms);

  return {
    signal: controller.signal,
    remainingMs: () => Math.max(0, endsAt - Date.now()),
    expired: () => controller.signal.aborted || Date.now() >= endsAt,
    clear: () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}

/** Server-only key. Read at call time (never at module load). Never a NEXT_PUBLIC_ variable. */
export function getApiKey(): string | null {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  return key ? key : null;
}

/** True only when DEMO_MODE is exactly "true". Read at call time. */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "true";
}
