import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBill, toNumber, toExpiry, matchMaster } from '../src/ocr/parse-bill.ts';
import { completeLines } from '../src/ocr/complete.ts';
import { totalInWords } from '../src/ocr/words-total.ts';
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

// Synthetic layouts model the visual structure of the supplied bills without storing real invoice images or identifiers.
const positioned=(text,x,y,width=42,slope=0)=>({text,x,y:y+slope*(x+width/2),width,height:10});
const hardware=(number='HW-100',slope=-0.045)=>{
 const a=(text,x,y,width=42)=>positioned(text,x,y,width,slope);
 return [
  a('Invoice',10,10,45),a('No',60,10,15),a(number,82,10,75),
  a('Dated',600,10,42),a('19-Dec-26',650,10,80),
  a('Example Brothers',250,30,140),a('GSTIN',220,45),a('19ABCDE1234F1Z5',265,45,110),
  a('Party:',220,65),a('Example Buyer',265,65,120),
  a('GSTIN',220,80),a('19ZZZZZ9999Z1Z9',265,80,110),
  a('Sl',12,110,13),a('Description',135,110,70),a('of',211,110,12),a('Goods',227,110,37),
  a('HSN/SAC',330,110,60),a('Quantity',410,110,58),
  a('Rate',520,110,28),a('Rate',606,110,28),a('per',660,110,22),a('Disc.%',700,110,40),a('Amount',790,110,54),
  a('(Incl. of Tax)',499,123,72),
  a('1',12,145,8),a('CPVC',35,145,34),a('Pipe',72,145,27),a('20mm',103,145,39),
  a('39172390',330,145,62),a('1',424,145,8),a('Nos.',435,145,27),
  a('118.00',510,145,42),a('100.00',598,145,46),a('Nos.',660,145,27),a('100.00',787,145,53),
  a('CGST',240,170,36),a('Output@9%',280,170,80),a('9',610,170,8),a('%',621,170,8),a('9.00',807,170,33),
  a('SGST',240,183,36),a('Output@9%',280,183,80),a('9',610,183,8),a('%',621,183,8),a('9.00',807,183,33),
  a('Rounding Off',280,197,80),a('0.00',807,197,33),
  a('Total',300,212,33),a('1 Nos.',420,212,45),a('₹',775,212,10),a('118.00',787,212,53),
 ];
};
test('slanted general invoice with HSN/SAC, units, two rate columns and printed tax footer',()=>{
 const r=parseBill([hardware()],vendors,medicines);
 assert.equal(r.items.length,1,JSON.stringify(r));
 const i=r.items[0];
 assert.equal(i.billName,'CPVC Pipe 20mm');assert.equal(i.category,'general');
 assert.equal(i.hsn,'39172390');assert.equal(i.qty,1);assert.equal(i.unit,'Nos.');
 assert.equal(i.rate,100);assert.equal(i.taxInclusiveRate,118);
 assert.equal(i.printedAmount,100);assert.equal(i.gst,18);assert.equal(i.discount,0);
 assert.equal(r.invoice.number,'HW-100');assert.equal(r.invoice.date,'19/12/2026');assert.equal(r.invoice.printedTotal,118);
 assert.equal(r.invoice.gstin,'19ABCDE1234F1Z5');assert.equal(r.invoice.printedTax,18);
 assert.ok(!itemIssues(i).some(x=>x.text.includes('Batch number is missing')));
});
test('different invoice number in another image is excluded instead of merged',()=>{
 const r=parseBill([hardware('HW-100',0),hardware('HW-200',0)],vendors,medicines);
 assert.equal(r.items.length,1);assert.ok(r.invoice.extractionWarnings.some(x=>x.includes('different invoice number')));
});
test('medical bill with separate PACK continuation line and printed pre-tax amount',()=>{
 const a=(text,x,y,width=45)=>positioned(text,x,y,width);
 const page=[
  a('Example Drugs',80,10,100),a('Inv No MED-001',10,25,110),a('Date 10/12/26',420,25,100),
  a('Sr',10,55,14),a('Product',100,55,55),a('HSN',260,55,30),a('MFG',320,55,30),
  a('QTY',385,55,25),a('Batch',440,55,36),a('EXP',510,55,30),a('MRP',570,55,30),a('Rate',630,55,30),a('GST%',690,55,33),a('Amount',770,55,50),
  a('1',10,75,8),a('LAB TEST KIT',34,75,85),a('30051090',250,75,55),a('EXAMPLE',315,75,50),a('2',390,75,8),
  a('AB123',433,75,42),a('01/30',506,75,36),a('375.00',564,75,50),a('130.00',623,75,46),a('5.0',695,75,22),a('260.00',763,75,53),
  a('PACK',34,86,34),a('200',72,86,20),a('NOS',96,86,26),a('Grand Total:',650,180,90),a('273.00',763,180,53),
 ];
 const r=parseBill([page],vendors,medicines);
 assert.equal(r.items.length,1,JSON.stringify(r));
 const i=r.items[0];assert.equal(i.billName,'LAB TEST KIT');assert.equal(i.pack,'200 NOS');assert.equal(i.batch,'AB123');
 assert.equal(i.qty,2);assert.equal(i.rate,130);assert.equal(i.mrp,375);assert.equal(i.gst,5);assert.equal(i.printedAmount,260);
 assert.equal(r.invoice.printedTotal,273);assert.equal(r.invoice.date,'10/12/2026');
});
test('continuation page containing only rounding and final total is not a product row',()=>{
 const a=(text,x,y,width=45)=>positioned(text,x,y,width);
 const page=[a('Invoice No HW-100',10,10,150),a('Description',120,55,70),a('HSN/SAC',330,55,60),a('Quantity',410,55,58),a('Rate',606,55,28),a('Amount',790,55,54),
 a('Rounding Off',240,85,90),a('0.12',790,85,40),a('Total',300,110,35),a('1 Nos.',420,110),a('₹',775,110,10),a('118.12',790,110,50)];
 const r=parseBill([hardware('HW-100',0),page],vendors,medicines);
 assert.equal(r.items.length,1);assert.equal(r.invoice.roundOff,0.12);assert.equal(r.invoice.printedTotal,118.12);
 assert.ok(!r.invoice.extractionWarnings.some(x=>x.includes('Page 2: no readable')));
});
test('variable row slope and fragmented amount heading retain complete numeric rows',()=>{
 const base=hardware('HW-100',0);
 const body=base.filter(w=>w.y===145);
 const page=[
  ...base.filter(w=>w.y<145).map(w=>w.text==='Amount'?{...w,y:123}:w),
  ...[0,1,2,3].flatMap(i=>body.map(w=>({...w,text:w.x===12?String(i+1):w.text,y:w.y+i*22}))),
  ...base.filter(w=>w.y>145).map(w=>({...w,y:w.y+100})),
 ].map(w=>({...w,y:w.y+(-0.045-0.00022*(w.y-110))*(w.x+w.width/2)+((Math.round(w.x)%3)-1)*0.5}));
 const r=parseBill([page],vendors,medicines);
 assert.equal(r.items.length,4,JSON.stringify(r.items));
 for(const line of r.items){
  assert.equal(line.billName,'CPVC Pipe 20mm');
  assert.equal(line.qty,1);assert.equal(line.rate,100);assert.equal(line.printedAmount,100);
 }
});
test('raw invoice header fallback preserves supplier tax ID and split invoice number',()=>{
 const page=hardware('HW-100',0).filter(w=>w.y!==10&&w.y!==45&&w.y!==80);
 const raw='Invoice No\nHW / 100-26\nExample Brothers\nGSTIN/UIN: 19 ABCDE 1234 F 1 Z 5\nParty: Example Buyer\nGSTIN: 19ZZZZZ9999Z1Z9\nGrand Total 118.00';
 const r=parseBill([page],vendors,medicines,[raw]);
 assert.equal(r.invoice.number,'HW/100-26');
 assert.equal(r.invoice.gstin,'19ABCDE1234F1Z5');
});
test('recover missing exclusive rate only from independently consistent printed figures',()=>{
 const page=hardware('HW-100',0).filter(w=>!(w.y===145&&w.x===598));
 const r=parseBill([page],[],[]);
 assert.equal(r.items[0].rate,100);
 assert.equal(r.items[0].rateSource,'calculated');
 assert.equal(r.items[0].discount,0);
 assert.equal(r.invoice.vendorMatch,'unmatched');
 assert.ok(itemIssues(r.items[0]).some(i=>i.text.includes('rate calculated')));
 const wrong=page.map(w=>w.y===145&&w.x===510?{...w,text:'125.00'}:w);
 assert.equal(parseBill([wrong],[],[]).items[0].rate,null);
 const discounted=[...page,positioned('5',715,145,12)];
 assert.equal(parseBill([discounted],[],[]).items[0].rate,null);
 const unreadable=[...page,positioned('?',715,145,12)];
 assert.equal(parseBill([unreadable],[],[]).items[0].rate,null);
});
test('numeric rate followed by a unit in one OCR element is read without calculation',()=>{
 const page=hardware('HW-100',0).filter(w=>!(w.y===145&&w.x===660))
  .map(w=>w.y===145&&w.x===598?{...w,text:'100.00 Nos.'}:w);
 const r=parseBill([page],[],[]);
 assert.equal(r.items[0].rate,100);
 assert.equal(r.items[0].rateSource,'ocr');
});
test('strip glued row index only in serial-column geometry',()=>{
 const page=hardware('HW-100',0).filter(w=>!(w.y===145&&w.x===12))
  .map(w=>w.y===145&&w.x===35?{...w,text:'1CPVC',x:12,width:57}:w);
 assert.equal(parseBill([page],[],[]).items[0].billName,'CPVC Pipe 20mm');
});
test('buyer-copy label does not hide vendor, medical multi-column table and split GST decimals parse',()=>{
 const a=(text,x,y,width=42)=>positioned(text,x,y,width,-0.045);
 const page=[
  a('TAX INVOICE',330,15,100),a('Original for Buyer',700,15,130),
  a('Example Drugs & Surgicals',240,35,240),a('GSTIN 19ABCDE1234F1Z5',80,51,180),
  a('BILLED TO (BUYER)',12,70,140),a('Invoice Details',520,70,130),
  a('Example Buyer',12,85,130),a('Invoice N0.:',520,85,85),a('MED/321',670,85,65),
  a('Invoice Date',520,100,80),a('14-12-2026',670,100,90),
  a('S.No.',12,145,24),a('Producl',95,145,55),a('HSN',250,145,33),a('Pack',310,145,35),
  a('Qly',370,145,28),a('Free',415,145,34),a('Batch',465,145,40),a('Exp',520,145,28),
  a('MRP',575,145,34),a('Rate',635,154,28),a('Dis%',685,154,30),a('GST%',735,154,34),a('Amount',790,154,55),
  a('1',12,175,8),a('Sample Kit',54,175,115),a('90189099',240,175,62),a('1X25S',310,175,44),
  a('10',370,175,18),a('0',420,175,8),a('B031',465,175,34),a('07/31',520,175,40),
  a('230.00',570,175,46),a('12.50',630,175,42),a('0.00',685,175,30),a('5.0',735,175,22),a('125.00',790,175,55),
  a('Sub Total',650,220,70),a('125.00',790,220,50),
  a('ADD CGST',650,235,70),a('3',790,235,8),a('.',801,235,4),a('12',808,235,16),
  a('ADD SGST',650,250,70),a('3',790,250,8),a('.',801,250,4),a('13',808,250,16),
  a('TOTAL GST',12,265,70),a('6.25',245,265,32),a('GRAND TOTAL (Rs.)',630,265,128),a('131.25',790,265,55),
 ];
 const r=parseBill([page],[],[]);
 assert.equal(r.invoice.vendorOnBill,'Example Drugs & Surgicals');
 assert.equal(r.invoice.number,'MED/321');
 assert.equal(r.invoice.printedTax,6.25);
 assert.equal(r.invoice.printedSubtotal,125);
 assert.equal(r.invoice.printedTotal,131.25);
 assert.equal(r.items.length,1,JSON.stringify(r));
 assert.equal(r.items[0].billName,'Sample Kit');assert.equal(r.items[0].qty,10);
 assert.equal(r.items[0].rate,12.5);assert.equal(r.items[0].gst,5);
 assert.equal(r.items[0].batch,'B031');
 const noName=page.filter(w=>w.text!=='Producl');
 assert.equal(parseBill([noName],[],[]).items[0].billName,'Sample Kit');
});
test('a partial CGST/SGST footer is not reported as total tax',()=>{
 const page=hardware('HW-100',0).filter(w=>w.y!==183);
 const r=parseBill([page],[],[]);
 assert.equal(r.invoice.printedTax,null);
 assert.equal(r.items[0].gst,null);
 assert.ok(r.invoice.extractionWarnings.some(w=>w.includes('Incomplete or conflicting GST')));
});
test('recover medical row with fused HSN/pack and missing right-side headings',()=>{
 const a=(text,x,y,width=42)=>positioned(text,x,y,width,0);
 const page=[
  a('Example Medical',250,10,150),a('Invoice No MED-500',30,30,170),
  a('S.No.',12,65,24),a('Product',100,65,55),a('HSN',240,65,35),
  a('Qty',370,65,28),a('Free',415,65,32),a('Batch',465,65,40),a('Exp',520,65,30),
  a('1',12,90,8),a('Test Device',54,90,110),a('|901890991X25S',240,90,103),
  a('100',370,90,24),a('0',420,90,8),a('B031',465,90,34),a('731',520,90,30),
  a('25.00',570,90,42),a('10.50',630,90,42),a('0.00',685,90,30),a('5.0',735,90,22),a('1050.00',790,90,60),
  a('Sub Total',650,170,70),a('1050.00',790,170,50),
  a('Total GST',650,185,70),a('52.50',790,185,50),
  a('Grand Total',650,200,80),a('1102.50',790,200,55),
 ];
 const r=parseBill([page],[],[]);
 assert.equal(r.items.length,1,JSON.stringify(r));
 const i=r.items[0];
 assert.equal(i.hsn,'90189099');assert.equal(i.pack,'1X25S');assert.equal(i.expiry,'07/31');
 assert.equal(i.qty,100);assert.equal(i.free,0);assert.equal(i.batch,'B031');
 assert.equal(i.mrp,25);assert.equal(i.rate,10.5);assert.equal(i.discount,0);
 assert.equal(i.gst,5);assert.equal(i.printedAmount,1050);
 const wrong=page.map(w=>w.text==='1050.00'&&w.y===90?{...w,text:'777.00'}:w);
 const bad=parseBill([wrong],[],[]).items[0];
 assert.equal(bad.rate,null);assert.equal(bad.printedAmount,null);
 const missing=page.filter(w=>!(w.y===90&&w.text==='10.50'));
 assert.equal(parseBill([missing],[],[]).items[0].rate,null);
});
test('fused financial headings are segmented and recognized',()=>{
 const a=(text,x,y,width=42)=>positioned(text,x,y,width);
 const page=[
  a('Product',40,20,60),a('HSN',200,20,32),a('Pack',270,20,35),a('Qty',340,20,28),a('Free',390,20,30),
  a('Batch',440,20,40),a('Exp',490,20,30),a('MRPRateDis%GST%Amount',540,20,300),
  a('Test Device',40,50,90),a('90189099',200,50,55),a('1X25S',270,50,42),a('10',340,50,16),
  a('0',390,50,12),a('A123',440,50,36),a('7/31',490,50,36),a('25.00',540,50,36),
  a('10.00',595,50,40),a('0',650,50,18),a('5',700,50,12),a('100.00',775,50,55),
 ];
 const r=parseBill([page],[],[]);
 assert.equal(r.items.length,1,JSON.stringify(r));
 assert.equal(r.items[0].rate,10);assert.equal(r.items[0].printedAmount,100);
 assert.equal(r.items[0].mrp,25);assert.equal(r.items[0].gst,5);
});
test('local OCR retry adds missing fields without overwriting a known amount or identity',async()=>{
 const {acceptOCRRetry,needsOCRRetry}=await import('../src/ocr/retry.ts');
 const good=parseBill([hardware('HW-100',0)],[],[]);
 const original={invoice:good.invoice,items:good.items.map(i=>({...i,rate:null,printedAmount:null}))};
 assert.equal(needsOCRRetry(original),true);
 assert.equal(acceptOCRRetry(original,good),true);
 assert.equal(acceptOCRRetry(original,{...good,invoice:{...good.invoice,printedTotal:999}}),false);
 assert.equal(acceptOCRRetry(original,{...good,invoice:{...good.invoice,number:'OTHER-1'}}),false);
 assert.equal(acceptOCRRetry(original,{...good,items:good.items.map(i=>({...i,qty:999}))}),false);
 assert.equal(acceptOCRRetry(good,good),false);
});

const word=(text,x,y)=>({text,x,y,width:text.length*9,height:16});
const cols=(y,list)=>list.map(([x,t])=>word(t,x,y));
const tableHead=cols(100,[[20,'Product'],[300,'Pack'],[380,'Batch'],[470,'Exp'],[560,'Qty'],[640,'MRP'],[720,'Rate'],[800,'GST'],[880,'Amount']]);
const tableLine=(y,name)=>cols(y,[[20,name],[300,'15s'],[380,'AB12'],[470,'10/28'],[560,'10'],[640,'34.00'],[720,'24.00'],[800,'12'],[880,'240.00']]);

test('rows on a page without headings use the previous columns',()=>{
  const r=parseBill([[...tableHead,...tableLine(130,'PARACETAMOL')],[...tableLine(40,'CETIRIZINE'),...tableLine(70,'AZITHRAL')]],[],[]);
  assert.deepEqual(r.items.map(i=>i.billName),['PARACETAMOL','CETIRIZINE','AZITHRAL']);
  assert.equal(r.items[2].rate,24);
});

test('row numbers glued to names are removed',()=>{
  const names=['1Cpvc Pipe','2Cpvc Tee','zBolt Fastner','VTeflon Tap'];
  const r=parseBill([[...tableHead,...names.flatMap((n,i)=>tableLine(130+i*30,n))]],[],[]);
  assert.deepEqual(r.items.map(i=>i.billName),['Cpvc Pipe','Cpvc Tee','Bolt Fastner','Teflon Tap']);
});

test('tilted photo: values are matched column by column',()=>{
 const tilt=(text,x,y)=>positioned(text,x,y-x*0.05,Math.max(20,text.length*8));
 const head=[['Product',40],['HSN',300],['Qty',400],['Rate',500],['Amount',620]].map(([t,x])=>tilt(t,x,200));
 const lines=[['Alpha Tablet','30049099','2','130.00','260.00'],['Beta Syrup','30049011','4','55.00','220.00'],['Gamma Drops','30049012','5','12.00','60.00']];
 const body=lines.flatMap((l,r)=>l.map((t,c)=>tilt(t,[40,300,400,500,620][c],230+r*26)));
 const r=parseBill([[...head,...body]],[],[]);
 assert.deepEqual(r.items.map(i=>[i.billName,i.qty,i.rate,i.printedAmount]),[['Alpha Tablet',2,130,260],['Beta Syrup',4,55,220],['Gamma Drops',5,12,60]]);
});

test('missing line amount is filled only when the bill total reconciles',()=>{
 const tilt=(text,x,y)=>positioned(text,x,y-x*0.05,Math.max(20,text.length*8));
 const head=[['Product',40],['HSN',300],['Qty',400],['Rate',500],['Amount',620]].map(([t,x])=>tilt(t,x,200));
 const lines=[['Alpha Tablet','30049099','2','100.00','200.00'],['Beta Syrup','30049011','4','50.00',null],['Gamma Drops','30049012','5','20.00','100.00']];
 const body=lines.flatMap((l,r)=>l.map((t,c)=>t&&tilt(t,[40,300,400,500,620][c],230+r*26)).filter(Boolean));
 const foot=total=>[tilt('Total GST 25.00',40,400),tilt(`Grand Total ${total}`,40,430)];
 assert.equal(parseBill([[...head,...body,...foot('525.00')]],[],[]).items[1].printedAmount,200);
 assert.equal(parseBill([[...head,...body,...foot('900.00')]],[],[]).items[1].printedAmount,null);
});

const sheet=(lines,xs,slope=0)=>lines.flatMap((l,r)=>l.map((t,c)=>t&&positioned(t,xs[c],200+r*30-slope*xs[c],Math.max(20,t.length*8))).filter(Boolean));

test('unknown headings and layout: items are found from quantity, rate and amount',()=>{
 const page=sheet([
  ['Goods supplied','Code no','How many','Each','Line value'],
  ['Alpha Tablet','30049099','2','130.00','260.00'],
  ['Beta Syrup','30049011','4','55.00','220.00'],
  ['Gamma Drops','30049012',null,'12.00','60.00'],
 ],[40,300,420,520,640],0.04);
 const r=parseBill([page],[],[]);
 assert.deepEqual(r.items.map(i=>[i.billName,i.qty,i.rate,i.printedAmount]),
  [['Alpha Tablet',2,130,260],['Beta Syrup',4,55,220],['Gamma Drops',5,12,60]]);
 assert.equal(r.items[2].qtyCalculated,true);
});

test('line discount and tax-inclusive amounts are explained',()=>{
 const xs=[40,300,400,500,600];
 const discounted=parseBill([sheet([['Alpha Tablet','10','20.00','5','190.00'],['Beta Syrup','3','100.00','5','285.00']],xs)],[],[]);
 assert.deepEqual(discounted.items.map(i=>i.discount),[5,5]);
 const inclusive=parseBill([sheet([['Alpha Tablet','2','100.00',null,'236.00'],['Beta Syrup','5','10.00',null,'59.00']],xs)],[],[]);
 assert.deepEqual(inclusive.items.map(i=>[i.qty,i.rate,i.gst]),[[2,100,18],[5,10,18]]);
});

test('text whose figures do not multiply out is not turned into items',()=>{
 const page=sheet([['Phone','373','2324','917'],['Account','503','0052','2151']],[40,300,400,500]);
 assert.equal(parseBill([page],[],[]).items.length,0);
});

test('a missing quantity, rate or amount is calculated from the other two and GST from the tax total',()=>{
 const line=(qty,rate,printedAmount)=>({billName:'x',qty,rate,printedAmount,discount:null,gst:null});
 const r=completeLines([line(20,207.63,null),line(2,null,67.8),line(null,237,474.58),line(4,null,null)].slice(0,3),845.1);
 assert.deepEqual(r.items.map(i=>[i.qty,i.rate,i.printedAmount,i.discount,i.gst]),
  [[20,207.63,4152.6,0,18],[2,33.9,67.8,0,18],[2,237.29,474.58,0,18]]);
 const unreadable=completeLines([line(1000,null,null)],858.5);
 assert.deepEqual([unreadable.items[0].rate,unreadable.items[0].printedAmount,unreadable.items[0].gst],[null,null,null]);
});

test('split and missing decimal points are recovered, and MRP is not taken as GST',()=>{
 const at=(text,x,y)=>positioned(text,x,y,text.length*8);
 const line=(y,name,rate,mrp,gst,amount)=>[at(name,40,y),at('1000',300,y),at(mrp,400,y),...rate,at(gst,600,y),at(amount,700,y),at('00',700+amount.length*8+3,y)];
 const r=parseBill([[...line(200,'DRIP SET',[at('11.96',500,200)],'230.00','5o','11960'),...line(230,'SYRINGE SET',[at('521',500,230)],'12.00','50','5210')]],[],[]);
 assert.deepEqual(r.items.map(i=>[i.billName,i.qty,i.rate,i.gst,i.printedAmount]),
  [['DRIP SET',1000,11.96,null,11960],['SYRINGE SET',1000,5.21,null,5210]]);
});

test('bill total is read from the amount in words',()=>{
 assert.equal(totalInWords('(RUPEES FOUR THOUSAND FOUR HUNDRED THIRTY ONE ONLY)'),4431);
 assert.equal(totalInWords('Amount in words: Rs Eighteen Thousand and Twenty Nine only'),18029);
 assert.equal(totalInWords('Rupees One Lakh Five Only'),100005);
 assert.equal(totalInWords('Rupees Four Th0usand Only'),null);
});


test('retail tax invoice keeps all rows, including quantity one, accepts dollar unit price and full month date',()=>{
  const x=[20,260,400,550];
  const p=[
    w('Example Pharmacy Address: Sample Street',20,10,210),
    w('Invoice No INV-300',20,30,140),w('Issue Date: July 24, 2026',300,30,160),
    ...sheet([['Medicine Name','Qty','Unit','Amount'],['Product A','30','$0.50','$15.00'],
      ['Product B','100','$0.10','$10.00'],['Product C','60','$0.20','$12.00'],
      ['Disposable supplies','1','$15.00','$15.00'],['Product D','10','$4.00','$40.00']],x),
    w('Subtotal: $92.00',500,390,140),w('Tax (8.00%): $7.36',500,410,140),w('Grand Total: $99.36',500,430,140),
  ];
  const r=parseBill([p],[],[]);
  assert.equal(r.invoice.vendorOnBill,'Example Pharmacy');assert.equal(r.invoice.date,'24/07/2026');
  assert.equal(r.invoice.printedTotal,99.36);assert.equal(r.invoice.printedSubtotal,92);assert.equal(r.invoice.printedTax,7.36);assert.equal(r.invoice.currency,'$');
  assert.deepEqual(r.items.map(i=>[i.qty,i.rate,i.printedAmount]),[[30,.5,15],[100,.1,10],[60,.2,12],[1,15,15],[10,4,40]]);
  assert.ok(r.items.every(i=>i.gst===null));
});

test('explicit units and tax-per-unit recover rows with missing headings without silently correcting printed amounts',()=>{
  const p=sheet([
    ['1','Apple','5 KG','Rs. 100.00','Rs. 5.00 (5%)','Rs. 525.00'],
    ['2','Orange','10 KG','Rs. 40.00','Rs. 2.00 (5%)','Rs. 525.00'],
    ['3','Orange','5 KG','Rs. 40.00','Rs. 2.00 (5%)','Rs. 210.00'],
  ],[10,50,260,400,540,700]);
  const r=parseBill([[...p,w('Discount Rs. 100.00',550,310,160),w('Total 20 Rs. 55.00 Rs. 1055.00',400,340,260)]],[],[]);
  assert.deepEqual(r.items.map(i=>[i.billName,i.qty,i.rate,i.gst,i.printedAmount]),
     [['Apple',5,100,5,525],['Orange',10,40,5,525],['Orange',5,40,5,210]]);
  assert.equal(r.invoice.printedDiscount,100);assert.equal(r.invoice.printedTotal,1055);assert.equal(r.invoice.printedTax,55);
  assert.ok(r.invoice.extractionWarnings.some(s=>s.includes('Orange:')&&s.includes('do not reconcile')));
});

test('medical pattern recovers batch, expiry, HSN, MRP and rate even when headings are unreadable',()=>{
  const p=sheet([
    ['Alpha Tablet','A1','Dec 2024','Dec 2026','30045031','10 TBS','50,00','40,00','10.00','360.00'],
    ['Beta Syrup','30045031','Jul 2023','Dec 2025','30045031','20 BTL','90.00','80.00','10.00','1,440.00'],
    ['Gamma Cream','C23456','Jan 2022','Dec 2024','30042019','10 PKG','55.00','45,00','10.00','405.00'],
  ],[10,190,270,370,470,570,660,730,800,880]);
  const r=parseBill([[...p,w('IGST (12.00%) 264.60',500,320,160),w('Grand Total ₹ 2,469.60',500,345,160)]],[],[]);
  assert.equal(r.invoice.printedTotal,2469.60);assert.equal(r.invoice.printedSubtotal,2205);assert.equal(r.invoice.printedTax,264.60);
  assert.deepEqual(r.items.map(i=>[i.batch,i.expiry,i.hsn,i.unit,i.qty,i.mrp,i.rate,i.gst,i.printedAmount]),
   [['A1','12/26','30045031','TBS',10,50,40,12,360],['30045031','12/25','30045031','BTL',20,90,80,12,1440],['C23456','12/24','30042019','PKG',10,55,45,12,405]]);
  assert.equal(totalInWords('TWO THOUSAND FOUR HUNDRED AND SIXTY-NINE RUPEES AND SIXTY PAISA ONLY'),2469.60);
});

test('retry may add a missed row but cannot alter an existing row or collapse duplicate names',async()=>{
  const {acceptOCRRetry}=await import('../src/ocr/retry.ts');
  const r=parseBill([page],vendors,medicines);
  const candidate={...r,items:[r.items[0],{...r.items[0],id:'new',qty:12}]};
  assert.equal(acceptOCRRetry(r,candidate),true);
  assert.equal(acceptOCRRetry(r,{...candidate,items:candidate.items.map(i=>({...i,rate:999}))}),false);
});
