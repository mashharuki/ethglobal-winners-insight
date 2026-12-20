import { useEffect, useState } from "react";
import { dashboard } from "../api/dashboard";

type Result = Awaited<ReturnType<typeof dashboard>>;
export function useDashboard() {
  const [state, setState] = useState<Result | "loading" | "error">("loading");
  useEffect(() => {
    if (state !== "loading") return;
    // 再試行や画面の破棄で不要になった通信を止め、古い応答による上書きを防ぐ。
    const controller = new AbortController();
    dashboard(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setState(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error");
      });
    return () => controller.abort();
  }, [state]);
  return {
    ...(typeof state === "object" ? state : {}),
    error: state === "error",
    retry: () => setState("loading"),
  };
}
