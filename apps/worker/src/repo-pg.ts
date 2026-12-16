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
    async listTranscribing() {
      return (await pool.query("select id from meetings where status = 'transcribing'")).rows.map((x) => x.id as string);
    },
  };
}
