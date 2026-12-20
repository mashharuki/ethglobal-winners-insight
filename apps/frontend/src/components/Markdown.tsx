import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

// モデル出力のHTML・画像・リンクを無効化し、出典はAPIが確認した作品だけを別枠で表示する。
const elements = [
  "p",
  "strong",
  "em",
  "del",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ol",
  "ul",
  "li",
  "blockquote",
  "code",
  "pre",
  "br",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
];

export function AnswerText({ text }: { text: string }) {
  return (
    <div className="markdown">
      <Markdown skipHtml allowedElements={elements} unwrapDisallowed remarkPlugins={[remarkGfm]}>
        {text}
      </Markdown>
    </div>
  );
}
