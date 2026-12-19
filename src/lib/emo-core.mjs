export const RISK_TIERS = Object.freeze(["R0", "R1", "R2", "R3"]);

/**
 * @param {{
 *   task?: string,
 *   target?: string,
 *   risk?: "R0"|"R1"|"R2"|"R3",
 *   criteria?: string,
 *   budgets?: {minutes?: number, toolCalls?: number, retries?: number}
 * }} input
 */
export function createRunPlan(input = {}) {
  const task = String(input.task || "").trim();
  const target = String(input.target || "").trim();
  const risk = String(input.risk || "R0");
  const criteria = String(input.criteria || "")
    .split("\n")
    .map(x => x.trim())
    .filter(Boolean);

  if (task.length < 8) throw new Error("Task must be at least 8 characters.");
  if (!target) throw new Error("A target is required.");
  if (!RISK_TIERS.includes(risk)) throw new Error("Invalid risk tier.");
  if (!criteria.length) throw new Error("At least one acceptance criterion is required.");

  /** @type {{minutes:number, toolCalls:number, retries:number}} */
  const budgets = { minutes: 10, toolCalls: 10, retries: 10 };
  const budgetKeys = /** @type {const} */ (["minutes", "toolCalls", "retries"]);
  for (const key of budgetKeys) {
    const value = Number(input.budgets?.[key] ?? 10);
    if (!Number.isInteger(value) || value < 1 || value > 10000) {
      throw new Error(`Invalid ${key} budget.`);
    }
    budgets[key] = value;
  }

  return Object.freeze({
    id: `emo_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    task,
    target,
    risk,
    criteria: Object.freeze(criteria),
    budgets: Object.freeze(budgets),
    status: "planned",
    createdAt: new Date().toISOString()
  });
}
