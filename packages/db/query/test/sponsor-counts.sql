-- ファイナリスト枠を除き、スポンサー名ごとに受賞記録を数える。
-- 同じ作品が同じスポンサーから2つの賞を受けた場合は2件と数える。
select s.name, count(*)::int as n
from project_prizes p
join sponsors s on s.id = p.sponsor_id
where not p.is_finalist
group by s.name;
