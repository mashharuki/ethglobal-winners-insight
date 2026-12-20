-- 同じデータを再投入しても作品・受賞記録・スポンサーの件数が増えないことを確認する。
-- テストで数値として比較できるように、各件数を int に変換する。
select
  (select count(*)::int from projects) as projects,
  (select count(*)::int from project_prizes) as prizes,
  (select count(*)::int from sponsors) as sponsors;
