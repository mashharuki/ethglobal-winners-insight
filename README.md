# ethglobal-winners-insight

ETHGlobal の受賞作を大会ごとに集め、「どのスポンサーの賞を、どんな作品が取っているか」を分析するためのリポジトリです。

大会単位の取り込みに加えて、登録済みの大会の一括取得と中断後の再開に対応しています。ダッシュボード（`apps/frontend/`）やタグ付け（M2）、類似検索（拡張）は後のマイルストーンで追加します。

データ出典: [ETHGlobal Showcase](https://ethglobal.com/showcase)

## しくみ

```
ETHGlobal Showcase ──(Context.dev Scrape)──▶ raw/<日付>/<大会>/  ──(解析)──▶ data/<大会>/ ──▶ Postgres
   一覧ページ（HTML）                          list/page-001.html          projects.json        events / projects
   受賞作の詳細（Markdown）                     detail/<id>.md              report.json          sponsors / project_prizes
```

1. 大会の一覧ページ（`/showcase?events=<slug>&page=N`）を 1 ページ目から順に取り、作品カードを読みます。カードに賞ロゴ（`img[alt="prize"]`）が付いていれば受賞作です。
2. 既定では受賞作の詳細ページを取り、「Winner of」の各行をスポンサー・賞名・順位に分けます。
3. 生データは `raw/`、解析結果は `data/` に保存します。Git で管理するのは `data/public/` の公開用 JSON です。
4. `load` で Postgres に入れ、`summary` でスポンサー別の受賞数などを集計します。

## 取得のルール

- ETHGlobal へのアクセスはすべて [Context.dev](https://context.dev) の Scrape API 経由です。直接 HTTP で取りにいきません。
- リクエストの間隔は **2.2 秒以上**あけます（`REQUEST_INTERVAL_MS`、下限 2200。これより短い値は切り上げます）。
- 非受賞作も含めて詳細を取るには `--all-projects` を明示します。作品ごとに追加のリクエストが発生します。
- Context.dev のキャッシュ（既定 3 日）を使い、同じページを何度も取りにいかないようにしています。
- **取得した生データ（`raw/`）と説明文の全文を含む解析結果（`data/`）は公開しません。** 公開版には作品の基本情報・受賞記録・元ページへのリンクと取得レポートを収録します。テストのフィクスチャはすべて架空のデータです。

## セットアップ

Node.js 26 と pnpm 10 を使います。nvm を使う場合はリポジトリ直下で `nvm use` を実行します。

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

### 全大会の一括取得

[大会一覧](packages/ingest/src/config/events.ts) に登録した72大会を順番に処理します。新しい大会は Showcase の slug を一覧に追加してください。以下は目的別のコマンドです。

```bash
# 全大会の作品一覧だけ
pnpm ingest ingest --all-events --list-only

# 全大会の一覧と受賞作の詳細
pnpm ingest ingest --all-events

# 全大会の一覧と全作品の詳細（大量のクレジットを使用）
pnpm ingest ingest --all-events --all-projects

# 全作品の取得を再開。初回にも使用可能
pnpm ingest ingest --all-events --all-projects --resume
```

- まず1大会で試す場合は `pnpm ingest ingest --event lisbon2026 --all-projects --limit-details 3`。件数とページ数の上限は大会ごとに適用します。`--event` と `--all-events`、`--list-only` と `--all-projects` はそれぞれ併用できません。
- `--resume` は大会ごとに一覧の先頭ページがある最新の UTC 日付の raw/ を使います。保存済みの一覧と対象の詳細は再取得しません。途中で止まった場合は同じオプションに `--resume` を追加してください。受賞発表後などに一覧を更新する場合は `--resume` を外します。
- 一覧は Context.dev の `formats.bytes` で元の HTML を取得し、作品カードとページ送りリンクを手元で抽出します。描画後の HTML ではページ番号が消え、2ページ目が先頭に戻ることがあるためです。以前の一覧取得で止まった場合は `pnpm ingest ingest --all-events --list-only --resume` で再開できます。
- 一覧で新しい作品が0件ならキャッシュを使わず1回再試行します。重複が続く大会や一覧取得エラーは未完了として報告します。既定上限の40ページに到達しても次がある場合は `--max-pages` を増やして再開してください。明示した上限では部分取得になります。
- 全大会の処理後に未完了があれば終了コードは 3 です。通信例外や保存先の異常などで処理全体が停止した場合も、保存済みのファイルから再開できます。
- 一覧のみの取得や再開でも `data/<大会>/` の結果とレポートは上書きします。別に保存するには `--out data/trial --raw raw/trial` を指定し、再開時も同じパスを使ってください。
- `detailsRequested` は今回の詳細リクエスト対象数、`detailsFetched` は再利用を含む詳細件数、`creditsConsumed` は今回の大会別消費量です。中断前の消費量は合算しません。

### PostgreSQL への一括投入

```bash
pnpm db:up  # ローカル DB が停止中の場合
pnpm ingest load --all-events
```

`DATABASE_URL` の接続先に、登録済みの全大会の `data/<大会>/projects.json` を投入します。取得 API は呼びません。保存先を変更した場合は `--out <ディレクトリ>` で読み込み元を指定します。

全ファイルを先に検証し、ファイル不足、空の一覧、大会の不一致、作品 ID の重複があれば DB 接続前に停止します。マイグレーションを一度実行してから全大会を1トランザクションで投入し、途中で失敗した場合は全大会のデータ変更を取り消します。同じコマンドで再投入できます。完了時のスポンサー数は大会をまたいで ID の重複を除いた件数です。

### 対象の大会について

既定の対象は `lisbon2026` です。2026 年 12 月時点で、それより新しい大会（`tokyo2026`、`ethonline2026`、`mumbai` など）は一覧に賞ロゴがまだ付いておらず、受賞作を見分けられませんでした。受賞発表が反映されたら `--event` で指定してください。詳しくは [docs/m0-findings.md](docs/m0-findings.md) にまとめています。

## 大会サマリー API

[Lambda](apps/api/src/handler.ts) は `GET /v1/events/{eventSlug}/summary` で、提出数・受賞作品数・ファイナリスト数・スポンサー賞を複数獲得した作品数・スポンサー別内訳を返します。[集計 SQL](packages/db/query/event-summary.sql) は説明文や実装方法を取得しません。作品がない登録済み大会は 200、未登録は 404、不正な識別子は 400、DB 障害は 500 です。

開発用 DB にデータを投入済みなら、次のコマンドでローカル HTTP サーバーを起動できます。未投入の場合は先に `pnpm db:up` と上記の一括投入を実行してください。公開用 JSON からの投入には `--out data/public` を追加します。

```bash
DATABASE_URL=postgres://postgres@127.0.0.1:55433/ethglobal_winners pnpm api:dev
```

別のターミナルで確認します。

```bash
curl http://127.0.0.1:3000/v1/events/lisbon2026/summary
API_BASE_URL=http://127.0.0.1:3000 API_EVENT_SLUG=lisbon2026 pnpm api:test
```

### AWS での実行

[検証用 CDK 設定](apps/cdk/config/stack.ts) にスタック名、パラメーター、主要リソースの論理 ID と物理名、Lambda の実行設定、公開ルートをまとめています。Lambda は Node.js 26 で動作します。物理名の接頭辞は `ewi-dev` です。既存のスタックに適用する場合は、物理名の指定でリソースが置換される可能性があるため、事前に差分を確認してください。

CloudWatch Logs の保持期間は 1 日です。検証スタックの管理リソースには `DESTROY` を適用し、スタックを削除するとロググループも削除されます。参照先の既存シークレットと PostgreSQL は対象外です。

`pnpm api:build` は Lambda と SQL を `apps/api/dist/` にまとめます。`pnpm cdk:synth` でも自動ビルドします。CDK は認証不要の HTTP API（GET のみ、全オリジンからの読み取り可）を作成し、URL を `ApiBaseUrl` に出力する構成です。

デプロイ時は Secrets Manager に読み取り専用の PostgreSQL 接続 URL を文字列で格納し、完全な ARN をスタックパラメーター `DatabaseSecretArn` に指定します。Lambda は `DATABASE_SECRET_ARN` を優先します。DB とネットワークはこのスタックの管理外です。プライベート RDS を使う場合はデプロイ前に Lambda の VPC、サブネット、セキュリティグループ、Secrets Manager への通信経路を設定してください。

### API の型生成とテスト

[OpenAPI 仕様](packages/openapi/openapi.json) を変更したら、リポジトリ直下で次のコマンドを実行します。型の生成には Java 17 を使います。初回は Maven Central からジェネレーターを取得します。

```bash
pnpm api:generate
pnpm api:test
pnpm cdk:synth
```

- `@ewi/openapi` は OpenAPI Generator で TypeScript のモデルだけを生成します。`generated/` と `index.ts` を仕様と一緒にコミットします。CI は再生成して差分を検出します。
- `GET /v1/events/{eventSlug}/summary` では Lambda、フロントの `getEventSummary` 、既存の集計処理で同じ型を参照します。
- `pnpm api:test` は OpenAPI の応答例を返す一時サーバーを起動して [Postman コレクション](packages/openapi/postman/dashboard.postman_collection.json) を Newman で実行します。外部 API の検証時は `API_BASE_URL=http://localhost:3000 API_EVENT_SLUG=lisbon2026 pnpm api:test` のように指定します。Postman では同じ JSON をインポートし、変数 `baseUrl` と `eventSlug` を指定します。
- `pnpm cdk:synth` は CloudFormation テンプレートをローカルで合成します。AWS へのデプロイは行いません。

## 開発

```bash
pnpm typecheck
pnpm lint    # Biome
pnpm knip    # 使われていないファイル・export・依存を探す
pnpm run jscpd  # コードの重複を探す（重複率 3% を超えたら失敗）
pnpm test
pnpm check   # 上の 5 つと pnpm format をまとめて実行
```

Postgres への投入テストと配布用 Lambda の Newman 結合テストは、使い捨ての DB を `DATABASE_URL_TEST` で渡したときだけ動きます（中のテーブルを作り直します）。`pnpm test` だけなら、このテストは飛ばされます。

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
apps/
  api/        大会サマリー Lambda とローカル HTTP サーバー
  frontend/   React + Vite
  cdk/        AWS CDK アプリ
packages/
  openapi/    API 仕様、生成型、Postman コレクション
  shared/     型と Zod スキーマ
  db/
    migrations/  Postgres のスキーマ変更（ファイル名順に実行）
    query/       投入・集計用の SQL（テスト専用は query/test/）
    src/         SQL の読み込みと投入処理
  ingest/
    src/cli.ts     コマンドの入口
    src/config/    大会一覧と実行設定
    src/fetch/     Context.dev 通信、ページ巡回、リクエスト間隔の制御
    src/parse/     一覧 HTML と詳細 Markdown の解析
    src/pipeline/  取り込み、再解析、レポート作成と集計
    src/storage/   raw/ と data/ の読み書き
    test/          取得・解析のテスト、結合テスト、架空のデータ
docs/         調査メモと記事の下書き
```

## データの扱い

[公開データ](data/public/) は ETHGlobal Showcase の大会別スナップショットです。作品の説明文・実装方法と取得時のクレジット残高は `null` にしています。全文は各作品の元ページを参照してください。

クローン直後でも、再取得せずに公開データを集計・投入できます。

```bash
pnpm ingest summary --event lisbon2026 --out data/public
pnpm ingest load --all-events --out data/public
```

ローカルの72大会分の解析結果から公開版を更新するには `pnpm --filter @ewi/ingest export:public` を実行します。取得や再解析の出力先には `data/public` を指定しないでください。
