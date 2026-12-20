import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { RISK_TIERS } from "../lib/emo-core.mjs";
import { createEmoRun, listEmoRuns, listEmoEvents, runEmoRemoteR0 } from "../lib/emo-fns";

type EmoRun = {
  id: string;
  task: string;
  target: string;
  risk: "R0" | "R1" | "R2" | "R3";
  criteria: string[];
  budgets: { minutes: number; toolCalls: number; retries: number };
  status: string;
  createdAt: string;
};

function mapRun(row: Record<string, unknown>): EmoRun {
  const risk = ["R0", "R1", "R2", "R3"].includes(String(row.risk))
    ? (String(row.risk) as EmoRun["risk"])
    : "R0";
  return {
    id: String(row.id ?? ""),
    task: String(row.task ?? ""),
    target: String(row.target ?? ""),
    risk,
    criteria: Array.isArray(row.criteria)
      ? row.criteria.filter((item): item is string => typeof item === "string")
      : [],
    budgets:
      row.budgets && typeof row.budgets === "object"
        ? {
            minutes: Number((row.budgets as Record<string, unknown>).minutes ?? 10),
            toolCalls: Number((row.budgets as Record<string, unknown>).toolCalls ?? 20),
            retries: Number((row.budgets as Record<string, unknown>).retries ?? 2),
          }
        : { minutes: 10, toolCalls: 20, retries: 2 },
    status: String(row.status ?? "planned"),
    createdAt: String(row.created_at ?? row.createdAt ?? ""),
  };
}

export const Route = createFileRoute("/emo")({
  component: EmoPage,
});

export default function EmoPage() {
  const [task, setTask] = useState("");
  const [target, setTarget] = useState("myhub-pro");
  const [risk, setRisk] = useState<"R0" | "R1" | "R2" | "R3">("R0");
  const [criteria, setCriteria] = useState("Tests pass\nBuild succeeds");
  const [minutes, setMinutes] = useState("10");
  const [toolCalls, setToolCalls] = useState("20");
  const [retries, setRetries] = useState("2");
  const [plans, setPlans] = useState<EmoRun[]>([]);
  const [message, setMessage] = useState("Loading saved plans...");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [events, setEvents] = useState<Record<string, unknown>[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsMessage, setEventsMessage] = useState("");
  const [remoteBusyId, setRemoteBusyId] = useState("");
  const [remoteResult, setRemoteResult] = useState<{ model?: string; text?: string } | null>(null);
  const [remoteError, setRemoteError] = useState("");

  async function runRemote(plan: EmoRun) {
    if (plan.risk !== "R0" || remoteBusyId) return;
    setRemoteBusyId(plan.id);
    setRemoteResult(null);
    setRemoteError("");
    try {
      const result = await runEmoRemoteR0({ data: { runId: plan.id } });
      setRemoteResult(result as { model?: string; text?: string });
      await refreshPlans();
      await inspectRun(plan.id);
    } catch (error) {
      setRemoteError(error instanceof Error ? error.message : "Remote analysis failed.");
    } finally {
      setRemoteBusyId("");
    }
  }

  async function refreshPlans() {
    setLoading(true);
    try {
      const rows = await listEmoRuns();
      setPlans(rows.map((row) => mapRun(row as Record<string, unknown>)));
      setMessage("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load saved plans.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshPlans();
  }, []);

  async function inspectRun(runId: string) {
    setSelectedRunId(runId);
    setEvents([]);
    setEventsLoading(true);
    setEventsMessage("");
    try {
      const rows = await listEmoEvents({ data: { runId } });
      setEvents(rows as Record<string, unknown>[]);
      if (rows.length === 0) setEventsMessage("No events recorded for this run yet.");
    } catch (error) {
      setEventsMessage(error instanceof Error ? error.message : "Could not load run history.");
    } finally {
      setEventsLoading(false);
    }
  }

  async function createPlan(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage("");

    try {
      await createEmoRun({
        data: {
          task,
          target,
          risk,
          criteria,
          budgets: {
            minutes: Number(minutes),
            toolCalls: Number(toolCalls),
            retries: Number(retries),
          },
        },
      });
      await refreshPlans();
      setMessage("Plan saved to the database. No commands were executed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save plan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <header className="space-y-2">
        <div className="text-sm font-semibold text-ink">
          EMO · Agent Execution · Governance · Isolation · Supervision
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-ink">Execution control</h1>
        <p className="text-sm text-muted">
          Define work, acceptance criteria, risk and budgets before execution.
        </p>
      </header>

      <section className="space-y-2 rounded-2xl border border-line bg-paper p-5">
        <h2 className="text-lg font-semibold text-ink">Emo · Remote AI Gateway · R0</h2>
        <p className="text-sm text-muted">
          Runs on MyHub's server. No localhost engine or pairing token. R0 provides read-only
          analysis of the plan; repository access and code execution are not connected.
        </p>
        {remoteError && <p role="alert" className="text-sm text-red-600">{remoteError}</p>}
      </section>

      <section className="rounded-2xl border border-line bg-paper p-5">
        <h2 className="mb-4 text-lg font-semibold text-ink">New run plan</h2>
        <form onSubmit={createPlan} className="space-y-4">
          <label className="block space-y-1 text-sm font-medium text-ink">
            Task
            <textarea
              required
              minLength={8}
              value={task}
              onChange={(e) => setTask(e.target.value)}
              className="min-h-24 w-full rounded-xl border border-line bg-paper p-3"
              placeholder="Describe the work..."
            />
          </label>

          <label className="block space-y-1 text-sm font-medium text-ink">
            Project / agent target
            <input
              required
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper p-3"
            />
          </label>

          <label className="block space-y-1 text-sm font-medium text-ink">
            Risk tier
            <select
              value={risk}
              onChange={(e) => setRisk(e.target.value as "R0" | "R1" | "R2" | "R3")}
              className="w-full rounded-xl border border-line bg-paper p-3"
            >
              {RISK_TIERS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-sm font-medium text-ink">
            Acceptance criteria (one per line)
            <textarea
              required
              value={criteria}
              onChange={(e) => setCriteria(e.target.value)}
              className="min-h-28 w-full rounded-xl border border-line bg-paper p-3"
            />
          </label>

          <div className="grid grid-cols-3 gap-3">
            <label className="text-sm text-ink">
              Minutes
              <input
                type="number"
                min="1"
                max="10000"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-line bg-paper p-2"
              />
            </label>
            <label className="text-sm text-ink">
              Tool calls
              <input
                type="number"
                min="1"
                max="10000"
                value={toolCalls}
                onChange={(e) => setToolCalls(e.target.value)}
                className="mt-1 w-full rounded-lg border border-line bg-paper p-2"
              />
            </label>
            <label className="text-sm text-ink">
              Retries
              <input
                type="number"
                min="1"
                max="10000"
                value={retries}
                onChange={(e) => setRetries(e.target.value)}
                className="mt-1 w-full rounded-lg border border-line bg-paper p-2"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving || loading}
            className="w-full rounded-xl bg-ink px-4 py-3 font-semibold text-paper"
          >
            {saving ? "Saving..." : "Create execution plan"}
          </button>
          {message && (
            <p role="status" className="text-sm text-ink">
              {message}
            </p>
          )}
        </form>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink">Recent plans</h2>
          <span className="text-sm text-muted">{plans.length} / 25</span>
        </div>
        {loading ? (
          <p className="rounded-xl border border-line p-5 text-sm text-muted">
            Loading saved plans...
          </p>
        ) : plans.length === 0 ? (
          <p className="rounded-xl border border-line p-5 text-sm text-muted">
            No execution plans yet.
          </p>
        ) : (
          plans.map((plan) => (
            <article key={plan.id} className="space-y-2 rounded-xl border border-line bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="text-ink">{plan.task}</strong>
                <span className="rounded-lg border border-line px-2 py-1 text-xs text-ink">
                  {plan.risk} · {plan.status}
                </span>
              </div>
              <p className="text-xs text-muted">
                {plan.target} · {new Date(plan.createdAt).toLocaleString()}
              </p>
              <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
                {plan.criteria.map((item: string, i: number) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void inspectRun(plan.id)}
                  className="rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink"
                >
                  {selectedRunId === plan.id ? "Refresh history" : "Inspect run history"}
                </button>
                <button
                  type="button"
                  onClick={() => void runRemote(plan)}
                  disabled={Boolean(remoteBusyId) || plan.risk !== "R0"}
                  className="rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-paper disabled:opacity-40"
                >
                  {remoteBusyId === plan.id ? "Analyzing..." : "Run remote R0 analysis"}
                </button>
              </div>
            </article>
          ))
        )}
      </section>

      {remoteResult && (
        <section className="space-y-3 rounded-2xl border border-line bg-paper p-5">
          <h2 className="text-lg font-semibold text-ink">Remote Emo analysis</h2>
          <p className="text-xs text-muted">Model: {remoteResult.model ?? "AI Gateway"}</p>
          <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-line p-3 text-sm text-ink">
            {remoteResult.text ?? "No analysis returned."}
          </pre>
        </section>
      )}

      {selectedRunId && (
        <section className="space-y-3 rounded-2xl border border-line bg-paper p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-ink">Run event history</h2>
            <span className="text-xs text-muted">{selectedRunId}</span>
          </div>
          {eventsLoading ? (
            <p className="text-sm text-muted">Loading event history...</p>
          ) : eventsMessage ? (
            <p role="status" className="text-sm text-muted">
              {eventsMessage}
            </p>
          ) : (
            <ol className="space-y-3">
              {events.map((event, index) => (
                <li key={String(event.id ?? index)} className="rounded-lg border border-line p-3">
                  <div className="font-medium text-ink">
                    {String(event.event_type ?? "Unknown event")}
                  </div>
                  <div className="text-xs text-muted">
                    {event.created_at
                      ? new Date(String(event.created_at)).toLocaleString()
                      : "Time unavailable"}
                  </div>
                  <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words text-xs text-muted">
                    {JSON.stringify(event.payload ?? {}, null, 2)}
                  </pre>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      <aside className="rounded-xl border border-line p-4 text-sm text-muted">
        R0 is active: remote read-only plan analysis. No repository or shell access is enabled. R1 proposed
        file changes, R2 external changes, and R3 production or irreversible actions remain disabled
        until their approval and rollback controls are implemented.
      </aside>
    </main>
  );
}
