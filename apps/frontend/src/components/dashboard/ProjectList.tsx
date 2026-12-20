import type { ProjectPage } from "@ewi/openapi";
import { useTranslation } from "react-i18next";
import { Resource } from "./Resource";

export function ProjectList({ filters, route }: { filters: URLSearchParams; route: string }) {
  const { t } = useTranslation();
  // ページサイズは API 用のコピーにだけ設定し、詳細へのリンクには検索条件と現在位置を残す。
  const params = new URLSearchParams(filters);
  params.set("limit", "12");
  function link(offset: number) {
    const next = new URLSearchParams(filters);
    next.set("offset", String(offset));
    return route + "?" + next;
  }
  return (
    <Resource<ProjectPage> path={"projects?" + params}>
      {({ items, total, offset, limit }) => (
        <section className="panel detail">
          <div className="line">
            <h2>{t("projects")}</h2>
            <span>{total.toLocaleString()}</span>
          </div>
          {!items.length && <p>{t("none")}</p>}
          {items.map((p) => (
            <a key={p.id} className="entry" href={"#projects/" + p.id + "?" + filters}>
              <div className="line">
                <strong>{p.title}</strong>
                <small>{p.eventSlug}</small>
              </div>
              {p.tagline && <p>{p.tagline}</p>}
              {p.isWinner && (
                <span className="badge">{t(p.isFinalist ? "finalists" : "winLabel")}</span>
              )}
            </a>
          ))}
          {total > limit && (
            <div className="line pager">
              {offset > 0 ? (
                <a href={link(Math.max(0, offset - limit))}>← {t("previous")}</a>
              ) : (
                <span />
              )}
              <span>
                {Math.floor(offset / limit) + 1} / {Math.ceil(total / limit)}
              </span>
              {offset + limit < total ? (
                <a href={link(offset + limit)}>{t("following")} →</a>
              ) : (
                <span />
              )}
            </div>
          )}
        </section>
      )}
    </Resource>
  );
}
