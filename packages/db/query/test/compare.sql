-- 比較専用の架空データ。各社 5 作品。重複受賞と未採点の除外も確認する。
with e as (
 insert into events(slug) values ('compare2099') on conflict do nothing
), s as (
 insert into sponsors(id,name) values ('judge-a','Alpha'),('judge-b','Beta') on conflict do nothing
), p as (
 insert into projects(id,slug,event_slug,title,url,is_winner)
 select 'sc'||lpad(i::text,3,'0'),'sample','compare2099','Sample','https://example.org',i>=5
 from generate_series(1,10) i on conflict do nothing
), prizes as (
 insert into project_prizes(project_id,sponsor_id,prize_name,raw)
 select 'sc'||lpad(i::text,3,'0'),sponsor,sponsor,sponsor||i
 from (values ('judge-a',5),('judge-b',6)) t(sponsor,first_id)
 cross join lateral generate_series(first_id,first_id+4) i
 union all select 'sc005','judge-a','second','duplicate'
 on conflict do nothing
)
insert into project_insights(project_id,mode,fingerprint,model_id,summary_ja,review,input_tokens,output_tokens,analyzed_at)
select 'sc'||lpad(i::text,3,'0'),'score','test','test','private-note',
 jsonb_build_object('scores',jsonb_build_object('technicality',case when i<=5 then 2 else 5 end,
 'originality',case when i in (5,6,7,8) then 4 else 2 end)),0,0,now()
from generate_series(1,10) i on conflict do nothing;
