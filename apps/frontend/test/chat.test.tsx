import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Composer } from "../src/components/Composer";
import { Thread } from "../src/components/Thread";
import type { Turn } from "../src/hooks/useChat";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "ja" } }),
}));

function renderTurn(state: Partial<Turn>) {
  return renderToStaticMarkup(
    <Thread
      turns={[{ id: 1, question: "質問", ...state }]}
      agent
      pending={false}
      partial=""
      ask={vi.fn()}
    />,
  );
}

it("停止した質問には通信エラーを表示せず、再試行できる", () => {
  const html = renderTurn({ stopped: true });
  expect(html).toContain("stopped");
  expect(html).toContain("retry");
  expect(html).not.toContain("agentError");
  expect(html).not.toContain("copyText");
  expect(renderTurn({ error: true })).toContain("agentError");
});

it("完了した回答の本文をコピーできる", () => {
  const html = renderTurn({ result: { answer: "本文", note: "補足", rows: [] } });
  expect(html).toContain("copyText");
  expect(html).not.toContain("retry");
});

it("配信中は送信ボタンを停止に切り替え、上限近くで文字数を表示する", () => {
  const render = (pending: boolean, draft: string) =>
    renderToStaticMarkup(
      <Composer
        pending={pending}
        draft={draft}
        setDraft={vi.fn()}
        input={createRef<HTMLTextAreaElement>()}
        ask={vi.fn()}
        stop={vi.fn()}
        summary={undefined}
      />,
    );
  expect(render(false, "")).toContain('aria-label="send"');
  expect(render(false, "")).not.toContain("/300");
  const busy = render(true, "あ".repeat(299));
  expect(busy).toContain("299/300");
  expect(busy).toContain('aria-label="stop"');
  expect(busy).not.toContain('type="submit"');
});

it("公式記事の公開日を表示し、偽の出典をリンクにしない", () => {
  const url = "https://www.base.org/blog/example";
  const row = {
    sourceType: "announcement" as const,
    label: "[N1] Example",
    value: "Example",
    detail: "Test",
    url,
    publishedOn: "2026-01-01",
  };
  const html = renderTurn({
    result: {
      answer: "[N1]",
      note: "test",
      rows: [row, { ...row, url: "https://www.base.org.example.com/blog/example" }],
    },
  });
  expect(html).toContain('href="' + url + '"');
  expect(html).toContain("2026-01-01");
  expect(html).not.toContain("base.org.example.com");
});
