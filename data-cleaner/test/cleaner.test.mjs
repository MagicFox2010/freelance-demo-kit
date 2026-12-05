import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cleanData, parseCsv, parseJsonStrict, serializeCsv, validateConfig } from '../src/cleaner.mjs';

test('CSV handles BOM, CRLF, commas, escaped quotes, and quoted newlines with source lines', () => {
  const result = parseCsv('\uFEFFsku,note\r\nA,"first, \"\"quoted\"\"\r\nsecond"\r\nB,end\r\n');
  assert.deepEqual(result.columns, ['sku', 'note']);
  assert.equal(result.rows.length, 2);
  assert.deepEqual(result.rows[0].original, { sku: 'A', note: 'first, "quoted"\r\nsecond' });
  assert.equal(result.rows[0].sourceLine, 2);
  assert.equal(result.rows[1].sourceLine, 4);
  assert.equal(result.rows[1].sourceRow, 3);
});

test('CSV accepts final empty fields and no newline; blank records are retained', () => {
  const result = parseCsv('a,b\nvalue,\n\nother,');
  assert.equal(result.rows.length, 3);
  assert.deepEqual(result.rows[0].original, { a: 'value', b: '' });
  assert.equal(result.rows[1].parseReasons[0].code, 'column_count');
  assert.deepEqual(result.rows[2].original, { a: 'other', b: '' });
  assert.equal(parseCsv('sku\n').rows.length, 0);
});

for (const [name, input, message] of [
  ['unterminated quote', 'a,b\n1,"hello', /unterminated/],
  ['quote in plain field', 'a,b\n1,ab"cd', /quote inside/],
  ['characters after quote', 'a,b\n1,"hello"oops', /after closing/],
  ['space after quote', 'a,b\n1,"hello" ', /after closing/],
  ['duplicate header', 'a,a\n1,2', /unique/],
  ['empty header', 'a,\n1,2', /nonempty/],
  ['empty file', '', /empty/],
]) {
  test(`CSV rejects ${name}`, () => assert.throws(() => parseCsv(input), message));
}

test('CSV serialization round-trips unusual text without losing quotes or newlines', () => {
  const rows = [{ sku: 'עברית', note: 'comma, quote" and\nnewline\r\n' }, { sku: '', note: '' }];
  const serialized = serializeCsv(rows, ['sku', 'note']);
  assert.deepEqual(parseCsv(serialized).rows.map((row) => row.original), rows);
});

test('Unicode normalization and trim are explicit; duplicates retain the original record', () => {
  const text = 'sku,name\n café , First \ncafe\u0301,Second\n';
  assert.equal(cleanData(text, 'csv', { dedupKey: ['sku'] }).cleaned.length, 2);
  const result = cleanData(text, 'csv', { trim: true, unicodeNormalization: 'NFC', dedupKey: ['sku'] });
  assert.deepEqual(result.cleaned, [{ sku: 'café', name: 'First' }]);
  assert.equal(result.rejected[0].original.sku, 'cafe\u0301');
  assert.equal(result.rejected[0].transformed.sku, 'café');
  assert.equal(result.rejected[0].reasons[0].duplicateOfSourceRow, 2);
  assert.equal(result.audit.counts.trimmedCells, 2);
  assert.equal(result.audit.counts.unicodeNormalizedCells, 1);
});

test('invalid rows do not reserve keys; missing required/dedup fields are explained', () => {
  const input = JSON.stringify([
    { sku: 'A', name: '' }, { sku: 'A', name: 'Valid' },
    { name: 'No SKU' }, { sku: ' ', name: 'Blank SKU' }, { sku: 'B', name: null },
  ]);
  const result = cleanData(input, 'json', { requiredFields: ['sku', 'name'], dedupKey: ['sku'] });
  assert.deepEqual(result.cleaned, [{ sku: 'A', name: 'Valid' }]);
  assert.equal(result.audit.counts.duplicateRows, 0);
  assert.equal(result.audit.counts.invalidRows, 4);
  assert.equal(result.rejected[1].original.name, 'No SKU');
  assert.ok(result.rejected[1].reasons.some((reason) => reason.code === 'missing_dedup_key'));
});

test('composite dedup keys do not collide on delimiters or scalar types', () => {
  const input = JSON.stringify([
    { a: 'x|y', b: 'z' }, { a: 'x', b: 'y|z' },
    { a: 1, b: false }, { a: '1', b: false }, { a: 1, b: false },
  ]);
  const result = cleanData(input, 'json', { dedupKey: ['a', 'b'] });
  assert.equal(result.cleaned.length, 4);
  assert.equal(result.rejected.length, 1);
  assert.equal(result.rejected[0].reasons[0].duplicateOfSourceRow, 3);
});

test('column mapping is exact and rejects loss-producing collisions or typos', () => {
  assert.deepEqual(cleanData('Code,Name\nA,Box', 'csv', {
    columnMap: { Code: 'sku' }, requiredFields: ['sku'],
  }).cleaned, [{ sku: 'A', Name: 'Box' }]);
  assert.throws(() => cleanData('a,b\n1,2', 'csv', { columnMap: { a: 'b' } }), /collision/);
  assert.throws(() => cleanData('a\n1', 'csv', { columnMap: { typo: 'b' } }), /unknown source/);
  assert.throws(() => cleanData('a\n1', 'csv', { requiredFields: ['typo'] }), /unknown output/);
});

test('JSON preserves heterogeneous flat objects and types; invalid rows are retained', () => {
  const input = '[{"id":"A","enabled":false,"count":0,"note":null},{"id":"B"},null,[],{"id":"C","nested":{}},42]';
  const result = cleanData(input, 'json', { requiredFields: ['id'] });
  assert.deepEqual(result.cleaned, [{ id: 'A', enabled: false, count: 0, note: null }, { id: 'B' }]);
  assert.equal(result.rejected.length, 4);
  assert.deepEqual(result.rejected.map((row) => row.original), [null, [], { id: 'C', nested: {} }, 42]);
  assert.equal(result.audit.counts.inputRows, result.cleaned.length + result.rejected.length);
});

test('JSON rejects duplicate (including escaped) keys, unsafe numbers, trailing text and bad syntax', () => {
  for (const text of ['[{"a":1,"a":2}]', '[{"a":1,"\\u0061":2}]']) {
    assert.throws(() => parseJsonStrict(text), /duplicate object key/);
  }
  for (const text of ['[9007199254740993]', '[1e999]']) assert.throws(() => parseJsonStrict(text), /safe JavaScript/);
  for (const text of ['[1e-999]', '[0.10000000000000001]', '[9007199254740991.1]']) {
    assert.throws(() => parseJsonStrict(text), /lose precision/);
  }
  for (const text of ['[01]', '[1,]', '{"a":}', '[true] trailing', '"bad\nstring"']) {
    assert.throws(() => parseJsonStrict(text), /Invalid JSON/);
  }
  assert.throws(() => cleanData('{"id":"A"}', 'json'), /array of flat/);
  assert.deepEqual(parseJsonStrict('\uFEFF[{"text":"a\\\"b\\\\c","ratio":1.25,"empty":null}]'),
    [{ text: 'a"b\\c', ratio: 1.25, empty: null }]);
  assert.deepEqual(parseJsonStrict('[1.2500,1.25e2,0e9999,0.1]'), [1.25, 125, 0, 0.1]);
});

test('JSON rejects negative zero before deduplication or output can change its sign', () => {
  for (const text of ['[{"id":-0},{"id":0}]', '[-0.0]', '[-0e3]']) {
    assert.throws(() => parseJsonStrict(text), /negative zero/);
  }
});

test('parsers remove exactly one BOM, retaining a second CSV header character', () => {
  assert.deepEqual(parseCsv('\uFEFF\uFEFFid\nvalue\n').columns, ['\uFEFFid']);
  assert.throws(() => parseJsonStrict('\uFEFF\uFEFF[]'), /Invalid JSON/);
});

test('CSV export preserves a real leading U+FEFF header through a second parse', () => {
  const original = parseCsv('\uFEFF\uFEFFid\nvalue\n');
  const exported = serializeCsv(original.rows.map((row) => row.original), original.columns);
  const roundTrip = parseCsv(exported);
  assert.deepEqual(roundTrip.columns, original.columns);
  assert.deepEqual(roundTrip.rows.map((row) => row.original), original.rows.map((row) => row.original));
});

test('special object keys remain data, without prototype pollution', () => {
  const result = cleanData('[{"__proto__":"A","constructor":"B","id":"C"}]', 'json');
  assert.equal(Object.hasOwn(result.cleaned[0], '__proto__'), true);
  assert.equal(result.cleaned[0].__proto__, 'A');
  assert.equal({}.polluted, undefined);
  const config = parseJsonStrict('{"columnMap":{"__proto__":"key"}}');
  assert.deepEqual(cleanData('[{"__proto__":"A"}]', 'json', config).cleaned, [{ key: 'A' }]);
});

test('configuration rejects silent fallbacks and unknown options', () => {
  for (const config of [{ trim: 'true' }, { trim: null }, { dedupKey: null },
    { columnMap: [] }, { requiredFields: ['id', 'id'] }, { trimm: true }, { unicodeNormalization: 'NFKC' }]) {
    assert.throws(() => validateConfig(config));
  }
  assert.equal(validateConfig({}).trim, false);
});

for (const format of ['csv', 'json']) {
  test(`synthetic ${format} inventory reconciles every record and preserves rejected originals`, async () => {
    const input = await readFile(new URL(`../fixtures/inventory.${format}`, import.meta.url), 'utf8');
    const config = JSON.parse(await readFile(new URL('../fixtures/config.json', import.meta.url), 'utf8'));
    const result = cleanData(input, format, config);
    assert.equal(result.audit.counts.inputRows, 9);
    assert.equal(result.audit.counts.acceptedRows, 4);
    assert.equal(result.audit.counts.rejectedRows, 5);
    assert.equal(result.audit.counts.duplicateRows, 2);
    assert.equal(result.audit.counts.invalidRows, 3);
    assert.deepEqual(result.cleaned.map((row) => row.sku), ['A-01', 'A-02', 'קופסה-04', 'café-05']);
    if (format === 'csv') assert.equal(result.rejected.at(-1).original.at(-1), 'Do not silently truncate');
    else assert.deepEqual(result.rejected.at(-1).original.Location, { bin: 'Shelf 8' });
  });
}
