import { describe, expect, it } from "vitest";
import { linkifyCitations, parseCitations, parseCiteHref } from "../lib/citations";
import { buildMarkdownReport } from "../lib/export";
import { parseRepoUrl } from "../lib/github";
import { computeLocalInsights } from "../lib/insights";
import { makeRepoFile, packContext, scorePath, skipReason } from "../lib/pack";
import { estimateCost, estimateTokens } from "../lib/tokens";
import type { RepoBundle } from "../lib/types";

function bundle(files: ReturnType<typeof makeRepoFile>[]): RepoBundle {
  return {
    name: "demo",
    fullName: "acme/demo",
    description: "demo repo",
    url: "https://github.com/acme/demo",
    branch: "main",
    source: "github",
    files,
    skipped: [],
    commits: [
      { sha: "abcdef123456", message: "fix retry", author: "Ada", date: "2026-12-01T00:00:00Z", url: "" },
    ],
    issues: [],
    warnings: [],
    ingestedAt: "2026-12-18T00:00:00Z",
  };
}

describe("parseRepoUrl", () => {
  it("accepts full URLs, .git, tree branches and shorthand", () => {
    expect(parseRepoUrl("https://github.com/vercel/next.js")).toEqual({
      owner: "vercel", repo: "next.js", branch: undefined,
    });
    expect(parseRepoUrl("https://github.com/a/b.git")).toMatchObject({ owner: "a", repo: "b" });
    expect(parseRepoUrl("https://github.com/a/b/tree/dev")).toMatchObject({ branch: "dev" });
    expect(parseRepoUrl("facebook/react")).toEqual({ owner: "facebook", repo: "react" });
    expect(parseRepoUrl("not a repo")).toBeNull();
  });
});

describe("file selection and scoring", () => {
  it("skips binaries, lockfiles, vendored and generated code", () => {
    expect(skipReason("node_modules/x/index.js")).toBeTruthy();
    expect(skipReason("logo.png")).toBeTruthy();
    expect(skipReason("package-lock.json")).toBeTruthy();
    expect(skipReason("src/generated/api.ts")).toBeTruthy();
    expect(skipReason("src/index.ts")).toBeNull();
    expect(skipReason("package.json")).toBeNull();
  });

  it("prioritises README, manifests and entry points over tests", () => {
    expect(scorePath("README.md")).toBeGreaterThan(scorePath("src/util.ts"));
    expect(scorePath("package.json")).toBeGreaterThan(scorePath("src/util.test.ts"));
    expect(scorePath("src/index.ts")).toBeGreaterThan(scorePath("examples/demo.ts"));
  });
});

describe("packContext", () => {
  it("line-numbers files so citations can be exact", () => {
    const pack = packContext(
      bundle([makeRepoFile("src/a.ts", "one\ntwo\nthree")]),
      100_000,
    );
    expect(pack.context).toContain('<<<FILE path="src/a.ts"');
    expect(pack.context).toContain("2| two");
    expect(pack.includedPaths).toEqual(["src/a.ts"]);
    expect(pack.context).toContain("abcdef12");
  });

  it("respects the budget and names omissions instead of hiding them", () => {
    const big = "x".repeat(40_000);
    const files = [
      makeRepoFile("README.md", "# hi"),
      makeRepoFile("src/big1.ts", big),
      makeRepoFile("src/big2.ts", big),
      makeRepoFile("src/big3.ts", big),
    ];
    const pack = packContext(bundle(files), 15_000);
    expect(pack.tokens).toBeLessThanOrEqual(15_500);
    expect(pack.includedPaths).toContain("README.md");
    expect(pack.omittedPaths.length).toBeGreaterThan(0);
    expect(pack.context).toContain("OMITTED FILES");
    for (const omitted of pack.omittedPaths)
      expect(pack.context).toContain(omitted);
  });
});

describe("tokens and cost", () => {
  it("estimates and prices at Savant list rates", () => {
    expect(estimateTokens("")).toBe(0);
    expect(estimateTokens("a".repeat(3500))).toBe(1000);
    const cost = estimateCost(4_000_000, 0);
    expect(cost.firstRequestUsd).toBeCloseTo(0.4);
    expect(cost.followUpUsd).toBeCloseTo(0.04);
  });
});

describe("citations", () => {
  it("parses and linkifies the required format", () => {
    const text = "See [src/a.ts:L10-L24] and [README.md:L3].";
    expect(parseCitations(text)).toEqual([
      { path: "src/a.ts", startLine: 10, endLine: 24 },
      { path: "README.md", startLine: 3, endLine: 3 },
    ]);
    const linked = linkifyCitations(text);
    expect(linked).toContain("cite:src%2Fa.ts:10:24");
    expect(parseCiteHref("cite:src%2Fa.ts:10:24")).toEqual({
      path: "src/a.ts", startLine: 10, endLine: 24,
    });
  });
});

describe("local insights + export", () => {
  it("flags secret locations without leaking values, and exports markdown", () => {
    const secret = "AKIA" + "A".repeat(16);
    const b = bundle([
      makeRepoFile("src/config.ts", `const k = "${secret}";\n// TODO rotate`),
      makeRepoFile("src/config.test.ts", "test('x', () => {})"),
    ]);
    const insights = computeLocalInsights(b);
    expect(insights.secretHits).toHaveLength(1);
    expect(insights.todos).toHaveLength(1);
    expect(insights.testFiles).toBe(1);

    const pack = packContext(b, 100_000);
    const md = buildMarkdownReport({
      bundle: b,
      pack,
      insights,
      messages: [
        { id: "1", role: "user", content: "What is this?", createdAt: 0 },
        { id: "2", role: "assistant", content: "A demo [src/config.ts:L1].", createdAt: 0 },
      ],
    });
    expect(md).toContain("# RepoOracle analysis — acme/demo");
    expect(md).toContain("src/config.ts:L1");
    expect(md).not.toContain(secret);
  });
});
