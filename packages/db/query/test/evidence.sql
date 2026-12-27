-- 授賞数と資料数が違っても、1作品として集計する。
with refresh as (
  insert into trend_refresh(publisher, succeeded_at, ok)
  values ('ef', now(), true), ('base', now(), true)
  on conflict (publisher) do update set succeeded_at=now(), ok=true
), articles as (
  insert into trend_news(url,publisher,published_on,title,summary)
  values ('https://www.base.org/blog/example','base',(now() at time zone 'UTC')::date,'NFT news','Sample update'),
         ('https://www.base.org/blog/old','base',(now() at time zone 'UTC')::date - 90,'Wallet news','Old update')
  on conflict (url) do update set fetched_at=now()
)
insert into winner_materials(project_id, kind, url, locator, feature, status, input_hash)
values
 ('api01','presentation','https://docs.google.com/presentation/d/example/edit#slide=id.test','Slide 2','demo','verified','sample'),
 ('api02','presentation','','','','no_captions','sample')
on conflict do nothing;
