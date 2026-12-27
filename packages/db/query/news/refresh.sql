-- 記事と最終成功日時を同時に反映する。途中で失敗した場合は両方とも更新しない。
with stored as (
  insert into trend_news(url, publisher, published_on, title, summary)
  select url, $1, "publishedOn", title, summary
  from jsonb_to_recordset($2::jsonb) as news(url text, "publishedOn" date, title text, summary text)
  on conflict (url) do update set published_on = excluded.published_on,
    title = excluded.title, summary = excluded.summary, fetched_at = now()
  returning publisher
)
insert into trend_refresh(publisher, succeeded_at, ok)
select distinct publisher, now(), true from stored
on conflict (publisher) do update set succeeded_at = now(), ok = true;
