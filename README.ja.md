# ETHGlobal Winners Insight

[English](README.md) · [Context.dev を使った収集の仕組み](README.md#how-contextdev-powers-the-collection) · [AWS 構成図](#aws-構成図) · [AWS 運用コマンド](#aws-運用コマンド)

![英語版ダッシュボード](docs/img/dashboard-en.png)

ETHGlobal の受賞作を大会ごとに集め、「どのスポンサーの賞を、どんな作品が取っているか」を分析するためのリポジトリです。

大会単位の取り込みに加えて、登録済みの大会の一括取得と中断後の再開に対応しています。辞書と Amazon Bedrock で作品を分類し、ダッシュボード API からタグを検索できます。分析チャットから大会・スポンサーごとの受賞傾向を質問できます。

> **APIクレジットの提供について**<br>
> 本プロジェクトは、[Context.dev のアンバサダープログラム](https://www.context.dev/ambassadors)を通じて、Context.dev から API クレジットの提供を受けています。

データ出典: [ETHGlobal Showcase](https://ethglobal.com/showcase)

<table>
  <tr>
    <td align="center" width="33%">
      <a href="#取得のルール"><img src="docs/img/irasutoya/team.png" height="112" alt="チームでプログラミングをする人たち"><br><strong>Context.dev で収集</strong></a>
    </td>
    <td align="center" width="33%">
      <a href="#ダッシュボードと分析チャット"><img src="docs/img/irasutoya/analysis.png" height="112" alt="グラフを虫眼鏡で調べる様子"><br><strong>ダッシュボードで分析</strong></a>
    </td>
    <td align="center" width="33%">
      <a href="#使い方"><img src="docs/img/irasutoya/award.png" height="112" alt="優勝カップを掲げる女性"><br><strong>受賞作を集計</strong></a>
    </td>
  </tr>
</table>

## しくみ

![](./docs/img/architecture-m3.png)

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

既定の対象は `lisbon2026` です。大会によっては取得時点で受賞記録が未反映の場合があります。結果発表後の再取得には `--event` で大会を指定し、`--resume` を外します。[初期調査の記録](docs/m0-findings.md) は調査時点の情報です。

## 作品分析と審査メモ

[分析 CLI](apps/analysis/src/cli.ts) は手元で実行します。通常は辞書で分類し、`--bedrock` を付けた場合に限り [Strands Agents](https://strandsagents.com/docs/user-guide/sdk/model-providers/amazon-bedrock/) を通じてモデルを呼び出します。既定では DB も更新しません。

```bash
# 課金なし。公開版ではタイトルとタグラインだけを分類する
pnpm analyze --all-events --public
# 手元の詳細データを使って分類し、投入済みの DB に保存する
pnpm analyze --event lisbon2026 --save-db
```

### 日本語要約と任意のレビュー

`data/<大会>/projects.json` の作品名・タグライン・説明・実装方法を作品ごとに切り詰め、独立した Agent に渡します。受賞フラグ・賞一覧・作品 URL は入力項目から外します。説明と実装方法の両方がない作品は推論をスキップします。公開版の JSON ではこの 2 項目が除かれているため、推論にはオリジナルの詳細データが必要です。

```bash
# 課金あり。AWS 認証後に指定した 1 作品のタグ・要約・審査メモを生成
pnpm analyze --event lisbon2026 --project wbx5i --bedrock --judge --limit 1

# 再推論なし。保存済みの同一結果だけを PostgreSQL に反映
pnpm analyze --event lisbon2026 --project wbx5i --cache-only --judge --save-db
```

- `--judge` を省くとタグと日本語要約だけを生成します。[専用スキル](apps/analysis/skills/ethglobal-judge/SKILL.md) は [ethglobal-judge](https://github.com/austintgriffith/ethglobal-judge) の審査観点を提出文向けに翻案しました。[MIT ライセンス](apps/analysis/skills/ethglobal-judge/LICENSE) を同梱しています。Strands の `Skill.fromFile` で指示を読み込み、システムプロンプトに組み込みます。外部ツール実行、Git 履歴・オンチェーン検証、プレゼン採点は行いません。推論結果は未検証の参考情報です。
- 標準設定は `AWS_REGION=ap-northeast-1`、`BEDROCK_MODEL_ID=jp.amazon.nova-2-lite-v1:0` です。AWS の既定の認証チェーンを使います。必要な権限は対象の推論プロファイルと配下モデルへの `bedrock:InvokeModelWithResponseStream` です。
- `--limit` は正の整数です。Bedrock の既定は新規推論 1 作品で、各作品 1 ターン、最大出力 1,600 トークンです。大会単位または `--all-events` で繰り返すと一致するキャッシュを再利用し、未処理の作品へ進みます。入力、モデル、リージョン、指示が変わった場合は再推論します。推論を禁止する場合は `--cache-only` を使います。
- 成功した応答は `data/analysis/<大会>/<作品ID>-judge.json` または `-summary.json` に逐次保存します。Git 管理外です。出力形式の検証に失敗した場合は停止します。成功結果がなくても実際の推論には料金が発生し得ます。
- モデルの入力・出力トークン数を集計します。必要に応じて [Bedrock の料金](https://aws.amazon.com/bedrock/pricing/) に合わせ、`BEDROCK_INPUT_USD_PER_MILLION` と `BEDROCK_OUTPUT_USD_PER_MILLION` に 100 万トークンあたりの USD 単価を設定すると、今回成功した新規推論の概算額を表示します。
- `--save-db` は `DATABASE_URL` のマイグレーションを実行し、取り込み済みの作品ごとにタグと分析結果を保存します。`project_tags` は既存 API に反映され、`project_insights` の要約とレビューは公開されません。AWS の隔離サブネットへの接続や定期実行は含みません。

### 一括採点と試験運用

取得済みの詳細データを使い、受賞記録のある大会から100作品を選ぶ例です。先に `pnpm ingest load --all-events` で開発用DBに投入します。

```bash
# 対象大会数・作品数・受賞作品数と料金の目安のみ表示。推論も DB への書き込みも行わない
pnpm analyze --all-events --bedrock --judge --score --eligible-only --limit 100 --sample-seed pilot-v1 --dry-run

# 課金あり。中断後は同じコマンドで保存済みの作品を再利用
pnpm analyze --all-events --bedrock --judge --score --eligible-only --limit 100 --sample-seed pilot-v1 --resume --concurrency 5 --retries 2 --max-cost-usd 0.50 --save-db
```

- `--eligible-only` は受賞記録が1件以上ある大会に限定します。さらに説明と実装方法が両方空の作品を除外します。
- `--sample-seed` は受賞・未受賞の割合を母集団に合わせて抽出します。件数の明示が必要です。同じデータとシードで対象を再現でき、受賞情報はモデルに渡しません。
- `--resume` またはシード指定時はキャッシュを含む対象総数が `--limit` です。その他は従来どおり新規推論数を制限します。データ・設定変更時は対象やキャッシュ判定が変わります。
- `--concurrency` は1〜20（既定1）、`--retries` はスロットリング時の追加試行回数0〜5（既定0）です。通信切断や不正な応答は再課金を避けるため自動再送しません。採点では辞書外のタグだけを取り除き、点数・審査文の形式は検証します。
- 東京発の JP Nova 2 Lite では100万トークンあたり入力0.396、出力3.311米ドルで試算します。異なる料金は上記の環境変数2つで指定してください。事前見積もりはキャッシュ利用前の平均入力1,250・出力500トークンを仮定します。
- `--max-cost-usd` は実行ごとの推定予算です。未完了分は入力のバイト数に余裕を加えた値と最大出力で予算を予約し、利用量が返ると実績に置き換えます。AWS側の請求上限を保証する機能ではありません。再開時は前回の使用分を差し引いてください。

### スポンサー別に受賞作品を均等に採点する

```bash
pnpm analyze --all-events --bedrock --judge --score --top-sponsors 20 --per-sponsor 10 --dry-run
```

詳細がある受賞作品数の上位20社から各10作品を抽出します。Finalist 枠を除き、同一社の複数賞は1作品と数えます。試験採点対象の100作品を優先し、残りは社ごとに固定シードで選びます。複数社で受賞した作品は1回だけ採点します。社数と作品数の積は最大1,000です。指定枠を確保できない場合は停止します。

`newCalls` と `estimatedNewUsd` を確認し、実際に課金して採点するときは `--dry-run` を `--resume --max-cost-usd 0.50` などに置き換えます。ローカルDBにも保存するときは `--save-db` を追加します。同じデータと設定で再実行すると一致するキャッシュを再利用します。

公開作品を投入済みのAWS環境には、採点と同じ条件で辞書タグと点数を追加できます。1行目は確認用、2行目は対話確認後に書き込みます。採点が未完了なら書き込み前に停止します。

```bash
pnpm aws:seed --top-sponsors 20 --per-sponsor 10 --dry-run
pnpm aws:seed --top-sponsors 20 --per-sponsor 10
```

独自性の点数がある受賞作が各5件以上のスポンサーが2社以上で比較できます。複数社受賞や既存点数、欠損により画面の各社件数は抽出枠と異なります。受賞作を優先して追加するため、全採点作品の難易度別受賞率にも選択の偏りが生じます。

## ダッシュボードと分析チャット

最初にダッシュボードが開きます。年別グラフの点にカーソルを合わせるか、キーボードでフォーカスすると、その年の件数を確認できます。受賞作にはファイナリストを含みます。受賞記録がない場合は率を未確定として扱い、折れ線をつなぎません。結果が一部未反映の年もあるため、数値は取得時点の記録です。

大会名とスポンサー名からそれぞれの詳細を開けます。作品検索（`#projects`）では作品名・概要、大会、スポンサー、タグ、受賞条件を組み合わせられます。タグ候補が空なら、公開データの投入後に開発用 DB を指定して `pnpm analyze --public --all-events --save-db` で辞書分類を登録します。Bedrock の呼び出しはありません。

AI Insights（`#insights`）は受賞記録のある大会を対象に、保存済みの採点結果から技術難易度別の受賞率とスポンサー別の独自性の分布を表示します。各グループ5作品以上、2グループ以上が必要です。技術難易度では受賞作と未受賞作の両方が必要です。画面から新規採点は行いません。

メニューから大会一覧（`#hackathons`）、スポンサー一覧（`#partners`）、年別内訳（`#annual`）、チャット（`#chat`）に移動できます。画面を切り替えても会話と下書きが残ります。ページの再読み込み後は「履歴」から会話を再開できます。送信前の下書きは保存されません。

`VITE_API_BASE_URL` が未設定でローカル API を取得できない場合、ダッシュボードのみ [保存済みの集計](apps/frontend/public/dashboard.json) で閲覧できます。公開データを更新したら、公開用の DB に接続したローカル API を起動し、`pnpm --filter frontend snapshot` で保存版を更新できます。詳細画面、作品検索、AI Insights、チャットには API が必要です。

開発用 PostgreSQL に `pnpm ingest load --all-events --out data/public` で公開データを投入すると、新しい集計ビューも作成されます。ローカルの別々のターミナルで以下の 2 プロセスを起動し、Vite が表示するアドレスを開きます。

```bash
DATABASE_URL=postgres://postgres@127.0.0.1:55433/ethglobal_winners pnpm api:dev
pnpm --filter frontend dev
```

開発時は Vite が `/v1` をポート 3000 の API に転送します。別の API を使う場合はフロントエンドのビルド時に `VITE_API_BASE_URL` を設定します。

```bash
curl http://127.0.0.1:3000/v1/chat -H 'Content-Type: application/json' \
  -d '{"question":"技術難易度と受賞率の関係は？"}'
```

通常の `POST /v1/chat` は1〜300文字の質問を受け取り、全体の受賞率、年別の推移、受賞作品数上位の大会・スポンサー、技術難易度、独自性の6種類を追加推論なしで集計します。

### Strands Agentで自由に質問する

Bedrock を利用できる AWS 認証情報を用意し、ローカル API を次のコマンドで起動して画面を再読み込みします。AWS での利用方法は下記「招待制の AI チャット」を参照してください。

```bash
CHAT_BEDROCK=1 DATABASE_URL=postgres://postgres@127.0.0.1:55433/ethglobal_winners pnpm api:dev
```

「Tokyoの受賞作を調べて、次回の狙い目を提案して」「その中でファイナリストになった作品は？」のように質問できます。

- 推論時は料金がかかります。質問と直近2往復の抜粋、検索した公開データや公式発表の抜粋を Bedrock に送信します。「新しいチャット」で前の会話から切り離して質問できます。
- **ログイン中**は応答の完了・停止・失敗時に質問と回答（グラフ・出典を含む）をAWSに保存します。同じアカウントで別端末からも「履歴」を検索して再開・削除できます。保存が終わる前にタブを閉じると最後のやり取りが残らない場合があります。ログアウトやブラウザーのデータ消去ではクラウドの履歴は消えません。
- **ゲスト**の履歴はそのブラウザーの localStorage にのみ保存します。共有端末では履歴を削除してください。旧版でログイン中に保存したローカル履歴は、同じブラウザーで続きの質問を送る際に確認後、AWSに移行します。
- 履歴の閲覧では推論を呼びません。チャット用 Function URL の `POST /v1/chat/history` は Cognito の GetUser で確認した sub ごとに DynamoDB の履歴を分離します。1会話の保存リクエストは最大380 KiBです。別端末の更新と競合したら「履歴」を開き直してください。検証用スタックの削除時に履歴テーブルも削除されます。
- `lookup` で大会・スポンサー・タグを探し、`event_summary` で大会別集計、`search_projects` で条件に一致する総数と最大5作品、`project_detail` で賞とタグ、`statistics` で定型集計を取得できます。モデルは任意の SQL を実行できません。
- 「東京の AI・DeFi・Wallet の受賞率を比較し、次回の狙い目を提案して」と聞くと、期間別に最大8語を比較します。受賞記録のある大会に絞り、全作品の題名と紹介文を英数字の単語単位で検索します。同じ作品が複数のテーマに該当するため、行ごとの件数は合算できません。技術の採用や因果関係を示す指標ではありません。
- 通常の回答は Markdown で逐次表示します。出典付きの分析は参照番号の確認後にまとめて表示します。棒グラフと表の数値は DB の集計結果を使い、追加推論なしで表示を切り替えられます。年別推移は通常モードでもグラフを表示します。
- API で逐次受信するには `Accept: application/x-ndjson, application/json` を指定します。レスポンスが NDJSON の場合は各行の `delta` を表示し、最後の `result` で全文と出典を確定します。`error` や途中切断の場合は未完了です。通常の JSON の場合は従来どおり `ChatAnswer` が返ります。
- 1質問あたり最大5回のモデル呼び出し、8回の検索、45秒を上限とします。通常の作品検索では最大10作品にリンクします。提案には AI の推測も含むため、作品ページと照合してください。

- 比較用の点数は、詳細データを用意し、分析 CLI に `--bedrock --judge --score --save-db` を指定して取得します（有料）。従来の文章だけのレビューとは別に `-score.json` と DB の `score` モードに保存します。既存の審査メモを採点用キャッシュとしては使いません。
- 採点は提出文を根拠にした 5 段階の補助指標で、資料不足の項目は除外します。受賞記録のある大会に限定し、技術難易度別に受賞率、スポンサーごとに採点済み受賞作のうち独自性が 4 点以上の割合を返します。受賞作と未受賞作を偏りなく、同じモデル・設定で分析してください。現状はモデルや年度の違いを統計的に調整しません。
- 比較には各 5 作品以上の集団が 2 つ以上必要です。この表示基準は統計的な有意性を保証しません。スポンサーの選好や因果関係を断定しないでください。個別レビューは API から参照できません。

### 公式発表と受賞作の資料を確認する

大会データを投入した PostgreSQL に書き込める環境で `DATABASE_URL` を設定します。次のコマンドは必要なテーブルを作成します。チャットに使う読み取り専用ロールには、新しいテーブルの参照権限も付与してください。AWS では更新済みの投入 Lambda が権限を設定します。

```bash
pnpm news:refresh
pnpm materials:scan --event agenticmarkets
pnpm materials:scan --event paris2023 --project n8b96
```

- 「次は NFT が狙い目？」と聞くと、UTC の当日までの12か月とその前の12か月を比較します。開催日不明と受賞記録のない大会は除外します。明示した大会の集計は別表です。対象語は[日英の辞書](apps/api/src/chat/request.ts)で選びます。特定できない場合は代表6語に公式見出しから最大2語を追加します。
- [Ethereum Foundation](https://blog.ethereum.org/en/feed.xml) と [Base](https://www.base.org/blog/rss.xml) の公式フィードを日次更新するには、[cron の設定例](packages/ingest/scripts/news.crontab)を利用します。質問時に最新の保存分を参照します。両方の取得成功が48時間以内で、対象語を見出しに含む90日以内の発表がある場合に限り、提案の候補にします。片方でも更新に失敗した場合や、提出5件未満、受賞率低下などの場合は該当テーマの推奨を保留します。発表の有無は市場全体の動向を示しません。
- 「event:paris2023 の受賞作のプレゼンは？」のように質問します。`event:大会slug`、`sponsor:スポンサーID`、`prize:"賞名"`、`project:作品ID` で資料を絞れます。確認できた件数と対象受賞作数を分け、特徴ごとに実例を1件示します。
- 資料の収集には保存済みの `raw/` の詳細 Markdown が必要です。公開 JSON だけでは資料を取得できません。作品名と照合した GitHub のコード最大8ファイル、文書3ファイル、発表資料2ファイルと公開 Google スライドを対象に、呼び出し式、見出し、手順などをパターンで検出します。GitHub は明示されたコミットか取得時点の HEAD に固定します。提出時の版や動作は保証しません。字幕ファイルは VTT と SRT に対応します。動画単体の文字起こしは行いません。
- 同一入力は再取得しません。失敗した作品や更新されたリンク先を調べ直すときは `--project 作品ID --refresh` を追加します。取得処理はチャットとは別に実行します。接続先 DB ごとに準備が必要です。公開 API の定型集計は従来どおりです。

## ダッシュボード API

[OpenAPI](packages/openapi/openapi.json) に定義した GET と分析チャットの POST を [Lambda](apps/api/src/handler.ts) で処理します。[集計 SQL](packages/db/query/api/) は説明文や実装方法を取得しません。

| パス | 取得内容 |
|---|---|
| `/v1/dashboard/summary` | 全大会の提出・受賞・ファイナリスト数、スポンサー数と賞の件数。`?includeInsights=true` で AI 評価の集計を追加 |
| `/v1/events` | 大会名、開催日、提出・受賞・ファイナリスト数 |
| `/v1/events/{eventSlug}/summary` | 大会別の集計、複数受賞作品数とスポンサー別内訳 |
| `/v1/projects` | 条件に一致する作品と総件数 |
| `/v1/projects/{id}` | 公開情報、賞とタグ |
| `/v1/sponsors` | スポンサー別の賞・作品・大会数 |
| `/v1/sponsors/{id}/summary` | スポンサー別の大会内訳と賞名 |
| `/v1/trends` | 開催年別の提出・受賞・ファイナリスト数 |
| `/v1/tags` | タグ別の作品数。タグ付け前は空配列 |

作品検索の条件は `eventSlug`、`sponsorId`、`tag`、`isWinner`、`isFinalist`、`q`（タイトル・タグラインの部分一致）を AND で結合します。ID 順で `limit` は 1〜100（既定 20）、`offset` は 0〜1,000,000（既定 0）です。

```bash
curl 'http://127.0.0.1:3000/v1/projects?eventSlug=lisbon2026&isWinner=true&limit=5'
```

受賞数は取得時点の一覧表示に基づきます。未発表でも 0 件になり得ます。ファイナリストは受賞作品数に含め、スポンサー賞の件数から除きます。大会別内訳は当時の表記を使い、横断集計は正規化したスポンサー ID を使います。

開催日を反映するには既存 DB でも再度 `load` を実行してください。日付不明の大会は `year: null` にまとまります。[開催日一覧](packages/db/src/event-dates.ts) は[既存の大会データ](https://github.com/Marcussy34/ethglobal/blob/main/data/events.json) と公式の [Tokyo](https://ethglobal.com/events/tokyo2026)、[Mumbai](https://ethglobal.com/events/mumbai)、[Agentic Markets](https://ethglobal.com/events/agenticmarkets) に基づきます。

### ローカルでの実行

開発用 DB にデータを投入済みなら、次のコマンドでローカル HTTP サーバーを起動できます。未投入の場合は先に `pnpm db:up` と上記の一括投入を実行してください。公開用 JSON からの投入には `--out data/public` を追加します。

```bash
DATABASE_URL=postgres://postgres@127.0.0.1:55433/ethglobal_winners pnpm api:dev
```

別のターミナルで確認します。

```bash
curl http://127.0.0.1:3000/v1/events/lisbon2026/summary
API_BASE_URL=http://127.0.0.1:3000 API_EVENT_SLUG=lisbon2026 pnpm api:test
```

### AWS 構成図

[![Amplify で配信する画面から API Gateway と Lambda を経て RDS PostgreSQL を参照する経路と、Cognito 認証後に Strands と Amazon Bedrock を使うチャットの構成](docs/img/aws-architecture.png)](docs/img/aws-architecture.png)

[原寸の PNG](docs/img/aws-architecture.png) · [編集用の draw.io ファイル](docs/drawio/aws-architecture.drawio)

### AWS 運用コマンド

リポジトリのルートで Node.js 26、pnpm、AWS CLI v2 を使います。デプロイ・公開制御には GitHub CLI の認証、bash、jq も必要です。東京リージョンの検証環境が対象です。共有の CDKToolkit は作成済みのものを使います。

| コマンド | 動作 |
| --- | --- |
| `pnpm aws:status` | スタック、主要リソース、RDS、公開 URL、Amplify の最新ジョブを照会 |
| `pnpm aws:cost` | 当月のサービス別料金を表示。既定はプロジェクト、`--account` でアカウント全体 |
| `pnpm aws:deploy` | Amplify、CDK、OIDC 配信ロールを作成・更新し、GitHub の設定を同期 |
| `pnpm aws:seed` | デプロイ済みの公開作品、辞書タグ、試験採点100件を反映し Newman で確認 |
| `pnpm aws:destroy` | 削除対象と保持対象を表示して終了 |

各コマンドに `--help` を付けると引数を確認できます。SSO 利用時は対象プロファイルを選んでログインしてください。`EWI_AWS_ACCOUNT_ID` を指定すると異なるアカウントでの実行を拒否します。

```bash
export AWS_PROFILE=利用するプロファイル名
aws sso login --profile "$AWS_PROFILE"
pnpm aws:status
pnpm aws:cost
pnpm aws:deploy --dry-run
pnpm aws:seed --dry-run
pnpm aws:destroy
```

**サービス別の料金確認**

`pnpm aws:deploy` は CDK スタックのタグ対応リソースと Amplify アプリに `Project=ethglobal-winners-insight` を付けます。設定は `apps/cdk/config/stack.ts` の `costTag` で管理します。

初回デプロイ後に、AWS Billing の[コスト配分タグ](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/activating-tags.html)でユーザー定義の `Project` を有効化してください。同じキーの他の値にも影響するため、CLI は請求設定を変更しません。キーの表示と有効化にはそれぞれ最大24時間かかります。

```bash
pnpm aws:cost            # Project タグに一致する明細のみ
pnpm aws:cost --account  # 同じ AWS アカウントのタグなし明細も含める
```

- Cost Explorer の当月分（UTC、全リージョン、USD）をサービス別に集計します。`UnblendedCost` のうちクレジットと返金を別列に分け、差引額と合計を表示します。照会には `ce:GetCostAndUsage` が必要で、API 利用料が発生します。
- タグのない料金やクレジットはプロジェクト集計から外れます。明細の反映には時間がかかります。該当データがない場合はゼロと判断せず、タグの有効化と `--account` の結果を確認してください。
- AWS Budgets の実績・予測・予算はどちらの表示でもアカウント全体です。照会には `budgets:ViewBudget` を使用します。撤去後に予算がない場合もサービス別料金は確認できます。

**構築とデータ投入**

初回は `EWI_BUDGET_EMAIL` を設定します。`EWI_BUDGET_USD` の既定値は10です。既存スタックの予算パラメーターは引き継ぎます。

1. `pnpm aws:deploy` の確認後、必要なら Amplify を作成し、CDK 差分を表示します。`APPLY` で続行します。途中で中止しても作成済みのリソースは残ります。既存環境の更新時は GitHub Actions の main 公開を依頼します。
2. 初回は `pnpm aws:seed --publish` でデータ投入後に main 公開を依頼します。配信完了は Actions で確認します。公開対象は GitHub の main です。未プッシュのフロント変更は含みません。
3. `aws:seed --dry-run` はキャッシュを検証し、AWS への書き込みは行いません。キャッシュがない場合は `--public-only` で作品だけを投入できます。作品投入と分析投入は別の呼び出しで、後者の失敗時も前者は反映済みです。追加の Bedrock 推論はありません。

**撤去**

通常の `pnpm aws:destroy` では削除しません。実際の撤去には `--execute` と対話端末での確認文の入力が両方必要です。RDS の最終スナップショットは作りません。必要なデータは事前にバックアップしてください。GitHub の `EWI_PUBLISH_DISABLED` を true にして自動公開を止め、配信スタック、Amplify アプリ、アプリ用スタックの順に削除します。CI のテスト、CDKToolkit、共有 OIDC プロバイダー、ローカルファイルは残ります。再構築時にプロバイダーを再利用し、配信設定を同期します。Cognito ユーザーは再招待が必要です。

### AWS での実行

[検証用 CDK 設定](apps/cdk/config/stack.ts) にスタック名、パラメーター、主要リソースの論理 ID と物理名、Lambda の実行設定、公開ルートをまとめています。Lambda は Node.js 26 で動作します。物理名の接頭辞は `ewi-dev` です。既存のスタックに適用する場合は、物理名の指定でリソースが置換される可能性があるため、事前に差分を確認してください。

**検証用の使い捨て構成です。** スタックを削除すると、管理対象の PostgreSQL、シークレット、ログも削除されます。自動バックアップと削除保護は無効、アプリのログ保持期間は 1 日です。永続データの保管には使わないでください。

- VPC 内の 2 AZ に隔離サブネットを配置します。RDS PostgreSQL 16 はシングル AZ、db.t4g.micro、暗号化 gp3 20 GiB です。NAT Gateway は作成せず、Secrets Manager へはインターフェイスエンドポイント経由で接続します。
- `pnpm cdk:synth` は 4 つの配布物をビルドし、テンプレートをローカルに生成します。`apps/api/dist/api` は公開用、`apps/api/dist/import` はマイグレーションと公開 JSON を含む管理用です。
- デプロイ時は予算額 `MonthlyBudgetUsd` と通知先 `BudgetEmail` が必要です。AWS Budgets はアカウント全体の月間実績が 80% を超えた時にメールで通知します。利用を停止する機能はありません。RDS・VPC エンドポイントなどには継続費用が発生します。
- 初回はスタック出力 `ImportFunctionName` の投入用 Lambda を管理者が空のイベント `{}` で実行します。自動実行や HTTP 公開はしません。スキーマ作成、閲覧ロール設定、全大会の一括投入を行います。再投入は同じ作品 ID を更新します。
- 投入完了後、出力 `ApiBaseUrl` を `API_BASE_URL` に指定して Newman で疎通確認します。GET とチャットの POST は認証不要で全オリジンから利用できます。API は閲覧用シークレットだけを参照し、管理用接続情報は投入用 Lambda に限定しています。

### AWS に辞書タグと試験採点を追加する

作品の初回投入後、管理者がリポジトリのルートで実行します。対象アカウントとリージョンを確認し、`IMPORT_FUNCTION` にスタック出力 `ImportFunctionName` を設定します。

```bash
work=$(mktemp -d)
pnpm --filter @ewi/analysis export:pilot "$work/pilot.json" &&
  aws lambda invoke --function-name "$IMPORT_FUNCTION" \
    --payload "fileb://$work/pilot.json" "$work/result.json"
cat "$work/result.json"
```

- `pilot-v1` の100作品を再抽出します。入力と採点設定が一致するローカルキャッシュが必要です。追加推論は行いません。説明文、要約、審査コメントを送信せず、未採点の項目は欠損のまま保存します。
- Lambda は RDS の全作品の公開タイトルと紹介文を辞書分類します。タグと採点は既存レコードを上書きせず追加し、作品・大会や既存の採点が一致しない場合は全体を取り消します。
- `FunctionError` がないことと、`addedScores` と `existingScores` の合計が100になることを確認します。再実行時は新しい一時ディレクトリを使います。

### GitHub Actions から Amplify Hosting へ公開する

東京の検証環境では [CI](.github/workflows/ci.yml) の `lockfile`、`check`、Semgrep、Trivy がすべて成功すると、[公開ジョブ](.github/workflows/amplify.yml) が `main` のビルド成果物を Amplify の `main` に配信します。スキャンは従来どおり検出結果を報告し、実行エラーで失敗します。PR は検証のみです。CDK、DB 投入、Bedrock の実推論は自動化の対象外です。

- 本番用の接続先はリポジトリ変数から取得します。認証情報はビルド成果物に入れません。OIDC を使うのは公開ジョブだけです。
- 配信を直列化し、開始時点で `main` の先頭から外れたコミットをスキップします。公開後に HTML・JS・CSS がビルド結果と一致するか、集計 API がデータを返すかを確認します。
- 再公開する場合は GitHub Actions の `ci` で `Run workflow` を選び、`main` を指定します。確認失敗時に自動で巻き戻す処理はありません。問題のある変更は revert して CI を再実行します。
- バックエンドの変更はローカルから CDK で反映します。接続先が変わった場合は下記の変数同期後に再公開してください。GitHub 連携型の Amplify 自動ビルドを重ねて有効にしないでください。

#### OIDC と公開設定の管理

[専用の CloudFormation テンプレート](.github/aws/amplify-oidc.yml) で GitHub の OIDC プロバイダーと公開ロールを管理します。信頼条件はこのリポジトリの不変 ID を含む `sub`、`main`、再利用ワークフローのパス、STS の audience に限定しています。リポジトリの移転・改名時は `gh api repos/{owner}/{repo}/actions/oidc/customization/sub` で再確認してください。

以下は管理者がローカルで実行します。対象アカウントと GitHub のログイン先を確認してください。現在のスタックは OIDC プロバイダーを所有し、スタック削除時にも保持します。別のスタックですでに同じプロバイダーを管理している場合は重複作成できません。

```bash
aws cloudformation deploy --region ap-northeast-1 \
  --stack-name ewi-dev-github-amplify --template-file .github/aws/amplify-oidc.yml \
  --parameter-overrides AppId=d30k7gpvkp0jho --capabilities CAPABILITY_NAMED_IAM
bash .github/aws/sync-variables.sh
```

同期対象は `AMPLIFY_APP_ID`、`AMPLIFY_ROLE_ARN`、`VITE_API_BASE_URL` と下記のチャット用公開値3つです。`VITE_API_BASE_URL` は CDK の `ApiBaseUrl` を使い、末尾に `/v1` を付けません。[amplify.yml](amplify.yml) は Amplify 側でビルドする場合の設定で、現在の Actions はリポジトリのルートからビルドして `apps/frontend/dist` だけを配信します。

ローカルでは以下のコマンドで公開用ビルドを検証できます。例の URL はビルド確認用のダミーです。通常の開発では従来どおり `pnpm --filter frontend dev` を使います。

```bash
VITE_API_BASE_URL=https://api.example.invalid pnpm --filter frontend build:amplify
```

### 招待制の AI チャット

チャット画面の「招待者ログイン」から Cognito に進みます。管理者は CDK 出力 `ChatPoolId` のユーザープールでメールアドレスを指定して招待します。初回は仮パスワードを変更してください。ログイン後の質問は Bedrock の従量課金対象です。アクセストークンの有効期間は30分で、再読み込み時にも再ログインが必要です。

Amplify の公開ビルドでは `VITE_API_BASE_URL` に加え、次の公開値を設定します。3つを省略するとログインボタンを表示しません。

| 環境変数 | CDK 出力 |
| --- | --- |
| `VITE_CHAT_URL` | `ChatUrl` |
| `VITE_CHAT_DOMAIN` | `ChatDomainUrl` |
| `VITE_CHAT_CLIENT_ID` | `ChatClientId` |

- `apps/cdk/config/stack.ts` の `chat.origin` にフロントのオリジンを指定します。Cognito のコールバック・ログアウト先と Function URL の CORS に使います。別環境では `domainPrefix` も変更します。
- `dist/agent` は VPC 外で動きます。Function URL の `POST /v1/chat` で Bearer アクセストークンを Cognito に照会し、検証後に Strands Agent が Nova 2 Lite を呼びます。応答は NDJSON で逐次配信します。匿名アクセスでも関数の実行料が発生し得ます。
- `dist/tools` は VPC 内の非公開 Lambda です。Agent は Lambda ランタイム同梱の AWS SDK でこの関数を呼び、読み取り専用の集計と出典を取得します。Agent には DB 認証情報を渡しません。
- 同時実行数は各2です。質問数や月額費用の上限ではありません。ブラウザーで表示を停止しても、サーバー側の推論が続く場合があります。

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

### GitHub Actions の依存固定

使うアクションのコミット SHA は [actions.lock](.github/workflows/actions.lock) に固定し、ワークフローの `uses:` には完全なバージョンタグを書きます。CI の `lockfile` ジョブは、記録漏れや固定先とのずれがあると失敗します。

`uses:` を追加・変更したら、ロックファイルを更新して差分を確認し、ワークフローと一緒にコミットしてください。`actions.lock` は手で編集しません。

```bash
gh extension install github/gh-actions-lock   # 初回だけ
gh actions-lock                               # 更新
gh actions-lock --verify                      # 確認
```

固定されるのはアクションだけです。`services` のコンテナイメージ（`postgres:16`）は対象外です。詳しくは[公式ドキュメント](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles)を参照してください。

### CI のセキュリティスキャン

[GitHub Actions](.github/workflows/ci.yml) はプルリクエストと `main` への push で、通常の検証と並行して次の2ジョブを実行します。

| ジョブ | 対象 | 成果物 |
|---|---|---|
| SAST (Semgrep) | `p/default` でソースコードと設定を静的解析。`data` と `docs` を除外 | `semgrep-report` |
| SCA (Trivy) | `pnpm-lock.yaml` の直接・間接依存を開発用も含めて検査。全重大度を報告 | `trivy-report` |

検出件数は各実行の Summary に表示し、詳細は Artifacts の JSON に14日間保存します。検出だけでは CI を失敗させません。スキャナーの実行、ルールや脆弱性 DB の取得、レポート保存などの処理が失敗した場合はジョブも失敗します。Semgrep の解析警告は JSON の `errors` で確認できます。

依存の新規解決には [pnpm の設定](pnpm-workspace.yaml) で公開後7日間の待機期間を設け、配布元の信頼性が下がる更新や間接依存の外部 URL 指定を制限します。Newman 6.2.3 と Postman Collection 4.4.0 は修正前の依存を固定しているため、修正版を指定し、[互換パッチ](patches/) で CSV 読み込みと動的変数を維持しています。更新時は上流で不要になった指定を外し、`pnpm api:test` とスキャンを再実行してください。

## 構成

```
apps/
  analysis/
    src/cli.ts      作品分析コマンドの入口
    src/projects/   辞書分類、Bedrock による審査、キャッシュと DB 保存
    src/chat/       Strands Agent、検索・集計ツールの定義と回答の逐次配信
    src/config/     作品分析とチャットで共有する Bedrock のモデルとリージョン
  api/
    src/handler.ts  公開 API の Lambda ハンドラーとルーティング
    src/import.ts   公開データを投入する管理用 Lambda
    src/local.ts    ローカル開発用の起動処理
    src/http/       リクエスト検証とローカル HTTP サーバー
    src/chat/       チャットの回答生成、定型集計、日英の文言
    src/db/         DB 接続と packages/db/query/api/ の SQL 実行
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

イラスト © みふねたかし（[いらすとや](https://www.irasutoya.com/)） · [チーム開発](https://www.irasutoya.com/2020/04/blog-post_53.html) · [データ分析](https://www.irasutoya.com/2019/09/blog-post_40.html) · [優勝カップ](https://www.irasutoya.com/2018/06/blog-post_90.html)

## ライセンス

本プロジェクト独自のコードとドキュメントには [MIT ライセンス](LICENSE) を適用します。ETHGlobal Showcase のデータや、いらすとやのイラストを含む第三者の素材は対象外です。審査スキルには[原作者のライセンス](apps/analysis/skills/ethglobal-judge/LICENSE)が適用されます。
