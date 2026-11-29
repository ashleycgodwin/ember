// @vitest-environment node
// Server-only code that touches the real Claude SDK. The SDK refuses to start in jsdom, so this
// file runs in plain Node. We never pass dangerouslyAllowBrowser.
import { afterEach, describe, expect, it, vi } from "vitest";
import fc from "fast-check";

vi.mock("server-only", () => ({}));

const sdkConstructor = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", async (orig) => ({
  ...(await orig<typeof import("@anthropic-ai/sdk")>()),
  default: sdkConstructor,
  Anthropic: sdkConstructor,
}));

import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
  AuthenticationError,
  BadRequestError,
  ConflictError,
  InternalServerError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
  UnprocessableEntityError,
} from "@anthropic-ai/sdk";
import type Anthropic from "@anthropic-ai/sdk";
import {
  DEADLINE_MS,
  createClient,
  createDeadline,
  mapClaudeError,
} from "@/lib/claude";
import { UnreadableOutputError, draftWithClaude } from "@/lib/resurrectDraft";
import type { CardFacts, Tone } from "@/types/resurrect";
import { createFakeClaude } from "./helpers/fakeClaude";

const FAKE_KEY = "test-key-not-real";
const PAIRS = new Set([
  "503 not_set_up",
  "429 busy",
  "503 busy",
  "504 timeout",
  "502 unreachable",
  "500 unexpected",
]);
const CATEGORIES = new Set([
  "billing",
  "rejected_key",
  "timeout",
  "rate_limit",
  "overload",
  "unreachable",
  "unexpected",
]);
const hdrs = (id = "req_prop") => new Headers({ "request-id": id });
const pairOf = (m: { status: number; code: string }) => `${m.status} ${m.code}`;

afterEach(() => {
  vi.useRealTimers();
  sdkConstructor.mockReset();
});

// Feature: resurrect, Property 11: Error mapping is total, and the request never carries removed parameters or hand-set auth
describe("Feature: resurrect, Property 11: error mapping is total", () => {
  const ctor = (C: unknown, status: number) =>
    new (C as new (s: number, e: object, m: string, h: Headers) => Error)(status, {}, "UPSTREAM-x", hdrs());

  it("maps one real instance of each documented class to a documented pair", () => {
    const cases: [Error, string][] = [
      [ctor(BadRequestError, 400), "500 unexpected"],
      [ctor(AuthenticationError, 401), "503 not_set_up"],
      [ctor(PermissionDeniedError, 403), "503 not_set_up"],
      [ctor(NotFoundError, 404), "500 unexpected"],
      [ctor(ConflictError, 409), "500 unexpected"],
      [ctor(UnprocessableEntityError, 422), "500 unexpected"],
      [ctor(RateLimitError, 429), "429 busy"],
      [ctor(InternalServerError, 500), "503 busy"],
      [ctor(InternalServerError, 529), "503 busy"],
      [new APIConnectionTimeoutError(), "504 timeout"],
      [new APIConnectionError({}), "502 unreachable"],
    ];
    for (const [err, expected] of cases) expect(pairOf(mapClaudeError(err))).toBe(expected);
    expect(pairOf(mapClaudeError({ status: 402 }))).toBe("503 not_set_up");
  });

  it("maps a deadline-aborted APIUserAbortError by whether the deadline expired", () => {
    vi.useFakeTimers();
    const d = createDeadline(100);
    expect(pairOf(mapClaudeError(new APIUserAbortError(), d))).toBe("500 unexpected");
    vi.advanceTimersByTime(150);
    expect(pairOf(mapClaudeError(new APIUserAbortError(), d))).toBe("504 timeout");
    expect(pairOf(mapClaudeError(ctor(RateLimitError, 429), d))).toBe("504 timeout");
    d.clear();
  });

  it("is total over any input and never echoes input text", () => {
    const text = fc.string({ maxLength: 40 });
    const input = fc.oneof(
      text,
      fc.double({ noNaN: false }),
      fc.constant(null),
      fc.constant(undefined),
      fc.array(fc.anything(), { maxLength: 4 }),
      fc.record({ status: fc.integer({ min: -1, max: 700 }), message: text }),
      fc.record({ status: fc.anything(), requestID: fc.anything() }),
      text.map((m) => new Error(`UPSTREAM-${m}`)),
      fc
        .tuple(fc.integer({ min: 400, max: 599 }), text, text)
        .map(([s, m, id]) =>
          APIError.generate(s, { error: { message: `UPSTREAM-${m}` } }, `UPSTREAM-${m}`, hdrs(`id${id.replace(/\s/g, "")}`)),
        ),
    );
    fc.assert(
      fc.property(input, fc.boolean(), (err, withDeadline) => {
        const d = withDeadline ? createDeadline(60_000) : undefined;
        try {
          const m = mapClaudeError(err, d);
          expect(PAIRS.has(pairOf(m))).toBe(true);
          expect(CATEGORIES.has(m.category)).toBe(true);
          expect(JSON.stringify(m)).not.toContain("UPSTREAM-");
          if (typeof err === "string" && err.length > 3) {
            expect(m.category).not.toContain(err);
          }
        } finally {
          d?.clear();
        }
      }),
      { numRuns: 200 },
    );
  });

  it("maps every status from -1 to 700 on a plain object to a documented pair", () => {
    fc.assert(
      fc.property(fc.integer({ min: -1, max: 700 }), (status) => {
        const m = mapClaudeError({ status });
        expect(PAIRS.has(pairOf(m))).toBe(true);
        if (status === 401 || status === 403 || status === 402) expect(pairOf(m)).toBe("503 not_set_up");
        else if (status === 429) expect(pairOf(m)).toBe("429 busy");
        else if (status >= 500 && status <= 599) expect(pairOf(m)).toBe("503 busy");
        else if (status === 408) expect(pairOf(m)).toBe("504 timeout");
        else expect(pairOf(m)).toBe("500 unexpected");
      }),
      { numRuns: 200 },
    );
  });
});

describe("Feature: resurrect, Property 11: request carries no removed parameters or hand-set auth", () => {
  const FORBIDDEN = ["temperature", "top_p", "top_k", "anthropic-version", "x-api-key", "authorization"];
  function keysDeep(v: unknown, out: string[] = []): string[] {
    if (Array.isArray(v)) v.forEach((x) => keysDeep(x, out));
    else if (v !== null && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        out.push(k.toLowerCase());
        keysDeep(x, out);
      }
    }
    return out;
  }
  const okMessage = {
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify({ subject: "A warm hello", body: "Hi there. Warm wishes." }) }],
  };
  const factsArb: fc.Arbitrary<CardFacts> = fc.record(
    { name: fc.string({ minLength: 1, maxLength: 30 }), institution: fc.string({ maxLength: 40 }), notes: fc.string({ maxLength: 80 }) },
    { requiredKeys: ["name"] },
  );
  const toneArb = fc.constantFrom<Tone>("quick_check_in", "congratulations", "sending_promise");

  it("never sends removed parameters or auth headers, across random facts and tones", async () => {
    await fc.assert(
      fc.asyncProperty(factsArb, toneArb, async (facts, tone) => {
        // CHANGED: a good draft is also fact-checked, so the fake answers by call type.
        const fake = createFakeClaude();
        fake.setDefaultDraft(okMessage);
        const create = fake.create;
        const client = fake.client;
        const d = createDeadline(DEADLINE_MS);
        try {
          await draftWithClaude(client, facts, tone, d);
        } finally {
          d.clear();
        }
        expect(create).toHaveBeenCalledTimes(2); // draft + fact check
        for (const call of create.mock.calls) {
          const keys = keysDeep(call);
          for (const bad of FORBIDDEN) expect(keys).not.toContain(bad);
          expect(keys).not.toContain("headers");
        }
      }),
      { numRuns: 100 },
    );
  });

  it("builds the client with the key only: no hand-set headers", () => {
    sdkConstructor.mockImplementation(function () {
      return {};
    });
    createClient(FAKE_KEY);
    expect(sdkConstructor).toHaveBeenCalledTimes(1);
    const opts = sdkConstructor.mock.calls[0][0] as Record<string, unknown>;
    expect(opts).not.toHaveProperty("defaultHeaders");
    expect(opts).toMatchObject({ maxRetries: 0, timeout: DEADLINE_MS });
    const keys = keysDeep(opts);
    for (const bad of FORBIDDEN) expect(keys).not.toContain(bad);
  });
});

describe("Feature: resurrect, Property 11: both attempts share one 20 second deadline", () => {
  const facts: CardFacts = { name: "Dr. Mira Okafor" };
  const unusable = { stop_reason: "end_turn", content: [{ type: "text", text: "not json" }] };

  // CHANGED (pass two): the retry threshold is now 8 seconds (a retry can need two calls), so the
  // first attempt eats 10 seconds (10 left: retry) instead of 14 (6 left under the old 5 s rule).
  it("retries when 10 seconds are left, on the same signal, and aborts at 20 seconds", async () => {
    vi.useFakeTimers();
    const start = Date.now();
    const signals: AbortSignal[] = [];
    const create = vi.fn(async (_p: unknown, opts: { signal: AbortSignal }) => {
      signals.push(opts.signal);
      if (signals.length === 1) {
        await vi.advanceTimersByTimeAsync(10_000);
        return unusable;
      }
      return new Promise((_res, rej) => {
        opts.signal.addEventListener("abort", () => rej(new APIUserAbortError()));
      });
    });
    const client = { messages: { create } } as unknown as Anthropic;
    const d = createDeadline(DEADLINE_MS);
    const settled = draftWithClaude(client, facts, "quick_check_in", d).then(
      () => "ok",
      (e: unknown) => e,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(create).toHaveBeenCalledTimes(2);
    expect(signals[1]).toBe(signals[0]);
    expect(signals[0].aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(signals[0].aborted).toBe(true);
    const result = await settled;
    expect(result).toBeInstanceOf(APIUserAbortError);
    expect(Date.now() - start).toBeLessThanOrEqual(DEADLINE_MS);
    expect(pairOf(mapClaudeError(result, d))).toBe("504 timeout");
    d.clear();
  });

  it("makes no second call when only 7 seconds are left", async () => {
    vi.useFakeTimers();
    const create = vi.fn(async () => {
      await vi.advanceTimersByTimeAsync(13_000);
      return unusable;
    });
    const client = { messages: { create } } as unknown as Anthropic;
    const d = createDeadline(DEADLINE_MS);
    await expect(draftWithClaude(client, facts, "quick_check_in", d)).rejects.toBeInstanceOf(UnreadableOutputError);
    expect(create).toHaveBeenCalledTimes(1);
    d.clear();
  });
});
