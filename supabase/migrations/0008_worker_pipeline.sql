-- M4: worker support.
-- Decisions: recordings.transcription_job_id (vendor job id, for polling/callback lookup),
-- transcripts.cost_usd (per-meeting cost logging), normalized audio readable via the same path rules.
alter table recordings add column transcription_job_id text;
create index recordings_transcription_job on recordings(transcription_job_id) where transcription_job_id is not null;
alter table transcripts add column cost_usd numeric;

create or replace function private.audio_path_meeting(p_name text) returns uuid
language sql immutable as $$
  select case when p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(original|normalized)\.[a-z0-9]{1,8}$'
              then split_part(p_name, '/', 2)::uuid end
$$;

-- Only the phone's original may be uploaded by a rep; normalized files come from the worker only.
create or replace function private.can_upload_audio(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_name ~ '/original\.' and exists (
    select 1 from meetings m
    where m.id = private.audio_path_meeting(p_name)
      and m.team_id::text = split_part(p_name, '/', 1)
      and m.rep_id = auth.uid()
      and m.status = 'logged'
      and m.consent_at is not null)
$$;
