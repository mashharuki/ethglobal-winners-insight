// 静的ホスティングでも各画面を直接開けるよう URL のハッシュを使う。
export const pages = [
  "overview",
  "hackathons",
  "projects",
  "partners",
  "annual",
  "insights",
  "chat",
] as const;
export type Page = (typeof pages)[number];
export function currentPage(hash = location.hash) {
  return pages.find((page) => hash.split(/[/?]/)[0] === `#${page}`) ?? "overview";
}
