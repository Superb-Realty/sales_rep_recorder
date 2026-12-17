import { z } from "zod";

export const MEETING_STATUSES = [
  "logged", "uploaded", "normalizing", "normalized",
  "transcribing", "transcribed", "scoring", "scored", "failed",
] as const;
export const meetingStatus = z.enum(MEETING_STATUSES);
export type MeetingStatus = z.infer<typeof meetingStatus>;

export const MEETING_TYPES = ["site_visit", "sample_flat", "office"] as const;
export const meetingType = z.enum(MEETING_TYPES);
export type MeetingType = z.infer<typeof meetingType>;

export const USER_ROLES = ["rep", "sales_head", "regional_head", "admin"] as const;
export const userRole = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRole>;

export const MISSING_AUDIO_HOURS = 24;

/** Derived flag, not a status. */
export function isMissingAudio(m: { status: MeetingStatus; started_at: Date }, now = new Date()): boolean {
  return m.status === "logged" && now.getTime() - m.started_at.getTime() > MISSING_AUDIO_HOURS * 3600_000;
}

export const newMeetingInput = z.object({
  client_id: z.string().uuid(),
  project_id: z.string().uuid(),
  type: meetingType,
  consent_at: z.string().datetime(),
  start_lat: z.number().min(-90).max(90).nullable().optional(),
  start_lng: z.number().min(-180).max(180).nullable().optional(),
  start_place: z.string().trim().max(200).nullable().optional(),
  client_form: z.record(z.string(), z.unknown()).default({}),
});
export type NewMeetingInput = z.infer<typeof newMeetingInput>;

/** Indian mobile numbers normalised to +91XXXXXXXXXX. Returns null if invalid. */
export function normalizePhone(raw: string): string | null {
  let d = raw.replace(/[^\d]/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null;
}

export const FLAT_CONFIGS = ["1BHK", "2BHK", "3BHK", "4BHK+", "other"] as const;
export const postMeetingForm = z.object({
  interest: z.enum(["hot", "warm", "cold"]),
  config: z.enum(FLAT_CONFIGS).optional(),
  budget_lakhs: z.number().positive().max(100000).optional(),
  timeline: z.enum(["immediate", "1-3m", "3-6m", "later"]).optional(),
  next_step: z.string().max(500).optional(),
  notes: z.string().max(2000).optional(),
});
export type PostMeetingForm = z.infer<typeof postMeetingForm>;

export interface MeetingDraft {
  clientId: string | null;
  newClient: { name: string; phone: string; lead_source?: string } | null;
  projectId: string | null;
  type: MeetingType | null;
  consent: boolean;
}

export function validateDraft(d: MeetingDraft): string[] {
  const errs: string[] = [];
  if (!d.clientId && !d.newClient) errs.push("Select or create a client");
  if (d.newClient) {
    if (d.newClient.name.trim().length < 2) errs.push("Client name is required");
    if (!normalizePhone(d.newClient.phone)) errs.push("Enter a valid 10-digit mobile number");
  }
  if (!d.projectId) errs.push("Select a project");
  if (!d.type) errs.push("Select a meeting type");
  if (!d.consent) errs.push("Consent must be confirmed before logging");
  return errs;
}

export * from "./transcription";
