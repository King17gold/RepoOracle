import type { Citation } from "./types";

/** Matches the citation format the system prompt requires: [path:L10-L24] */
export const CITATION_RE = /\[([^\]\s][^\]]*?):L(\d+)(?:-L(\d+))?\]/g;

export function parseCitations(text: string): Citation[] {
  const out: Citation[] = [];
  for (const m of text.matchAll(CITATION_RE)) {
    out.push({
      path: m[1],
      startLine: Number(m[2]),
      endLine: Number(m[3] ?? m[2]),
    });
  }
  return out;
}

/**
 * Rewrite citations as Markdown links with a cite: scheme so the renderer
 * can turn them into clickable chips that open the file at those lines.
 */
export function linkifyCitations(markdown: string): string {
  return markdown.replace(CITATION_RE, (_all, path, start, end) => {
    const label = end ? `${path}:L${start}-L${end}` : `${path}:L${start}`;
    const href = `cite:${encodeURIComponent(path)}:${start}:${end ?? start}`;
    return `[\`${label}\`](${href})`;
  });
}

export function parseCiteHref(href: string): Citation | null {
  const m = href.match(/^cite:(.+):(\d+):(\d+)$/);
  if (!m) return null;
  return {
    path: decodeURIComponent(m[1]),
    startLine: Number(m[2]),
    endLine: Number(m[3]),
  };
}
