import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { assertR0ToolAllowed, isSensitivePath, safePath } from "./emo-agent.mjs";

test("R0 permits only the three read-only tools", () => {
  for (const name of ["list_files", "read_file", "search_code"]) assert.doesNotThrow(() => assertR0ToolAllowed(name, "R0"));
});

test("R0 rejects writes, shell execution and unknown tools", () => {
  for (const name of ["write_file", "run_command", "delete_project"]) assert.throws(() => assertR0ToolAllowed(name, "R0"), /unavailable in R0 read-only mode/);
});

test("all non-R0 execution modes remain disabled", () => {
  for (const mode of ["R1", "R2", "R3", "admin"]) assert.throws(() => assertR0ToolAllowed("list_files", mode), /Only R0 read-only execution/);
});

test("secret and credential paths are classified as sensitive", () => {
  for (const name of [".env", ".env.local", "secrets.json", "id_rsa", "private-key.pem", "nested/.npmrc", "service-credentials.json"]) assert.equal(isSensitivePath(name), true, name);
  assert.equal(isSensitivePath("src/routes/emo.tsx"), false);
});

test("safePath blocks secret files and traversal", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "emo-r0-"));
  try {
    await writeFile(path.join(root, "app.js"), "ok");
    await writeFile(path.join(root, ".env.local"), "secret");
    await assert.rejects(safePath(root, ".env.local"), /secret files is blocked/);
    await assert.rejects(safePath(root, "../outside"), /escapes/);
    assert.equal(await safePath(root, "app.js"), path.join(root, "app.js"));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("safePath blocks symlinks that escape the project", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "emo-r0-link-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "emo-r0-out-"));
  try {
    await writeFile(path.join(outside, "secret.txt"), "outside");
    await symlink(path.join(outside, "secret.txt"), path.join(root, "linked.txt"));
    await assert.rejects(safePath(root, "linked.txt"), /outside the project/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});
