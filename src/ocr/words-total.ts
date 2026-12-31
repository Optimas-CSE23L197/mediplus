// The amount written in words is long, redundant text, so OCR reads it far more
// reliably than one short figure.
const UNITS = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SCALES: Record<string, number> = { thousand: 1000, lakh: 100000, lac: 100000, crore: 10000000 };

/** Whole rupees from "Rupees Four Thousand ... Only", or null when any word is unclear. */
export function totalInWords(text: string): number | null {
  const found = text.replace(/\s+/g, ' ').match(/\b(?:rupees|rs\.?)\s*:?\s+([a-z\s\-]+?)\s+only/i);
  if (!found) return null;
  let total = 0, group = 0;
  for (const word of found[1].toLowerCase().split(/[\s-]+/)) {
    if (word === 'and' || word === 'rupees') continue;
    const unit = UNITS.indexOf(word), ten = TENS.indexOf(word);
    if (unit >= 0) group += unit;
    else if (ten >= 0) group += (ten + 2) * 10;
    else if (word === 'hundred') group *= 100;
    else if (SCALES[word]) { total += group * SCALES[word]; group = 0; }
    else return null;
  }
  return total + group || null;
}
