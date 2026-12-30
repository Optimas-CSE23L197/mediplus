// Position-based invoice parsing. Do not infer unreadable values or auto-select fuzzy medicine matches.
import type { Invoice, Item, Master, Match } from '../data/mock';

export type Word = { text: string; x: number; y: number; width: number; height: number };
type Column = 'name' | 'pack' | 'hsn' | 'batch' | 'expiry' | 'qty' | 'free' | 'mrp' | 'rate' | 'discount' | 'gst' | 'cgst' | 'sgst' | 'igst' | 'amount' | 'other';
type Header = { col: Column; left: number; right: number };
const HEADINGS: [Column, RegExp][] = [
  ['name', /^(product(?:name)?|item(?:name)?|description|particulars|medicine(?:name)?|drug(?:name)?)$/],
  ['pack', /^(pack|packing|packsize)$/],
  ['batch', /^(batch|bno|batchno|batchnumber)$/],
  ['expiry', /^(exp|expiry|expdt|expdate|expirydate)$/],
  ['free', /^(free|fr|sch|scheme|freeqty)$/],
  ['qty', /^(qty|quantity|qnty|billedqty)$/],
  ['mrp', /^mrp$/],
  ['rate', /^(rate|ptr|prate|purchaserate|unitrate)$/],
  ['discount', /^(disc|dis|discount|discpercent)$/],
  ['cgst', /^cgst$/], ['sgst', /^sgst$/], ['igst', /^igst$/],
  ['gst', /^(gst|tax|gstpercent)$/],
  ['amount', /^(amount|amt|value|netamount|netamt|linetotal)$/],
  ['hsn', /^(hsn|hsncode)$/],
  ['other', /^(sn|sno|sl|slno|mfg|mfr|manufacture|manufacturer|serialno)$/],
];

const centerY = (w: Word) => w.y + w.height / 2;
export function toRows(words: Word[]): Word[][] {
  const rows: { y: number; height: number; words: Word[] }[] = [];
  const valid = words.filter(w => w.text.trim() && [w.x,w.y,w.width,w.height].every(Number.isFinite) && w.width > 0 && w.height > 0);
  for (const w of [...valid].sort((a, b) => centerY(a) - centerY(b))) {
    const y = centerY(w);
    const row = rows[rows.length - 1];
    if (row && Math.abs(y - row.y) <= Math.min(w.height, row.height) * 0.55) {
      row.words.push(w);
      row.y = row.words.reduce((s, x) => s + centerY(x), 0) / row.words.length;
      row.height = row.words.reduce((s, x) => s + x.height, 0) / row.words.length;
    } else rows.push({ y, height: w.height, words: [w] });
  }
  return rows.map(r => r.words.sort((a, b) => a.x - b.x));
}
const text = (row: Word[]) => row.map(w => w.text).join(' ');
const heading = (s: string) => HEADINGS.find(([, re]) => re.test(s.toLowerCase().replace(/[^a-z]/g, '')))?.[0];

function findHeader(row: Word[]): Header[] | null {
  const found: Header[] = [];
  for (let i = 0; i < row.length; i++) {
    const w = row[i], next = row[i+1];
    let col = heading(w.text);
    let right = w.x + w.width;
    // Combine nearby two-word headings, e.g. "Free Qty", "Batch No".
    if (next && next.x - right <= Math.max(w.height, next.height) * 1.2) {
      const joined = heading(w.text + next.text);
      if (joined) { col = joined; right = next.x + next.width; i++; }
    }
    if (col && (col === 'other' || !found.some(h => h.col === col))) found.push({ col, left:w.x, right });
  }
  return found.some(h => h.col === 'name') && found.some(h => h.col === 'qty') && found.length >= 4 ? found : null;
}
function splitColumns(row: Word[], header: Header[]) {
  const cells: Partial<Record<Column, string>> = {};
  for (const w of row) {
    const center = w.x + w.width / 2;
    let i = 0;
    while (i < header.length - 1) {
      const next = header[i+1];
      const edge = header[i].col === 'name' ? next.left - w.height * 0.5 : (header[i].right + next.left) / 2;
      if (center < edge) break;
      i++;
    }
    const col = header[i].col;
    cells[col] = cells[col] ? `${cells[col]} ${w.text}` : w.text;
  }
  return cells;
}

/** Strict numeric parsing: a blank/garbled cell is not the same thing as a printed zero. */
export function toNumber(s = ''): number | null {
  const t = s.trim().replace(/^(?:₹|Rs\.?|INR)\s*/i, '').replace(/\s*%$/, '').replace(/,/g, '');
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
export function toExpiry(s = '') {
  const t = s.trim();
  const named = t.match(/^([a-z]{3})[\s\-/.]*(\d{2}|\d{4})$/i);
  if (named) {
    const month = MONTHS.indexOf(named[1].toLowerCase()) + 1;
    if (month) return `${String(month).padStart(2,'0')}/${named[2].slice(-2)}`;
  }
  const num = t.match(/^(0?[1-9]|1[0-2])[\s\-/.]+(\d{2}|\d{4})$/);
  return num ? `${num[1].padStart(2,'0')}/${num[2].slice(-2)}` : t;
}
const bigrams = (s: string) => new Set(Array.from({length: Math.max(0,s.length-1)}, (_,i) => s.slice(i,i+2)));
const canonical = (s: string) => s.toUpperCase()
  .replace(/\b(?:TABLETS?|TABS?)\b/g,'TAB').replace(/\b(?:CAPSULES?|CAPS?)\b/g,'CAP')
  .replace(/\b(?:SYRUP|SYP)\b/g,'SYP').replace(/[^A-Z0-9]/g,'');
const packKey = (s: string) => s.toUpperCase().replace(/\b(?:TABLETS?|TABS?|CAPSULES?|CAPS?|PCS?|UNITS?)\b/g,'').replace(/['’]S\b/g,'').replace(/[^A-Z0-9]/g,'');
const scoreName = (a: string,b: string) => {
  const x = bigrams(canonical(a)), y = bigrams(canonical(b));
  return x.size+y.size ? 2*[...x].filter(k => y.has(k)).length/(x.size+y.size) : 0;
};
/** Only exact, unique product name + compatible pack can be selected automatically. */
export function matchMaster(name: string, list: Master[], pack?: string): {code:string|null; match:Match} {
  if (!name.trim()) return {code:null,match:'unmatched'};
  const isMedicine = pack !== undefined;
  const exact = list.filter(m => canonical(m.name) === canonical(name) &&
    (!isMedicine || (!!packKey(pack!) && packKey(pack!) === packKey(m.detail))));
  if (exact.length === 1) return {code:exact[0].code,match:'matched'};
  if (exact.length > 1 || list.some(m => scoreName(name,m.name) >= 0.45 || canonical(m.name) === canonical(name))) return {code:null,match:'ambiguous'};
  return {code:null,match:'unmatched'};
}

const footer = /^(?:sub\s*total|grand\s*total|total(?:\s+(?:amount|qty|quantity|items|tax|gst))?|net\s*(?:amount|payable)|round\s*off|tax\s*summary|amount\s+in\s+words)(?:\s|:|$)/i;
export function parseBill(pages: Word[][], vendors: Master[], medicines: Master[]): {invoice:Invoice;items:Item[]} {
  const items: Item[] = [];
  const allRows: string[] = [];
  const warnings: string[] = [];
  const headerRows: string[] = [];
  for (const [pageIndex,words] of pages.entries()) {
    let header: Header[] | null = null;
    let inTable = false;
    const count = items.length;
    for (const row of toRows(words)) {
      const line = text(row); allRows.push(line);
      const found = findHeader(row);
      if (found) { header = found; inTable = true; continue; }
      if (pageIndex === 0 && !header) headerRows.push(line);
      if (footer.test(line.trim())) { inTable = false; continue; }
      if (!inTable || !header) continue;
      const c = splitColumns(row,header);
      const billName = (c.name ?? '').replace(/^\d{1,3}[.)]?\s+/,'').trim();
      const scheme = (c.qty ?? '').trim().match(/^(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)$/);
      const qty = toNumber(scheme?.[1] ?? c.qty);
      if (scheme && c.free && toNumber(c.free) !== toNumber(scheme[2])) warnings.push(`Page ${pageIndex+1}: free quantity differs from the printed scheme; verify manually.`);
      const rate = toNumber(c.rate), mrp = toNumber(c.mrp), printedAmount = toNumber(c.amount);
      if (!/[a-z]{2}/i.test(billName)) {
        if (qty !== null || rate !== null || mrp !== null || printedAmount !== null)
          warnings.push(`Page ${pageIndex+1}: a row has numeric values but no readable medicine name.`);
        continue;
      }
      if (qty === null && rate === null && mrp === null && printedAmount === null && !c.batch && !c.expiry) {
        warnings.push(`Page ${pageIndex+1}: check possible wrapped or unreadable row: ${billName}`);
        continue;
      }
      // CGST/SGST are not assumed to be rates: many invoices print tax amounts instead.
      const gst = toNumber(c.gst);
      if (gst === null && (c.cgst || c.sgst || c.igst)) warnings.push('Check GST percentages manually; separate tax columns may contain rupee amounts.');
      items.push({
        id:`ocr-${items.length+1}`, billName, ...matchMaster(billName,medicines,c.pack ?? ''),
        pack:c.pack ?? '', hsn:c.hsn ?? '', batch:c.batch ?? '', expiry:toExpiry(c.expiry),
        qty, free:toNumber(c.free ?? scheme?.[2]), mrp, rate, discount:toNumber(c.discount), gst, printedAmount,
      });
    }
    if (!header || items.length === count) warnings.push(`Page ${pageIndex+1}: no readable medicine table; check this page and add any missing items.`);
  }

  const headerText = headerRows.join('\n');
  const gstins = [...new Set(headerText.toUpperCase().match(/\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b/g) ?? [])];
  const vendorOnBill = headerRows.find(l => /[a-z]{3}/i.test(l) && !/^(?:tax\s+invoice|invoice|gst\s+invoice|purchase\s+bill|original|duplicate|bill\s*(?:no|date)|date|gstin|phone|address)\b/i.test(l.trim())) ?? '';
  const exactVendor = matchMaster(vendorOnBill,vendors);
  const gstVendors = vendors.filter(v => gstins.includes(v.detail.trim().toUpperCase()));
  const byGstin = gstins.length === 1 && gstVendors.length === 1 ? gstVendors[0] :
    gstVendors.find(v => v.code === exactVendor.code);
  const gstin = byGstin?.detail ?? (gstins.length === 1 ? gstins[0] : '');
  // A GSTIN conflict or multiple candidates must be resolved by the user.
  const vendor = byGstin ? {code:byGstin.code,match:'matched' as const} :
    gstins.length ? {code:null,match:'ambiguous' as const} : exactVendor;
  if (gstins.length > 1 && !byGstin) warnings.push('Multiple GSTINs found; confirm which belongs to the supplier.');
  const number = headerText.match(/\b(?:invoice|inv|bill)[ \t]*(?:no\.?|number|#)[ \t.:#-]*([A-Z0-9/.-]*\d[A-Z0-9/.-]*)/i)?.[1] ?? '';
  const datePattern = /(?<![\w/.-])(0?[1-9]|[12]\d|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20\d{2}|\d{2})(?![\w/.-])/;
  const dated = headerRows.find(l => /(?:invoice|bill|\binv\b).*\b(?:date|dt)\b/i.test(l) && datePattern.test(l)) ??
    headerRows.find(l => /^\s*(?:date|dt)\b/i.test(l) && datePattern.test(l));
  const d = dated?.match(datePattern);
  const date = d ? `${d[1].padStart(2,'0')}/${d[2].padStart(2,'0')}/${d[3].length===2?'20'+d[3]:d[3]}` : '';
  const totalLine = [...allRows].reverse().find(l => /^(?:grand\s*total|net\s*(?:amount|payable)|total\s*amount)\b/i.test(l.trim()));
  const printedTotal = toNumber(totalLine?.match(/-?\d[\d,]*(?:\.\d+)?\s*$/)?.[0]);
  return { invoice:{vendorOnBill,vendorCode:vendor.code,vendorMatch:vendor.match,gstin,number,date,printedTotal,extractionWarnings:[...new Set(warnings)]},items };
}
