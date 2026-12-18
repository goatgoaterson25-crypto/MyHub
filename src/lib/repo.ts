import { formatDistanceToNowStrict } from "date-fns";
import type { Project, RemoteRepo } from "./types";

const FINISH_FIRST = new Set(["Jailbreak", "chatwithme"]);

export function ago(iso: string): string {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "unknown";
  return formatDistanceToNowStrict(time, { addSuffix: true });
}

export function hostOf(url: string): string {
  if (!url) return "";
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isLive(repo: { homepage: string }): boolean {
  return repo.homepage.startsWith("http://") || repo.homepage.startsWith("https://");
}

export function isRecent(iso: string, days = 45): boolean {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return false;
  return Date.now() - time < days * 24 * 60 * 60 * 1000;
}

export function packageNameFor(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `app.myhub.${slug || "app"}`;
}

export function toProject(repo: RemoteRepo): Project {
  const finish = FINISH_FIRST.has(repo.name);
  const live = isLive(repo);
  return {
    ...repo,
    slug: repo.name,
    status: finish ? "building" : live ? "shipped" : isRecent(repo.pushedAt) ? "building" : "inbox",
    notes: finish
      ? "Already built. Finish, audit, and apply fixes in this repo. Do not start a replacement."
      : "",
    todos: [],
    audit: null,
    signals: null,
    ship: {},
    chat: [],
    memories: [],
    fix: null,
    handoffExtra: "",
    flags: { supabase: false, cloudflare: false, fly: false, forgejo: false },
    apk: { packageName: packageNameFor(repo.name), version: "1.0.0", sdk: "35" },
  };
}

export function projectContext(project: Project): string {
  const todos =
    project.todos.map((item) => `${item.done ? "done" : "open"}: ${item.text}`).join("\n") ||
    "none";
  const memories = (project.memories ?? [])
    .slice()
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 12)
    .map((m) => `[${m.category}] ${m.title}: ${m.content}`)
    .join("\\n") || "none";
  const files = project.signals?.files.join(", ") || "not loaded";
  const issues =
    project.signals?.issues.map((issue) => `#${issue.number} ${issue.title}`).join("\n") ||
    "not loaded";
  return [
    `Repo: ${project.fullName}`,
    `Description: ${project.description || "none"}`,
    `Language: ${project.language || "unknown"}`,
    `Branch: ${project.defaultBranch}`,
    `Last push: ${project.pushedAt}`,
    `Open issues: ${project.openIssues}`,
    `Homepage: ${project.homepage || "none"}`,
    `Visibility: ${project.visibility}`,
    `Notes: ${project.notes || "none"}`,
    `Project Brain (latest 12):\\n${memories}`,
    `Todos:\n${todos}`,
    `Audit: ${project.audit?.summary || "not run"}`,
    `Root files: ${files}`,
    `Issue titles:\n${issues}`,
    `README excerpt: ${project.signals?.readmeExcerpt || "not loaded"}`,
  ]
    .join("\n")
    .slice(0, 8000);
}
