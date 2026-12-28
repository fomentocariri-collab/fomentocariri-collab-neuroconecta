import React, { useMemo } from "react";
import { parseChatText, type ChatSpan } from "../lib/chatText";

const INDENT = ["", "pl-5", "pl-10"];

const Spans: React.FC<{ spans: ChatSpan[] }> = ({ spans }) => (
  <>
    {spans.map((span, i) =>
      span.bold ? <strong key={i} className="font-bold">{span.text}</strong> : <React.Fragment key={i}>{span.text}</React.Fragment>
    )}
  </>
);

/** Mostra a resposta da assistente já formatada, sem os símbolos de marcação. */
export const ChatText: React.FC<{ content: string }> = ({ content }) => {
  const lines = useMemo(() => parseChatText(content), [content]);
  return (
    <>
      {lines.map((line, i) => {
        if (line.kind === "blank") return <div key={i} className="h-3" />;
        if (line.kind === "item") {
          return (
            <div key={i} className={`flex gap-2 ${INDENT[line.level ?? 0]}`}>
              <span className="shrink-0">{line.marker}</span>
              <span className="min-w-0 break-words"><Spans spans={line.spans} /></span>
            </div>
          );
        }
        return <div key={i} className="break-words"><Spans spans={line.spans} /></div>;
      })}
    </>
  );
};
