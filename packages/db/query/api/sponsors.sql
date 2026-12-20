-- 大会横断のランキングでは正規化済みスポンサー ID を利用する。
select s.id, s.name, count(*)::int as prizes, count(distinct a.project_id)::int as projects,
       count(distinct p.event_slug)::int as events
from sponsors s join project_prizes a on a.sponsor_id=s.id
join projects p on p.id=a.project_id
where not a.is_finalist
group by s.id order by prizes desc,s.id;
