import type { ApiError } from "@ewi/openapi";
import { type Analyst, ask } from "./chat/service.js";
import { insights } from "./db/insights.js";
import { getSummary, queries } from "./db/queries.js";
import {
  type ApiEvent,
  parseChat,
  searchParams,
  slugPattern,
  sponsorPattern,
} from "./http/validation.js";

function json(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  };
}
function error(status: number, code: string, message: string) {
  return json(status, { code, message } satisfies ApiError);
}
const invalid = () => error(400, "INVALID_PARAMETER", "パラメーターが不正です");

/** API Gateway のルートキーで処理を選ぶ。SQL エラーや認証情報は公開しない。 */
export async function handler(event: ApiEvent) {
  return handleRequest(event);
}

export async function handleRequest(
  event: ApiEvent,
  analyst?: Analyst,
  progress?: Parameters<Analyst>[3],
) {
  const { eventSlug, id } = event.pathParameters ?? {};
  try {
    switch (event.routeKey) {
      case "POST /v1/chat": {
        const input = parseChat(event);
        if (!input) return invalid();
        const { question, history, language } = input;
        return json(200, await ask(question, history, analyst, progress, language));
      }
      case "GET /v1/events/{eventSlug}/summary": {
        if (!eventSlug || !slugPattern.test(eventSlug))
          return error(400, "INVALID_EVENT_SLUG", "大会の識別子が不正です");
        const summary = await getSummary(eventSlug);
        return summary ? json(200, summary) : error(404, "EVENT_NOT_FOUND", "大会が見つかりません");
      }
      case "GET /v1/dashboard/summary": {
        const include = event.queryStringParameters?.includeInsights;
        if (include !== undefined && include !== "true" && include !== "false") return invalid();
        // 通常のトップ表示では追加集計を行わない。採点済みの集計にモデル呼び出しは不要。
        const summary = await queries.dashboard();
        return json(200, {
          ...summary,
          ...(analyst ? { agentEnabled: true } : {}),
          ...(include === "true" ? { insights: await insights() } : {}),
        });
      }
      case "GET /v1/events":
        return json(200, await queries.events());
      case "GET /v1/projects": {
        const params = searchParams(event.queryStringParameters ?? {});
        return params ? json(200, await queries.projects(params)) : invalid();
      }
      case "GET /v1/projects/{id}": {
        if (!id || !/^[a-zA-Z0-9]{5}$/.test(id)) return invalid();
        const project = await queries.project(id);
        return project
          ? json(200, project)
          : error(404, "PROJECT_NOT_FOUND", "該当するデータがありません");
      }
      case "GET /v1/sponsors":
        return json(200, await queries.sponsors());
      case "GET /v1/sponsors/{id}/summary": {
        if (!id || !sponsorPattern.test(id)) return invalid();
        const sponsor = await queries.sponsor(id);
        return sponsor
          ? json(200, sponsor)
          : error(404, "SPONSOR_NOT_FOUND", "該当するデータがありません");
      }
      case "GET /v1/trends":
        return json(200, await queries.trends());
      case "GET /v1/tags":
        return json(200, await queries.tags());
      default:
        return error(404, "NOT_FOUND", "該当するルートがありません");
    }
  } catch (err) {
    console.error("データ取得に失敗しました", {
      route: event.routeKey,
      errorType: err instanceof Error ? err.name : "unknown",
    });
    return error(500, "INTERNAL_ERROR", "データを取得できませんでした");
  }
}
