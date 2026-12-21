import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Composer } from "./components/Composer";
import { Dashboard } from "./components/dashboard/Dashboard";
import { Layout } from "./components/Layout";
import { Thread } from "./components/Thread";
import { Welcome } from "./components/Welcome";
import { useChat } from "./hooks/useChat";
import { useDashboard } from "./hooks/useDashboard";
import { currentPage } from "./utils/navigation";
import "./css/App.css";
import "./css/dashboard.css";
import "./css/details.css";

export default function App() {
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
  const { data, error, snapshot, retry } = useDashboard();
  // 会話と入力中の下書きは、ダッシュボードを見に行っても保持する。
  const { turns, partial, agent, ask, pending, reset, ...input } = useChat(
    i18n.language === "en" ? "en" : "ja",
    data?.summary,
  );
  const composer = <Composer {...input} ask={ask} pending={pending} />;
  const chat = page === "chat";
  return (
    <Layout page={page} pending={pending} agent={agent} reset={reset}>
      {error || snapshot ? (
        <div className="notice" role="status">
          {t(error ? "unavailable" : chat ? "offlineChat" : "saved")}
          <button type="button" onClick={retry}>
            {t("retry")}
          </button>
        </div>
      ) : null}
      {!data ? (
        !error && <main className="loading" aria-label={t("loadData")} aria-busy="true" />
      ) : !chat ? (
        <main className="dashboard">
          <Dashboard hash={hash} data={data} page={page} />
        </main>
      ) : (
        !snapshot && (
          <main className={turns.length ? "conversation" : "welcome"}>
            {turns.length ? (
              <>
                <div className="thread-pane">
                  <Thread
                    turns={turns}
                    partial={partial}
                    agent={agent}
                    pending={pending}
                    ask={ask}
                  />
                </div>
                <div className="bottom">{composer}</div>
              </>
            ) : (
              <Welcome agent={agent} ask={ask}>
                {composer}
              </Welcome>
            )}
          </main>
        )
      )}
    </Layout>
  );
}
