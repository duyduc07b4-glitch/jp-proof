import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, '..', 'src', 'cli.js');

function run(args, input = '') {
  return spawnSync(process.execPath, [cli, ...args], { input, encoding: 'utf8' });
}

function tempFile(content) {
  const dir = mkdtempSync(join(tmpdir(), 'jp-proof-'));
  const file = join(dir, 'doc.txt');
  writeFileSync(file, content);
  return file;
}

test('CLI reports file:line:column [CODE] and exits 1 on an error', () => {
  const file = tempFile('私はは学生です。');
  const r = run([file]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /doc\.txt:1:2 \[JP004\]/);
  assert.match(r.stdout, /1 error\(s\), 0 warning\(s\)/);
});

test('CLI exits 0 for a clean file', () => {
  const file = tempFile('今日は晴れです。明日も晴れでしょう。');
  const r = run([file]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /0 error\(s\), 0 warning\(s\)/);
});

test('CLI exits 0 when only warnings exist', () => {
  const file = tempFile('ＡＢＣです。');
  const r = run([file]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /0 error\(s\), 1 warning\(s\)/);
});

test('CLI --json emits machine-readable issues', () => {
  const file = tempFile('私はは学生です。');
  const r = run(['--json', file]);
  assert.equal(r.status, 1);
  const out = JSON.parse(r.stdout);
  assert.equal(out.issues.length, 1);
  assert.equal(out.issues[0].code, 'JP004');
  assert.equal(out.issues[0].line, 1);
  assert.equal(out.issues[0].column, 2);
  assert.equal(out.summary.errors, 1);
});

test('CLI reads stdin via "-"', () => {
  const r = run(['-'], '本をを読む。');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /-:1:2 \[JP004\]/);
});

test('CLI --style plain flags polite text', () => {
  const file = tempFile('彼は学生です。');
  const r = run(['--style', 'plain', file]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\[JP001\]/);
});

test('CLI --max-length lowers the JP006 limit', () => {
  const file = tempFile('今日は晴れです。');
  const r = run(['--max-length', '5', file]);
  assert.equal(r.status, 0); // JP006 is a warning
  assert.match(r.stdout, /\[JP006\]/);
});

test('CLI --fix rewrites the file and a re-check is clean', () => {
  const file = tempFile('資料はＡＢＣです．次もテストです。本文です。  ');
  const r1 = run(['--fix', file]);
  assert.equal(r1.status, 0);
  assert.match(r1.stdout, /applied \d+ fix\(es\)/);
  assert.equal(readFileSync(file, 'utf8'), '資料はABCです。次もテストです。本文です。');
  const r2 = run([file]);
  assert.equal(r2.status, 0);
  assert.match(r2.stdout, /0 error\(s\), 0 warning\(s\)/);
});

test('CLI --fix keeps unfixable errors and still exits 1', () => {
  const file = tempFile('私はは学生です。');
  const r = run(['--fix', file]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\[JP004\]/);
});

test('CLI exits 2 for a missing file', () => {
  const r = run([join(tmpdir(), 'jp-proof-does-not-exist.txt')]);
  assert.equal(r.status, 2);
});

test('CLI --help prints usage and exits 0', () => {
  const r = run(['--help']);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Usage: jp-proof/);
});
