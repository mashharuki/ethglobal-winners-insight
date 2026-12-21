// Vite はビルド時に API の URL を埋め込む。公開用ビルドでは保存版への切り替えを防ぐ。
const base = process.env.VITE_API_BASE_URL;
// 各リクエストで /v1 を付けるため、ここでは API のベース URL だけを受け付ける。
const url = base && URL.parse(base);
if (
  !url ||
  url.protocol !== "https:" ||
  url.username ||
  url.password ||
  !/^https:\/\/[^/]/.test(base) ||
  /[?#\s\\]/.test(base) ||
  /\/v1(?:\/|$)/.test(url.pathname)
) {
  // 設定値に誤って認証情報が含まれてもログには残さない。
  throw new Error("VITE_API_BASE_URL に CDK の ApiBaseUrl を指定してください（HTTPS、/v1 なし）");
}
