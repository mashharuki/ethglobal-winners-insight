-- 辞書のみ再計算する場合は、以前のモデル由来のタグを残す。
delete from project_tags where project_id=$1 and (source='dict' or $2::boolean);
