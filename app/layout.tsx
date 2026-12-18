import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RepoOracle — whole-repo analysis in one Savant request",
  description:
    "Paste a GitHub repo and ask questions answered from the entire codebase in a single SubQ Savant request (up to ~4M tokens), with exact file + line citations. No RAG, no chunking.",
  openGraph: {
    title: "RepoOracle",
    description:
      "Understand an entire repository in one SubQ Savant request. Architecture, bugs, security, history — with clickable line citations.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
