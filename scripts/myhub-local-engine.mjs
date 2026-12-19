import http from "node:http";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
try { process.loadEnvFile(path.join(PROJECT_ROOT, ".env.local")); } catch {}

const HOME = os.homedir();
const PORT = 47831;
const CONFIG = path.join(HOME, ".config", "myhub");
const TOKEN_FILE = path.join(CONFIG, "engine.token");
const ALLOWED_ORIGINS = new Set([
  "https://myhub-pro.vercel.app",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:8081",
  "http://127.0.0.1:8081"
]);

mkdirSync(CONFIG, { recursive: true, mode: 0o700 });

if (!existsSync(TOKEN_FILE)) {
  writeFileSync(TOKEN_FILE, randomBytes(32).toString("hex"), {
    mode: 0o600,
    flag: "wx"
  });
}

const TOKEN = readFileSync(TOKEN_FILE, "utf8").trim();

function send(res, status, data, origin) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    ...(origin ? {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Private-Network": "true",
      "Vary": "Origin"
    } : {})
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 48000) {
        reject(new Error("Request too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(body || "{}")); }
      catch { reject(new Error("Invalid JSON")); }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || "";
  const host = req.headers.host || "";

  if (!["127.0.0.1:" + PORT, "localhost:" + PORT].includes(host)) {
    return send(res, 403, { error: "Local connections only" });
  }

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return send(res, 403, { error: "Origin not allowed" });
  }

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Private-Network": "true",
      "Vary": "Origin"
    });
    return res.end();
  }

  if (req.headers.authorization !== `Bearer ${TOKEN}`) {
    return send(res, 401, { error: "Pairing token required" }, origin);
  }

  if (req.method === "GET" && req.url === "/api/status") {
    return send(res, 200, {
      connected: true,
      engine: "MyHub Local Engine",
      home: HOME,
      defaultDirectory: path.join(HOME, "myhub-pro"),
      node: process.version
    }, origin);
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
    if (cwd !== HOME && !cwd.startsWith(HOME + path.sep)) {
      return send(res, 403, { error: "Project must be inside Termux home" }, origin);
    }

    try {
      const realCwd = await import("node:fs/promises").then(fs => fs.realpath(cwd));
      if (realCwd !== HOME && !realCwd.startsWith(HOME + path.sep)) {
        return send(res, 403, { error: "Project resolves outside Termux home" }, origin);
      }
      const { runEmoAgent } = await import("./emo-agent.mjs");
      const result = await runEmoAgent({
        task: String(input.task || ""),
        root: realCwd
      });
      return send(res, 200, result, origin);
    } catch (error) {
      return send(res, 500, {
        error: error instanceof Error ? error.message : String(error)
      }, origin);
    }
  }

  if (req.method === "POST" && req.url === "/api/exec") {
    let input;
    try {
      input = await readBody(req);
    } catch (error) {
      return send(res, 400, { error: error.message }, origin);
    }

    const command = String(input.command || "").trim();
    const requestedDir = String(input.cwd || path.join(HOME, "myhub-pro"));

    if (!command || command.length > 16000) {
      return send(res, 400, { error: "Command must be 1–16000 characters" }, origin);
    }

    const cwd = path.resolve(requestedDir);
    if (cwd !== HOME && !cwd.startsWith(HOME + path.sep)) {
      return send(res, 403, { error: "Working directory must be inside your home directory" }, origin);
    }

    try {
      const realCwd = await import("node:fs/promises").then(fs => fs.realpath(cwd));
      if (realCwd !== HOME && !realCwd.startsWith(HOME + path.sep)) {
        return send(res, 403, { error: "Directory resolves outside home" }, origin);
      }

      let stdout = "";
      let stderr = "";
      let finished = false;
      const child = spawn("bash", ["-lc", command], {
        cwd: realCwd,
        env: { ...process.env, HOME },
        stdio: ["ignore", "pipe", "pipe"]
      });

      const limit = 150000;
      let timedOut = false;

      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGTERM");
        setTimeout(() => child.kill("SIGKILL"), 1500).unref();
      }, 600000);

      child.stdout.on("data", chunk => {
        if (stdout.length < limit) stdout += chunk.toString().slice(0, limit - stdout.length);
      });
      child.stderr.on("data", chunk => {
        if (stderr.length < limit) stderr += chunk.toString().slice(0, limit - stderr.length);
      });

      child.on("error", error => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        send(res, 500, { error: error.message }, origin);
      });

      child.on("close", code => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        send(res, 200, {
          stdout,
          stderr,
          exitCode: code,
          timedOut,
          truncated: stdout.length >= limit || stderr.length >= limit
        }, origin);
      });
    } catch (error) {
      return send(res, 400, { error: `Cannot use directory: ${error.message}` }, origin);
    }
    return;
  }

  send(res, 404, { error: "Not found" }, origin);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("MYHUB LOCAL ENGINE READY");
  console.log(`Address: http://127.0.0.1:${PORT}`);
  console.log("Pairing token: hidden; retrieve it locally when pairing.");
  console.log("Keep this Termux process running while using MyHub.");
});
