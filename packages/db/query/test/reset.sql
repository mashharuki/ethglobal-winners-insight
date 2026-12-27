-- 使い捨てのテスト DB 専用
-- マイグレーションを最初から検証するため、関連テーブルと依存オブジェクトを削除する。
drop view if exists judge_comparison;
drop table if exists winner_materials, trend_news, trend_refresh, project_insights, project_tags, project_prizes, sponsors, projects, events cascade;
