-- M3: private audio bucket, upload RLS, and the completion RPC.
-- Decision: recordings.original_path added so the worker knows what to normalize and delete.
alter table recordings add column original_path text;

insert into storage.buckets (id, name, public, file_size_limit)
values ('meeting-audio', 'meeting-audio', false, 209715200)
on conflict (id) do nothing;

-- Object path convention: {team_id}/{meeting_id}/original.{ext}
create function private.audio_path_meeting(p_name text) returns uuid
language sql immutable as $$
  select case when p_name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/original\.[a-z0-9]{1,8}$'
              then split_part(p_name, '/', 2)::uuid end
$$;

create function private.can_upload_audio(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from meetings m
    where m.id = private.audio_path_meeting(p_name)
      and m.team_id::text = split_part(p_name, '/', 1)
      and m.rep_id = auth.uid()
      and m.status = 'logged'
      and m.consent_at is not null)
$$;

create function private.can_read_audio(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from meetings m
    where m.id = private.audio_path_meeting(p_name)
      and (m.rep_id = auth.uid() or private.can_see_team(m.team_id)))
$$;
grant execute on function private.audio_path_meeting(text), private.can_upload_audio(text), private.can_read_audio(text) to authenticated;

create policy audio_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'meeting-audio' and private.can_upload_audio(name));
create policy audio_select on storage.objects for select to authenticated
  using (bucket_id = 'meeting-audio' and private.can_read_audio(name));
-- No update/delete policies for users: only the worker (service role) deletes originals.

-- Idempotent completion: logged -> uploaded, one recordings row, one queue message.
create function complete_upload(p_meeting uuid, p_path text, p_format text, p_bytes bigint)
returns meeting_status language plpgsql security definer set search_path = public as $$
declare m meetings;
begin
  select * into m from meetings where id = p_meeting and rep_id = auth.uid() for update;
  if not found then raise exception 'meeting not found or not yours' using errcode = '42501'; end if;
  if m.consent_at is null then raise exception 'consent required' using errcode = '42501'; end if;
  if m.status <> 'logged' then return m.status; end if;  -- already completed: no duplicates
  if private.audio_path_meeting(p_path) is distinct from p_meeting or split_part(p_path,'/',1) <> m.team_id::text then
    raise exception 'bad path' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'meeting-audio' and name = p_path) then
    raise exception 'object not uploaded' using errcode = '22023';
  end if;
  insert into recordings (meeting_id, team_id, source, original_format, original_bytes, original_path)
    values (p_meeting, m.team_id, 'upload', p_format, p_bytes, p_path)
    on conflict (meeting_id) do nothing;
  update meetings set status = 'uploaded' where id = p_meeting;
  perform pgmq.send('pipeline', jsonb_build_object('job','normalize','meeting_id',p_meeting,'original_path',p_path));
  return 'uploaded';
end $$;
revoke all on function complete_upload(uuid,text,text,bigint) from public, anon;
grant execute on function complete_upload(uuid,text,text,bigint) to authenticated;
