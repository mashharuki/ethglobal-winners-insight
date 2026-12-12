# M0 調査メモ（2026-12-12）

Context.dev の Scrape で ETHGlobal Showcase を確認した結果です。実装はこの観察を前提にしています。サイトの構造が変わったら、まずここを見直してください。

## 一覧ページ

- URL: `https://ethglobal.com/showcase?events=<slug>`（2 ページ目以降は `&page=N`）
- 1 ページあたり約 33 枚のカード。
- カードは `<a href="/showcase/<slug>-<5 文字 ID>">`。中に作品名の `<h2>`、一行説明の `<p>`、大会名の `div.rounded-full` がある。
- 受賞作のカードには賞ロゴが付く: `<img alt="prize" src="https://cdn.ethglobal.com/organizations/<組織 ID>/square-logo/default.png">`
- ファイナリスト賞のロゴは組織 ID `xdat5`（ETHGlobal 自身）。
- ページ送りは `a[href="/showcase?events=<slug>&page=N"]`。

## 詳細ページ（Markdown、mainContentOnly）

```
## <作品名>
### Created At
[ETHGlobal <大会名>](https://ethglobal.com/events/<slug>)
---
### Winner of
#### <スポンサー> - <賞名> <順位>
#### ETHGlobal - 🏆 ETHGlobal <大会名> Finalist
### Project Description
...
### How it's Made
...
![background image](...)
## Join the mailing list
```

- 受賞していない作品には「Winner of」がない。
- 順位（`1st place` など）がない賞もある（プール賞など）。
- `includeSelectors: ["main"]` では本文が空になった。`mainContentOnly: true` を使う。

## 受賞の印が付いている大会

| 大会 | 一覧 1 ページ目の賞ロゴ |
| --- | ---: |
| agenticmarkets | 0 |
| mumbai | 0 |
| tokyo2026 | 0 |
| ethonline2026 | 0 |
| lisbon2026 | 12 |

計画書は「受賞作だけに賞ロゴが付く」ことを前提にしていましたが、これは受賞発表が一覧に反映された大会でしか成り立ちません。M1 の対象は、賞ロゴが付いている直近の大会である `lisbon2026` にしました。

## Context.dev の使い方で分かったこと

- `parse` のネストしたルールは子孫要素にしか当たらず、要素自身の属性（`@href`）を取れない。一覧は HTML を受け取り、手元で cheerio で読むことにした（テストもしやすい）。
- 一覧は `includeSelectors` でカードとページ送りのリンクに絞ると、受け取る量がかなり減る。
- 同じページを繰り返し取るとキャッシュに当たる（`cache_metadata.status: "hit"`）。

## 計画書からの変更

- 一覧の解析を Context.dev の `parse`（CSS ルール）から、HTML を受け取って手元で解析する方式に変えた。理由は上のとおり。
- 詳細の取得は既定を 1 件ずつ（2.2 秒間隔）にし、Batch API は `--detail-mode batch` を明示したときだけ使う。Batch では間隔をこちらで保証できないため。
- `projects` に `is_finalist` と `prize_org_ids` を足した。`project_prizes` に `is_finalist` を足した。
- スポンサーの ID はスポンサー名を正規化した文字列（`The Graph` → `the-graph`）。賞ロゴの組織 ID と「Winner of」の行を確実に対応づける方法がまだないため。
- `project_embeddings`（pgvector）は拡張マイルストーンで別マイグレーションにする。
