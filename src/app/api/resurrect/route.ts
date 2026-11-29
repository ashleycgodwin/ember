import {
  createClient,
  createDeadline,
  DEADLINE_MS,
  getApiKey,
  isDemoMode,
  mapClaudeError,
} from "@/lib/claude";
import {
  draftWithClaude,
  EXAMPLE_DRAFTS,
  UnreadableOutputError,
} from "@/lib/resurrectDraft";
import { resolveTone } from "@/lib/resurrectTemplate";
import { RECRUITER_MODES, ROLE_TYPES } from "@/types/contact";
import type { RecruiterMode, RoleType } from "@/types/contact";
import type {
  CardFacts,
  ErrorCode,
  ErrorResponse,
  ResurrectSuccess,
  Tone,
} from "@/types/resurrect";

// No `dynamic`, `revalidate`, `fetchCache` or `runtime` exports on purpose.
// Under cacheComponents, POST is never cached and always runs per request.

const MAX_BODY_BYTES = 16 * 1024;
const HEADERS = { "Cache-Control": "no-store" };

const TONES: readonly Tone[] = [
  "quick_check_in",
  "congratulations",
  "sending_promise",
];

/** Warm, blame-free wording. Never the words "invalid", "failed", "wrong" or "you must". */
const MESSAGES: Partial<Record<ErrorCode, string>> = {
  bad_request:
    "Ember could not read that request, so no draft was made. Please try again in a moment.",
  request_too_large:
    "That request was a little too big for Ember to carry. A shorter note should do the trick.",
  not_set_up:
    "The AI helper has not been lit yet, so Ember cannot draft with it for now. A simple draft is a good place to start.",
  method_not_allowed:
    "This door only opens for drafting requests. Please ask for a draft from the Resurrect button.",
  busy:
    "The AI helper is a little busy right now. A simple draft is ready to start from, and you can try again in a moment.",
  timeout:
    "The AI helper took a little longer than expected. A simple draft is ready to start from, and you can try again soon.",
  unreachable:
    "Ember could not reach the AI helper just now. A simple draft is ready to start from, and you can try again soon.",
  unreadable_result:
    "The AI helper's draft did not come out quite right this time. A simple draft is ready to start from, and you can try again.",
  unexpected:
    "The AI helper is resting right now. A simple draft is ready to start from, and you can try again soon.",
};

const CATEGORIES: Partial<Record<ErrorCode, string>> = {
  bad_request: "bad_request",
  request_too_large: "request_too_large",
  not_set_up: "not_set_up",
  method_not_allowed: "method_not_allowed",
  unexpected: "unexpected",
};

function errorResponse(
  status: number,
  code: ErrorCode,
  category?: string,
  requestId?: string,
  reasons?: readonly string[],
): Response {
  // Category, status, the request id and fixed reason codes only.
  // Never card facts, draft or claim text, the key, or upstream text.
  const id = requestId ? ` ${requestId}` : "";
  const codes = (reasons ?? []).filter((r) => /^[a-z_]{1,40}$/.test(r)).slice(0, 4);
  const why = codes.length > 0 ? ` reasons=${codes.join(",")}` : "";
  console.error(`resurrect: ${category ?? CATEGORIES[code] ?? code} ${status}${id}${why}`);
  const body: ErrorResponse = {
    error: { code, message: MESSAGES[code] ?? MESSAGES.unexpected! },
  };
  return Response.json(body, { status, headers: HEADERS });
}

/** Per-field character limits (Requirement 12.9). */
const FIELD_LIMITS: Record<
  Exclude<keyof CardFacts, "name" | "roleType" | "recruiterMode">,
  number
> = {
  institution: 200,
  field: 200,
  whereMet: 200,
  notes: 1000,
  promised: 1000,
  offered: 1000,
  occasion: 150,
  promiseDetail: 150,
};
const NAME_LIMIT = 200;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Returns clean tone and facts (known fields only), or null for a bad request. */
function parseRequest(json: unknown): { tone: Tone; facts: CardFacts } | null {
  if (!isRecord(json)) return null;
  const { tone, facts } = json;
  if (typeof tone !== "string" || !TONES.includes(tone as Tone)) return null;
  if (!isRecord(facts)) return null;

  const rawName = facts.name;
  if (typeof rawName !== "string") return null;
  if (rawName.length > NAME_LIMIT) return null;
  const name = rawName.trim();
  if (name.length === 0) return null;

  const clean: CardFacts = { name };
  for (const key of Object.keys(FIELD_LIMITS) as (keyof typeof FIELD_LIMITS)[]) {
    const value = facts[key];
    if (value === undefined) continue;
    if (typeof value !== "string") return null;
    if (value.length > FIELD_LIMITS[key]) return null;
    clean[key] = value;
  }
  // Role type and recruiter mode must be one of the known values when present.
  if (facts.roleType !== undefined) {
    if (typeof facts.roleType !== "string") return null;
    if (!(ROLE_TYPES as readonly string[]).includes(facts.roleType)) return null;
    clean.roleType = facts.roleType as RoleType;
  }
  if (facts.recruiterMode !== undefined) {
    if (typeof facts.recruiterMode !== "string") return null;
    if (!(RECRUITER_MODES as readonly string[]).includes(facts.recruiterMode)) return null;
    clean.recruiterMode = facts.recruiterMode as RecruiterMode;
  }
  return { tone: tone as Tone, facts: clean };
}

export async function POST(request: Request): Promise<Response> {
  try {
    // 1. Declared size, checked before reading anything.
    const declared = request.headers.get("content-length");
    if (declared !== null && /^\d+$/.test(declared.trim())) {
      if (Number(declared) > MAX_BODY_BYTES) {
        return errorResponse(413, "request_too_large");
      }
    }

    // 2. Measured size in bytes, in case the header is missing or untrue.
    const text = await request.text();
    if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) {
      return errorResponse(413, "request_too_large");
    }

    // 3. Parse.
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return errorResponse(400, "bad_request");
    }

    // 4. Validate. Unknown properties are dropped.
    const parsed = parseRequest(json);
    if (!parsed) return errorResponse(400, "bad_request");
    const { tone, facts } = parsed;

    // 5. Demo mode: fixed example, no key read, no network call.
    if (isDemoMode()) {
      const body: ResurrectSuccess = {
        draft: EXAMPLE_DRAFTS[tone](facts.name),
        source: "example",
      };
      return Response.json(body, { headers: HEADERS });
    }

    // 6. No key: warm "not set up" message, no Claude call.
    const apiKey = getApiKey();
    if (apiKey === null) return errorResponse(503, "not_set_up");

    // 7. Same wording rules as the template drafter.
    const { effectiveTone } = resolveTone(tone, facts);

    // 8. The real call, inside one shared deadline. The client is made only now.
    const deadline = createDeadline(DEADLINE_MS);
    try {
      const client = createClient(apiKey);
      const draft = await draftWithClaude(client, facts, effectiveTone, deadline);
      const body: ResurrectSuccess = {
        draft: { subject: draft.subject, body: draft.body },
        source: "ai",
      };
      return Response.json(body, { headers: HEADERS });
    } catch (err) {
      if (err instanceof UnreadableOutputError) {
        return errorResponse(502, "unreadable_result", undefined, undefined, err.reasons);
      }
      const mapped = mapClaudeError(err, deadline);
      return errorResponse(mapped.status, mapped.code, mapped.category, mapped.requestId);
    } finally {
      deadline.clear();
    }
  } catch {
    return errorResponse(500, "unexpected");
  }
}

// Requirement 7.5: a JSON 405 instead of Next.js's bare one.
// Reading a request header makes Next.js treat this as a request-time handler
// rather than prerendering it at build time (cacheComponents).
function notAllowed(request: Request): Response {
  request.headers.get("content-length");
  return errorResponse(405, "method_not_allowed");
}

export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
