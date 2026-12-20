-- $1 大会、$2 スポンサー、$3 タグ、$4 受賞、$5 ファイナリスト、$6 検索語。
-- EXISTS で複数の賞・タグによる重複を防ぐ。検索語の % と _ は通常の文字として扱う。
with matches as (
  select p.id, p.title, p.url, p.tagline, p.event_slug as "eventSlug",
         p.is_winner as "isWinner", p.is_finalist as "isFinalist"
  from projects p
  where ($1::text is null or p.event_slug=$1)
    and ($2::text is null or exists (
      select 1 from project_prizes a where a.project_id=p.id and not a.is_finalist and a.sponsor_id=$2))
    and ($3::text is null or exists (
      select 1 from project_tags t where t.project_id=p.id and t.tag=$3))
    and ($4::boolean is null or p.is_winner=$4)
    and ($5::boolean is null or p.is_finalist=$5)
    and ($6::text is null or strpos(lower(p.title || ' ' || coalesce(p.tagline,'')),lower($6))>0)
)
-- $7 件数、$8 開始位置。範囲外のページでも全件数を返す。
select count(*)::int as total, $7::int as "limit", $8::int as "offset",
       coalesce((select json_agg(page order by id) from (
         select * from matches order by id limit $7 offset $8
       ) page),'[]') as items
from matches;
