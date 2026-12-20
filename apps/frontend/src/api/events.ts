import type { EventSummary } from "@ewi/openapi";

/** 未登録の大会は null、通信エラーとその他の HTTP エラーは呼び出し元に伝える。 */
export async function getEventSummary(
  baseUrl: string,
  eventSlug: string,
  signal?: AbortSignal,
): Promise<EventSummary | null> {
  const endpoint = `${baseUrl.replace(/\/+$/, "")}/v1/events/${encodeURIComponent(eventSlug)}/summary`;
  const response = await fetch(endpoint, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`大会サマリーの取得に失敗しました（HTTP ${response.status}）`);
  return response.json();
}
