-- 作品と大会を照合する。既存の審査文や別バージョンの点数は上書きしない。
-- 同じ入力の再投入は一致した件数に含め、異なる場合は呼び出し側で全体を取り消す。
with incoming as (
  select s.*, jsonb_build_object('technicality',technicality,'originality',originality) as scores
  from jsonb_to_recordset($1::jsonb) as s(
    id text, event text, fingerprint text, model text, analyzed timestamptz,
    input integer, output integer, technicality integer, originality integer
  )
  join projects p on p.id=s.id and p.event_slug=s.event
  -- 比較ビュー judge_comparison と同じく、受賞記録がある大会だけを対象にする。
  where exists (select 1 from projects w where w.event_slug=s.event and w.is_winner)
), added as (
  insert into project_insights
    (project_id, mode, fingerprint, model_id, summary_ja, review, input_tokens, output_tokens, analyzed_at)
  select id, 'score', fingerprint, model, '', jsonb_build_object('scores',scores), input, output, analyzed
  from incoming
  on conflict (project_id, mode) do nothing
  returning project_id
)
-- この文で追加した行は RETURNING から数える。下の JOIN では実行前から存在した行を照合する。
select (select count(*) from added)::int as inserted, count(*)::int as existing
from incoming s join project_insights i on i.project_id=s.id and i.mode='score'
where i.fingerprint=s.fingerprint and i.model_id=s.model and i.review->'scores'=s.scores;
