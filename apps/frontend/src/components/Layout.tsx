import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Page } from "../utils/navigation";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

export function Layout({
  page,
  agent,
  pending,
  reset,
  children,
}: {
  page: Page;
  agent: boolean;
  pending: boolean;
  reset: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [small, setSmall] = useState(() => matchMedia("(max-width: 850px)").matches);
  // PC の折りたたみ設定とスマホのメニュー開閉を別に管理し、画面幅を戻しても設定を保つ。
  const [compact, setCompact] = useState(false);
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const mq = matchMedia("(max-width: 850px)");
    const resize = () => {
      setSmall(mq.matches);
      setOpen(false);
    };
    mq.addEventListener("change", resize);
    return () => mq.removeEventListener("change", resize);
  }, []);
  useEffect(() => {
    if (open) drawer.current?.showModal();
    else drawer.current?.close();
  }, [open]);
  useEffect(() => {
    document.title = t(page) + " | ETHGlobal Winners Insight";
  }, [page, t]);

  const sidebar = <Sidebar page={page} close={() => setOpen(false)} />;
  return (
    <div className={"shell" + (compact && !small ? " compact" : "")}>
      {small ? (
        <dialog
          ref={drawer}
          aria-label={t("navigation")}
          onClose={() => setOpen(false)}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          {sidebar}
        </dialog>
      ) : (
        sidebar
      )}
      <div className="workspace">
        <Header
          page={page}
          pending={pending}
          onReset={reset}
          expanded={small ? open : !compact}
          toggle={() => (small ? setOpen(true) : setCompact(!compact))}
        />
        {children}
        <Footer agent={page === "chat" && agent} />
      </div>
    </div>
  );
}
