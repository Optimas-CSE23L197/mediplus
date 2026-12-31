// Position-based invoice parsing. Do not infer unreadable values or auto-select fuzzy medicine matches.
import { joinSplitDecimals, readItems } from './items-core.ts';
import { totalInWords } from './words-total.ts';
import { structuredRows } from './structured-rows.ts';
import type { Invoice, Item, Master, Match } from '../data/mock';

export type Word = { text: string; x: number; y: number; width: number; height: number };
type Column = 'name' | 'pack' | 'hsn' | 'batch' | 'expiry' | 'qty' | 'free' | 'mrp' | 'rate' | 'rateInclusive' | 'unit' | 'discount' | 'gst' | 'cgst' | 'sgst' | 'igst' | 'amount' | 'serial' | 'other';
type Header = { col: Column; left: number; right: number };
type Cells = Partial<Record<Column,string>> & { repaired?: boolean };
const HEADINGS: [Column, RegExp][] = [
  ['name', /^(product(?:name|description)?|nameofproduct(?:service)?|productservice|productdescription|producl|produc|prod|items?(?:name|description)?|description(?:ofgoods)?|descriplion|descrption(?:ofgoods)?|particulars|medicine(?:name)?|drug(?:name)?)$/],
  ['pack', /^(pack|packing|packsize)$/],
  ['batch', /^(batch|bno|batchno|batchnumber)$/],
  ['expiry', /^(exp|expiry|expdt|expdate|expirydate)$/],
  ['free', /^(free|fr|sch|scheme|freeqty)$/],
  ['qty', /^(qty|qly|qiy|oty|qtv|quantity|quantily|qnty|billedqty)$/],
  ['mrp', /^mrp$/],
  ['rate', /^(rate|ptr|prate|purchaserate|unitrate|price|unitprice|priceunit)$/],
  ['discount', /^(disc|dis|discount|discpercent|discountpercent)$/],
  ['cgst', /^cgst$/], ['sgst', /^sgst$/], ['igst', /^igst$/],
  ['gst', /^(gst|gstinc|gstpercentage|tax|gstpercent|taxunit|taxrate)$/],
  ['amount', /^(amount|amt|value|netamount|netamt|linetotal|taxablevalue|lineamount|extendedprice)$/],
  ['hsn', /^(hsn|hsncode|hsnsac|hsrn|h5n|sac)$/],
  ['serial', /^(sn|sno|snc|sl|slno|sr|srno|serialno|slnumber)$/],
  ['unit', /^(per|unit|uom)$/],
  ['other', /^(mfg|mfr|manufacture|manufacturer|mfgdate|manufacturingdate|manufacturedate)$/],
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
const normalizeHeading=(s:string)=>s.toLowerCase().replace(/0/g,'o').replace(/5/g,'s').replace(/[^a-z]/g,'');
const heading = (s: string) => HEADINGS.find(([, re]) => re.test(normalizeHeading(s)))?.[0];
// Grid lines and narrow heading cells sometimes cause ML Kit to join several
// headings into one element, e.g. "MRPRateDis%GST%Amount".
const fusedHeadings=['description','product','quantity','expiry','discount','amount','batch','pack','free','rate','hsn','mrp','gst','qty','exp','disc','dis','amt','ptr'];
function splitFusedHeading(s:string):string[]{
  const normalized=normalizeHeading(s);
  const parts:string[]=[];let remaining=normalized;
  while(remaining){
    const match=fusedHeadings.find(h=>remaining.startsWith(h));
    if(!match)return [];
    parts.push(match);remaining=remaining.slice(match.length);
  }
  return parts.length>=2&&new Set(parts.map(heading)).size===parts.length?parts:[];
}

function headerWords(row:Word[]):Word[]{
  return row.flatMap(w=>{
    if(heading(w.text))return [w];
    const pieces=w.text.trim().split(/[\s|]+/).filter(Boolean);
    if(pieces.length>=2&&pieces.every(p=>heading(p)||/^(?:%|no\.?)$/i.test(p))){
      let offset=0;
      return pieces.map(p=>{const start=w.text.indexOf(p,offset);offset=start+p.length;
        return {...w,text:p,x:w.x+w.width*start/w.text.length,width:w.width*p.length/w.text.length};});
    }
    const fused=splitFusedHeading(w.text);
    if(!fused.length)return [w];
    const length=fused.reduce((n,p)=>n+p.length,0);let offset=0;
    return fused.map(p=>{const part={...w,text:p,x:w.x+w.width*offset/length,width:w.width*p.length/length};offset+=p.length;return part;});
  });
}
function findHeader(input: Word[]): Header[] | null {
  const row=headerWords(input);
  const found: Header[] = [];
  for (let i = 0; i < row.length; i++) {
    const w = row[i];
    let col = heading(w.text);
    let right = w.x + w.width;
    // Multi-word labels, including slash separators, must be classified before the individual words.
    let joinedText=w.text, end=i;
    for(let k=i+1;k<Math.min(row.length,i+5);k++){
      const prev=row[k-1], next=row[k];
      if(next.x-(prev.x+prev.width)>Math.max(prev.height,next.height)*1.2)break;
      joinedText+=next.text;
      const joined=heading(joinedText);
      if(joined){col=joined;right=next.x+next.width;end=k;}
    }
    i=end;
    if (col && (col === 'other' || col === 'rate' || !found.some(h => h.col === col))) found.push({ col, left:w.x, right });
  }
  const rates = found.filter(h=>h.col==='rate');
  // In the common two-rate layout, preserve both columns rather than merging them.
  if (rates.length === 2) rates[0].col='rateInclusive';
  const has=(col:Column)=>found.some(h=>h.col===col);
  // A UNIT heading between QTY and AMOUNT can mean unit price; classify only if the row values are monetary.
  const unitPrice=found.find(h=>h.col==='unit'&&h.left>(found.find(c=>c.col==='qty')?.left??Infinity)&&h.left<(found.find(c=>c.col==='amount')?.left??-Infinity));
  if(!has('rate')&&unitPrice)unitPrice.col='rate';
  const medicalAnchors=found.filter(h=>['hsn','pack','batch','expiry','mrp','free'].includes(h.col)).length;
  // Some scans lose one printed heading entirely. Allow the remaining strong
  // medical table anchors to identify the table, but leave missing cells blank.
  if(!has('name')&&has('qty')&&has('rate')&&has('amount')&&medicalAnchors>=3){
    const first=found.find(h=>h.col!=='serial');
    const serial=found.find(h=>h.col==='serial');
    if(first&&serial&&first.left-serial.right>20)found.push({col:'name',left:serial.right,right:first.left});
    found.sort((a,b)=>a.left-b.left);
  }
  return has('name')&&found.length>=4&&(has('qty')||(has('rate')&&has('amount')&&medicalAnchors>=3))?found:null;
}
function splitColumns(row: Word[], header: Header[]) {
  const cells: Cells = {};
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
  return recoverMedicalCells(row,header,cells);
}

/** Repair merged adjacent cells from recognizable patterns and a corroborated
 * numeric sequence. Never manufacture OCR text or infer arbitrary column order. */
function recoverMedicalCells(row:Word[],header:Header[],cells:Cells){
  const position=(col:Column)=>header.findIndex(h=>h.col===col);
  if(position('batch')<0||position('expiry')<0||position('qty')<0||position('hsn')<0)return cells;
  const c={...cells};
  const source=text(row).replace(/[|¦]/g,' ').replace(/(\d)\s*\.\s*(?=\d)/g,'$1.').trim();
  const hsnPack=source.match(/(?:^|\s)(\d{8})\s*(\d{1,4}\s*[x×]\s*\d{1,4}[a-z]{0,4})(?=\s|$)/i);
  if(hsnPack&&(!c.hsn||!/^\d{4,8}$/.test(c.hsn.replace(/\s/g,''))||c.hsn.replace(/\s/g,'')===hsnPack[1])){
    const pack=hsnPack[2].replace(/\s+/g,'');
    if(c.hsn!==hsnPack[1]||!c.pack)c.repaired=true;
    c.hsn=hsnPack[1];
    if(!c.pack)c.pack=pack;
  }
  const expiry=(value:string)=>{
    const clean=value.trim();
    const normalized=toExpiry(clean);
    if(/^(0[1-9]|1[0-2])\/\d{2}$/.test(normalized))return normalized;
    const compact=clean.match(/^(0?[1-9]|1[0-2])(\d{2})$/);
    return compact?compact[1].padStart(2,'0')+'/'+compact[2]:'';
  };
  const expHead=c.expiry?.trim().replace(/(\d)\s*\/\s*(?=\d)/g,'$1/').split(/\s+/)[0]??'';
  const normalizedExpiry=expiry(expHead);
  if(normalizedExpiry){if(c.expiry!==normalizedExpiry)c.repaired=true;c.expiry=normalizedExpiry;}
  // The pattern is based on the observed HSN/quantity/batch/expiry header
  // order, not the vendor. Require a pack anchor and a full numeric suffix.
  if(!hsnPack||position('hsn')>position('qty')||position('qty')>position('batch')||position('batch')>position('expiry'))return c;
  const financial:Column[]=['mrp','rate','discount','gst','amount'];
  const observed=financial.map(col=>position(col)).filter(i=>i>=0);
  if(observed.some((v,i)=>i>0&&v<=observed[i-1])||observed.some(i=>i<=position('expiry')))return c;
  const suffix=source.slice((hsnPack.index??0)+hsnPack[0].length).trim();
  const tokens=suffix.split(/\s+/);
  // Accept either explicit free-quantity or a layout with no free column.
  // Missing headers alone cannot justify choosing one ambiguous sequence.
  const hasFree=tokens.length===9, noFree=tokens.length===8;
  if(!hasFree&&!noFree)return c;
  if(noFree&&position('free')>=0)return c;
  const qty=toNumber(tokens[0]);const free=hasFree?toNumber(tokens[1]):null;
  const batch=tokens[hasFree?2:1];const exp=expiry(tokens[hasFree?3:2]);
  const values=tokens.slice(hasFree?4:3).map(toNumber);
  const [mrp,rate,discount,gst,amount]=values;
  if(qty===null||qty<=0||(hasFree&&(free===null||free<0))||!batch||!exp||
    !/^[a-z0-9][a-z0-9./-]{1,24}$/i.test(batch)||values.some(n=>n===null)||
    mrp!<=0||rate!<=0||rate!>mrp!||discount!<0||discount!>100||gst!<0||gst!>100||amount!<=0)return c;
  const expected=rounded(qty*rate!*(1-discount!/100));
  if(Math.abs(expected-amount!)>0.02)return c;
  // Keep independently readable values when the pattern would contradict them.
  const candidates:Partial<Record<Column,string>>={qty:tokens[0],batch,expiry:exp,mrp:String(mrp),rate:String(rate),discount:String(discount),gst:String(gst),amount:String(amount)};
  if(hasFree)candidates.free=String(free);
  if(c.qty&&quantity(c.qty).qty!==null&&quantity(c.qty).qty!==qty)return c;
  if(c.batch&&/^[a-z0-9./-]+$/i.test(c.batch)&&c.batch.toUpperCase()!==batch.toUpperCase())return c;
  if(normalizedExpiry&&normalizedExpiry!==exp)return c;
  for(const col of [...financial,'free' as Column]){
    const current=toNumber(c[col]),next=toNumber(candidates[col]);
    if(current!==null&&next!==null&&current!==next)return c;
  }
  return {...c,...candidates,repaired:c.repaired||[...financial,'free' as Column].some(col=>candidates[col]!==undefined&&toNumber(c[col])===null)};
}

/** Merge only adjacent heading fragments, never product rows or an inclusive-tax subheading. */
function joinHeaderFragments(rows:Word[][]):Word[][] {
  const result:Word[][]=[];
  const headerish=(row:Word[])=>{
    const parts=headerWords(row);
    const recognized=parts.filter(w=>heading(w.text)!==undefined).length;
    return recognized>0&&parts.filter(w=>!heading(w.text)&&! /^(?:of|goods|no\.?|%|name|code|number|\(?incl\.?(?:\s+of\s+tax)?\)?|tax\)?)$/i.test(w.text.trim())).length<=1&&
      !parts.some(w=>/\d{2,}|\d[.,]\d/.test(w.text));
  };
  for(let i=0;i<rows.length;i++){
    const current=rows[i];
    if(headerish(current)){
      let best=current,used=0;
      const original=findHeader(current);
      let combined=current;
      for(let k=1;k<=2&&i+k<rows.length&&headerish(rows[i+k]);k++){
        combined=[...combined,...rows[i+k]].filter(w=>!/^\(?incl\.?\s+of\s+tax\)?$/i.test(w.text.trim())).sort((a,b)=>a.x-b.x);
        const merged=findHeader(combined);
        if(merged&&merged.length>Math.max(original?.length??0,findHeader(best)?.length??0)){best=combined;used=k;}
      }
      if(used){result.push(best);i+=used;continue;}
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
  const tokens=headerWords(words);
  const nameWords=tokens.filter(w=>heading(w.text)==='name');
  const qtyWords=tokens.filter(w=>heading(w.text)==='qty');
  const candidates=new Set<number>([0]);
  for(const n of nameWords)for(const q of qtyWords){
    const dx=q.x+q.width/2-n.x-n.width/2;
    if(dx<Math.max(n.height,q.height)*3)continue;
    const slope=(centerY(q)-centerY(n))/dx;
    if(Math.abs(slope)<=0.16)candidates.add(Math.round(slope*1000)/1000);
  }
  const anchors=tokens.filter(w=>['name','qty','hsn','pack','batch','expiry','mrp','rate','amount','free'].includes(heading(w.text)??'')).slice(0,60);
  const votes=new Map<number,number>();
  for(const a of anchors)for(const b of anchors){
    if(heading(a.text)===heading(b.text))continue;
    const dx=b.x+b.width/2-a.x-a.width/2;
    if(dx<Math.max(a.height,b.height)*7)continue;
    const slope=(centerY(b)-centerY(a))/dx;
    if(Math.abs(slope)>0.16)continue;
    const bucket=Math.round(slope*200)/200;
    votes.set(bucket,(votes.get(bucket)??0)+1);
  }
  for(const [slope] of [...votes].sort((a,b)=>b[1]-a[1]).slice(0,8))candidates.add(slope);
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
  const m=t.match(/^(\d+(?:\.\d+)?)\s*(?:\+\s*(\d+(?:\.\d+)?))?\s*(nos?\.?|pcs?\.?|pkts?\.?|packs?|box(?:es)?|bottles?|btls?|tbs|tabs?|caps?|pkg|strips?|sets?|rolls?|kgs?|g|ltr|l|ml|m|mtr|meters?)?$/i);
  return m?{qty:toNumber(m[1]),free:toNumber(m[2]),unit:m[3]??''}:{qty:toNumber(t),free:null,unit:''};
}
const lastMoney=(line:string)=>toNumber(line.match(/-?\d[\d,]*(?:[ \t]*\.[ \t]*\d+)?\s*$/)?.[0]);
function moneyAfterLabel(line:string,label:RegExp){
  const match=line.match(label);if(!match||match.index===undefined)return null;
  const rest=line.slice(match.index+match[0].length);
  return toNumber(rest.match(/^\s*(?:\(Rs\.\)|Rs\.?|INR|₹)?\s*[:₹]?\s*(-?\d[\d,]*(?:[ \t]*\.[ \t]*\d+)?)(?![\d.,%])/i)?.[1]);
}
/** Strict numeric parsing: a blank/garbled cell is not the same thing as a printed zero. */
export function toNumber(s = ''): number | null {
  let t = s.trim().replace(/^(?:₹|Rs[.,]?|INR|\$)\s*/i, '').replace(/\s*%$/, '').replace(/\s*\.\s*/g,'.');
  if (/^-?\d+,\d{2}$/.test(t)) t=t.replace(',', '.');
  t=t.replace(/,/g,'');
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
// A right-aligned rate can share an OCR element with the printed unit.
const rateNumber=(value='')=>toNumber(value.replace(/\s*(?:nos?\.?|pcs?\.?|pkts?\.?|packs?|box(?:es)?|sets?|kg|ltr|mtr)\s*$/i,''));
const taxPercent=(s='')=>{
  const m=s.match(/(\d+(?:\.\d+)?)\s*%/);
  return m?toNumber(m[1]):toNumber(s);
};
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
  const named='Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?';
  const make=(d:string,m:string,y:string)=>{
    const day=Number(d),month=/^\d+$/.test(m)?Number(m):MONTHS.indexOf(m.slice(0,3).toLowerCase())+1;
    const year=Number(y.length===2?'20'+y:y),date=new Date(Date.UTC(year,month-1,day));
    return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day?
      String(day).padStart(2,'0')+'/'+String(month).padStart(2,'0')+'/'+year:'';
  };
  const yearFirst=raw.match(/\b(20\d{2})[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12]\d|3[01])\b/);
  if(yearFirst)return make(yearFirst[3],yearFirst[2],yearFirst[1]);
  const dmy=raw.match(new RegExp('\\b(0?[1-9]|[12]\\d|3[01])[-/.\\s]+(0?[1-9]|1[0-2]|'+named+')[-/.,\\s]+(20\\d{2}|\\d{2})\\b','i'));
  if(dmy)return make(dmy[1],dmy[2],dmy[3]);
  const mdy=raw.match(new RegExp('\\b('+named+')\\s+(0?[1-9]|[12]\\d|3[01]),?\\s+(20\\d{2})\\b','i'));
  return mdy?make(mdy[2],mdy[1],mdy[3]):'';
};
const invoiceNumber=(s:string)=>{
  const matches=s.matchAll(/\b(?:invoice|inv|bill)\.?[ \t]*(?:n[o0º]\s*\.?|number|#)[ \t.:#-]*(?:\r?\n[ \t]*)?([A-Z0-9]+(?:[ \t]*[/.-][ \t]*[A-Z0-9]+)*)/gi);
  for(const m of matches){const candidate=m[1].replace(/\s+/g,'');if(/\d/.test(candidate)&&!/^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(candidate))return candidate;}
  // Label and value can be scrambled on one row: take the code-like token beside "Inv".
  const row=s.split('\n').find(l=>/\binv(?:oice)?\b/i.test(l));
  const code=row?.match(/\b\d{0,4}[A-Z]{1,4}\d{4,}\b/)?.[0];
  if(code)return code;
  return '';
};
// Some forms print the label and value on consecutive rows beside buyer details.
function valuesBelowLabel(rows:Word[][],label:RegExp):string[]{
  const out:string[]=[];
  for(let n=0;n<rows.length-1;n++){
    const row=rows[n];
    for(let k=0;k<row.length;k++){
      const first=row[k],next=row[k+1];
      const combined=next&&next.x-first.x-first.width<first.height*1.8?first.text+' '+next.text:first.text;
      const m=combined.match(label);if(!m)continue;
      const limit=first.x+first.width+(combined===first.text?0:next.width+first.height);
      const following=row.find(w=>w.x>limit+first.height&&/^(?:invoice|inv|bill|due|order|date)/i.test(w.text));
      const end=following?.x??limit+Math.max(100,first.height*16);
      const value=rows[n+1].filter(w=>w.x+w.width/2>=first.x-first.height*1.8&&w.x+w.width/2<end).map(w=>w.text).join(' ');
      if(value)out.push(value);
    }
  }
  return out;
}
function numberBelowLabel(rows:Word[][]){
  return valuesBelowLabel(rows,/^(?:invoice|inv|bill)\s*(?:no\.?|number|#)[:.]?$/i).map(v=>v.match(/^[A-Z0-9]+(?:[/.-][A-Z0-9]+)*\b/i)?.[0]??'').find(v=>/\d/.test(v))??'';
}
const gstCandidates=(lines:string[])=>{
  const out:string[]=[];
  for(const line of lines){
    // Strip spaces only within a full valid GSTIN, leaving other OCR data untouched.
    const re=/(?<![A-Z0-9])(?:\d[ \t]*){2}(?:[A-Z][ \t]*){5}(?:\d[ \t]*){4}[A-Z][ \t]*[A-Z0-9][ \t]*Z[ \t]*[A-Z0-9](?![A-Z0-9])/g;
    for(const m of line.toUpperCase().matchAll(re))out.push(m[0].replace(/\s/g,''));
  }
  return [...new Set(out)];
};
// "100mm" is often read as "10Omm".
const fixZeroes=(s:string)=>s.replace(/(\d)[Oo](?=\d|\s?(?:mm|ml|mt|mtr|cm|gm)\b)/g,'$10');
// A row number read into the name, sometimes as a letter: "1Cpvc", "zBolt", "L6Parry".
const rowMark=/^(?:\d{1,3}|L\d|[a-z]|[VJ])\s?(?=[A-Z][a-z]{2})/;
function stripRowMarks(items:Item[]){
  // Only when the bill clearly glues numbers to names, so names like "iPhone" are left alone elsewhere.
  const numbered=items.filter(i=>/^\d{1,3}\s?[A-Z][a-z]{2}/.test(i.billName)).length;
  if(numbered<2)return;
  for(const i of items)i.billName=i.billName.replace(rowMark,'');
}

// A row number or table border read into the name ("L3Cpvc..."): drop it only when
// the rest starts with a word that several other names on this bill also start with.
function stripSharedPrefixMarks(items:Item[]){
  const stem=(name:string)=>name.match(/^[A-Z][a-z]{3}/)?.[0];
  for(const item of items){
    const rest=item.billName.match(/^(?:[A-Za-z]?\d{1,2}|[A-Za-z])(?=[A-Z][a-z]{3})(.*)$/)?.[1];
    if(rest&&stem(rest)&&items.filter(o=>o!==item&&stem(o.billName)===stem(rest)).length>=2)item.billName=rest;
  }
}
// Fill gaps only when the completed lines add up to the printed grand total.
function completeFromTotals(items:Item[],total:number|null,tax:number|null,roundOff:number|null){
  if(total===null||tax===null||!items.length)return null;
  const lines=items.map(i=>i.printedAmount??(i.qty&&i.rate!==null?rounded(i.qty*i.rate*(1-(i.discount??0)/100)):null));
  if(lines.some(v=>v===null))return null;
  const sum=rounded(lines.reduce<number>((a,v)=>a+v!,0));
  if(Math.abs(sum+tax+(roundOff??0)-total)>(roundOff===null?1:0.05))return null;
  let filled=false;
  items.forEach((item,n)=>{
    if(item.printedAmount==null){item.printedAmount=lines[n];filled=true;}
    if(item.rate===null&&item.qty&&!item.discount){item.rate=rounded(lines[n]!/item.qty);item.rateSource='calculated';filled=true;}
  });
  return {sum,filled};
}

// ---- Column alignment for tilted photos ---------------------------------------
// On a photo held at an angle a value can sit a whole row above its name, but the
// top-to-bottom order inside one column is still right. Match by that order and
// check every row with quantity x rate = amount.
const TYPICAL_GST=[0,0.25,3,5,12,18,28,40];
const cx=(w:Word)=>w.x+w.width/2;
const agrees=(qty:number,rate:number,discount:number,amount:number)=>Math.abs(qty*rate*(1-discount/100)-amount)<=Math.max(0.05,amount*0.002);

export function findHeaderLine(words:Word[]){
  const heads=headerWords(words).filter(w=>heading(w.text)!==undefined);
  let best:{header:Header[];slope:number;base:number}|null=null;
  for(const a of heads)for(const b of heads){
    if(cx(b)-cx(a)<a.height*8)continue;
    const slope=(centerY(b)-centerY(a))/(cx(b)-cx(a));
    if(Math.abs(slope)>0.16)continue;
    const base=centerY(a)-slope*cx(a);
    const line=heads.filter(w=>Math.abs(centerY(w)-slope*cx(w)-base)<=w.height*0.8).sort((x,y)=>x.x-y.x);
    const header=findHeader(line);
    if(!header||(best&&header.length<=best.header.length))continue;
    // An unreadable heading still owns its column, so its figures stay out of the neighbours.
    for(const w of line)if(/^[a-z%/.]{3,}$/i.test(w.text)&&heading(w.text)===undefined&&!header.some(c=>cx(w)>c.left-w.height&&cx(w)<c.right+w.height))header.push({col:'other',left:w.x,right:w.x+w.width});
    header.sort((x,y)=>x.left-y.left);
    best={header,slope,base};
  }
  return best;
}

type Cell={text:string;y:number};
export function columnItems(words:Word[],medicines:Master[]):Item[]{
  const found=findHeaderLine(words);
  // Level photos are handled reliably row by row.
  if(!found||Math.abs(found.slope)<0.01)return [];
  const {header,slope,base}=found;
  const level=(w:Word)=>centerY(w)-slope*cx(w);
  const heights=words.map(w=>w.height).sort((a,b)=>a-b);
  const h=heights[Math.floor(heights.length/2)]??10;
  const stop=words.filter(w=>level(w)>base+h*2&&/^(?:total|sub ?total|cgst|sgst|rounding|round ?off|gst ?%|gst ?slab|amount$|\[?rupees)/i.test(w.text))
    .reduce((m,w)=>Math.min(m,level(w)),Infinity);
  const region=words.filter(w=>level(w)>base+h*0.8&&level(w)<stop-h*0.4);
  // The last heading is often cut off; decimals far to its right are the line amounts.
  const last=header[header.length-1];
  if(!header.some(c=>c.col==='amount')&&region.filter(w=>w.x>last.right+h*1.5&&/^\d[\d,]*\.\d{2}$/.test(w.text)).length>1)
    header.push({col:'amount',left:last.right+h*3,right:last.right+h*7});
  const columnOf=(w:Word)=>{
    let i=0;
    while(i<header.length-1){
      const next=header[i+1];
      const edge=header[i].col==='name'?next.left-h*0.5:(header[i].right+next.left)/2;
      if(cx(w)<edge)break;
      i++;
    }
    // Names are left aligned and often start before their centred heading.
    return header[i].col==='serial'&&/[a-z]{2}/i.test(w.text)?'name':header[i].col;
  };
  const cells=(col:Column):Cell[]=>{
    const out:{y:number;parts:Word[]}[]=[];
    for(const w of region.filter(x=>columnOf(x)===col).sort((a,b)=>level(a)-level(b))){
      const last=out[out.length-1];
      if(last&&level(w)-last.y<h*0.6)last.parts.push(w);
      else out.push({y:level(w),parts:[w]});
    }
    return out.map(c=>({y:c.y,text:c.parts.sort((a,b)=>a.x-b.x).map(w=>w.text).join(' ')}));
  };
  const money=(c:Cell)=>toNumber(c.text);
  let amounts=cells('amount').map(c=>({...c,text:c.text.split(' ').pop()!})).filter(c=>money(c)!==null);
  // A figure equal to the sum of those above it is the subtotal; it ends the items.
  let running=0;
  for(let i=0;i<amounts.length;i++){
    const value=money(amounts[i])!;
    if(i>1&&Math.abs(value-running)<=1){amounts=amounts.slice(0,i);break;}
    running+=value;
  }
  const hsn=cells('hsn').filter(c=>/^\d{4,8}/.test(c.text));
  const anchors=hsn.length?hsn:amounts;
  if(!anchors.length)return [];
  const gaps=anchors.slice(1).map((a,i)=>a.y-anchors[i].y).sort((a,b)=>a-b);
  const pitch=gaps[Math.floor(gaps.length/2)]??h*2;

  const align=(list:Cell[]):(string|undefined)[]=>{
    if(list.length===anchors.length)return list.map(c=>c.text);
    const offsets=list.map(c=>anchors.reduce((d,a)=>Math.abs(c.y-a.y)<Math.abs(d)?c.y-a.y:d,Infinity)).sort((a,b)=>a-b);
    const offset=offsets[Math.floor(offsets.length/2)]??0;
    const used=new Set<Cell>();
    return anchors.map(a=>{
      const best=list.filter(c=>!used.has(c)).sort((x,y)=>Math.abs(x.y-a.y-offset)-Math.abs(y.y-a.y-offset))[0];
      if(!best||Math.abs(best.y-a.y-offset)>Math.max(pitch,h*1.4)*0.6)return undefined;
      used.add(best);return best.text;
    });
  };

  const nameCells=cells('name').filter(c=>/[a-z]{2}/i.test(c.text));
  const packLines=nameCells.filter(c=>/^pack(?:ing)?(?![a-hj-z])(?!i(?!p))/i.test(c.text));
  const names=align(nameCells.filter(c=>!packLines.includes(c)));
  const column=(col:Column)=>align(cells(col).filter(c=>/\d/.test(c.text)));
  const q=column('qty'),rates=column('rate').map(r=>r?.split(' ')[0]),incl=column('rateInclusive'),mrps=column('mrp'),gsts=column('gst'),
    discs=column('discount'),frees=column('free'),batches=column('batch'),exps=column('expiry'),packs=column('pack');
  const amts=align(amounts);
  const general=!header.some(x=>x.col==='batch'||x.col==='expiry'||x.col==='mrp');

  const result=anchors.flatMap((anchor,n):Item[]=>{
    let billName=fixZeroes((names[n]??'').replace(/^\d{1,3}[.)]?\s+/,'').trim());
    if(!billName)return [];
    const code=(hsn.length?anchor.text:'').replace(/\s/g,'').match(/^(\d{4,8})/)?.[1]??'';
    const quantityCell=quantity(q[n]);
    let qty=quantityCell.qty,rate=rateNumber(rates[n]),amount=toNumber(amts[n]);
    const discount=toNumber(discs[n]);
    let calculatedRate=false,calculatedQty=false;
    // A decimal point lost by OCR: accept only when the arithmetic then agrees.
    if(qty&&rate!==null&&amount!==null&&!agrees(qty,rate,discount??0,amount)&&agrees(qty,rate/100,discount??0,amount))rate=rate/100;
    if(qty===null&&rate&&amount!==null){
      const value=amount/(rate*(1-(discount??0)/100));
      if(value>=1&&Math.abs(value-Math.round(value))<0.001){qty=Math.round(value);calculatedQty=true;}
    }
    if(rate===null&&qty&&amount!==null&&incl[n]===undefined&&discount===0){rate=rounded(amount/qty);calculatedRate=true;}
    const inclusive=rateNumber(incl[n]);
    if(rate===null&&qty&&amount!==null&&inclusive!==null){
      const value=rounded(amount/qty);
      if(TYPICAL_GST.some(g=>g>0&&Math.abs(value*(1+g/100)-inclusive)<=0.02)){rate=value;calculatedRate=true;}
    }
    let gst=toNumber(gsts[n]);
    if(gst!==null&&!TYPICAL_GST.includes(gst))gst=TYPICAL_GST.includes(gst/10)?gst/10:null;
    const packLine=packLines.find(p=>p.y>anchor.y-h*0.5&&p.y<anchor.y+Math.max(pitch,h*2));
    // A digit 1 before PC/PCS is often read as a capital I or l.
    const pack=(packs[n]??packLine?.text.replace(/^pack(?:ing)?\s*[:.-]?\s*/i,'')??'').replace(/^[Il|](?=PCS?\b)/,'1');
    const item:Item={id:`col-${n}`,billName,...matchMaster(billName,medicines,pack),category:general?'general':'medicine',
      unit:quantityCell.unit,pack,hsn:code,batch:batches[n]??'',expiry:columnExpiry(exps[n]),
      qty,free:toNumber(frees[n])??quantityCell.free,mrp:toNumber(mrps[n]),rate,
      rateSource:rate===null?undefined:calculatedRate?'calculated':'ocr',taxInclusiveRate:inclusive,
      discount:discount??(general&&qty&&rate!==null&&amount!==null&&agrees(qty,rate,0,amount)?0:null),gst,printedAmount:amount};
    if(calculatedQty)item.qtyCalculated=true;
    return [item];
  });
  stripRowMarks(result);
  stripSharedPrefixMarks(result);
  return result;
}
// Month/year whose slash was dropped or read as a digit is left blank unless plausible.
function columnExpiry(s=''){
  const value=toExpiry(/^\d{3}$/.test(s)?`${s[0]}/${s.slice(1)}`:s);
  const year=Number(value.slice(-2));
  return value&&year>(new Date().getFullYear()%100)+12?'':value;
}
function quality(items:Item[]){
  return items.reduce((sum,i)=>{
    const checked=!!i.qty&&i.rate!==null&&i.printedAmount!=null&&agrees(i.qty,i.rate,i.discount??0,i.printedAmount);
    return sum+(checked?10:0)+[i.qty,i.rate,i.printedAmount].filter(v=>v!=null).length+(i.billName&&!/\d{8}/.test(i.hsn??'')?0:1);
  },0);
}

// How many lines are proven by their own arithmetic.
const verified=(items:{qty:number|null;rate:number|null;discount:number|null;printedAmount?:number|null}[])=>
  items.filter(i=>!!i.qty&&i.rate!==null&&i.printedAmount!=null&&agrees(i.qty,i.rate,i.discount??0,i.printedAmount)).length;

export function parseBill(pages: Word[][], vendors: Master[], medicines: Master[], rawPages:string[]=[]): {invoice:Invoice;items:Item[]} {
  pages = pages.map(joinSplitDecimals);
  const recoverableRates=new Set<Item>();
  const items: Item[] = [], warnings:string[]=[], allRows:string[]=[], headerRows:string[]=[];
  let printedTotal:number|null=null, printedSubtotal:number|null=null, roundOff:number|null=null;
  let firstInvoiceNumber='';
  let explicitPrintedTax:number|null=null, printedDiscount:number|null=null;
  const acceptedRaw:string[]=[];
  const taxes = new Map<string,{rate:number|null;amount:number|null}>();
  let carried:{header:Header[];width:number}|null=null;
  for (const [pageIndex,words] of pages.entries()) {
    let header:Header[]|null=null, inTable=false, sawFooter=false;
    let lastItem:Item|undefined;
    const rows=deskewRows(words);
    const firstHeader=rows.findIndex(row=>findHeader(row)!==null);
    const beforeTable=rows.slice(0,firstHeader<0?rows.length:firstHeader).map(text).join('\n');
    const thisNumber=invoiceNumber(beforeTable)||invoiceNumber(rawPages[pageIndex]??'')||numberBelowLabel(rows.slice(0,firstHeader<0?rows.length:firstHeader));
    if(thisNumber && firstInvoiceNumber && thisNumber.toUpperCase()!==firstInvoiceNumber.toUpperCase()){
      warnings.push(`Page ${pageIndex+1}: a different invoice number was detected. This page was excluded; scan it separately.`);
      continue;
    }
    if(thisNumber&&!firstInvoiceNumber)firstInvoiceNumber=thisNumber;
    acceptedRaw.push(rawPages[pageIndex]??'');
    let tableRows=0, pageTotalRead=false;
    const firstItem=items.length;
    // A following page often has no headings: reuse the previous page's columns, scaled to this photo.
    const width=Math.max(1,...words.map(w=>w.x+w.width));
    if(firstHeader<0&&carried){
      const scale=width/carried.width;
      header=carried.header.map(h=>({...h,left:h.left*scale,right:h.right*scale}));inTable=true;
      warnings.push(`Page ${pageIndex+1}: no table headings, so columns from the previous page were used. Check these rows.`);
    }
    for(const row of rows) {
      const line=text(row).trim(); allRows.push(line);
      const found=findHeader(row);
      if(found&&!sawFooter){header=found;carried={header:found,width};inTable=true;if(found.some(h=>h.col==='rateInclusive'))warnings.push('Two rate columns detected. Confirm that the purchase rate excludes tax.');continue;}
      // Footer values must be captured even on pages without products.
      const explicitTotal=/\b(?:grand\s*total|net\s*(?:amount|payable)|total\s*amount)\b/i.test(line);
      const rounding=/\bround(?:ing)?\s*off\b/i.test(line);
      const subtotal=/\bsub\s*total\b/i.test(line);
      const summary=/(?:\bgst\s*%?\s+taxable\b|\btaxable\s+value\b|\bour\s+bank\s+detail\b|\bless\s+discount\b|\badd\s+(?:cgst|sgst|igst)\b)/i.test(line);
      const outputTax=line.match(/\b(CGST|SGST|IGST)\s*(?:output|@)/i);
      const addTax=line.match(/\bADD\s+(CGST|SGST|IGST)\b/i);
      const bracketTax=line.match(/^\s*(CGST|SGST|IGST)\s*\(\s*\d+(?:\.\d+)?\s*%\s*\)/i);
      const tax=outputTax??addTax??bracketTax;
      const totalGST=moneyAfterLabel(line,/\b(?:total\s+gst|total\s+tax(?:\s+amount)?|gst\s+total)\b/i);
      if(totalGST!==null)explicitPrintedTax=totalGST;
      const genericTax=/^tax\s*(?:\(\s*\d+(?:\.\d+)?\s*%\s*\))?\s*:?\s*(?:₹|Rs[.,]?|\$|\d)/i.test(line);
      if(genericTax){const n=lastMoney(line);if(n!==null)explicitPrintedTax=n;}
      if(/^discount(?:\s|:|$)/i.test(line)){const n=lastMoney(line);if(n!==null)printedDiscount=n;}
      if(/^total(?:\s|:|$)/i.test(line)&&header?.some(h=>h.col==='gst')){
        const c=splitColumns(row,header);
        if(c.gst&&/(?:Rs[.,]?|₹|\$)/i.test(c.gst)){
          const n=toNumber(c.gst);if(n!==null)explicitPrintedTax=n;
        }
      }
      if(explicitTotal){const n=lastMoney(line); if(n!==null){printedTotal=n;pageTotalRead=true;}}
      if(rounding){const n=lastMoney(line);if(n!==null)roundOff=n;}
      if(tax){
        const rate=outputTax||bracketTax?toNumber(line.match(/(?:@\s*)?(\d+(?:\.\d+)?)\s*%/)?.[1]):null;
        const amount=addTax?moneyAfterLabel(line,/\bADD\s+(?:CGST|SGST|IGST)\b/i):lastMoney(line);
        if(amount!==null||!taxes.has(tax[1].toUpperCase()))taxes.set(tax[1].toUpperCase(),{rate,amount});
      }
      // Generic Tally-style total row is only authoritative in the item table/after its footer.
      if(/^total(?:\s|:|$)/i.test(line) && !pageTotalRead && (/(?:₹|\bRs[.,]?|\$|Nos\.?|PKT\b)/i.test(line)||tableRows>0||/^total\s+\d+\s+.*\d[.,]\d{2}/i.test(line)&&!line.includes(') |'))){
        const figures=line.match(/\d[\d,]*\.\d{2}(?!\d)/g);
        const n=toNumber(figures?.[figures.length-1]); if(n!==null){printedTotal=n;pageTotalRead=true;}
      }
      if(subtotal){const n=lastMoney(line);if(n!==null)printedSubtotal=n;}
      if(footer.test(line)||rounding||tax||genericTax||explicitTotal||subtotal||summary||/^discount(?:\s|:|$)/i.test(line)){if(header)sawFooter=true;inTable=false;continue;}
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
      // "392590902.00" is an 8 digit HSN followed by the quantity.
      const merged=(c.hsn??'').replace(/\s/g,'').match(/^(\d{8})(\d{1,5}\.\d{2})$/);
      if(merged){c.hsn=merged[1];if(!c.qty)c.qty=merged[2];}
      billName=fixZeroes(billName);
      let q=quantity(c.qty);
      const rate=rateNumber(c.rate), mrp=toNumber(c.mrp), printedAmount=toNumber(c.amount);
      const qtyHeader=header.find(h=>h.col==='qty');
      if(q.qty===null&&rate!==null&&printedAmount!==null&&qtyHeader){
        const last=row.filter(w=>w.x<qtyHeader.left&&billName.endsWith(' '+w.text)).pop();
        const candidate=last?quantity(last.text):null;
        if(candidate?.qty!=null&&agrees(candidate.qty,rate,toNumber(c.discount)??0,printedAmount)&&
          last!.x+last!.width>=qtyHeader.left-last!.height*2){
          q=candidate;billName=billName.slice(0,-last!.text.length).trim();
        }
      }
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
        if(!heading(billName)&&! /^(?:\(?incl\.?\s*of\s*tax\)?|no\.?|pack)$/i.test(billName))warnings.push(`Page ${pageIndex+1}: check wrapped or unreadable row: ${billName}`);
        continue;
      }
      if(q.free!==null&&c.free&&toNumber(c.free)!==q.free)warnings.push(`Page ${pageIndex+1}: free quantity differs from the printed scheme.`);
      const general=!header.some(h=>h.col==='batch'||h.col==='expiry'||h.col==='mrp');
      const gst=taxPercent(c.gst);
      if(gst===null&&(c.cgst||c.sgst||c.igst))warnings.push('Check GST percentages manually; separate columns may contain amounts.');
      // Blank discount is inferred as zero only when the printed pre-tax amount corroborates it.
      const discount=toNumber(c.discount) ?? (general&&!header.some(h=>h.col==='discount')?0:general&&q.qty!==null&&rate!==null&&printedAmount!==null&&Math.abs(rounded(q.qty*rate)-printedAmount)<=0.02?0:null);
      const item:Item={
        id:`ocr-${items.length+1}`,billName,...matchMaster(billName,medicines,c.pack??''),
        category:general?'general':'medicine',unit:q.unit||c.unit||'',pack:c.pack??'',hsn:/^\d{4,8}$/.test((c.hsn??'').replace(/\s/g,''))?(c.hsn??'').replace(/\s/g,''):c.hsn??'',batch:c.batch??'',expiry:toExpiry(c.expiry),
        qty:q.qty,free:toNumber(c.free)??q.free,mrp,rate,rateSource:rate===null?undefined:'ocr',taxInclusiveRate:rateNumber(c.rateInclusive),discount,gst,printedAmount,
      };
      if(c.repaired)warnings.push('Merged or shifted medical cells repaired using OCR text and row checks; verify fields against the bill.');
      if(general&&header.some(h=>h.col==='rateInclusive')&&(!c.discount?.trim()||toNumber(c.discount)===0))recoverableRates.add(item);
      items.push(item);lastItem=item;tableRows++;
    }
    // Continuation pages: headings and addresses are not products.
    if(firstHeader<0)items.splice(firstItem,items.length-firstItem,...items.slice(firstItem).filter(i=>i.qty!==null||i.rate!==null||i.printedAmount!=null));
    const aligned=columnItems(words,medicines);
    if(aligned.length&&aligned.length>=items.length-firstItem&&quality(aligned)>quality(items.slice(firstItem))){
      items.splice(firstItem,items.length-firstItem,...aligned.map((i,n)=>({...i,id:`ocr-${firstItem+n+1}`})));
      tableRows=aligned.length;
      for(let w=warnings.length-1;w>=0;w--)if(warnings[w].startsWith(`Page ${pageIndex+1}: check wrapped`))warnings.splice(w,1);
      warnings.push('Tilted photo: rows were matched column by column. Verify the values against the bill.');
    }
    // Headings unknown or table unreadable: fall back to the arithmetic every item line shares.
    const structured=structuredRows(rows);
    if(structured.length&&structured.every(i=>i.category==='general')){
      // A footer may print total quantity, tax and amount even when its
      // heading was lost. Require two explicit money tokens and matching qty.
      const footerText=rows.map(text).find(l=>/^total\s+\d+(?:\.\d+)?\s+(?:Rs[.,]?|₹|\$)\s*\d[\d,.]*\s+(?:Rs[.,]?|₹|\$)\s*\d[\d,.]*\s*$/i.test(l));
      const m=footerText?.match(/^total\s+(\d+(?:\.\d+)?)\s+(?:Rs[.,]?|₹|\$)\s*(\d[\d,.]*)\s+(?:Rs[.,]?|₹|\$)\s*(\d[\d,.]*)\s*$/i);
      if(m&&Math.abs(Number(m[1])-structured.reduce((n,i)=>n+i.qty,0))<0.001){
        explicitPrintedTax??=toNumber(m[2]);printedTotal??=toNumber(m[3]);
      }
    }
    const beforeStructured=items.slice(firstItem);
    const usable=beforeStructured.filter(i=>i.qty!==null&&i.rate!==null&&i.printedAmount!=null).length;
    if(structured.length>=beforeStructured.length&&(structured.length>usable||
      (structured.some(i=>i.category==='medicine')&&!beforeStructured.some(i=>i.category==='medicine')))){
      const recovered=structured.map((i,n):Item=>({id:`ocr-${firstItem+n+1}`,billName:fixZeroes(i.name),...matchMaster(i.name,medicines),
        category:i.category,unit:i.unit,pack:'',hsn:i.hsn,batch:i.batch,expiry:i.expiry,qty:i.qty,free:null,mrp:i.mrp,rate:i.rate,
        rateSource:'ocr',discount:i.discount,gst:i.gst,printedAmount:i.amount}));
      items.splice(firstItem,items.length-firstItem,...recovered);tableRows=recovered.length;
      warnings.push('Rows recovered from explicit units, prices or pharmaceutical field patterns. Check every line against the bill.');
    }
    const headerItems=items.slice(firstItem);
    // A recognised table's columns are stronger evidence than a multiplication guess.
    // Preserve printed discrepancies and richer medical fields rather than replace them.
    const readableHeader=headerItems.some(i=>i.qty!==null&&i.rate!==null&&i.printedAmount!=null);
    const core=readableHeader?[]:readItems(words);
    const coreItems=core.map((c,n):Item=>({id:`ocr-${firstItem+n+1}`,billName:fixZeroes(c.billName),...matchMaster(c.billName,medicines,''),
      category:'general',unit:'',pack:'',hsn:'',batch:'',expiry:'',qty:c.qty,free:null,mrp:null,rate:c.rate,
      rateSource:c.rateCalculated?'calculated':'ocr',discount:c.discount,gst:c.gst,printedAmount:c.amount,
      ...(c.qtyCalculated?{qtyCalculated:true}:{})}));
    if(!readableHeader&&core.filter(c=>!c.qtyCalculated&&!c.rateCalculated).length>verified(headerItems)&&coreItems.length>=headerItems.length){
      items.splice(firstItem,items.length-firstItem,...coreItems);
      tableRows=coreItems.length;
      for(let w=warnings.length-1;w>=0;w--)if(warnings[w].startsWith(`Page ${pageIndex+1}: `))warnings.splice(w,1);
      warnings.push('Items were read from quantity, rate and amount. Check every line against the bill.');
    }
    if(!(header||tableRows)||(!tableRows&&!sawFooter))warnings.push(`Page ${pageIndex+1}: no readable product table; check for missing items.`);
  }
  stripRowMarks(items);
  const spelled=totalInWords(allRows.filter(l=>!/^total\s+tax\s+in\s+words/i.test(l)).join(' '))??totalInWords(acceptedRaw.flatMap(p=>p.split(/\r?\n/)).filter(l=>!/^total\s+tax\s+in\s+words/i.test(l)).join(' '));
  if(spelled!==null){
    if(printedTotal===null)printedTotal=spelled;
    else if(Math.abs(printedTotal-spelled)>0.05)warnings.push(`Printed grand total differs from amount in words (${spelled.toFixed(2)}). Verify both.`);
  }
  // Unlabelled footer tables: accept figures only when they add up to the grand total.
  const sum=items.length&&items.every(i=>i.printedAmount!=null)?rounded(items.reduce((s,i)=>s+i.printedAmount!,0)):null;
  if(sum!==null&&printedTotal!==null&&explicitPrintedTax===null){
    const figures=(allRows.join(' ').match(/\d[\d,]*\.\d{2}(?!\d)/g)??[]).map(f=>toNumber(f)!);
    // A single tax figure, or equal CGST and SGST halves.
    const fits=(value:number)=>value>0&&value<sum*0.45&&Math.abs(sum+value-printedTotal!)<=1&&TYPICAL_GST.some(r=>r>0&&Math.abs(sum*r/100-value)<=0.2);
    const half=figures.find((f,i)=>figures.indexOf(f)!==i&&fits(rounded(f*2)));
    const tax=figures.find(fits)??(half===undefined?undefined:rounded(half*2));
    const rate=tax===undefined?undefined:TYPICAL_GST.find(r=>r>0&&Math.abs(sum*r/100-tax)<=0.2);
    if(tax!==undefined){
      printedSubtotal??=sum;explicitPrintedTax=tax;
      if(rate!==undefined&&items.filter(i=>i.gst!==null&&i.gst!==rate).length<items.length/3){
        for(const i of items)i.gst=rate;
        warnings.push('Invoice-level GST rate applied because printed tax totals reconcile; verify before saving.');
      }
    }
  }
  // Lines that show GST all agree and the footer prints that tax on the full item value.
  const seen=[...new Set(items.map(i=>i.gst).filter(g=>g!==null))];
  if(sum!==null&&seen.length===1&&items.some(i=>i.gst===null)){
    const tax=sum*seen[0]!/100;
    if((allRows.join(' ').match(/\d[\d,]*\.\d{2}(?!\d)/g)??[]).some(f=>Math.abs(toNumber(f)!-tax)<=0.05)){
      for(const i of items)i.gst??=seen[0];
      warnings.push('GST was not read on every line; filled from the matching footer tax. Verify before saving.');
    }
  }
  if(items.some(i=>i.qtyCalculated))warnings.push('Some quantities were not read and were calculated from amount and rate. Verify them.');
  // When no per-line GST is printed, accept a single invoice-wide rate only when
  // the printed tax amounts reconcile with the sum of the pre-tax line amounts.
  const taxParts=[...taxes.values()];
  const completeTaxComponents=(taxes.size===1&&taxes.has('IGST'))||(taxes.size===2&&taxes.has('CGST')&&taxes.has('SGST'));
  const componentTax=completeTaxComponents&&taxParts.every(t=>t.amount!==null)?rounded(taxParts.reduce((s,t)=>s+t.amount!,0)):null;
  if(taxes.size&&!completeTaxComponents&&explicitPrintedTax===null)warnings.push('Incomplete or conflicting GST components; printed tax total not assumed.');
  const printedTax=explicitPrintedTax??componentTax;
  if(explicitPrintedTax!==null&&componentTax!==null&&Math.abs(explicitPrintedTax-componentTax)>0.02)warnings.push('Printed total GST differs from the extracted tax components; review the footer.');
  const base=items.length&&items.every(i=>i.printedAmount!==null&&i.printedAmount!==undefined)?rounded(items.reduce((s,i)=>s+i.printedAmount!,0)):null;
  if(base!==null&&printedTax!==null&&componentTax!==null&&Math.abs(printedTax-componentTax)<=0.02&&taxParts.every(t=>t.rate!==null)&&taxParts.length<=2&&!(taxes.has('IGST')&&taxes.size>1)){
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
  // Only for tilted photos, where cells go missing; level photos keep the stricter rules above.
  const tilted=pages.some(page=>Math.abs(findHeaderLine(page)?.slope??0)>=0.01);
  const completed=tilted?completeFromTotals(items,printedTotal,printedTax,roundOff):null;
  if(completed){
    printedSubtotal??=completed.sum;
    if(completed.filled)warnings.push('Some amounts or rates were not read and were calculated; the lines add up to the printed total. Verify them.');
  }
  if(items.some(i=>i.category==='general'))warnings.push('General purchase layout detected. Batch, expiry and MRP may not apply.');
  const headerText=headerRows.join('\n');
  // Separate labels glued to the number, e.g. "GSTNO18..." or "...1ZCPAN:".
  const unglue=(l:string)=>l.replace(/(GST\s*(?:IN)?\s*[:.]?\s*)O(?=\d[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9])/gi,'$10').replace(/GST\s*(?:IN)?(?:\/UIN)?\s*(?:NO)?\.?\s*[:\-]?\s*(?=\d{2}[A-Z])/gi,'GSTIN ').replace(/(Z[A-Z0-9])(?=PAN)/g,'$1 ');
  const buyerMarker=(l:string)=>/\b(?:party\s*:|party(?=[A-Z ])|billed\s*to|bill\s*to|customer\s+detail|ship\s+to|buyer\s*:)/i.test(l)&&!/original\s+for/i.test(l);
  const buyerStart=headerRows.findIndex(buyerMarker);
  const supplierRows=buyerStart>=0?headerRows.slice(0,buyerStart):headerRows;
  const rawLines=(rawPages[0]??'').split(/\r?\n/);
  const rawBuyer=rawLines.findIndex(buyerMarker);
  const supplierGst=gstCandidates(supplierRows.map(unglue));
  const rawSupplier=rawBuyer>=0?gstCandidates(rawLines.slice(0,rawBuyer).map(unglue)):[];
  const gstins=[...new Set([...gstCandidates(headerRows.map(unglue)),...gstCandidates(rawLines.map(unglue))])];
  // Prefer a company-like line; ignore jurisdiction, invoice labels, dates and address metadata.
  const isName=(l:string)=>/[a-z]{3}/i.test(l)&&!/(?:jurisdiction|original for|tax invoice|gst invoice|invoice details|invoice no|current outstanding|balance|billed to|ref\.?\s*no|^date|^gst|^phone|^e-mail|^udyam|^irn|^ack|^state|^pan)/i.test(l);
  const companyLine=(l:string)=>isName(l)&&/\b(?:brothers|drugs|surgicals|pharma|pharmacy|medical|medico|distributors|agencies|traders|enterprises|regd|pvt|ltd)\b/i.test(l)&&!/^(?:address|hospital|customer|patient|phone|email)\b/i.test(l);
  const rawHeader=rawLines.slice(0,rawBuyer>=0?rawBuyer:Math.min(rawLines.length,20));
  const cleanVendor=(l:string)=>l.split(/\s+(?:Address|Hospital|Phone|Email|GSTIN|Tax ID)\s*:/i)[0].replace(/\s+[=|]+.*/,'').trim();
  const vendorCandidates=[...supplierRows,...rawHeader].map(cleanVendor);
  let vendorOnBill=vendorCandidates.find(companyLine)??vendorCandidates.find(isName)??'';
  if(/^(?:wholesale|retail)\s+(?:pharmacy|medical|pharma)\b/i.test(vendorOnBill)){
    const at=vendorCandidates.indexOf(vendorOnBill);
    const previous=vendorCandidates.slice(0,at).reverse().find(v=>/^[A-Za-z][A-Za-z-]{2,30}$/.test(v)&&!/invoice|hospital|pharmacy/i.test(v));
    if(previous)vendorOnBill=previous+' '+vendorOnBill;
  }
  const exactVendor=matchMaster(vendorOnBill,vendors);
  const eligible=supplierGst.length===1&&rawSupplier.length<=1&&(!rawSupplier.length||rawSupplier[0]===supplierGst[0])?supplierGst:supplierGst.length>1?[supplierGst[0]]:!supplierGst.length&&rawSupplier.length===1?rawSupplier:gstins.length===1?gstins:[];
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
  // A subtotal far above the grand total is a misread, usually a lost decimal point.
  if(printedTotal!==null&&printedTotal>0&&printedSubtotal!==null&&printedSubtotal>printedTotal*2){
    printedSubtotal=null;warnings.push('Printed subtotal was misread and has been left blank.');
  }
  if(printedTotal!==null&&printedSubtotal!==null&&printedTax!==null&&Math.abs(rounded(printedSubtotal+printedTax-(printedDiscount??0)+(roundOff??0))-printedTotal)>1)warnings.push('Printed subtotal, tax and grand total do not reconcile. Check charges, discount, round-off and OCR footer.');
  // A financial-year style code (XX/YY/123/26-27) is an invoice number even when its label is misread.
  const coded=acceptedRaw.join('\n').match(/\b[A-Z]{2,4}\/[A-Z]{1,4}\/\d{3,}\/\d{2}-\d{2}\b/g)??[];
  const commonest=[...coded].sort((a,b)=>coded.filter(c=>c===b).length-coded.filter(c=>c===a).length)[0];
  const number=invoiceNumber(headerText)||firstInvoiceNumber||invoiceNumber(rawPages[0]??'')||commonest||'';
  const dateRows=[...headerRows,...rawLines].filter(l=>!/^\s*(?:ack|due|order|challan|ref)\b/i.test(l)&&!/\bdue\s+date\b/i.test(l));
  const dateLine=dateRows.find(l=>/\b(?:invoice|inv|bill)\b.*\b(?:date|dated|dt)\b/i.test(l)&&normDate(l.slice(l.search(/\b(?:date|dated|dt)\b/i)))) ??
    dateRows.find(l=>/\b(?:dated|issue date|invoice date|date)\s*[:.-]?/i.test(l)&&normDate(l.slice(l.search(/\b(?:dated|issue date|invoice date|date)\b/i))));
  const date=(dateLine?normDate(dateLine.slice(Math.max(0,dateLine.search(/\b(?:date|dated|dt)\b/i)))):'')||
    valuesBelowLabel(toRows(pages[0]??[]),/^(?:(?:invoice|inv|bill|issue)\s+date|dated)[:.]?$/i).map(normDate).find(Boolean)||'';
  if(printedTotal===null)warnings.push('Printed grand total not read. Verify the bill total manually.');
  for(const i of items){
    if(i.qty!==null&&i.rate!==null&&i.printedAmount!=null){
      const taxable=rounded(i.qty*i.rate*(1-(i.discount??0)/100));
      const withTax=i.gst===null?null:rounded(taxable*(1+i.gst/100));
      if(Math.abs(taxable-i.printedAmount)>0.05&&(withTax===null||Math.abs(withTax-i.printedAmount)>0.05))
        warnings.push(`${i.billName}: quantity, rate and printed amount do not reconcile. Check the original row.`);
    }
  }
  if(sum!==null&&printedSubtotal!==null&&Math.abs(sum-printedSubtotal)>0.05&&
    (printedTax===null||Math.abs(sum-printedSubtotal-printedTax)>0.05))
    warnings.push('Extracted item amounts do not match the printed subtotal. Check for missing or misread products.');
  if(sum!==null&&printedTotal!==null&&printedSubtotal===null&&printedTax!==null&&
    Math.abs(rounded(sum-(printedDiscount??0)+(roundOff??0))-printedTotal)>0.05&&
    Math.abs(rounded(sum+printedTax-(printedDiscount??0)+(roundOff??0))-printedTotal)>0.05)
    warnings.push('Extracted item amounts, printed tax, discount and total do not reconcile. Check for missing or misread products.');
  return {invoice:{vendorOnBill,vendorCode:vendor.code,vendorMatch:vendor.match,gstin,number,date,printedTotal,printedSubtotal,printedTax,roundOff,printedDiscount,
    currency:/\$\s*\d/.test(allRows.join(' '))&&!/(?:₹|\bRs[.,]?\s*\d)/i.test(allRows.join(' '))?'$':undefined,
    extractionWarnings:[...new Set(warnings)],layoutText:allRows.join('\n')},items};
}

