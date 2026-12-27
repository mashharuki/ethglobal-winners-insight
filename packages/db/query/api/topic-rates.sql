-- $1 は任意の大会、$2 は英単語・フレーズ。$3 が true のときだけ開催日で期間を分ける。
-- UTC の今日を含め、明日を上端とする半開区間。全年では開催日不明の大会も含める。
with cutoff as (
  select (now() at time zone 'UTC')::date + 1 as until_day
), periods as (
  select 'current' as period, until_day - interval '12 months' as since, until_day as until_day
  from cutoff where $3::boolean
  union all
  select 'previous', until_day - interval '24 months', until_day - interval '12 months'
  from cutoff where $3
  union all
  select 'all', null, null where not $3
), eligible as (
  select d.period, e.slug
  from events e join periods d on d.period='all' or (e.started_on >= d.since and e.started_on < d.until_day)
  where ($1::text is null or e.slug=$1)
    and exists (select 1 from projects w where w.event_slug=e.slug and w.is_winner)
), entries as materialized (
  select e.period, p.id, p.is_winner,
    ' ' || regexp_replace(lower(p.title || ' ' || coalesce(p.tagline,'')), '[^a-z0-9]+',' ','g') || ' ' as words
  from projects p join eligible e on p.event_slug=e.slug
), topics as (
  select '全体' as label, 0 as position
  union all
  select lower(term), min(pos)
  from unnest($2::text[]) with ordinality as input(term,pos)
  group by lower(term)
)
-- 全体の分母は重複なし。複数テーマに一致する作品は各行に1回ずつ数える。
select d.period, t.label, count(e.id)::int as submissions, count(*) filter(where e.is_winner)::int as winners
from periods d cross join topics t
left join entries e on e.period=d.period and (t.position=0 or strpos(e.words,' ' || t.label || ' ') > 0)
group by d.period,t.label,t.position
order by d.period,t.position;
