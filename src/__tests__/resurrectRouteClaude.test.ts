import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const sdkConstructor = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", async (orig) => ({
  ...(await orig<typeof import("@anthropic-ai/sdk")>()),
  default: sdkConstructor,
  Anthropic: sdkConstructor,
}));

import {
  APIConnectionTimeoutError,
  AuthenticationError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import { POST } from "@/app/api/resurrect/route";

const FAKE_KEY = "test-key-not-real";
const BANNED = [/invalid/i, /failed/i, /wrong/i, /you must/i, /ANTHROPIC_API_KEY/i, /authentication/i];

function req(): Request {
  return new Request("http://localhost/api/resurrect", {
    method: "POST",
    body: JSON.stringify({ tone: "quick_check_in", facts: { name: "Dr. Mira Okafor" } }),
  });
}

function useCreate(create: ReturnType<typeof vi.fn>) {
  sdkConstructor.mockImplementation(function () {
    return { messages: { create } };
  });
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  sdkConstructor.mockReset();
  vi.stubEnv("DEMO_MODE", undefined as unknown as string);
  vi.stubEnv("ANTHROPIC_API_KEY", FAKE_KEY);
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  errorSpy.mockRestore();
});

async function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  const text = await res.text();
  const body = JSON.parse(text);
  expect(Object.keys(body)).toEqual(["error"]);
  expect(body.error.code).toBe(code);
  for (const re of BANNED) expect(body.error.message).not.toMatch(re);
  expect(text).not.toContain(FAKE_KEY);
  expect(text).not.toContain("upstream secret text");
}

const headers = new Headers({ "request-id": "req_test_1" });

describe("route with a mocked Claude client", () => {
  it("maps a rejected key to 503 not_set_up and logs one clean line", async () => {
    useCreate(vi.fn().mockRejectedValue(new AuthenticationError(401, undefined, "upstream secret text", headers)));
    const res = await POST(req());
    await expectError(res, 503, "not_set_up");
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const line = String(errorSpy.mock.calls[0][0]);
    expect(line).toMatch(/^resurrect: rejected_key 503/);
    expect(line).not.toContain(FAKE_KEY);
    expect(line).not.toContain("Okafor");
  });

  it("maps a rate limit to 429 busy", async () => {
    useCreate(vi.fn().mockRejectedValue(new RateLimitError(429, undefined, "upstream secret text", headers)));
    await expectError(await POST(req()), 429, "busy");
  });

  it("maps a timeout to 504 timeout", async () => {
    useCreate(vi.fn().mockRejectedValue(new APIConnectionTimeoutError()));
    await expectError(await POST(req()), 504, "timeout");
  });

  it("maps unreadable output twice to 502 unreadable_result", async () => {
    const create = vi.fn().mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "not json" }],
    });
    useCreate(create);
    await expectError(await POST(req()), 502, "unreadable_result");
    expect(create).toHaveBeenCalledTimes(2);
  });
});
