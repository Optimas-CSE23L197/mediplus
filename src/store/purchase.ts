import { create } from 'zustand';

import { HISTORY, SAMPLE_INVOICE, SAMPLE_ITEMS, VENDORS, type Bill, type Invoice, type Item } from '@/data/mock';

export type Page = { id: string; uri: string; name: string; kind: 'image' | 'pdf' };

type State = {
  user: { name: string; company: string } | null;
  pages: Page[];
  invoice: Invoice;
  items: Item[];
  history: Bill[];
  signIn: (name: string) => void;
  signOut: () => void;
  newBill: () => void;
  addPages: (pages: Omit<Page, 'id'>[]) => void;
  updatePage: (id: string, uri: string) => void;
  removePage: (id: string) => void;
  loadSample: () => void;
  setInvoice: (patch: Partial<Invoice>) => void;
  setItems: (items: Item[]) => void;
  saveItem: (item: Item) => void;
  removeItem: (id: string) => void;
  submit: () => Bill;
};

let seq = 0;
export const nextId = () => `n${Date.now()}-${seq++}`;

export const usePurchase = create<State>((set, get) => ({
  user: null,
  pages: [],
  invoice: SAMPLE_INVOICE,
  items: SAMPLE_ITEMS,
  history: HISTORY,
  signIn: (name) => set({ user: { name, company: 'Demo Medical Store' } }),
  signOut: () => set({ user: null, pages: [] }),
  newBill: () => set({ pages: [] }),
  addPages: (pages) => set((s) => ({ pages: [...s.pages, ...pages.map((p) => ({ ...p, id: nextId() }))] })),
  updatePage: (id, uri) => set((s) => ({ pages: s.pages.map((p) => (p.id === id ? { ...p, uri } : p)) })),
  removePage: (id) => set((s) => ({ pages: s.pages.filter((p) => p.id !== id) })),
  loadSample: () => set({ invoice: { ...SAMPLE_INVOICE }, items: SAMPLE_ITEMS.map((i) => ({ ...i })) }),
  setInvoice: (patch) => set((s) => ({ invoice: { ...s.invoice, ...patch } })),
  setItems: (items) => set({ items }),
  saveItem: (item) =>
    set((s) => ({
      items: s.items.some((i) => i.id === item.id)
        ? s.items.map((i) => (i.id === item.id ? item : i))
        : [...s.items, item],
    })),
  removeItem: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
  submit: () => {
    const { invoice, items, history } = get();
    const bill: Bill = {
      id: nextId(),
      vendor: VENDORS.find((v) => v.code === invoice.vendorCode)?.name ?? invoice.vendorOnBill,
      number: invoice.number,
      date: 'Today',
      amount: totals(items).total,
      status: 'submitted',
    };
    set({ history: [bill, ...history], pages: [] });
    return bill;
  },
}));

const round = (n: number) => Math.round(n * 100) / 100;

export function lineAmounts(i: Item) {
  const gross = i.qty * i.rate;
  const discount = (gross * i.discount) / 100;
  const gst = ((gross - discount) * i.gst) / 100;
  return { gross, discount, gst, total: round(gross - discount + gst) };
}

export function totals(items: Item[]) {
  const t = items.reduce(
    (acc, i) => {
      const a = lineAmounts(i);
      return { gross: acc.gross + a.gross, discount: acc.discount + a.discount, gst: acc.gst + a.gst };
    },
    { gross: 0, discount: 0, gst: 0 },
  );
  return {
    gross: round(t.gross),
    discount: round(t.discount),
    gst: round(t.gst),
    total: round(t.gross - t.discount + t.gst),
  };
}

export const money = (n: number) =>
  `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type Issue = { level: 'error' | 'warn'; text: string };

/** Months from now until the end of an MM/YY expiry. Negative means expired; null means unreadable. */
export function monthsLeft(expiry: string) {
  const m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry);
  if (!m) return null;
  const now = new Date();
  return (2000 + Number(m[2]) - now.getFullYear()) * 12 + (Number(m[1]) - 1 - now.getMonth());
}

export function itemIssues(i: Item): Issue[] {
  const out: Issue[] = [];
  if (!i.code) out.push({ level: 'error', text: i.match === 'ambiguous' ? 'Choose the right medicine' : 'Medicine not found' });
  if (!i.batch.trim()) out.push({ level: 'error', text: 'Batch number is missing' });
  const left = monthsLeft(i.expiry);
  if (left === null) out.push({ level: 'error', text: 'Enter expiry as MM/YY' });
  else if (left < 0) out.push({ level: 'error', text: 'Expired' });
  else if (left <= 6) out.push({ level: 'warn', text: `Expires in ${left} months` });
  if (!(i.qty > 0)) out.push({ level: 'error', text: 'Quantity must be above 0' });
  if (!(i.rate > 0)) out.push({ level: 'error', text: 'Rate must be above 0' });
  if (i.rate > i.mrp) out.push({ level: 'error', text: 'Rate is higher than MRP' });
  return out;
}

export function invoiceIssues(invoice: Invoice, items: Item[], history: Bill[]): Issue[] {
  const out: Issue[] = [];
  if (!invoice.vendorCode) out.push({ level: 'error', text: 'Choose the vendor' });
  if (!invoice.number.trim()) out.push({ level: 'error', text: 'Invoice number is missing' });
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(invoice.date)) out.push({ level: 'error', text: 'Enter the date as DD/MM/YYYY' });
  if (history.some((b) => b.status === 'submitted' && b.number === invoice.number.trim()))
    out.push({ level: 'error', text: 'This invoice number was already submitted' });
  if (items.length === 0) out.push({ level: 'error', text: 'Add at least one medicine' });
  const diff = round(totals(items).total - invoice.printedTotal);
  if (!invoice.printedTotal) out.push({ level: 'warn', text: 'Printed total was not read. Compare it with the bill.' });
  else if (Math.abs(diff) > 1) out.push({ level: 'warn', text: `Total differs from the printed bill by ${money(Math.abs(diff))}` });
  return out;
}
