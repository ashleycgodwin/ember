import type {
  CardFacts,
  Draft,
  ErrorCode,
  ResurrectRequest,
  Tone,
} from "@/types/resurrect";

/** Client-side wait limit. The server stops at 20 s; this is the backstop. */
export const CLIENT_TIMEOUT_MS = 25_000;

export type RequestDraftResult =
  | { ok: true; draft: Draft; source: "ai" | "example" }
  | { ok: false; code: ErrorCode };

const KNOWN_CODES: readonly ErrorCode[] = [
  "bad_request",
  "request_too_large",
  "not_set_up",
  "busy",
  "timeout",
  "unreachable",
  "unreadable_result",
  "unexpected",
  "method_not_allowed",
];

const UNREACHABLE: RequestDraftResult = { ok: false, code: "unreachable" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toErrorCode(value: unknown): ErrorCode {
  return typeof value === "string" && (KNOWN_CODES as readonly string[]).includes(value)
    ? (value as ErrorCode)
    : "unexpected";
}

/**
 * Asks the server for a draft. Never throws. Any trouble reaching the server,
 * reading its reply, a caller abort, or the 25-second wait limit gives
 * `{ ok: false, code: "unreachable" }`.
 */
export async function requestDraft(
  facts: CardFacts,
  tone: Tone,
  signal?: AbortSignal,
): Promise<RequestDraftResult> {
  const controller = new AbortController();
  const onCallerAbort = () => controller.abort();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    if (signal?.aborted) return UNREACHABLE;
    signal?.addEventListener("abort", onCallerAbort, { once: true });
    timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);

    const payload: ResurrectRequest = { facts, tone };
    const response = await fetch("/api/resurrect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      return UNREACHABLE;
    }
    if (!isRecord(json)) return UNREACHABLE;

    if (!response.ok) {
      const err = json.error;
      return { ok: false, code: toErrorCode(isRecord(err) ? err.code : undefined) };
    }

    const { draft, source } = json;
    if (
      !isRecord(draft) ||
      typeof draft.subject !== "string" ||
      typeof draft.body !== "string" ||
      (source !== "ai" && source !== "example")
    ) {
      return UNREACHABLE;
    }
    return { ok: true, draft: { subject: draft.subject, body: draft.body }, source };
  } catch {
    return UNREACHABLE;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    signal?.removeEventListener("abort", onCallerAbort);
  }
}
