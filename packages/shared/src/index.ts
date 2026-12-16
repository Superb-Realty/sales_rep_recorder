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
  client_form: z.record(z.string(), z.unknown()).default({}),
});
export type NewMeetingInput = z.infer<typeof newMeetingInput>;
