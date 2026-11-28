// @vitest-environment node
// This file tests server-only code that builds the real Claude SDK client. The SDK refuses to
// start in a browser-like (jsdom) environment, which protects keys from leaking, so these tests
// run in plain Node, the same as the real route. We never pass dangerouslyAllowBrowser.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import Anthropic, {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIUserAbortError,
  AuthenticationError,
  BadRequestError,
  InternalServerError,
  PermissionDeniedError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import { DEADLINE_MS, createClient, createDeadline, mapClaudeError } from "@/lib/claude";

const h = new Headers({ "request-id": "req_test" });
const api = (C: new (...a: never[]) => Error, status: number) =>
  new (C as unknown as new (s: number, e: object, m: string, h: Headers) => Error)(
    status,
    {},
    "secret upstream text",
    h,
  );

describe("createClient", () => {
  it("sets no retries and the shared timeout", () => {
    const c = createClient("test-key-not-real");
    expect(c).toBeInstanceOf(Anthropic);
    expect(c.maxRetries).toBe(0);
    expect(c.timeout).toBe(DEADLINE_MS);
  });
});

describe("mapClaudeError", () => {
  it("maps SDK classes", () => {
    expect(mapClaudeError(api(AuthenticationError, 401))).toMatchObject({ status: 503, code: "not_set_up" });
    expect(mapClaudeError(api(PermissionDeniedError, 403))).toMatchObject({ status: 503, code: "not_set_up" });
    expect(mapClaudeError(api(RateLimitError, 429))).toMatchObject({ status: 429, code: "busy" });
    expect(mapClaudeError(api(InternalServerError, 529))).toMatchObject({ status: 503, code: "busy" });
    expect(mapClaudeError(api(BadRequestError, 400))).toMatchObject({ status: 500, code: "unexpected" });
    expect(mapClaudeError(new APIConnectionError({}))).toMatchObject({ status: 502, code: "unreachable" });
    expect(mapClaudeError(new APIConnectionTimeoutError())).toMatchObject({ status: 504, code: "timeout" });
  });
  it("maps plain objects by status and never throws on odd input", () => {
    expect(mapClaudeError({ status: 402 })).toMatchObject({ status: 503, code: "not_set_up" });
    expect(mapClaudeError({ status: 408 })).toMatchObject({ status: 504, code: "timeout" });
    expect(mapClaudeError({ status: 503 })).toMatchObject({ status: 503, code: "busy" });
    for (const v of [null, undefined, "boom", 42, {}, { status: "x" }]) {
      expect(mapClaudeError(v)).toMatchObject({ status: 500, code: "unexpected" });
    }
  });
  it("treats an expired deadline as a timeout and other aborts as unexpected", () => {
    vi.useFakeTimers();
    const d = createDeadline(10);
    expect(mapClaudeError(new APIUserAbortError(), d).code).toBe("unexpected");
    vi.advanceTimersByTime(20);
    expect(mapClaudeError(new APIUserAbortError(), d)).toMatchObject({ status: 504, code: "timeout" });
    d.clear();
    vi.useRealTimers();
  });
  it("includes the request id but never upstream text", () => {
    const m = mapClaudeError(api(RateLimitError, 429));
    expect(JSON.stringify(m)).not.toContain("secret upstream text");
    expect(m.requestId).toBeDefined();
  });
});
