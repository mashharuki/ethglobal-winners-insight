-- 賞の重複は exists で除外し、資料がない作品も母数に含める。
with eligible as materialized (
 select p.id, p.title, p.event_slug from projects p
 where p.is_winner and ($2::text is null or p.event_slug=$2)
 and ($4::text is null or p.id=$4)
 and (($3::text is null and $5::text is null) or exists (
   select 1 from project_prizes a where a.project_id=p.id
   and ($3 is null or a.sponsor_id=$3) and ($5 is null or lower(a.prize_name)=lower($5))
 ))
), evidence as materialized (
 select e.*, m.kind, m.status, m.feature, m.url, m.locator, m.revision
 from eligible e join winner_materials m on m.project_id=e.id
 where m.kind=any($1::text[]) and m.status in ('verified','no_match')
), counts as (
 select k.kind, count(distinct e.id)::int as reviewed
 from unnest($1::text[]) k(kind) left join evidence e using(kind) group by k.kind
), examples as (
 select kind, feature, count(distinct id)::int as hits,
 (array_agg(json_build_object('title',title,'event',event_slug,'url',url,'locator',locator,'revision',revision)
 order by id, url, locator))[1] as example
 from evidence where status='verified' group by kind, feature
)
select c.kind, (select count(*)::int from eligible) as total, c.reviewed,
 x.feature, x.hits, x.example
from counts c left join examples x using(kind)
order by c.kind, x.hits desc, x.feature
