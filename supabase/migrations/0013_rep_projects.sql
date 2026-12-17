-- Which projects each rep may log meetings for, and a sales-head-safe way to create projects.
create table rep_projects (
  rep_id uuid not null references profiles(id) on delete cascade,
  project_id uuid not null references projects(id) on delete cascade,
  team_id uuid not null references teams(id),
  created_at timestamptz not null default now(),
  primary key (rep_id, project_id)
);
create index rep_projects_team on rep_projects(team_id);
alter table rep_projects enable row level security;

-- Reps read their own assignments; heads read their scope; sales heads/admins manage reps of their own team.
create policy rp_read on rep_projects for select to authenticated
  using (rep_id = auth.uid() or private.can_see_team(team_id));
create policy rp_write on rep_projects for insert to authenticated
  with check (private.my_role() in ('sales_head','admin') and private.can_see_team(team_id)
              and exists (select 1 from profiles p where p.id = rep_id and p.team_id = rep_projects.team_id and p.role = 'rep'));
create policy rp_delete on rep_projects for delete to authenticated
  using (private.my_role() in ('sales_head','admin') and private.can_see_team(team_id));

-- Existing reps keep access to every existing project (nothing disappears from their phones).
insert into rep_projects (rep_id, project_id, team_id)
select p.id, pr.id, p.team_id
from profiles p
join teams t on t.id = p.team_id join regions r on r.id = t.region_id
join projects pr on pr.org_id = r.org_id
where p.role = 'rep'
on conflict do nothing;

-- Sales head creates a project. Scoring needs an active checklist per project, so the new project starts
-- with a copy of the organisation's most recent active checklist (editable later as data, versioned).
create function create_project(p_name text) returns uuid language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_id uuid; v_name text := btrim(p_name);
begin
  if private.my_role() not in ('sales_head','admin') then raise exception 'not allowed'; end if;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 80 then raise exception 'project name must be 2 to 80 characters'; end if;
  select r.org_id into v_org from profiles p join teams t on t.id = p.team_id join regions r on r.id = t.region_id where p.id = auth.uid();
  if exists (select 1 from projects where org_id = v_org and lower(name) = lower(v_name)) then raise exception 'a project with this name already exists'; end if;
  insert into projects (org_id, name) values (v_org, v_name) returning id into v_id;
  insert into checklists (project_id, version, items, weights, active)
    select v_id, 1, c.items, c.weights, true
    from checklists c join projects pr on pr.id = c.project_id
    where pr.org_id = v_org and c.active order by c.version desc limit 1;
  return v_id;
end $$;
revoke all on function create_project(text) from public;
grant execute on function create_project(text) to authenticated;
