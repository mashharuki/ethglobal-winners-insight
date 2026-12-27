-- 取得に失敗した発行元も時刻を返す。公開日とクロール日を区別する。
select r.publisher, r.succeeded_at as "checked", r.ok,
       a.url, a.title, a.summary, to_char(a.published_on,'YYYY-MM-DD') as "published"
from trend_refresh r left join trend_news a on a.publisher=r.publisher
 and a.fetched_at=r.succeeded_at
 and a.published_on between (now() at time zone 'UTC')::date - 89 and (now() at time zone 'UTC')::date
order by a.published_on desc nulls last, a.url
