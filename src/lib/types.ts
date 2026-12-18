export type RemoteRepo = {
  id: number;
  name: string;
  fullName: string;
  description: string;
  language: string | null;
  htmlUrl: string;
  homepage: string;
  defaultBranch: string;
  openIssues: number;
  pushedAt: string;
  visibility: string;
  archived: boolean;
  fork: boolean;
  sizeKb: number;
  topics: string[];
};

export type Finding = {
  title: string;
  severity: "now" | "next" | "later";
  fix: string;
};

export type Signals = {
  files: string[];
  languages: string[];
  issues: { number: number; title: string }[];
  commits: { sha: string; message: string; date: string }[];
  readmeExcerpt: string;
};

export type Audit = {
  at: string;
  summary: string;
  findings: Finding[];
  suggestedTodos: string[];
};

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  at: string;
};

export type MemoryCategory = "decision" | "architecture" | "bug" | "fix" | "progress" | "note";
export type ProjectMemory = { id: string; category: MemoryCategory; title: string; content: string; at: string };

export type ShipStep =
  | "setup"
  | "resume"
  | "finish"
  | "database"
  | "deploy"
  | "verify"
  | "release";

export type ProjectFlags = {
  supabase: boolean;
  cloudflare: boolean;
  fly: boolean;
  forgejo: boolean;
};

export type Project = RemoteRepo & {
  slug: string;
  status: "inbox" | "building" | "ready" | "shipped";
  notes: string;
  todos: { id: string; text: string; done: boolean }[];
  audit: Audit | null;
  signals: Signals | null;
  ship: Partial<Record<ShipStep, boolean>>;
  chat: ChatMessage[];
  memories: ProjectMemory[];
  fix: { at: string; kind: string; output: string } | null;
  handoffExtra: string;
  flags: ProjectFlags;
  apk: { packageName: string; version: string; sdk: string };
};

export type CustomProvider = {
  id: string;
  name: string;
  baseUrl: string;
  envKeyName: string;
  models: string[];
  supportsVision: boolean;
};

export const SHIP_STEPS: { id: ShipStep; label: string; detail: string }[] = [
  {
    id: "setup",
    label: "Setup",
    detail: "Keys and CLI auth live in Termux once. MyHub does not ask for them again in the browser.",
  },
  {
    id: "resume",
    label: "Resume",
    detail: "Read the handoff, the file list, and the latest audit before changing code.",
  },
  {
    id: "finish",
    label: "Finish",
    detail: "Work the open todos in the existing repo. Do not scaffold a second copy.",
  },
  {
    id: "database",
    label: "Database",
    detail: "Neon is the default Postgres. Supabase is optional and only if this project flagged it.",
  },
  {
    id: "deploy",
    label: "Deploy",
    detail: "Vercel preview from the project folder. Cloudflare or Fly only if you turned them on.",
  },
  {
    id: "verify",
    label: "Verify",
    detail: "Check the live HTTPS URL and read the deploy log. Paste failures into Fix.",
  },
  {
    id: "release",
    label: "Release",
    detail: "Tag, push, and promote only after secrets are gitignored. Never commit .env.",
  },
];
