import type { AnnualTrend } from "@ewi/openapi";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SymbolIcon } from "../Symbol";

type Point = { x: number; y: number };
// 隣り合う年の範囲を超えないように曲線を描き、受賞記録のない年で線を切る。
function paths(points: (Point | null)[]) {
  const groups: Point[][] = [];
  let segment: Point[] = [];
  for (const p of points) {
    if (!p) {
      segment = [];
      continue;
    }
    if (!segment.length) groups.push(segment);
    segment.push(p);
  }
  return groups.map((group) => {
    const first = group[0],
      last = group[group.length - 1];
    const line = group.slice(1).reduce((d, p, i) => {
      const prev = group[i],
        dx = (p.x - prev.x) * 0.42;
      return d + ` C${prev.x + dx} ${prev.y} ${p.x - dx} ${p.y} ${p.x} ${p.y}`;
    }, `M${first.x} ${first.y}`);
    return { line, area: line + ` L${last.x} 205 H${first.x} Z` };
  });
}
export function Trend({ rows, full }: { rows: AnnualTrend[]; full: boolean }) {
  const { t, i18n } = useTranslation();
  const [rate, setRate] = useState(false);
  const [hover, setHover] = useState<number>();
  // サイドバーの開閉でも描画領域が変わるため、ウィンドウではなくグラフの幅を監視する。
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(540);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(220, entry.contentRect.width)),
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const years = rows.filter((y) => y.year !== null);
  const fmt = (n: number) => n.toLocaleString(i18n.language);
  const max = rate
    ? 100
    : Math.max(5, Math.ceil(Math.max(...years.map((y) => y.submissions)) / 1000) * 1000);
  const x = (i: number) =>
    46 + (width - 67) * (years.length === 1 ? 0.5 : i / Math.max(years.length - 1, 1));
  const y = (n: number) => 205 - (190 * n) / max;
  // 結果未反映の大会を全作品落選として描かない。提出数には当時の全作品を含む。
  const lines = rate
    ? [
        {
          key: "rate",
          color: "#6554e9",
          values: years.map((r) =>
            r.winners && r.submissions ? (r.winners / r.submissions) * 100 : null,
          ),
        },
      ]
    : [
        { key: "entryLabel", color: "#6554e9", values: years.map((r) => r.submissions) },
        { key: "winLabel", color: "#0aa996", values: years.map((r) => r.winners || null) },
      ];
  const label = (n: number | null) => (n === null ? "—" : rate ? n.toFixed(1) + "%" : fmt(n));
  const active = hover !== undefined && years[hover] ? hover : undefined;
  return (
    <section className="panel trend">
      <div className="panel-head">
        <h2>{t("growth")}</h2>
        <div className="switch">
          {[false, true].map((b) => (
            <button
              type="button"
              key={String(b)}
              aria-pressed={b === rate}
              onClick={() => {
                setRate(b);
                setHover(undefined);
              }}
            >
              {t(b ? "rate" : "volume")}
            </button>
          ))}
        </div>
      </div>
      <div className="legend">
        {lines.map((l) => (
          <span key={l.key}>
            <i style={{ background: l.color }} />
            {t(l.key)}
          </span>
        ))}
        {!full && (
          <a href="#annual" className="text-link" aria-label={t("seeTrend")}>
            {t("byYear")}
            <SymbolIcon name="arrow" />
          </a>
        )}
      </div>
      <div className="plot" ref={ref}>
        {!years.length ? (
          <p>{t("none")}</p>
        ) : (
          <>
            <svg width="100%" height="238" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((k) => (
                <g key={k}>
                  <text x="35" y={y((max * k) / 5) + 4} textAnchor="end">
                    {fmt((max * k) / 5)}
                    {rate ? "%" : ""}
                  </text>
                  <path
                    d={`M46 ${y((max * k) / 5)} H${width - 18}`}
                    stroke="#e6e8f1"
                    strokeDasharray={k ? "4 4" : "0"}
                  />
                </g>
              ))}
              {active !== undefined && (
                <path d={`M${x(active)} 15V205`} stroke="#a29bcf" strokeDasharray="3 3" />
              )}
              {lines.map((line) => {
                const pts = line.values.map((v, i) => (v === null ? null : { x: x(i), y: y(v) }));
                return (
                  <g key={line.key}>
                    <defs>
                      <linearGradient id={line.key} x1="0" y1="0" x2="0" y2="1">
                        <stop stopColor={line.color} stopOpacity=".21" />
                        <stop offset="1" stopColor={line.color} stopOpacity=".015" />
                      </linearGradient>
                    </defs>
                    {paths(pts).map((p) => (
                      <g key={p.line}>
                        <path d={p.area} fill={`url(#${line.key})`} />
                        <path d={p.line} stroke={line.color} strokeWidth="2.8" fill="none" />
                      </g>
                    ))}
                    {pts.map(
                      (p, i) =>
                        p && (
                          <circle
                            key={p.x}
                            cx={p.x}
                            cy={p.y}
                            r={active === i ? 5.5 : 3.6}
                            fill="white"
                            stroke={line.color}
                            strokeWidth="2.5"
                          />
                        ),
                    )}
                  </g>
                );
              })}
              {years.map((r, i) => (
                <text key={r.year} x={x(i)} y="230" textAnchor="middle">
                  {width < 300 && i % 2 ? "" : r.year}
                </text>
              ))}
            </svg>
            {years.map((r, i) => (
              <button
                type="button"
                className="hit"
                key={r.year}
                style={{
                  left: x(i),
                  width: Math.min(
                    (width - 67) / Math.max(1, years.length - 1),
                    2 * Math.min(x(i), width - x(i)),
                  ),
                }}
                aria-label={[r.year, ...lines.map((l) => t(l.key) + " " + label(l.values[i]))].join(
                  ", ",
                )}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(undefined)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(undefined)}
                onClick={() => setHover(i)}
              />
            ))}
            {active !== undefined && (
              <div
                className="tooltip"
                style={{ left: Math.max(0, Math.min(width - 170, x(active) - 80)) }}
              >
                <b>{years[active].year}</b>
                {lines.map((l) => (
                  <div key={l.key}>
                    {t(l.key)}
                    <strong>{label(l.values[active])}</strong>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
