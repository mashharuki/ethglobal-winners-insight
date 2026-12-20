import type { EventSummary } from "@ewi/openapi";
import { useTranslation } from "react-i18next";
import type { DashboardData } from "../../api/dashboard";
import { ProjectList } from "./ProjectList";
import { Figures, Resource } from "./Resource";

export function Hackathon({
  slug,
  data,
  query,
}: {
  slug: string;
  data: DashboardData;
  query: URLSearchParams;
}) {
  const { t } = useTranslation();
  const event = data.events.find((e) => e.eventSlug === slug);
  if (!event) return <p>{t("none")}</p>;
  const filters = new URLSearchParams({ eventSlug: slug, offset: query.get("offset") || "0" });
  return (
    <>
      <section className="panel detail">
        <a href="#hackathons">← {t("hackathons")}</a>
        <h2>{event.name}</h2>
        <p>{event.startedOn}</p>
        <Resource<EventSummary> path={"events/" + slug + "/summary"}>
          {(e) => (
            <>
              <Figures
                rows={[
                  [t("entries"), e.submissions],
                  [t("won"), e.winners || "—"],
                  [t("finalists"), e.winners ? e.finalists : "—"],
                  [t("multiple"), e.sponsors.length ? e.multiPrizeWinners : "—"],
                ]}
              />
              {[e, data.summary].map((r, i) => {
                // 受賞記録がない大会では結果が未反映の可能性があるため、受賞率を 0% と断定しない。
                const rate = r.winners ? (100 * r.winners) / r.submissions : null;
                return (
                  <div className="ratio" key={i ? "global" : "local"}>
                    {t(i ? "globalRate" : "rate")}
                    <meter
                      aria-label={t(i ? "globalRate" : "rate")}
                      min="0"
                      max="100"
                      value={rate || 0}
                    />
                    {rate ? rate.toFixed(1) + "%" : "—"}
                  </div>
                );
              })}
              <p>{t("rateNote")}</p>
              {!e.sponsors.length ? (
                <p>{t("missingPrizes")}</p>
              ) : (
                <details open>
                  <summary>
                    {t("partners")} ({e.sponsors.length})
                  </summary>
                  <div className="scrollList">
                    {e.sponsors.map((s) => {
                      const partner = data.sponsors.find((p) => p.name === s.sponsor);
                      return (
                        <div className="line item" key={s.sponsor}>
                          {partner ? (
                            <a href={"#partners/" + partner.id}>{s.sponsor}</a>
                          ) : (
                            s.sponsor
                          )}
                          <small>
                            {t("won")} {s.projects} · {t("prizes")} {s.prizes}
                          </small>
                        </div>
                      );
                    })}
                  </div>
                </details>
              )}
            </>
          )}
        </Resource>
      </section>
      <ProjectList filters={filters} route={"#hackathons/" + slug} />
    </>
  );
}
