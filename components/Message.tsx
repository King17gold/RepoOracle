"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { linkifyCitations, parseCiteHref } from "@/lib/citations";
import type { ChatMessage, Citation } from "@/lib/types";

export default function Message({
  message,
  streaming,
  onCite,
}: {
  message: ChatMessage;
  streaming?: boolean;
  onCite: (citation: Citation) => void;
}) {
  if (message.role === "user") {
    return (
      <div className="msg user">
        {message.kind && <span className="msg-kind">{message.kind}</span>}
        <p>{message.content.length > 600 ? `${message.content.slice(0, 600)}…` : message.content}</p>
      </div>
    );
  }
  return (
    <div className="msg assistant">
      <span className="msg-kind">RepoOracle · Savant</span>
      <div className="markdown">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            a: ({ href, children }) => {
              const cite = href ? parseCiteHref(href) : null;
              if (cite) {
                return (
                  <button
                    type="button"
                    className="citation-chip"
                    onClick={() => onCite(cite)}
                    title={`Open ${cite.path} at line ${cite.startLine}`}
                  >
                    {children}
                  </button>
                );
              }
              return (
                <a href={href} target="_blank" rel="noreferrer">
                  {children}
                </a>
              );
            },
          }}
        >
          {linkifyCitations(message.content) || (streaming ? "Reading the whole repository…" : "")}
        </ReactMarkdown>
        {streaming && <span className="stream-caret" aria-hidden />}
      </div>
    </div>
  );
}
