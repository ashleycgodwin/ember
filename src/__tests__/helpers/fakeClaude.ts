// Test helper, not a test file. A fake Claude client that answers by call type:
// a call whose `system` is VERIFY_SYSTEM_PROMPT is a fact check and gets the next queued
// verification reply; any other call is a draft call and gets the next queued draft reply.
// Importing this file needs `vi.mock("server-only", () => ({}))` in the test, because it
// reads VERIFY_SYSTEM_PROMPT from the server-only draft module.
import { vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { VERIFY_SYSTEM_PROMPT } from "@/lib/resurrectDraft";

export interface FakeReply {
  stop_reason: string;
  content: { type: string; text?: string }[];
}

/** A reply in the shape the SDK returns: one text block. Objects are sent as JSON text. */
export function textReply(value: unknown, stop_reason = "end_turn", extra: { type: string; text?: string }[] = []): FakeReply {
  return {
    stop_reason,
    content: [...extra, { type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }],
  };
}

/** A fact-check reply that says every listed claim is supported by the given key. */
export function verifyReply(
  claims: { claim: string; supported_by: string }[] = [],
  stop_reason = "end_turn",
): FakeReply {
  return textReply({ claims }, stop_reason);
}

export interface RecordedCall {
  params: Record<string, unknown> & { system?: string; messages: { role: string; content: string }[] };
  options: { signal: AbortSignal; maxRetries: number } & Record<string, unknown>;
  kind: "draft" | "verify";
}

export interface FakeClaude {
  client: Anthropic;
  create: ReturnType<typeof vi.fn>;
  /** Queue replies (or errors to throw) for draft calls, in order. */
  queueDraft(...replies: unknown[]): void;
  /** Queue replies (or errors to throw) for fact-check calls, in order. */
  queueVerify(...replies: unknown[]): void;
  /** Used when the verify queue is empty. Starts as `{"claims":[]}`. */
  setDefaultVerify(reply: unknown): void;
  /** Used when the draft queue is empty. Unset at first: an empty queue then fails the test. */
  setDefaultDraft(reply: unknown): void;
  calls: RecordedCall[];
  draftCalls(): RecordedCall[];
  verifyCalls(): RecordedCall[];
}

function settle(value: unknown): Promise<unknown> {
  return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
}

export function createFakeClaude(): FakeClaude {
  const draftQueue: unknown[] = [];
  const verifyQueue: unknown[] = [];
  let defaultVerify: unknown = verifyReply([]);
  let defaultDraft: unknown;
  const calls: RecordedCall[] = [];

  const create = vi.fn((params: RecordedCall["params"], options: RecordedCall["options"]) => {
    const kind = params.system === VERIFY_SYSTEM_PROMPT ? "verify" : "draft";
    calls.push({ params, options, kind });
    const queue = kind === "verify" ? verifyQueue : draftQueue;
    const fallback = kind === "verify" ? defaultVerify : defaultDraft;
    if (queue.length > 0) return settle(queue.shift());
    if (fallback === undefined) {
      return Promise.reject(new Error(`fakeClaude: no queued ${kind} reply`));
    }
    return settle(fallback);
  });

  return {
    client: { messages: { create } } as unknown as Anthropic,
    create,
    queueDraft: (...r) => void draftQueue.push(...r),
    queueVerify: (...r) => void verifyQueue.push(...r),
    setDefaultVerify: (r) => {
      defaultVerify = r;
    },
    setDefaultDraft: (r) => {
      defaultDraft = r;
    },
    calls,
    draftCalls: () => calls.filter((c) => c.kind === "draft"),
    verifyCalls: () => calls.filter((c) => c.kind === "verify"),
  };
}
