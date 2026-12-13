# CLAUDE.md

ETHGlobal の受賞作を大会ごとに集めて分析するリポジトリ。いまは「直近 1 大会の取り込み」（マイルストーン 1）まで。ダッシュボード（`apps/web/`）、タグ付け、類似検索は今後追加する。

## コマンド

```bash
pnpm install
pnpm check        # typecheck → format → lint → jscpd → knip → test。作業の最後に必ず通す（format はファイルを書き換える）
pnpm typecheck    # tsc（全パッケージ）
pnpm lint         # Biome。整形は pnpm format
pnpm knip         # 未使用のファイル・export・依存
pnpm run jscpd    # コードの重複検出。重複率 3% 超で失敗。設定は .jscpd.json（noTips で宣伝表示を抑止）
pnpm test         # vitest（全パッケージ）
pnpm --filter @ewi/ingest exec vitest run test/parseDetail.test.ts   # 1 ファイルだけ

pnpm ingest <ingest|reparse|load|summary> [--event lisbon2026]       # CLI。詳細は README
```

Postgres のテストは `DATABASE_URL_TEST` を渡したときだけ動く。中のテーブルを drop するので、使い捨ての DB 以外を渡さないこと。
ローカルでは Docker の使い捨て Postgres（`compose.yaml`、DB 名 `ewi_test`、ポート 55432、データは tmpfs）を使う。

```bash
pnpm db:up     # docker compose up -d --wait
pnpm test:db   # DATABASE_URL_TEST=postgres://postgres@localhost:55432/ewi_test で全テスト
pnpm db:down   # docker compose down
```

## 構成と依存の向き

```
packages/shared   型と Zod スキーマ（データの形の正本）
packages/db       migrations/*.sql と投入処理（migrate, loadEvent）
packages/ingest   取得・解析・保存・集計と CLI（src/cli.ts）
docs/             M0 調査メモ、記事の下書き
```

依存は `shared ← db ← ingest` の一方向。`db` から `ingest` を import しない。

取り込みの流れ: `listPages.ts`（一覧 HTML → カード）→ `details.ts`（受賞作の詳細 Markdown）→ `parseDetail.ts`（Winner of を分解）→ `pipeline.ts`（レコードとレポート）→ `output.ts`（data/）→ `@ewi/db`（Postgres）。生データは `rawStore.ts` が `raw/<日付>/<大会>/` に保存し、`reparse` で通信なしに解析し直せる。

## 守ること（例外なし）

- ETHGlobal へのアクセスは Context.dev 経由だけ。`fetch` や curl で直接取りにいかない。
- リクエスト間隔は 2200ms 以上（`MIN_REQUEST_INTERVAL_MS`）。下限を下げる変更、並列化、`Throttle` を通らない取得を足さない。
- 詳細ページは受賞作の分だけ取る。非受賞作の詳細を取る処理を足さない。
- `raw/` と `data/` はコミットしない。作品の説明文の全文をリポジトリに入れない（ドキュメントやテストにも貼らない）。公開するのはコード、集計、元ページへのリンクだけ。
- テストのフィクスチャは架空のデータで作る。実在の作品名・スポンサー名・説明文をコピーしない。
- API キーや接続文字列は `.env`（git 管理外）か環境変数だけ。CI にもダミーのパスワードを書かない（GitGuardian が検出する）。
- ethglobal-explorer にはライセンスがないので、そのコードを流用しない。

## 書き方

- TypeScript strict、NodeNext。相対 import は `.js` を付ける（`./parseDetail.js`）。型だけの import は `import type`。
- データの形を変えるときは、先に `packages/shared/src/schema.ts` の Zod スキーマを直す。保存・読み込みは必ずスキーマを通す。
- 通信する部分は `PageFetcher` と `Clock` を差し替えられる形にし、テストは `FakeFetcher` / `FakeClock`（`packages/ingest/test/helpers.ts`）で書く。テストから Context.dev を呼ばない。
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
