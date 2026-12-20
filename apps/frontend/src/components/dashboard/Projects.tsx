import type { ProjectDetail, TagCount } from "@ewi/openapi";
import { useTranslation } from "react-i18next";
import type { DashboardData } from "../../api/dashboard";
import { projectFilters } from "../../utils/projectFilters";
import { ProjectList } from "./ProjectList";
import { Resource } from "./Resource";

type SearchProps = { data: DashboardData; query: URLSearchParams };

export function Projects({ data, query }: SearchProps) {
  const { t } = useTranslation();
  const all = <option value="">{t("anyOption")}</option>;
  return (
    <>
      <form
        className="panel detail"
        onSubmit={(event) => {
          event.preventDefault();
          location.hash = "projects?" + projectFilters(new FormData(event.currentTarget));
        }}
      >
        <div className="project-fields">
          <label>
            {t("keywords")}
            <input type="search" maxLength={100} name="q" defaultValue={query.get("q") || ""} />
          </label>
          <label>
            {t("eventName")}
            <select name="eventSlug" defaultValue={query.get("eventSlug") || ""}>
              {all}
              {data.events.map((e) => (
                <option key={e.eventSlug} value={e.eventSlug}>
                  {e.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("company")}
            <select name="sponsorId" defaultValue={query.get("sponsorId") || ""}>
              {all}
              {data.sponsors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <Resource<TagCount[]> path="tags">
            {(tags) => (
              <label>
                {t("technology")}
                <select name="tag" defaultValue={query.get("tag") || ""}>
                  {all}
                  {tags.map((r) => (
                    <option key={r.kind + r.tag} value={r.tag}>
                      {r.tag} ({r.projects})
                    </option>
                  ))}
                </select>
                {!tags.length && <small>{t("noTags")}</small>}
              </label>
            )}
          </Resource>
          <label>
            {t("awardsFilter")}
            <select
              name="award"
              defaultValue={
                query.get("isFinalist") === "true" ? "finalist" : query.get("isWinner") || ""
              }
            >
              {all}
              <option value="true">{t("winLabel")}</option>
              <option value="finalist">{t("finalists")}</option>
              <option value="false">{t("noAward")}</option>
            </select>
          </label>
        </div>
        <div className="line">
          <button type="submit">{t("applyFilters")}</button>
          <button
            type="reset"
            onClick={() => {
              location.hash = "projects";
            }}
          >
            {t("clearFilters")}
          </button>
        </div>
      </form>
      <ProjectList route="#projects" filters={query} />
    </>
  );
}

// 受賞フラグだけが残る過去の作品もある。賞の明細が空でもフラグを優先して表示する。
export function Project({ id, data, query }: SearchProps & { id: string }) {
  const { t } = useTranslation();
  if (!/^[a-z0-9]{5}$/.test(id)) return <p>{t("none")}</p>;
  return (
    <Resource<ProjectDetail> path={"projects/" + id}>
      {(p) => (
        <section className="panel detail">
          <div className="line">
            <a href={"#projects?" + query}>← {t("resultsLink")}</a>
            <a href={"#hackathons/" + p.eventSlug}>
              {data.events.find((e) => e.eventSlug === p.eventSlug)?.name || p.eventSlug}
            </a>
          </div>
          <h2>{p.title}</h2>
          <p>{p.tagline}</p>
          {p.tags.map((r) => (
            <a
              className="badge"
              key={r.kind + r.tag}
              href={"#projects?tag=" + encodeURIComponent(r.tag)}
            >
              {r.tag}
            </a>
          ))}
          <h3>{t("awardDetails")}</h3>
          {!p.prizes.length && (
            <p>
              {p.isWinner ? (
                <>
                  {t(p.isFinalist ? "finalists" : "winLabel")} · {t("missingPrizes")}
                </>
              ) : (
                t("noAward")
              )}
            </p>
          )}
          {p.prizes.map((r) => (
            <div className="line item" key={JSON.stringify(r)}>
              {r.isFinalist ? t("finalists") : <a href={"#partners/" + r.sponsorId}>{r.sponsor}</a>}
              <span>
                {r.prizeName} {r.placement}
              </span>
            </div>
          ))}
          {p.url.startsWith("https://ethglobal.com/showcase/") && (
            <a href={p.url} target="_blank" rel="noreferrer">
              ETHGlobal Showcase ↗
            </a>
          )}
        </section>
      )}
    </Resource>
  );
}
