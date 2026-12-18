import { estimateTokens } from "./tokens";
import type { PackResult, RepoBundle, RepoFile } from "./types";

/**
 * File selection, prioritisation and context packing.
 *
 * The whole point of RepoOracle is that Savant sees the repository in ONE
 * request — no embeddings, no chunk retrieval. Packing therefore has one
 * job: fit as much *signal* as possible into the token budget, in a format
 * the model can cite precisely (every line is numbered).
 */

const IGNORED_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", ".next", "target",
  "vendor", "coverage", "__pycache__", ".venv", "venv", ".idea", ".vscode",
  ".terraform", "Pods", "DerivedData", ".cache", "tmp", "temp",
]);

const BINARY_EXTS = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "tiff", "avif",
  "mp3", "mp4", "wav", "ogg", "webm", "mov", "avi", "mkv",
  "zip", "tar", "gz", "bz2", "xz", "7z", "rar", "pdf", "doc", "docx",
  "xls", "xlsx", "ppt", "pptx", "exe", "dll", "so", "dylib", "bin",
  "svg", "woff", "woff2", "ttf", "otf", "eot", "class", "jar", "pyc", "o", "a",
  "wasm", "db", "sqlite", "parquet", "onnx", "pt", "pth", "ckpt",
]);

const LOCKFILES = new Set([
  "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lockb",
  "Cargo.lock", "poetry.lock", "Pipfile.lock", "composer.lock",
  "Gemfile.lock", "go.sum", "flake.lock",
]);

const LANGUAGE_BY_EXT: Record<string, string> = {
  ts: "TypeScript", tsx: "TypeScript", js: "JavaScript", jsx: "JavaScript",
  mjs: "JavaScript", cjs: "JavaScript", py: "Python", rs: "Rust",
  go: "Go", java: "Java", kt: "Kotlin", swift: "Swift", c: "C",
  h: "C", cpp: "C++", cc: "C++", hpp: "C++", cs: "C#", rb: "Ruby",
  php: "PHP", sol: "Solidity", move: "Move", md: "Markdown",
  json: "JSON", yaml: "YAML", yml: "YAML", toml: "TOML", html: "HTML",
  css: "CSS", scss: "CSS", sql: "SQL", sh: "Shell", bash: "Shell",
  zsh: "Shell", ex: "Elixir", exs: "Elixir", erl: "Erlang", hs: "Haskell",
  scala: "Scala", lua: "Lua", r: "R", dart: "Dart", vue: "Vue",
  svelte: "Svelte", proto: "Protobuf", graphql: "GraphQL", tf: "Terraform",
};

export function extensionOf(path: string): string {
  const base = path.split("/").pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

export function languageOf(path: string): string {
  const base = path.split("/").pop() ?? "";
  if (base === "Dockerfile" || base.startsWith("Dockerfile.")) return "Docker";
  if (base === "Makefile") return "Make";
  return LANGUAGE_BY_EXT[extensionOf(path)] ?? "Text";
}

/** Returns a skip reason, or null if the file is a packing candidate. */
export function skipReason(path: string, sizeBytes?: number): string | null {
  const parts = path.split("/");
  const base = parts[parts.length - 1];
  if (parts.some((p) => IGNORED_DIRS.has(p))) return "ignored directory";
  if (BINARY_EXTS.has(extensionOf(path))) return "binary / media";
  if (LOCKFILES.has(base)) return "lockfile (manifest is kept instead)";
  if (/\.min\.(js|css)$/.test(base)) return "minified";
  if (/\.map$/.test(base)) return "source map";
  if (/(__snapshots__|\.snap$)/.test(path)) return "test snapshot";
  if (/(^|\/)(generated|__generated__|gen)\//.test(path)) return "generated code";
  if (sizeBytes !== undefined && sizeBytes > 1_500_000)
    return "single file over 1.5 MB";
  return null;
}

/** Higher packs earlier. Source and entry points first, tests/docs after. */
export function scorePath(path: string): number {
  const base = (path.split("/").pop() ?? "").toLowerCase();
  const lower = path.toLowerCase();
  let score = 50;

  if (/^readme(\.|$)/.test(base)) score += 60;
  if (["package.json", "cargo.toml", "go.mod", "pyproject.toml",
       "requirements.txt", "composer.json", "gemfile", "pom.xml",
       "build.gradle", "tsconfig.json", "dockerfile", "docker-compose.yml",
       "docker-compose.yaml", "foundry.toml", "hardhat.config.ts",
       "anchor.toml"].includes(base)) score += 55;
  if (/^(index|main|app|server|cli|mod|lib)\.[a-z]+$/.test(base)) score += 35;
  if (/(^|\/)(src|lib|app|core|contracts|programs|packages)\//.test(lower))
    score += 20;
  if (/\.(ts|tsx|js|jsx|py|rs|go|java|kt|swift|c|cpp|cs|rb|php|sol|move)$/.test(base))
    score += 15;
  if (/(^|\/)(test|tests|__tests__|spec|e2e)\//.test(lower) ||
      /\.(test|spec)\.[a-z]+$/.test(base)) score -= 18;
  if (/(^|\/)(docs|doc|examples|example|demo|benchmarks|bench|fixtures)\//.test(lower))
    score -= 12;
  if (base.endsWith(".md")) score -= 5;
  if (/\.(json|yaml|yml|toml|ini|cfg|env\.example)$/.test(base)) score -= 8;
  // Shallower files are usually more central than deeply nested ones.
  score -= Math.min(10, partsDepth(path));
  return score;
}

function partsDepth(path: string): number {
  return path.split("/").length - 1;
}

/** Line-numbered block. This is what makes exact citations possible. */
export function fileBlock(file: RepoFile, maxLines?: number): string {
  const lines = file.content.split("\n");
  const shown = maxLines ? lines.slice(0, maxLines) : lines;
  const width = String(shown.length).length;
  const body = shown
    .map((line, i) => `${String(i + 1).padStart(width)}| ${line}`)
    .join("\n");
  const truncated =
    maxLines && lines.length > maxLines
      ? `\n[TRUNCATED: showing lines 1-${maxLines} of ${lines.length}]`
      : "";
  return `<<<FILE path="${file.path}" language="${file.language}" lines="${file.lines}">>>\n${body}${truncated}\n<<<END FILE>>>`;
}

function manifest(bundle: RepoBundle): string {
  const tree = bundle.files.map((f) => f.path).sort().join("\n");
  const commits = bundle.commits
    .map((c) => `- ${c.sha.slice(0, 8)} ${c.date.slice(0, 10)} ${c.author}: ${c.message.split("\n")[0]}`)
    .join("\n");
  const issues = bundle.issues
    .map((i) =>
      `- #${i.number} [${i.state}${i.isPullRequest ? ", PR" : ""}] ${i.title}` +
      (i.labels.length ? ` (${i.labels.join(", ")})` : "") +
      (i.body ? `\n  ${i.body.replace(/\s+/g, " ").slice(0, 600)}` : ""))
    .join("\n");

  return [
    `REPOSITORY: ${bundle.fullName}`,
    bundle.description ? `DESCRIPTION: ${bundle.description}` : "",
    bundle.url ? `URL: ${bundle.url}` : "",
    `BRANCH: ${bundle.branch}`,
    `FILES IN THIS PACK: see FILE blocks below. Full candidate tree:`,
    tree,
    bundle.commits.length ? `\nRECENT COMMITS (newest first):\n${commits}` : "",
    bundle.issues.length ? `\nRECENT ISSUES / PULL REQUESTS:\n${issues}` : "",
    bundle.warnings.length
      ? `\nINGEST WARNINGS:\n${bundle.warnings.map((w) => `- ${w}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Pack the bundle into one context string under `budgetTokens`.
 * Files are added in priority order; when the next file does not fit but
 * meaningful room remains, it is truncated to fill the budget rather than
 * dropped, and every omission is named in the pack so the model knows
 * what it cannot see (and must not invent).
 */
export function packContext(bundle: RepoBundle, budgetTokens: number): PackResult {
  const head = manifest(bundle);
  const headTokens = estimateTokens(head);
  let remaining = Math.max(0, budgetTokens - headTokens);

  const ordered = [...bundle.files].sort(
    (a, b) => b.score - a.score || a.path.localeCompare(b.path),
  );

  const blocks: string[] = [];
  const includedPaths: string[] = [];
  const omittedPaths: string[] = [];
  const truncatedPaths: string[] = [];

  for (const file of ordered) {
    if (file.tokens <= remaining) {
      blocks.push(fileBlock(file));
      includedPaths.push(file.path);
      remaining -= file.tokens;
      continue;
    }
    // Fill the tail of the budget with the head of the next best file.
    if (remaining >= 4_000 && file.lines > 40) {
      const approxLines = Math.max(
        40,
        Math.floor((remaining / file.tokens) * file.lines),
      );
      const block = fileBlock(file, approxLines);
      const blockTokens = estimateTokens(block);
      if (blockTokens <= remaining) {
        blocks.push(block);
        includedPaths.push(file.path);
        truncatedPaths.push(file.path);
        remaining -= blockTokens;
        continue;
      }
    }
    omittedPaths.push(file.path);
  }

  const omissionNote = omittedPaths.length
    ? `\n\nOMITTED FILES (not in this pack — do not cite or invent their contents):\n${omittedPaths.join("\n")}`
    : "\n\nEvery candidate file is included in this pack. Nothing was omitted.";

  const context = `${head}${omissionNote}\n\n${blocks.join("\n\n")}`;
  return {
    context,
    tokens: estimateTokens(context),
    budgetTokens,
    includedPaths,
    omittedPaths,
    truncatedPaths,
  };
}

export function makeRepoFile(path: string, content: string): RepoFile {
  const file: RepoFile = {
    path,
    content,
    bytes: new TextEncoder().encode(content).length,
    lines: content === "" ? 0 : content.split("\n").length,
    language: languageOf(path),
    tokens: 0,
    score: scorePath(path),
  };
  file.tokens = estimateTokens(fileBlock(file));
  return file;
}
