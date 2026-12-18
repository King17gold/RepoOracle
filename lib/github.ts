import { makeRepoFile, skipReason } from "./pack";
import type { CommitInfo, IssueInfo, RepoBundle, SkippedFile } from "./types";

export interface ParsedRepo {
  owner: string;
  repo: string;
  branch?: string;
}

export function parseRepoUrl(input: string): ParsedRepo | null {
  const trimmed = input.trim().replace(/\.git$/, "");
  const shorthand = trimmed.match(/^([\w.-]+)\/([\w.-]+)$/);
  if (shorthand) return { owner: shorthand[1], repo: shorthand[2] };
  const url = trimmed.match(
    /github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\/tree\/([^/\s]+))?(?:[/?#\s]|$)/,
  );
  if (url) return { owner: url[1], repo: url[2], branch: url[3] };
  return null;
}

export type ProgressFn = (stage: string, done?: number, total?: number) => void;

async function ghJson<T>(
  path: string,
  token: string | undefined,
  signal: AbortSignal,
): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    signal,
    headers: {
      Accept: "application/vnd.github+json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    if (res.status === 404)
      throw new Error(
        "Repository not found. Check the URL — private repos need a GitHub token (or upload a zip instead).",
      );
    if (
      (res.status === 403 || res.status === 429) &&
      res.headers.get("x-ratelimit-remaining") === "0"
    )
      throw new Error(
        "GitHub API rate limit hit for your IP. Add a GitHub token in Settings (raises the limit to 5,000/hour) or wait and retry.",
      );
    throw new Error(`GitHub API error ${res.status} on ${path}`);
  }
  return (await res.json()) as T;
}

interface TreeEntry {
  path: string;
  type: string;
  size?: number;
}

/**
 * Ingest runs entirely in the browser: GitHub's API and raw file host both
 * allow cross-origin calls, so the user's IP/token quota is used and no
 * repository content ever passes through a RepoOracle server.
 */
export async function ingestGitHub(
  input: string,
  opts: { token?: string; signal: AbortSignal; onProgress: ProgressFn },
): Promise<RepoBundle> {
  const parsed = parseRepoUrl(input);
  if (!parsed)
    throw new Error(
      "That does not look like a GitHub repo. Paste a URL like https://github.com/owner/repo or just owner/repo.",
    );
  const { owner, repo } = parsed;
  const warnings: string[] = [];

  opts.onProgress("Reading repository metadata");
  const meta = await ghJson<{
    full_name: string;
    description: string | null;
    html_url: string;
    default_branch: string;
  }>(`/repos/${owner}/${repo}`, opts.token, opts.signal);
  const branch = parsed.branch ?? meta.default_branch;

  opts.onProgress("Listing every file in the tree");
  const tree = await ghJson<{ tree: TreeEntry[]; truncated: boolean }>(
    `/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    opts.token,
    opts.signal,
  );
  if (tree.truncated)
    warnings.push(
      "GitHub truncated the file tree (very large repo). Some files may be missing from this pack.",
    );

  const skipped: SkippedFile[] = [];
  const candidates: TreeEntry[] = [];
  for (const entry of tree.tree) {
    if (entry.type !== "blob") continue;
    const reason = skipReason(entry.path, entry.size);
    if (reason) skipped.push({ path: entry.path, reason });
    else candidates.push(entry);
  }

  // Fetch raw contents with a small concurrency pool.
  const files: ReturnType<typeof makeRepoFile>[] = [];
  let done = 0;
  let cursor = 0;
  const workers = Array.from({ length: 12 }, async () => {
    while (cursor < candidates.length) {
      const entry = candidates[cursor++];
      const encoded = entry.path.split("/").map(encodeURIComponent).join("/");
      try {
        const res = await fetch(
          `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${encoded}`,
          {
            signal: opts.signal,
            headers: opts.token
              ? { Authorization: `Bearer ${opts.token}` }
              : undefined,
          },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (text.includes("\u0000")) {
          skipped.push({ path: entry.path, reason: "binary content" });
        } else {
          files.push(makeRepoFile(entry.path, text));
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") throw err;
        skipped.push({ path: entry.path, reason: "download failed" });
      }
      done += 1;
      if (done % 10 === 0 || done === candidates.length)
        opts.onProgress("Downloading source files", done, candidates.length);
    }
  });
  await Promise.all(workers);

  if (files.length === 0)
    throw new Error("No readable source files were found in that repository.");

  // History is context, not a hard dependency: degrade with a warning.
  let commits: CommitInfo[] = [];
  let issues: IssueInfo[] = [];
  try {
    opts.onProgress("Reading recent commits");
    const raw = await ghJson<
      Array<{
        sha: string;
        html_url: string;
        commit: { message: string; author: { name: string; date: string } };
      }>
    >(
      `/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=50`,
      opts.token,
      opts.signal,
    );
    commits = raw.map((c) => ({
      sha: c.sha,
      message: c.commit.message,
      author: c.commit.author.name,
      date: c.commit.author.date,
      url: c.html_url,
    }));
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    warnings.push("Recent commits could not be loaded; history answers will be limited.");
  }
  try {
    opts.onProgress("Reading issues and pull requests");
    const raw = await ghJson<
      Array<{
        number: number;
        title: string;
        state: string;
        body: string | null;
        html_url: string;
        comments: number;
        created_at: string;
        updated_at: string;
        labels: Array<{ name: string } | string>;
        pull_request?: unknown;
      }>
    >(
      `/repos/${owner}/${repo}/issues?state=all&per_page=50&sort=updated&direction=desc`,
      opts.token,
      opts.signal,
    );
    issues = raw.map((i) => ({
      number: i.number,
      title: i.title,
      state: i.state,
      labels: i.labels.map((l) => (typeof l === "string" ? l : l.name)),
      body: (i.body ?? "").slice(0, 4_000),
      url: i.html_url,
      comments: i.comments,
      createdAt: i.created_at,
      updatedAt: i.updated_at,
      isPullRequest: Boolean(i.pull_request),
    }));
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    warnings.push("Issues/PRs could not be loaded; history answers will be limited.");
  }

  return {
    name: repo,
    fullName: meta.full_name,
    description: meta.description ?? "",
    url: meta.html_url,
    branch,
    source: "github",
    files,
    skipped,
    commits,
    issues,
    warnings,
    ingestedAt: new Date().toISOString(),
  };
}
