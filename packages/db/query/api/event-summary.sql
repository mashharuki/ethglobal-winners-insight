-- $1 は大会の slug。作品数は賞の数だけ重複しないよう、作品単位で集計する。
with entries as (
  select id, is_winner, is_finalist from projects where event_slug = $1
), awards as (
  -- ファイナリストは大会の受賞数には含め、スポンサー賞からは除く。
  -- 大会間で共有する sponsors.name は表記が変わるため、受賞当時の原文を優先する。
  -- parseDetail と同じく最初の「 - 」までがスポンサー名。区切りがない場合は登録名を使う。
  select p.project_id, case when strpos(p.raw, ' - ') > 1
    then trim(split_part(p.raw, ' - ', 1)) else s.name end as sponsor
  from project_prizes p join entries e on e.id = p.project_id
  join sponsors s on s.id = p.sponsor_id
  where not p.is_finalist
), ranking as (
  -- 同じ作品が同じスポンサーから複数受賞しても作品数は 1 件。
  select sponsor, count(*) as prizes, count(distinct a.project_id) as projects
  from awards a group by sponsor
)
-- 登録済みの大会は作品が 0 件でも返す。未登録の場合だけ結果が 0 行になる。
select ev.slug as "eventSlug",
  count(e.id)::int as submissions,
  count(*) filter (where e.is_winner)::int as winners,
  count(*) filter (where e.is_finalist)::int as finalists,
  count(*) filter (where e.is_winner and e.id in (
    select project_id from awards group by project_id having count(*) >= 2
  ))::int as "multiPrizeWinners",
  coalesce((select json_agg(r) from ranking r), '[]') as sponsors
from events ev left join entries e on true
where ev.slug = $1
group by ev.slug;
