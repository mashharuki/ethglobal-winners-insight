-- 開催日不明の大会と作品ゼロの大会も一覧に含める。
select e.slug as "eventSlug", coalesce(e.name,e.slug) as name,
       to_char(e.started_on,'YYYY-MM-DD') as "startedOn",
       count(p.id)::int as submissions, count(*) filter (where p.is_winner)::int as winners,
       count(*) filter (where p.is_finalist)::int as finalists
from events e left join projects p on p.event_slug=e.slug
group by e.slug order by e.started_on desc nulls last, e.slug;
