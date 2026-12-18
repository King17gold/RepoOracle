import type { RepoBundle } from "./types";

/**
 * Instant, free, local analysis — computed in the browser before a single
 * token is spent, so the user sees value (and can sanity-check the pack)
 * before approving the Savant request.
 */
export interface LocalInsights {
  languages: Array<{ language: string; bytes: number; files: number }>;
  totalLines: number;
  largestFiles: Array<{ path: string; lines: number; tokens: number }>;
  testFiles: number;
  testRatio: number;
  todos: Array<{ path: string; line: number; text: string }>;
  /** Locations only — secret values are never copied into UI or exports. */
  secretHits: Array<{ path: string; line: number; kind: string }>;
  entryPoints: string[];
  manifests: string[];
}

const SECRET_PATTERNS: Array<{ kind: string; re: RegExp }> = [
  { kind: "private key block", re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { kind: "AWS access key id", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { kind: "GitHub token", re: /\bgh[pousr]_[A-Za-z0-9]{30,}\b/ },
  { kind: "generic API key assignment", re: /(api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"'\s]{16,}["']/i },
];

export function computeLocalInsights(bundle: RepoBundle): LocalInsights {
  const byLang = new Map<string, { bytes: number; files: number }>();
  let totalLines = 0;
  let testFiles = 0;
  const todos: LocalInsights["todos"] = [];
  const secretHits: LocalInsights["secretHits"] = [];
  const entryPoints: string[] = [];
  const manifests: string[] = [];

  for (const file of bundle.files) {
    const lang = byLang.get(file.language) ?? { bytes: 0, files: 0 };
    lang.bytes += file.bytes;
    lang.files += 1;
    byLang.set(file.language, lang);
    totalLines += file.lines;

    const base = (file.path.split("/").pop() ?? "").toLowerCase();
    if (/(^|\/)(test|tests|__tests__|spec|e2e)\//.test(file.path) ||
        /\.(test|spec)\.[a-z]+$/.test(base)) testFiles += 1;
    if (/^(index|main|app|server|cli)\.(ts|tsx|js|jsx|mjs|py|rs|go|java|kt|swift|c|cpp|cs|rb|php|sol)$/.test(base))
      entryPoints.push(file.path);
    if (["package.json", "cargo.toml", "go.mod", "pyproject.toml",
         "requirements.txt", "composer.json", "gemfile", "pom.xml",
         "dockerfile", "foundry.toml", "anchor.toml"].includes(base))
      manifests.push(file.path);

    const lines = file.content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (todos.length < 50 && /\b(TODO|FIXME|HACK|XXX)\b/.test(lines[i]))
        todos.push({ path: file.path, line: i + 1, text: lines[i].trim().slice(0, 140) });
      for (const { kind, re } of SECRET_PATTERNS) {
        if (re.test(lines[i])) {
          secretHits.push({ path: file.path, line: i + 1, kind });
          break;
        }
      }
    }
  }

  return {
    languages: [...byLang.entries()]
      .map(([language, v]) => ({ language, ...v }))
      .sort((a, b) => b.bytes - a.bytes),
    totalLines,
    largestFiles: [...bundle.files]
      .sort((a, b) => b.lines - a.lines)
      .slice(0, 8)
      .map((f) => ({ path: f.path, lines: f.lines, tokens: f.tokens })),
    testFiles,
    testRatio: bundle.files.length ? testFiles / bundle.files.length : 0,
    todos,
    secretHits,
    entryPoints: entryPoints.slice(0, 12),
    manifests,
  };
}
