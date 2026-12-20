import type { ApiError } from "@ewi/openapi";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { type Analyst, ask } from "./chat.js";
import { getSummary, queries } from "./db/queries.js";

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
const slugPattern = /^[a-z0-9][a-z0-9-]{0,99}$/;
const sponsorPattern = /^[a-z0-9][a-z0-9-]{0,255}$/;
type Event = Pick<
  APIGatewayProxyEventV2,
  "routeKey" | "pathParameters" | "queryStringParameters" | "body"
> & { isBase64Encoded?: boolean };

/** ページ指定と検索条件を検証してから、projects.sql の順番に並べる。 */
function searchParams(query: NonNullable<Event["queryStringParameters"]>) {
  const { eventSlug, sponsorId, tag, isWinner, isFinalist, q, limit = "20", offset = "0" } = query;
  if (
    (eventSlug !== undefined && !slugPattern.test(eventSlug)) ||
    (sponsorId !== undefined && !sponsorPattern.test(sponsorId)) ||
    [tag, q].some((v) => v !== undefined && (!v.trim() || v.length > 100 || v.includes("\0"))) ||
    [isWinner, isFinalist].some((v) => v !== undefined && v !== "true" && v !== "false") ||
    !/^\d+$/.test(limit) ||
    Number(limit) < 1 ||
    Number(limit) > 100 ||
    !/^\d+$/.test(offset) ||
    Number(offset) > 1000000
  )
    return;
  return [eventSlug, sponsorId, tag, isWinner, isFinalist, q, Number(limit), Number(offset)];
}

/** API Gateway のルートキーで処理を選ぶ。SQL エラーや認証情報は公開しない。 */
export async function handler(event: Event) {
  return handleRequest(event);
}

export async function handleRequest(
  event: Event,
  analyst?: Analyst,
  progress?: Parameters<Analyst>[3],
) {
  const { eventSlug, id } = event.pathParameters ?? {};
  try {
    switch (event.routeKey) {
      case "POST /v1/chat": {
        if (!event.body || event.isBase64Encoded || Buffer.byteLength(event.body) > 4096)
          return invalid();
        // 履歴はクライアントから受け取るため、質問と別に件数と文字数を検証する。
        let question: unknown, history: unknown, language: unknown;
        try {
          // 言語指定のない既存クライアントには、従来どおり日本語で回答する。
          ({ question, history = [], language = "ja" } = JSON.parse(event.body));
        } catch {
          return invalid();
        }
        if (typeof question !== "string" || !question.trim() || question.length > 300)
          return invalid();
        if (
          (language !== "en" && language !== "ja") ||
          !Array.isArray(history) ||
          history.length > 2 ||
          history.some((x) => typeof x !== "string" || x.length > 400)
        )
          return invalid();
        return json(200, await ask(question.trim(), history, analyst, progress, language));
      }
      case "GET /v1/events/{eventSlug}/summary": {
        if (!eventSlug || !slugPattern.test(eventSlug))
          return error(400, "INVALID_EVENT_SLUG", "大会の識別子が不正です");
        const summary = await getSummary(eventSlug);
        return summary ? json(200, summary) : error(404, "EVENT_NOT_FOUND", "大会が見つかりません");
      }
      case "GET /v1/dashboard/summary":
        return json(
          200,
          analyst
            ? { ...(await queries.dashboard()), agentEnabled: true }
            : await queries.dashboard(),
        );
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
