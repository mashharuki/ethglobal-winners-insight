# 保存・検証の注意点

- `pnpm ingest reparse --event <slug> --date <YYYY-MM-DD>` は raw/ から通信なしで再解析。data/ は大会別で日付別に分かれず、再解析も一覧のみの試行も同じ projects.json と report.json を上書きする。元の取得費用を追う場合は先にレポートを退避する。
- `load` はマイグレーション後に upsert。詳細がない作品では既存の説明文と賞の行を保持する一方、受賞フラグ等は入力で更新。詳細がある作品では既存の賞を削除して入れ直す。賞の解析率と unparsedPrizeLines を確認する。
- 取得結果は export:public で生成した data/public/ の JSON のみ Git 管理。raw/、説明文・実装方法の全文、認証情報は公開しない。テストは架空のデータと FakeFetcher / FakeClock を使い、外部 API を呼ばない。
- `pnpm db:up` で開発用 55433 とテスト用 55432 を起動。`pnpm test:db` は使い捨ての ewi_test を使用。DB テストはテーブルを作り直すため DATABASE_URL_TEST に開発用 DB を渡さない。
- `pnpm check` は整形でファイルを書き換える。実行前後の差分を確認。通常のテストでは DATABASE_URL_TEST が未設定なら DB 投入テストはスキップされる。
