import type { TranscriptSegment } from "@sr/shared";
import type { Checklist } from "./schema";

export const INSTRUCTIONS = `You evaluate in-person real-estate sales meetings for a Mumbai developer. You are given a diarized transcript and a pitch checklist, and you produce a coaching scorecard for the sales head.

How to work:
1. The transcript is machine-generated from phone audio. It may mix Hindi, Marathi and English (Devanagari or Roman script), and may contain recognition errors, background-noise fragments and wrong speaker labels. Be fair to the rep: do not penalise obvious transcription noise.
2. Identify which speaker label is the sales representative (the person presenting the project, answering questions, quoting prices). Return it as rep_speaker.
3. Score EVERY checklist item exactly once, using the item id as given, with an integer from 0 to 10: 0 = not done at all, 5 = partly or weakly done, 10 = done thoroughly and well. Judge only what is in the transcript. If there is no evidence for an item, score it low and say so. Never invent evidence.
4. Add flags for the most important moments (at most 8): "strength", "gap" (a missed or mishandled opportunity) or "compliance" (a risky or misleading statement, for example a guarantee about returns or an unverified legal claim). Every flag MUST cite the transcript segment by its index and include a quote copied VERBATIM from that segment's text, in its original script. Do not translate, correct or paraphrase the quote. If you cannot quote it, do not flag it.
5. Never infer or comment on the client's age, religion, caste, income, family status or similar personal traits from voice or words. Use only the explicit client form values given.
6. Write reasoning, summary and coaching in simple English. Coaching suggestions must be specific and actionable (at most 5).

Return only the structured result.`;

export interface PromptMeeting { type: string; clientForm: Record<string, unknown> }

/** Stable prefix: instructions + checklist. Identical for every meeting on the same checklist version, so it is cacheable. */
export function buildSystemPrompt(c: Checklist): string {
  const items = c.items.map((i) => ({ id: i.id, label: i.label, ...(i.description ? { description: i.description } : {}), weight: c.weights[i.id] ?? 1 }));
  return `${INSTRUCTIONS}\n\nCHECKLIST${c.projectName ? ` (project: ${c.projectName})` : ""}, version ${c.version}:\n${JSON.stringify(items, null, 2)}`;
}

const mmss = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Variable part: only the transcript and the post-meeting form. No client name or phone is ever sent. */
export function buildUserPrompt(segments: TranscriptSegment[], m: PromptMeeting): string {
  const lines = segments.map((s, i) => `[#${i} ${mmss(s.start)} ${s.speaker}] ${s.text}`);
  return `Meeting type: ${m.type}\nPost-meeting form (filled by the rep): ${JSON.stringify(m.clientForm)}\n\nTRANSCRIPT (format: [#segment-index mm:ss speaker] text):\n${lines.join("\n")}`;
}
