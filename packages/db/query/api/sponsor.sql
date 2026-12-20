-- $1 のスポンサー賞を大会ごとにまとめ、総数と内訳を返す。
with breakdown as (
  select p.event_slug as "eventSlug", count(*)::int as prizes,
         count(distinct p.id)::int as projects,
         -- 同じ賞を複数作品が受賞した場合、賞名は一度だけ表示する。
         array_agg(distinct a.prize_name order by a.prize_name) as "awardNames"
  from project_prizes a join projects p on p.id=a.project_id
  where a.sponsor_id=$1 and not a.is_finalist group by p.event_slug
)
select s.id,s.name,sum(b.prizes)::int as prizes,sum(b.projects)::int as projects,
       count(*)::int as events,json_agg(b order by b."eventSlug") as breakdown
from sponsors s cross join breakdown b where s.id=$1 group by s.id;
