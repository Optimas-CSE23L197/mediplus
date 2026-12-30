import type { Word } from './parse-bill';

export async function recognize(_uri: string): Promise<Word[]> {
  throw new Error('Text recognition runs only on an Android or iOS phone.');
}
