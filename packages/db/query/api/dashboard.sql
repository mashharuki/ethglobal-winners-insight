-- 複数受賞した作品の重複を避けるため、作品と賞は別に数える。
select (select count(*)::int from events) as events,
       count(*)::int as submissions,
       count(*) filter (where is_winner)::int as winners,
       count(*) filter (where is_finalist)::int as finalists,
       (select count(distinct sponsor_id)::int from project_prizes where not is_finalist) as sponsors,
       (select count(*)::int from project_prizes where not is_finalist) as prizes
from projects;
