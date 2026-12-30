import { create } from 'zustand';
import { SAMPLE_INVOICE, SAMPLE_ITEMS, VENDORS, type Bill, type Invoice, type Item } from '@/data/mock';
import { totals } from '@/ocr/validate-bill';
export { invoiceIssues, itemIssues, lineAmounts, money, monthsLeft, totals } from '@/ocr/validate-bill';
export type { Issue } from '@/ocr/validate-bill';

export type Page = { id: string; uri: string; name: string; kind: 'image' | 'pdf' };
type Draft = { invoice: Invoice; items: Item[]; pages: Page[] };
type State = Draft & {
  user: {name:string;company:string}|null;
  history: Bill[];
  drafts: Record<string,Draft>;
  draftId: string|null;
  isSample: boolean;
  signIn: (name:string)=>void;
  signOut: ()=>void;
  newBill: ()=>void;
  clearExtraction: ()=>void;
  addPages: (pages:Omit<Page,'id'>[])=>void;
  updatePage: (id:string,uri:string)=>void;
  removePage: (id:string)=>void;
  loadSample: ()=>void;
  openDraft: (id:string)=>boolean;
  setInvoice: (patch:Partial<Invoice>)=>void;
  setItems: (items:Item[])=>void;
  saveItem: (item:Item)=>void;
  removeItem: (id:string)=>void;
  saveDraft: ()=>Bill|null;
};
const blankInvoice=():Invoice=>({vendorOnBill:'',vendorCode:null,vendorMatch:'unmatched',gstin:'',number:'',date:'',printedTotal:null});
let seq=0;
export const nextId=()=>`n${Date.now()}-${seq++}`;

export const usePurchase=create<State>((set,get)=>({
  user:null,pages:[],invoice:blankInvoice(),items:[],history:[],drafts:{},draftId:null,isSample:false,
  signIn:name=>set({user:{name,company:'Demo Medical Store'}}),
  signOut:()=>set({user:null,pages:[],invoice:blankInvoice(),items:[],history:[],drafts:{},draftId:null,isSample:false}),
  newBill:()=>set({pages:[],invoice:blankInvoice(),items:[],draftId:null,isSample:false}),
  clearExtraction:()=>set({invoice:blankInvoice(),items:[],draftId:null,isSample:false}),
  addPages:pages=>set(s=>({pages:[...s.pages,...pages.map(p=>({...p,id:nextId()}))]})),
  updatePage:(id,uri)=>set(s=>({pages:s.pages.map(p=>p.id===id?{...p,uri}:p)})),
  removePage:id=>set(s=>({pages:s.pages.filter(p=>p.id!==id)})),
  loadSample:()=>set({invoice:{...SAMPLE_INVOICE},items:SAMPLE_ITEMS.map(i=>({...i})),pages:[],draftId:null,isSample:true}),
  openDraft:id=>{
    const d=get().drafts[id];
    if(!d) return false;
    set({invoice:{...d.invoice},items:d.items.map(i=>({...i})),pages:d.pages.map(p=>({...p})),draftId:id,isSample:false});
    return true;
  },
  setInvoice:patch=>set(s=>({invoice:{...s.invoice,...patch}})),
  setItems:items=>set({items}),
  saveItem:item=>set(s=>({items:s.items.some(i=>i.id===item.id)?s.items.map(i=>i.id===item.id?item:i):[...s.items,item]})),
  removeItem:id=>set(s=>({items:s.items.filter(i=>i.id!==id)})),
  saveDraft:()=>{
    const {invoice,items,pages,drafts,draftId,history,isSample}=get();
    // Never allow demonstration data to become a real purchase record.
    if (isSample) return null;
    const id=draftId??nextId();
    const bill:Bill={id,vendorCode:invoice.vendorCode??undefined,vendor:VENDORS.find(v=>v.code===invoice.vendorCode)?.name??(invoice.vendorOnBill||'Unknown vendor'),
      number:invoice.number||'No invoice number',date:invoice.date||'Unknown date',amount:invoice.printedTotal??totals(items).total,status:'draft'};
    set({draftId:id,history:[bill,...history.filter(b=>b.id!==id)],drafts:{...drafts,[id]:{
      invoice:{...invoice},items:items.map(i=>({...i})),pages:pages.map(p=>({...p})),
    }}});
    return bill;
  },
}));
