create table transcripts (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null unique references meetings(id) on delete cascade,
  team_id uuid not null references teams(id),
  vendor text not null,
  language_mix jsonb,
  segments jsonb not null
);
create table checklists (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects(id),
  version int not null,
  items jsonb not null,
  weights jsonb not null,
  active boolean not null default false,
  unique (project_id, version)
);
create table scores (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references meetings(id) on delete cascade,
  team_id uuid not null references teams(id),
  checklist_version_id uuid not null references checklists(id),
  overall numeric not null,
  areas jsonb not null,
  flags jsonb not null default '[]'::jsonb,
  summary text,
  coaching jsonb,
  model text,
  cost_usd numeric,
  unique (meeting_id, checklist_version_id)
);
create table coaching_notes (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references meetings(id) on delete cascade,
  team_id uuid not null references teams(id),
  author_id uuid not null references profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);
create table outbox (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references teams(id),
  channel text not null check (channel in ('whatsapp','email')),
  recipient text not null,
  payload jsonb not null,
  status text not null default 'pending',
  attempts int not null default 0,
  dedupe_key text unique
);
create table job_events (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references meetings(id) on delete cascade,
  team_id uuid not null references teams(id),
  stage text not null,
  status text not null,
  error text,
  created_at timestamptz not null default now()
);

-- Child rows inherit team_id from their meeting (rule 10).
create function set_team_from_meeting() returns trigger language plpgsql as $$
begin
  select team_id into new.team_id from meetings where id = new.meeting_id;
  return new;
end $$;
create trigger t_rec before insert on recordings for each row execute function set_team_from_meeting();
create trigger t_tr before insert on transcripts for each row execute function set_team_from_meeting();
create trigger t_sc before insert on scores for each row execute function set_team_from_meeting();
create trigger t_cn before insert on coaching_notes for each row execute function set_team_from_meeting();
create trigger t_je before insert on job_events for each row execute function set_team_from_meeting();
