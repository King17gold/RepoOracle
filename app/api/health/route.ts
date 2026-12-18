import { NextResponse } from "next/server";

/**
 * RepoOracle is intentionally almost backend-free: ingest (GitHub) and
 * analysis (SubQ) both run browser-direct, so API keys and repository
 * content never pass through this server and multi-million-token packs
 * are not capped by serverless request-body limits.
 * This route exists for uptime checks and deploy verification.
 */
export function GET() {
  return NextResponse.json({
    ok: true,
    app: "repooracle",
    model: "subq-savant-latest",
    architecture: "browser-direct (GitHub + SubQ), no server-side secrets",
  });
}
