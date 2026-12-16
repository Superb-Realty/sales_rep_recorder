create type user_role as enum ('rep','sales_head','regional_head','admin');

create table organizations (id uuid primary key default gen_random_uuid(), name text not null);
create table regions (id uuid primary key default gen_random_uuid(), org_id uuid not null references organizations(id), name text not null);
create table teams (id uuid primary key default gen_random_uuid(), region_id uuid not null references regions(id), name text not null);
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  team_id uuid not null references teams(id),
  role user_role not null default 'rep',
  active boolean not null default true
);
create table projects (id uuid primary key default gen_random_uuid(), org_id uuid not null references organizations(id), name text not null);
create table clients (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references teams(id),
  org_id uuid not null references organizations(id),
  name text not null,
  phone text not null,
  lead_source text,
  unique (org_id, phone)
);
