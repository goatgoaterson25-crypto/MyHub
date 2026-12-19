import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ENGINE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "myhub-local-engine-openrouter.mjs",
);
const RESERVED = new Set([47831, 48000]); // original engine + live Emo engine: tests must never bind these

async function freePort() {
  for (;;) {
    const port = await new Promise((resolve) => {
      const s = net.createServer().listen(0, "127.0.0.1", () => {
        const { port } = s.address();
        s.close(() => resolve(port));
      });
    });
    if (!RESERVED.has(port)) return port;
  }
}

test("agent: aborting the signal cancels the in-flight OpenRouter request promptly", async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), "emo-cancel-home-"));
  const prevHome = process.env.HOME,
    prevKey = process.env.OPENROUTER_API_KEY,
    prevFetch = globalThis.fetch;
  try {
    await mkdir(path.join(home, "proj"));
    process.env.HOME = home;
    process.env.OPENROUTER_API_KEY = "test-key-not-real";
    let seenSignal;
    globalThis.fetch = (_url, init) =>
      new Promise((_, reject) => {
        seenSignal = init.signal;
        init.signal.addEventListener("abort", () => reject(init.signal.reason));
      });
    const { runEmoAgent } = await import("./emo-agent.mjs");
    const controller = new AbortController();
    const running = runEmoAgent({
      task: "inspect the project please",
      root: path.join(home, "proj"),
      signal: controller.signal,
    });
    await new Promise((r) => setTimeout(r, 50));
    const t0 = Date.now();
    controller.abort();
    await assert.rejects(running);
    assert.ok(Date.now() - t0 < 1000);
    assert.equal(seenSignal.aborted, true);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevHome === undefined) delete process.env.HOME;
    else process.env.HOME = prevHome;
    if (prevKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prevKey;
    await rm(home, { recursive: true, force: true });
  }
});

test("engine: browser disconnect stops the run (gateway request is closed); R0 gates still hold", async (t) => {
  const home = await mkdtemp(path.join(os.tmpdir(), "emo-cancel-e2e-"));
  await mkdir(path.join(home, "proj"));
  await writeFile(path.join(home, "proj", "a.txt"), "hello");
  const gwPort = await freePort();
  const port = await freePort();
  let gatewayHits = 0,
    gatewayClosed;
  const closed = new Promise((r) => (gatewayClosed = r));
  const gateway = http
    .createServer((_req, res) => {
      gatewayHits++;
      // Never finish the response; close proves the upstream fetch was aborted.
      res.on("close", () => gatewayClosed(true));
    })
    .listen(gwPort, "127.0.0.1");

  const child = spawn(process.execPath, [ENGINE], {
    env: {
      PATH: process.env.PATH,
      HOME: home,
      MYHUB_EMO_PORT: String(port),
      OPENROUTER_API_KEY: "test-key-not-real",
      OPENROUTER_GATEWAY_URL: `http://127.0.0.1:${gwPort}/v1/chat/completions`,
    },
    stdio: "ignore",
  });
  t.after(async () => {
    child.kill("SIGKILL");
    gateway.closeAllConnections?.();
    gateway.close();
    await rm(home, { recursive: true, force: true });
  });

  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) break;
    } catch {}
    assert.ok(i < 50, "engine did not start");
    await new Promise((r) => setTimeout(r, 100));
  }
  const token = (
    await readFile(path.join(home, ".config", "myhub", "engine.token"), "utf8")
  ).trim();
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const run = (body, signal) =>
    fetch(`${base}/api/emo/run`, {
      method: "POST",
      headers: auth,
      body: JSON.stringify(body),
      signal,
    });

  // R0 gates unchanged
  assert.equal((await fetch(`${base}/api/status`)).status, 401);
  assert.equal(
    (
      await fetch(`${base}/api/exec`, {
        method: "POST",
        headers: auth,
        body: JSON.stringify({ command: "id" }),
      })
    ).status,
    403,
  );
  assert.equal(
    (await run({ task: "inspect the project", cwd: path.join(home, "proj"), permission: "R1" }))
      .status,
    403,
  );

  // Start a real R0 run, then drop the browser connection.
  const controller = new AbortController();
  const pending = run(
    { task: "inspect the project", cwd: path.join(home, "proj"), permission: "R0" },
    controller.signal,
  ).catch(() => null);
  for (let i = 0; gatewayHits === 0; i++) {
    assert.ok(i < 50, "agent never reached the gateway");
    await new Promise((r) => setTimeout(r, 100));
  }
  controller.abort();
  await pending;
  const result = await Promise.race([
    closed,
    new Promise((r) => setTimeout(() => r("still running"), 3000)),
  ]);
  assert.equal(
    result,
    true,
    "engine kept the OpenRouter request open after the browser disconnected",
  );
});

test("engine refuses port 47831", async () => {
  const out = await new Promise((resolve) => {
    const c = spawn(process.execPath, [ENGINE], {
      env: { PATH: process.env.PATH, HOME: os.tmpdir(), MYHUB_EMO_PORT: "47831" },
      stdio: ["ignore", "ignore", "pipe"],
    });
    let err = "";
    c.stderr.on("data", (d) => (err += d));
    c.on("close", (code) => resolve({ code, err }));
  });
  assert.notEqual(out.code, 0);
  assert.match(out.err, /47831 belongs to the original MyHub engine/);
});
