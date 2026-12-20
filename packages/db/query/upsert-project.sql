-- 作品 ID（$1）をキーに作品を登録・更新する。大会は event_slug（$3）で識別する。
-- 更新時の excluded は今回の入力値、projects は登録済みの値を指す。
insert into projects (
  id, slug, event_slug, title, tagline, description, how_its_made,
  url, is_winner, is_finalist, prize_org_ids, scraped_at
)
values (
  $1, $2, $3, $4, $5, $6, $7,
  $8, $9, $10, $11, $12
)
on conflict (id) do update set
  slug = excluded.slug,
  title = excluded.title,
  tagline = excluded.tagline,
  -- 説明文や実装方法が NULL のときは、それぞれの登録済みの値を残す。
  description = coalesce(excluded.description, projects.description),
  how_its_made = coalesce(excluded.how_its_made, projects.how_its_made),
  url = excluded.url,
  is_winner = excluded.is_winner,
  is_finalist = excluded.is_finalist,
  prize_org_ids = excluded.prize_org_ids,
  scraped_at = excluded.scraped_at
-- 別大会の同一 ID は更新しない。更新件数が 0 なら呼び出し側が投入を中止する。
where projects.event_slug = excluded.event_slug;
