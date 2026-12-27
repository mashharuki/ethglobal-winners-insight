-- UTC 日付の境界と、開催日・受賞記録の欠損を区別するための架空大会。
with cutoff as (
  select (now() at time zone 'UTC')::date + 1 as tomorrow
), dated as (
  insert into events(slug,started_on)
  select slug,day from cutoff cross join lateral (values
    ('period-recent',tomorrow - interval '12 months'),
    ('period-previous',tomorrow - interval '24 months'),
    ('period-old',tomorrow - interval '24 months' - interval '1 day'),
    ('period-next',tomorrow),
    ('period-unknown',null),
    ('period-pending',tomorrow - 1)
  ) as days(slug,day)
  on conflict (slug) do update set started_on=excluded.started_on
  returning slug
)
insert into projects(id,slug,event_slug,title,tagline,url,is_winner)
select 'p' || lpad((row_number() over(order by slug))::text,4,'0'),slug,slug,'PeriodToken','PeriodDemo','https://example.org',slug <> 'period-pending'
from dated
union all
select 'p0007','extra','period-recent','PeriodToken','PeriodDemos','https://example.org',false
on conflict do nothing;
