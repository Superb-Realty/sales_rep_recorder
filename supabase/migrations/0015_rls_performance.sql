-- Same access rules, evaluated once per query instead of once per row (found by the 48,000-meeting stress test:
-- a sales head's "newest 50 meetings" took ~6.8 s because private.can_see_team() ran for every row).

-- The set of teams the caller may see beyond their own rows: all (admin), own team (sales head), own region (regional head).
create function private.visible_teams() returns setof uuid language sql stable security definer set search_path = public as $$
  select t.id from teams t where case private.my_role()
    when 'admin' then true
    when 'sales_head' then t.id = private.my_team()
    when 'regional_head' then t.region_id = private.my_region()
    else false end
$$;
grant execute on function private.visible_teams() to authenticated;

create index meetings_rep_started on meetings(rep_id, started_at desc);

drop policy p_read on profiles;
create policy p_read on profiles for select to authenticated
  using (id = (select auth.uid()) or team_id in (select private.visible_teams()));
drop policy c_read on clients;
create policy c_read on clients for select to authenticated
  using (team_id = (select private.my_team()) or team_id in (select private.visible_teams()));
drop policy m_read on meetings;
create policy m_read on meetings for select to authenticated
  using (rep_id = (select auth.uid()) or team_id in (select private.visible_teams()));
drop policy rp_read on rep_projects;
create policy rp_read on rep_projects for select to authenticated
  using (rep_id = (select auth.uid()) or team_id in (select private.visible_teams()));
