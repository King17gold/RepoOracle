# RepoOracle — demo script

Two versions: a tight **90-second** cut (use this for the entry) and a
**3-minute** deep cut. Record at 1440p if you can; the file tree and citation
chips need to be readable. Dark UI, browser zoom 100–110%.

**Before recording**
- Add your SubQ API key in Settings (so no key-typing on camera).
- Pre-warm: ingest your demo repo once so you know ingest time and the pack
  size. Good demo repos: `facebook/react` (the flex — huge), or a repo you
  know well so you can narrate a real finding. A mid-size repo you know beats
  a giant one you don't.
- Have one question ready whose answer *requires* cross-file reasoning
  (examples below). Test it once; Savant at 1M+ tokens can take a while to
  first token — plan to talk over the wait or cut it.

---

## 90-second version

**0:00 — Hook (hero on screen)**
> "Every code-chat tool you've used answers from retrieved chunks. RepoOracle
> doesn't retrieve anything. It puts the *entire repository* — code, commits,
> issues — into one SubQ Savant request. Watch."

**0:10 — Ingest**
Paste `facebook/react` (or your repo), click **Ingest repo**. Narrate the
progress line: tree → source files → commits → issues.
> "That's the full tree, every source file, fifty commits and fifty issues,
> pulled straight into the browser. No backend, my key never leaves this tab."

**0:25 — The pack (the money shot)**
Pack card fills the screen. Point at the meter, token count, cost.
> "Here's the pack: [X] files, about [Y] million tokens in *one* request —
> [Z]% of Savant's 4M window. That marker is a 128k window; this repo needs
> [N] of those. Estimated cost: about [¢] — and I see that *before* anything
> is sent. Dimmed files in the tree are what didn't fit the budget; the model
> is told exactly what it can't see."

**0:45 — Insight preset**
Click **Bug hunt** (or **Why was this built this way?**). Let it stream.
> "One click, one request, and it's reasoning over the whole codebase at
> once — not the five chunks a retriever liked."

**1:05 — Citation click**
Click a citation chip in the answer. File viewer opens, lines highlighted.
> "Every claim is cited to exact lines. One click and I'm looking at the
> evidence. That's how you trust a whole-repo answer."

**1:15 — Follow-up + export**
Ask one follow-up question (below), then click **Export .md**.
> "Follow-ups reuse the same pack from cache, so they cost about a tenth.
> And the whole analysis exports as Markdown. Whole repo, one request, no
> RAG. That's RepoOracle."

---

## 3-minute version (adds)

- **Local insights** (before any spend): expand "Instant local insights" —
  languages, entry points, test ratio, TODOs, possible-secret locations.
  > "This part is free — computed locally before a single token is spent."
- **Budget slider moment**: drop the budget to 250k, show files dimming in
  the tree and the cost falling; back to 3.5M.
  > "You choose how much context to buy. The packing prioritises README,
  > manifests and entry points, and names everything it omits."
- **History tracing**: run **Why was this built this way?** and narrate one
  decision it traces from commit + issue + code.
- **Zip upload**: drag a zip of a private project in.
  > "Private code works too — unpacked in the browser, sent only to SubQ
  > with your key."
- **Architecture honesty** (10s): "There's almost no backend on purpose — a
  4M-token pack is ~12 MB of JSON and would die on serverless body limits.
  Browser-direct is what makes this deployable."

## Questions that show off whole-repo reasoning

- "Where does authentication actually get enforced, end to end — and is there
  any route that skips it?"
- "Find code that contradicts the README."
- "What breaks, file by file, if I change [core type/function]?"
- "Why was [odd-looking module] built this way? Use commits and issues."
- "Which duplicated logic has drifted apart, and which copy is correct?"

## If something goes wrong on camera

- **Slow first token at huge context**: keep talking over the pack card; cut
  the wait in editing. Never fake a result.
- **Rate limit**: switch to the pre-ingested smaller example repo
  (`sindresorhus/ky`) — the story is identical, just faster.
- **A weak answer**: ask the follow-up "Cite the exact lines for that" —
  it demonstrates the citation discipline instead of hiding the miss.
