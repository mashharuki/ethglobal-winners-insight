// 未検証の JWT は対象外のリクエストを除くためだけに読む。署名・失効は Cognito に確認する。
export async function authorized(header?: string) {
  const token = header?.match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
  if (!token || token.length > 8192 || !process.env.CHAT_CLIENT_ID || !process.env.CHAT_POOL_ID)
    return false;
  const endpoint = `https://cognito-idp.${process.env.AWS_REGION}.amazonaws.com`;
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString());
    if (
      claims.token_use !== "access" ||
      claims.client_id !== process.env.CHAT_CLIENT_ID ||
      claims.iss !== `${endpoint}/${process.env.CHAT_POOL_ID}` ||
      !(claims.exp > Date.now() / 1000)
    )
      return false;
    // 検証先は Lambda のリージョンから決める。トークン内の URL には認証情報を送らない。
    const res = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": "AWSCognitoIdentityProviderService.GetUser",
      },
      body: JSON.stringify({ AccessToken: token }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return false;
    const user = await res.json();
    if (!user.Username || user.Username !== claims.username) return false;
    // クライアントが申告した識別子を使わず、GetUser が返した不変の sub に限定する。
    const sub = user.UserAttributes?.find((attr: { Name: string }) => attr.Name === "sub")?.Value;
    return typeof sub === "string" && sub.length > 0 && sub === claims.sub ? sub : false;
  } catch {
    return false;
  }
}
