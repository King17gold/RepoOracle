export interface RepoFile {
  path: string;
  content: string;
  bytes: number;
  lines: number;
  language: string;
  /** Estimated tokens for the line-numbered block sent to Savant. */
  tokens: number;
  /** Packing priority. Higher is packed earlier. */
  score: number;
}

export interface SkippedFile {
  path: string;
  reason: string;
}

export interface CommitInfo {
  sha: string;
  message: string;
  author: string;
  date: string;
  url: string;
}

export interface IssueInfo {
  number: number;
  title: string;
  state: string;
  labels: string[];
  body: string;
  url: string;
  comments: number;
  createdAt: string;
  updatedAt: string;
  isPullRequest: boolean;
}

export interface RepoBundle {
  name: string;
  fullName: string;
  description: string;
  url: string;
  branch: string;
  source: "github" | "zip";
  files: RepoFile[];
  skipped: SkippedFile[];
  commits: CommitInfo[];
  issues: IssueInfo[];
  warnings: string[];
  ingestedAt: string;
}

export interface PackResult {
  /** The exact context string sent as the first user message to Savant. */
  context: string;
  tokens: number;
  budgetTokens: number;
  includedPaths: string[];
  omittedPaths: string[];
  truncatedPaths: string[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  kind?: string;
  createdAt: number;
}

export interface Citation {
  path: string;
  startLine: number;
  endLine: number;
}
