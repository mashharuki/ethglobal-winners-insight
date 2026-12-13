# ethglobal-winners-insight

ETHGlobal の受賞作を大会ごとに集め、「どのスポンサーの賞を、どんな作品が取っているか」を分析するためのリポジトリです。

このリポジトリはマイルストーン 1 の段階で、**直近 1 大会の取り込み**までを実装しています。ダッシュボード（`apps/web/`）やタグ付け（M2）、類似検索（拡張）は後のマイルストーンで追加します。

データ出典: [ETHGlobal Showcase](https://ethglobal.com/showcase)

## しくみ

```
ETHGlobal Showcase ──(Context.dev Scrape)──▶ raw/<日付>/<大会>/  ──(解析)──▶ data/<大会>/ ──▶ Postgres
   一覧ページ（HTML）                          list/page-001.html          projects.json        events / projects
   受賞作の詳細（Markdown）                     detail/<id>.md              report.json          sponsors / project_prizes
```

1. 大会の一覧ページ（`/showcase?events=<slug>&page=N`）を 1 ページ目から順に取り、作品カードを読みます。カードに賞ロゴ（`img[alt="prize"]`）が付いていれば受賞作です。
2. **受賞作の詳細ページだけ**を取り、「Winner of」の各行をスポンサー・賞名・順位に分けます。
3. 生データは `raw/`、解析結果は `data/` に保存します。どちらも `.gitignore` 済みです。
4. `load` で Postgres に入れ、`summary` でスポンサー別の受賞数などを集計します。

## 取得のルール

- ETHGlobal へのアクセスはすべて [Context.dev](https://context.dev) の Scrape API 経由です。直接 HTTP で取りにいきません。
- リクエストの間隔は **2.2 秒以上**あけます（`REQUEST_INTERVAL_MS`、下限 2200。これより短い値は切り上げます）。
- 詳細ページは受賞作の分だけ取ります。非受賞作の詳細は取りません。
- Context.dev のキャッシュ（既定 3 日）を使い、同じページを何度も取りにいかないようにしています。
- **取得した生データ（`raw/`）と説明文の全文を含む解析結果（`data/`）は公開しません。** このリポジトリに入るのはコード・集計結果・元ページへのリンクだけです。テストのフィクスチャはすべて架空のデータです。

## セットアップ

Node.js 22 以上と pnpm 10 を使います。

```bash
pnpm install
cp .env.example .env   # CONTEXT_DEV_API_KEY を入れる
```

| 変数                  | 用途                                       |
| --------------------- | ------------------------------------------ |
| `CONTEXT_DEV_API_KEY` | Context.dev の API キー（`ingest` で必須） |
| `DATABASE_URL`        | Postgres の接続文字列（`load` で必須）。既定は `pnpm db:up` で立てる開発用 DB |
| `REQUEST_INTERVAL_MS` | リクエスト間隔。既定・下限とも 2200        |

API キーは `.env`（git 管理外）か環境変数にだけ置いてください。

## 使い方

```bash
# 直近 1 大会（既定: lisbon2026）を取り込む
pnpm ingest ingest

# まず数件だけ試す
pnpm ingest ingest --event lisbon2026 --limit-details 3

# 一覧だけ取る（詳細は取らない）
pnpm ingest ingest --list-only

# raw/ に保存済みの生データから解析し直す（通信しない）
pnpm ingest reparse --event lisbon2026 --date 2026-12-13

# Postgres に入れる（マイグレーションも流す）
# ローカルで試す場合は pnpm db:upでローカルにデータベースを立てておく
pnpm ingest load --event lisbon2026

# スポンサー別の受賞数を Markdown で出す
pnpm ingest summary --event lisbon2026
```

`ingest` は最後に取り込みレポートを出します。賞の行のうち何割をスポンサー・賞名に分けられたか（`prizeParseRate`）、Context.dev のクレジット消費量、キャッシュに当たった回数などが入っています。

詳細ページの取得は既定で 1 件ずつ（`--detail-mode sequential`）です。`--detail-mode batch` を付けると Context.dev の Batch API でまとめて取りますが、並列度が Context.dev 側で決まり 2.2 秒間隔を保証できないため、明示したときだけ使うようにしています。

### 対象の大会について

既定の対象は `lisbon2026` です。2026 年 12 月時点で、それより新しい大会（`tokyo2026`、`ethonline2026`、`mumbai` など）は一覧に賞ロゴがまだ付いておらず、受賞作を見分けられませんでした。受賞発表が反映されたら `--event` で指定してください。詳しくは [docs/m0-findings.md](docs/m0-findings.md) にまとめています。

## 開発

```bash
pnpm typecheck
pnpm lint    # Biome
pnpm knip    # 使われていないファイル・export・依存を探す
pnpm run jscpd  # コードの重複を探す（重複率 3% を超えたら失敗）
pnpm test
pnpm check   # 上の 5 つと pnpm format をまとめて実行
```

Postgres への投入テストは、使い捨ての DB を `DATABASE_URL_TEST` で渡したときだけ動きます（中のテーブルを作り直します）。`pnpm test` だけなら、このテストは飛ばされます。

ローカルの Postgres は Docker で立てます（`compose.yaml`）。手元の 5432 とぶつからないよう、別のポートで公開します。

| サービス        | 用途                    | DB 名               | ポート | データ                      |
| --------------- | ----------------------- | ------------------- | ------ | --------------------------- |
| `postgres`      | 開発用（`load` の投入先） | `ethglobal_winners` | 55433  | volume に残る               |
| `postgres-test` | テスト用（使い捨て）      | `ewi_test`          | 55432  | コンテナを止めると消える    |

```bash
pnpm db:up     # 両方を起動（準備ができるまで待つ）
pnpm test:db   # Postgres のテストも含めて全テストを実行
pnpm db:down   # 停止（開発用のデータは残る。消すときは docker compose down -v）
```

自分で用意した Postgres を使うときは、接続先を直接渡します。

```bash
DATABASE_URL_TEST=postgres://localhost:5432/<使い捨てのDB名> pnpm test
```

## 構成

```
packages/
  shared/     型と Zod スキーマ
  db/         Postgres のスキーマ（migrations/）と投入処理
  ingest/     取り込み（一覧・詳細の取得、解析、保存、集計）と CLI
docs/         調査メモと記事の下書き
```

## データの扱い

ETHGlobal のページの内容そのものはこのリポジトリに含めず、再配布もしません。作品の説明は各作品の元ページを参照してください。
