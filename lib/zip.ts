import { unzipSync } from "fflate";
import { makeRepoFile, skipReason } from "./pack";
import type { RepoBundle, SkippedFile } from "./types";

/** Ingest an uploaded .zip entirely in the browser (private code friendly). */
export async function ingestZip(file: File): Promise<RepoBundle> {
  const buffer = new Uint8Array(await file.arrayBuffer());
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(buffer);
  } catch {
    throw new Error("That file could not be read as a .zip archive.");
  }

  const paths = Object.keys(entries).filter((p) => !p.endsWith("/"));
  if (paths.length === 0) throw new Error("The zip archive is empty.");

  // GitHub zip downloads wrap everything in one root folder; strip it.
  const firstSegments = new Set(paths.map((p) => p.split("/")[0]));
  const root =
    firstSegments.size === 1 && paths.every((p) => p.includes("/"))
      ? `${[...firstSegments][0]}/`
      : "";

  const decoder = new TextDecoder("utf-8", { fatal: false });
  const files = [];
  const skipped: SkippedFile[] = [];
  for (const rawPath of paths) {
    const path = rawPath.startsWith(root) ? rawPath.slice(root.length) : rawPath;
    if (!path) continue;
    const data = entries[rawPath];
    const reason = skipReason(path, data.length);
    if (reason) {
      skipped.push({ path, reason });
      continue;
    }
    const text = decoder.decode(data);
    if (text.includes("\u0000")) {
      skipped.push({ path, reason: "binary content" });
      continue;
    }
    files.push(makeRepoFile(path, text));
  }
  if (files.length === 0)
    throw new Error("No readable source files were found in that zip.");

  const name = file.name.replace(/\.zip$/i, "");
  return {
    name,
    fullName: name,
    description: "Uploaded zip archive",
    url: "",
    branch: "zip",
    source: "zip",
    files,
    skipped,
    commits: [],
    issues: [],
    warnings: [
      "Zip upload: no commit or issue history is available, so history-tracing answers rely on code and comments only.",
    ],
    ingestedAt: new Date().toISOString(),
  };
}
