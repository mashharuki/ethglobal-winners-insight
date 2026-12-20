import type { ChatQuestion } from "@ewi/openapi";
import type { APIGatewayProxyEventV2 } from "aws-lambda";

export const slugPattern = /^[a-z0-9][a-z0-9-]{0,99}$/;
export const sponsorPattern = /^[a-z0-9][a-z0-9-]{0,255}$/;
export type ApiEvent = Pick<
  APIGatewayProxyEventV2,
  "routeKey" | "pathParameters" | "queryStringParameters" | "body"
> & { isBase64Encoded?: boolean };

/** ページ指定と検索条件を検証してから、projects.sql の順番に並べる。 */
export function searchParams(query: NonNullable<ApiEvent["queryStringParameters"]>) {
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

/** JSON と入力値を検証し、チャット側には型の確定した値だけを渡す。 */
export function parseChat(event: ApiEvent): Required<ChatQuestion> | undefined {
  // Lambda はローカルサーバーを経由しないため、ここでも本文のバイト数を検証する。
  if (!event.body || event.isBase64Encoded || Buffer.byteLength(event.body) > 4096) return;
  // 履歴はクライアントから受け取るため、質問と別に件数と文字数を検証する。
  let question: unknown, history: unknown, language: unknown;
  try {
    // 言語指定のない既存クライアントには、従来どおり日本語で回答する。
    ({ question, history = [], language = "ja" } = JSON.parse(event.body));
  } catch {
    return;
  }
  if (typeof question !== "string" || !question.trim() || question.length > 300) return;
  if (
    (language !== "en" && language !== "ja") ||
    !Array.isArray(history) ||
    history.length > 2 ||
    history.some((x) => typeof x !== "string" || x.length > 400)
  )
    return;
  return { question: question.trim(), history, language };
}
