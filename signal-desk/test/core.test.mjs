import test from 'node:test';
import assert from 'node:assert/strict';
import { SCHEMA, csvRows, csvCell, parseCSV, importTransactions, parseCents, decimalUSD, dayNumber, dateString, filterRecords, metrics, previousPeriod, comparison, summarizeBy, timeSeries, exportTransactions, exportQuality } from '../core.mjs';
import { demoCSV } from '../demo.mjs';
const csv = rows => csvRows([SCHEMA, ...rows]);
const sale = (id = 'S1', amount = '10.00', date = '2026-11-01', order = 'O1') => [id, order, date, 'Online', 'Lamp', 'sale', amount, ''];
const refund = (id = 'R1', amount = '3.00', date = '2026-11-02', target = 'S1', order = 'O1') => [id, order, date, 'Online', 'Lamp', 'refund', amount, target];

test('USD decimal parsing uses exact integer cents and rejects lossy/coercible forms', () => {
  assert.equal(parseCents('0.10') + parseCents('0.20'), 30);
  assert.equal(parseCents('10.5'), 1050); assert.equal(parseCents('10000000'), 1000000000);
  for (const value of ['0', '-0', '-1', '1.001', '1e2', 'NaN', ' 1.00', '01.00', '$1', '10000000.01']) assert.throws(() => parseCents(value));
  assert.equal(decimalUSD(-50), '-0.50'); assert.equal(decimalUSD(5), '0.05');
});
test('calendar dates validate real days and UTC boundaries including leap years', () => {
  assert.equal(dateString(dayNumber('2024-02-29') + 1), '2024-03-01');
  assert.equal(dateString(dayNumber('2026-12-31') + 1), '2027-01-01');
  for (const value of ['2026-02-29', '2026-11-31', '2026-13-01', '2026-01-00', '2026-1-1', '2026-11-01T00:00Z']) assert.throws(() => dayNumber(value));
});
test('CSV preserves quoted commas, quotes, newlines, BOM and physical source lines', () => {
  const fields = sale(); fields[4] = 'Desk, "large"\r\nEdition';
  const parsed = parseCSV(csv([fields, sale('S2', '5', '2026-11-02', 'O2')]));
  assert.equal(parsed[0].original.product, fields[4]);
  assert.equal(parsed[1].line, 4); assert.equal(parsed[1].row, 3);
  assert.equal(importTransactions(csv([fields])).quality.accepted, 1);
});
test('CSV structural errors are fatal, field counts/blank records are accounted for', () => {
  for (const text of ['', 'id\n1', SCHEMA.join(',') + '\n"unfinished', SCHEMA.join(',') + '\n"S1"junk']) assert.throws(() => importTransactions(text));
  const data = importTransactions(SCHEMA.join(',') + '\n' + sale().join(',') + '\n\nA,B,C\n');
  assert.equal(data.quality.input, 3); assert.equal(data.quality.accepted, 1); assert.equal(data.quality.invalid, 2);
  assert.deepEqual(data.rejected[1].original, ['A', 'B', 'C']);
});
test('header order may change but missing/duplicate/unknown headers are rejected', () => {
  const header = [...SCHEMA].reverse(), input = csvRows([header, sale().slice().reverse()]);
  assert.equal(importTransactions(input).records[0].transaction_id, 'S1');
  assert.throws(() => importTransactions(csvRows([[...SCHEMA, 'extra'], [...sale(), 'x']])));
});
test('one order with multiple lines has one order and gross-based AOV', () => {
  const data = importTransactions(csv([sale(), sale('S2', '20'), refund()]));
  assert.deepEqual(metrics(data.records), { grossCents: 3000, refundCents: 300, netCents: 2700, orders: 1, saleLines: 2, refundTransactions: 1, aovCents: 3000 });
});
test('refund-only selected period can have negative net with no orders or AOV', () => {
  const data = importTransactions(csv([sale(), refund()]));
  const view = filterRecords(data.records, { start: '2026-11-02', end: '2026-11-02' });
  assert.equal(metrics(view).netCents, -300); assert.equal(metrics(view).orders, 0); assert.equal(metrics(view).aovCents, null);
});
test('refunds resolve original sales even when a refund precedes its sale in file order', () => {
  const data = importTransactions(csv([refund(), sale()]));
  assert.equal(data.quality.accepted, 2); assert.equal(metrics(data.records).netCents, 700);
});
test('refund consistency and cumulative limits reject invalid rows without losing originals', () => {
  const wrongProduct = refund('R5'); wrongProduct[4] = 'Other';
  const data = importTransactions(csv([sale(), refund('R1', '6'), refund('R2', '5'), refund('R3', '1', '2026-10-31'), refund('R4', '1', '2026-11-02', 'ABSENT'), wrongProduct]));
  assert.equal(data.quality.accepted, 2);
  assert.deepEqual(new Set(data.rejected.map(r => r.code)), new Set(['refund_limit', 'refund_date', 'missing_sale', 'refund_mismatch']));
  assert.equal(metrics(data.records).refundCents, 600);
});
test('duplicate IDs retain first structurally valid candidate; bad syntax does not reserve IDs', () => {
  const data = importTransactions(csv([sale('S1', 'bad'), sale(), sale('S1', '20'), refund(), refund()]));
  assert.equal(data.quality.accepted, 2); assert.equal(data.quality.duplicates, 2); assert.equal(data.quality.invalid, 1);
  assert.equal(data.quality.input, data.quality.accepted + data.quality.rejected);
  assert.equal(metrics(data.records).grossCents, 1000);
});
test('order date/channel conflicts are visible rejections', () => {
  const other = sale('S2', '10', '2026-11-02');
  const data = importTransactions(csv([sale(), other]));
  assert.equal(data.quality.invalid, 1); assert.equal(data.rejected[0].code, 'order_conflict');
});
test('date filters include both boundary dates and preserve exact product/channel matching', () => {
  const rows = importTransactions(csv([sale(), sale('S2', '10', '2026-11-02', 'O2'), sale('S3', '10', '2026-11-03', 'O3')])).records;
  assert.equal(filterRecords(rows, { start: '2026-11-01', end: '2026-11-02', channel: 'Online', product: 'Lamp' }).length, 2);
  assert.equal(filterRecords(rows, { start: '2026-11-01', end: '2026-11-02', channel: 'online' }).length, 0);
  assert.throws(() => filterRecords(rows, { start: '2026-11-03', end: '2026-11-01' }));
});
test('previous period is equal-length inclusive and crosses month/year boundaries', () => {
  assert.deepEqual(previousPeriod({ start: '2026-01-01', end: '2026-01-07', channel: 'Retail' }), { start: '2025-12-25', end: '2025-12-31', channel: 'Retail' });
  assert.deepEqual(previousPeriod({ start: '2024-03-01', end: '2024-03-01' }), { start: '2024-02-29', end: '2024-02-29' });
});
test('zero/negative/undefined comparison baselines never manufacture growth percentages', () => {
  assert.equal(comparison(100, 0).percent, null); assert.equal(comparison(0, 0).kind, 'unchanged-zero');
  assert.equal(comparison(100, -20).kind, 'negative-baseline'); assert.equal(comparison(null, 100).kind, 'unavailable');
  assert.equal(comparison(150, 100).percent, 50); assert.equal(comparison(-50, 100).percent, -150);
});
test('time grouping keeps exact totals and caps chart to 30 bins, including refund-only periods', () => {
  const records = importTransactions(csv([sale(), refund()])).records;
  const series = timeSeries(records, '2026-10-01', '2026-12-31');
  assert.ok(series.bins.length <= 30);
  assert.equal(series.bins.reduce((sum, bin) => sum + bin.netCents, 0), 700);
  assert.equal(timeSeries(records, '2026-11-02', '2026-11-02').bins[0].netCents, -300);
});
test('formula-safe export protects formula starters while preserving quotes/newlines', () => {
  for (const value of ['=1+1', '+SUM(1,2)', '-formula', '@SUM(1)', '\t=1', '\r=1', '  =cmd']) assert.ok(csvCell(value).startsWith('"\''));
  assert.equal(csvCell('A"B'), '"A""B"');
  const data = importTransactions(csv([sale()]));
  assert.equal(importTransactions(exportTransactions(data.records)).records[0].cents, 1000);
  assert.match(exportQuality(data), /source_record/);
});
test('aggregate product totals reconcile with overall totals without counting refund-only orders', () => {
  const other = sale('S2', '20', '2026-11-01', 'O2'); other[4] = 'Mat';
  const data = importTransactions(csv([sale(), other, refund()]));
  assert.equal(summarizeBy(data.records, 'product').reduce((sum, group) => sum + group.netCents, 0), metrics(data.records).netCents);
});
test('deterministic demo includes both periods, linked refunds and exactly four visible rejected rows', () => {
  assert.equal(demoCSV(), demoCSV());
  const data = importTransactions(demoCSV());
  assert.equal(data.quality.rejected, 4); assert.equal(data.quality.duplicates, 1); assert.equal(data.quality.invalid, 3);
  assert.ok(data.records.some(r => r.type === 'refund'));
  const view = filterRecords(data.records, { start: '2026-11-01', end: '2026-11-30' });
  assert.ok(metrics(view).netCents > 0); assert.ok(data.quality.accepted > 200);
});
