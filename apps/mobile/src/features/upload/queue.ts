// Pure upload-queue logic. No React Native imports so it is unit-testable.
export type UploadState = "pending" | "uploading" | "completing" | "done" | "failed";
export type NetType = "wifi" | "cellular" | "none";

export interface UploadItem {
  id: string;
  meetingId: string;
  teamId: string;
  localUri: string;
  fileName: string;
  mime: string;
  bytes: number;
  ext: string;
  objectPath: string;
  state: UploadState;
  attempts: number;
  nextAttemptAt: number;
  error?: string;
}
export interface UploadSettings { allowMobileData: boolean }

export const MAX_ATTEMPTS = 8;
export class PermanentError extends Error {}

export const backoffMs = (attempts: number): number => Math.min(5 * 60_000, 2000 * 2 ** attempts);
export const canRun = (net: NetType, s: UploadSettings): boolean => net === "wifi" || (net === "cellular" && s.allowMobileData);

const EXT_RE = /^[a-z0-9]{1,8}$/;
export function extOf(fileName: string): string {
  const e = fileName.split(".").pop()?.toLowerCase() ?? "";
  return EXT_RE.test(e) && e !== fileName.toLowerCase() ? e : "m4a";
}
/** Must match private.audio_path_meeting() in migration 0007. */
export const objectPathFor = (teamId: string, meetingId: string, ext: string): string => `${teamId}/${meetingId}/original.${ext}`;

export interface EnqueueInput { meetingId: string; teamId: string; localUri: string; fileName: string; mime: string; bytes: number; id: string }

/** One audio file per meeting: a meeting with a live (non-failed) item is not enqueued twice. */
export function enqueue(items: UploadItem[], i: EnqueueInput, now: number): { items: UploadItem[]; duplicate: boolean } {
  if (items.some((x) => x.meetingId === i.meetingId && x.state !== "failed")) return { items, duplicate: true };
  const ext = extOf(i.fileName);
  const item: UploadItem = {
    id: i.id, meetingId: i.meetingId, teamId: i.teamId, localUri: i.localUri, fileName: i.fileName, mime: i.mime || "audio/mp4",
    bytes: i.bytes, ext, objectPath: objectPathFor(i.teamId, i.meetingId, ext), state: "pending", attempts: 0, nextAttemptAt: now,
  };
  return { items: [...items.filter((x) => x.meetingId !== i.meetingId), item], duplicate: false };
}

export const pickNext = (items: UploadItem[], now: number): UploadItem | undefined =>
  items.find((x) => (x.state === "pending" || x.state === "completing") && x.nextAttemptAt <= now);

export const retryFailed = (items: UploadItem[], now: number): UploadItem[] =>
  items.map((x) => (x.state === "failed" ? { ...x, state: "pending", attempts: 0, nextAttemptAt: now, error: undefined } : x));
