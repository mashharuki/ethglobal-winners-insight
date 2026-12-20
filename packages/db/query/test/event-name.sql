-- 大会の識別子（$1）で登録行を探し、再投入後の大会名やロールバック後の行の有無を確認する。
select name from events where slug = $1;
