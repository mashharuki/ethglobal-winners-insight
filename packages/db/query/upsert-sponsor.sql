-- スポンサー名を正規化した ID（$1）を大会間で共有する。
-- 同じ ID が登録済みなら、表示名を今回の入力値（$2）に更新する。
insert into sponsors (id, name)
values ($1, $2)
on conflict (id) do update set name = excluded.name;
