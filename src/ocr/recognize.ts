// The only file that knows which OCR engine is used. All recognition stays on the device.
import type { Word } from './parse-bill';

export async function recognize(uri: string): Promise<Word[]> {
  let ocr: typeof import('rn-mlkit-ocr');
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ocr = require('rn-mlkit-ocr');
  } catch {
    throw new Error('The native OCR module is unavailable. Install a Mediplus development or release build, not Expo Go.');
  }
  try {
    const result = await ocr.recognizeText(uri, 'latin');
    return result.blocks.flatMap(b => b.lines.flatMap(l => l.elements.map(e => ({ text: e.text, ...e.frame }))));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error('Could not read this image on the device. ' + detail);
  }
}
