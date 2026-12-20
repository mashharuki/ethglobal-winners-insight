import { Icon } from "./Icon";

const paths = {
  overview: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  hackathons:
    "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18M7 14h2m4 0h3m-9 3h2",
  partners:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7A4 4 0 1 1 5 7a4 4 0 0 1 8 0Zm4-4a4 4 0 0 1 0 8m5 10v-2a4 4 0 0 0-3-4",
  annual: "M3 3v17h18M7 14l4-5 4 3 6-8m-5 0h5v5",
  projects: "M3 6h7l2 3h9v11H3zM3 6V4h7l2 2h8v3",
  insights: "M4 20v-7m6 7V9m6 11v-4M17 2l1 5 5 1-5 1-1 5-1-5-5-1 5-1Z",
  chat: "M4 17a8 8 0 0 1-1-4v-2a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8v1a8 8 0 0 1-8 8h-2a9 9 0 0 1-3-.5L3 21zM8 12h.1m3.9 0h.1m3.9 0h.1",
  stars: "M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6",
  globe: "M22 12A10 10 0 1 1 2 12a10 10 0 0 1 20 0ZM2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20Z",
  menu: "M4 4h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V5q0-1 1-1ZM9 4v16",
  entries: "m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5",
  won: "M7 3h10v7a5 5 0 0 1-10 0zM7 5H3q0 7 5 7m9-7h4q0 7-5 7m-4 3v5m-4 1h8",
  finalists: "M19 9a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM8 15l-1 7 5-3 5 3-1-7M10 9l1.5 1.5L14.5 7",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  close: "M6 6l12 12M6 18 18 6",
  sort: "M8 20V4l-4 4m12-4v16l4-4",
  external: "M6 18 18 6M7 6h11v11",
};
export function SymbolIcon({ name }: { name: keyof typeof paths }) {
  return <Icon path={paths[name]} />;
}
