import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// The Anthropic SDK must never be loaded or called on the demo, missing-key or
// validation paths. The spy constructor lets us prove that.
const sdkConstructor = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", async (orig) => ({
  ...(await orig<typeof import("@anthropic-ai/sdk")>()),
  default: sdkConstructor,
  Anthropic: sdkConstructor,
}));

import { DELETE, GET, PATCH, POST, PUT } from "@/app/api/resurrect/route";
import { EXAMPLE_DRAFTS } from "@/lib/resurrectDraft";
import type { Tone } from "@/types/resurrect";
import { createFakeClaude, textReply } from "./helpers/fakeClaude";

const FAKE_KEY = "test-key-not-real";
const TONES: Tone[] = ["quick_check_in", "congratulations", "sending_promise"];

function req(body: unknown, init: RequestInit = {}): Request {
  return new Request("http://localhost/api/resurrect", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    ...init,
  });
}

function valid(overrides: Record<string, unknown> = {}) {
  return {
    tone: "quick_check_in",
    facts: { name: "Dr. Mira Okafor" },
    ...overrides,
  };
}

function setEnv(opts: { demo?: string; key?: string }) {
  vi.stubEnv("DEMO_MODE", opts.demo as string);
  vi.stubEnv("ANTHROPIC_API_KEY", opts.key as string);
}

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  sdkConstructor.mockClear();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  errorSpy.mockRestore();
});

const BANNED = [/invalid/i, /failed/i, /wrong/i, /you must/i, /ANTHROPIC_API_KEY/];

async function expectCleanError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.headers.get("Cache-Control")).toBe("no-store");
  const text = await res.text();
  const body = JSON.parse(text);
  expect(Object.keys(body)).toEqual(["error"]);
  expect(Object.keys(body.error).sort()).toEqual(["code", "message"]);
  expect(body.error.code).toBe(code);
  const message: string = body.error.message;
  expect(typeof message).toBe("string");
  expect(message.length).toBeGreaterThan(0);
  for (const re of BANNED) expect(message).not.toMatch(re);
  expect(message).not.toMatch(/\bat .*\(.*:\d+:\d+\)/); // stack frame
  expect(message).not.toContain(FAKE_KEY);
  expect(text).not.toContain(FAKE_KEY);
}

describe("demo mode", () => {
  it.each(TONES)("returns the example draft for %s with no key and no SDK", async (tone) => {
    setEnv({ demo: "true", key: "" });
    const res = await POST(req(valid({ tone })));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body.source).toBe("example");
    expect(body.draft).toEqual(EXAMPLE_DRAFTS[tone]("Dr. Mira Okafor"));
    expect(sdkConstructor).not.toHaveBeenCalled();
  });

  it.each([undefined, "TRUE", "True", "1", ""])(
    "is off when DEMO_MODE is %s",
    async (demo) => {
      setEnv({ demo, key: "" });
      const res = await POST(req(valid()));
      await expectCleanError(res, 503, "not_set_up");
    },
  );

  it("never leaks a fake key in a demo response", async () => {
    setEnv({ demo: "true", key: FAKE_KEY });
    const res = await POST(req(valid()));
    expect(await res.text()).not.toContain(FAKE_KEY);
    expect(sdkConstructor).not.toHaveBeenCalled();
  });
});

describe("missing key", () => {
  it.each([undefined, "", "   "])("returns 503 not_set_up for key %j", async (key) => {
    setEnv({ demo: undefined, key });
    const res = await POST(req(valid()));
    await expectCleanError(res, 503, "not_set_up");
    expect(sdkConstructor).not.toHaveBeenCalled();
  });
});

describe("key present, demo off", () => {
  it("returns 200 with an AI draft when the SDK gives a valid JSON reply", async () => {
    const draft = {
      subject: "Checking in",
      body: "Dear Dr. Okafor,\n\nI would love to hear what you are exploring.\n\nWarm regards.",
    };
    // CHANGED (pass two): the draft is also fact-checked, so the fake answers by call type and the
    // fact check passes ({"claims":[]}).
    const fake = createFakeClaude();
    fake.setDefaultDraft(textReply(draft));
    const create = fake.create;
    sdkConstructor.mockImplementation(function () {
      return { messages: { create } };
    });
    setEnv({ demo: undefined, key: FAKE_KEY });
    const res = await POST(req(valid()));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ draft, source: "ai" });
    expect(sdkConstructor).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(2); // CHANGED: draft + fact check
  });
});

describe("request size", () => {
  it("returns 413 for a large declared size without reading the body", async () => {
    setEnv({ demo: "true" });
    const r = req(valid(), { headers: { "content-length": "20000" } });
    const textSpy = vi.spyOn(r, "text");
    const res = await POST(r);
    await expectCleanError(res, 413, "request_too_large");
    expect(textSpy).not.toHaveBeenCalled();
  });

  it("returns 413 for a body over 16 KB in bytes but under 16K characters", async () => {
    setEnv({ demo: "true" });
    const padding = "é".repeat(9000); // 9000 characters, 18000 bytes
    const body = JSON.stringify({ ...valid(), extra: padding });
    expect(body.length).toBeLessThan(16 * 1024);
    expect(new TextEncoder().encode(body).length).toBeGreaterThan(16 * 1024);
    const res = await POST(req(body));
    await expectCleanError(res, 413, "request_too_large");
  });
});

describe("validation", () => {
  beforeEach(() => setEnv({ demo: "true" }));

  const bad: [string, unknown][] = [
    ["bad JSON", "{not json"],
    ["array body", []],
    ["missing tone", { facts: { name: "A" } }],
    ["unknown tone", valid({ tone: "formal" })],
    ["missing facts", { tone: "quick_check_in" }],
    ["empty name", valid({ facts: { name: "" } })],
    ["blank name", valid({ facts: { name: "   " } })],
    ["non-string name", valid({ facts: { name: 5 } })],
    ["non-string notes", valid({ facts: { name: "A", notes: 5 } })],
  ];

  it.each(bad)("returns 400 for %s", async (_label, body) => {
    const res = await POST(req(body));
    await expectCleanError(res, 400, "bad_request");
    expect(sdkConstructor).not.toHaveBeenCalled();
  });

  const limits: [string, number][] = [
    ["name", 200],
    ["institution", 200],
    ["field", 200],
    ["notes", 1000],
    ["promised", 1000],
    ["offered", 1000],
    ["whereMet", 200],
    ["occasion", 150],
    ["promiseDetail", 150],
  ];

  it.each(limits)("accepts %s at %d characters and rejects one more", async (field, max) => {
    const at = await POST(req(valid({ facts: { name: "Dr. Mira Okafor", [field]: "a".repeat(max) } })));
    expect(at.status).toBe(200);
    const over = await POST(req(valid({ facts: { name: "Dr. Mira Okafor", [field]: "a".repeat(max + 1) } })));
    await expectCleanError(over, 400, "bad_request");
  });

  it("accepts a valid role type and recruiter mode", async () => {
    for (const facts of [
      { name: "A", roleType: "target_company", whereMet: "Conference" },
      { name: "A", roleType: "hiring_manager_recruiter", recruiterMode: "active" },
      { name: "A", roleType: "hiring_manager_recruiter", recruiterMode: "maintaining" },
    ]) {
      const res = await POST(req(valid({ facts })));
      expect(res.status).toBe(200);
    }
  });

  it.each([
    ["unknown roleType", { roleType: "boss" }],
    ["non-string roleType", { roleType: 3 }],
    ["bad recruiterMode", { recruiterMode: "sometimes" }],
    ["non-string recruiterMode", { recruiterMode: true }],
    ["non-string whereMet", { whereMet: 5 }],
  ])("returns 400 for %s", async (_label, extra) => {
    const res = await POST(req(valid({ facts: { name: "A", ...extra } })));
    await expectCleanError(res, 400, "bad_request");
  });

  it("ignores unknown extra properties", async () => {
    const res = await POST(
      req({
        ...valid(),
        surprise: "x",
        facts: { name: "Dr. Mira Okafor", nickname: "Mira", extra: { a: 1 } },
      }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).source).toBe("example");
  });
});

describe("other methods", () => {
  it.each([
    ["GET", GET],
    ["PUT", PUT],
    ["PATCH", PATCH],
    ["DELETE", DELETE],
  ])("returns 405 for %s", async (method, handler) => {
    setEnv({ demo: "true", key: FAKE_KEY });
    const res = await handler(new Request("http://localhost/api/resurrect", { method }));
    await expectCleanError(res, 405, "method_not_allowed");
  });
});

describe("route file", () => {
  it("has no dynamic, revalidate, fetchCache or runtime export", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/app/api/resurrect/route.ts"),
      "utf8",
    );
    const exported = /^\s*export\s+(?:const|let|var|function|async function)\s+(dynamic|revalidate|fetchCache|runtime)\b/m;
    expect(source).not.toMatch(exported);
    expect(source).not.toMatch(/export\s*\{[^}]*\b(dynamic|revalidate|fetchCache|runtime)\b/);
  });
});

describe("SDK is never used on non-Claude paths", () => {
  it("is not constructed across demo, missing-key and error paths", async () => {
    setEnv({ demo: "true", key: FAKE_KEY });
    await POST(req(valid()));
    setEnv({ demo: undefined, key: undefined });
    await POST(req(valid()));
    await POST(req("nope"));
    expect(sdkConstructor).toHaveBeenCalledTimes(0);
  });
});
