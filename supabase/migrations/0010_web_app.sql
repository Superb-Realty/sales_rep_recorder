-- M6. Decisions awaiting approval (data-model additions):
--   profiles.display_name: so heads can tell reps apart (profiles had no name).
--   playback_events: build.md section 9 requires logging each audio playback; nothing existing fits.
alter table profiles add column display_name text;

create table playback_events (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references meetings(id) on delete cascade,
  team_id uuid not null references teams(id),
  user_id uuid not null references profiles(id),
  at_seconds numeric,
  created_at timestamptz not null default now()
);
create index playback_events_meeting on playback_events(meeting_id, created_at);
create trigger t_pe before insert on playback_events for each row execute function set_team_from_meeting();

alter table playback_events enable row level security;
-- Heads (never reps) may log their own playback, only on meetings they can see.
create policy pe_insert on playback_events for insert to authenticated
  with check (user_id = auth.uid() and private.my_role() <> 'rep'
              and exists (select 1 from meetings m where m.id = meeting_id));
create policy pe_read on playback_events for select to authenticated
  using (user_id = auth.uid() or private.is_admin());
