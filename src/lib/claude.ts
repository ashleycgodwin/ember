import "server-only";
import Anthropic, {
  APIConnectionError,
  APIConnectionTimeoutError,
  AuthenticationError,
  InternalServerError,
  PermissionDeniedError,
  RateLimitError,
  RequestTimeoutError,
} from "@anthropic-ai/sdk";
import type { ErrorCode } from "@/types/resurrect";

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

/** One client, no automatic retries (we do our own single retry inside one deadline),
 *  and the SDK's own timeout set to the shared deadline. Auth and version headers are
 *  set by the SDK from `apiKey`; we never set them by hand. */
export function createClient(apiKey: string): Anthropic {
  return new Anthropic({ apiKey, maxRetries: 0, timeout: DEADLINE_MS });
}

export interface MappedError {
  status: number;
  code: ErrorCode;
  /** Short fixed label, safe to log. Never contains upstream text. */
  category: string;
  requestId?: string;
}

function pick(status: number, code: ErrorCode, category: string): MappedError {
  return { status, code, category };
}

function mapByStatus(status: number): MappedError | null {
  if (status === 402) return pick(503, "not_set_up", "billing");
  if (status === 401 || status === 403) return pick(503, "not_set_up", "rejected_key");
  if (status === 408) return pick(504, "timeout", "timeout");
  if (status === 429) return pick(429, "busy", "rate_limit");
  if (status >= 500 && status <= 599) return pick(503, "busy", "overload");
  return null;
}

/** Turns anything thrown during a Claude call into one fixed (status, code) pair.
 *  Total: never throws, never returns upstream message text. Order: deadline, class, numeric status. */
export function mapClaudeError(err: unknown, deadline?: Deadline): MappedError {
  try {
    let mapped: MappedError | null = null;

    if (deadline?.expired()) {
      mapped = pick(504, "timeout", "timeout");
    } else if (err instanceof APIConnectionTimeoutError || err instanceof RequestTimeoutError) {
      mapped = pick(504, "timeout", "timeout");
    } else if (err instanceof AuthenticationError || err instanceof PermissionDeniedError) {
      mapped = pick(503, "not_set_up", "rejected_key");
    } else if (err instanceof RateLimitError) {
      mapped = pick(429, "busy", "rate_limit");
    } else if (err instanceof InternalServerError) {
      // Status 402 is checked by number below for non-class errors; 5xx (incl. 529) lands here.
      mapped = pick(503, "busy", "overload");
    } else if (err instanceof APIConnectionError) {
      mapped = pick(502, "unreachable", "unreachable");
    } else if (typeof err === "object" && err !== null) {
      const status = (err as { status?: unknown }).status;
      if (typeof status === "number") mapped = mapByStatus(status);
    }

    const result = mapped ?? pick(500, "unexpected", "unexpected");

    if (typeof err === "object" && err !== null) {
      const id = (err as { requestID?: unknown }).requestID;
      if (typeof id === "string" && id.length > 0 && id.length <= 200) result.requestId = id;
    }
    return result;
  } catch {
    return pick(500, "unexpected", "unexpected");
  }
}
