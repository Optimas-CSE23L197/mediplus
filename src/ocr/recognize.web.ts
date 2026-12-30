import type { Word } from './parse-bill';
export type Recognition = { text:string;words:Word[];elementCount:number;invalidFrames:number };
export async function recognize(_uri: string): Promise<Recognition> {
  throw new Error('Text recognition runs only on an installed Android or iOS build.');
}
