insert into organizations (id, name) values ('00000000-0000-0000-0000-000000000001','Superb Realty') on conflict do nothing;
insert into regions (id, org_id, name) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','Mumbai') on conflict do nothing;
insert into teams (id, region_id, name) values
 ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000a1','Team A'),
 ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000a1','Team B') on conflict do nothing;
insert into projects (id, org_id, name) values ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-000000000001','Sample Project') on conflict do nothing;
insert into checklists (project_id, version, items, weights, active) values
 ('00000000-0000-0000-0000-0000000000c1', 1,
  '[{"id":"intro","label":"Introduces self and company"},{"id":"needs","label":"Asks about budget and needs"},{"id":"usp","label":"Explains project USPs"},{"id":"price","label":"Discusses pricing and payment plan"},{"id":"next","label":"Agrees a next step"}]',
  '{"intro":1,"needs":2,"usp":2,"price":2,"next":3}', true) on conflict do nothing;
