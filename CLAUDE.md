# CLAUDE.md

ETHGlobal の受賞作を大会ごとに集めて分析するリポジトリ。登録大会の一括取得と再開に対応。ダッシュボード（`apps/frontend/`）、タグ付け、類似検索は今後追加する。

## コマンド

```bash
pnpm install
pnpm check        # typecheck → format → lint → jscpd → knip → test。作業の最後に必ず通す（format はファイルを書き換える）
pnpm typecheck    # tsc（全パッケージ）
pnpm lint         # Biome。整形は pnpm format
pnpm knip         # 未使用のファイル・export・依存
pnpm run jscpd    # コードの重複検出。重複率 3% 超で失敗。設定は .jscpd.json（noTips で宣伝表示を抑止）
pnpm test         # vitest（全パッケージ）
pnpm --filter @ewi/ingest exec vitest run test/parse/parseDetail.test.ts   # 1 ファイルだけ

pnpm ingest <ingest|reparse|load|summary> [--event lisbon2026]       # CLI。詳細は README
```

Postgres のテストは `DATABASE_URL_TEST` を渡したときだけ動く。中のテーブルを drop するので、使い捨ての DB 以外を渡さないこと。
ローカルの Postgres は `compose.yaml` の 2 つのコンテナを使う。どちらも 127.0.0.1 だけで公開、パスワードなし。

- `postgres`: 開発用。`load` の投入先。`DATABASE_URL=postgres://postgres@localhost:55433/ethglobal_winners`（.env.example の既定）。データは volume に残る
- `postgres-test`: テスト用の使い捨て。`ewi_test`、ポート 55432、tmpfs

```bash
pnpm db:up     # docker compose up -d --wait（両方）
pnpm test:db   # DATABASE_URL_TEST=postgres://postgres@localhost:55432/ewi_test で全テスト
pnpm ingest load --all-events         # 登録大会の全ファイルを検証して一括投入
pnpm ingest load --event lisbon2026   # 開発用 DB に投入（マイグレーションも流れる）
pnpm db:down   # docker compose down（開発用データは残る。消すときは -v）
```

`DATABASE_URL_TEST` に開発用 DB を渡さないこと（テストがテーブルを drop する）。

## 構成と依存の向き

```
apps/analysis     辞書分類・日本語要約・事前審査（pnpm analyze。--bedrock は実課金）
apps/api          公開 API とデータ投入 Lambda（pnpm api:dev、pnpm api:build）
apps/frontend     React + Vite
apps/cdk          AWS CDK（pnpm cdk:synth）
packages/openapi  API 仕様と生成型（pnpm api:generate）、Postman + Newman（pnpm api:test）
packages/shared   型と Zod スキーマ（データの形の正本）
packages/db       migrations/*.sql、query/ の SQL と投入処理（migrate, loadEvent）
packages/ingest   取得・解析・保存・集計と CLI（src/cli.ts）
docs/             M0 調査メモ、記事の下書き
```

依存は `shared ← db ← ingest` の一方向。`db` から `ingest` を import しない。

取り込みは `packages/ingest/src/pipeline/ingest.ts` で制御する。`config/` に大会一覧と実行設定、`fetch/` に通信とページ巡回、`parse/` に一覧 HTML・詳細 Markdown の解析を置く。`pipeline/records.ts` でレコードとレポートを組み立て、`storage/` で raw/ と data/ を読み書きする。`reparse` は通信せず保存済みデータを再解析する。

## 守ること（例外なし）

- ETHGlobal へのアクセスは Context.dev 経由だけ。`fetch` や curl で直接取りにいかない。
- リクエスト間隔は 2200ms 以上（`MIN_REQUEST_INTERVAL_MS`）。下限を下げる変更、並列化、`Throttle` を通らない取得を足さない。
- 既定では受賞作だけの詳細を取得する。非受賞作も取得するのは `--all-projects` 明示時だけ。`--all-events` 単独では詳細の対象を広げない。
- 取得データは `pnpm --filter @ewi/ingest export:public` で生成した `data/public/<大会>/` の JSON だけをコミットする。生データ、説明文・実装方法の全文、クレジット残高は公開しない。
- テストのフィクスチャは架空のデータで作る。実在の作品名・スポンサー名・説明文をコピーしない。
- API キーや接続文字列は `.env`（git 管理外）か環境変数だけ。CI にもダミーのパスワードを書かない（GitGuardian が検出する）。
- ethglobal-explorer にはライセンスがないので、そのコードを流用しない。

## 書き方

- TypeScript strict、NodeNext。相対 import は `.js` を付ける（`./parseDetail.js`）。型だけの import は `import type`。
- データの形を変えるときは、先に `packages/shared/src/schema.ts` の Zod スキーマを直す。保存・読み込みは必ずスキーマを通す。
- 通信する部分は `PageFetcher` と `Clock` を差し替えられる形にし、テストは `FakeFetcher` / `FakeClock`（`packages/ingest/test/helpers.ts`）で書く。テストから Context.dev を呼ばない。
- 通常の SQL は `packages/db/query/` に1文ずつ置き、`packages/db/src/query.ts` で読み込む。値はプレースホルダーで渡す。テスト専用の SQL は `query/test/` に分ける。
- スキーマ変更は新しい `packages/db/migrations/000N_*.sql` を足す。`create ... if not exists` などで何度流しても壊れない形にする。マージ済みの migration は書き換えない。
- コメント、ログ、CLI のメッセージ、ドキュメントは日本語。コミットメッセージは英語。
- 使わなくなった export や依存は消す（knip が落ちる）。似た処理を 2 か所に書かず、共通化する（jscpd が落ちる）。
- Markdown は Biome の対象外。

## 知っておくと迷わないこと

- 受賞作の判定は一覧カードの `img[alt="prize"]`。受賞発表が反映される前の大会（2026-12 時点で tokyo2026、ethonline2026、mumbai など）は賞ロゴがなく、受賞作を見分けられない。既定の対象が `lisbon2026` なのはこのため。
- ファイナリストのロゴは組織 ID `xdat5`。`isWinner` はファイナリストを含み、`isFinalist` は別の列で持つ。
- 「Winner of」の行は最初の ` - ` でスポンサーと賞名に分ける。分けられない行は捨てずに `unparsedPrizeLines` に残し、レポートの `prizeParseRate` で見る。
- 詳細ページは `mainContentOnly: true` で取る（`includeSelectors: ["main"]` だと本文が空になる）。
- Context.dev の `parse` の入れ子ルールは要素自身の `@href` を取れないので、一覧は HTML を受け取って cheerio で読んでいる。
- サイトの構造が変わったら、まず `docs/m0-findings.md` を見直す。一覧の 1 ページ目でカードが 0 件のときは、黙って空を返さず例外にしている。
