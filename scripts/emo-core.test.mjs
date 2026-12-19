import test from "node:test";
import assert from "node:assert/strict";
import { createRunPlan, RISK_TIERS } from "../src/lib/emo-core.mjs";

test("defines all four risk tiers", () => {
  assert.deepEqual(RISK_TIERS, ["R0", "R1", "R2", "R3"]);
});

test("creates a valid run plan", () => {
  const plan = createRunPlan({
    task: "Build the emo execution core",
    target: "myhub-pro",
    risk: "R1",
    criteria: "Tests pass\nBuild succeeds"
  });
  assert.equal(plan.status, "planned");
  assert.equal(plan.criteria.length, 2);
  assert.equal(plan.budgets.minutes, 10);
});

test("rejects vague tasks", () => {
  assert.throws(() => createRunPlan({ task: "bad" }));
});

test("rejects missing target", () => {
  assert.throws(() => createRunPlan({
    task: "Build execution core",
    criteria: "Tests pass"
  }));
});

test("rejects missing acceptance criteria", () => {
  assert.throws(() => createRunPlan({
    task: "Build execution core",
    target: "myhub"
  }));
});

test("rejects invalid risk tier", () => {
  assert.throws(() => createRunPlan({
    task: "Build execution core",
    target: "myhub",
    risk: "R9",
    criteria: "Tests pass"
  }));
});

test("rejects invalid budgets", () => {
  assert.throws(() => createRunPlan({
    task: "Build execution core",
    target: "myhub",
    criteria: "Tests pass",
    budgets: { minutes: 0 }
  }));
});
