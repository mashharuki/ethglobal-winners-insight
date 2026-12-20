-- 詳細を取得できた作品（$1）の受賞記録を、再登録の前にすべて削除する。
-- 詳細が未取得の作品ではこの SQL を実行せず、以前の受賞記録を残す。
delete from project_prizes where project_id = $1;
