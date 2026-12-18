"use client";

import { useEffect, useRef } from "react";
import type { Citation, RepoFile } from "@/lib/types";

export default function FileViewer({
  file,
  highlight,
  onClose,
}: {
  file: RepoFile;
  highlight: Citation | null;
  onClose: () => void;
}) {
  const lines = file.content.split("\n");
  const firstHitRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    firstHitRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [file.path, highlight?.startLine]);

  return (
    <section className="file-viewer" aria-label={`File ${file.path}`}>
      <header className="viewer-head">
        <div>
          <strong>{file.path}</strong>
          <span className="muted">
            {" "}· {file.language} · {file.lines.toLocaleString()} lines
            {highlight && highlight.path === file.path
              ? ` · cited L${highlight.startLine}–L${highlight.endLine}`
              : ""}
          </span>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close file viewer">
          ✕
        </button>
      </header>
      <div className="viewer-scroll">
        <pre className="viewer-code">
          {lines.map((line, i) => {
            const n = i + 1;
            const hit =
              highlight?.path === file.path &&
              n >= highlight.startLine &&
              n <= highlight.endLine;
            return (
              <div
                key={n}
                ref={hit && n === highlight?.startLine ? firstHitRef : undefined}
                className={`code-line ${hit ? "hit" : ""}`}
              >
                <span className="line-no">{n}</span>
                <span className="line-text">{line || " "}</span>
              </div>
            );
          })}
        </pre>
      </div>
    </section>
  );
}
