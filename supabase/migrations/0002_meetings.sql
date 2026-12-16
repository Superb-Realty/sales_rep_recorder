create type meeting_status as enum
  ('logged','uploaded','normalizing','normalized','transcribing','transcribed','scoring','scored','failed');
create type meeting_type as enum ('site_visit','sample_flat','office');

create table meetings (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id),
  rep_id uuid not null references profiles(id),
  client_id uuid not null references clients(id),
  project_id uuid not null references projects(id),
  type meeting_type not null,
  status meeting_status not null default 'logged',
  failure_reason text,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  start_lat double precision,
  start_lng double precision,
  consent_at timestamptz not null,
  client_form jsonb not null default '{}'::jsonb,
  constraint failed_has_reason check (status <> 'failed' or failure_reason is not null)
);

create table recordings (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null unique references meetings(id) on delete cascade,
  team_id uuid not null references teams(id),
  source text not null check (source in ('upload','in_app')),
  original_format text,
  original_bytes bigint,
  normalized_path text,
  duration_seconds numeric,
  chunk_count int,
  manifest jsonb,
  deleted_at timestamptz
);
