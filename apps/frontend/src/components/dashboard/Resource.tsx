import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { base } from "../../api/dashboard";

// URL が変わったら前の通信を中止し、別の大会や検索条件の結果を表示しない。
export function Resource<T>({
  path,
  children,
}: {
  path: string;
  children: (value: T) => ReactNode;
}) {
  return (
    <Request key={path} path={path}>
      {children}
    </Request>
  );
}
function Request<T>({ path, children }: { path: string; children: (value: T) => ReactNode }) {
  const { t } = useTranslation();
  const [data, setData] = useState<T>();
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(base + "/v1/" + path, {
      cache: attempt ? "reload" : "default",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    })
      .then((response) => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [path, attempt]);
  if (error)
    return (
      <div className="notice" role="alert">
        {t("unavailable")}
        <button
          type="button"
          onClick={() => {
            setError(false);
            retry(attempt + 1);
          }}
        >
          {t("retry")}
        </button>
      </div>
    );
  return data === undefined ? (
    <div role="status" className="panel detail">
      {t("loadData")}…
    </div>
  ) : (
    children(data)
  );
}

export function Figures({ rows }: { rows: [string, string | number][] }) {
  return (
    <dl className="figures">
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}
