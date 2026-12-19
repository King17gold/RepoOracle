# Competition submission — copy-ready text

Fill in the three links, then paste. Keep the BYOK line — judges need to know
they bring their own key.

---

**Title:** RepoOracle — ask the whole repository, not a retrieved slice of it

**Links**
- Live demo: https://repooracle.vercel.app
- GitHub repo: https://github.com/King17gold/RepoOracle
- Demo video: [YOUR VIDEO URL]
- Note: bring your own SubQ API key (paste it in Settings — it stays in your
  browser and is sent only to api.subq.ai).

**Description**

RepoOracle deletes the retrieval step from codebase Q&A. Paste a GitHub repo
(or drop a zip) and it packs every source file, the README, 50 recent commits
and 50 issues/PRs into a single SubQ Savant request — up to ~4M tokens, no
embeddings, no chunking. Then ask anything, or run one-click presets:
Architecture map, Bug hunt, Security review, Refactor plan, "Why was this
built this way?" history tracing, and an onboarding tour. Every claim returns
with exact `[path:L10-L24]` citations that open the file at the highlighted
lines, so whole-repo answers stay verifiable.

Why it needs Savant: the valuable questions live between chunks — drifted
caller/callee contracts, an auth check one route skips, a workaround whose
reason is split across a commit, an issue and a comment. RAG can't see those.
A 4M-token window can, in one pass, for about $0.40 at full context — and
follow-up turns reuse the identical pack prefix from cache (~$0.04).

Engineering choices worth noting: ingest and analysis run browser-direct
(GitHub and api.subq.ai both allow CORS), so API keys and private code never
touch a server — and a ~12 MB full-context pack never hits serverless
request-body limits that would make this product impossible behind a proxy.
Before anything is sent you review the pack: token estimate, % of the 4M
window vs 128k/1M markers, estimated cost, included/omitted files (omissions
are named inside the pack so the model can't invent them), plus free local
insights. Export the full analysis as Markdown.

**How Savant is used (one paragraph for technical judges)**

One OpenAI-compatible streaming request per turn to `subq-savant-latest` at
`https://api.subq.ai/v1`: system prompt enforcing citation discipline + the
full line-numbered repository pack + conversation + question. No `max_tokens`
cap (reasoning counts against it), selectable reasoning effort, byte-identical
pack prefix every turn for prefix-cache hits. Packing prioritises README,
manifests, entry points and source; truncates the last fitting file instead of
dropping it; and reserves 64k tokens for output since output shares the window.

**Try it in 60 seconds**

1. Open the live demo, add your SubQ key in Settings.
2. Click the `facebook/react` example (or paste any repo).
3. Read the pack card — tokens, % of 4M, estimated cost.
4. Run **Bug hunt** or **Why was this built this way?**
5. Click any citation chip. Ask a follow-up. Export the Markdown.

---

## Pre-submit checklist

- [ ] Repo pushed public; README renders; no keys in git history
- [ ] Live URL loads; ingest works on the deployed build (not just localhost)
- [ ] Demo video ≤ the competition's limit; pack meter + citation click visible
- [ ] Entry states BYOK clearly
- [ ] Prices/dates in README still current on submission day
