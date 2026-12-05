import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, access, readdir, unlink, rmdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseCsv } from '../src/cleaner.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const cli = join(root, 'src', 'cli.mjs');
const run = (args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', cwd: root });
async function removeOwnTree(path) {
  // Only traverse directories we created for tests, using nonrecursive removals.
  assert.ok(path.startsWith(join(root, '.test-runs') + '\\') || path.startsWith(join(root, '.test-runs') + '/'));
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await removeOwnTree(child);
    else await unlink(child);
  }
  await rmdir(path);
}
async function workspace(t) {
  const base = join(root, '.test-runs');
  await mkdir(base, { recursive: true });
  const dir = await mkdtemp(join(base, 'case-'));
  t.after(() => removeOwnTree(dir));
  return dir;
}

test('CLI writes auditable artifacts, returns 2 for rejections, and never modifies input', async (t) => {
  const dir = await workspace(t), output = join(dir, 'output');
  const input = join(root, 'fixtures', 'inventory.csv');
  const before = await readFile(input);
  const result = run(['--input', input, '--config', join(root, 'fixtures', 'config.json'), '--out-dir', output]);
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout, /Accepted 4\/9; rejected 5 \(2 duplicates\)/);
  assert.deepEqual((await readdir(output)).sort(), ['audit.json', 'cleaned.csv', 'rejected.json']);
  const audit = JSON.parse(await readFile(join(output, 'audit.json'), 'utf8'));
  assert.equal(audit.input.sha256, createHash('sha256').update(before).digest('hex'));
  assert.deepEqual(await readFile(input), before);
  const rejected = JSON.parse(await readFile(join(output, 'rejected.json'), 'utf8'));
  assert.equal(rejected.length, audit.counts.rejectedRows);
  const rerun = run(['--input', input, '--config', join(root, 'fixtures', 'config.json'), '--out-dir', output]);
  assert.equal(rerun.status, 1);
  assert.equal(JSON.parse(await readFile(join(output, 'audit.json'), 'utf8')).input.sha256, audit.input.sha256);
});

test('CLI outputs are deterministic across separate runs and success returns 0', async (t) => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'input.json'), '[{"sku":"A","enabled":false}]');
  await writeFile(join(dir, 'config.json'), '{}');
  for (const out of ['one', 'two']) {
    const result = run(['--input', join(dir, 'input.json'), '--config', join(dir, 'config.json'), '--out-dir', join(dir, out)]);
    assert.equal(result.status, 0, result.stderr);
  }
  for (const name of ['cleaned.json', 'audit.json', 'rejected.json']) {
    assert.deepEqual(await readFile(join(dir, 'one', name)), await readFile(join(dir, 'two', name)));
  }
});

test('malformed input, invalid UTF-8, duplicate config keys and invalid options create no output', async (t) => {
  const dir = await workspace(t);
  const input = join(dir, 'input.csv'), config = join(dir, 'config.json'), output = join(dir, 'output');
  await writeFile(config, '{}');
  for (const data of ['sku,note\nA,"unterminated', Buffer.from([0xff, 0xfe, 0x61])]) {
    await writeFile(input, data);
    const result = run(['--input', input, '--config', config, '--out-dir', output]);
    assert.equal(result.status, 1);
    await assert.rejects(access(output));
  }
  await writeFile(input, 'sku\nA\n');
  await writeFile(config, '{"trim":true,"trim":false}');
  assert.equal(run(['--input', input, '--config', config, '--out-dir', output]).status, 1);
  await assert.rejects(access(output));
  assert.equal(run(['--input', input, '--input', input]).status, 1);
});

test('existing output directories are refused without changing user files', async (t) => {
  const dir = await workspace(t), output = join(dir, 'output');
  await mkdir(output);
  await writeFile(join(output, 'keep.txt'), 'untouched');
  const result = run(['--input', join(root, 'fixtures', 'inventory.csv'), '--config', join(root, 'fixtures', 'config.json'), '--out-dir', output]);
  assert.equal(result.status, 1);
  assert.deepEqual(await readdir(output), ['keep.txt']);
  assert.equal(await readFile(join(output, 'keep.txt'), 'utf8'), 'untouched');
});

test('help documents the expected nonzero rejection exit code', () => {
  const result = run(['--help']);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /2 = completed with rejected rows/);
});

test('CLI preserves the library single-BOM behavior for CSV and JSON', async (t) => {
  const dir = await workspace(t), config = join(dir, 'config.json');
  await writeFile(config, '{}');
  await writeFile(join(dir, 'double.csv'), '\uFEFF\uFEFFid\nvalue\n');
  const csvRun = run(['--input', join(dir, 'double.csv'), '--config', config, '--out-dir', join(dir, 'csv')]);
  assert.equal(csvRun.status, 0, csvRun.stderr);
  const audit = JSON.parse(await readFile(join(dir, 'csv', 'audit.json'), 'utf8'));
  assert.deepEqual(audit.columns, ['\uFEFFid']);
  const exported = parseCsv(await readFile(join(dir, 'csv', 'cleaned.csv'), 'utf8'));
  assert.deepEqual(exported.columns, audit.columns);
  await writeFile(join(dir, 'double.json'), '\uFEFF\uFEFF[]');
  assert.equal(run(['--input', join(dir, 'double.json'), '--config', config, '--out-dir', join(dir, 'json')]).status, 1);
  await assert.rejects(access(join(dir, 'json')));
});

test('CLI rejects negative zero without creating outputs', async (t) => {
  const dir = await workspace(t);
  await writeFile(join(dir, 'input.json'), '[{"id":-0},{"id":0}]');
  await writeFile(join(dir, 'config.json'), '{"dedupKey":["id"]}');
  const output = join(dir, 'output');
  const result = run(['--input', join(dir, 'input.json'), '--config', join(dir, 'config.json'), '--out-dir', output]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /negative zero/);
  await assert.rejects(access(output));
});
