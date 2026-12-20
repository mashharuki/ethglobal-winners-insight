import type { ApiError, EventSummary } from "@ewi/openapi";
import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { getSummary } from "./database.js";

/** API Gateway のプロキシ応答に合わせ、成功時もエラー時も本文を JSON 文字列にする。 */
function json(statusCode: number, body: EventSummary | ApiError) {
  return {
    statusCode,
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
  };
}

/** GET /v1/events/{eventSlug}/summary で公開用の大会集計を返す。 */
export async function handler(event: Pick<APIGatewayProxyEventV2, "pathParameters">) {
  const slug = event.pathParameters?.eventSlug;
  // OpenAPI の eventSlug と同じ制約で検証し、不正な入力は DB 接続前に弾く。
  if (!slug || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) {
    return json(400, { code: "INVALID_EVENT_SLUG", message: "大会の識別子が不正です" });
  }
  try {
    const summary = await getSummary(slug);
    // 登録済みで作品が 0 件の大会には、各項目が 0 の集計を 200 で返す。
    if (!summary) return json(404, { code: "EVENT_NOT_FOUND", message: "大会が見つかりません" });
    return json(200, summary);
  } catch (error) {
    // DB エラーの本文には接続情報が含まれ得るため、ログには大会とエラー種別だけを残す。
    console.error("大会集計の取得に失敗しました", {
      eventSlug: slug,
      errorType: error instanceof Error ? error.name : "unknown",
    });
    return json(500, { code: "INTERNAL_ERROR", message: "大会の集計を取得できませんでした" });
  }
}
