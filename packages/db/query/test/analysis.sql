-- 再実行時のタグの出典と要約・審査メモの保存状態を同時に検証する。
select (select count(*)::int from project_insights where project_id=$1) as reviews,
       (select json_object_agg(tag,source) from project_tags where project_id=$1) as tags;
