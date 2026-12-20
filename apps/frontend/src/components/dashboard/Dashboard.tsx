import { useTranslation } from "react-i18next";
import type { DashboardData } from "../../api/dashboard";
import type { Page } from "../../utils/navigation";
import { SymbolIcon } from "../Symbol";
import { Scores } from "./Events";
import { Hackathon } from "./Hackathon";
import { InsightsPanel } from "./InsightsPanel";
import { Partner } from "./Partner";
import { Project, Projects } from "./Projects";
import { Sponsors } from "./Sponsors";
import { Trend } from "./Trend";

// 集計 API の項目名、翻訳キー、アイコン名を表示順に対応付ける。
const metrics = [
  ["events", "allEvents", "hackathons"],
  ["submissions", "entries", "entries"],
  ["winners", "won", "won"],
  ["finalists", "finalists", "finalists"],
] as const;

export function Dashboard({ page, data, hash }: { page: Page; data: DashboardData; hash: string }) {
  const { t, i18n } = useTranslation();
  const { summary, events, trends, sponsors } = data;
  // 例として #projects/abc12?tag=AI では、作品 ID と一覧に戻るための条件を別々に取り出す。
  const [, id] = hash.split("?")[0].split("/");
  const query = new URLSearchParams(hash.split("?")[1]);
  if (page === "hackathons" && id) return <Hackathon slug={id} data={data} query={query} />;
  if (page === "projects")
    return id ? (
      <Project id={id} data={data} query={query} />
    ) : (
      <Projects key={hash} data={data} query={query} />
    );
  if (page === "partners" && id) return <Partner id={id} data={data} query={query} />;
  if (page === "partners") return <Sponsors rows={sponsors} full />;
  if (page === "hackathons") return <Scores rows={events} full />;
  if (page === "insights") return <InsightsPanel />;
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
