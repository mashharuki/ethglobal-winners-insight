-- 課金前に対象の大会と作品が投入済みであることを確認する。
select id from projects where id = $1 and event_slug = $2;
