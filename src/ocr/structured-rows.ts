// Recover rows when OCR loses or joins column headers. These patterns require
// explicit unit + price + tax evidence, or two month/year cells + HSN + financial
// cells. They never require a vendor-specific template or an arithmetic match
// from every row, so a printed discrepancy remains visible.
import type { Word } from './parse-bill.ts';

export type StructuredRow = {
  name:string; qty:number; unit:string; rate:number; amount:number; gst:number|null;
  discount:number|null; batch:string; expiry:string; hsn:string; mrp:number|null;
  category:'general'|'medicine';
};

const numeric='\\d[\\d,]*(?:\\.\\d+)?';
const currency='(?:Rs[.,]?|INR|₹|\\$)';
const units='(?:KG|KGS|G|GM|PCS?|NOS?|TBS|TAB(?:S|LETS?)?|BTL[S]?|BOTTLES?|PKG|PKTS?|PACKS?|BOX(?:ES)?|STRIPS?|LTR|ML|L|UNITS?)';
const money='(?:'+currency+'\\s*)?('+numeric+')';
const month='(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[ -]+(?:20)?\\d{2}';
const general=new RegExp('^\\s*\\d{1,3}[.)]?\\s+(.+?)\\s+('+numeric+')\\s*('+units+')\\s+'+currency+'\\s*('+numeric+')\\s+'+currency+'\\s*('+numeric+')\\s*\\(\\s*('+numeric+')\\s*%\\s*\\)\\s+'+currency+'\\s*('+numeric+')\\s*$','i');
const medical=new RegExp('^\\s*(?:\\d{1,3}[.)]?\\s+)?(.+?)\\s+('+month+')\\s+('+month+')\\s+(\\d{4,8})\\s+('+numeric+')\\s*('+units+')\\s+'+money+'\\s+'+money+'\\s+('+numeric+')\\s*%?\\s+'+money+'\\s*$','i');
const number=(v:string)=>Number(/^\d+,\d{2}$/.test(v)?v.replace(',','.'):v.replace(/,/g,''));
const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const expiry=(v:string)=>String(months.indexOf(v.slice(0,3).toLowerCase())+1).padStart(2,'0')+'/'+v.slice(-2);
const cleanName=(v:string)=>v.replace(/^['‘’]+/,'').trim();
const close=(a:number,b:number)=>Math.abs(a-b)<=Math.max(.05,b*.001);

export function structuredRows(rows:Word[][]):StructuredRow[]{
  const groups:{general:StructuredRow[];medicine:StructuredRow[]}={general:[],medicine:[]};
  for(const row of rows){
    const line=row.map(w=>w.text).join(' ').replace(/[|¦]/g,' ').replace(/\s+/g,' ').trim();
    const g=line.match(general);
    if(g){
      const [,name,q,unit,r,tax,gst,a]=g;
      const [qty,rate,perTax,percent,amount]=[q,r,tax,gst,a].map(number);
      if(qty>0&&rate>0&&amount>=0&&percent>=0&&percent<=100&&close(rate*percent/100,perTax)&&/[a-z]{2}/i.test(name))
        groups.general.push({name:cleanName(name),qty,unit,rate,amount,gst:percent,discount:0,batch:'',expiry:'',hsn:'',mrp:null,category:'general'});
    }
    const m=line.match(medical);
    if(m){
      const [,nameAndBatch,,exp,hsn,q,unit,mr,r,d,a]=m;
      const [qty,mrp,rate,discount,amount]=[q,mr,r,d,a].map(number);
      // A batch is the last token before manufacture date, only if code-like.
      // A dosage ending in mg/ml or an unreadable batch is retained in the name.
      const batchMatch=nameAndBatch.match(/\s+([A-Za-z]*\d[A-Za-z\d./-]{0,23})$/);
      const batch=batchMatch?.[1]??'';
      const name=cleanName(batch?nameAndBatch.slice(0,-batch.length):nameAndBatch);
      if(qty>0&&rate>0&&mrp>=rate&&discount>=0&&discount<=100&&amount>=0&&/[a-z]{2}/i.test(name))
        groups.medicine.push({name,qty,unit,rate,amount,gst:null,discount,batch,expiry:expiry(exp),hsn,mrp,category:'medicine'});
    }
  }
  // At least two strongly structured lines and one independent reconciliation
  // are required to avoid turning arbitrary invoice metadata into product rows.
  return Object.values(groups).filter(group=>group.length>=2&&group.some(r=>{
    const base=r.qty*r.rate*(1-(r.discount??0)/100);
    return close(base,r.amount)||(r.gst!==null&&close(base*(1+r.gst/100),r.amount));
  })).sort((a,b)=>b.length-a.length)[0]??[];
}
