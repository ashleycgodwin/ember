// @vitest-environment node
// Route tests with the Claude SDK mocked (real error classes kept). Plain Node, as in production.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  AuthenticationError,
  InternalServerError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import { POST } from "@/app/api/resurrect/route";

const FAKE_KEY = "test-key-not-real";
const FRAGMENT = "UPSTREAM-FRAGMENT-xyz";
const REQUEST_ID = "req_route_errors_1";
const FACT_NAME = "Dr. Mira Okafor";
const headers = new Headers({ "request-id": REQUEST_ID });

function req(): Request {
  return new Request("http://localhost/api/resurrect", {
    method: "POST",
    body: JSON.stringify({ tone: "quick_check_in", facts: { name: FACT_NAME, notes: "Met at a physics workshop" } }),
  });
}

function useCreate(create: ReturnType<typeof vi.fn>) {
  sdkConstructor.mockImplementation(function () {
    return { messages: { create } };
  });
}

let errorSpy: ReturnType<typeof vi.spyOn>;
let warnSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  sdkConstructor.mockReset();
  vi.stubEnv("DEMO_MODE", undefined as unknown as string);
  vi.stubEnv("ANTHROPIC_API_KEY", FAKE_KEY);
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  errorSpy.mockRestore();
  warnSpy.mockRestore();
});

async function expectCleanError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  const text = await res.text();
  const body = JSON.parse(text);
  expect(Object.keys(body)).toEqual(["error"]);
  expect(Object.keys(body.error).sort()).toEqual(["code", "message"]);
  expect(body.error.code).toBe(code);
  expect(typeof body.error.message).toBe("string");
  expect(text).not.toContain(FAKE_KEY);
  expect(text).not.toContain("ANTHROPIC_API_KEY");
  expect(text).not.toContain(FRAGMENT);
  expect(text).not.toContain(REQUEST_ID);
  expect(text).not.toContain("Error:");
  expect(text).not.toMatch(/\bat\s+\S+\s+\(.*:\d+:\d+\)/);
  expect(text).not.toMatch(/node_modules|\.ts:\d+/);
}

function expectCleanLog(category: RegExp, status: number) {
  const calls = [...errorSpy.mock.calls, ...warnSpy.mock.calls];
  expect(calls).toHaveLength(1);
  expect(calls[0]).toHaveLength(1);
  const line = String(calls[0][0]);
  expect(line).toMatch(new RegExp(`^resurrect: ${category.source} ${status}( \\S+)?$`));
  expect(line).not.toContain(FAKE_KEY);
  expect(line).not.toContain(FACT_NAME);
  expect(line).not.toContain("physics");
  expect(line).not.toContain(FRAGMENT);
}

describe("resurrect route: each failure category", () => {
  it("rejected key -> 503 not_set_up", async () => {
    useCreate(vi.fn().mockRejectedValue(new AuthenticationError(401, undefined, FRAGMENT, headers)));
    await expectCleanError(await POST(req()), 503, "not_set_up");
    expectCleanLog(/rejected_key/, 503);
    expect(String(errorSpy.mock.calls[0][0])).toContain(REQUEST_ID);
  });

  it("rate limit -> 429 busy", async () => {
    useCreate(vi.fn().mockRejectedValue(new RateLimitError(429, undefined, FRAGMENT, headers)));
    await expectCleanError(await POST(req()), 429, "busy");
    expectCleanLog(/rate_limit/, 429);
  });

  it("overload (529) -> 503 busy", async () => {
    useCreate(vi.fn().mockRejectedValue(new InternalServerError(529, undefined, FRAGMENT, headers)));
    await expectCleanError(await POST(req()), 503, "busy");
    expectCleanLog(/overload/, 503);
  });

  it("network failure -> 502 unreachable", async () => {
    useCreate(vi.fn().mockRejectedValue(new APIConnectionError({ message: FRAGMENT, cause: new Error(FRAGMENT) })));
    await expectCleanError(await POST(req()), 502, "unreachable");
    expectCleanLog(/unreachable/, 502);
  });

  it("timeout -> 504 timeout", async () => {
    useCreate(vi.fn().mockRejectedValue(new APIConnectionTimeoutError({ message: FRAGMENT })));
    await expectCleanError(await POST(req()), 504, "timeout");
    expectCleanLog(/timeout/, 504);
  });

  it("unreadable output twice -> 502 unreadable_result", async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: `${FRAGMENT} not json` }],
    });
    useCreate(create);
    await expectCleanError(await POST(req()), 502, "unreadable_result");
    expect(create).toHaveBeenCalledTimes(2);
    expectCleanLog(/unreadable_result/, 502);
  });
});

describe("resurrect route: the SDK client is only built when needed", () => {
  it("demo mode never constructs the client", async () => {
    vi.stubEnv("DEMO_MODE", "true");
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(sdkConstructor).not.toHaveBeenCalled();
  });

  it("a missing key never constructs the client and answers 503 not_set_up", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const res = await POST(req());
    await expectCleanError(res, 503, "not_set_up");
    expect(sdkConstructor).not.toHaveBeenCalled();
  });
});
