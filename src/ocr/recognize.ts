// Native on-device OCR only. Preserve native text independently from positions.
import type { Word } from './parse-bill';

export type Recognition = { text:string;words:Word[];elementCount:number;invalidFrames:number };

export async function recognize(uri: string): Promise<Recognition> {
  let ocr: typeof import('rn-mlkit-ocr');
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ocr = require('rn-mlkit-ocr');
  } catch {
    throw new Error('The native OCR module is unavailable. Install a Mediplus development or release build, not Expo Go.');
  }
  try {
    const result = await ocr.recognizeText(uri, 'latin');
    const elements=(result.blocks??[]).flatMap(b=>(b.lines??[]).flatMap(l=>l.elements??[]));
    const words:Word[]=[];
    let invalidFrames=0;
    for(const e of elements){
      const f=e.frame;
      if(!f||![f.x,f.y,f.width,f.height].every(Number.isFinite)||f.width<=0||f.height<=0){invalidFrames++;continue;}
      if(e.text.trim())words.push({text:e.text,x:f.x,y:f.y,width:f.width,height:f.height});
    }
    return {text:result.text??'',words,elementCount:elements.length,invalidFrames};
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error('Could not read this image on the device. ' + detail);
  }
}
