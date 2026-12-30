// The only file that knows which OCR engine is used. Swap the engine here.
import type { Word } from './parse-bill';

export async function recognize(uri: string): Promise<Word[]> {
  let ocr: typeof import('rn-mlkit-ocr');
  try {
    // Loaded on demand: Expo Go does not contain this native module.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ocr = require('rn-mlkit-ocr');
    const result = await ocr.recognizeText(uri, 'latin');
    return result.blocks.flatMap((b) => b.lines.flatMap((l) => l.elements.map((e) => ({ text: e.text, ...e.frame }))));
  } catch {
    throw new Error('Could not run text recognition. It needs the installed Mediplus build, not Expo Go.');
  }
}
