import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { askRepo, auditRepo, fetchRepo, probeUrl } from "@/lib/hub-fns";
import { useHubStore } from "@/lib/hub-store";
import { ago, hostOf, isLive, projectContext } from "@/lib/repo";
import { apkPlan, buildHandoff, cloneCommands } from "@/lib/handoff";
import { getMemoryToken } from "@/lib/session-token";
import { SHIP_STEPS, type Project } from "@/lib/types";
import { Button, CopyBlock, Field, inputClass } from "./ui";
import { ProjectBrain } from "./project-brain";

const TABS = [
  ["overview", "Overview"],
  ["audit", "Audit"],
  ["finish", "Finish"],
  ["handoff", "Handoff"],
  ["ship", "Ship"],
  ["apk", "APK"],
  ["brain", "Brain"],
] as const;

type Tab = (typeof TABS)[number][0];

export function ProjectWorkspace({ slug }: { slug: string }) {
  const project = useHubStore((state) => state.projects.find((item) => item.slug === slug));
  const [tab, setTab] = useState<Tab>("overview");

  if (!project) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Link to="/projects" className="inline-flex min-h-11 items-center gap-2 text-sm">
          <ArrowLeft className="size-4" aria-hidden="true" />
          All repos
        </Link>
        <h1 className="mt-4 text-2xl font-semibold">This repo is not in the hub.</h1>
        <p className="mt-2 text-muted">Sync GitHub, or add it by URL from the repos page.</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8">
      <Link to="/projects" className="inline-flex min-h-11 items-center gap-2 text-sm text-muted">
        <ArrowLeft className="size-4" aria-hidden="true" />
        All repos
      </Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs text-muted">{project.fullName}</p>
          <h1 className="text-3xl font-semibold tracking-tight">{project.name}</h1>
        </div>
        <a
          href={project.htmlUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-2 border border-line px-3 text-sm"
        >
          GitHub
          <ExternalLink className="size-4" aria-hidden="true" />
        </a>
      </div>
      <div className="mt-4 flex gap-2 overflow-x-auto">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={
              tab === id
                ? "min-h-11 shrink-0 border-b-2 border-copper px-3 text-sm font-medium"
                : "min-h-11 shrink-0 border-b-2 border-transparent px-3 text-sm text-muted"
            }
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {tab === "overview" ? <Overview project={project} /> : null}
        {tab === "audit" ? <AuditPanel project={project} /> : null}
        {tab === "finish" ? <FinishPanel project={project} /> : null}
        {tab === "handoff" ? <HandoffPanel project={project} /> : null}
        {tab === "ship" ? <ShipPanel project={project} /> : null}
        {tab === "apk" ? <ApkPanel project={project} /> : null}
        {tab === "brain" ? <ProjectBrain project={project} /> : null}
      </div>
    </main>
  );
}

function Overview({ project }: { project: Project }) {
  const setStatus = useHubStore((state) => state.setStatus);
  const patchProject = useHubStore((state) => state.patchProject);
  return (
    <div className="grid gap-6">
      <p className="max-w-2xl text-base text-muted">
        {project.description || "GitHub has no description for this repository."}
      </p>
      {project.notes ? <p className="border-l-2 border-copper pl-4 text-sm">{project.notes}</p> : null}
      <dl className="grid grid-cols-2 gap-px bg-line md:grid-cols-4">
        <Meta label="Language" value={project.language || "Unknown"} />
        <Meta label="Pushed" value={project.pushedAt.slice(0, 10)} />
        <Meta label="Issues" value={String(project.openIssues)} />
        <Meta label="Branch" value={project.defaultBranch} />
        <Meta label="Visibility" value={project.visibility} />
        <Meta label="Size" value={`${project.sizeKb} KB`} />
        <Meta label="Homepage" value={hostOf(project.homepage) || "None"} />
        <Meta label="Fork" value={project.fork ? "Yes" : "No"} />
      </dl>
      <Field label="Working status">
        <select
          className={inputClass}
          value={project.status}
          onChange={(event) => setStatus(project.slug, event.target.value as Project["status"])}
        >
          <option value="inbox">Shelf</option>
          <option value="building">In progress</option>
          <option value="ready">Ready to ship</option>
          <option value="shipped">Shipped</option>
        </select>
      </Field>
      <Field label="Notes kept on this device">
        <textarea
          className={`${inputClass} min-h-28 py-3`}
          defaultValue={project.notes}
          onBlur={(event) => patchProject(project.slug, { notes: event.target.value })}
        />
      </Field>
      {isLive(project) ? (
        <p className="text-sm text-muted">
          Homepage on the repo: {project.homepage}. That is not the same as a verified production check.
          Use Ship to probe it.
        </p>
      ) : (
        <p className="text-sm text-muted">No homepage is set. This one still needs a deploy.</p>
      )}
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-paper px-3 py-3">
      <dt className="font-mono text-xs tracking-wide text-muted uppercase">{label}</dt>
      <dd className="mt-1 truncate text-sm">{value}</dd>
    </div>
  );
}

function AuditPanel({ project }: { project: Project }) {
  const setAudit = useHubStore((state) => state.setAudit);
  const setSignals = useHubStore((state) => state.setSignals);
  const model = useHubStore((state) => state.activeModel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    setBusy(true);
    setError("");
    const [owner, repo] = project.fullName.split("/");
    try {
      const result = await auditRepo({
        data: {
          owner: owner || "",
          repo: repo || project.name,
          branch: project.defaultBranch,
          model,
          token: getMemoryToken(),
        },
      });
      if (result.signals) setSignals(project.slug, result.signals);
      if (result.ok && result.audit) {
        setAudit(project.slug, result.audit, result.signals);
      } else if (!result.ok) {
        setError(result.error || "Audit failed.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Audit failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void run()} disabled={busy}>
          {busy ? "Reading the repo" : "Audit this repo"}
        </Button>
        <p className="text-sm text-muted">Loads the README, root files, issues, and recent commits, then asks Grok for fixes.</p>
      </div>
      {error ? <p className="text-sm text-copper-deep">{error}</p> : null}
      {project.signals ? (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <h2 className="text-sm font-semibold">Root</h2>
            <ul className="mt-2 space-y-1 font-mono text-xs text-muted">
              {project.signals.files.length ? (
                project.signals.files.map((file) => <li key={file}>{file}</li>)
              ) : (
                <li>No root listing.</li>
              )}
            </ul>
          </div>
          <div>
            <h2 className="text-sm font-semibold">Open issues</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {project.signals.issues.length ? (
                project.signals.issues.map((issue) => (
                  <li key={issue.number}>
                    <a className="underline" href={`${project.htmlUrl}/issues/${issue.number}`}>
                      #{issue.number} {issue.title}
                    </a>
                  </li>
                ))
              ) : (
                <li className="text-muted">No open issues in the latest read.</li>
              )}
            </ul>
            <h2 className="mt-4 text-sm font-semibold">Recent commits</h2>
            <ul className="mt-2 space-y-1 font-mono text-xs text-muted">
              {project.signals.commits.map((commit) => (
                <li key={commit.sha}>
                  {commit.sha} {commit.message}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted">Signals load when you run the audit. Nothing here is invented.</p>
      )}
      {project.audit ? (
        <div className="border-t border-line pt-4">
          <p className="font-mono text-xs text-muted">Audited {ago(project.audit.at)}</p>
          <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm leading-relaxed">{project.audit.summary}</p>
          <ul className="mt-4 grid gap-3">
            {project.audit.findings.map((finding) => (
              <li key={finding.title} className="border border-line p-4">
                <p className="font-mono text-xs tracking-wide text-copper-deep uppercase">{finding.severity}</p>
                <h3 className="mt-1 font-medium">{finding.title}</h3>
                <p className="mt-2 text-sm text-muted">{finding.fix}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function FinishPanel({ project }: { project: Project }) {
  const addTodo = useHubStore((state) => state.addTodo);
  const toggleTodo = useHubStore((state) => state.toggleTodo);
  const removeTodo = useHubStore((state) => state.removeTodo);
  const addSuggestedTodos = useHubStore((state) => state.addSuggestedTodos);
  const pushChat = useHubStore((state) => state.pushChat);
  const clearChat = useHubStore((state) => state.clearChat);
  const patchProject = useHubStore((state) => state.patchProject);
  const model = useHubStore((state) => state.activeModel);
  const [todo, setTodo] = useState("");
  const [prompt, setPrompt] = useState("");
  const [log, setLog] = useState("");
  const [busy, setBusy] = useState<"chat" | "fix" | null>(null);
  const [error, setError] = useState("");

  async function send(kind: "chat" | "fix") {
    const text = kind === "chat" ? prompt.trim() : log.trim();
    if (!text) return;
    setBusy(kind);
    setError("");
    if (kind === "chat") {
      pushChat(project.slug, { role: "user", content: text, at: new Date().toISOString() });
      setPrompt("");
    }
    try {
      const result = await askRepo({
        data: {
          purpose: kind === "chat" ? "chat" : "log",
          prompt: text,
          context: projectContext(project),
          model,
        },
      });
      if (!result.ok) {
        setError(result.error || "Grok did not answer.");
        return;
      }
      if (kind === "chat") {
        pushChat(project.slug, { role: "assistant", content: result.text, at: new Date().toISOString() });
      } else {
        patchProject(project.slug, {
          fix: { at: new Date().toISOString(), kind: "log", output: result.text },
        });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Request failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-8">
      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Todos</h2>
          {project.audit?.suggestedTodos.length ? (
            <Button
              variant="ghost"
              onClick={() => addSuggestedTodos(project.slug, project.audit?.suggestedTodos || [])}
            >
              Add audit todos
            </Button>
          ) : null}
        </div>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {project.todos.length ? (
            project.todos.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-2">
                <input
                  type="checkbox"
                  className="size-5"
                  checked={item.done}
                  onChange={() => toggleTodo(project.slug, item.id)}
                />
                <span className={item.done ? "flex-1 text-sm text-muted line-through" : "flex-1 text-sm"}>
                  {item.text}
                </span>
                <button type="button" className="min-h-11 px-2 text-sm text-muted" onClick={() => removeTodo(project.slug, item.id)}>
                  Remove
                </button>
              </li>
            ))
          ) : (
            <li className="py-3 text-sm text-muted">No todos yet. Run an audit or add one.</li>
          )}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const text = todo.trim();
            if (!text) return;
            addTodo(project.slug, text);
            setTodo("");
          }}
        >
          <input className={inputClass} value={todo} onChange={(event) => setTodo(event.target.value)} placeholder="Next concrete task" />
          <Button type="submit" variant="ghost">
            Add
          </Button>
        </form>
      </section>

      <section>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Project chat</h2>
          <Button variant="quiet" onClick={() => clearChat(project.slug)}>
            Clear
          </Button>
        </div>
        <p className="mt-1 text-sm text-muted">
          Grok sees the notes, todos, audit, and loaded files. It does not see private files unless you paste them. Model: {model}.
        </p>
        <div className="mt-3 grid max-h-96 gap-3 overflow-y-auto">
          {project.chat.length ? (
            project.chat.map((message, index) => (
              <article key={`${message.at}-${index}`} className={message.role === "user" ? "border border-line p-3" : "bg-paper-2 p-3"}>
                <p className="font-mono text-xs text-muted">{message.role === "user" ? "You" : "Grok"}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
              </article>
            ))
          ) : (
            <p className="text-sm text-muted">Ask what to finish next. Example: what is still blocking a Vercel deploy?</p>
          )}
        </div>
        <div className="mt-3 grid gap-2">
          <textarea
            className={`${inputClass} min-h-24 py-3`}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Ask about this repo"
          />
          <Button disabled={busy !== null || !prompt.trim()} onClick={() => void send("chat")}>
            {busy === "chat" ? "Thinking" : "Send"}
          </Button>
        </div>
      </section>

      <section>
        <h2 className="text-lg font-semibold">Fix from a log or a described screen</h2>
        <p className="mt-1 text-sm text-muted">
          Paste a terminal or deploy log, or describe the broken screen. Photo upload is not part of this app.
        </p>
        <textarea
          className={`${inputClass} mt-3 min-h-32 py-3 font-mono text-sm`}
          value={log}
          onChange={(event) => setLog(event.target.value)}
          placeholder="Paste the error"
        />
        <Button className="mt-2" variant="ghost" disabled={busy !== null || !log.trim()} onClick={() => void send("fix")}>
          {busy === "fix" ? "Reading" : "Find the cause"}
        </Button>
        {project.fix ? (
          <div className="mt-4 border border-line p-4">
            <p className="font-mono text-xs text-muted">{ago(project.fix.at)}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{project.fix.output}</p>
          </div>
        ) : null}
        {error ? <p className="mt-3 text-sm text-copper-deep">{error}</p> : null}
      </section>
    </div>
  );
}

function HandoffPanel({ project }: { project: Project }) {
  const patchProject = useHubStore((state) => state.patchProject);
  const model = useHubStore((state) => state.activeModel);
  const markdown = useMemo(() => buildHandoff(project), [project]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sharpened, setSharpened] = useState("");

  async function sharpen() {
    setBusy(true);
    setError("");
    try {
      const result = await askRepo({
        data: {
          purpose: "handoff",
          model,
          context: projectContext(project),
          prompt: markdown,
        },
      });
      if (!result.ok) {
        setError(result.error || "Could not sharpen the handoff.");
        return;
      }
      setSharpened(result.text);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sharpen the handoff.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <p className="max-w-2xl text-sm text-muted">
        Copy this into Cursor, Claude, Gemini, or ChatGPT. It carries state, masked key names, and the next steps. It does not carry secret values.
      </p>
      <Field label="Extra note included in the handoff">
        <textarea
          className={`${inputClass} min-h-20 py-3`}
          defaultValue={project.handoffExtra}
          onBlur={(event) => patchProject(project.slug, { handoffExtra: event.target.value })}
        />
      </Field>
      <CopyBlock text={markdown} label="Copy HANDOFF.md" />
      <Button variant="ghost" disabled={busy} onClick={() => void sharpen()}>
        {busy ? "Rewriting" : "Sharpen with Grok"}
      </Button>
      {error ? <p className="text-sm text-copper-deep">{error}</p> : null}
      {sharpened ? <CopyBlock text={sharpened} label="Copy sharpened handoff" /> : null}
    </div>
  );
}

function ShipPanel({ project }: { project: Project }) {
  const setShip = useHubStore((state) => state.setShip);
  const setFlag = useHubStore((state) => state.setFlag);
  const [target, setTarget] = useState<"vercel" | "cloudflare" | "fly">("vercel");
  const [url, setUrl] = useState(isLive(project) ? project.homepage : "");
  const [probe, setProbe] = useState("");
  const [busy, setBusy] = useState(false);
  const done = SHIP_STEPS.filter((step) => project.ship[step.id]).length;

  async function check() {
    setBusy(true);
    setProbe("");
    try {
      const result = await probeUrl({ data: { url } });
      setProbe(
        result.ok
          ? `${result.url} answered ${result.status}. Redirects are not followed.`
          : result.error || "No answer.",
      );
    } catch (cause) {
      setProbe(cause instanceof Error ? cause.message : "No answer.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted">
        {done} of {SHIP_STEPS.length} checked. Commands are for Termux. This page does not deploy by itself.
      </p>
      <ol className="grid gap-4">
        {SHIP_STEPS.map((step, index) => (
          <li key={step.id} className="border border-line p-4">
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 size-5"
                checked={Boolean(project.ship[step.id])}
                onChange={(event) => setShip(project.slug, step.id, event.target.checked)}
              />
              <span>
                <span className="font-medium">
                  {index + 1}. {step.label}
                </span>
                <span className="mt-1 block text-sm text-muted">{step.detail}</span>
              </span>
            </label>
            {step.id === "deploy" ? (
              <div className="mt-3 grid gap-3">
                <div className="flex flex-wrap gap-2">
                  {(["vercel", "cloudflare", "fly"] as const).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTarget(id)}
                      className={
                        target === id
                          ? "min-h-11 bg-ink px-3 text-sm text-paper"
                          : "min-h-11 border border-line px-3 text-sm"
                      }
                    >
                      {id}
                    </button>
                  ))}
                </div>
                <CopyBlock text={cloneCommands(project, target)} />
              </div>
            ) : null}
            {step.id === "verify" ? (
              <div className="mt-3 grid gap-2">
                <input className={inputClass} value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://" />
                <Button variant="ghost" disabled={busy} onClick={() => void check()}>
                  {busy ? "Checking" : "Probe URL"}
                </Button>
                {probe ? <p className="text-sm">{probe}</p> : null}
              </div>
            ) : null}
            {step.id === "release" ? (
              <div className="mt-3">
                <CopyBlock
                  text={`cd ~/myhub/projects/${project.name}\ngit status\n# stop if .env is staged\ngit tag v${project.apk.version}\ngit push origin HEAD\ngit push origin v${project.apk.version}`}
                />
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      <fieldset className="border border-line p-4">
        <legend className="px-1 text-sm font-medium">Optional integrations to mention</legend>
        <p className="mb-3 text-sm text-muted">Checking one does not connect an account. It only flags the handoff.</p>
        <div className="grid gap-2">
          {(
            [
              ["supabase", "Supabase"],
              ["cloudflare", "Cloudflare"],
              ["fly", "Fly.io"],
              ["forgejo", "Forgejo"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="size-5"
                checked={project.flags[key]}
                onChange={(event) => setFlag(project.slug, key, event.target.checked)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

function ApkPanel({ project }: { project: Project }) {
  const patchProject = useHubStore((state) => state.patchProject);
  const plan = apkPlan(project);
  return (
    <div className="grid gap-4">
      <p className="max-w-2xl text-sm text-muted">
        Capacitor or Bubblewrap plan for {project.name}. The signed APK is built in Termux or Android Studio. This screen does not take photos or file uploads.
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Package">
          <input
            className={inputClass}
            value={project.apk.packageName}
            onChange={(event) =>
              patchProject(project.slug, { apk: { ...project.apk, packageName: event.target.value } })
            }
          />
        </Field>
        <Field label="Version">
          <input
            className={inputClass}
            value={project.apk.version}
            onChange={(event) =>
              patchProject(project.slug, { apk: { ...project.apk, version: event.target.value } })
            }
          />
        </Field>
        <Field label="Target SDK">
          <select
            className={inputClass}
            value={project.apk.sdk}
            onChange={(event) => patchProject(project.slug, { apk: { ...project.apk, sdk: event.target.value } })}
          >
            <option value="34">34</option>
            <option value="35">35</option>
            <option value="36">36</option>
          </select>
        </Field>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
        <li>INTERNET is the usual permission. Do not add camera or storage unless the app already uses them.</li>
        <li>Confirm the web build does not depend on a file picker that only exists in a preview.</li>
        <li>Install with adb or by opening the APK on the phone.</li>
      </ul>
      <CopyBlock text={plan} label="Copy build plan" />
    </div>
  );
}

export function AddRepoForm() {
  const addRepo = useHubStore((state) => state.addRepo);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function add() {
    setBusy(true);
    setMessage("");
    try {
      const result = await fetchRepo({ data: { url, token: getMemoryToken() } });
      if (!result.ok || !result.repo) {
        setMessage(result.error || "Could not add that repo.");
        return;
      }
      addRepo(result.repo);
      setUrl("");
      setMessage(`Added ${result.repo.fullName}.`);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : "Could not add that repo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border border-line p-4">
      <Field label="Add a GitHub URL">
        <input
          className={inputClass}
          value={url}
          placeholder="https://github.com/owner/repo"
          onChange={(event) => setUrl(event.target.value)}
        />
      </Field>
      <Button className="mt-3" variant="ghost" disabled={busy || !url.trim()} onClick={() => void add()}>
        {busy ? "Looking up" : "Add repo"}
      </Button>
      {message ? <p className="mt-2 text-sm">{message}</p> : null}
    </div>
  );
}

