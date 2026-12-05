export const SCHEMA = ['transaction_id', 'order_id', 'date', 'channel', 'product', 'type', 'amount_usd', 'refund_of'];
export const DAY = 86400000;
export const MAX_ROWS = 10000;
export const MAX_BYTES = 2 * 1024 * 1024;
export class DataError extends Error {}

export function dayNumber(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new DataError('Use dates in YYYY-MM-DD format.');
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1000 || year > 9999) throw new DataError('Date year is outside the supported range.');
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) throw new DataError(`Invalid calendar date: ${value}.`);
  return date.getTime() / DAY;
}
export const dateString = day => new Date(day * DAY).toISOString().slice(0, 10);
export function parseCents(value) {
  if (!/^(?:0|[1-9]\d{0,7})(?:\.\d{1,2})?$/.test(value)) throw new DataError('Amount must be a positive USD decimal with no more than two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (cents <= 0 || cents > 1000000000) throw new DataError('Amount must be greater than zero and at most $10,000,000.');
  return cents;
}
export const decimalUSD = cents => `${cents < 0 ? '-' : ''}${Math.trunc(Math.abs(cents) / 100)}.${String(Math.abs(cents % 100)).padStart(2, '0')}`;

export function parseCSV(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_BYTES) throw new DataError('Choose a UTF-8 CSV file up to 2 MB.');
  text = text.replace(/^\uFEFF/u, '');
  if (!text) throw new DataError('The CSV is empty. Download the sample for the required header.');
  const records = [];
  let cells = [], value = '', quoted = false, closed = false, started = false, line = 1, firstLine = 1;
  function cell() { cells.push(value); value = ''; closed = false; started = false; }
  function row() {
    cell(); records.push({ cells, line: firstLine, row: records.length + 1 }); cells = [];
    if (records.length > MAX_ROWS + 1) throw new DataError(`CSV supports at most ${MAX_ROWS.toLocaleString()} transaction records.`);
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else {
        value += char;
        if (char === '\r') { if (text[i + 1] === '\n') { value += '\n'; i++; } line++; }
        else if (char === '\n') line++;
      }
    } else if (char === ',') cell();
    else if (char === '\r' || char === '\n') {
      row(); if (char === '\r' && text[i + 1] === '\n') i++;
      firstLine = ++line;
    } else if (closed) throw new DataError(`Unexpected text after a closing quote on line ${line}.`);
    else if (char === '"') {
      if (started) throw new DataError(`Unexpected quote on line ${line}.`);
      quoted = true; started = true;
    } else { value += char; started = true; }
  }
  if (quoted) throw new DataError(`Unclosed quoted field beginning at line ${firstLine}.`);
  if (cells.length || value.length || closed || started) row();
  const header = records.shift()?.cells;
  if (!header || header.length !== SCHEMA.length || new Set(header).size !== header.length || SCHEMA.some(key => !header.includes(key))) {
    throw new DataError(`The header must contain exactly: ${SCHEMA.join(', ')}. Column order may vary.`);
  }
  return records.map(record => ({ ...record, original: record.cells.length === header.length ? Object.fromEntries(header.map((key, i) => [key, record.cells[i]])) : record.cells }));
}

export function importTransactions(text, name = 'Imported CSV') {
  const parsed = parseCSV(text), rejected = [], candidates = [], seen = new Set();
  const reject = (row, code, reason) => rejected.push({ row: row.row, line: row.line, code, reason, original: row.original });
  for (const row of parsed) {
    if (row.cells.length !== SCHEMA.length) { reject(row, 'column_count', `Expected 8 fields; found ${row.cells.length}.`); continue; }
    const data = row.original;
    try {
      for (const key of ['transaction_id', 'order_id', 'channel', 'product']) {
        if (!data[key].trim() || data[key].length > 80 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(data[key])) throw new DataError(`${key} must contain 1-80 readable characters.`);
        if (data[key] !== data[key].trim()) throw new DataError(`${key} has leading or trailing whitespace; correct it in the source.`);
      }
      const day = dayNumber(data.date);
      if (data.date < '1900-01-01' || data.date > '2100-12-31') throw new DataError('Transaction dates must be between 1900 and 2100.');
      if (!['sale', 'refund'].includes(data.type)) throw new DataError('type must be sale or refund.');
      const cents = parseCents(data.amount_usd);
      if (data.type === 'sale' && data.refund_of !== '') throw new DataError('A sale must have an empty refund_of field.');
      if (data.type === 'refund' && (!data.refund_of.trim() || data.refund_of !== data.refund_of.trim())) throw new DataError('A refund must name its original sale transaction_id in refund_of.');
      if (seen.has(data.transaction_id)) { reject(row, 'duplicate_id', `Repeated transaction_id: ${data.transaction_id}. The first structurally valid occurrence is retained for validation.`); continue; }
      seen.add(data.transaction_id);
      candidates.push({ ...data, day, cents, sourceRow: row.row, sourceLine: row.line, source: row });
    } catch (error) { reject(row, 'invalid_record', error.message); }
  }
  const sales = new Map(), orderMeta = new Map(), accepted = [], refunds = [];
  for (const record of candidates) {
    if (record.type === 'refund') { refunds.push(record); continue; }
    const existing = orderMeta.get(record.order_id);
    if (existing && (existing.date !== record.date || existing.channel !== record.channel)) {
      reject(record.source, 'order_conflict', 'Sale lines in the same order must share their date and channel.'); continue;
    }
    orderMeta.set(record.order_id, record); sales.set(record.transaction_id, record); accepted.push(record);
  }
  const refunded = new Map();
  refunds.sort((a, b) => a.day - b.day || a.sourceRow - b.sourceRow);
  for (const record of refunds) {
    const sale = sales.get(record.refund_of);
    if (!sale) { reject(record.source, 'missing_sale', 'The referenced sale is absent or rejected. Include the original sale in this file.'); continue; }
    if (record.day < sale.day) { reject(record.source, 'refund_date', 'A refund cannot occur before its sale.'); continue; }
    if (['order_id', 'channel', 'product'].some(key => record[key] !== sale[key])) {
      reject(record.source, 'refund_mismatch', 'Refund order, channel and product must match its referenced sale.'); continue;
    }
    const total = (refunded.get(sale.transaction_id) ?? 0) + record.cents;
    if (total > sale.cents) { reject(record.source, 'refund_limit', 'Cumulative refunds exceed the original sale amount.'); continue; }
    refunded.set(sale.transaction_id, total); accepted.push(record);
  }
  accepted.sort((a, b) => a.sourceRow - b.sourceRow);
  const records = accepted.map(({ source, ...record }) => record);
  rejected.sort((a, b) => a.row - b.row);
  const dates = records.map(r => r.day);
  const duplicates = rejected.filter(r => r.code === 'duplicate_id').length;
  return { name, records, rejected, quality: { input: parsed.length, accepted: records.length, rejected: rejected.length, duplicates, invalid: rejected.length - duplicates },
    minDay: dates.length ? Math.min(...dates) : null, maxDay: dates.length ? Math.max(...dates) : null,
    channels: [...new Set(records.map(r => r.channel))].sort(), products: [...new Set(records.map(r => r.product))].sort() };
}

export function filterRecords(records, { start, end, channel = '', product = '' }) {
  const from = dayNumber(start), to = dayNumber(end);
  if (from > to) throw new DataError('Start date must be on or before end date.');
  return records.filter(r => r.day >= from && r.day <= to && (!channel || r.channel === channel) && (!product || r.product === product));
}
export function metrics(records) {
  let grossCents = 0, refundCents = 0, saleLines = 0, refundTransactions = 0;
  const orders = new Set();
  for (const record of records) {
    if (record.type === 'sale') { grossCents += record.cents; saleLines++; orders.add(record.order_id); }
    else { refundCents += record.cents; refundTransactions++; }
  }
  return { grossCents, refundCents, netCents: grossCents - refundCents, orders: orders.size, saleLines, refundTransactions,
    aovCents: orders.size ? Math.round(grossCents / orders.size) : null };
}
export function previousPeriod({ start, end, ...rest }) {
  const a = dayNumber(start), b = dayNumber(end);
  if (a > b) throw new DataError('Start date must be on or before end date.');
  return { ...rest, start: dateString(a - (b - a + 1)), end: dateString(a - 1) };
}
export function comparison(current, previous) {
  if (current === null || previous === null) return { kind: 'unavailable', difference: null, percent: null };
  if (previous === 0) return { kind: current === 0 ? 'unchanged-zero' : 'zero-baseline', difference: current, percent: null };
  if (previous < 0) return { kind: 'negative-baseline', difference: current - previous, percent: null };
  return { kind: 'percent', difference: current - previous, percent: (current - previous) / previous * 100 };
}
export function summarizeBy(records, key) {
  const groups = new Map();
  for (const record of records) { if (!groups.has(record[key])) groups.set(record[key], []); groups.get(record[key]).push(record); }
  return [...groups].map(([name, rows]) => ({ name, ...metrics(rows) })).sort((a, b) => b.netCents - a.netCents || a.name.localeCompare(b.name));
}
export function timeSeries(records, start, end) {
  const first = dayNumber(start), last = dayNumber(end);
  if (first > last) throw new DataError('Start date must be on or before end date.');
  const step = Math.max(1, Math.ceil((last - first + 1) / 30));
  const bins = Array.from({ length: Math.ceil((last - first + 1) / step) }, (_, i) => ({ day: first + i * step, date: dateString(first + i * step), grossCents: 0, refundCents: 0, netCents: 0 }));
  for (const row of records) {
    if (row.day < first || row.day > last) continue;
    const bin = bins[Math.floor((row.day - first) / step)];
    if (row.type === 'sale') bin.grossCents += row.cents; else bin.refundCents += row.cents;
    bin.netCents = bin.grossCents - bin.refundCents;
  }
  return { step, bins };
}
export function csvCell(value) {
  let text = String(value ?? '');
  if (/^[=+\-@]/u.test(text.trimStart()) || /^[\t\r\n]/u.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
export function csvRows(rows) { return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
export function exportTransactions(records) {
  return csvRows([SCHEMA, ...records.map(record => SCHEMA.map(key => key === 'amount_usd' ? decimalUSD(record.cents) : record[key]))]);
}
export function exportQuality(dataset) {
  return csvRows([['source_record', 'source_line', 'reason_code', 'reason', 'original_values'], ...dataset.rejected.map(r => [r.row, r.line, r.code, r.reason, JSON.stringify(r.original)])]);
}
