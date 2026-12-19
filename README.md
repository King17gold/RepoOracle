# ◎ RepoOracle

**Ask the whole repository. Not a retrieved slice of it.**

RepoOracle packs an entire GitHub repository — every source file, the README,
recent commits, and recent issues/PRs — into **one SubQ Savant request** (up to
~4M tokens) and lets you interrogate it: architecture, bugs, security,
refactors, and "why was this built this way?" history tracing. Every claim
comes back with **exact file + line citations** you can click to see the code.

Built for the **SubQ Savant Contextmaxxing Competition**.

**Live demo:** https://repooracle.vercel.app · **Repo:** https://github.com/King17gold/RepoOracle


## Screenshots

| | |
|---|---|
| ![Hero](docs/screenshots/1-hero.png) | ![Context pack review](docs/screenshots/2-context-pack.png) |
| ![Local insights](docs/screenshots/3-local-insights.png) | ![File viewer](docs/screenshots/4-file-viewer.png) |

A 27-second UI walkthrough (ingest → pack review → insights → file viewer)
is at [`docs/repooracle-walkthrough.mp4`](docs/repooracle-walkthrough.mp4).
The full demo, including a live Savant answer with citation clicks, follows
[`DEMO_SCRIPT.md`](DEMO_SCRIPT.md).

---

## Why this needs Savant (and why RAG can't do it)

Retrieval-augmented tools answer from the chunks a retriever *guessed* were
relevant. The most valuable codebase questions live **between** chunks:

- a caller and callee whose contracts drifted apart in different packages,
- an auth check enforced in middleware but bypassed by one route,
- a workaround whose reason is in a commit message + an issue + a comment,
  in three different places.

RepoOracle deletes the retrieval step. Savant's 4M-token window holds the
whole system at once, so it can trace real call/data flow across the entire
repo and reason over code + history together. That is the contextmaxxing
thesis: **when the whole corpus fits, retrieval is a liability, not a feature.**

### How the long context is used, concretely

1. **Ingest (browser → GitHub).** Repo metadata, the full recursive git tree,
   raw file contents (12-way concurrent), the 50 most recent commits, and the
   50 most recently updated issues/PRs.
2. **Select & prioritise.** Binaries, media, lockfiles, vendored/generated
   code, minified files, snapshots and `node_modules`-style directories are
   skipped (and counted). Everything else is scored: README and manifests
   first, then entry points and `src/`-style source, then the rest, tests and
   docs later.
3. **Pack one context.** A manifest (repo info, full file tree, commits,
   issues) followed by every included file as a line-numbered block:

   ```
   <<<FILE path="src/auth/session.ts" language="TypeScript" lines="214">>>
     1| import { … } from "…";
     …
   214| }
   <<<END FILE>>>
   ```

   Line numbers are what make exact citations possible. If the repo exceeds
   the chosen budget (250k → full ~4.13M tokens), lower-priority files are
   omitted **and named in the pack** so the model knows what it cannot see
   and must not invent; the last file that fits is truncated to fill the
   budget rather than dropped.
4. **Review before you spend.** Token estimate, % of the 4M window (with
   128k / 1M markers for contrast), estimated cost, files included/omitted,
   plus free local insights (languages, entry points, largest files, test
   ratio, TODO scan, possible-secret locations) — all before any API call.
5. **One request per turn, full pack every time.** Each chat turn sends
   `system + full pack + conversation + question` to
   `subq-savant-latest` at `https://api.subq.ai/v1` (OpenAI-compatible,
   streaming). Because the pack prefix is byte-identical every turn,
   follow-ups hit SubQ's prefix cache.
6. **Citations are UI.** The system prompt requires `[path:L10-L24]`
   citations; the app renders them as chips that open the file viewer
   scrolled to the highlighted lines.

### Cost shape (Savant list prices, Dec 2026 — verify current pricing)

| | Rate | Full 4M pack |
|---|---|---|
| Input | $0.10 / 1M | ~$0.40 |
| Cached input (follow-up turns) | $0.01 / 1M | ~$0.04 |
| Output (incl. reasoning) | $0.50 / 1M | ~$0.004 per 8k tokens |

No long-context surcharge. The app shows a per-repo estimate before sending
and labels it as an estimate (local heuristic, ±15%; SubQ's usage report is
the billing truth).

## Architecture: deliberately almost backend-free

```
Browser ──► api.github.com / raw.githubusercontent.com   (ingest)
Browser ──► api.subq.ai/v1/chat/completions              (analysis, streaming)
Next.js server ──► serves the app + /api/health only
```

This is a feature, not a shortcut:

- **Your SubQ key never touches a RepoOracle server.** It lives in
  `localStorage` and goes browser → SubQ directly (the API allows CORS).
- **A 3–4M-token pack is ~12 MB of JSON.** Behind a conventional serverless
  proxy it would die on request-body limits (e.g. Vercel's 4.5 MB). Direct
  browser calls are what make full-context packs deployable at all.
- **Private code stays private.** Zip uploads are unpacked in the browser;
  nothing is stored server-side. Close the tab and the pack is gone.

## Features

- Paste a GitHub URL / `owner/repo`, or drag-and-drop a `.zip` (private repos
  work via zip, or with an optional browser-stored GitHub token).
- Full-repo understanding in one pass — no RAG, no chunking.
- Interactive streaming chat with clickable `[path:Lx-Ly]` citations and a
  line-highlighting file viewer.
- One-click insight presets: **Architecture map · Bug hunt · Security review
  · Refactor plan · Why was this built this way? · Onboarding tour**.
- File-tree sidebar with per-file token estimates and omitted-file dimming.
- Token budget selector (250k → full 4M), context meter, cost preview.
- Instant local insights before spending a token.
- Export the full analysis (pack stats + local insights + Q&A) as Markdown.
- Reasoning-effort selector (low / high / max), stop button, cancel ingest.
- Dark, responsive UI (desktop three-pane; phone with slide-over tree/viewer).
- Honest failure states: rate limits, bad keys, oversized packs, truncated
  trees, missing history — each explained with the fix.

## Run it

Requirements: Node ≥ 20 and a SubQ API key (from [subq.ai](https://subq.ai)).

```bash
npm install
npm run dev        # http://localhost:3000
```

Then: **Add SubQ API key** (top right) → paste a repo URL → **Ingest** →
review the pack → ask, or hit an insight preset.

```bash
npm test           # unit tests (packing, citations, cost, export, parsing)
npm run typecheck  # strict TypeScript
npm run build      # production build
npm start          # serve the production build
```

### Deploy

Any Next.js host works; there are **no server secrets to configure**
(see `.env.example`). Vercel: import the repo, framework preset Next.js,
deploy. The app is static + one health route.

## Project structure

```
app/
  page.tsx            # whole product UI (hero, pack review, chat, presets)
  layout.tsx          # metadata
  globals.css         # dark theme, responsive three-pane workspace
  api/health/route.ts # uptime check; documents the no-backend design
components/
  FileTree.tsx        # searchable tree, per-file tokens, omitted dimming
  FileViewer.tsx      # line-numbered viewer with citation highlighting
  Message.tsx         # Markdown rendering + citation chips
lib/
  github.ts           # browser-direct GitHub ingest (tree, raw, commits, issues)
  zip.ts              # in-browser zip ingest (fflate)
  pack.ts             # selection, scoring, line-numbered context packing
  savant.ts           # streaming SubQ client (OpenAI-compatible)
  prompts.ts          # system prompt + insight presets
  insights.ts         # free local analysis (incl. secret-location scan)
  tokens.ts           # token estimation + Savant cost math
  citations.ts        # [path:Lx-Ly] parsing/linkifying
  export.ts           # Markdown report builder + download
tests/
  repooracle.test.ts  # vitest suite
DEMO_SCRIPT.md        # 90-second + 3-minute demo scripts and shot list
SUBMISSION.md         # copy-ready competition entry text
```

## Honest limitations

- **Token counts are estimates.** Savant's tokenizer isn't public; the local
  heuristic is labelled ±15% and the budget leaves a 64k output reserve
  because output shares the 4M window.
- **GitHub unauthenticated rate limit** is 60 API calls/hour per IP. Ingest
  uses ~4 API calls (raw file downloads don't count), so several repos per
  hour; a GitHub token raises this to 5,000/hour and unlocks private repos.
- **Very large repos**: GitHub may truncate the recursive tree; RepoOracle
  surfaces that warning in the UI and in the pack itself. Files over 1.5 MB
  individually are skipped.
- **History depth** is 50 commits + 50 issues/PRs — enough to trace intent,
  not a full archaeology. Zip uploads have no history (the app says so).
- **Answers are model output.** Citations make claims checkable in one click;
  a citation pointing at a file that wasn't ingested is flagged in the UI.
- Reasoning tokens bill as output, so "max" effort costs more per answer.
  The estimate assumes 8k output tokens.

## Competition entry

See [`SUBMISSION.md`](./SUBMISSION.md) for copy-ready entry text and
[`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md) for the video script. In short:

1. Push this repo to GitHub (public).
2. Deploy it (Vercel or any Next.js host) and put the live URL in the entry.
3. Record the 90-second demo from `DEMO_SCRIPT.md` — ingest a large,
   recognisable repo, show the pack meter/cost, run **Bug hunt** or
   **Why was this built this way?**, click a citation, ask one follow-up,
   export the Markdown.
4. Paste the `SUBMISSION.md` description, filling in your repo/demo/live
   links where marked. Judges bring their own SubQ key (BYOK by design) —
   say so in the entry so nobody is surprised.

## License

MIT — see `LICENSE`.
