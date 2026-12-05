import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const runs = join(root, '.runs');
await mkdir(runs, { recursive: true });
const dir = await mkdtemp(join(runs, 'inventory-'));
for (const format of ['csv', 'json']) {
  const output = join(dir, format);
  const result = spawnSync(process.execPath, [join(root, 'src', 'cli.mjs'),
    '--input', join(root, 'fixtures', `inventory.${format}`),
    '--config', join(root, 'fixtures', 'config.json'), '--out-dir', output], { encoding: 'utf8' });
  assert.equal(result.status, 2, result.stderr || result.error?.message);
  const { counts } = JSON.parse(await readFile(join(output, 'audit.json'), 'utf8'));
  assert.equal(counts.inputRows, 9);
  assert.equal(counts.acceptedRows, 4);
  assert.equal(counts.rejectedRows, 5);
  assert.equal(counts.duplicateRows, 2);
  console.log(`${format.toUpperCase()}: 9 input = 4 accepted + 5 rejected (2 duplicates, 3 invalid).`);
}
console.log(`Review the real generated artifacts in:\n${dir}`);
