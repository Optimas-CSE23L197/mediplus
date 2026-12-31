import type { Invoice, Item } from '../data/mock';

type Extraction = { invoice: Invoice; items: Item[] };
const validNumber=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const validHSN=(v?:string)=>/^\d{4,8}$/.test(v??'');
const validExpiry=(v:string)=>/^(0[1-9]|1[0-2])\/\d{2}$/.test(v);
const numbers=['qty','rate','printedAmount','gst','discount','mrp','free'] as const;
const invoiceNumbers=['printedTotal','printedSubtotal','printedTax','roundOff','printedDiscount'] as const;
const invoiceText=['gstin','number','date'] as const;

export function needsOCRRetry(result:Extraction){
  return !result.items.length||!result.invoice.number||!result.invoice.date||!validNumber(result.invoice.printedTotal)||
    result.invoice.extractionWarnings?.some(w=>/missing|reconcile|misread/i.test(w))===true||result.items.some(i=>!validNumber(i.qty)||!validNumber(i.rate)||
    !validNumber(i.printedAmount)||!validNumber(i.gst)||(i.category==='medicine'&&(!validHSN(i.hsn)||!validNumber(i.mrp))));
}
function score(result:Extraction){
  return invoiceNumbers.reduce((n,k)=>n+Number(validNumber(result.invoice[k])),0)+invoiceText.reduce((n,k)=>n+Number(!!result.invoice[k]),0)+result.items.reduce((n,i)=>n+Number(!!i.billName)+Number(validHSN(i.hsn))+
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
  const normalized=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]/g,'');
  const vendorA=normalized(original.invoice.vendorOnBill),vendorB=normalized(candidate.invoice.vendorOnBill);
  if(vendorA&&!vendorB.includes(vendorA))return false;
  if(original.invoice.currency&&original.invoice.currency!==candidate.invoice.currency)return false;
  // More rows are allowed only when every original row is preserved in order,
  // including duplicates. Do not silently replace a known quantity or rate.
  const name=normalized;
  let previous=-1;
  for(const a of original.items){
    const index=candidate.items.findIndex((b,n)=>n>previous&&name(a.billName)===name(b.billName)&&numbers.every(k=>!validNumber(a[k])||(validNumber(b[k])&&Math.abs(a[k]-b[k])<=0.01)));
    if(index<0)return false;
    previous=index;
    const b=candidate.items[index];
    if(a.category==='medicine'&&b.category!=='medicine')return false;
    if(validHSN(a.hsn)&&a.hsn!==b.hsn)return false;
    if(validExpiry(a.expiry)&&a.expiry!==b.expiry)return false;
    if(a.batch&&normalized(a.batch)!==normalized(b.batch)||a.pack&&normalized(a.pack)!==normalized(b.pack)||a.unit&&normalized(a.unit)!==normalized(b.unit??''))return false;
    for(const k of numbers){
      const x=a[k],y=b[k];
      if(validNumber(x)&&(!validNumber(y)||Math.abs(x-y)>0.01))return false;
    }
  }
  return score(candidate)>score(original);
}

