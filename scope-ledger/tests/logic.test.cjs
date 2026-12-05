const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../logic.js');

test('sample estimate is traceable: 16.5 hours × 40 + 15%', () => {
  const q = L.quote(L.validateProject(L.sample()));
  assert.equal(q.hours, 16.5); assert.equal(q.baseMinor, 66000);
  assert.equal(q.bufferMinor, 9900); assert.equal(q.totalMinor, 75900);
  assert.equal(q.count, 4); assert.deepEqual(q.gaps.map(t => t.id), ['contact']);
});
test('Complete includes optional work, Essential removes it without deleting it', () => {
  const original = L.sample(); const full = L.setScenario(original, 'complete');
  assert.equal(L.quote(full).hours, 18); assert.equal(L.quote(full).totalMinor, 82800);
  assert.equal(L.quote(L.setScenario(full, 'essential')).totalMinor, 75900);
  assert.equal(original.tasks[4].included, false); assert.equal(full.tasks.length, 5);
});
test('fractional amounts round per line and keep total equal to displayed parts', () => {
  const p = L.sample(); p.rate = 0.33; p.buffer = 17;
  p.tasks = [ { ...p.tasks[0], hours: 0.25 }, { ...p.tasks[1], hours: 0.75 } ];
  const q = L.quote(p); assert.equal(q.baseMinor, 33); assert.equal(q.bufferMinor, 6); assert.equal(q.totalMinor, 39);
  assert.equal(q.lines.reduce((sum, t) => sum + t.costMinor, 0), q.baseMinor);
});
test('half-cent ties round up consistently in task, total and CSV', () => {
  const p = L.sample(); p.rate = 0.58; p.buffer = 10;
  p.tasks = [{ ...p.tasks[0], hours: 0.25 }];
  assert.equal(L.lineCostMinor(0.25, 0.58), 15);
  const q = L.quote(L.validateProject(p));
  assert.equal(q.baseMinor, 15); assert.equal(q.bufferMinor, 2); assert.equal(q.totalMinor, 17);
  assert.ok(L.toCSV(p).includes('"0.25","0.58","USD","0.15"'));
  assert.ok(L.toCSV(p).includes('"Total estimate","0.17","USD"'));
});
test('zero included tasks is not falsely marked ready', () => {
  const p = L.sample(); p.tasks.forEach(t => t.included = false);
  const q = L.quote(p); assert.equal(q.totalMinor, 0); assert.equal(q.hours, 0); assert.equal(q.ready, false);
});
test('criteria completeness only considers included tasks', () => {
  const p = L.sample(); p.tasks.find(t => t.id === 'contact').included = false;
  assert.equal(L.quote(p).ready, true);
});
test('JSON round-trip preserves editable project data', () => {
  const p = L.sample(); p.currency = 'ILS'; p.name = 'תיק עבודות';
  assert.deepEqual(L.parseJSON(JSON.stringify(p)), p);
});
test('malformed, unsupported and oversized JSON fail clearly', () => {
  assert.throws(() => L.parseJSON('{'), /not valid JSON/);
  assert.throws(() => L.parseJSON(JSON.stringify({ ...L.sample(), schemaVersion: 2 })), /not supported/);
  assert.throws(() => L.parseJSON(' '.repeat(250001)), /250 KB/);
  assert.throws(() => L.parseJSON('null'), /project JSON/);
});
test('invalid numbers, blanks and currencies are rejected', () => {
  for (const invalid of [NaN, Infinity, -1, 10001, '40', null]) assert.throws(() => L.validateProject({ ...L.sample(), rate: invalid }), /Hourly rate/);
  assert.throws(() => L.validateProject({ ...L.sample(), name: '   ' }), /required/);
  assert.throws(() => L.validateProject({ ...L.sample(), buffer: 101 }), /Buffer/);
  assert.throws(() => L.validateProject({ ...L.sample(), currency: 'BTC' }), /Currency/);
  assert.throws(() => L.validateProject({ ...L.sample(), rate: 40.123 }), /two decimal/);
});
test('task limits and duplicate IDs prevent unsafe imports', () => {
  const p = L.sample(); p.tasks[1].id = p.tasks[0].id;
  assert.throws(() => L.validateProject(p), /unique/);
  assert.throws(() => L.validateProject({ ...L.sample(), tasks: Array(101).fill({}) }), /100 tasks/);
  const p2 = L.sample(); p2.tasks[0].criteria = Array(21).fill('Done');
  assert.throws(() => L.validateProject(p2), /20 acceptance/);
  p2.tasks[0].criteria = [' ']; assert.throws(() => L.validateProject(p2), /required/);
});
test('empty project is valid, but cannot be ready', () => {
  const p = L.validateProject({ ...L.sample(), tasks: [] }); assert.equal(L.quote(p).ready, false);
});
test('import normalizes misleading preset label and drops unrecognized keys', () => {
  const p = L.sample(); p.tasks[0].included = false; p.untrusted = 'extra';
  const safe = L.validateProject(p); assert.equal(safe.scenario, 'custom'); assert.equal('untrusted' in safe, false);
});
test('CSV quotes line breaks and commas, escapes quotes and neutralizes spreadsheet formulas', () => {
  const p = L.sample(); p.name = '=HYPERLINK("https://example.com")'; p.tasks[0].title = 'A, "quoted" task';
  const csv = L.toCSV(p);
  assert.ok(csv.startsWith('\ufeff"Project"')); assert.ok(csv.includes('"\'=HYPERLINK(""https://example.com"")"'));
  assert.ok(csv.includes('"A, ""quoted"" task"')); assert.ok(csv.includes('documented.\nFinal copy'));
  for (const s of ['=1+1', ' +SUM(1)', '\t@x', '-cmd', '\r=2']) assert.ok(L.csvCell(s).startsWith('"\''));
});
test('CSV includes exclusions and a separate consistent summary', () => {
  const csv = L.toCSV(L.sample()); assert.ok(csv.includes('"Privacy-friendly analytics","No","Yes","1.5","40","USD","0.00"'));
  assert.ok(csv.includes('"Total estimate","759.00","USD"'));
});
test('all supported currencies format without changing the numeric amount', () => {
  for (const currency of L.CURRENCIES) assert.ok(L.money(12345, currency).includes('123.45'));
});
test('valid exports stay importable within the UTF-8 byte limit', () => {
  const p = L.sample();
  p.tasks = Array.from({ length: 100 }, (_, i) => ({ ...p.tasks[0], id: 'task-' + i, criteria: Array(20).fill('א'.repeat(500)) }));
  assert.throws(() => L.validateProject(p), /larger than 250 KB/);
  assert.throws(() => L.parseJSON('א'.repeat(130000)), /250 KB/);
  const valid = L.validateProject(L.sample());
  assert.deepEqual(L.parseJSON(JSON.stringify(valid, null, 2)), valid);
});
