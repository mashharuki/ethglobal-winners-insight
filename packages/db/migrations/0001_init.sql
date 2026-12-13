-- ETHGlobal 受賞作の取り込み先（M1）。
-- 計画書のスキーマを踏襲。埋め込み（pgvector）は拡張の M4 で別マイグレーションにする。

-- Event は ETHGlobal のイベント単位で、Project は Event に紐づく。Project は複数の賞を受賞することがあるので、Project と Sponsor の間に中間テーブル ProjectPrize を置く。
create table if not exists events (
  slug        text primary key,           -- lisbon2026
  name        text,                       -- ETHGlobal Lisbon 2026
  started_on  date
);

-- プロジェクトの情報をまとめるためのテーブル。
-- 賞の情報は ProjectPrize に分離する。
create table if not exists projects (
  id            text primary key,         -- 詳細 URL 末尾の 5 文字 ID（twp2a）
  slug          text not null,            -- arcbook
  event_slug    text not null references events(slug),
  title         text not null,
  tagline       text,                     -- 一覧の一行説明
  description   text,                     -- 詳細の Project Description（公開しない）
  how_its_made  text,                     -- 詳細の How it's Made（公開しない）
  url           text not null,
  is_winner     boolean not null default false,
  is_finalist   boolean not null default false,
  prize_org_ids text[] not null default '{}', -- 一覧の賞ロゴの組織 ID
  scraped_at    timestamptz
);

-- プロジェクトテーブル用のインデックス
create index if not exists projects_event_idx on projects(event_slug);

-- スポンサーの情報をまとめるためのテーブル。s
create table if not exists sponsors (
  id    text primary key,                 -- スポンサー名の正規化（the-graph）
  name  text not null
);

-- プロジェクトとスポンサーの間の中間テーブル。
-- プロジェクトは複数の賞を受賞することがあるので、ProjectPrize を置く。
create table if not exists project_prizes (
  project_id  text not null references projects(id) on delete cascade,
  sponsor_id  text not null references sponsors(id),
  prize_name  text not null,              -- Build an Aqua App
  placement   text,                       -- 1st place（取れたときだけ）
  is_finalist boolean not null default false,
  raw         text not null,              -- Winner of の原文
  primary key (project_id, raw)
);

-- プロジェクトとスポンサーの中間テーブル用のインデックス
create index if not exists project_prizes_sponsor_idx on project_prizes(sponsor_id);

-- タグは M2 で埋める。表だけ先に用意しておく
create table if not exists project_tags (
  project_id text not null references projects(id) on delete cascade,
  kind       text not null check (kind in ('tech', 'theme')),
  tag        text not null,
  source     text not null check (source in ('dict', 'llm')),
  primary key (project_id, kind, tag)
);
