import { importTransactions, filterRecords, metrics, previousPeriod, comparison, summarizeBy, timeSeries, dateString, dayNumber, exportTransactions, exportQuality, MAX_BYTES } from './core.mjs';
import { demoCSV } from './demo.mjs';

const $ = id => document.getElementById(id);
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const money = cents => cents === null ? '—' : currency.format(cents / 100);
const integer = number => number.toLocaleString('en-US');
const shortDate = value => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const state = { dataset: null, filtered: [], filters: null, page: 0, ascending: false, period: '30' };
const PAGE_SIZE = 10;
let toastTimer;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function toast(text) {
  clearTimeout(toastTimer); $('toast').textContent = text; $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3300);
}
function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = element('a'); link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function showImport(show = true) {
  $('import-panel').hidden = !show; $('toggle-import').setAttribute('aria-expanded', String(show));
}
function setOptions(id, names, label) {
  const target = $(id); target.replaceChildren();
  const all = element('option', label); all.value = ''; target.append(all);
  for (const name of names) { const option = element('option', name); option.value = name; target.append(option); }
}
function choosePeriod(period) {
  state.period = period;
  const dataset = state.dataset;
  const last = dataset.maxDay ?? dayNumber('2026-11-30');
  const first = period === 'all' ? dataset.minDay ?? last - 29 : last - Number(period) + 1;
  $('start-date').value = dateString(first); $('end-date').value = dateString(last);
  document.querySelectorAll('[data-period]').forEach(button => {
    const selected = button.dataset.period === period;
    button.classList.toggle('selected', selected); button.setAttribute('aria-pressed', String(selected));
  });
  state.page = 0; render();
}
function setDataset(dataset, isDemo) {
  state.dataset = dataset; state.page = 0;
  setOptions('channel-filter', dataset.channels, 'All channels');
  setOptions('product-filter', dataset.products, 'All products');
  $('dataset-name').textContent = dataset.name;
  $('accepted-label').textContent = `· ${integer(dataset.quality.accepted)} accepted records`;
  $('dataset-badge').textContent = isDemo ? 'Fictitious demo data' : 'Your local CSV';
  $('nav-rejected').textContent = dataset.quality.rejected;
  $('quality-summary').textContent = dataset.quality.rejected ? `${integer(dataset.quality.rejected)} records need review` : 'All records passed validation';
  renderQuality(); choosePeriod('30');
}
function renderComparison(id, current, previous) {
  const node = $(id), result = comparison(current, previous);
  node.replaceChildren(); node.className = 'comparison';
  if (result.kind === 'unavailable') { node.textContent = 'No order-value comparison'; return; }
  if (result.kind === 'unchanged-zero') { node.textContent = 'No change · both periods zero'; return; }
  if (result.kind === 'zero-baseline') { node.textContent = 'No percentage · prior period zero'; return; }
  if (result.kind === 'negative-baseline') { node.textContent = 'No percentage · prior period negative'; return; }
  const sign = result.percent > 0 ? '+' : '';
  node.classList.add(result.percent >= 0 ? 'positive' : 'negative');
  node.append(element('strong', `${sign}${result.percent.toFixed(1)}%`), element('span', 'vs previous period'));
}
function render() {
  const filters = { start: $('start-date').value, end: $('end-date').value, channel: $('channel-filter').value, product: $('product-filter').value };
  let rows, previous;
  try {
    if (filters.start < '1900-01-01' || filters.end > '2100-12-31') throw new Error('Choose a date range between 1900 and 2100.');
    rows = filterRecords(state.dataset.records, filters); previous = previousPeriod(filters);
  } catch (error) {
    $('filter-error').textContent = error.message; $('filter-error').hidden = false;
    $('dashboard-results').hidden = true; $('export-transactions').disabled = true;
    return;
  }
  $('filter-error').hidden = true; $('dashboard-results').hidden = false; $('export-transactions').disabled = rows.length === 0;
  state.filters = filters; state.filtered = rows;
  const now = metrics(rows), before = metrics(filterRecords(state.dataset.records, previous));
  $('metric-net').textContent = money(now.netCents); $('metric-gross').textContent = money(now.grossCents);
  $('metric-orders').textContent = integer(now.orders); $('metric-aov').textContent = money(now.aovCents);
  $('metric-refund-note').textContent = `${money(now.refundCents)} refunded · ${integer(now.refundTransactions)} refund records`;
  renderComparison('compare-net', now.netCents, before.netCents); renderComparison('compare-gross', now.grossCents, before.grossCents);
  renderComparison('compare-orders', now.orders, before.orders); renderComparison('compare-aov', now.aovCents, before.aovCents);
  $('comparison-context').textContent = `Comparing ${filters.start} – ${filters.end} with ${previous.start} – ${previous.end}. Same channel and product filters; equal-length periods. Quick ranges end at the latest accepted transaction.`;
  $('trend-period').textContent = `${shortDate(filters.start)} – ${shortDate(filters.end)} · ${dayNumber(filters.end) - dayNumber(filters.start) + 1} days`;
  $('live-summary').textContent = `${rows.length} transaction records. Net revenue ${money(now.netCents)}. ${now.orders} orders.`;
  renderTrend(); renderChannels(); renderProducts(); renderTransactions();
}
const SVG = 'http://www.w3.org/2000/svg';
function svgNode(tag, attrs, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}
function renderTrend() {
  if (!state.filters) return;
  const target = $('trend-chart'), series = timeSeries(state.filtered, state.filters.start, state.filters.end);
  const width = Math.max(290, target.clientWidth - 32), height = 235;
  const left = 49, right = width - 12, top = 14, bottom = 198;
  const positive = Math.max(100, ...series.bins.map(b => b.grossCents)) * 1.14;
  const negative = -Math.max(0, ...series.bins.map(b => b.refundCents)) * 1.25;
  const y = value => top + (positive - value) / (positive - negative) * (bottom - top);
  const gap = (right - left) / series.bins.length;
  const x = index => left + gap * (index + .5);
  const svg = svgNode('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-labelledby': 'chart-title chart-description' });
  svg.append(svgNode('title', { id: 'chart-title' }, 'Gross sales, refunds and net revenue over time'));
  svg.append(svgNode('desc', { id: 'chart-description' }, `${series.step === 1 ? 'Daily' : `${series.step}-day grouped`} values in USD. Sales extend above zero; refunds below. Net is a dark green line. Expand View chart data for exact values.`));
  const ticks = negative < 0 ? [positive / 1.14, 0, negative / 1.25] : [positive / 1.14, positive / 2.28, 0];
  for (const tick of ticks) {
    svg.append(svgNode('line', { x1: left, x2: right, y1: y(tick), y2: y(tick), stroke: tick === 0 ? '#c4d0c1' : '#e9eee6', 'stroke-dasharray': tick === 0 ? '' : '3 4' }));
    svg.append(svgNode('text', { x: left - 8, y: y(tick) + 3, fill: '#73816f', 'font-size': 9, 'text-anchor': 'end' }, compact.format(tick / 100)));
  }
  series.bins.forEach((bin, index) => {
    const w = Math.max(2, gap * .62);
    if (bin.grossCents) svg.append(svgNode('rect', { x: x(index) - w / 2, y: y(bin.grossCents), width: w, height: Math.max(0, y(0) - y(bin.grossCents)), rx: 2, fill: '#aecba6' }));
    if (bin.refundCents) svg.append(svgNode('rect', { x: x(index) - w / 2, y: y(0), width: w, height: y(-bin.refundCents) - y(0), rx: 1, fill: '#d58d75' }));
    if (index === 0 || index === series.bins.length - 1 || index % Math.max(1, Math.ceil(series.bins.length / 4)) === 0) {
      svg.append(svgNode('text', { x: x(index), y: bottom + 22, fill: '#73816f', 'font-size': 9, 'text-anchor': index === 0 ? 'start' : index === series.bins.length - 1 ? 'end' : 'middle' }, shortDate(bin.date)));
    }
  });
  svg.append(svgNode('polyline', { points: series.bins.map((bin, i) => `${x(i)},${y(bin.netCents)}`).join(' '), fill: 'none', stroke: '#246047', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
  target.replaceChildren(svg);
  if (!state.filtered.length) target.append(element('p', 'No transactions match these filters. Change the date range, channel or product.', 'small-note'));
  const tbody = $('chart-table'); tbody.replaceChildren();
  for (const bin of series.bins) {
    const row = element('tr'); row.append(element('td', `${bin.date}${series.step > 1 ? ` (+${series.step - 1} days, clipped to range)` : ''}`));
    for (const key of ['grossCents', 'refundCents', 'netCents']) row.append(element('td', money(bin[key]), 'number'));
    tbody.append(row);
  }
}
function renderChannels() {
  const target = $('channel-chart'); target.replaceChildren();
  let groups = summarizeBy(state.filtered, 'channel');
  if (!groups.length) { target.append(element('p', 'No channel data in this view.', 'empty-state')); return; }
  groups.sort((a, b) => b.grossCents - a.grossCents);
  if (groups.length > 6) groups = [...groups.slice(0, 5), { name: `Other ${groups.length - 5} channels`, grossCents: groups.slice(5).reduce((sum, g) => sum + g.grossCents, 0) }];
  const total = groups.reduce((sum, group) => sum + group.grossCents, 0);
  for (const group of groups) {
    const percent = total ? group.grossCents / total * 100 : 0;
    const row = element('div', undefined, 'channel-row'), top = element('div', undefined, 'channel-row-top');
    top.append(element('span', group.name), element('strong', money(group.grossCents)));
    const track = element('div', undefined, 'channel-bar'), fill = element('div', undefined, 'channel-fill');
    track.setAttribute('aria-hidden', 'true'); fill.style.width = `${percent}%`; track.append(fill);
    row.append(top, track, element('small', `${percent.toFixed(1)}% of gross sales`)); target.append(row);
  }
}
function emptyRow(target, columns, message) {
  const row = element('tr'), cell = element('td', message, 'empty-state'); cell.colSpan = columns; row.append(cell); target.append(row);
}
function renderProducts() {
  const target = $('products-table'); target.replaceChildren();
  const groups = summarizeBy(state.filtered, 'product');
  if (!groups.length) { emptyRow(target, 5, 'No products match the current filters.'); return; }
  for (const [index, group] of groups.slice(0, 25).entries()) {
    const row = element('tr'), first = element('td'), label = element('div', undefined, 'product-cell');
    label.append(element('span', String(index + 1).padStart(2, '0'), 'product-mark'), element('span', group.name)); first.append(label); row.append(first);
    row.append(element('td', integer(group.orders), 'number'), element('td', money(group.grossCents), 'number'), element('td', money(group.refundCents), 'number refund-value'), element('td', money(group.netCents), 'number net-cell')); target.append(row);
  }
  if (groups.length > 25) emptyRow(target, 5, `Showing the top 25 of ${groups.length} products. Export CSV includes all filtered transactions.`);
}
function renderTransactions() {
  const rows = [...state.filtered].sort((a, b) => (state.ascending ? 1 : -1) * (a.day - b.day) || a.sourceRow - b.sourceRow);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE)); state.page = Math.min(state.page, pages - 1);
  const target = $('transactions-table'); target.replaceChildren();
  for (const record of rows.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE)) {
    const row = element('tr'), id = element('td'), kind = element('td');
    id.append(element('span', record.transaction_id, 'transaction-id'), element('span', record.order_id, 'order-id'));
    kind.append(element('span', record.type === 'sale' ? 'Sale' : 'Refund', `type-pill ${record.type}`));
    row.append(id, element('td', record.date), element('td', record.product), element('td', record.channel), kind, element('td', money(record.type === 'sale' ? record.cents : -record.cents), `number ${record.type === 'refund' ? 'refund-value' : ''}`)); target.append(row);
  }
  if (!rows.length) emptyRow(target, 6, 'No matching transactions. Try All dates or remove a filter.');
  $('transaction-count').textContent = `${integer(rows.length)} records in the current date, channel and product filters`;
  $('page-label').textContent = rows.length ? `${state.page * PAGE_SIZE + 1}–${Math.min((state.page + 1) * PAGE_SIZE, rows.length)} of ${integer(rows.length)}` : '0 records';
  $('previous-page').disabled = state.page === 0; $('next-page').disabled = state.page >= pages - 1;
  $('sort-date').textContent = state.ascending ? 'Oldest first ↑' : 'Newest first ↓';
  $('sort-date').setAttribute('aria-label', `Sort transactions by date ${state.ascending ? 'descending' : 'ascending'}`);
}
function renderQuality() {
  const { quality, rejected } = state.dataset, counts = $('quality-counts'); counts.replaceChildren();
  for (const [key, label] of [['input', 'Input records'], ['accepted', 'Accepted'], ['duplicates', 'Duplicate IDs'], ['invalid', 'Other issues']]) {
    const box = element('div', undefined, `quality-item ${['duplicates', 'invalid'].includes(key) && quality[key] ? 'warn' : ''}`);
    box.append(element('strong', integer(quality[key])), element('span', label)); counts.append(box);
  }
  $('quality-details-label').textContent = rejected.length ? `Inspect ${integer(rejected.length)} excluded records` : 'No excluded records';
  $('quality-detail-note').textContent = rejected.length > 20 ? 'Showing the first 20 issues. The exported quality report includes every excluded row and its original values.' : 'The exported quality report includes original values and exact CSV record/line numbers.';
  const target = $('quality-table'); target.replaceChildren();
  for (const record of rejected.slice(0, 20)) {
    const row = element('tr'); row.append(element('td', `${record.row} (line ${record.line})`), element('td', record.code.replaceAll('_', ' '), 'issue-tag'), element('td', record.reason)); target.append(row);
  }
  if (!rejected.length) emptyRow(target, 3, 'Every transaction passed the stated checks. This does not verify source accuracy or accounting completeness.');
  $('export-quality').disabled = false;
}

$('toggle-import').addEventListener('click', () => showImport($('import-panel').hidden));
$('close-import').addEventListener('click', () => { showImport(false); $('toggle-import').focus(); });
$('sidebar-import').addEventListener('click', event => { event.preventDefault(); showImport(true); $('import-panel').scrollIntoView({ block: 'start' }); });
$('download-sample').addEventListener('click', () => { download('signal-desk-sample.csv', demoCSV()); toast('Sample downloaded. It includes four intentional data-quality examples.'); });
$('reset-demo').addEventListener('click', () => { setDataset(importTransactions(demoCSV(), 'Studio Supply sample'), true); $('import-error').hidden = true; $('import-status').textContent = 'Demo restored.'; toast('Fictitious demo data restored.'); });
$('file-input').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  $('import-error').hidden = true; $('import-status').textContent = 'Reading and validating…'; event.target.disabled = true;
  try {
    if (file.size > MAX_BYTES) throw new Error('Choose a file no larger than 2 MB.');
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.arrayBuffer()); }
    catch { throw new Error('This file is not valid UTF-8. Re-export it as UTF-8 CSV.'); }
    const dataset = importTransactions(text, file.name);
    setDataset(dataset, false);
    $('import-status').textContent = `${dataset.quality.accepted} accepted; ${dataset.quality.rejected} need review.`;
    toast('CSV loaded locally. Review the data-quality counts.');
  } catch (error) {
    $('import-status').textContent = '';
    $('import-error').textContent = `${error.message} File not loaded; the current dataset is unchanged.`; $('import-error').hidden = false;
  } finally { event.target.disabled = false; event.target.value = ''; }
});
document.querySelectorAll('[data-period]').forEach(button => button.addEventListener('click', () => choosePeriod(button.dataset.period)));
for (const id of ['start-date', 'end-date', 'channel-filter', 'product-filter']) $(id).addEventListener('change', () => {
  if (id.endsWith('date')) { state.period = ''; document.querySelectorAll('[data-period]').forEach(button => { button.classList.remove('selected'); button.setAttribute('aria-pressed', 'false'); }); }
  state.page = 0; render();
});
$('quality-jump').addEventListener('click', () => { $('quality-details').open = true; $('quality').scrollIntoView({ block: 'start' }); });
$('export-transactions').addEventListener('click', () => { download(`signal-desk-${state.filters.start}-to-${state.filters.end}.csv`, exportTransactions(state.filtered)); toast(`${state.filtered.length} filtered records exported. Formula-like text is protected.`); });
$('export-quality').addEventListener('click', () => { download('signal-desk-quality-report.csv', exportQuality(state.dataset)); toast('Quality report exported for the entire imported file.'); });
$('previous-page').addEventListener('click', () => { state.page--; renderTransactions(); });
$('next-page').addEventListener('click', () => { state.page++; renderTransactions(); });
$('sort-date').addEventListener('click', () => { state.ascending = !state.ascending; state.page = 0; renderTransactions(); });
document.querySelectorAll('.nav-link').forEach(link => link.addEventListener('click', () => {
  document.querySelectorAll('.nav-link').forEach(item => { item.classList.toggle('active', item === link); if (item === link) item.setAttribute('aria-current', 'location'); else item.removeAttribute('aria-current'); });
}));
setDataset(importTransactions(demoCSV(), 'Studio Supply sample'), true);
let resizeFrame;
new ResizeObserver(() => { cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(renderTrend); }).observe($('trend-chart'));
