create index meetings_team_started on meetings(team_id, started_at);
create index meetings_status on meetings(status);
create index meetings_client on meetings(client_id);

create view missing_audio_meetings with (security_invoker = true) as
  select * from meetings where status = 'logged' and started_at < now() - interval '24 hours';
