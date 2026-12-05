import { SCHEMA, csvRows, dayNumber, dateString, decimalUSD } from './core.mjs';

export function demoCSV() {
  const rows = [], products = [['Arc monitor arm', 12900], ['Orbit desk lamp', 8900], ['Studio desk mat', 3900], ['Field notebook', 2450]], channels = ['Online store', 'Retail', 'Wholesale'];
  const start = dayNumber('2026-10-02');
  let serial = 1;
  for (let day = 0; day < 60; day++) {
    const count = 3 + (day % 4) + (day >= 30 ? 1 : 0);
    for (let line = 0; line < count; line++) {
      const [product, base] = products[(day + line * 3) % products.length];
      const id = `TX-${String(serial++).padStart(4, '0')}`;
      const order = `ORD-${String(day * 10 + Math.floor(line / 2) + 1000)}`;
      const channel = channels[day % 3];
      const cents = base * (1 + (day + line) % 3);
      const date = dateString(start + day);
      rows.push([id, order, date, channel, product, 'sale', decimalUSD(cents), '']);
      if ((day * 5 + line) % 17 === 0 && day < 57) rows.push([`RF-${id}`, order, dateString(start + day + 2), channel, product, 'refund', decimalUSD(Math.round(cents / 2)), id]);
    }
  }
  rows.push([...rows[8]]);
  rows.push(['TX-BAD-DATE', 'ORD-FAIL-1', '2026-11-31', 'Online store', 'Orbit desk lamp', 'sale', '89.00', '']);
  rows.push(['TX-BAD-AMOUNT', 'ORD-FAIL-2', '2026-11-30', 'Retail', 'Studio desk mat', 'sale', '39.999', '']);
  rows.push(['RF-ORPHAN', 'ORD-MISSING', '2026-11-28', 'Retail', 'Field notebook', 'refund', '24.50', 'TX-MISSING']);
  return csvRows([SCHEMA, ...rows]);
}
