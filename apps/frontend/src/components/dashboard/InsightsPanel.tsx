import type { DashboardSummary } from "@ewi/openapi";
import { useTranslation } from "react-i18next";
import { Figures, Resource } from "./Resource";

export function InsightsPanel() {
  const { t } = useTranslation();
  return (
    <Resource<DashboardSummary> path="dashboard/summary?includeInsights=true">
      {({ insights }) =>
        insights ? (
          <>
            <section className="panel detail">
              <h2>{t("aiOverview")}</h2>
              <Figures
                rows={[
                  [t("eligible"), insights.eligible],
                  [t("reviewed"), insights.reviewed],
                  [t("techCount"), insights.technicalityScored],
                  [t("originalCount"), insights.originalityScored],
                ]}
              />
              <p>{t("compareNote")}</p>
            </section>
            {(["difficulty", "originality"] as const).map((metric) => {
              // 割合の分子は、難易度別では受賞作品数、スポンサー別では独自性が 4 点以上の受賞作品数。
              const tech = metric === "difficulty";
              const groups = insights[metric];
              return (
                <section key={metric} className="panel detail">
                  <h2>{t(tech ? "techTitle" : "originalTitle")}</h2>
                  <p>{t(tech ? "techNote" : "originalNote")}</p>
                  {!groups.length && <strong>{t("needScores")}</strong>}
                  {groups.map((g) => (
                    <div className="ratio" key={g.label}>
                      <span>
                        {g.label}
                        {tech ? " / 5" : ""}
                        <br />
                        <small>
                          {g.positive} / {g.sample}
                        </small>
                      </span>
                      <meter aria-label={g.label} min={0} max={g.sample} value={g.positive} />
                      {((100 * g.positive) / g.sample).toFixed(1)}%
                    </div>
                  ))}
                </section>
              );
            })}
          </>
        ) : (
          <p>{t("unavailable")}</p>
        )
      }
    </Resource>
  );
}
