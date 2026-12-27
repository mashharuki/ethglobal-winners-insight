create table if not exists trend_news (
  url text primary key,
  publisher text not null check (publisher in ('ef', 'base')),
  published_on date not null,
  title text not null,
  summary text not null,
  fetched_at timestamptz not null default now()
);

create table if not exists trend_refresh (
  publisher text primary key check (publisher in ('ef', 'base')),
  succeeded_at timestamptz,
  ok boolean not null,
  check (not ok or succeeded_at is not null)
);
