# 取得範囲と完全性

- ETHGlobal への通信は Context.dev 経由のみ。Throttle でリクエスト開始間隔を最低 2,200 ms 空ける。既定は逐次取得。明示的な batch モードでは外部側の並列度を制御できない。
- 一覧は全作品が対象。既定の詳細取得の候補は賞ロゴ付きの作品だけ。ファイナリスト（組織 ID xdat5）も含む。非受賞作の詳細も取得するのは --all-projects 明示時だけ。--all-events は events.ts の登録大会を順次処理する。賞未反映の大会ではロゴなしでも非受賞とは断定できない。
- listPages.ts は次ページのリンクで巡回し、作品 ID で重複排除。既定上限は 40 ページ。正常終了だけでは全件取得を保証できない。各ページの新規 ID 数、次ページリンク、上限到達、既知の大会規模を突き合わせる。新規 ID がない場合はキャッシュを避けて再試行し、解消しなければ未完了。
- 一覧は Context.dev の formats.bytes を UTF-8 に復号してからローカルでリンクを絞る。描画後の HTML だけを要求すると応答 URL の page=2 が消え、先頭と同じ作品だけが返る現象を Lisbon で確認。旧 HTML も --resume で再利用可。詳細は Markdown のまま。
- Context.dev の概算は一覧リクエスト数＋重複排除後の取得対象作品数を基本に、単価と再試行を反映。賞の件数は使わない。Bedrock は別料金。過去の creditsRemaining は実行時点の値。
- --resume は大会別の最新の一覧・詳細を再利用。detailsRequested は今回の詳細取得対象数、detailsFetched は再利用分を含む。実費は取得直後の report.json の creditsConsumed を確認。キャッシュヒットを無料と仮定しない。
