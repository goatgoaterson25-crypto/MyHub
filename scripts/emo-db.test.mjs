import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { PGlite } from "@electric-sql/pglite";

async function setup() {
  const db = new PGlite();
  await db.exec(fs.readFileSync("migrations/0001_emo.sql", "utf8"));
  return db;
}

test("emo migration creates runs and append-only events", async () => {
  const db = await setup();
  try {
    await db.query(
      `INSERT INTO emo_runs
       (id,owner_id,task,target,risk,criteria,budgets)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)`,
      ["emo_test_12345678","owner-a","Test execution plan","myhub-pro","R0",
       '["Tests pass"]','{"minutes":5,"toolCalls":5,"retries":1}']
    );
    await db.query(
      `INSERT INTO emo_events
       (id,run_id,owner_id,event_type,payload,idempotency_key)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6)`,
      ["event-test","emo_test_12345678","owner-a","run.created",'{}',"test-key"]
    );

    assert.equal((await db.query(
      "SELECT id FROM emo_runs WHERE owner_id=$1", ["owner-a"]
    )).rows.length, 1);
    assert.equal((await db.query(
      "SELECT id FROM emo_runs WHERE owner_id=$1", ["owner-b"]
    )).rows.length, 0);

    await assert.rejects(
      db.query("UPDATE emo_events SET event_type='changed' WHERE id='event-test'")
    );
    await assert.rejects(
      db.query("DELETE FROM emo_events WHERE id='event-test'")
    );
  } finally {
    await db.close();
  }
});

test("emo rejects invalid risk tiers and empty criteria", async () => {
  const db = await setup();
  try {
    for (const [risk, criteria] of [["R9",'["Tests pass"]'],["R0","[]"]]) {
      await assert.rejects(db.query(
        `INSERT INTO emo_runs
         (id,owner_id,task,target,risk,criteria,budgets)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb)`,
        [`emo_invalid_${risk}_${criteria.length}`,"owner-a","Test invalid plan","myhub-pro",
         risk,criteria,'{"minutes":5}']
      ));
    }
  } finally {
    await db.close();
  }
});
