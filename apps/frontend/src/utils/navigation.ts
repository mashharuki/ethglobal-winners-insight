// 静的ホスティングでも各画面を直接開けるよう URL のハッシュを使う。
export const pages = ["overview", "hackathons", "partners", "annual", "chat"] as const;
export type Page = (typeof pages)[number];
export function currentPage(hash = location.hash) {
  return pages.find((page) => hash === `#${page}`) ?? "overview";
}
