-- 要約のみの実行で審査メモが消えないようモード別に最新結果を保存する。
insert into project_insights (project_id,mode,fingerprint,model_id,summary_ja,review,input_tokens,output_tokens,analyzed_at)
values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
on conflict (project_id,mode) do update set
  fingerprint=excluded.fingerprint, model_id=excluded.model_id, summary_ja=excluded.summary_ja,
  review=excluded.review, input_tokens=excluded.input_tokens, output_tokens=excluded.output_tokens,
  analyzed_at=excluded.analyzed_at;
