// Layout-independent item reader. It ignores headings and looks only for what
// item lines share: quantity x rate (less discount, or plus tax) = amount, with
// those three figures sitting in the same three columns down the bill.
import type { Word } from './parse-bill';

export type CoreItem = {
  billName: string; qty: number; rate: number; amount: number;
  discount: number; gst: number | null;
  qtyCalculated: boolean; rateCalculated: boolean;
};

const GST = [0.25, 3, 5, 12, 18, 28, 40];
const HALF_GST = [1.5, 2.5, 6, 9, 14, 20];
const UNIT = /^(?:nos?\.?|pcs?\.?|pkt\.?|box|btl|strips?|units?|kgs?|ltr|mtr)$/i;
const SUMMARY = /\b(?:total|sub ?total|cgst|sgst|igst|round(?:ed|ing)? ?off|balance|rupees|discount|freight)\b/i;

type Num = { value: number; decimal: boolean; word: Word; x: number; right: number };
type Match = { q: Num; r: Num; a: Num; discount: number; gst: number | null; weight: number; rate?: number };

export function readNumber(text: string): { value: number; decimal: boolean } | null {
  let t = text.trim().replace(/^(?:₹|rs\.?|inr|\$)\s*/i, '').replace(/[|\]\[]/g, '').replace(/(?:\s*(?:%|\/-))$/, '')
    .replace(/^[Il](?=\d{2,}[.,]\d)/, '1');
  // "890,00" is a decimal comma; "1,960" and "1,00,000.00" are digit grouping.
  if (/^\d+,\d{2}$/.test(t)) t = t.replace(',', '.');
  t = t.replace(/,/g, '');
  if (!/^\d+(?:\.\d+)?$/.test(t) || t.replace('.', '').length > 9) return null;
  return { value: Number(t), decimal: t.includes('.') };
}

const centerY = (w: Word) => w.y + w.height / 2;

// ML Kit often breaks "11960.00" at the faint decimal point into "11960" and "00".
export function joinSplitDecimals(words: Word[]): Word[] {
  const used = new Set<Word>();
  const whole = words.filter(w => /^\d[\d,]*$/.test(w.text));
  const joined = new Map<Word, Word>();
  for (const paise of words.filter(w => /^[0Oo]{2}$/.test(w.text))) {
    const left = whole.find(w => !joined.has(w) && w !== paise && Math.abs(centerY(w) - centerY(paise)) <= w.height * 0.6 &&
      paise.x - (w.x + w.width) >= -2 && paise.x - (w.x + w.width) <= w.height * 0.8);
    if (!left) continue;
    used.add(paise);
    joined.set(left, { ...left, text: `${left.text}.00`, width: paise.x + paise.width - left.x });
  }
  return words.filter(w => !used.has(w)).map(w => joined.get(w) ?? w);
}
const close = (computed: number, amount: number) => Math.abs(computed - amount) <= Math.max(0.05, amount * 0.001);

function explain(q: Num, r: Num, a: Num, row: Num[]): Omit<Match, 'q' | 'r' | 'a'> | null {
  if (q.value <= 0 || r.value <= 0 || a.value <= 0 || q.value > 100000) return null;
  const gross = q.value * r.value;
  if (close(gross, a.value)) return { discount: 0, gst: null, weight: 1 };
  // A rate read without its decimal point: "521" for 5.21.
  if (!r.decimal && r.value >= 100 && close(gross / 100, a.value)) return { discount: 0, gst: null, rate: r.value / 100, weight: 0.8 };
  const others = row.filter(n => n !== q && n !== r && n !== a);
  for (const d of others)
    if (d.value > 0 && d.value < 90 && close(gross * (1 - d.value / 100), a.value)) return { discount: d.value, gst: null, weight: 0.9 };
  for (const g of GST) if (close(gross * (1 + g / 100), a.value)) return { discount: 0, gst: g, weight: 0.5 };
  return null;
}

function rowGst(row: Num[], used: Num[]): number | null {
  // GST is printed to the right of the rate; a matching figure on the left is an MRP.
  const others = row.filter(n => !used.includes(n) && n.x > used[used.length - 1].x);
  const full = others.find(n => GST.includes(n.value));
  if (full) return full.value;
  const halves = others.filter(n => HALF_GST.includes(n.value));
  // CGST and SGST printed as two equal percentages.
  return halves.length === 2 && halves[0].value === halves[1].value ? halves[0].value * 2 : null;
}

export function readItems(words: Word[]): CoreItem[] {
  const valid = words.filter(w => w.text.trim() && w.width > 0 && w.height > 0);
  if (valid.length < 3) return [];
  const heights = valid.map(w => w.height).sort((a, b) => a - b);
  const h = heights[heights.length >> 1];
  const nums: Num[] = valid.flatMap(word => {
    const n = readNumber(word.text);
    // Six or more bare digits are HSN, phone or PIN codes, never a quantity or price.
    return n && !(!n.decimal && n.value >= 100000) ? [{ ...n, word, x: word.x + word.width / 2, right: word.x + word.width }] : [];
  });
  const same = (a: Num, b: Num) => Math.abs(a.right - b.right) <= h * 2.5;

  // Try each photo angle; keep the one under which most rows add up in the same columns.
  let best: { slope: number; rows: Match[]; score: number } | null = null;
  for (let step = 0; step <= 40; step++) {
    for (const slope of step ? [step * 0.003, -step * 0.003] : [0]) {
      const level = (n: Num) => centerY(n.word) - slope * n.x;
      const matches: Match[] = [];
      for (const a of nums) {
        if (a.value < 1) continue;
        const row = nums.filter(n => n !== a && n.x < a.x && Math.abs(level(n) - level(a)) <= h * 0.55);
        for (const q of row) for (const r of row) {
          // Quantity is printed left of the rate on purchase bills.
          if (q === r || q.x >= r.x) continue;
          const found = explain(q, r, a, row);
          if (found) matches.push({ q, r, a, ...found });
        }
      }
      for (const seed of matches) {
        const rows: Match[] = [];
        const fitting = matches.filter(m => same(m.q, seed.q) && same(m.r, seed.r) && same(m.a, seed.a))
          .sort((x, y) => y.weight - x.weight);
        for (const m of fitting)
          if (!rows.some(o => o.a === m.a || Math.abs(level(o.a) - level(m.a)) < h * 0.55)) rows.push(m);
        const score = rows.reduce((s, m) => s + m.weight + (m.r.decimal ? 0.05 : 0) + (m.a.decimal ? 0.05 : 0), 0)
          + seed.a.right / 1e6;
        if (!best || score > best.score) best = { slope, rows, score };
      }
    }
  }
  // One matching line can be a coincidence unless the figures look like money.
  if (!best || (best.rows.length === 1 && !(best.rows[0].a.decimal && best.rows[0].q.value !== 1))) return [];

  const { rows } = best;
  // Figure columns sit close together, so they fix the angle only roughly. Settle it
  // with every word on the item lines, without breaking the matched figures apart.
  let slope = best.slope, tightest = -1;
  for (let step = -60; step <= 60; step++) {
    const s = step * 0.002;
    const at = (w: Word) => centerY(w) - s * (w.x + w.width / 2);
    if (rows.some(m => Math.abs(at(m.q.word) - at(m.a.word)) > h * 0.55 || Math.abs(at(m.r.word) - at(m.a.word)) > h * 0.55)) continue;
    const fit = rows.reduce((sum, m) => sum + valid.reduce((n, w) => n + Math.max(0, 1 - Math.abs(at(w) - at(m.a.word)) / (h * 0.6)), 0), 0);
    if (fit > tightest) { tightest = fit; slope = s; }
  }
  const level = (w: Word) => centerY(w) - slope * (w.x + w.width / 2);
  const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
  const qx = median(rows.map(m => m.q.right)), rx = median(rows.map(m => m.r.right)), ax = median(rows.map(m => m.a.right));
  const top = Math.min(...rows.map(m => level(m.a.word))), bottom = Math.max(...rows.map(m => level(m.a.word)));

  type Line = { y: number; qty: number; rate: number; amount: number; discount: number; gst: number | null; qtyCalculated: boolean; rateCalculated: boolean };
  const lines: Line[] = rows.map(m => ({
    y: level(m.a.word), qty: m.q.value, rate: m.rate ?? m.r.value, amount: m.a.value, discount: m.discount,
    gst: m.gst ?? rowGst(nums.filter(n => Math.abs(level(n.word) - level(m.a.word)) <= h * 0.55), [m.q, m.a, m.r]),
    qtyCalculated: false, rateCalculated: false,
  }));
  // Lines where one of quantity or rate was not read: work it out from the other two.
  const pitch = lines.length > 1 ? median(lines.map(l => l.y).sort((a, b) => a - b).slice(1).map((y, i, all) => y - (i ? all[i - 1] : top))) : h * 2;
  const reach = Math.max(pitch || 0, h * 2) * 2;
  for (const a of nums.filter(n => Math.abs(n.right - ax) <= h * 2 && a_free(n))) {
    const y = level(a.word);
    if (y < top - reach || y > bottom + reach || lines.some(l => Math.abs(l.y - y) < h * 0.8)) continue;
    const row = nums.filter(n => n !== a && Math.abs(level(n.word) - y) <= h * 0.55);
    const nearest = (x: number) => row.filter(n => Math.abs(n.right - x) <= h * 1.5).sort((m, n) => Math.abs(m.right - x) - Math.abs(n.right - x))[0];
    const q = nearest(qx), r = nearest(rx) === q ? undefined : nearest(rx);
    const qty = q?.value ?? (r ? a.value / r.value : 0);
    const rate = r?.value ?? (q ? a.value / q.value : 0);
    const whole = q ? true : Math.abs(qty - Math.round(qty)) < 0.001 && qty >= 1;
    if ((!q && !r) || (q && r) || !whole || !(rate > 0) || !(qty > 0)) continue;
    lines.push({ y, qty: q ? q.value : Math.round(qty), rate: Math.round(rate * 100) / 100, amount: a.value, discount: 0,
      gst: rowGst(row, [a, ...(q ? [q] : []), ...(r ? [r] : [])]), qtyCalculated: !q, rateCalculated: !r });
  }
  function a_free(n: Num) { return n.value >= 1 && !rows.some(m => m.a === n); }
  lines.sort((a, b) => a.y - b.y);

  // Names: the first run of text on the left of the figure columns.
  const limit = Math.min(...rows.map(m => m.q.word.x), ...rows.map(m => m.r.word.x));
  const left = valid.filter(w => w.x + w.width <= limit + h && !UNIT.test(w.text)).sort((a, b) => level(a) - level(b));
  const textRows: Word[][] = [];
  for (const w of left) {
    const last = textRows[textRows.length - 1];
    if (last && level(w) - level(last[0]) < h * 0.6) last.push(w);
    else textRows.push([w]);
  }
  const names = textRows.flatMap(row => {
    const segments: Word[][] = [];
    for (const w of row.sort((a, b) => a.x - b.x)) {
      const segment = segments[segments.length - 1], previous = segment?.[segment.length - 1];
      // HSN and other long codes end the description.
      if (/^\d{4,}$/.test(w.text)) { segments.push([]); continue; }
      if (previous && w.x - (previous.x + previous.width) <= h * 2.5) segment.push(w);
      else segments.push([w]);
    }
    const text = segments.find(s => /[a-z]{3}/i.test(s.map(w => w.text).join('')))?.map(w => w.text).join(' ')
      .replace(/^\d{1,3}[.)]?\s+/, '').trim();
    return text && !/^pack(?:ing)?(?![a-hj-z])/i.test(text) ? [{ y: level(row[0]), text }] : [];
  });
  const used = new Set<object>();
  return lines.flatMap(({ y, ...line }) => {
    const name = names.filter(n => !used.has(n) && Math.abs(n.y - y) <= h * 1.6)
      .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
    if (!name || SUMMARY.test(name.text) || /^(?:product|description|item|particulars)(?: name)?$/i.test(name.text)) return [];
    used.add(name);
    return [{ billName: name.text, ...line }];
  });
}
