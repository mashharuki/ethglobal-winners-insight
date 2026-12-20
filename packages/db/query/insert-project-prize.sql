-- 作品（$1）がスポンサー（$2）から受けた賞を、受賞欄の原文（$6）とともに登録する。
-- 同じ作品が複数の賞を受けた場合も、原文が一致する行だけを重複として除く。
insert into project_prizes (
  project_id, sponsor_id, prize_name, placement, is_finalist, raw
)
values ($1, $2, $3, $4, $5, $6)
on conflict (project_id, raw) do nothing;
