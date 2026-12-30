import type { Bill, Invoice, Item } from '../data/mock';

const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export type Issue = { level: 'error' | 'warn'; text: string };
export const money = (n: number | null) => n === null || !Number.isFinite(n) ? '—' :
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const valid = (n: number | null): n is number => n !== null && Number.isFinite(n);

export function lineAmounts(i: Item) {
  if (![i.qty, i.rate, i.discount, i.gst].every(valid) ||
    i.qty! < 0 || i.rate! < 0 || i.discount! < 0 || i.discount! > 100 || i.gst! < 0 || i.gst! > 100)
    return {gross:null, discount:null, gst:null, total:null};
  const gross = round(i.qty! * i.rate!);
  const discount = round(gross * i.discount! / 100);
  const gst = round((gross-discount)*i.gst!/100);
  return {gross,discount,gst,total:round(gross-discount+gst)};
}
export function totals(items: Item[]) {
  const lines = items.map(lineAmounts);
  if (!lines.length || lines.some(x => x.total === null)) return {gross:null,discount:null,gst:null,total:null};
  return {
    gross:round(lines.reduce((s,x)=>s+x.gross!,0)),
    discount:round(lines.reduce((s,x)=>s+x.discount!,0)),
    gst:round(lines.reduce((s,x)=>s+x.gst!,0)),
    total:round(lines.reduce((s,x)=>s+x.total!,0)),
  };
}
export function monthsLeft(expiry: string, now = new Date()) {
  const m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry.trim());
  return m ? (2000+Number(m[2])-now.getFullYear())*12+(Number(m[1])-1-now.getMonth()) : null;
}
export function isInvoiceDate(value:string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!m) return false;
  const day=Number(m[1]),month=Number(m[2]),year=Number(m[3]);
  if (year<1900 || month<1 || month>12 || day<1) return false;
  const date=new Date(Date.UTC(year,month-1,day));
  return date.getUTCFullYear()===year && date.getUTCMonth()===month-1 && date.getUTCDate()===day;
}
export function itemIssues(i: Item): Issue[] {
  const out: Issue[] = [];
  const error = (text:string) => out.push({level:'error',text});
  if (!i.code) error(i.match==='ambiguous'?'Choose the right medicine':'Medicine not found');
  if (!i.batch.trim()) error('Batch number is missing');
  if (!i.pack.trim()) error('Pack size is missing');
  const left=monthsLeft(i.expiry);
  if (left===null) error('Enter expiry as MM/YY');
  else if (left<0) error('Expired');
  else if (left<=3) out.push({level:'warn',text:`Expires in ${left} months`});
  const fields: [number|null,string,number,number][] = [
    [i.qty,'Quantity',0,Infinity],[i.free,'Free quantity',0,Infinity],
    [i.mrp,'MRP',0,Infinity],[i.rate,'Purchase rate',0,Infinity],
    [i.discount,'Discount %',0,100],[i.gst,'GST %',0,100]
  ];
  for (const [n,label,min,max] of fields) {
    if (!valid(n)) error(`${label} is unreadable or missing; enter a value`);
    else if (n<min || n>max) error(`${label} is out of range`);
  }
  if (valid(i.qty) && i.qty<=0) error('Quantity must be above 0');
  if (valid(i.rate) && i.rate<=0) error('Rate must be above 0');
  if (valid(i.mrp) && i.mrp<=0) error('MRP must be above 0');
  if (valid(i.rate) && valid(i.mrp) && i.rate>i.mrp) error('Rate is higher than MRP');
  const line=lineAmounts(i).total;
  if (valid(line) && valid(i.printedAmount ?? null) && Math.abs(line-i.printedAmount!)>1)
    out.push({level:'warn',text:'Calculated line total differs from the printed amount; check whether the printed amount is before tax.'});
  return out;
}
const normalized = (v:string) => v.trim().toUpperCase();
export function invoiceIssues(invoice:Invoice, items:Item[], history:Bill[], editingId?:string|null):Issue[] {
  const out: Issue[]=[];
  const error=(text:string)=>out.push({level:'error',text});
  if (!invoice.vendorCode) error('Choose the vendor');
  if (!invoice.number.trim()) error('Invoice number is missing');
  if (!isInvoiceDate(invoice.date)) error('Enter a valid date as DD/MM/YYYY');
  if (invoice.gstin.trim() && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(normalized(invoice.gstin))) error('GSTIN format is invalid');
  if (history.some(b=>b.id!==editingId && b.status==='submitted' && b.vendorCode===invoice.vendorCode && normalized(b.number)===normalized(invoice.number)))
    error('This vendor invoice was already submitted');
  if (!items.length) error('Add at least one medicine');
  const total = totals(items).total;
  if (!valid(invoice.printedTotal) || invoice.printedTotal < 0) error('Enter the printed invoice total from the bill');
  else if (total !== null && Math.abs(round(total-invoice.printedTotal))>1)
    out.push({level:'warn',text:`Total differs from the printed bill by ${money(Math.abs(round(total-invoice.printedTotal)))}; verify tax, discount and round-off.`});
  for (const warning of invoice.extractionWarnings ?? []) out.push({level:'warn',text:warning});
  return out;
}
