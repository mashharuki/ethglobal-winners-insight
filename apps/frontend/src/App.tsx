import { useTranslation } from "react-i18next";
import { Composer } from "./components/Composer";
import { Footer } from "./components/Footer";
import { Header } from "./components/Header";
import { Thread } from "./components/Thread";
import { Welcome } from "./components/Welcome";
import { useChat } from "./hooks/useChat";
import "./css/App.css";

export default function App() {
  const { i18n } = useTranslation();
  const { turns, partial, agent, ask, pending, reset, ...input } = useChat(
    i18n.language === "en" ? "en" : "ja",
  );
  // 入力欄は最初の質問を送ると画面下部へ移る。下書きと送信状態は親の useChat で維持する。
  const composer = <Composer {...input} ask={ask} pending={pending} />;
  return (
    <>
      <Header pending={pending} onReset={reset} />
      <main className={turns.length ? "conversation" : "welcome"}>
        {turns.length ? (
          <>
            <Thread turns={turns} partial={partial} agent={agent} pending={pending} ask={ask} />
            <div className="bottom">{composer}</div>
          </>
        ) : (
          <Welcome agent={agent} ask={ask}>
            {composer}
          </Welcome>
        )}
      </main>
      <Footer agent={agent} />
    </>
  );
}
