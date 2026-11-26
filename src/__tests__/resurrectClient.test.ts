import { afterEach, describe, expect, it, vi } from "vitest";
import { CLIENT_TIMEOUT_MS, requestDraft } from "@/lib/resurrectClient";
import type { CardFacts } from "@/types/resurrect";

const facts: CardFacts = { name: "Dr. Okafor", institution: "Lagos University" };
const draft = { subject: "Checking in", body: "Dear Dr. Okafor, hello." };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function stubFetch(impl: (...args: unknown[]) => unknown) {
  const mock = vi.fn(impl);
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("requestDraft", () => {
  it("returns the draft and source on success", async () => {
    stubFetch(async () => json({ draft, source: "ai" }));
    expect(await requestDraft(facts, "quick_check_in")).toEqual({
      ok: true,
      draft,
      source: "ai",
    });
  });

  it("posts JSON of { facts, tone } to /api/resurrect", async () => {
    const mock = stubFetch(async () => json({ draft, source: "example" }));
    await requestDraft(facts, "congratulations");
    const [url, init] = mock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/resurrect");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({ facts, tone: "congratulations" });
  });

  it("returns the route's code for a known error", async () => {
    stubFetch(async () => json({ error: { code: "not_set_up", message: "x" } }, 503));
    expect(await requestDraft(facts, "quick_check_in")).toEqual({
      ok: false,
      code: "not_set_up",
    });
  });

  it("returns unexpected for an unknown error code", async () => {
    stubFetch(async () => json({ error: { code: "mystery", message: "x" } }, 500));
    expect(await requestDraft(facts, "quick_check_in")).toEqual({
      ok: false,
      code: "unexpected",
    });
  });

  it("returns unexpected for an error status with no error body shape", async () => {
    stubFetch(async () => json({ hello: 1 }, 500));
    expect(await requestDraft(facts, "quick_check_in")).toEqual({
      ok: false,
      code: "unexpected",
    });
  });

  it("returns unreachable on a network failure", async () => {
    stubFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await requestDraft(facts, "quick_check_in")).toEqual({
      ok: false,
      code: "unreachable",
    });
  });

  it("returns unreachable when the reply is not JSON", async () => {
    stubFetch(async () => new Response("<html>oops</html>", { status: 502 }));
    expect(await requestDraft(facts, "quick_check_in")).toEqual({
      ok: false,
      code: "unreachable",
    });
  });

  it.each([
    ["missing draft", { source: "ai" }],
    ["missing source", { draft }],
    ["unknown source", { draft, source: "template" }],
    ["wrong draft types", { draft: { subject: 1, body: 2 }, source: "ai" }],
    ["array reply", [draft]],
    ["null reply", null],
  ])("returns unreachable for a malformed 200 reply (%s)", async (_label, body) => {
    stubFetch(async () => json(body));
    expect(await requestDraft(facts, "quick_check_in")).toEqual({
      ok: false,
      code: "unreachable",
    });
  });

  it("gives up after 25 seconds with unreachable", async () => {
    vi.useFakeTimers();
    stubFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          (init as RequestInit).signal!.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    const pending = requestDraft(facts, "quick_check_in");
    await vi.advanceTimersByTimeAsync(CLIENT_TIMEOUT_MS - 1);
    let settled = false;
    void pending.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toEqual({ ok: false, code: "unreachable" });
  });

  it("returns unreachable when the caller's signal aborts mid-request", async () => {
    stubFetch(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          (init as RequestInit).signal!.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    const caller = new AbortController();
    const pending = requestDraft(facts, "quick_check_in", caller.signal);
    caller.abort();
    expect(await pending).toEqual({ ok: false, code: "unreachable" });
  });

  it("returns unreachable without calling fetch if the signal is already aborted", async () => {
    const mock = stubFetch(async () => json({ draft, source: "ai" }));
    const caller = new AbortController();
    caller.abort();
    expect(await requestDraft(facts, "quick_check_in", caller.signal)).toEqual({
      ok: false,
      code: "unreachable",
    });
    expect(mock).not.toHaveBeenCalled();
  });

  it("never throws, even if fetch throws synchronously", async () => {
    stubFetch(() => {
      throw new Error("boom");
    });
    await expect(requestDraft(facts, "quick_check_in")).resolves.toEqual({
      ok: false,
      code: "unreachable",
    });
  });
});
