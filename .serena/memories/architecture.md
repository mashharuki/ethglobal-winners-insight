# 実装と構成案

- M1 は大会単位の Node.js CLI。packages/ingest が取得・解析・集計を担当し、packages/db が投入を担当。型と Zod スキーマの正本は packages/shared。db から ingest への依存は禁止。
- Context.dev → 一覧 HTML・受賞作詳細 Markdown → ローカル解析 → data/<大会>/projects.json。ここから `load` と `summary` に分岐。前者は PostgreSQL へ投入、後者は JSON を直接集計して Markdown を標準出力する。DB 更新だけでは集計結果は変わらない。
- docs/drawio/architecture.drawio は M1・M2・M3 の順。対応するプレビューは docs/img/architecture.png、architecture-m2.png、architecture-m3.png。図の更新時はサービスアイコンと人物イラストを主体にし、文字は最小限にする。
- M2 案は技術・テーマのタグ付け。0001_init.sql に project_tags（kind は tech/theme、source は dict/llm）あり。辞書と Amazon Bedrock を図示しているが、モデル・呼び出し方式は未確定。テーブルの存在だけで分類処理を実装済みと判断しない。
- M3 の「6大会・apps/web ダッシュボード」は記事草稿から仮置きした範囲。CLI の --all-events はこの6大会に限定しない。類似検索用 project_embeddings（pgvector）は docs/m0-findings.md で別マイグレーションとした拡張案。
