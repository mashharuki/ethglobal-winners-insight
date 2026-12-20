-- 使い捨て DB 専用。複数受賞、ファイナリストのみ、未受賞、作品なしを検証する。
with new_events as (
  insert into events(slug) values ('api2099'), ('empty2099') on conflict do nothing
), new_sponsors as (
  insert into sponsors(id, name) values ('api-lab', 'API LAB'), ('api-final', 'Final')
  on conflict do nothing
), new_tags as (
  insert into project_tags(project_id,kind,tag,source) values ('api01','tech','infra','dict')
  on conflict do nothing
), new_projects as (
  insert into projects(id, slug, event_slug, title, url, is_winner, is_finalist)
  select id, id, 'api2099', id, 'https://ethglobal.com/showcase/test-' || id, winner, finalist
  from (values ('api01', true, false), ('api02', true, true), ('api03', false, false))
    as entries(id, winner, finalist)
  on conflict do nothing
)
insert into project_prizes(project_id, sponsor_id, prize_name, is_finalist, raw) values
  ('api01', 'api-lab', 'A', false, 'API Lab - A'),
  ('api01', 'api-lab', 'B', false, 'API Lab - B'),
  ('api02', 'api-final', 'Finalist', true, 'Finalist')
on conflict do nothing;
