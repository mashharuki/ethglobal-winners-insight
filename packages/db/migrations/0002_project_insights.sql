-- 審査メモは非公開。API の閲覧用ロールにはこのテーブルの権限を付与しない。
create table if not exists project_insights (
  project_id text not null references projects(id) on delete cascade,
  mode text not null check (mode in ('summary','judge')),
  fingerprint text not null,
  model_id text not null,
  summary_ja text not null,
  review jsonb,
  input_tokens integer not null,
  output_tokens integer not null,
  analyzed_at timestamptz not null,
  primary key (project_id, mode)
);
