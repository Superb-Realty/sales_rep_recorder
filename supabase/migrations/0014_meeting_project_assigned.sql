-- A rep may log a meeting only for a project the sales head assigned to them (0013).
drop policy m_insert on meetings;
create policy m_insert on meetings for insert to authenticated
  with check (private.my_role() = 'rep' and rep_id = auth.uid() and team_id = private.my_team() and status = 'logged' and consent_at is not null
              and exists (select 1 from rep_projects rp where rp.rep_id = auth.uid() and rp.project_id = meetings.project_id));
