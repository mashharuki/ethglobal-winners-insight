// 検索条件は URL に残し、作品詳細から戻ったときも同じページを開く。
export function projectFilters(form: FormData) {
  const next = new URLSearchParams();
  for (const [key, value] of form) {
    if (typeof value !== "string" || !value.trim()) continue;
    if (key === "award") {
      // ファイナリストは受賞作品の一部なので、専用の条件で絞り込む。
      if (value === "finalist") next.set("isFinalist", "true");
      else next.set("isWinner", value);
    } else next.set(key, value.trim());
  }
  return next;
}
