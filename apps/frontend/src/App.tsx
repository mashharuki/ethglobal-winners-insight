import { lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChatHistory } from "./components/ChatHistory";
import { Composer } from "./components/Composer";
import { Dashboard } from "./components/dashboard/Dashboard";
import { Layout } from "./components/Layout";

import { Welcome } from "./components/Welcome";
import { useChat } from "./hooks/useChat";
import { useChatLogin } from "./hooks/useChatLogin";
import { useDashboard } from "./hooks/useDashboard";
import { currentPage } from "./utils/navigation";
import "./css/App.css";
import "./css/dashboard.css";
import "./css/details.css";
import "./css/history.css";

// Markdown とグラフは、回答の表示が必要になるまで読み込まない。
const Thread = lazy(async () => ({ default: (await import("./components/Thread")).Thread }));

export default function App() {
  const auth = useChatLogin();
  const dashboard = useDashboard();
  // 利用者が変わったときは会話・下書き・履歴一覧をまとめて破棄する。
  return <Workspace key={auth.owner} auth={auth} dashboard={dashboard} />;
}

function Workspace({
  auth,
  dashboard,
}: {
  auth: ReturnType<typeof useChatLogin>;
  dashboard: ReturnType<typeof useDashboard>;
}) {
  const { t, i18n } = useTranslation();
  const [hash, setHash] = useState(location.hash);
  const page = currentPage(hash);
  useEffect(() => {
    // ブラウザーの戻る・進む操作でもメニューと表示内容を同期する。
    const navigate = () => {
      window.scrollTo(0, 0);
      setHash(location.hash);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const { data, error, snapshot, retry } = dashboard;
  // 会話と入力中の下書きは、ダッシュボードを見に行っても保持する。
  const {
    turns,
    partial,
    agent,
    ask,
    pending,
    threadId,
    openThread,
    saveError,
    saving,
    retrySave,
    ...input
  } = useChat(i18n.language === "en" ? "en" : "ja", auth, data?.summary);
  const composer = <Composer saving={saving} {...input} ask={ask} pending={pending} />;
  const chat = page === "chat";
  // API 停止中も保存済みの会話は閲覧できるようにし、送信と再試行だけを制限する。
  const online = Boolean(data && !snapshot);
  return (
    <Layout
      page={page}
      agent={agent}
      chatActions={
        <ChatHistory
          owner={auth.owner}
          token={auth.token}
          pending={pending}
          threadId={threadId}
          openThread={openThread}
          unsaved={!!saveError}
        />
      }
    >
      {chat && saveError && (
        <div className="notice" role="alert">
          {t(saveError)}
          {saveError === "cloudFailed" && (
            <button type="button" disabled={pending} onClick={() => void retrySave()}>
              {t("retrySave")}
            </button>
          )}
        </div>
      )}
      {error || snapshot ? (
        <div className="notice" role="status">
          {t(error ? "unavailable" : chat ? "offlineChat" : "saved")}
          <button type="button" onClick={retry}>
            {t("retry")}
          </button>
        </div>
      ) : null}
      {chat && turns.length > 0 ? (
        <main className="conversation">
          <div className="thread-pane">
            <Suspense fallback={<p role="status">{t("loading")}</p>}>
              <Thread
                key={threadId}
                turns={turns}
                partial={partial}
                agent={agent}
                pending={pending}
                ask={ask}
                readOnly={!online}
              />
            </Suspense>
          </div>
          {online && <div className="bottom">{composer}</div>}
        </main>
      ) : !data ? (
        !error && <main className="loading" aria-label={t("loadData")} aria-busy="true" />
      ) : !chat ? (
        <main className="dashboard">
          <Dashboard hash={hash} data={data} page={page} />
        </main>
      ) : (
        online && (
          <main className="welcome">
            <Welcome signedIn={!!auth.token} agent={agent} ask={ask}>
              {composer}
            </Welcome>
          </main>
        )
      )}
    </Layout>
  );
}
