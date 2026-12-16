import type { Pool } from "pg";
import type { Repo } from "./ports";

export function createRepo(pool: Pool): Repo {
  return {
    async get(id) {
      const r = await pool.query(
        `select m.id, m.team_id, m.status, r.original_path, r.normalized_path, r.transcription_job_id, r.duration_seconds
           from meetings m left join recordings r on r.meeting_id = m.id where m.id = $1`, [id]);
      const x = r.rows[0];
      return x ? { ...x, duration_seconds: x.duration_seconds === null ? null : Number(x.duration_seconds) } : null;
    },
    async transition(id, from, to) {
      const r = await pool.query("update meetings set status = $3 where id = $1 and status = any($2::meeting_status[])", [id, from, to]);
      return (r.rowCount ?? 0) > 0;
    },
    async fail(id, stage, reason) {
      await pool.query("update meetings set status = 'failed', failure_reason = $2 where id = $1 and status not in ('logged','scored','failed')", [id, `${stage}: ${reason}`.slice(0, 500)]);
      await pool.query("insert into job_events (meeting_id, stage, status, error) values ($1,$2,'failed',$3)", [id, stage, reason.slice(0, 500)]);
    },
    async event(id, stage, status, error) {
      await pool.query("insert into job_events (meeting_id, stage, status, error) values ($1,$2,$3,$4)", [id, stage, status, error ?? null]);
    },
    async saveNormalized(id, path, secs) {
      await pool.query("update recordings set normalized_path = $2, duration_seconds = $3 where meeting_id = $1", [id, path, secs]);
    },
    async clearOriginal(id) { await pool.query("update recordings set original_path = null where meeting_id = $1", [id]); },
    async saveTranscriptionJob(id, jobId) { await pool.query("update recordings set transcription_job_id = $2 where meeting_id = $1", [id, jobId]); },
    async saveTranscript(id, teamId, t) {
      await pool.query(
        `insert into transcripts (meeting_id, team_id, vendor, language_mix, segments, cost_usd) values ($1,$2,$3,$4::jsonb,$5::jsonb,$6)
         on conflict (meeting_id) do update set vendor = excluded.vendor, language_mix = excluded.language_mix, segments = excluded.segments, cost_usd = excluded.cost_usd`,
        [id, teamId, t.vendor, JSON.stringify(t.language_mix), JSON.stringify(t.segments), t.cost_usd]);
    },
    async findByVendorJob(jobId) {
      const r = await pool.query("select meeting_id from recordings where transcription_job_id = $1", [jobId]);
      return (r.rows[0]?.meeting_id as string | undefined) ?? null;
    },
    async getScoringInput(id) {
      const r = await pool.query(
        `select m.type, m.client_form, m.project_id, t.segments, rec.duration_seconds
           from meetings m join transcripts t on t.meeting_id = m.id left join recordings rec on rec.meeting_id = m.id where m.id = $1`, [id]);
      const x = r.rows[0];
      if (!x) return null;
      const c = await pool.query(
        `select c.id, c.version, c.items, c.weights, p.name as project_name from checklists c join projects p on p.id = c.project_id
          where c.project_id = $1 and c.active order by c.version desc limit 1`, [x.project_id]);
      const cl = c.rows[0];
      return {
        type: x.type, clientForm: x.client_form ?? {}, durationSeconds: x.duration_seconds === null ? null : Number(x.duration_seconds),
        segments: x.segments,
        checklist: cl ? { id: cl.id, projectName: cl.project_name, version: cl.version, items: cl.items, weights: cl.weights } : null,
      };
    },
    async hasScore(id, checklistId) {
      return ((await pool.query("select 1 from scores where meeting_id = $1 and checklist_version_id = $2", [id, checklistId])).rowCount ?? 0) > 0;
    },
    async saveScore(s) {
      await pool.query(
        `insert into scores (meeting_id, team_id, checklist_version_id, overall, areas, flags, summary, coaching, model, cost_usd, rep_speaker, quality)
         values ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8::jsonb,$9,$10,$11,$12::jsonb)
         on conflict (meeting_id, checklist_version_id) do nothing`,
        [s.meetingId, s.teamId, s.checklistId, s.final.overall, JSON.stringify(s.final.areas), JSON.stringify(s.final.flags), s.final.summary,
         JSON.stringify(s.final.coaching), s.model, s.costUsd, s.final.repSpeaker, JSON.stringify(s.quality)]);
    },
    async listTranscribing() {
      return (await pool.query("select id from meetings where status = 'transcribing'")).rows.map((x) => x.id as string);
    },
  };
}
