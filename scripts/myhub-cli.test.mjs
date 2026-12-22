import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const cli = path.resolve('scripts/myhub-cli.mjs');
function run(home, args, input = '') {
  return spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8', env: { ...process.env, HOME: home } });
}
test('CLI stores keys privately, preserves env comments, and never lists key values', async () => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'myhub-cli-'));
  try {
    const envPath = path.join(home, 'myhub', '.env');
    const { mkdir, writeFile, stat } = await import('node:fs/promises');
    await mkdir(path.dirname(envPath), { recursive: true });
    await writeFile(envPath, '# keep this comment\nOTHER_SETTING=preserved\n');
    const saved = run(home, ['keys', 'set', 'anthropic'], 'sk-ant-test-value-12345678901234567890\n');
    assert.equal(saved.status, 0, saved.stderr);
    assert.doesNotMatch(saved.stdout, /sk-ant-test-value/);
    const source = await readFile(envPath, 'utf8');
    assert.match(source, /# keep this comment/);
    assert.match(source, /OTHER_SETTING=preserved/);
    assert.match(source, /ANTHROPIC_API_KEY=sk-ant-test-value/);
    assert.equal((await stat(envPath)).mode & 0o777, 0o600);
    const listed = run(home, ['keys', 'list']);
    assert.equal(listed.status, 0);
    assert.match(listed.stdout, /anthropic/);
    assert.doesNotMatch(listed.stdout, /sk-ant-test-value/);
    const removed = run(home, ['keys', 'remove', 'anthropic']);
    assert.equal(removed.status, 0);
    assert.doesNotMatch(await readFile(envPath, 'utf8'), /ANTHROPIC_API_KEY/);
  } finally { await rm(home, { recursive: true, force: true }); }
});
