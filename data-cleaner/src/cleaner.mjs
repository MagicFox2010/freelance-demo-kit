/** Strict, dependency-free parsing and explicit, auditable transformations. */

export class DataError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DataError';
  }
}

const own = (object, key) => Object.hasOwn(object, key);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isScalar = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value);
const isMissing = (value) => value === undefined || value === null ||
  (typeof value === 'string' && value.trim() === '');

/** Comma-separated UTF-8 text. Quoted line endings are preserved exactly. */
export function parseCsv(text) {
  if (typeof text !== 'string') throw new DataError('CSV input must be text.');
  text = text.replace(/^\uFEFF/, '');
  if (text.length === 0) throw new DataError('CSV input is empty; a header is required.');
  const records = [];
  let fields = [], field = '', state = 'start', line = 1, startLine = 1;
  const endField = () => { fields.push(field); field = ''; state = 'start'; };
  const endRecord = () => {
    endField();
    records.push({ fields, sourceRow: records.length + 1, sourceLine: startLine });
    fields = [];
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (state === 'quoted') {
      if (char === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else state = 'closed';
      } else {
        field += char;
        if (char === '\r') {
          if (text[i + 1] === '\n') { field += '\n'; i++; }
          line++;
        } else if (char === '\n') line++;
      }
      continue;
    }
    if (char === ',') { endField(); continue; }
    if (char === '\r' || char === '\n') {
      endRecord();
      if (char === '\r' && text[i + 1] === '\n') i++;
      line++;
      startLine = line;
      continue;
    }
    if (state === 'closed') {
      throw new DataError(`Malformed CSV at line ${line}: unexpected character after closing quote.`);
    }
    if (char === '"') {
      if (state !== 'start') throw new DataError(`Malformed CSV at line ${line}: quote inside unquoted field.`);
      state = 'quoted';
    } else { field += char; state = 'unquoted'; }
  }
  if (state === 'quoted') throw new DataError(`Malformed CSV: unterminated quoted field starting in record at line ${startLine}.`);
  // A final line ending terminates a record; it does not introduce a phantom row.
  if (fields.length || field.length || state !== 'start') endRecord();
  const header = records.shift();
  if (!header || header.fields.some((name) => name.trim() === '')) {
    throw new DataError('CSV headers must be nonempty.');
  }
  if (new Set(header.fields).size !== header.fields.length) throw new DataError('CSV headers must be unique.');
  const columns = header.fields;
  return {
    columns,
    rows: records.map((record) => ({
      sourceRow: record.sourceRow,
      sourceLine: record.sourceLine,
      original: record.fields.length === columns.length
        ? Object.fromEntries(columns.map((name, index) => [name, record.fields[index]]))
        : record.fields,
      parseReasons: record.fields.length === columns.length ? [] : [{
        code: 'column_count', expected: columns.length, actual: record.fields.length,
      }],
    })),
  };
}

function decimalIdentity(token) {
  const negative = token.startsWith('-');
  const [mantissa, exponent = '0'] = token.replace(/^-/, '').toLowerCase().split('e');
  const [integer, fraction = ''] = mantissa.split('.');
  const digits = (integer + fraction).replace(/^0+/, '');
  if (!digits) return '0';
  const trailingZeros = /0*$/.exec(digits)[0].length;
  return `${negative ? '-' : ''}${digits.slice(0, digits.length - trailingZeros)}e${
    BigInt(exponent) - BigInt(fraction.length) + BigInt(trailingZeros)}`;
}

/** Reject duplicate keys and numeric values that cannot round-trip as JSON numbers. */
export function parseJsonStrict(text) {
  if (typeof text !== 'string') throw new DataError('JSON input must be text.');
  text = text.replace(/^\uFEFF/, '');
  let cursor = 0;
  const fail = (message) => { throw new DataError(`Invalid JSON near character ${cursor + 1}: ${message}`); };
  const space = () => { while (/[\x20\t\r\n]/.test(text[cursor] ?? '\0')) cursor++; };
  const string = () => {
    const start = cursor++;
    while (cursor < text.length) {
      const char = text[cursor++];
      if (char === '\\') cursor++;
      else if (char === '"') {
        try { return JSON.parse(text.slice(start, cursor)); }
        catch { fail('invalid string.'); }
      }
    }
    fail('unterminated string.');
  };
  const value = (depth = 0) => {
    if (depth > 64) fail('nesting exceeds 64 levels.');
    space();
    const char = text[cursor];
    if (char === '"') { string(); return; }
    if (char === '[' || char === '{') {
      const object = char === '{', closing = object ? '}' : ']';
      const keys = new Set();
      cursor++; space();
      if (text[cursor] === closing) { cursor++; return; }
      while (true) {
        space();
        if (object) {
          if (text[cursor] !== '"') fail('expected an object key.');
          const key = string();
          if (keys.has(key)) fail(`duplicate object key ${JSON.stringify(key)}.`);
          keys.add(key); space();
          if (text[cursor++] !== ':') fail('expected colon.');
        }
        value(depth + 1); space();
        if (text[cursor] === closing) { cursor++; return; }
        if (text[cursor++] !== ',') fail(`expected comma or ${closing}.`);
      }
    }
    for (const literal of ['true', 'false', 'null']) {
      if (text.startsWith(literal, cursor)) { cursor += literal.length; return; }
    }
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(cursor));
    if (!match) fail('expected a value.');
    const number = Number(match[0]);
    if (Object.is(number, -0)) fail('negative zero would lose its sign; encode it as a string.');
    if (!Number.isFinite(number) || (Number.isInteger(number) && !Number.isSafeInteger(number))) {
      fail('number exceeds safe JavaScript range; encode exact identifiers as strings.');
    }
    const nonzeroMantissa = /[1-9]/.test(match[0].split(/[eE]/)[0]);
    if ((number === 0 && nonzeroMantissa) || decimalIdentity(match[0]) !== decimalIdentity(String(number))) {
      fail('number would lose precision; encode the exact value as a string.');
    }
    cursor += match[0].length;
  };
  value(); space();
  if (cursor !== text.length) fail('trailing content.');
  try { return JSON.parse(text); }
  catch { fail('invalid JSON syntax.'); }
}

export function parseJsonRows(text) {
  const data = parseJsonStrict(text);
  if (!Array.isArray(data)) throw new DataError('JSON input must be an array of flat objects.');
  const columns = [...new Set(data.filter(isObject).flatMap(Object.keys))];
  if (columns.some((name) => name.trim() === '')) throw new DataError('JSON column names must be nonempty.');
  return {
    columns,
    rows: data.map((original, index) => ({
      sourceRow: index + 1,
      original,
      parseReasons: !isObject(original) ? [{ code: 'not_an_object' }]
        : Object.values(original).every(isScalar) ? [] : [{ code: 'non_flat_object' }],
    })),
  };
}

export function validateConfig(config) {
  if (!isObject(config)) throw new DataError('Config must be an object.');
  const allowed = ['trim', 'columnMap', 'dedupKey', 'requiredFields', 'unicodeNormalization'];
  for (const key of Object.keys(config)) if (!allowed.includes(key)) throw new DataError(`Unknown config option: ${key}`);
  const normalized = {
    trim: own(config, 'trim') ? config.trim : false,
    columnMap: own(config, 'columnMap') ? config.columnMap : {},
    dedupKey: own(config, 'dedupKey') ? config.dedupKey : [],
    requiredFields: own(config, 'requiredFields') ? config.requiredFields : [],
    unicodeNormalization: config.unicodeNormalization ?? null,
  };
  if (typeof normalized.trim !== 'boolean') throw new DataError('trim must be boolean.');
  if (!isObject(normalized.columnMap) || Object.entries(normalized.columnMap).some(([key, target]) =>
    key.trim() === '' || typeof target !== 'string' || target.trim() === '')) {
    throw new DataError('columnMap must map nonempty source column names to nonempty strings.');
  }
  for (const key of ['dedupKey', 'requiredFields']) {
    const names = normalized[key];
    if (!Array.isArray(names) || names.some((name) => typeof name !== 'string' || name.trim() === '') ||
      new Set(names).size !== names.length) throw new DataError(`${key} must be an array of unique, nonempty column names.`);
  }
  if (![null, 'NFC'].includes(normalized.unicodeNormalization)) throw new DataError('unicodeNormalization must be null or "NFC".');
  return normalized;
}

export function cleanData(text, format, configuration = {}) {
  const config = validateConfig(configuration);
  const parsed = format === 'csv' ? parseCsv(text)
    : format === 'json' ? parseJsonRows(text) : (() => { throw new DataError('Format must be csv or json.'); })();
  const sourceColumns = parsed.columns;
  for (const column of Object.keys(config.columnMap)) {
    if (!sourceColumns.includes(column)) throw new DataError(`columnMap references unknown source column: ${column}`);
  }
  const renamed = (column) => own(config.columnMap, column) ? config.columnMap[column] : column;
  const columns = sourceColumns.map(renamed);
  if (new Set(columns).size !== columns.length) throw new DataError('columnMap creates a column-name collision.');
  for (const column of [...config.requiredFields, ...config.dedupKey]) {
    if (!columns.includes(column)) throw new DataError(`Config references unknown output column: ${column}`);
  }
  const counts = {
    inputRows: parsed.rows.length, acceptedRows: 0, rejectedRows: 0,
    duplicateRows: 0, invalidRows: 0, trimmedCells: 0, unicodeNormalizedCells: 0,
    renamedColumns: sourceColumns.filter((column) => renamed(column) !== column).length,
  };
  const cleaned = [], rejected = [], seen = new Map(), reasonCounts = {};
  for (const row of parsed.rows) {
    const reasons = [...row.parseReasons];
    let transformed;
    if (!reasons.length) {
      transformed = Object.fromEntries(Object.entries(row.original).map(([column, original]) => {
        let cell = original;
        if (typeof cell === 'string') {
          if (config.trim) {
            const trimmed = cell.trim();
            if (trimmed !== cell) counts.trimmedCells++;
            cell = trimmed;
          }
          if (config.unicodeNormalization) {
            const normalized = cell.normalize(config.unicodeNormalization);
            if (normalized !== cell) counts.unicodeNormalizedCells++;
            cell = normalized;
          }
        }
        return [renamed(column), cell];
      }));
      for (const field of config.requiredFields) {
        if (!own(transformed, field) || isMissing(transformed[field])) reasons.push({ code: 'missing_required', field });
      }
      for (const field of config.dedupKey) {
        if (!own(transformed, field) || isMissing(transformed[field])) reasons.push({ code: 'missing_dedup_key', field });
      }
      if (!reasons.length && config.dedupKey.length) {
        // A typed array encoding avoids collisions from separators or string/number coercion.
        const key = JSON.stringify(config.dedupKey.map((column) => transformed[column]));
        if (seen.has(key)) reasons.push({ code: 'duplicate_key', duplicateOfSourceRow: seen.get(key) });
        else seen.set(key, row.sourceRow);
      }
    }
    if (reasons.length) {
      rejected.push({ sourceRow: row.sourceRow,
        ...(row.sourceLine === undefined ? {} : { sourceLine: row.sourceLine }),
        reasons, original: row.original,
        ...(transformed === undefined ? {} : { transformed }),
      });
      counts.rejectedRows++;
      if (reasons.some((reason) => reason.code === 'duplicate_key')) counts.duplicateRows++;
      else counts.invalidRows++;
      for (const reason of reasons) reasonCounts[reason.code] = (reasonCounts[reason.code] ?? 0) + 1;
    } else { cleaned.push(transformed); counts.acceptedRows++; }
  }
  return { cleaned, rejected, audit: { version: 1, format, columns, config, counts, reasonCounts } };
}

export function serializeCsv(rows, columns) {
  const quote = (value) => {
    const text = value == null ? '' : String(value);
    // A real U+FEFF at the start of a header must not become an encoding BOM.
    return /[",\r\n]/.test(text) || text.startsWith('\uFEFF') ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [columns, ...rows.map((row) => columns.map((column) => row[column]))]
    .map((record) => record.map(quote).join(',')).join('\r\n') + '\r\n';
}
