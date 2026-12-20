-- 同一タグは辞書の根拠を優先し、複数タグをまとめて保存する。
insert into project_tags (project_id,kind,tag,source)
select $1, kind, tag, source from jsonb_to_recordset($2::jsonb) as t(kind text,tag text,source text)
on conflict (project_id,kind,tag) do update set source=excluded.source;
