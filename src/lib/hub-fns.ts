import { createServerFn } from "@tanstack/react-start";
import { XAI_MODELS } from "./ai/providers";
import type { Finding, RemoteRepo, Signals } from "./types";

type GhResult = { status: number; body: unknown };

function cleanOwner(value: string): string | null {
  const owner = value.trim();
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(owner)) return null;
  return owner;
}

function cleanRepo(value: string): string | null {
  const repo = value.trim();
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(repo)) return null;
  return repo;
}

function cleanToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  if (!token) return null;
  if (token.length < 20 || token.length > 300 || /\s/.test(token)) {
    throw new Error("That token does not look usable. It was not saved.");
  }
  return token;
}

async function gh(path: string, token: string | null, raw = false): Promise<GhResult> {
  const headers: Record<string, string> = {
    Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json",
    "User-Agent": "MyHub-Pro",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`https://api.github.com${path}`, {
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (raw) {
    const text = await response.text();
    return { status: response.status, body: text };
  }
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = null;
    }
  }
  return { status: response.status, body };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function mapRepo(value: unknown): RemoteRepo | null {
  const row = asRecord(value);
  if (!row) return null;
  const name = typeof row.name === "string" ? row.name : "";
  const fullName = typeof row.full_name === "string" ? row.full_name : "";
  const htmlUrl = typeof row.html_url === "string" ? row.html_url : "";
  if (!name || !fullName || !htmlUrl) return null;
  const owner = asRecord(row.owner);
  const topics = Array.isArray(row.topics)
    ? row.topics.filter((item): item is string => typeof item === "string")
    : [];
  return {
    id: typeof row.id === "number" ? row.id : 0,
    name,
    fullName,
    description: typeof row.description === "string" ? row.description : "",
    language: typeof row.language === "string" ? row.language : null,
    htmlUrl,
    homepage: typeof row.homepage === "string" ? row.homepage : "",
    defaultBranch: typeof row.default_branch === "string" ? row.default_branch : "main",
    openIssues: typeof row.open_issues_count === "number" ? row.open_issues_count : 0,
    pushedAt:
      typeof row.pushed_at === "string"
        ? row.pushed_at
        : typeof row.updated_at === "string"
          ? row.updated_at
          : new Date(0).toISOString(),
    visibility: typeof row.visibility === "string" ? row.visibility : owner ? "public" : "public",
    archived: row.archived === true,
    fork: row.fork === true,
    sizeKb: typeof row.size === "number" ? row.size : 0,
    topics,
  };
}

function githubError(status: number): string {
  if (status === 401) return "GitHub rejected the token. It was not saved.";
  if (status === 403 || status === 429) return "GitHub rate limit or permission blocked this. Try again shortly.";
  if (status === 404) return "GitHub could not find that user or repository.";
  return `GitHub returned ${status}.`;
}

async function listRepos(owner: string, token: string | null): Promise<{ owner: string; repos: RemoteRepo[] }> {
  let resolved = owner;
  if (token) {
    const me = await gh("/user", token);
    if (me.status >= 400) throw new Error(githubError(me.status));
    const login = asRecord(me.body)?.login;
    if (typeof login === "string" && login) resolved = login;
  }
  const repos: RemoteRepo[] = [];
  for (let page = 1; page <= 3; page += 1) {
    const path = token
      ? `/user/repos?per_page=100&sort=updated&page=${page}&affiliation=owner`
      : `/users/${encodeURIComponent(resolved)}/repos?per_page=100&sort=updated&type=owner&page=${page}`;
    const result = await gh(path, token);
    if (result.status >= 400) throw new Error(githubError(result.status));
    if (!Array.isArray(result.body)) throw new Error("Unexpected response from GitHub.");
    const mapped = result.body.map(mapRepo).filter((item): item is RemoteRepo => item !== null);
    const mine = token
      ? mapped.filter((item) => item.fullName.toLowerCase().startsWith(`${resolved.toLowerCase()}/`))
      : mapped;
    repos.push(...mine);
    if (result.body.length < 100) break;
  }
  repos.sort((a, b) => Date.parse(b.pushedAt) - Date.parse(a.pushedAt));
  return { owner: resolved, repos };
}

export const syncOwner = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const row = asRecord(input);
    if (!row) throw new Error("Invalid request.");
    const owner = cleanOwner(typeof row.owner === "string" ? row.owner : "");
    if (!owner) throw new Error("Enter a GitHub username.");
    return { owner, token: cleanToken(row.token) };
  })
  .handler(async ({ data }) => {
    try {
      const listed = await listRepos(data.owner, data.token);
      return {
        ok: true as const,
        owner: listed.owner,
        repos: listed.repos,
        mode: data.token ? ("authenticated" as const) : ("public" as const),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "GitHub sync failed.";
      return { ok: false as const, error: message, owner: data.owner, repos: [], mode: "public" as const };
    }
  });

export const fetchRepo = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const row = asRecord(input);
    if (!row) throw new Error("Invalid request.");
    const url = typeof row.url === "string" ? row.url.trim() : "";
    const match = url.match(/github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/i);
    const owner = cleanOwner(match?.[1] || (typeof row.owner === "string" ? row.owner : ""));
    const repo = cleanRepo((match?.[2] || (typeof row.repo === "string" ? row.repo : "")).replace(/\.git$/, ""));
    if (!owner || !repo) throw new Error("Use a GitHub repo URL or owner and name.");
    return { owner, repo, token: cleanToken(row.token) };
  })
  .handler(async ({ data }) => {
    try {
      const result = await gh(`/repos/${data.owner}/${data.repo}`, data.token);
      if (result.status >= 400) return { ok: false as const, error: githubError(result.status), repo: null };
      const repo = mapRepo(result.body);
      if (!repo) return { ok: false as const, error: "GitHub returned an unexpected repo.", repo: null };
      return { ok: true as const, error: null, repo };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not load that repo.";
      return { ok: false as const, error: message, repo: null };
    }
  });

async function loadSignals(owner: string, repo: string, branch: string, token: string | null): Promise<Signals> {
  const [readme, contents, issues, commits, languages] = await Promise.all([
    gh(`/repos/${owner}/${repo}/readme`, token, true),
    gh(`/repos/${owner}/${repo}/contents?ref=${encodeURIComponent(branch)}`, token),
    gh(`/repos/${owner}/${repo}/issues?state=open&per_page=8`, token),
    gh(`/repos/${owner}/${repo}/commits?per_page=6`, token),
    gh(`/repos/${owner}/${repo}/languages`, token),
  ]);

  const readmeExcerpt =
    readme.status < 400 && typeof readme.body === "string" ? readme.body.slice(0, 1800) : "";

  const files = Array.isArray(contents.body)
    ? contents.body
        .map((item) => {
          const row = asRecord(item);
          if (!row || typeof row.name !== "string") return "";
          return row.type === "dir" ? `${row.name}/` : row.name;
        })
        .filter(Boolean)
        .slice(0, 40)
    : [];

  const issueRows = Array.isArray(issues.body)
    ? issues.body
        .map((item) => {
          const row = asRecord(item);
          if (!row || row.pull_request) return null;
          if (typeof row.number !== "number" || typeof row.title !== "string") return null;
          return { number: row.number, title: row.title };
        })
        .filter((item): item is { number: number; title: string } => item !== null)
    : [];

  const commitRows = Array.isArray(commits.body)
    ? commits.body
        .map((item) => {
          const row = asRecord(item);
          const commit = asRecord(row?.commit);
          const message = typeof commit?.message === "string" ? commit.message.split("\n")[0] : "";
          const sha = typeof row?.sha === "string" ? row.sha.slice(0, 7) : "";
          const date =
            typeof asRecord(commit?.author)?.date === "string"
              ? (asRecord(commit?.author)?.date as string)
              : "";
          if (!sha || !message) return null;
          return { sha, message: message.slice(0, 140), date };
        })
        .filter((item): item is { sha: string; message: string; date: string } => item !== null)
    : [];

  const languageMap = asRecord(languages.body);
  const languageNames = languageMap ? Object.keys(languageMap).slice(0, 8) : [];

  return {
    files,
    languages: languageNames,
    issues: issueRows,
    commits: commitRows,
    readmeExcerpt,
  };
}

const ALLOWED_MODELS = new Set<string>(XAI_MODELS);

function pickModel(model: string): string {
  return ALLOWED_MODELS.has(model) ? model : "grok-4.5";
}

async function callGrok(model: string, system: string, user: string, maxTokens: number) {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    return { ok: false as const, text: "", error: "Grok is not available in this environment." };
  }
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: pickModel(model),
      temperature: 0.2,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(45000),
  });
  if (!response.ok) {
    return { ok: false as const, text: "", error: `Grok returned ${response.status}.` };
  }
  const body = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const text = body.choices?.[0]?.message?.content?.trim() ?? "";
  if (!text) return { ok: false as const, text: "", error: "Grok returned an empty answer." };
  return { ok: true as const, text, error: null };
}

function parseAudit(text: string): { summary: string; findings: Finding[]; suggestedTodos: string[] } {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) {
    return { summary: text.slice(0, 2000), findings: [], suggestedTodos: [] };
  }
  try {
    const parsed = JSON.parse(text.slice(start, end + 1)) as {
      summary?: unknown;
      findings?: unknown;
      todos?: unknown;
    };
    const findings = Array.isArray(parsed.findings)
      ? parsed.findings
          .map((item) => {
            const row = asRecord(item);
            if (!row || typeof row.title !== "string" || typeof row.fix !== "string") return null;
            const severity = row.severity === "now" || row.severity === "later" ? row.severity : "next";
            return {
              title: row.title.slice(0, 160),
              severity,
              fix: row.fix.slice(0, 600),
            } satisfies Finding;
          })
          .filter((item): item is Finding => item !== null)
          .slice(0, 6)
      : [];
    const suggestedTodos = Array.isArray(parsed.todos)
      ? parsed.todos.filter((item): item is string => typeof item === "string").map((item) => item.slice(0, 180)).slice(0, 8)
      : [];
    const summary = typeof parsed.summary === "string" ? parsed.summary.slice(0, 2000) : text.slice(0, 2000);
    return { summary, findings, suggestedTodos };
  } catch {
    return { summary: text.slice(0, 2000), findings: [], suggestedTodos: [] };
  }
}

export const auditRepo = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const row = asRecord(input);
    if (!row) throw new Error("Invalid request.");
    const owner = cleanOwner(typeof row.owner === "string" ? row.owner : "");
    const repo = cleanRepo(typeof row.repo === "string" ? row.repo : "");
    const branch = cleanRepo(typeof row.branch === "string" ? row.branch : "main") || "main";
    if (!owner || !repo) throw new Error("Missing repository.");
    const model = typeof row.model === "string" ? row.model : "grok-4.5";
    return { owner, repo, branch, model, token: cleanToken(row.token) };
  })
  .handler(async ({ data }) => {
    try {
      const meta = await gh(`/repos/${data.owner}/${data.repo}`, data.token);
      if (meta.status >= 400) {
        return { ok: false as const, error: githubError(meta.status), audit: null, signals: null };
      }
      const signals = await loadSignals(data.owner, data.repo, data.branch, data.token);
      const prompt = [
        `Repository ${data.owner}/${data.repo} branch ${data.branch}.`,
        "Audit the existing project so the owner can finish it. Do not propose a rewrite.",
        "Use only the evidence below. If a file is not listed, say you have not seen it.",
        "Return JSON only with keys summary, findings, todos.",
        'findings is an array of {title, severity: "now"|"next"|"later", fix}. Max 5.',
        "todos is an array of short imperative strings. Max 6.",
        "",
        `Root files: ${signals.files.join(", ") || "none"}`,
        `Languages: ${signals.languages.join(", ") || "unknown"}`,
        `Open issues: ${signals.issues.map((item) => `#${item.number} ${item.title}`).join(" | ") || "none"}`,
        `Recent commits: ${signals.commits.map((item) => `${item.sha} ${item.message}`).join(" | ") || "none"}`,
        `README:`,
        signals.readmeExcerpt || "(no README)",
      ].join("\n");
      const answer = await callGrok(
        data.model,
        "You are a staff engineer auditing a repository the owner already built. Be concrete, short, and honest about missing evidence. Never invent secrets or claim a deploy succeeded.",
        prompt,
        1400,
      );
      if (!answer.ok) {
        return { ok: false as const, error: answer.error, audit: null, signals };
      }
      const parsed = parseAudit(answer.text);
      return {
        ok: true as const,
        error: null,
        signals,
        audit: { ...parsed, at: new Date().toISOString() },
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Audit failed.";
      return { ok: false as const, error: message, audit: null, signals: null };
    }
  });

export const askRepo = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const row = asRecord(input);
    if (!row) throw new Error("Invalid request.");
    const purpose = row.purpose === "log" || row.purpose === "handoff" ? row.purpose : "chat";
    const prompt = typeof row.prompt === "string" ? row.prompt.trim().slice(0, 4000) : "";
    const context = typeof row.context === "string" ? row.context.slice(0, 8000) : "";
    const model = typeof row.model === "string" ? row.model : "grok-4.5";
    if (!prompt) throw new Error("Write a message first.");
    return { purpose, prompt, context, model };
  })
  .handler(async ({ data }) => {
    const system =
      data.purpose === "log"
        ? "You diagnose a developer error log or a described broken screen. Name the likely file, the cause, and the exact next edit. Do not invent files that the context does not support. If evidence is thin, say what to paste next. No secrets."
        : data.purpose === "handoff"
          ? "Rewrite the handoff so a different model can finish the existing repo without a conversation. Keep it factual. Do not add keys or claims that are not in the source."
          : "You are helping finish an existing GitHub repository. Answer with the next concrete edit. Do not suggest starting over. Do not repeat the whole context.";
    try {
      const answer = await callGrok(
        data.model,
        system,
        `Project context:\n${data.context}\n\nRequest:\n${data.prompt}`,
        data.purpose === "chat" ? 900 : 1200,
      );
      if (!answer.ok) return { ok: false as const, text: "", error: answer.error };
      return { ok: true as const, text: answer.text, error: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Grok request failed.";
      return { ok: false as const, text: "", error: message };
    }
  });

export const testGrok = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const row = asRecord(input);
    const model = typeof row?.model === "string" ? row.model : "grok-4.5";
    return { model };
  })
  .handler(async ({ data }) => {
    const started = Date.now();
    try {
      const answer = await callGrok(data.model, "Reply with the single word ready.", "ping", 16);
      return {
        ok: answer.ok,
        error: answer.error,
        ms: Date.now() - started,
        configured: Boolean(process.env.XAI_API_KEY),
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Test failed.";
      return { ok: false as const, error: message, ms: Date.now() - started, configured: Boolean(process.env.XAI_API_KEY) };
    }
  });

export const runtimeStatus = createServerFn({ method: "POST" })
  .validator(() => ({}))
  .handler(async () => ({
    xai: Boolean(process.env.XAI_API_KEY),
    database: Boolean(process.env.DATABASE_URL),
  }));

function safeHttps(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return null;
  }
  const ip = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (ip) {
    const a = Number(ip[1]);
    const b = Number(ip[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31)
    ) {
      return null;
    }
  }
  return url;
}

export const probeUrl = createServerFn({ method: "POST" })
  .validator((input: unknown) => {
    const row = asRecord(input);
    const url = typeof row?.url === "string" ? row.url : "";
    const parsed = safeHttps(url);
    if (!parsed) throw new Error("Enter a public https URL.");
    return { url: parsed.toString() };
  })
  .handler(async ({ data }) => {
    try {
      const response = await fetch(data.url, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
      });
      return { ok: true as const, status: response.status, error: null, url: data.url };
    } catch {
      return { ok: false as const, status: 0, error: "The URL did not answer.", url: data.url };
    }
  });
