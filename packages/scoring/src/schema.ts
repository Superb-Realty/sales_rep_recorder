import { z } from "zod";

/** A checklist is data in the DB (rule 9). `items` and `weights` are jsonb on `checklists`. */
export const checklistItemSchema = z.object({ id: z.string().min(1), label: z.string().min(1), description: z.string().optional() });
export const checklistSchema = z.object({
  id: z.string().min(1),                          // checklists.id == checklist_version_id stored on every score
  projectName: z.string().optional(),
  version: z.number().int(),
  items: z.array(checklistItemSchema).min(1),
  weights: z.record(z.string(), z.number().nonnegative()),
});
export type Checklist = z.infer<typeof checklistSchema>;

/**
 * What the model must return. Kept to plain types so it works as a structured-output schema;
 * every business rule (scale, known ids, verbatim quotes) is enforced by validateScore().
 */
export const modelScoreSchema = z.object({
  rep_speaker: z.string().describe("Speaker label of the sales representative, e.g. S1"),
  areas: z.array(z.object({
    id: z.string().describe("Checklist item id, exactly as given"),
    score: z.number().describe("Integer 0-10"),
    reasoning: z.string().describe("One or two sentences, in English"),
  })),
  flags: z.array(z.object({
    kind: z.enum(["strength", "gap", "compliance"]),
    area_id: z.string(),
    segment: z.number().describe("Index of the transcript segment the quote comes from"),
    quote: z.string().describe("Verbatim words copied from that segment, original script"),
    note: z.string().describe("Why this matters, in English"),
  })),
  summary: z.string().describe("3-5 sentence summary of the pitch, in English"),
  coaching: z.array(z.object({ area_id: z.string(), suggestion: z.string() })),
});
export type ModelScore = z.infer<typeof modelScoreSchema>;

/** What we store: verified, with timestamps derived from the transcript, never trusted from the model (rule 12). */
export interface StoredFlag { kind: "strength" | "gap" | "compliance"; area_id: string; segment: number; timestamp: number; speaker: string; quote: string; note: string }
export interface StoredArea { id: string; label: string; score: number; weight: number; reasoning: string }
export interface FinalScore {
  overall: number;                  // 0-100, weighted, computed here not by the model
  areas: StoredArea[];
  flags: StoredFlag[];
  summary: string;
  coaching: { area_id: string; suggestion: string }[];
  repSpeaker: string;
  droppedFlags: number;
}
