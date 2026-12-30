// Position-based invoice parsing. Do not infer unreadable values or auto-select fuzzy medicine matches.
import type { Invoice, Item, Master, Match } from '../data/mock';

export type Word = { text: string; x: number; y: number; width: number; height: number };
type Column = 'name' | 'pack' | 'hsn' | 'batch' | 'expiry' | 'qty' | 'free' | 'mrp' | 'rate' | 'rateInclusive' | 'unit' | 'discount' | 'gst' | 'cgst' | 'sgst' | 'igst' | 'amount' | 'serial' | 'other';
type Header = { col: Column; left: number; right: number };
const HEADINGS: [Column, RegExp][] = [
  ['name', /^(product(?:name)?|item(?:name)?|description(?:ofgoods)?|particulars|medicine(?:name)?|drug(?:name)?)$/],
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
  ['hsn', /^(hsn|hsncode|hsnsac|sac)$/],
  ['serial', /^(sn|sno|sl|slno|sr|srno|serialno)$/],
  ['unit', /^(per|unit|uom)$/],
  ['other', /^(mfg|mfr|manufacture|manufacturer)$/],
];

const centerY = (w: Word) => w.y + w.height / 2;
export function toRows(words: Word[], slope = 0, drift = 0, pivotY = 0, pageHeight = 1): Word[][] {
  const rows: { y: number; height: number; words: Word[] }[] = [];
  const valid = words.filter(w => w.text.trim() && [w.x,w.y,w.width,w.height].every(Number.isFinite) && w.width > 0 && w.height > 0);
  const yAt = (w:Word) => centerY(w) - (slope + drift*(centerY(w)-pivotY)/Math.max(1,pageHeight)) * (w.x + w.width/2);
  for (const w of [...valid].sort((a, b) => yAt(a) - yAt(b))) {
    const y = yAt(w);
    const row = rows[rows.length - 1];
    if (row && Math.abs(y - row.y) <= Math.min(w.height, row.height) * 0.78) {
      row.words.push(w);
      row.y = row.words.reduce((s, x) => s + yAt(x), 0) / row.words.length;
      row.height = row.words.reduce((s, x) => s + x.height, 0) / row.words.length;
    } else rows.push({ y, height: w.height, words: [w] });
  }
  return rows.map(r => r.words.sort((a, b) => a.x - b.x));
}
const text = (row: Word[]) => row.map(w => w.text).join(' ');
const heading = (s: string) => HEADINGS.find(([, re]) => re.test(s.toLowerCase().replace(/0/g,'o').replace(/[^a-z]/g, '')))?.[0];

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
    if (col && (col === 'other' || col === 'rate' || !found.some(h => h.col === col))) found.push({ col, left:w.x, right });
  }
  const rates = found.filter(h=>h.col==='rate');
  // In the common two-rate layout, preserve both columns rather than merging them.
  if (rates.length === 2) rates[0].col='rateInclusive';
  return found.some(h => h.col === 'name') && found.some(h => h.col === 'qty') && found.length >= 4 ? found : null;
}
function splitColumns(row: Word[], header: Header[]) {
  const cells: Partial<Record<Column, string>> = {};
  for (const w of row) {
    const center = w.x + w.width / 2;
    let i = 0;
    while (i < header.length - 1) {
      const next = header[i+1];
      const edge = header[i].col === 'serial' && next.col === 'name' ? header[i].right + w.height * 0.7 :
        header[i].col === 'name' ? next.left - w.height * 0.5 : (header[i].right + next.left) / 2;
      if (center < edge) break;
      i++;
    }
    const col = header[i].col;
    cells[col] = cells[col] ? `${cells[col]} ${w.text}` : w.text;
  }
  return cells;
}

/** Merge only adjacent heading fragments, never product rows or an inclusive-tax subheading. */
function joinHeaderFragments(rows:Word[][]):Word[][] {
  const result:Word[][]=[];
  const headerish=(row:Word[])=>row.length>0&&
    row.some(w=>heading(w.text)!==undefined)&&row.every(w=>heading(w.text)!==undefined||/^(?:of|goods|no\.?|%|name|code|number|\(?incl\.?(?:\s+of\s+tax)?\)?|tax\)?)$/i.test(w.text.trim()));
  for(let i=0;i<rows.length;i++){
    const current=rows[i],next=rows[i+1];
    if(next&&headerish(current)&&headerish(next)){
      const combined=[...current,...next].filter(w=>!/^\(?incl\.?\s+of\s+tax\)?$/i.test(w.text.trim())).sort((a,b)=>a.x-b.x);
      const merged=findHeader(combined),a=findHeader(current),b=findHeader(next);
      if(merged&&merged.length>Math.max(a?.length??0,b?.length??0)){
        result.push(combined);i++;continue;
      }
    }
    result.push(current);
  }
  return result;
}
/** Score complete, internally-consistent item rows; header alignment alone does not fix perspective distortion. */
function layoutScore(rows:Word[][]) {
  let header:Header[]|null=null, headerCount=0, score=0, validRows=0, started=false;
  for(const row of rows) {
    const found=findHeader(row);
    if(found && !started){header=found;headerCount=found.length;continue;}
    if(!header)continue;
    const line=text(row);
    if(footer.test(line.trim())||/\b(?:CGST|SGST|IGST)\s+Output|\bround(?:ing)?\s*off|\bgrand\s*total/i.test(line))break;
    const c=splitColumns(row,header);
    const hasName=/[a-z]{2}/i.test(c.name??'');
    const qty=quantity(c.qty).qty, rate=rateNumber(c.rate), amount=toNumber(c.amount), incl=rateNumber(c.rateInclusive);
    const hsn=(c.hsn??'').replace(/\s/g,'');
    const hasHSN=/^\d{4,8}$/.test(hsn);
    if(hasName && qty!==null && qty>0){
      started=true;validRows++;
      score+=8+(hasHSN?3:0)+(rate!==null?5:0)+(amount!==null?6:0)+(incl!==null?2:0);
      if(rate!==null&&amount!==null){
        const discounted=qty*rate*(1-(toNumber(c.discount)??0)/100);
        const tolerance=Math.max(0.04,Math.abs(discounted)*0.002);
        if(Math.abs(discounted-amount)<=tolerance)score+=10;
        else score-=4;
      }
    }else if(qty!==null||rate!==null||amount!==null||hasHSN){score-=5;}
  }
  return {score:headerCount*14+score,headerCount,validRows};
}
export function deskewRows(words:Word[]):Word[][] {
  if(!words.length)return [];
  const nameWords=words.filter(w=>heading(w.text)==='name');
  const qtyWords=words.filter(w=>heading(w.text)==='qty');
  const candidates=new Set<number>([0]);
  for(const n of nameWords)for(const q of qtyWords){
    const dx=q.x+q.width/2-n.x-n.width/2;
    if(dx<Math.max(n.height,q.height)*3)continue;
    const slope=(centerY(q)-centerY(n))/dx;
    if(Math.abs(slope)<=0.16)candidates.add(Math.round(slope*1000)/1000);
  }
  const pageHeight=Math.max(1,...words.map(w=>w.y+w.height))-Math.min(0,...words.map(w=>w.y));
  const pivotY=nameWords[0]?centerY(nameWords[0]):pageHeight*0.3;
  // Test the recognized header slope and nearby perspective gradients. Rank by
  // complete data rows, not merely the number of recognized headings.
  const offsets=[-0.024,-0.012,-0.006,0,0.006,0.012,0.024];
  const slopes=new Set<number>();
  for(const v of [...candidates].slice(0,16))for(const o of offsets)slopes.add(Math.round((v+o)*1000)/1000);
  let best=toRows(words), bestScore=-Infinity;
  const initial=[...slopes].map(slope=>{
    const rows=joinHeaderFragments(toRows(words,slope,0,pivotY,pageHeight));
    const quality=layoutScore(rows);
    return {slope,rows,quality,score:quality.score-Math.abs(slope)*0.1};
  }).sort((a,b)=>b.score-a.score);
  for(const candidate of initial.slice(0,5)){
    if(candidate.score>bestScore){bestScore=candidate.score;best=candidate.rows;}
    for(const drift of [-0.12,-0.08,-0.04,-0.02,0,0.02,0.04,0.08,0.12]){
      const rows=joinHeaderFragments(toRows(words,candidate.slope,drift,pivotY,pageHeight));
      const quality=layoutScore(rows);
      const score=quality.score-Math.abs(candidate.slope)*0.1-Math.abs(drift)*0.1;
      if(score>bestScore){bestScore=score;best=rows;}
    }
  }
  return best;
}
function quantity(s=''):{qty:number|null;free:number|null;unit:string}{
  const t=s.trim();
  const m=t.match(/^(\d+(?:\.\d+)?)\s*(?:\+\s*(\d+(?:\.\d+)?))?\s*(nos?\.?|pcs?\.?|pkts?\.?|packs?|box(?:es)?|bottles?|strips?|sets?|rolls?|kg|g|ltr|l|ml|m|mtr|meters?)?$/i);
  return m?{qty:toNumber(m[1]),free:toNumber(m[2]),unit:m[3]??''}:{qty:toNumber(t),free:null,unit:''};
}
const lastMoney=(line:string)=>toNumber(line.match(/-?\d[\d,]*(?:\.\d+)?\s*$/)?.[0]);
/** Strict numeric parsing: a blank/garbled cell is not the same thing as a printed zero. */
export function toNumber(s = ''): number | null {
  const t = s.trim().replace(/^(?:₹|Rs\.?|INR)\s*/i, '').replace(/\s*%$/, '').replace(/,/g, '').replace(/\s*\.\s*/g,'.');
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
// A right-aligned rate can share an OCR element with the printed unit.
const rateNumber=(value='')=>toNumber(value.replace(/\s*(?:nos?\.?|pcs?\.?|pkts?\.?|packs?|box(?:es)?|sets?|kg|ltr|mtr)\s*$/i,''));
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

const footer = /^(?:sub\s*total|grand\s*total|total(?:\s+(?:amount|qty|quantity|items|tax|gst))?|net\s*(?:amount|payable)|round(?:ing)?\s*off|tax\s*summary|amount\s+(?:in\s+words|chargeable)|(?:cgst|sgst|igst)\s*(?:output|@)|gst\s*slab|taxable\s*value|less\s+discount|add\s+(?:cgst|sgst|igst)|freight)(?:\s|:|@|$)/i;
const rounded=(n:number)=>Math.round(n*100)/100;
const normDate=(raw:string)=>{
  const m=raw.match(/(0?[1-9]|[12]\d|3[01])[-/.\s]+(0?[1-9]|1[0-2]|[a-z]{3})[-/.\s]+(20\d{2}|\d{2})\b/i);
  if(!m)return '';
  const month=/^\d+$/.test(m[2])?Number(m[2]):MONTHS.indexOf(m[2].toLowerCase())+1;
  return month>=1&&month<=12?`${m[1].padStart(2,'0')}/${String(month).padStart(2,'0')}/${m[3].length===2?'20'+m[3]:m[3]}`:'';
};
const invoiceNumber=(s:string)=>{
  const m=s.match(/\b(?:invoice|inv|bill)[ \t]*(?:no\s*\.?|number|#)[ \t.:#-]*(?:\r?\n[ \t]*)?([A-Z0-9]+(?:[ \t]*[/.-][ \t]*[A-Z0-9]+)*)/i);
  const candidate=m?.[1]?.replace(/\s+/g,'')??'';
  return /\d/.test(candidate)?candidate:'';
};
const gstCandidates=(lines:string[])=>{
  const out:string[]=[];
  for(const line of lines){
    // Strip spaces only within a full valid GSTIN, leaving other OCR data untouched.
    const re=/(?<![A-Z0-9])(?:\d[ \t]*){2}(?:[A-Z][ \t]*){5}(?:\d[ \t]*){4}[A-Z][ \t]*[A-Z0-9][ \t]*Z[ \t]*[A-Z0-9](?![A-Z0-9])/g;
    for(const m of line.toUpperCase().matchAll(re))out.push(m[0].replace(/\s/g,''));
  }
  return [...new Set(out)];
};
export function parseBill(pages: Word[][], vendors: Master[], medicines: Master[], rawPages:string[]=[]): {invoice:Invoice;items:Item[]} {
  const recoverableRates=new Set<Item>();
  const items: Item[] = [], warnings:string[]=[], allRows:string[]=[], headerRows:string[]=[];
  let printedTotal:number|null=null, printedSubtotal:number|null=null, roundOff:number|null=null;
  let firstInvoiceNumber='';
  const acceptedRaw:string[]=[];
  const taxes = new Map<string,{rate:number|null;amount:number|null}>();
  for (const [pageIndex,words] of pages.entries()) {
    let header:Header[]|null=null, inTable=false, sawFooter=false;
    let lastItem:Item|undefined;
    const rows=deskewRows(words);
    const firstHeader=rows.findIndex(row=>findHeader(row)!==null);
    const beforeTable=rows.slice(0,firstHeader<0?rows.length:firstHeader).map(text).join('\n');
    const thisNumber=invoiceNumber(beforeTable)||invoiceNumber(rawPages[pageIndex]??'');
    if(thisNumber && firstInvoiceNumber && thisNumber.toUpperCase()!==firstInvoiceNumber.toUpperCase()){
      warnings.push(`Page ${pageIndex+1}: a different invoice number was detected. This page was excluded; scan it separately.`);
      continue;
    }
    if(thisNumber&&!firstInvoiceNumber)firstInvoiceNumber=thisNumber;
    acceptedRaw.push(rawPages[pageIndex]??'');
    let tableRows=0;
    for(const row of rows) {
      const line=text(row).trim(); allRows.push(line);
      // Footer values must be captured even on pages without products.
      const explicitTotal=/\b(?:grand\s*total|net\s*(?:amount|payable)|total\s*amount)\b/i.test(line);
      const rounding=/\bround(?:ing)?\s*off\b/i.test(line);
      const subtotal=/\bsub\s*total\b/i.test(line);
      const summary=/(?:\bgst\s*%?\s+taxable\b|\btaxable\s+value\b|\bour\s+bank\s+detail\b|\bless\s+discount\b|\badd\s+(?:cgst|sgst|igst)\b)/i.test(line);
      const outputTax=line.match(/\b(CGST|SGST|IGST)\s*(?:output|@)/i);
      const addTax=line.match(/\bADD\s+(CGST|SGST|IGST)\b/i);
      const tax=outputTax??addTax;
      if(explicitTotal){const n=lastMoney(line); if(n!==null)printedTotal=n;}
      if(rounding){const n=lastMoney(line);if(n!==null)roundOff=n;}
      if(tax){
        const rate=outputTax?toNumber(line.match(/(?:@\s*)?(\d+(?:\.\d+)?)\s*%/)?.[1]):null;
        taxes.set(tax[1].toUpperCase(),{rate,amount:lastMoney(line)});
      }
      // Generic Tally-style total row is only authoritative in the item table/after its footer.
      if(header && /^total(?:\s|:|$)/i.test(line) && /(?:₹|\bRs\.?|\bNos\.?|\bPKT\b)/i.test(line)){
        const n=lastMoney(line); if(n!==null)printedTotal=n;
      }
      if(subtotal){const n=lastMoney(line);if(n!==null)printedSubtotal=n;}
      if(footer.test(line)||rounding||tax||explicitTotal||subtotal||summary){if(header)sawFooter=true;inTable=false;continue;}
      const found=findHeader(row);
      if(found&&!sawFooter){header=found;inTable=true;if(found.some(h=>h.col==='rateInclusive'))warnings.push('Two rate columns detected. Confirm that the purchase rate excludes tax.');continue;}
      if(pageIndex===0&&!header)headerRows.push(line);
      if(!inTable||!header)continue;
      const c=splitColumns(row,header);
      let billName=(c.name??'').replace(/^\d{1,3}[.)]?\s+/,'').trim();
      // Remove a glued row number only when its OCR box starts in the serial
      // column and the prefix matches the expected row number. Do not remove
      // legitimate numeric product names (e.g. 3M, 5ml).
      const serial=header.find(h=>h.col==='serial');
      const glued=row.find(w=>w.text===billName.split(' ')[0]);
      if(serial&&glued&&glued.x<=serial.right+glued.height*0.35){
        const prefix=billName.match(/^(\d{1,3})(?=[A-Za-z]{2})/);
        if(prefix&&Number(prefix[1])===tableRows+1)billName=billName.slice(prefix[1].length);
      }
      const q=quantity(c.qty);
      const rate=rateNumber(c.rate), mrp=toNumber(c.mrp), printedAmount=toNumber(c.amount);
      // Second line of laboratory product descriptions often contains its pack size.
      if(lastItem && q.qty===null && rate===null && mrp===null && printedAmount===null && !c.batch && !c.expiry) {
        const p=billName.match(/^pack(?:ing)?\s*[:.-]?\s+(.+)$/i);
        if(p){lastItem.pack=p[1].trim();Object.assign(lastItem,matchMaster(lastItem.billName,medicines,lastItem.pack));continue;}
        const unit=(c.qty??'').match(/^\(\s*(\d+\s*(?:nos?\.?|pcs?\.?))\s*\)$/i);
        if(unit&&!lastItem.pack){lastItem.pack=unit[1];continue;}
      }
      if(!/[a-z]{2}/i.test(billName)){
        if(q.qty!==null||rate!==null||mrp!==null) warnings.push(`Page ${pageIndex+1}: numeric row without readable product name.`);
        continue;
      }
      if(q.qty===null&&rate===null&&mrp===null&&printedAmount===null&&!c.batch&&!c.expiry&&!c.hsn&&!/^\d+$/.test(c.serial??'')){
        // A secondary printed heading is not an item.
        if(!/^(?:\(?incl\.?\s*of\s*tax\)?|no\.?|pack)$/i.test(billName))warnings.push(`Page ${pageIndex+1}: check wrapped or unreadable row: ${billName}`);
        continue;
      }
      if(q.free!==null&&c.free&&toNumber(c.free)!==q.free)warnings.push(`Page ${pageIndex+1}: free quantity differs from the printed scheme.`);
      const general=!header.some(h=>h.col==='batch'||h.col==='expiry'||h.col==='mrp');
      const gst=toNumber(c.gst);
      if(gst===null&&(c.cgst||c.sgst||c.igst))warnings.push('Check GST percentages manually; separate columns may contain amounts.');
      // Blank discount is inferred as zero only when the printed pre-tax amount corroborates it.
      const discount=toNumber(c.discount) ?? (general&&q.qty!==null&&rate!==null&&printedAmount!==null&&Math.abs(rounded(q.qty*rate)-printedAmount)<=0.02?0:null);
      const item:Item={
        id:`ocr-${items.length+1}`,billName,...matchMaster(billName,medicines,c.pack??''),
        category:general?'general':'medicine',unit:q.unit||c.unit||'',pack:c.pack??'',hsn:/^\d{4,8}$/.test((c.hsn??'').replace(/\s/g,''))?(c.hsn??'').replace(/\s/g,''):c.hsn??'',batch:c.batch??'',expiry:toExpiry(c.expiry),
        qty:q.qty,free:toNumber(c.free)??q.free,mrp,rate,rateSource:rate===null?undefined:'ocr',taxInclusiveRate:rateNumber(c.rateInclusive),discount,gst,printedAmount,
      };
      if(general&&header.some(h=>h.col==='rateInclusive')&&(!c.discount?.trim()||toNumber(c.discount)===0))recoverableRates.add(item);
      items.push(item);lastItem=item;tableRows++;
    }
    if(!header||(!tableRows&&!sawFooter))warnings.push(`Page ${pageIndex+1}: no readable product table; check for missing items.`);
  }
  // When no per-line GST is printed, accept a single invoice-wide rate only when
  // the printed tax amounts reconcile with the sum of the pre-tax line amounts.
  const taxParts=[...taxes.values()];
  const printedTax=taxParts.length&&taxParts.every(t=>t.amount!==null)?rounded(taxParts.reduce((s,t)=>s+t.amount!,0)):null;
  const base=items.length&&items.every(i=>i.printedAmount!==null&&i.printedAmount!==undefined)?rounded(items.reduce((s,i)=>s+i.printedAmount!,0)):null;
  if(base!==null&&printedTax!==null&&taxParts.every(t=>t.rate!==null)&&taxParts.length<=2&&!(taxes.has('IGST')&&taxes.size>1)){
    const gst=taxParts.reduce((s,t)=>s+t.rate!,0);
    const reconciles=taxParts.every(t=>Math.abs(rounded(base*t.rate!/100)-t.amount!)<=0.15);
    if(reconciles&&items.every(i=>i.gst===null||i.gst===gst)){
      for(const i of items)if(i.gst===null)i.gst=gst;
      warnings.push('Invoice-level GST rate applied because printed tax totals reconcile; verify before saving.');
      if(printedSubtotal===null)printedSubtotal=base;
    }
  }
  // A missing purchase rate may be calculated only when the printed tax-inclusive
  // rate, quantity, tax percentage and reconciled printed taxable line agree.
  // Never overwrite an actual OCR rate or invent a rate for a discounted row.
  let derivedRates=0;
  for(const i of recoverableRates){
    if(i.rate!==null||i.qty===null||i.qty<=0||i.printedAmount==null||i.printedAmount<=0||
      i.taxInclusiveRate==null||i.taxInclusiveRate<=0||i.gst===null||i.gst<0||i.gst>100)continue;
    const candidate=rounded(i.taxInclusiveRate/(1+i.gst/100));
    const fromAmount=rounded(i.printedAmount/i.qty);
    // Each candidate must agree to one paise and exactly reproduce the
    // printed taxable amount (within currency rounding).
    if(candidate!==fromAmount||Math.abs(rounded(fromAmount*i.qty)-i.printedAmount)>0.000001||
      Math.abs(rounded(fromAmount*(1+i.gst/100))-i.taxInclusiveRate)>0.010001)continue;
    i.rate=fromAmount;i.rateSource='calculated';i.discount=0;derivedRates++;
  }
  if(derivedRates)warnings.push(`${derivedRates} purchase rate(s) calculated from quantity, printed taxable amount and tax-inclusive rate. Verify against the bill.`);
  if(items.some(i=>i.category==='general'))warnings.push('General purchase layout detected. Batch, expiry and MRP may not apply.');
  const headerText=headerRows.join('\n');
  const buyerStart=headerRows.findIndex(l=>/\b(?:party\s*:|billed\s+to|buyer\b|bill\s+to|ship\s+to)/i.test(l));
  const supplierRows=buyerStart>=0?headerRows.slice(0,buyerStart):headerRows;
  const rawLines=(rawPages[0]??'').split(/\r?\n/);
  const rawBuyer=rawLines.findIndex(l=>/\b(?:party\s*:|billed\s+to|buyer\b|bill\s+to|ship\s+to)/i.test(l));
  const supplierGst=gstCandidates(supplierRows);
  const rawSupplier=rawBuyer>=0?gstCandidates(rawLines.slice(0,rawBuyer)):[];
  const gstins=[...new Set([...gstCandidates(headerRows),...gstCandidates(rawLines)])];
  // Prefer a company-like line; ignore jurisdiction, invoice labels, dates and address metadata.
  const isName=(l:string)=>/[a-z]{3}/i.test(l)&&!/(?:jurisdiction|original for|tax invoice|gst invoice|invoice details|invoice no|ref\.?\s*no|^date|^gst|^phone|^e-mail|^udyam|^irn|^ack|^state|^pan)/i.test(l);
  const vendorOnBill=supplierRows.find(l=>isName(l)&&/\b(?:brothers|drugs|surgicals|pharma|medical|medico|distributors|agencies|traders|enterprises|regd|pvt|ltd)\b/i.test(l))??supplierRows.find(isName)??'';
  const exactVendor=matchMaster(vendorOnBill,vendors);
  const eligible=supplierGst.length===1&&rawSupplier.length<=1&&(!rawSupplier.length||rawSupplier[0]===supplierGst[0])?supplierGst:!supplierGst.length&&rawSupplier.length===1?rawSupplier:gstins.length===1?gstins:[];
  const gstMatches=vendors.filter(v=>eligible.includes(v.detail.trim().toUpperCase()));
  const gstin=eligible.length===1?eligible[0]:'';
  const vendor=gstMatches.length===1?{code:gstMatches[0].code,match:'matched' as const}:!gstin&&gstins.length>1?{code:null,match:'ambiguous' as const}:exactVendor;
  if(gstins.length>1&&!gstin)warnings.push('Multiple GSTINs found; confirm supplier GSTIN.');
  if(printedTotal===null){
    // Only explicit grand/net total labels are safe fallbacks in native text.
    for(const page of acceptedRaw){
      const m=page.match(/(?:grand\s*total|net\s*(?:amount|payable))\s*(?:\(Rs\.\))?\s*[:₹]?\s*(-?\d[\d,]*(?:\.\d+)?)/i);
      if(m){const n=toNumber(m[1]);if(n!==null)printedTotal=n;}
    }
  }
  const number=invoiceNumber(headerText)||firstInvoiceNumber||invoiceNumber(rawPages[0]??'');
  const dateRows=[...headerRows,...rawLines].filter(l=>!/^\s*(?:ack|due|order|challan|ref)\b/i.test(l));
  const dateLine=dateRows.find(l=>/\b(?:invoice|inv|bill)\b.*\b(?:date|dated|dt)\b/i.test(l)&&normDate(l.slice(l.search(/\b(?:date|dated|dt)\b/i)))) ??
    dateRows.find(l=>/\b(?:dated|invoice date|date)\s*[:.-]?\s*\d/i.test(l));
  const date=dateLine?normDate(dateLine.slice(Math.max(0,dateLine.search(/\b(?:date|dated|dt)\b/i)))):'';
  return {invoice:{vendorOnBill,vendorCode:vendor.code,vendorMatch:vendor.match,gstin,number,date,printedTotal,printedSubtotal,printedTax,roundOff,
    extractionWarnings:[...new Set(warnings)],layoutText:allRows.join('\n')},items};
}
