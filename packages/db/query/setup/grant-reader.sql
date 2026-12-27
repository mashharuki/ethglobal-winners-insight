-- 読み取り専用ロール名は投入用 Lambda が設定する。識別子と値は別々に引用する。
do $$
declare
  reader_name text := current_setting('ewi.reader_name');
begin
  if not exists (select 1 from pg_roles where rolname=reader_name) then
    execute format('create role %I login', reader_name);
  end if;
  execute format('alter role %I password %L', reader_name, current_setting('ewi.reader_password'));
  execute format('grant usage on schema public to %I', reader_name);
  execute format('grant select on events, sponsors, project_prizes, project_tags, judge_comparison, trend_news, trend_refresh, winner_materials to %I', reader_name);
  -- 公開ページで不要な説明文・実装方法などは DB の権限でも取得を禁止する。
  execute format('grant select (id, title, url, tagline, event_slug, is_winner, is_finalist) on projects to %I', reader_name);
end $$;
