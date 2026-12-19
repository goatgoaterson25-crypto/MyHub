import test from "node:test";
import assert from "node:assert/strict";
import { createEngineConnection, TOKEN_STORAGE_KEY } from "../src/lib/emo-engine-client.mjs";

const TOKEN = "t".repeat(64);
const noSleep = async () => {};

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    has: (k) => map.has(k),
  };
}

function json(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

/** Fake engine: health always ok; status ok only for TOKEN. Records every call. */
function fakeEngine({ down = 0 } = {}) {
  const calls = [];
  let remainingDown = down;
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    if (remainingDown > 0) {
      remainingDown--;
      throw new TypeError("Failed to fetch");
    }
    if (url.endsWith("/api/health")) return json(200, { reachable: true });
    if (url.endsWith("/api/status")) {
      return init.headers?.Authorization === `Bearer ${TOKEN}`
        ? json(200, { engine: "MyHub Emo OpenRouter Engine", node: "v22" })
        : json(401, { error: "Pairing token rejected." });
    }
    throw new Error(`unexpected ${url}`);
  };
  return { fetchImpl, calls };
}

const plan = (risk = "R0") => ({
  task: "inspect the project",
  target: "myhub-pro",
  risk,
  criteria: ["x"],
  budgets: { minutes: 5, toolCalls: 5 },
});

test("restore() reconnects a saved token on mount and persists it", async () => {
  const { fetchImpl } = fakeEngine();
  const storage = memoryStorage({ [TOKEN_STORAGE_KEY]: TOKEN });
  const engine = createEngineConnection({ fetchImpl, storage, sleep: noSleep });
  await engine.restore();
  assert.equal(engine.getState().status, "connected");
  assert.equal(storage.getItem(TOKEN_STORAGE_KEY), TOKEN);
});

test("NAVIGATION: remounting /emo while connected keeps state and makes no network calls", async () => {
  const { fetchImpl, calls } = fakeEngine();
  const engine = createEngineConnection({
    fetchImpl,
    storage: memoryStorage({ [TOKEN_STORAGE_KEY]: TOKEN }),
    sleep: noSleep,
  });
  await engine.restore();
  const before = calls.length;
  const seen = [];
  const unsubscribe = engine.subscribe(() => seen.push(engine.getState().status));
  unsubscribe(); // leave the page (component unmounts)
  const remount = engine.restore(); // come back (component mounts again)
  assert.equal(engine.getState().status, "connected", "must not flash Not connected / Connecting");
  await remount;
  assert.equal(calls.length, before, "no extra requests");
  assert.deepEqual(seen, []);
});

test("DISCONNECT during an in-flight connect cannot resurrect the token", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const storage = memoryStorage();
  const fetchImpl = async (url) => {
    if (url.endsWith("/api/health")) {
      await gate;
      return json(200, {});
    }
    return json(200, { engine: "e", node: "n" });
  };
  const engine = createEngineConnection({ fetchImpl, storage, sleep: noSleep });
  const pending = engine.connect(TOKEN);
  engine.disconnect();
  release();
  await pending;
  assert.equal(storage.has(TOKEN_STORAGE_KEY), false);
  assert.equal(engine.getState().status, "idle");
  assert.equal(engine.getState().token, "");
});

test("concurrent connects for the same token share one request chain", async () => {
  const { fetchImpl, calls } = fakeEngine();
  const engine = createEngineConnection({ fetchImpl, storage: memoryStorage(), sleep: noSleep });
  await Promise.all([engine.connect(TOKEN), engine.connect(TOKEN), engine.connect(TOKEN)]);
  assert.equal(calls.filter((c) => c.url.endsWith("/api/health")).length, 1);
});

test("transient network failures are retried on restore; a rejected token is not", async () => {
  const flaky = fakeEngine({ down: 2 });
  const a = createEngineConnection({
    fetchImpl: flaky.fetchImpl,
    storage: memoryStorage({ [TOKEN_STORAGE_KEY]: TOKEN }),
    sleep: noSleep,
  });
  await a.restore();
  assert.equal(a.getState().status, "connected");

  const rejected = fakeEngine();
  const b = createEngineConnection({
    fetchImpl: rejected.fetchImpl,
    storage: memoryStorage({ [TOKEN_STORAGE_KEY]: "w".repeat(64) }),
    sleep: noSleep,
  });
  await b.restore();
  assert.equal(b.getState().status, "failed");
  assert.equal(b.getState().authFailed, true);
  assert.equal(
    rejected.calls.filter((c) => c.url.endsWith("/api/status")).length,
    1,
    "401 is not retried",
  );
  const n = rejected.calls.length;
  await b.restore(); // navigating back must not hammer the engine with a known-bad token
  assert.equal(rejected.calls.length, n);
});

test("an explicit Connect click does not retry in the background", async () => {
  const down = fakeEngine({ down: 99 });
  const engine = createEngineConnection({
    fetchImpl: down.fetchImpl,
    storage: memoryStorage(),
    sleep: noSleep,
  });
  await engine.connect(TOKEN);
  assert.equal(engine.getState().status, "failed");
  assert.equal(down.calls.length, 1);
});

test("NAVIGATION: an inspection finishing after the page unmounted is kept for the next mount", async () => {
  let finish, runSignal;
  const fetchImpl = async (url, init) => {
    if (url.endsWith("/api/health")) return json(200, {});
    if (url.endsWith("/api/status")) return json(200, { engine: "e", node: "n" });
    runSignal = init.signal;
    await new Promise((r) => (finish = r));
    return json(200, { status: "completed", text: "report", steps: 2 });
  };
  const engine = createEngineConnection({ fetchImpl, storage: memoryStorage(), sleep: noSleep });
  await engine.connect(TOKEN);
  const unsubscribe = engine.subscribe(() => {});
  const running = engine.run(plan());
  assert.equal(engine.getState().run.busy, true);
  unsubscribe(); // user navigates away: the component unmounts
  assert.equal(runSignal.aborted, false, "leaving the page must not abort the inspection");
  finish();
  await running;
  assert.equal(engine.getState().run.busy, false);
  assert.equal(engine.getState().run.result.text, "report");
});

test("disconnect() aborts an in-flight inspection and discards its result", async () => {
  let signal;
  const fetchImpl = async (url, init) => {
    if (url.endsWith("/api/health")) return json(200, {});
    if (url.endsWith("/api/status")) return json(200, { engine: "e", node: "n" });
    signal = init.signal;
    await new Promise((_, reject) =>
      init.signal.addEventListener("abort", () =>
        reject(new DOMException("aborted", "AbortError")),
      ),
    );
  };
  const engine = createEngineConnection({ fetchImpl, storage: memoryStorage(), sleep: noSleep });
  await engine.connect(TOKEN);
  const running = engine.run(plan());
  engine.disconnect();
  await running;
  assert.equal(signal.aborted, true);
  assert.equal(engine.getState().run.result, null);
  assert.equal(engine.getState().run.error, "");
});

test("R0 only: R1–R3 plans never reach the network and the request always carries permission R0", async () => {
  const { fetchImpl, calls } = fakeEngine();
  const engine = createEngineConnection({ fetchImpl, storage: memoryStorage(), sleep: noSleep });
  await engine.connect(TOKEN);
  const n = calls.length;
  for (const risk of ["R1", "R2", "R3"]) {
    await engine.run(plan(risk));
    assert.match(engine.getState().run.error, /Only R0/);
  }
  assert.equal(calls.length, n);
  const okFetch = async (url, init) =>
    url.endsWith("/api/emo/run")
      ? (calls.push({ url, init }), json(200, { status: "completed" }))
      : fetchImpl(url, init);
  const e2 = createEngineConnection({
    fetchImpl: okFetch,
    storage: memoryStorage(),
    sleep: noSleep,
  });
  await e2.connect(TOKEN);
  await e2.run(plan("R0"));
  const sent = JSON.parse(calls.at(-1).init.body);
  assert.equal(sent.permission, "R0");
  assert.equal(calls.at(-1).url, "http://127.0.0.1:48000/api/emo/run");
});

test("never talks to port 47831 and never puts the token in a message", async () => {
  const { fetchImpl, calls } = fakeEngine();
  const engine = createEngineConnection({ fetchImpl, storage: memoryStorage(), sleep: noSleep });
  await engine.connect("w".repeat(64));
  const s = engine.getState();
  assert.equal(
    calls.some((c) => c.url.includes("47831")),
    false,
  );
  assert.equal(s.error.includes("w".repeat(64)), false);
  assert.equal(s.detail.includes("w".repeat(64)), false);
});
