"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMe } from "@/lib/session";
import { SIGNED_URL_SECONDS } from "@/lib/view";

const uuid = z.string().uuid();

/**
 * Returns a 5-minute signed URL for the normalized audio and logs the playback.
 * Runs as the signed-in user: storage and table RLS decide whether they may hear/log it.
 */
export async function playClip(meetingId: string, atSeconds: number): Promise<{ url: string } | { error: string }> {
  if (!uuid.safeParse(meetingId).success || !Number.isFinite(atSeconds)) return { error: "Bad request." };
  const { db, me } = await requireMe();
  if (me.role === "rep") return { error: "Not allowed." };
  const { data: rec } = await db.from("recordings").select("normalized_path").eq("meeting_id", meetingId).not("normalized_path", "is", null).maybeSingle();
  if (!rec?.normalized_path) return { error: "No audio is available for this meeting." };
  const { data, error } = await db.storage.from("meeting-audio").createSignedUrl(rec.normalized_path as string, SIGNED_URL_SECONDS);
  if (error || !data) return { error: "Could not open the audio." };
  const { error: logError } = await db.from("playback_events").insert({ meeting_id: meetingId, user_id: me.id, at_seconds: Math.max(0, atSeconds) });
  if (logError) return { error: "Could not record the playback, so the audio was not opened." };   // never play without a log row
  return { url: data.signedUrl };
}

export async function addNote(_prev: { error?: string; ok?: boolean } | undefined, form: FormData): Promise<{ error?: string; ok?: boolean }> {
  const meetingId = String(form.get("meetingId") ?? "");
  const body = String(form.get("body") ?? "").trim();
  if (!uuid.safeParse(meetingId).success) return { error: "Bad request." };
  if (body.length < 2) return { error: "Write a note first." };
  if (body.length > 2000) return { error: "Keep it under 2000 characters." };
  const { db, me } = await requireMe();
  const { error } = await db.from("coaching_notes").insert({ meeting_id: meetingId, author_id: me.id, body });
  if (error) return { error: "Could not save the note." };
  revalidatePath(`/meetings/${meetingId}`);
  return { ok: true };
}
