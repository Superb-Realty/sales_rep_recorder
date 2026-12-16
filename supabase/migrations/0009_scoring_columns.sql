-- M5. Decision: scores.rep_speaker (which diarized speaker is the rep) and scores.quality
-- (deterministic transcript-quality facts and validation stats, shown beside the scorecard).
alter table scores add column rep_speaker text;
alter table scores add column quality jsonb not null default '{}'::jsonb;
