import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "./auth/middleware";
import { createRunPlan } from "./emo-core.mjs";

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

type JsonRecord = { [key: string]: JsonValue };

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid request.");
  }
  return value as Record<string, unknown>;
}

export const createEmoRun = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = record(input);
    const budgets = row.budgets ? record(row.budgets) : {};
    return {
      task: typeof row.task === "string" ? row.task : "",
      target: typeof row.target === "string" ? row.target : "",
      risk: typeof row.risk === "string" ? row.risk as "R0"|"R1"|"R2"|"R3" : "R0",
      criteria: typeof row.criteria === "string" ? row.criteria : "",
      budgets: {
        minutes: Number(budgets.minutes ?? 10),
        toolCalls: Number(budgets.toolCalls ?? 10),
        retries: Number(budgets.retries ?? 10),
      },
    };
  })
  .handler(async ({ data, context }) => {
    const plan = createRunPlan(data);
    const { getSql } = await import("./db");
    const sql = await getSql();

    const rows = await sql.query<{ run: Record<string, unknown> }>(
      `WITH inserted_run AS (
        INSERT INTO emo_runs
          (id, owner_id, task, target, risk, criteria, budgets)
        VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)
        RETURNING *
      ),
      inserted_event AS (
        INSERT INTO emo_events
          (id, run_id, owner_id, event_type, payload, idempotency_key)
        SELECT $8, id, owner_id, 'run.created',
          jsonb_build_object('risk', risk), $9
        FROM inserted_run
        RETURNING id
      )
      SELECT to_jsonb(r) AS run
      FROM inserted_run r CROSS JOIN inserted_event`,
      [
        plan.id, context.userId, plan.task, plan.target, plan.risk,
        JSON.stringify(plan.criteria), JSON.stringify(plan.budgets),
        `${plan.id}:created`, `${plan.id}:created`,
      ],
    );

    if (!rows[0]) throw new Error("Run creation failed.");
    return rows[0].run as unknown as JsonRecord;
  });

export const listEmoRuns = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { getSql } = await import("./db");
    const sql = await getSql();
    return sql.query(
      `SELECT id, task, target, risk, criteria, budgets,
              status, created_at, updated_at
       FROM emo_runs
       WHERE owner_id = $1
       ORDER BY created_at DESC
       LIMIT 25`,
      [context.userId],
    ) as unknown as Promise<JsonRecord[]>;
  });

export const listEmoEvents = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = record(input);
    const runId = typeof row.runId === "string" ? row.runId.trim() : "";
    if (!/^emo_[A-Za-z0-9_-]{8,100}$/.test(runId)) {
      throw new Error("Invalid run id.");
    }
    return { runId };
  })
  .handler(async ({ data, context }) => {
    const { getSql } = await import("./db");
    const sql = await getSql();
    return sql.query(
      `SELECT e.id, e.event_type, e.payload, e.created_at
       FROM emo_events e
       INNER JOIN emo_runs r
         ON r.id = e.run_id AND r.owner_id = e.owner_id
       WHERE e.run_id = $1 AND e.owner_id = $2
       ORDER BY e.created_at ASC`,
      [data.runId, context.userId],
    ) as unknown as Promise<JsonRecord[]>;
  });


export const runEmoRemoteR0 = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => {
    const row = record(input);
    const runId = typeof row.runId === "string" ? row.runId.trim() : "";
    if (!/^emo_[A-Za-z0-9_-]{8,100}$/.test(runId)) {
      throw new Error("Invalid run id.");
    }
    return { runId };
  })
  .handler(async ({ data, context }) => {
    const key = process.env.AI_GATEWAY_API_KEY?.trim();
    if (!key) throw new Error("AI Gateway is not configured on the server.");
    const { getSql } = await import("./db");
    const sql = await getSql();
    const rows = await sql.query<Record<string, unknown>>(
      "SELECT id, task, target, risk, criteria, budgets FROM emo_runs WHERE id=$1 AND owner_id=$2",
      [data.runId, context.userId],
    );
    const run = rows[0];
    if (!run) throw new Error("Run not found.");
    if (run.risk !== "R0") throw new Error("Only R0 read-only analysis is enabled.");
    const criteria = Array.isArray(run.criteria) ? run.criteria : [];
    await sql.query(
      "UPDATE emo_runs SET status='running', updated_at=now() WHERE id=$1 AND owner_id=$2",
      [data.runId, context.userId],
    );
    const event = async (type: string, payload: Record<string, unknown>) =>
      sql.query(
        "INSERT INTO emo_events (id,run_id,owner_id,event_type,payload,idempotency_key) VALUES ($1,$2,$3,$4,$5::jsonb,$6)",
        [crypto.randomUUID(), data.runId, context.userId, type,
         JSON.stringify(payload), `${data.runId}:${type}:${crypto.randomUUID()}`],
      );
    try {
      await event("remote.started", { provider: "vercel-ai-gateway", model: "openai/gpt-6-sol" });
      const response = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          model: "openai/gpt-6-sol",
          max_tokens: 1600,
          messages: [
            { role: "system", content: "You are Emo in R0 read-only analysis mode. Analyze only the task and acceptance criteria supplied. You have no repository, filesystem, browser, or tool access. Never claim to have inspected or changed code. Give a concise assessment, risks, and verifiable next steps. Do not propose executing commands or making changes." },
            { role: "user", content: `Target: ${String(run.target)}\nTask: ${String(run.task)}\nAcceptance criteria:\n${criteria.map(String).join("\n")}` },
          ],
        }),
      });
      if (!response.ok) throw new Error(`AI Gateway returned HTTP ${response.status}.`);
      const body = await response.json() as {
        choices?: Array<{ message?: { content?: string } }>;
        model?: string;
        usage?: unknown;
      };
      const result = body.choices?.[0]?.message?.content;
      if (typeof result !== "string" || !result.trim()) throw new Error("AI Gateway returned no analysis.");
      const output = { model: body.model ?? "openai/gpt-6-sol", text: result, usage: body.usage ?? null };
      await sql.query(
        "UPDATE emo_runs SET status='completed', updated_at=now() WHERE id=$1 AND owner_id=$2",
        [data.runId, context.userId],
      );
      await event("remote.completed", output);
      return output as unknown as JsonRecord;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Remote analysis failed.";
      await sql.query(
        "UPDATE emo_runs SET status='failed', updated_at=now() WHERE id=$1 AND owner_id=$2",
        [data.runId, context.userId],
      );
      await event("remote.failed", { message });
      throw new Error(message);
    }
  });
