import { useTranslation } from "react-i18next";
import type { DashboardData } from "../../api/dashboard";
import type { Page } from "../../utils/navigation";
import { SymbolIcon } from "../Symbol";
import { Scores } from "./Events";
import { Sponsors } from "./Sponsors";
import { Trend } from "./Trend";

// 集計 API の項目名、翻訳キー、アイコン名を表示順に対応付ける。
const metrics = [
  ["events", "allEvents", "hackathons"],
  ["submissions", "entries", "entries"],
  ["winners", "won", "won"],
  ["finalists", "finalists", "finalists"],
] as const;

export function Dashboard({ page, data }: { page: Page; data: DashboardData }) {
  const { t, i18n } = useTranslation();
  const { summary, events, trends, sponsors } = data;
  if (page === "partners") return <Sponsors rows={sponsors} full />;
  if (page === "hackathons") return <Scores rows={events} full />;
  if (page === "annual")
    return (
      <>
        <Trend rows={trends} full />
        <Scores rows={events} years={trends} full />
      </>
    );
  return (
    <>
      <section className="metrics">
        {metrics.map(([key, label, icon]) => (
          <div className={"panel metric " + key} key={key}>
            <span className="tile">
              <SymbolIcon name={icon} />
            </span>
            <div>
              <h2>{t(label)}</h2>
              <strong>{summary[key].toLocaleString(i18n.language)}</strong>
            </div>
          </div>
        ))}
      </section>
      <div className="charts">
        <Trend rows={trends} full={false} />
        <Sponsors rows={sponsors} full={false} />
      </div>
      <Scores rows={events} full={false} />
    </>
  );
}
