import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBill, toNumber, toExpiry, matchMaster } from '../src/ocr/parse-bill.ts';
import { totals, itemIssues, isInvoiceDate, invoiceIssues } from '../src/ocr/validate-bill.ts';

const vendors=[{code:'V1',name:'ABC Pharma',detail:'19ABCDE1234F1Z5'}];
const medicines=[{code:'M1',name:'Paracetamol 650 mg TAB',detail:'15 tablets'},{code:'M2',name:'Paracetamol 500 mg TAB',detail:'10 tablets'}];
const w=(text,x,y,width=45)=>({text,x,y,width,height:10});
const headings=['Product','Pack','HSN','Batch','Expiry','Qty','Free','MRP','Rate','Disc','GST','Amount'];
const xs=[10,210,275,340,405,470,535,600,665,730,795,860];
const row=(values,y)=>values.flatMap((v,i)=>v?[w(v,xs[i],y,i===0?155:45)]:[]);
const header=[
 w('ABC Pharma',10,5,130),
 w('GSTIN 19ABCDE1234F1Z5',10,20,170),
 w('Invoice No INV-100',10,35,160),w('Date 30/12/2026',300,35,150),
 ...headings.map((h,i)=>w(h,xs[i],60)),
];
const line=['Paracetamol 650 mg TAB','15','3004','B25','12/28','10','0','50','20','0','12','224'];
const page=[...header,...row(line,80),w('Grand Total 224.00',705,120,170)];
test('strict numbers preserve zero but not missing or corrupt OCR',()=>{
 assert.equal(toNumber('0'),0); assert.equal(toNumber('₹1,234.50'),1234.5);
 assert.equal(toNumber(''),null); assert.equal(toNumber('1O'),null); assert.equal(toNumber('10+2'),null); assert.equal(toNumber('-5'),-5);
});
test('expiry and actual calendar validation',()=>{
 assert.equal(toExpiry('Dec-2028'),'12/28');assert.equal(toExpiry('13/28'),'13/28');
 assert.equal(isInvoiceDate('29/02/2024'),true);assert.equal(isInvoiceDate('31/02/2026'),false);
});
test('extract invoice and a full medicine row; exact match only with same pack',()=>{
 const r=parseBill([page],vendors,medicines);
 assert.equal(r.invoice.vendorCode,'V1');assert.equal(r.invoice.number,'INV-100');assert.equal(r.invoice.date,'30/12/2026');assert.equal(r.invoice.printedTotal,224);
 assert.equal(r.items.length,1); const i=r.items[0];
 assert.equal(i.code,'M1');assert.equal(i.hsn,'3004');assert.equal(i.batch,'B25');assert.equal(i.expiry,'12/28');assert.equal(i.free,0);assert.equal(i.qty,10);assert.equal(i.gst,12);
 assert.equal(totals(r.items).total,224);
});
test('fuzzy medicine, strength, unit or pack mismatch cannot auto-select',()=>{
 for(const [name,pack] of [['Paracetamol 650 TAB','15'],['Paracetamol 650 mg TAB','10'],['Paracetamol 650 ML TAB','15'],['Paracetamol 650 mg CAP','15']])
  assert.equal(matchMaster(name,medicines,pack).code,null);
});
test('missing numeric cells are errors and never produce an invented total',()=>{
 const cells=[...line];cells[6]='';cells[9]='';cells[10]='';
 const r=parseBill([[...header,...row(cells,80)]],vendors,medicines);
 assert.equal(r.items[0].free,null);assert.equal(r.items[0].discount,null);assert.equal(r.items[0].gst,null);
 assert.equal(totals(r.items).total,null);assert.ok(itemIssues(r.items[0]).some(x=>x.text.includes('GST')));
});
test('10+2 scheme is split without multiplying paid quantity',()=>{
 const l=[...line];l[5]='10+2';l[6]='';
 const {items}=parseBill([[...header,...row(l,80)]],vendors,medicines);
 assert.equal(items[0].qty,10);assert.equal(items[0].free,2);assert.equal(totals(items).total,224);
});
test('unrecognized pages remain visible as warnings; no stale table layout',()=>{
 const {items,invoice}=parseBill([page,[w('Unreadable page',10,10)]],vendors,medicines);
 assert.equal(items.length,1);assert.ok(invoice.extractionWarnings.some(x=>x.includes('Page 2')));
});
test('duplicate checking scopes by vendor, not invoice number alone',()=>{
 const r=parseBill([page],vendors,medicines);
 const base={id:'old',vendor:'Other',number:'inv-100',date:'30/12/2026',amount:224,status:'submitted'};
 assert.ok(!invoiceIssues(r.invoice,r.items,[{...base,vendorCode:'V2'}]).some(i=>i.text.includes('already submitted')));
 assert.ok(invoiceIssues(r.invoice,r.items,[{...base,vendorCode:'V1'}]).some(i=>i.text.includes('already submitted')));
});
