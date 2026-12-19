import http from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
try {
  process.loadEnvFile(path.join(PROJECT_ROOT, ".env.local"));
} catch {}

const HOME = os.homedir();
const PORT = Number(process.env.MYHUB_EMO_PORT || 48000);
if (!Number.isInteger(PORT) || PORT < 1024 || PORT > 65535 || PORT === 47831) {
  throw new Error(
    "Invalid Emo engine port. Port 47831 belongs to the original MyHub engine and is never used here.",
  );
}
const CONFIG = path.join(HOME, ".config", "myhub");
const TOKEN_FILE = path.join(CONFIG, "engine.token");
const ALLOWED_ORIGINS = new Set([
  "https://myhub-pro.vercel.app",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:8081",
  "http://127.0.0.1:8081",
]);

mkdirSync(CONFIG, { recursive: true, mode: 0o700 });
if (!existsSync(TOKEN_FILE))
  writeFileSync(TOKEN_FILE, randomBytes(32).toString("hex") + "\n", { mode: 0o600, flag: "wx" });
try {
  chmodSync(TOKEN_FILE, 0o600);
} catch {}
const TOKEN = readFileSync(TOKEN_FILE, "utf8").trim();
if (!/^[a-f0-9]{64}$/i.test(TOKEN))
  throw new Error(
    `Invalid pairing token file: ${TOKEN_FILE}. Regenerate it locally before starting Emo.`,
  );

function authorized(header) {
  if (typeof header !== "string" || !header.startsWith("Bearer ")) return false;
  const supplied = Buffer.from(header.slice(7).trim());
  const expected = Buffer.from(TOKEN);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

function corsHeaders(origin) {
  return origin
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Private-Network": "true",
        "Access-Control-Max-Age": "600",
        Vary: "Origin",
      }
    : {};
}

function send(res, status, data, origin) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...corsHeaders(origin),
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 48000) {
        reject(new Error("Request too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  const host = req.headers.host || "";
  if (![`${"127.0.0.1"}:${PORT}`, `localhost:${PORT}`].includes(host))
    return send(res, 403, { error: "Local connections only" });
  if (origin && !ALLOWED_ORIGINS.has(origin))
    return send(res, 403, { error: "Origin not allowed", origin }, origin);
  if (req.method === "OPTIONS") {
    if (!origin) {
      res.writeHead(204);
      return res.end();
    }
    res.writeHead(204, corsHeaders(origin));
    return res.end();
  }
  // Unauthenticated liveness probe: exposes no paths, credentials, or configuration.
  if (req.method === "GET" && req.url === "/api/health") {
    return send(res, 200, { reachable: true, engine: "MyHub Emo Local Engine" }, origin);
  }
  if (!authorized(req.headers.authorization)) {
    return send(
      res,
      401,
      {
        error:
          "Pairing token rejected. Copy the token from ~/.config/myhub/engine.token. If that file was changed while this engine was running, restart only the Emo engine so it reloads the token. The token is never returned by this API.",
      },
      origin,
    );
  }
  if (req.method === "GET" && req.url === "/api/status") {
    return send(
      res,
      200,
      {
        connected: true,
        engine: "MyHub Emo OpenRouter Engine",
        home: HOME,
        defaultDirectory: path.join(HOME, "myhub-pro"),
        node: process.version,
        permission: "R0",
        shellExecution: false,
        fileWrites: false,
      },
      origin,
    );
  }
  if (req.method === "POST" && req.url === "/api/emo/run") {
    let input;
    try {
      input = await readBody(req);
    } catch (error) {
      return send(res, 400, { error: error.message }, origin);
    }
    const requestedDir = String(input.cwd || PROJECT_ROOT);
    const cwd = path.resolve(requestedDir);
    if (cwd === HOME || !cwd.startsWith(HOME + path.sep))
      return send(res, 403, { error: "Project must be a child of Termux home" }, origin);
    try {
      const fs = await import("node:fs/promises");
      const realCwd = await fs.realpath(cwd);
      if (realCwd === HOME || !realCwd.startsWith(HOME + path.sep))
        return send(res, 403, { error: "Project resolves outside Termux home" }, origin);
      if (input.permission !== "R0")
        return send(res, 403, { error: "Only R0 read-only execution is enabled." }, origin);
      const { runEmoAgent } = await import("./emo-agent.mjs");
      // If the browser goes away (tab closed, hard navigation, explicit disconnect) stop spending the OpenRouter budget.
      const controller = new AbortController();
      res.on("close", () => {
        if (!res.writableEnded) controller.abort();
      });
      const result = await runEmoAgent({
        task: String(input.task || ""),
        target: String(input.target || ""),
        criteria: input.criteria,
        budgets: input.budgets,
        root: realCwd,
        permissionMode: "R0",
        signal: controller.signal,
      });
      return send(res, 200, result, origin);
    } catch (error) {
      if (res.destroyed || res.writableEnded) return;
      return send(
        res,
        500,
        { error: error instanceof Error ? error.message : String(error) },
        origin,
      );
    }
  }
  if (req.method === "POST" && req.url === "/api/exec")
    return send(res, 403, { error: "Shell execution is disabled on the Emo engine." }, origin);
  return send(res, 404, { error: "Not found" }, origin);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("MYHUB EMO LOCAL ENGINE READY");
  console.log(`Address: http://127.0.0.1:${PORT}`);
  console.log(
    "Pairing token: hidden; copy it locally from ~/.config/myhub/engine.token when pairing.",
  );
  console.log("R0 only: file writes and shell execution are disabled.");
});
