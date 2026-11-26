import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  DEADLINE_MS,
  DRAFT_MODEL,
  MODEL_SETTINGS,
  createDeadline,
  getApiKey,
  isDemoMode,
} from "@/lib/claude";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("model settings", () => {
  it("uses Haiku by default with thinking off and low effort", () => {
    expect(DRAFT_MODEL).toBe("claude-haiku-5-5");
    expect(MODEL_SETTINGS[DRAFT_MODEL]).toEqual({
      thinking: { type: "disabled" },
      effort: "low",
    });
  });

  it("has a Sonnet row that avoids disabled thinking", () => {
    expect(MODEL_SETTINGS["claude-sonnet-5-5"].thinking).toEqual({ type: "between_tools" });
    expect(MODEL_SETTINGS["claude-sonnet-5-5"].effort).toBe("low");
  });

  it("uses a 20 second deadline", () => {
    expect(DEADLINE_MS).toBe(20_000);
  });
});

describe("createDeadline", () => {
  it("aborts its signal and reports expiry when time is up", () => {
    vi.useFakeTimers();
    const d = createDeadline(1000);
    expect(d.expired()).toBe(false);
    expect(d.signal.aborted).toBe(false);
    expect(d.remainingMs()).toBe(1000);
    vi.advanceTimersByTime(400);
    expect(d.remainingMs()).toBe(600);
    vi.advanceTimersByTime(600);
    expect(d.signal.aborted).toBe(true);
    expect(d.expired()).toBe(true);
    d.clear();
  });

  it("never reports negative remaining time", () => {
    vi.useFakeTimers();
    const d = createDeadline(100);
    vi.advanceTimersByTime(5000);
    expect(d.remainingMs()).toBe(0);
  });

  it("clear() releases the timer so the signal never aborts", () => {
    vi.useFakeTimers();
    const d = createDeadline(1000);
    expect(vi.getTimerCount()).toBe(1);
    d.clear();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(d.signal.aborted).toBe(false);
    d.clear(); // safe to call twice
  });
});

describe("getApiKey", () => {
  it("returns the key trimmed", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "  test-key-value \n");
    expect(getApiKey()).toBe("test-key-value");
  });

  it("returns null when empty or only spaces", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(getApiKey()).toBeNull();
    vi.stubEnv("ANTHROPIC_API_KEY", "   ");
    expect(getApiKey()).toBeNull();
  });

  it("returns null when missing", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", undefined as unknown as string);
    expect(getApiKey()).toBeNull();
  });

  it("ignores NEXT_PUBLIC_ANTHROPIC_API_KEY", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_ANTHROPIC_API_KEY", "public-value");
    expect(getApiKey()).toBeNull();
  });

  it("picks up changes between calls", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "first");
    expect(getApiKey()).toBe("first");
    vi.stubEnv("ANTHROPIC_API_KEY", "second");
    expect(getApiKey()).toBe("second");
  });
});

describe("isDemoMode", () => {
  it("is true only for exactly \"true\"", () => {
    vi.stubEnv("DEMO_MODE", "true");
    expect(isDemoMode()).toBe(true);
  });

  it.each(["TRUE", "1", "True", "false", ""])("is false for %j", (v) => {
    vi.stubEnv("DEMO_MODE", v);
    expect(isDemoMode()).toBe(false);
  });

  it("is false when unset", () => {
    vi.stubEnv("DEMO_MODE", undefined as unknown as string);
    expect(isDemoMode()).toBe(false);
  });
});
