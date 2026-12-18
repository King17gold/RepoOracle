"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import FileTree from "@/components/FileTree";
import FileViewer from "@/components/FileViewer";
import Message from "@/components/Message";
import { buildMarkdownReport, downloadMarkdown } from "@/lib/export";
import { ingestGitHub } from "@/lib/github";
import { computeLocalInsights } from "@/lib/insights";
import { packContext } from "@/lib/pack";
import { INSIGHT_PRESETS, SUGGESTED_QUESTIONS, SYSTEM_PROMPT } from "@/lib/prompts";
import { streamSavant, type ReasoningEffort } from "@/lib/savant";
import {
  estimateCost,
  formatBytes,
  formatTokens,
  formatUsd,
  MAX_PACK_TOKENS,
  SAVANT_CONTEXT_TOKENS,
} from "@/lib/tokens";
import type { ChatMessage, Citation, RepoBundle } from "@/lib/types";
import { ingestZip } from "@/lib/zip";

const BUDGETS = [
  { label: "250k", value: 250_000 },
  { label: "500k", value: 500_000 },
  { label: "1M", value: 1_000_000 },
  { label: "2M", value: 2_000_000 },
  { label: "3.5M", value: 3_500_000 },
  { label: "Full 4M", value: MAX_PACK_TOKENS },
];

const EXAMPLES = [
  { label: "sindresorhus/ky — small, fast first run", value: "sindresorhus/ky" },
  { label: "tiangolo/fastapi — mid-size Python", value: "tiangolo/fastapi" },
  { label: "facebook/react — the 4M-token flex", value: "facebook/react" },
];

const uid = () => Math.random().toString(36).slice(2, 10);

export default function Home() {
  const [repoInput, setRepoInput] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [effort, setEffort] = useState<ReasoningEffort>("high");
  const [budget, setBudget] = useState(3_500_000);
  const [bundle, setBundle] = useState<RepoBundle | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<Citation | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showTree, setShowTree] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setApiKey(localStorage.getItem("repooracle:subq-key") ?? "");
    setGithubToken(localStorage.getItem("repooracle:github-token") ?? "");
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const pack = useMemo(
    () => (bundle ? packContext(bundle, budget) : null),
    [bundle, budget],
  );
  const insights = useMemo(
    () => (bundle ? computeLocalInsights(bundle) : null),
    [bundle],
  );
  const cost = pack ? estimateCost(pack.tokens) : null;
  const selectedFile =
    bundle?.files.find((f) => f.path === selectedPath) ?? null;
  const streaming = busy === "chat";

  const saveKey = (v: string) => {
    setApiKey(v);
    localStorage.setItem("repooracle:subq-key", v);
  };
  const saveGithubToken = (v: string) => {
    setGithubToken(v);
    localStorage.setItem("repooracle:github-token", v);
  };

  const startIngest = useCallback(
    async (run: (signal: AbortSignal) => Promise<RepoBundle>) => {
      setError(null);
      setBusy("ingest");
      setProgress("Starting…");
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const result = await run(controller.signal);
        setBundle(result);
        setMessages([]);
        setSelectedPath(null);
        setHighlight(null);
        setShowTree(true);
      } catch (err) {
        if ((err as Error).name !== "AbortError")
          setError((err as Error).message);
      } finally {
        setBusy(null);
        setProgress("");
        abortRef.current = null;
      }
    },
    [],
  );

  const ingestFromUrl = (value: string) => {
    if (!value.trim()) return;
    void startIngest((signal) =>
      ingestGitHub(value, {
        token: githubToken.trim() || undefined,
        signal,
        onProgress: (stage, done, total) =>
          setProgress(
            total ? `${stage} — ${done}/${total} files` : `${stage}…`,
          ),
      }),
    );
  };

  const ingestFromZip = (file: File) =>
    void startIngest(async () => {
      setProgress(`Unpacking ${file.name}…`);
      return ingestZip(file);
    });

  const ask = useCallback(
    async (text: string, kind?: string) => {
      if (!bundle || !pack || streaming) return;
      if (!apiKey.trim()) {
        setShowSettings(true);
        setError(
          "Add your SubQ API key first (Settings, top right). It stays in your browser and is sent only to api.subq.ai.",
        );
        return;
      }
      setError(null);
      const userMsg: ChatMessage = {
        id: uid(),
        role: "user",
        content: text,
        kind,
        createdAt: Date.now(),
      };
      const assistantMsg: ChatMessage = {
        id: uid(),
        role: "assistant",
        content: "",
        createdAt: Date.now(),
      };
      const history = messages;
      setMessages((m) => [...m, userMsg, assistantMsg]);
      setBusy("chat");
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const { finishReason } = await streamSavant({
          apiKey,
          systemPrompt: SYSTEM_PROMPT,
          context: pack.context,
          history,
          question: text,
          effort,
          signal: controller.signal,
          onToken: (chunk) =>
            setMessages((m) =>
              m.map((msg) =>
                msg.id === assistantMsg.id
                  ? { ...msg, content: msg.content + chunk }
                  : msg,
              ),
            ),
        });
        if (finishReason === "length") {
          setError(
            "Savant hit the output limit for that answer. Ask a narrower question or lower the pack budget to leave more room.",
          );
        }
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          setMessages((m) =>
            m.map((msg) =>
              msg.id === assistantMsg.id && !msg.content
                ? { ...msg, content: "_Stopped._" }
                : msg,
            ),
          );
        } else {
          setError((err as Error).message);
          setMessages((m) =>
            m.filter((msg) => msg.id !== assistantMsg.id || msg.content),
          );
        }
      } finally {
        setBusy(null);
        abortRef.current = null;
      }
    },
    [apiKey, bundle, effort, messages, pack, streaming],
  );

  const onCite = (citation: Citation) => {
    if (!bundle?.files.some((f) => f.path === citation.path)) {
      setError(
        `Citation points at ${citation.path}, which is not in the ingested files. Treat that claim with suspicion.`,
      );
      return;
    }
    setSelectedPath(citation.path);
    setHighlight(citation);
  };

  const exportReport = () => {
    if (!bundle || !pack || !insights) return;
    downloadMarkdown(
      `repooracle-${bundle.name}.md`,
      buildMarkdownReport({ bundle, pack, insights, messages }),
    );
  };

  const reset = () => {
    abortRef.current?.abort();
    setBundle(null);
    setMessages([]);
    setSelectedPath(null);
    setHighlight(null);
    setError(null);
  };

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand" onClick={reset} role="button" tabIndex={0}>
          <span className="brand-mark">◎</span> RepoOracle
          <span className="brand-sub">whole repo · one Savant request · no RAG</span>
        </div>
        <div className="topbar-actions">
          {bundle && (
            <>
              <button type="button" className="btn ghost mobile-only" onClick={() => setShowTree((v) => !v)}>
                Files
              </button>
              <button type="button" className="btn ghost" onClick={exportReport}>
                Export .md
              </button>
              <button type="button" className="btn ghost" onClick={reset}>
                New repo
              </button>
            </>
          )}
          <button
            type="button"
            className={`btn ${apiKey ? "ghost" : "primary"}`}
            onClick={() => setShowSettings((v) => !v)}
          >
            {apiKey ? "Settings · key saved" : "Add SubQ API key"}
          </button>
        </div>
      </header>

      {showSettings && (
        <section className="settings card">
          <div>
            <label htmlFor="subq-key">SubQ API key</label>
            <input
              id="subq-key"
              type="password"
              placeholder="sk-…"
              value={apiKey}
              onChange={(e) => saveKey(e.target.value)}
              autoComplete="off"
            />
            <p className="muted small">
              Stored only in this browser (localStorage) and sent directly to
              api.subq.ai. Get a key at subq.ai. Model: subq-savant-latest.
            </p>
          </div>
          <div>
            <label htmlFor="gh-token">GitHub token (optional)</label>
            <input
              id="gh-token"
              type="password"
              placeholder="ghp_… — for private repos / higher rate limit"
              value={githubToken}
              onChange={(e) => saveGithubToken(e.target.value)}
              autoComplete="off"
            />
            <p className="muted small">
              Also browser-only. Without it, public repos work at 60 GitHub
              API calls/hour per IP.
            </p>
          </div>
          <div>
            <label htmlFor="effort">Reasoning effort</label>
            <select
              id="effort"
              value={effort}
              onChange={(e) => setEffort(e.target.value as ReasoningEffort)}
            >
              <option value="low">Low — faster, cheaper</option>
              <option value="high">High — default</option>
              <option value="max">Max — deepest analysis</option>
            </select>
            <p className="muted small">
              Savant always reasons; reasoning tokens bill as output
              ($0.50/1M).
            </p>
          </div>
        </section>
      )}

      {error && (
        <div className="banner error" role="alert">
          <span>{error}</span>
          <button type="button" className="icon-btn" onClick={() => setError(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      {!bundle ? (
        <main
          className={`hero ${dragOver ? "drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const file = e.dataTransfer.files[0];
            if (file) ingestFromZip(file);
          }}
        >
          <h1>
            Ask the <em>whole repository</em>.
            <br />
            Not a retrieved slice of it.
          </h1>
          <p className="hero-sub">
            RepoOracle packs every source file, the README, recent commits and
            issues into <strong>one SubQ Savant request</strong> — up to ~4M
            tokens. No embeddings, no chunking, no “the answer was in a file
            retrieval didn’t fetch”. Every claim comes back with exact
            file + line citations you can click.
          </p>

          <form
            className="ingest-form"
            onSubmit={(e) => {
              e.preventDefault();
              ingestFromUrl(repoInput);
            }}
          >
            <input
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="https://github.com/owner/repo  (or owner/repo)"
              aria-label="GitHub repository URL"
              disabled={busy === "ingest"}
            />
            <button type="submit" className="btn primary big" disabled={busy === "ingest"}>
              {busy === "ingest" ? "Ingesting…" : "Ingest repo"}
            </button>
            <button
              type="button"
              className="btn big"
              disabled={busy === "ingest"}
              onClick={() => fileInputRef.current?.click()}
            >
              Upload .zip
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) ingestFromZip(file);
                e.target.value = "";
              }}
            />
          </form>
          <p className="muted small">…or drag a .zip anywhere on this page. Private code never leaves your browser except to SubQ.</p>

          {busy === "ingest" && (
            <div className="progress card">
              <span className="spinner" aria-hidden /> {progress}
              <button type="button" className="btn ghost" onClick={() => abortRef.current?.abort()}>
                Cancel
              </button>
            </div>
          )}

          <div className="examples">
            {EXAMPLES.map((ex) => (
              <button
                key={ex.value}
                type="button"
                className="chip"
                disabled={busy === "ingest"}
                onClick={() => {
                  setRepoInput(ex.value);
                  ingestFromUrl(ex.value);
                }}
              >
                {ex.label}
              </button>
            ))}
          </div>

          <div className="hero-grid">
            <div className="card">
              <h3>Why one giant request wins</h3>
              <p>
                RAG answers from the chunks a retriever guessed were relevant.
                Cross-file bugs, drifted contracts and “why was this built this
                way?” live <em>between</em> chunks. Savant reads the entire
                codebase, history included, and reasons over all of it at once.
              </p>
            </div>
            <div className="card">
              <h3>What it costs</h3>
              <p>
                Savant list price: $0.10/1M input, $0.01/1M cached,
                $0.50/1M output. A full 4M-token pack is about{" "}
                <strong>$0.40</strong> once — then every follow-up question
                reuses the cached pack for roughly a tenth of that. You see
                the exact estimate before anything is sent.
              </p>
            </div>
            <div className="card">
              <h3>Your keys, your code</h3>
              <p>
                There is no RepoOracle backend holding your data. Ingest runs
                in your browser against GitHub; analysis runs browser →
                api.subq.ai with your own key. Close the tab and the pack is
                gone.
              </p>
            </div>
          </div>
        </main>
      ) : (
        <main className={`workspace ${selectedFile ? "with-viewer" : ""}`}>
          <aside className={`sidebar ${showTree ? "open" : ""}`}>
            <div className="repo-head">
              <strong>{bundle.fullName}</strong>
              <span className="muted small">
                {bundle.branch} · {bundle.files.length} files ·{" "}
                {bundle.commits.length} commits · {bundle.issues.length} issues/PRs
              </span>
              {bundle.description && <p className="muted small">{bundle.description}</p>}
            </div>
            {pack && (
              <FileTree
                files={bundle.files}
                includedPaths={pack.includedPaths}
                selected={selectedPath}
                onSelect={(path) => {
                  setSelectedPath(path);
                  setHighlight(null);
                }}
              />
            )}
          </aside>

          <section className="main-pane">
            {pack && cost && insights && (
              <div className="card pack-card">
                <div className="pack-head">
                  <div>
                    <h2>Context pack — review before you spend</h2>
                    <p className="muted small">
                      {pack.includedPaths.length} of {bundle.files.length} files
                      packed · {pack.omittedPaths.length} omitted ·{" "}
                      {bundle.skipped.length} skipped at ingest
                      {pack.truncatedPaths.length
                        ? ` · ${pack.truncatedPaths.length} truncated to fit`
                        : ""}
                    </p>
                  </div>
                  <label className="budget">
                    Budget
                    <select
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      aria-label="Token budget"
                    >
                      {BUDGETS.map((b) => (
                        <option key={b.value} value={b.value}>
                          {b.label} tokens
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div
                  className="meter"
                  role="img"
                  aria-label={`Pack uses about ${formatTokens(pack.tokens)} of 4 million tokens`}
                >
                  <div
                    className="meter-fill"
                    style={{
                      width: `${Math.min(100, (pack.tokens / SAVANT_CONTEXT_TOKENS) * 100)}%`,
                    }}
                  />
                  <span className="meter-mark" style={{ left: `${(128_000 / SAVANT_CONTEXT_TOKENS) * 100}%` }} title="128k window" />
                  <span className="meter-mark" style={{ left: `${(1_000_000 / SAVANT_CONTEXT_TOKENS) * 100}%` }} title="1M window" />
                </div>
                <div className="meter-labels">
                  <span>128k</span>
                  <span>1M</span>
                  <span>Savant 4M</span>
                </div>

                <div className="stat-grid">
                  <div><strong>~{formatTokens(pack.tokens)}</strong><span>tokens in one request</span></div>
                  <div><strong>{((pack.tokens / SAVANT_CONTEXT_TOKENS) * 100).toFixed(1)}%</strong><span>of the 4M window</span></div>
                  <div><strong>{formatUsd(cost.firstRequestUsd)}</strong><span>est. first request*</span></div>
                  <div><strong>~{formatUsd(cost.followUpUsd)}</strong><span>est. per follow-up (cached)</span></div>
                  <div><strong>{insights.totalLines.toLocaleString()}</strong><span>lines of code</span></div>
                  <div><strong>{insights.testFiles}</strong><span>test files ({(insights.testRatio * 100).toFixed(0)}%)</span></div>
                </div>
                <p className="muted small">
                  *Estimate: ~{formatTokens(pack.tokens)} input tokens at
                  $0.10/1M + an assumed {formatTokens(cost.assumedOutputTokens)}{" "}
                  output/reasoning tokens at $0.50/1M. Token counts are
                  estimated locally (±15%); SubQ’s usage report is final.
                  This pack would need ~{Math.max(1, Math.ceil(pack.tokens / 128_000))}×
                  a 128k window — or hundreds of retrieved chunks.
                </p>

                <details className="insights-details">
                  <summary>Instant local insights (free, no model)</summary>
                  <div className="insights-body">
                    <p>
                      <strong>Languages:</strong>{" "}
                      {insights.languages.slice(0, 6).map((l) => `${l.language} ${formatBytes(l.bytes)}`).join(" · ")}
                    </p>
                    <p>
                      <strong>Entry points:</strong> {insights.entryPoints.join(", ") || "none detected"}
                      {"  "}<strong>Manifests:</strong> {insights.manifests.join(", ") || "none"}
                    </p>
                    <p>
                      <strong>Largest files:</strong>{" "}
                      {insights.largestFiles.slice(0, 5).map((f) => `${f.path} (${f.lines.toLocaleString()} lines)`).join(" · ")}
                    </p>
                    {insights.secretHits.length > 0 && (
                      <p className="warn-text">
                        ⚠ Possible committed secrets (locations only):{" "}
                        {insights.secretHits.map((s) => `${s.kind} at ${s.path}:L${s.line}`).join("; ")}
                      </p>
                    )}
                    {insights.todos.length > 0 && (
                      <p>
                        <strong>TODO/FIXME:</strong> {insights.todos.length} found, e.g.{" "}
                        {insights.todos.slice(0, 3).map((t) => `${t.path}:L${t.line}`).join(", ")}
                      </p>
                    )}
                    {bundle.warnings.map((w) => (
                      <p key={w} className="warn-text">⚠ {w}</p>
                    ))}
                  </div>
                </details>
              </div>
            )}

            <div className="preset-grid">
              {INSIGHT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="preset"
                  disabled={streaming}
                  onClick={() => void ask(preset.prompt, preset.label)}
                >
                  <strong>{preset.label}</strong>
                  <span>{preset.blurb}</span>
                </button>
              ))}
            </div>

            <div className="chat">
              {messages.length === 0 && (
                <div className="empty-chat">
                  <p>
                    Pick an insight above, or ask anything. Savant reads the
                    entire pack on every turn — follow-ups reuse it from cache.
                  </p>
                  <div className="examples">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button key={q} type="button" className="chip" disabled={streaming} onClick={() => void ask(q)}>
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((m, i) => (
                <Message
                  key={m.id}
                  message={m}
                  streaming={streaming && i === messages.length - 1 && m.role === "assistant"}
                  onCite={onCite}
                />
              ))}
              <div ref={chatEndRef} />
            </div>

            <form
              className="composer"
              onSubmit={(e) => {
                e.preventDefault();
                if (!question.trim()) return;
                const q = question;
                setQuestion("");
                void ask(q);
              }}
            >
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about the whole repo… e.g. Why was the retry logic built this way, and what breaks if I remove it?"
                rows={2}
                aria-label="Ask a question about this repository"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    (e.target as HTMLTextAreaElement).form?.requestSubmit();
                  }
                }}
              />
              {streaming ? (
                <button type="button" className="btn danger" onClick={() => abortRef.current?.abort()}>
                  Stop
                </button>
              ) : (
                <button type="submit" className="btn primary" disabled={!question.trim()}>
                  Ask Savant
                </button>
              )}
            </form>
            <p className="muted small composer-note">
              Each turn sends the full pack + conversation to subq-savant-latest.
              Click any citation chip to see the exact lines.
            </p>
          </section>

          {selectedFile && (
            <FileViewer
              file={selectedFile}
              highlight={highlight}
              onClose={() => {
                setSelectedPath(null);
                setHighlight(null);
              }}
            />
          )}
        </main>
      )}

      <footer className="footer">
        RepoOracle · Built for the SubQ Savant Contextmaxxing Competition ·
        Whole-repo understanding in one request — no RAG, no chunking.
      </footer>
    </div>
  );
}
