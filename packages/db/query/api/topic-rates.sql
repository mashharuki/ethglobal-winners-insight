-- $1 が空なら受賞記録のある全大会、指定時は該当する大会だけを対象にする。
-- $2 は比較したい英単語・フレーズの配列。モデルの入力を正規表現として実行しない。
with eligible as (
  select event_slug from projects
  where ($1::text is null or event_slug=$1)
  group by event_slug having bool_or(is_winner)
), entries as materialized (
  select p.id, p.is_winner,
    ' ' || regexp_replace(lower(p.title || ' ' || coalesce(p.tagline,'')), '[^a-z0-9]+',' ','g') || ' ' as words
  from projects p join eligible using(event_slug)
), topics as (
  select lower(term) as label, min(pos) as position
  from unnest($2::text[]) with ordinality as input(term,pos)
  group by lower(term)
)
-- 全体の分母は重複なし。複数テーマに一致する作品は各行に1回ずつ数える。
select label, submissions, winners from (
select '全体' as label, count(*)::int as submissions, count(*) filter(where is_winner)::int as winners, 0 as position
from entries
union all
select t.label, count(e.id)::int, count(*) filter(where e.is_winner)::int, t.position
from topics t left join entries e on strpos(e.words,' ' || t.label || ' ') > 0
group by t.label,t.position
) as totals order by position;
