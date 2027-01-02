import { useCallback, useEffect, useState } from "react";

const domain = import.meta.env.VITE_CHAT_DOMAIN;
const client = import.meta.env.VITE_CHAT_CLIENT_ID;
export const chatUrl = (import.meta.env.VITE_CHAT_URL ?? "").replace(/\/$/, "");
const enabled = Boolean(domain && client && chatUrl);
const key = "ewi.chat.pkce";
const redirect = () => `${location.origin}/`;
const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

// 公開クライアントなのでシークレットを埋め込まず、認可コードをタブ固有の PKCE で保護する。
async function login() {
  const state = crypto.randomUUID();
  const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = encode(
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))),
  );
  sessionStorage.setItem(key, JSON.stringify({ state, verifier }));
  const params = new URLSearchParams({
    client_id: client,
    response_type: "code",
    redirect_uri: redirect(),
    scope: "openid aws.cognito.signin.user.admin",
    state,
    code_challenge_method: "S256",
    code_challenge: challenge,
  });
  location.assign(`${domain}/oauth2/authorize?${params}`);
}

async function exchange() {
  const params = new URLSearchParams(location.search);
  if (!params.has("code") && !params.has("error")) return;
  history.replaceState(null, "", "/#chat");
  // replaceState 単独ではルーターに遷移が伝わらない。
  window.dispatchEvent(new HashChangeEvent("hashchange"));
  // ログインを始めたタブの state と照合し、認可コードの交換に使う情報は一度で破棄する。
  const saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
  sessionStorage.removeItem(key);
  const code = params.get("code");
  if (!code || !saved?.state || saved.state !== params.get("state")) throw new Error();
  const res = await fetch(`${domain}/oauth2/token`, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: client,
      code,
      code_verifier: saved.verifier,
      redirect_uri: redirect(),
    }),
  });
  if (!res.ok) throw new Error();
  const data = await res.json();
  if (!data.access_token || !data.expires_in) throw new Error();
  // Cognito の sub は同じ利用者が再ログインしても変わらない。画面内の履歴の区別だけに使い、
  // API の認可は引き続きサーバーで行う。トークンそのものは保存キーに含めない。
  const payload = String(data.access_token).split(".")[1];
  const { sub } = JSON.parse(atob(payload.replaceAll("-", "+").replaceAll("_", "/")));
  if (typeof sub !== "string" || !sub) throw new Error();
  return {
    owner: `cognito:${client}:${sub}`,
    token: String(data.access_token),
    refresh: String(data.refresh_token),
    expires: Date.now() + data.expires_in * 1000,
  };
}

type Session = Awaited<ReturnType<typeof exchange>>;
// StrictMode でも同じ認可コードを二度交換しない。トークンをブラウザーの永続ストレージに保存しない。
let callback: Promise<Session> | undefined;
export function useChatLogin() {
  const [session, setSession] = useState<Session>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    callback ??= exchange();
    callback
      .then(setSession)
      .catch(() => setFailed(true))
      .finally(() => {
        callback = undefined;
      });
  }, []);
  const expire = useCallback(() => {
    setSession(undefined);
    setFailed(true);
  }, []);
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(expire, session.expires - Date.now());
    return () => clearTimeout(timer);
  }, [session, expire]);
  async function logout() {
    setSession(undefined);
    try {
      if (session)
        await fetch(`${domain}/oauth2/revoke`, {
          method: "POST",
          body: new URLSearchParams({ client_id: client, token: session.refresh }),
          signal: AbortSignal.timeout(4000),
        });
    } finally {
      location.assign(
        `${domain}/logout?${new URLSearchParams({ client_id: client, logout_uri: redirect() })}`,
      );
    }
  }
  return {
    enabled,
    failed,
    owner: session?.owner ?? "guest",
    token: session?.token,
    expire,
    toggle: session ? logout : login,
  };
}
