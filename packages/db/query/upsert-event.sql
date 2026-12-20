-- 大会の識別子（$1）をキーに大会名（$2）と開催日（$3）を登録・更新する。
-- 一覧だけを取得した場合など、今回の大会名が NULL なら登録済みの名前を残す。
insert into events (slug, name, started_on)
values ($1, $2, $3)
on conflict (slug) do update
set name = coalesce(excluded.name, events.name),
    started_on = coalesce(excluded.started_on, events.started_on);
