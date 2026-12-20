-- 定性レビューと比較用の採点は別に保存する。再実行しても既存の分析を残す。
alter table project_insights drop constraint if exists project_insights_mode_check;
alter table project_insights add constraint project_insights_mode_check check (mode in ('judge','summary','score'));

-- 提出文の審査メモは非公開のまま、比較に必要な集計だけを閲覧用ロールに渡す。
-- 受賞記録が 1 件もない大会を「全員が落選」として扱わない。
create or replace view judge_comparison as
with scored as (
  select p.id, p.is_winner, (i.review is not null or exists (select 1 from project_insights j where j.project_id=p.id and j.mode='judge')) as reviewed,
         case when i.review->'scores'->>'technicality' ~ '^[1-5]$'
           then (i.review->'scores'->>'technicality')::int end as technicality,
         case when i.review->'scores'->>'originality' ~ '^[1-5]$'
           then (i.review->'scores'->>'originality')::int end as originality
  from projects p
  left join project_insights i on i.project_id=p.id and i.mode='score'
  where exists (select 1 from projects w where w.event_slug=p.event_slug and w.is_winner)
), awards as (
  -- 同じスポンサーから複数受賞しても、比較の分母は 1 作品。
  select distinct sponsor_id,project_id from project_prizes where not is_finalist
)
select 'coverage' as metric, 'all' as label, count(*)::int as sample,
       count(*) filter (where reviewed)::int as positive
from scored
union all
select 'difficulty',technicality::text,count(*)::int,count(*) filter(where is_winner)::int
from scored where technicality is not null group by technicality
union all
select 'originality',s.name,count(*)::int,count(*) filter(where originality>=4)::int
from scored p join awards a on p.id=a.project_id join sponsors s on s.id=a.sponsor_id
where originality is not null group by s.id
union all
select 'originalityCoverage','all',count(originality)::int,count(*) filter(where originality>=4)::int
from scored;
