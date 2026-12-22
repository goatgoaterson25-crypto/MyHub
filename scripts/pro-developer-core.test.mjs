import test from 'node:test';
import assert from 'node:assert/strict';
import { redactSecrets, buildPacket, parseFindings, compareFindings, splitPatchByFile, isSafeProjectPath } from '../src/lib/pro-developer-core.mjs';

test('redacts named secrets, bearer tokens, private keys and email addresses', () => {
  const value = redactSecrets('api_key=abc123456789 Bearer ghp_123456789012345678901234 private_key="secret-value" user@example.com');
  for (const secret of ['abc123456789', 'ghp_123456789012345678901234', 'secret-value', 'user@example.com']) assert.ok(!value.includes(secret));
});
test('packet excludes dependencies, env, sensitive files and applies explicit exclusions', () => {
  const packet = buildPacket([{path:'src/a.ts',content:'ok'}, {path:'node_modules/a.js',content:'bad'}, {path:'.env',content:'bad'}, {path:'keys/private.pem',content:'bad'}, {path:'src/skip.ts',content:'bad'}], 'audit', {exclusions:['src/skip']});
  assert.match(packet, /src\/a.ts/);
  for (const value of ['node_modules', 'FILE: .env', 'private.pem', 'src/skip.ts']) assert.ok(!packet.includes(value));
});
test('rejects traversal and sensitive paths', () => {
  assert.equal(isSafeProjectPath('../secret.txt'), false);
  assert.equal(isSafeProjectPath('src/../../secret.txt'), false);
  assert.equal(isSafeProjectPath('src/.env.local'), false);
  assert.equal(isSafeProjectPath('src/good.ts'), true);
});
test('imports JSON findings and markdown JSON fences', () => {
  assert.equal(parseFindings('{"findings":[{"file":"a.ts","issue":"bug"}]}', 'Claude').length, 1);
  assert.equal(parseFindings('```json\n[{"file":"b.ts","issue":"bug"}]\n```', 'Claude').length, 1);
});
test('deduplicates provider agreements while retaining provider names', () => {
  const text = '{"findings":[{"file":"a.ts","line":2,"issue":"bug"}]}';
  const result = compareFindings([{provider:'Claude',text},{provider:'Meta AI',text}]);
  assert.equal(result.findings.length, 1);
  assert.equal(result.agreements.length, 1);
  assert.deepEqual(result.agreements[0].providers, ['Claude', 'Meta AI']);
});
test('splits safe patch files and rejects traversal, deletes and renames', () => {
  const patch = 'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\ndiff --git a/../bad b/../bad\n--- a/../bad\n+++ b/../bad\ndiff --git a/delete.ts b/delete.ts\ndeleted file mode 100644\ndiff --git a/old.ts b/new.ts\nrename from old.ts\nrename to new.ts\n';
  const result = splitPatchByFile(patch);
  assert.equal(result.length, 1);
  assert.equal(result[0].file, 'a.ts');
});
