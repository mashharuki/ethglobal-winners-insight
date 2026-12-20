import type { AnnualTrend, DashboardSummary, EventRow, Sponsor } from "@ewi/openapi";

export const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");
export interface DashboardData {
  summary: DashboardSummary;
  events: EventRow[];
  trends: AnnualTrend[];
  sponsors: Sponsor[];
}

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

// 表とグラフで取得元が混ざらないよう、失敗時は集計全体を同じ保存版に切り替える。
export async function dashboard(signal: AbortSignal) {
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(8000)]);
  try {
    const [summary, events, trends, sponsors] = await Promise.all([
      read<DashboardSummary>(base + "/v1/dashboard/summary", timeout),
      read<EventRow[]>(base + "/v1/events", timeout),
      read<AnnualTrend[]>(base + "/v1/trends", timeout),
      read<Sponsor[]>(base + "/v1/sponsors", timeout),
    ]);
    return { data: { summary, events, trends, sponsors }, snapshot: false };
  } catch (error) {
    if (signal.aborted || base) throw error;
    return {
      data: await read<DashboardData>(import.meta.env.BASE_URL + "dashboard.json", signal),
      snapshot: true,
    };
  }
}
