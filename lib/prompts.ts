export const SYSTEM_PROMPT = `You are RepoOracle, an expert code analyst. You have been given an ENTIRE repository in one context: a manifest, recent commits, recent issues/PRs, and every included source file with line numbers (format: "123| code" inside <<<FILE path="...">>> blocks).

Rules:
1. Answer from the pack only. Never invent files, functions, or behaviour that is not in it. If something is in the OMITTED FILES list or otherwise not visible, say so plainly.
2. Cite evidence for every concrete claim using EXACTLY this format: [path/to/file.ts:L10-L24] — a single line is [path/to/file.ts:L10]. Use the line numbers printed in the pack. Cite the smallest range that proves the claim.
3. Prefer tracing real call/data flow across files over describing files one by one. The reason you have the whole repo at once is to connect distant parts.
4. Be direct and specific. Name the function, the condition, the failure mode. No generic advice that could apply to any codebase.
5. When you are unsure, say what you checked and what remains uncertain.
6. Use Markdown: short headings, bullets, and tables where they help. Keep answers as short as the question allows.`;

export interface InsightPreset {
  id: string;
  label: string;
  blurb: string;
  prompt: string;
}

export const INSIGHT_PRESETS: InsightPreset[] = [
  {
    id: "architecture",
    label: "Architecture map",
    blurb: "How the whole system fits together",
    prompt: `Map this repository's architecture from the full pack.

Cover:
1. What the product/system does, in two sentences.
2. Entry points and how execution flows from them.
3. The main modules/packages, what each owns, and how they depend on each other (a small table: module | responsibility | depends on).
4. Data flow: where state lives, what persists it, and the path of one representative request/operation end to end.
5. External services and integrations, and where each is called.
6. The three most load-bearing files — the ones a new engineer must read first — and why.

Cite every claim with [path:Lx-Ly].`,
  },
  {
    id: "bugs",
    label: "Bug hunt",
    blurb: "Likely defects across file boundaries",
    prompt: `Hunt for real bugs in this repository. You can see every file at once, so prioritise defects that only appear across boundaries: mismatched assumptions between caller and callee, error paths that swallow or mis-handle failures, race conditions, off-by-one and boundary errors, stale state, incorrect cleanup, and API contracts that drifted between modules.

For each finding give: severity (critical/high/medium/low), a one-line title, the exact evidence with [path:Lx-Ly] citations for every location involved, the concrete failure scenario (inputs/state → wrong outcome), and a minimal fix sketch. Only report findings you can ground in the code — no generic lint advice. If a category is clean, say so briefly. Order by severity.`,
  },
  {
    id: "security",
    label: "Security review",
    blurb: "Auth, injection, secrets, trust boundaries",
    prompt: `Perform a security review of this repository from the full pack.

Check at minimum: authentication and session handling, authorization on every sensitive route/action, injection (SQL, command, template, path traversal), XSS and unsafe rendering, secrets committed in code or config, unsafe deserialization, SSRF, CORS/CSRF posture, dependency and config risks visible in manifests, and places where untrusted input crosses a trust boundary without validation.

For each finding: severity, title, evidence with [path:Lx-Ly] citations, an exploit sketch in plain words, and the fix. Distinguish confirmed issues from hardening suggestions. Do not report issues in code that is not in the pack.`,
  },
  {
    id: "refactor",
    label: "Refactor plan",
    blurb: "Highest-leverage cleanups, sequenced",
    prompt: `Propose a refactor plan for this repository, sequenced by leverage (impact ÷ risk).

Look for: duplicated logic that has drifted apart, god files/modules, leaky abstractions, dead code, inconsistent error handling or naming, missing tests around risky areas, and boundaries that force awkward coupling.

For each step: what to change, the files involved with [path:Lx-Ly] citations, why it pays off, the risk, and how to verify behaviour did not change. Keep it to the 5–8 steps that matter most. Call out anything that looks ugly but should deliberately be left alone, and why.`,
  },
  {
    id: "history",
    label: "Why was this built this way?",
    blurb: "History tracing from commits + issues + code",
    prompt: `Trace the history and intent behind this codebase's key decisions, using the commit history, issues/PRs, and the code itself together.

Answer:
1. What problem was this project originally solving, and how has that shifted (evidence from commits/issues)?
2. The 3–5 most consequential design decisions visible in the code — for each: what was decided, what evidence (commit, issue, comment, structure) explains why, and what trade-off it locked in.
3. Anything that looks like a workaround for a past incident or constraint — name the evidence.
4. Open threads: TODOs, half-finished migrations, or issues whose fix is not yet in the code.

Cite code as [path:Lx-Ly] and reference commits by short SHA and issues by #number. Clearly separate evidence from inference.`,
  },
  {
    id: "onboarding",
    label: "Onboarding tour",
    blurb: "A new engineer's first day, guided",
    prompt: `Give a new engineer a guided first-day tour of this repository.

Include: how to run it locally (exact commands from the pack), the mental model in one paragraph, a reading order of the 8–10 files that matter most (with one line each on what to look for, cited as [path:Lx-Ly]), where tests live and how to run them, the conventions this codebase actually follows (naming, errors, state), and three good first tasks of increasing difficulty grounded in real TODOs, gaps, or small defects you can cite.`,
  },
];

export const SUGGESTED_QUESTIONS = [
  "Where does authentication actually get enforced, end to end?",
  "What happens, step by step, when the main operation fails halfway?",
  "Which files would break if I changed the core data model?",
  "Find code that contradicts the README.",
  "What is dead code here, and how can you tell?",
];
