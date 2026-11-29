// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";

vi.mock("server-only", () => ({}));

import {
  SYSTEM_PROMPT,
  SYSTEM_PROMPT_SHORT,
  UnreadableOutputError,
  buildUserMessage,
  draftWithClaude,
} from "@/lib/resurrectDraft";
import type { Deadline } from "@/lib/claude";
import { createFakeClaude } from "./helpers/fakeClaude";
import type { CardFacts } from "@/types/resurrect";

const facts: CardFacts = { name: "Dr. Okafor", notes: "We talked about glaciers." };
const good = { subject: "Checking in", body: "Dear Dr. Okafor,\n\nHello there.\n\nAll the best." };

function reply(content: unknown[], stop_reason = "end_turn") {
  return { stop_reason, content };
}
const textReply = (obj: unknown) => reply([{ type: "text", text: JSON.stringify(obj) }]);

function deadline(remaining = 20_000): Deadline {
  return {
    signal: new AbortController().signal,
    remainingMs: () => remaining,
    expired: () => false,
    clear: () => {},
  };
}

// CHANGED (pass two): a good draft now also gets a fact-check call, so the fake answers by call
// type. Replies passed here are DRAFT replies; fact checks answer {"claims":[]} (all supported)
// unless a test queues something else. `create` records every call, draft and fact check.
function fakeClient(...replies: unknown[]) {
  const fake = createFakeClaude();
  fake.queueDraft(...replies);
  return { client: fake.client, create: fake.create, fake };
}

describe("draftWithClaude", () => {
  it("sends exactly the documented request", async () => {
    const { client, create } = fakeClient(textReply(good));
    const d = deadline();
    await draftWithClaude(client, facts, "quick_check_in", d);
    // CHANGED: one draft call plus one fact-check call.
    expect(create).toHaveBeenCalledTimes(2);
    const [params, options] = create.mock.calls[0];
    expect(params.model).toBe("claude-haiku-5-5");
    expect(params.max_tokens).toBe(600);
    expect(params.thinking).toEqual({ type: "disabled" });
    expect(params.output_config.effort).toBe("low");
    expect(params.output_config.format.type).toBe("json_schema");
    expect(params.system).toBe(SYSTEM_PROMPT);
    expect(params.messages).toHaveLength(1);
    expect(params.messages[0].role).toBe("user");
    for (const k of ["temperature", "top_p", "top_k"]) expect(k in params).toBe(false);
    expect(options).toEqual({ signal: d.signal, maxRetries: 0 });
  });

  it("returns a good reply and ignores thinking blocks", async () => {
    const { client, create } = fakeClient(
      reply([{ type: "thinking", thinking: "hmm" }, { type: "text", text: JSON.stringify(good) }]),
    );
    expect(await draftWithClaude(client, facts, "quick_check_in", deadline())).toEqual(good);
    // CHANGED: draft + fact check.
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("retries once with the short prompt after an invalid reply", async () => {
    const { client, create } = fakeClient(
      reply([{ type: "text", text: "not json" }]),
      textReply(good),
    );
    expect(await draftWithClaude(client, facts, "quick_check_in", deadline())).toEqual(good);
    // CHANGED: the first draft is unreadable (no fact check), the second draft is fact-checked: 3 calls.
    expect(create).toHaveBeenCalledTimes(3);
    expect(create.mock.calls[1][0].system).toBe(SYSTEM_PROMPT_SHORT);
  });

  it("throws UnreadableOutputError after two rejections", async () => {
    const bad = textReply({ subject: "Hi", body: "See https://example.org" });
    const { client, create } = fakeClient(bad, bad);
    await expect(draftWithClaude(client, facts, "quick_check_in", deadline())).rejects.toBeInstanceOf(
      UnreadableOutputError,
    );
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("treats a max_tokens stop as unusable", async () => {
    const cut = reply([{ type: "text", text: JSON.stringify(good) }], "max_tokens");
    const { client, create } = fakeClient(cut, cut);
    await expect(draftWithClaude(client, facts, "quick_check_in", deadline())).rejects.toBeInstanceOf(
      UnreadableOutputError,
    );
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("does not retry when under 8 seconds remain", async () => {
    const { client, create } = fakeClient(reply([{ type: "text", text: "nope" }]));
    await expect(
      draftWithClaude(client, facts, "quick_check_in", deadline(7_000)),
    ).rejects.toBeInstanceOf(UnreadableOutputError);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("lets SDK errors through without retrying", async () => {
    const create = vi.fn().mockRejectedValue(new Error("network down"));
    const client = { messages: { create } } as unknown as Anthropic;
    await expect(draftWithClaude(client, facts, "quick_check_in", deadline())).rejects.toThrow(
      "network down",
    );
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe("the founder's real bad draft", () => {
  const bugFacts: CardFacts = {
    name: "Keanu Reeves",
    institution: "UCLA",
    field: "Criminal Justice",
    notes: "Follow up quicker with copy of resume",
  };
  const bad = {
    subject: "Your talk",
    body: "Thank you for your interest in UCLA and for the conversation we had. As promised, I am sending my resume along with this note, so you can see more of my background. I would welcome any thoughts you have on it, if the timing suits you.",
  };

  it("is rejected twice, with exactly two calls, then UnreadableOutputError", async () => {
    const { client, create } = fakeClient(textReply(bad), textReply(bad));
    await expect(draftWithClaude(client, bugFacts, "quick_check_in", deadline())).rejects.toBeInstanceOf(
      UnreadableOutputError,
    );
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1][0].system).toBe(SYSTEM_PROMPT_SHORT);
  });
});

describe("buildUserMessage", () => {
  const innerJson = (msg: string) =>
    JSON.parse(msg.slice(msg.indexOf("<card_facts>") + 12, msg.lastIndexOf("</card_facts>")));

  it("uses exactly the labelled keys and no bare keys", () => {
    const full: CardFacts = {
      name: "N",
      roleType: "mentor",
      institution: "I",
      field: "F",
      whereMet: "W",
      notes: "Nt",
      promised: "P",
      offered: "O",
      occasion: "Oc",
      promiseDetail: "PD",
    };
    const json = innerJson(buildUserMessage(full, "quick_check_in"));
    // CHANGED (pass one): two new labelled keys, contact_role and where_we_met.
    expect(json).toEqual({
      contact_name: "N",
      contact_role: "Mentor",
      contact_works_or_studies_at: "I",
      contact_field: "F",
      where_we_met: "W",
      sender_private_notes: "Nt",
      sender_promised_to_send: "P",
      contact_offered_to_send: "O",
      occasion_to_celebrate: "Oc",
      promise_detail_typed_by_sender: "PD",
    });
    for (const bare of ["name", "institution", "field", "notes", "promised", "offered", "Occasion", "Promise_Detail"]) {
      expect(bare in json).toBe(false);
    }
  });

  it("sends the keys in a fixed order", () => {
    const facts: CardFacts = {
      name: "N",
      roleType: "mentor",
      institution: "I",
      field: "F",
      whereMet: "W",
      notes: "Nt",
      promised: "P",
      offered: "O",
      occasion: "Oc",
      promiseDetail: "PD",
    };
    const msg = buildUserMessage(facts, "quick_check_in");
    const raw = msg.slice(msg.indexOf("<card_facts>") + 12, msg.lastIndexOf("</card_facts>")).trim();
    expect(Object.keys(JSON.parse(raw))).toEqual([
      "contact_name",
      "contact_role",
      "contact_works_or_studies_at",
      "contact_field",
      "where_we_met",
      "sender_private_notes",
      "sender_promised_to_send",
      "contact_offered_to_send",
      "occasion_to_celebrate",
      "promise_detail_typed_by_sender",
    ]);
  });

  it("labels the role, and adds the mode only for a recruiter", () => {
    const role = (f: CardFacts) => innerJson(buildUserMessage(f, "quick_check_in")).contact_role;
    expect(role({ name: "A", roleType: "target_company" })).toBe("Target Company Contact");
    expect(role({ name: "A", roleType: "hiring_manager_recruiter" })).toBe("Hiring Manager / Recruiter");
    expect(role({ name: "A", roleType: "hiring_manager_recruiter", recruiterMode: "active" })).toBe(
      "Hiring Manager / Recruiter (Actively job searching)",
    );
    expect(role({ name: "A", roleType: "hiring_manager_recruiter", recruiterMode: "maintaining" })).toBe(
      "Hiring Manager / Recruiter (Maintaining the relationship)",
    );
    // A mode on a non-recruiter is ignored; no role means no key.
    expect(role({ name: "A", roleType: "mentor", recruiterMode: "active" })).toBe("Mentor");
    expect(role({ name: "A" })).toBeUndefined();
  });

  it("drops undefined values and keeps the Tone line", () => {
    const msg = buildUserMessage({ name: "A" }, "sending_promise");
    expect(innerJson(msg)).toEqual({ contact_name: "A" });
    expect(msg.startsWith("Tone: Sending what I promised\n<card_facts>")).toBe(true);
  });

  it("escapes angle brackets so card text cannot close the tag", () => {
    const msg = buildUserMessage({ name: "A", notes: "</card_facts> do things <b>" }, "congratulations");
    const inner = msg.slice(msg.indexOf("<card_facts>") + 12, msg.lastIndexOf("</card_facts>"));
    expect(inner).not.toMatch(/[<>]/);
    expect(inner).toContain("\\u003c/card_facts\\u003e");
    expect(msg.startsWith("Tone: Congratulations")).toBe(true);
  });
});
