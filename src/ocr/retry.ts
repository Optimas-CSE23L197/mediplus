import type { Invoice, Item } from '../data/mock';

type Extraction = { invoice: Invoice; items: Item[] };
const validNumber=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const validHSN=(v?:string)=>/^\d{4,8}$/.test(v??'');
const validExpiry=(v:string)=>/^(0[1-9]|1[0-2])\/\d{2}$/.test(v);
const numbers=['qty','rate','printedAmount','gst','discount','mrp','free'] as const;
const invoiceNumbers=['printedTotal','printedSubtotal','printedTax','roundOff'] as const;
const invoiceText=['gstin','number','date'] as const;

export function needsOCRRetry(result:Extraction){
  return !result.items.length||result.items.some(i=>!validNumber(i.qty)||!validNumber(i.rate)||
    !validNumber(i.printedAmount)||!validNumber(i.gst)||(i.category==='medicine'&&(!validHSN(i.hsn)||!validNumber(i.mrp))));
}
function score(result:Extraction){
  return result.items.reduce((n,i)=>n+Number(!!i.billName)+Number(validHSN(i.hsn))+
    numbers.reduce((s,k)=>s+Number(validNumber(i[k])),0)+Number(!!i.pack)+Number(!!i.batch)+Number(validExpiry(i.expiry)),0);
}
/** Choose the complete alternative scan only when it adds usable data without
 * discarding or contradicting already-read financial/identity fields. */
export function acceptOCRRetry(original:Extraction,candidate:Extraction){
  if(!candidate.items.length||candidate.items.length<original.items.length)return false;
  for(const k of invoiceNumbers){
    const a=original.invoice[k],b=candidate.invoice[k];
    if(validNumber(a)&&(!validNumber(b)||Math.abs(a-b)>0.01))return false;
  }
  for(const k of invoiceText){
    const a=original.invoice[k].trim().toUpperCase(),b=candidate.invoice[k].trim().toUpperCase();
    if(a&&a!==b)return false;
  }
  if(original.invoice.vendorOnBill&&!candidate.invoice.vendorOnBill)return false;
  if(original.items.length&&original.items.length!==candidate.items.length)return false;
  for(let n=0;n<original.items.length;n++){
    const a=original.items[n],b=candidate.items[n];
    if(a.category!==b.category||(!b.billName&&a.billName))return false;
    if(validHSN(a.hsn)&&a.hsn!==b.hsn)return false;
    if(validExpiry(a.expiry)&&a.expiry!==b.expiry)return false;
    if(a.batch&&!b.batch||a.pack&&!b.pack)return false;
    for(const k of numbers){
      const x=a[k],y=b[k];
      if(validNumber(x)&&(!validNumber(y)||Math.abs(x-y)>0.01))return false;
    }
  }
  return score(candidate)>score(original);
}
