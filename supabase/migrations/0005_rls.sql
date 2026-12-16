-- RLS policies (rule 10). Never disable RLS. Service role bypasses for the worker.
create schema if not exists private;

create function private.my_role() returns user_role language sql stable security definer set search_path = public as
  $$ select role from profiles where id = auth.uid() and active $$;
create function private.my_team() returns uuid language sql stable security definer set search_path = public as
  $$ select team_id from profiles where id = auth.uid() and active $$;
create function private.my_region() returns uuid language sql stable security definer set search_path = public as
  $$ select t.region_id from profiles p join teams t on t.id = p.team_id where p.id = auth.uid() and p.active $$;
create function private.team_region(t uuid) returns uuid language sql stable security definer set search_path = public as
  $$ select region_id from teams where id = t $$;

-- Non-rep scope: sales_head sees own team, regional_head own region, admin all.
create function private.can_see_team(t uuid) returns boolean language sql stable security definer set search_path = public as $$
  select case private.my_role()
    when 'admin' then true
    when 'sales_head' then t = private.my_team()
    when 'regional_head' then private.team_region(t) = private.my_region()
    else false end
$$;
create function private.is_admin() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce(private.my_role() = 'admin', false) $$;
grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

alter table organizations enable row level security;
alter table regions enable row level security;
alter table teams enable row level security;
alter table profiles enable row level security;
alter table projects enable row level security;
alter table clients enable row level security;
alter table meetings enable row level security;
alter table recordings enable row level security;
alter table transcripts enable row level security;
alter table checklists enable row level security;
alter table scores enable row level security;
alter table coaching_notes enable row level security;
alter table outbox enable row level security;
alter table job_events enable row level security;

-- Reference data: any active user reads; admin writes.
create policy ref_read on organizations for select to authenticated using (private.my_role() is not null);
create policy ref_read on regions for select to authenticated using (private.my_role() is not null);
create policy ref_read on teams for select to authenticated using (private.my_role() is not null);
create policy ref_read on projects for select to authenticated using (private.my_role() is not null);
create policy ref_read on checklists for select to authenticated using (private.my_role() is not null);
create policy admin_all on organizations for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy admin_all on regions for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy admin_all on teams for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy admin_all on projects for all to authenticated using (private.is_admin()) with check (private.is_admin());
create policy admin_all on checklists for all to authenticated using (private.is_admin()) with check (private.is_admin());

-- Profiles
create policy p_read on profiles for select to authenticated
  using (id = auth.uid() or private.can_see_team(team_id));
create policy p_admin on profiles for all to authenticated using (private.is_admin()) with check (private.is_admin());

-- Clients: reps see clients of their own team; heads by scope.
create policy c_read on clients for select to authenticated
  using (team_id = private.my_team() or private.can_see_team(team_id));
create policy c_insert on clients for insert to authenticated
  with check (team_id = private.my_team() and private.my_role() = 'rep');
create policy c_admin on clients for all to authenticated using (private.is_admin()) with check (private.is_admin());

-- Meetings: rep own; heads by scope. Reps may create (consent enforced by NOT NULL) and edit own while logged.
create policy m_read on meetings for select to authenticated
  using (rep_id = auth.uid() or private.can_see_team(team_id));
create policy m_insert on meetings for insert to authenticated
  with check (private.my_role() = 'rep' and rep_id = auth.uid() and team_id = private.my_team() and status = 'logged' and consent_at is not null);
create policy m_update on meetings for update to authenticated
  using (rep_id = auth.uid() and status = 'logged') with check (rep_id = auth.uid() and status = 'logged');

-- Children follow meeting visibility (meetings RLS applies inside the subquery).
create policy r_read on recordings for select to authenticated using (exists (select 1 from meetings m where m.id = meeting_id));
create policy t_read on transcripts for select to authenticated using (exists (select 1 from meetings m where m.id = meeting_id));
create policy s_read on scores for select to authenticated using (exists (select 1 from meetings m where m.id = meeting_id));
create policy j_read on job_events for select to authenticated using (exists (select 1 from meetings m where m.id = meeting_id));
create policy n_read on coaching_notes for select to authenticated using (exists (select 1 from meetings m where m.id = meeting_id));
create policy n_insert on coaching_notes for insert to authenticated
  with check (author_id = auth.uid() and private.my_role() <> 'rep'
              and exists (select 1 from meetings m where m.id = meeting_id));
-- outbox: no policy for users (worker/service role only).
