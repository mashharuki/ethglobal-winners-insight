-- 開催年ごとの集計。開催日が未登録の大会は year=null にまとめる。
select extract(year from e.started_on)::int as year,
       count(distinct e.slug)::int as events, count(p.id)::int as submissions,
       count(*) filter (where p.is_winner)::int as winners,
       count(*) filter (where p.is_finalist)::int as finalists
from events e left join projects p on p.event_slug=e.slug
group by 1 order by 1 nulls last;
