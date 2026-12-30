// Turns OCR words with positions into bill fields using fixed rules (no LLM).
// Layouts differ between vendors, so anything not found is left blank for the user to fill.
import type { Invoice, Item, Master, Match } from '../data/mock';

export type Word = { text: string; x: number; y: number; width: number; height: number };

type Column = 'name' | 'pack' | 'batch' | 'expiry' | 'qty' | 'free' | 'mrp' | 'rate' | 'discount' | 'gst' | 'amount' | 'other';
type Header = { col: Column; left: number; right: number };

const HEADINGS: [Column, RegExp][] = [
  ['name', /^(product|item|description|particulars|medicine)/],
  ['pack', /^(pack|packing)$/],
  ['batch', /^(batch|bno|batchno)/],
  ['expiry', /^(exp|expiry|expdt)/],
  ['free', /^(free|fr|sch|scheme)$/],
  ['qty', /^(qty|quantity)/],
  ['mrp', /^mrp/],
  ['rate', /^(rate|ptr|prate)$/],
  ['discount', /^(disc|dis|discount)/],
  ['gst', /^(gst|tax)/],
  ['amount', /^(amount|amt|value)/],
  ['other', /^(hsn|hsncode|sn|sno|sl|slno|mfg|mfr)$/],
];

/** Groups words that sit on the same printed line, top to bottom, left to right. */
export function toRows(words: Word[]): Word[][] {
  const rows: { y: number; words: Word[] }[] = [];
  for (const w of [...words].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2))) {
    const y = w.y + w.height / 2;
    const row = rows[rows.length - 1];
    if (row && Math.abs(y - row.y) < w.height * 0.6) {
      row.words.push(w);
      row.y = row.words.reduce((s, x) => s + x.y + x.height / 2, 0) / row.words.length;
    } else rows.push({ y, words: [w] });
  }
  return rows.map((r) => r.words.sort((a, b) => a.x - b.x));
}

const text = (row: Word[]) => row.map((w) => w.text).join(' ');

function findHeader(row: Word[]): Header[] | null {
  const found: Header[] = [];
  for (const w of row) {
    const key = w.text.toLowerCase().replace(/[^a-z]/g, '');
    const col = HEADINGS.find(([, re]) => re.test(key))?.[0];
    if (col && (col === 'other' || !found.some((h) => h.col === col))) {
      found.push({ col, left: w.x, right: w.x + w.width });
    }
  }
  return found.some((h) => h.col === 'name') && found.length >= 4 ? found : null;
}

function splitColumns(row: Word[], header: Header[]) {
  const cells: Partial<Record<Column, string>> = {};
  for (const w of row) {
    const center = w.x + w.width / 2;
    let i = 0;
    while (i < header.length - 1) {
      const next = header[i + 1];
      // Names are long, so the name column runs right up to the next heading.
      const edge = header[i].col === 'name' ? next.left - w.height : (header[i].right + next.left) / 2;
      if (center < edge) break;
      i++;
    }
    const col = header[i].col;
    cells[col] = cells[col] ? `${cells[col]} ${w.text}` : w.text;
  }
  return cells;
}

export function toNumber(s = '') {
  const m = s.replace(/,/g, '').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : 0;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Returns MM/YY, or the original text so the user can correct it. */
export function toExpiry(s = '') {
  const t = s.trim();
  const named = t.match(/^([a-z]{3})[\s\-/.]*(\d{2}|\d{4})$/i);
  if (named) {
    const month = MONTHS.indexOf(named[1].toLowerCase()) + 1;
    if (month) return `${String(month).padStart(2, '0')}/${named[2].slice(-2)}`;
  }
  const num = t.match(/^(\d{1,2})[\-/.](\d{2}|\d{4})$/);
  return num ? `${num[1].padStart(2, '0')}/${num[2].slice(-2)}` : t;
}

const bigrams = (s: string) => {
  const out = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
};

const clean = (s: string) =>
  s.toUpperCase().replace(/\b(TAB|TABS|TABLET|CAP|CAPS|CAPSULE|SYP|MG|ML|GM|G)\b/g, ' ').replace(/[^A-Z0-9]/g, '');

export function matchMaster(name: string, list: Master[]): { code: string | null; match: Match } {
  const a = bigrams(clean(name));
  const scored = list
    .map((m) => {
      const b = bigrams(clean(m.name));
      const common = [...a].filter((x) => b.has(x)).length;
      const sameStrength = (name.match(/\d+/g) ?? []).join() === (m.name.match(/\d+/g) ?? []).join();
      // A different strength must never be matched automatically.
      return { code: m.code, score: (a.size + b.size ? (2 * common) / (a.size + b.size) : 0) * (sameStrength ? 1 : 0.7) };
    })
    .sort((x, y) => y.score - x.score);
  const [best, second] = scored;
  if (best && best.score >= 0.8 && best.score - (second?.score ?? 0) >= 0.1) return { code: best.code, match: 'matched' };
  return { code: null, match: best && best.score >= 0.45 ? 'ambiguous' : 'unmatched' };
}

export function parseBill(pages: Word[][], vendors: Master[], medicines: Master[]): { invoice: Invoice; items: Item[] } {
  const items: Item[] = [];
  const allRows: string[] = [];
  let header: Header[] | null = null;

  for (const words of pages) {
    let inTable = false;
    for (const row of toRows(words)) {
      const line = text(row);
      allRows.push(line);
      const found = findHeader(row);
      if (found) {
        header = found;
        inTable = true;
        continue;
      }
      if (/\b(sub\s*total|grand\s*total|total|net\s*(amount|payable))\b/i.test(line)) inTable = false;
      if (!inTable || !header) continue;

      const c = splitColumns(row, header);
      const billName = (c.name ?? '').replace(/^\d{1,3}[.)]?\s+/, '').trim();
      const qty = toNumber(c.qty);
      const rate = toNumber(c.rate);
      const mrp = toNumber(c.mrp);
      if (!/[a-z]{2}/i.test(billName) || (!qty && !rate && !mrp)) continue;

      items.push({
        id: `ocr-${items.length + 1}`,
        billName,
        ...matchMaster(billName, medicines),
        pack: c.pack ?? '',
        batch: c.batch ?? '',
        expiry: toExpiry(c.expiry),
        qty,
        free: toNumber(c.free),
        mrp,
        rate,
        discount: toNumber(c.discount),
        gst: toNumber(c.gst),
      });
    }
  }

  const all = allRows.join('\n');
  const gstin = all.toUpperCase().match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b/)?.[0] ?? '';
  const number = all.match(/(?:invoice|inv|bill)[ \t]*(?:no|number|#)[ \t.:\-#]*([A-Z0-9/\-]*\d[A-Z0-9/\-]*)/i)?.[1] ?? '';
  // Real day and month only, and not a slice of a longer code such as BPD/26-27/1184.
  const datePattern = /(?<![\w/\-.])(0?[1-9]|[12]\d|3[01])[\-/.](0?[1-9]|1[0-2])[\-/.](20\d{2}|\d{2})(?![\w/\-.])/;
  const dated = allRows.find((l) => /date|dt\b/i.test(l) && datePattern.test(l));
  const d = (dated ?? all).match(datePattern);
  const date = d ? `${d[1].padStart(2, '0')}/${d[2].padStart(2, '0')}/${d[3].length === 2 ? `20${d[3]}` : d[3]}` : '';
  const totalLine = [...allRows].reverse().find((l) => /(grand\s*total|net\s*(amount|payable)|total\s*amount)/i.test(l));
  const printedTotal = toNumber(totalLine?.replace(/,/g, '').match(/\d+(\.\d+)?(?=\D*$)/)?.[0]);
  const vendorOnBill = allRows.find((l) => /[a-z]{3}/i.test(l) && !/^\W*(tax|gst)?\s*invoice\W*$/i.test(l)) ?? '';
  const byGstin = vendors.find((v) => v.detail === gstin);
  const vendor = byGstin ? { code: byGstin.code, match: 'matched' as const } : matchMaster(vendorOnBill, vendors);

  return {
    invoice: { vendorOnBill, vendorCode: vendor.code, vendorMatch: vendor.match, gstin, number, date, printedTotal },
    items,
  };
}
