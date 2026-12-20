-- パスワードをクエリ本文に埋め込まず、同じトランザクション内の初期化処理だけに渡す。
select set_config('ewi.reader_password', $1, true), set_config('ewi.reader_name', $2, true);
