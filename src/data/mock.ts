// Sample data for the UI prototype. Replace with Mediplus API responses later.

export type Master = { code: string; name: string; detail: string };

export const VENDORS: Master[] = [
  { code: 'V-1042', name: 'Bengal Pharma Distributors', detail: '19ABCDE1234F1Z5' },
  { code: 'V-1077', name: 'Bengal Pharma Agencies', detail: '19PQRSX5678K1Z2' },
  { code: 'V-1103', name: 'Eastern Medico Supply', detail: '19LMNOP4321Q1Z8' },
];

export const MEDICINES: Master[] = [
  { code: 'M-0012', name: 'Paracetamol 650 mg Tab', detail: '15 tablets' },
  { code: 'M-0145', name: 'Amoxicillin 500 mg Cap', detail: '10 capsules' },
  { code: 'M-0231', name: 'Pantoprazole 40 mg Tab', detail: '15 tablets' },
  { code: 'M-0232', name: 'Pantoprazole 40 mg + Domperidone Cap', detail: '10 capsules' },
  { code: 'M-0310', name: 'Cetirizine 10 mg Tab', detail: '10 tablets' },
  { code: 'M-0488', name: 'ORS Powder 21 g', detail: '1 sachet' },
  { code: 'M-0520', name: 'Azithromycin 500 mg Tab', detail: '3 tablets' },
];

export type Match = 'matched' | 'ambiguous' | 'unmatched';

export type Item = {
  id: string;
  billName: string;
  code: string | null;
  match: Match;
  pack: string;
  batch: string;
  expiry: string; // MM/YY
  hsn?: string;
  unit?: string;
  category?: 'medicine' | 'general';
  taxInclusiveRate?: number | null;
  printedAmount?: number | null;
  qty: number | null;
  free: number | null;
  mrp: number | null;
  rate: number | null;
  rateSource?: 'ocr' | 'calculated' | 'manual';
  qtyCalculated?: boolean;
  discount: number | null;
  gst: number | null;
};

export type Invoice = {
  vendorOnBill: string;
  vendorCode: string | null;
  vendorMatch: Match;
  gstin: string;
  number: string;
  date: string; // DD/MM/YYYY
  printedTotal: number | null;
  extractionWarnings?: string[];
  roundOff?: number | null;
  printedTax?: number | null;
  printedDiscount?: number | null;
  currency?: string; // printed currency symbol, not inferred country/currency code
  printedSubtotal?: number | null;
  scannedText?: string;
  layoutText?: string;
  ocrWords?: {text:string;x:number;y:number;width:number;height:number}[][];
  ocrPages?: { page:number; characters:number; words:number; invalidFrames:number; error?:string }[];
};

export const SAMPLE_INVOICE: Invoice = {
  vendorOnBill: 'BENGAL PHARMA DIST.',
  vendorCode: 'V-1042',
  vendorMatch: 'matched',
  gstin: '19ABCDE1234F1Z5',
  number: 'BPD/26-27/1184',
  date: '28/12/2026',
  printedTotal: 8154.86,
};

export const SAMPLE_ITEMS: Item[] = [
  { id: '1', billName: 'PARACETAMOL 650', code: 'M-0012', match: 'matched', pack: '15 tablets', batch: 'PC2611', expiry: '10/28', qty: 100, free: 10, mrp: 34, rate: 24, discount: 0, gst: 12 },
  { id: '2', billName: 'AMOXYCILLIN 500 CAP', code: 'M-0145', match: 'matched', pack: '10 capsules', batch: 'AX0925', expiry: '04/27', qty: 30, free: 0, mrp: 92, rate: 68, discount: 5, gst: 12 },
  { id: '3', billName: 'PANTOP 40', code: null, match: 'ambiguous', pack: '15 tablets', batch: 'PN7740', expiry: '08/28', qty: 40, free: 4, mrp: 155, rate: 56, discount: 0, gst: 12 },
  { id: '4', billName: 'ELECTRAL-Z SACHET', code: null, match: 'unmatched', pack: '1 sachet', batch: 'EZ118', expiry: '01/28', qty: 50, free: 0, mrp: 24, rate: 15, discount: 0, gst: 5 },
];

export type Status = 'draft' | 'submitted' | 'failed';

export type Bill = { id: string; vendor: string; number: string; date: string; amount: number | null; status: Status; vendorCode?: string };

export const HISTORY: Bill[] = [
  { id: 'h1', vendor: 'Eastern Medico Supply', number: 'EMS-4471', date: '29 Dec', amount: 12480, status: 'draft' },
  { id: 'h2', vendor: 'Bengal Pharma Distributors', number: 'BPD/26-27/1150', date: '27 Dec', amount: 8964.5, status: 'submitted' },
  { id: 'h3', vendor: 'Bengal Pharma Agencies', number: 'BPA-0931', date: '26 Dec', amount: 3210, status: 'failed' },
  { id: 'h4', vendor: 'Eastern Medico Supply', number: 'EMS-4390', date: '22 Dec', amount: 15672, status: 'submitted' },
];

