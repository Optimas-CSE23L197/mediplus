// The purchase API needs quantity, rate, amount and GST on every line. Any one of
// the first three follows from the other two, so fill it and say that we did.
import type { Item } from '../data/mock';

const GST = [0.25, 3, 5, 12, 18, 28, 40];
const round = (n: number) => Math.round(n * 100) / 100;

export function completeLines(source: Item[], printedTax: number | null): { items: Item[]; warnings: string[] } {
  let calculated = false, taxFilled = false;
  const items = source.map(original => {
    const item = { ...original };
    const factor = 1 - (item.discount ?? 0) / 100;
    const { qty, rate } = item, amount = item.printedAmount ?? null;
    if (qty && rate && amount === null) {
      item.printedAmount = round(qty * rate * factor); calculated = true;
    } else if (qty && rate === null && amount && factor > 0) {
      item.rate = round(amount / qty / factor); item.rateSource = 'calculated'; calculated = true;
    } else if (qty === null && rate && amount && factor > 0) {
      // A rate that lost its decimals ("237" for 237.29) still points to one whole quantity.
      const count = Math.round(amount / (rate * factor));
      const exact = count >= 1 ? round(amount / count / factor) : 0;
      if (count >= 1 && Math.abs(exact - rate) < 1) {
        item.qty = count; item.rate = exact; item.qtyCalculated = true;
        if (exact !== rate) item.rateSource = 'calculated';
        calculated = true;
      }
    }
    if (item.discount === null && item.qty && item.rate && item.printedAmount &&
      Math.abs(item.qty * item.rate - item.printedAmount) <= Math.max(0.05, item.printedAmount * 0.001)) item.discount = 0;
    return item;
  });
  if (printedTax && items.length && items.every(i => i.printedAmount != null)) {
    const sum = items.reduce((s, i) => s + i.printedAmount!, 0);
    const slab = GST.find(g => Math.abs(sum * g / 100 - printedTax) <= 0.2);
    if (slab && items.every(i => i.gst === null || i.gst === slab))
      for (const i of items) if (i.gst === null) { i.gst = slab; taxFilled = true; }
  }
  return { items, warnings: [
    ...(calculated ? ['Some values were not read and were calculated from the other two of quantity, rate and amount. Verify them.'] : []),
    ...(taxFilled ? ['GST filled from the printed tax total. Verify before saving.'] : []),
  ] };
}
