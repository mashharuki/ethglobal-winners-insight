-- 本文は保持しない。入力が同じ作品は明示的な再取得まで再利用する。
create table if not exists winner_materials (
  project_id text not null references projects(id) on delete cascade,
  kind text not null check (kind in ('code','docs','presentation')),
  url text not null,
  locator text not null,
  feature text not null,
  status text not null,
  revision text,
  input_hash text not null,
  checked_at timestamptz not null default now(),
  primary key (project_id, kind, feature),
  check ((status = 'verified') = (feature <> ''))
);
