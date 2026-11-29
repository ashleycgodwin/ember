import type { RecruiterMode, RoleType } from "@/types/contact";

export type Tone = "quick_check_in" | "congratulations" | "sending_promise";
export type DraftSource = "ai" | "example" | "template";

export interface CardFacts {
  name: string; // required, <= 200 chars
  institution?: string; // <= 200
  field?: string; // <= 200
  whereMet?: string; // <= 200
  roleType?: RoleType; // one of the eight role types
  recruiterMode?: RecruiterMode; // only meaningful for hiring_manager_recruiter
  notes?: string; // <= 1000
  promised?: string; // <= 1000
  offered?: string; // <= 1000
  occasion?: string; // <= 150, Congratulations only, never saved
  promiseDetail?: string; // <= 150, "Sending what I promised" only, never saved
}

export interface Draft {
  subject: string;
  body: string;
}

export interface ResurrectRequest {
  tone: Tone;
  facts: CardFacts;
}

export type ResurrectSuccess = { draft: Draft; source: "ai" | "example" };

export type ErrorCode =
  | "bad_request"
  | "request_too_large"
  | "not_set_up"
  | "busy"
  | "timeout"
  | "unreachable"
  | "unreadable_result"
  | "unexpected"
  | "method_not_allowed";

export type ErrorResponse = { error: { code: ErrorCode; message: string } };
