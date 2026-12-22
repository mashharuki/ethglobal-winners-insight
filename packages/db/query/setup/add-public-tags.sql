-- 作品単位で往復せずまとめて追加する。既存のモデル由来のタグや出典は変更しない。
insert into project_tags (project_id, kind, tag, source)
select id, kind, tag, 'dict'
from jsonb_to_recordset($1::jsonb) as t(id text, kind text, tag text)
on conflict (project_id, kind, tag) do nothing;
