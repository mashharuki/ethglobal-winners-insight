import type { SponsorSummary } from "@ewi/openapi";
import { useTranslation } from "react-i18next";
import type { DashboardData } from "../../api/dashboard";
import { ProjectList } from "./ProjectList";
import { Figures, Resource } from "./Resource";

export function Partner({
  id,
  data,
  query,
}: {
  id: string;
  data: DashboardData;
  query: URLSearchParams;
}) {
  const { t } = useTranslation();
  if (!data.sponsors.some((s) => s.id === id)) return <p>{t("none")}</p>;
  const filters = new URLSearchParams({ sponsorId: id, offset: query.get("offset") || "0" });
  // スポンサー集計には大会名と開催日がないため、取得済みの大会一覧を slug で引けるようにする。
  const events = new Map(data.events.map((e) => [e.eventSlug, e]));
  return (
    <>
      <Resource<SponsorSummary> path={"sponsors/" + id + "/summary"}>
        {(s) => {
          // slug の辞書順ではなく、開始日が新しい大会から順に表示する。
          const date = (slug: string) => events.get(slug)?.startedOn || "";
          const history = [...s.breakdown].sort((a, b) =>
            date(b.eventSlug).localeCompare(date(a.eventSlug)),
          );
          return (
            <section className="panel detail">
              <a href="#partners">← {t("partners")}</a>
              <h2>{s.name}</h2>
              <Figures
                rows={[
                  [t("allEvents"), s.events],
                  [t("won"), s.projects],
                  [t("prizes"), s.prizes],
                  [t("perProject"), s.projects ? (s.prizes / s.projects).toFixed(2) : "—"],
                ]}
              />
              <h3>{t("historyAwards")}</h3>
              <div className="scrollList">
                {history.map((r) => (
                  <div className="item" key={r.eventSlug}>
                    <div className="line">
                      <a href={"#hackathons/" + r.eventSlug}>
                        {events.get(r.eventSlug)?.name || r.eventSlug}
                      </a>
                      <small>
                        {t("won")} {r.projects} · {t("prizes")} {r.prizes}
                      </small>
                    </div>
                    <p>{r.awardNames?.join(" · ")}</p>
                    <a href={"#projects?sponsorId=" + id + "&eventSlug=" + r.eventSlug}>
                      {t("viewWinners")} →
                    </a>
                  </div>
                ))}
              </div>
            </section>
          );
        }}
      </Resource>
      <ProjectList filters={filters} route={"#partners/" + id} />
    </>
  );
}
