import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image } from 'react-native';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { Button, Card, Row, Screen, T } from '@/components/ui';
import { C } from '@/constants/theme';
import type { Invoice } from '@/data/mock';
import { parseBill, type Word } from '@/ocr/parse-bill';
import { recognize } from '@/ocr/recognize';
import { logOCR } from '@/ocr/debug';
import { completeLines } from '@/ocr/complete';
import { acceptOCRRetry, needsOCRRetry } from '@/ocr/retry';
import { usePurchase } from '@/store/purchase';

export default function Processing() {
  const [status,setStatus]=useState('Preparing local OCR');
  useEffect(()=>{
    let cancelled=false;
    (async()=>{
      const {pages,setInvoice,setItems,clearExtraction}=usePurchase.getState();
      clearExtraction();
      const words:Word[][]=[];
      const raw:string[]=[];
      const nativeText:string[]=[];
      const diagnostics:NonNullable<Invoice['ocrPages']>=[];
      const warnings:string[]=[];
      for(let i=0;i<pages.length;i++){
        if(cancelled)return;
        setStatus(`Reading image ${i+1} of ${pages.length}`);
        try{
          if(pages[i].kind!=='image')throw new Error('This version reads images only.');
          const r=await recognize(pages[i].uri);
          if(cancelled)return;
          words.push(r.words);
          nativeText.push(r.text);
          raw.push(`--- Page ${i+1} ---\n${r.text||'(No text recognized)'}`);
          diagnostics.push({page:i+1,characters:r.text.length,words:r.words.length,invalidFrames:r.invalidFrames});
          if(!r.text.trim())warnings.push(`Page ${i+1}: the OCR engine returned no text. Retake the photo in good light.`);
          else if(!r.words.length)warnings.push(`Page ${i+1}: text was read but no usable word positions were returned. See OCR debug.`);
        }catch(e){
          const error=e instanceof Error?e.message:'Unknown OCR error';
          words.push([]);
          nativeText.push('');
          raw.push(`--- Page ${i+1} ---\n(OCR failed: ${error})`);
          diagnostics.push({page:i+1,characters:0,words:0,invalidFrames:0,error});
          warnings.push(`Page ${i+1}: ${error}`);
        }
      }
      if(cancelled)return;
      setStatus('Detecting table and invoice fields');
      try{
        let result=parseBill(words,[],[],nativeText);
        // One optional local retry for low-resolution single-page scans. Never
        // merge unrelated page results or replace known financial fields.
        if(pages.length===1&&pages[0].kind==='image'&&needsOCRRetry(result)){
          try{
            const dimensions=await new Promise<{width:number;height:number}>((resolve,reject)=>
              Image.getSize(pages[0].uri,(width,height)=>resolve({width,height}),reject));
            const longest=Math.max(dimensions.width,dimensions.height);
            if(!cancelled&&longest>0&&longest<2000){
              setStatus('Retrying small invoice text at higher resolution');
              const scale=Math.min(2,2400/longest);
              const rendered=await ImageManipulator.manipulate(pages[0].uri).resize({width:Math.round(dimensions.width*scale)}).renderAsync();
              const saved=await rendered.saveAsync({compress:1,format:SaveFormat.PNG});
              const retry=await recognize(saved.uri);
              if(cancelled)return;
              const alternative=parseBill([retry.words],[],[],[retry.text]);
              if(acceptOCRRetry(result,alternative)){
                result=alternative;words[0]=retry.words;nativeText[0]=retry.text;
                raw[0]='--- Page 1 (higher-resolution retry) ---\n'+retry.text;
                diagnostics[0]={page:1,characters:retry.text.length,words:retry.words.length,invalidFrames:retry.invalidFrames};
                warnings.push('Higher-resolution local OCR retry selected; verify recovered fields against the bill.');
              }
            }
          }catch{
            // Keep the original extraction if the optional retry cannot run.
          }
        }
        if(cancelled)return;
        const completed=completeLines(result.items,result.invoice.currency==='$'?null:result.invoice.printedTax??null);
        const incomplete=completed.items.some(i=>i.qty===null||i.rate===null||i.printedAmount==null);
        const extractionWarnings=[...warnings,...(result.invoice.extractionWarnings??[]),...completed.warnings];
        if(!result.items.length)extractionWarnings.push('No product rows extracted. Use OCR debug to see raw text; retake the photo or enter rows manually.');
        const shown=extractionWarnings.filter(w=>!w.startsWith('General purchase layout'));
        const invoice={...result.invoice,scannedText:raw.join('\n\n'),ocrPages:diagnostics,extractionWarnings:[...new Set(shown)],ocrWords:__DEV__?words:undefined};
        setInvoice(invoice);
        if(__DEV__){
          const fields={...result.invoice,layoutText:undefined,extractionWarnings:invoice.extractionWarnings};
          logOCR('MEDIPLUS OCR JSON',JSON.stringify({invoice:fields,items:completed.items},null,2));
          // Something is missing: the word positions are needed to find out why.
          if(!result.items.length||incomplete||result.invoice.printedTotal===null||!result.invoice.date||extractionWarnings.some(w=>/reconcile|missing|misread/i.test(w)))words.forEach((page,i)=>logOCR('MEDIPLUS OCR WORDS PAGE '+(i+1),JSON.stringify(page)));
        }
        // Preserve all observed fields for review, even those not required by the purchase API.
        setItems(completed.items);
      }catch(e){
        const extractionWarnings=[...warnings,'Text was captured but invoice parsing failed: '+(e instanceof Error?e.message:'Unknown error')];
        setInvoice({scannedText:raw.join('\n\n'),ocrPages:diagnostics,ocrWords:__DEV__?words:undefined,extractionWarnings});
        if(__DEV__)logOCR('MEDIPLUS OCR JSON',JSON.stringify({invoice:{extractionWarnings},items:[]},null,2));
      }
      // Preview the recognized data first, without requiring mock master matches.
      if(!cancelled)router.replace('/review');
    })();
    return()=>{cancelled=true;};
  },[]);
  return <Screen title="Reading your bill" subtitle="All processing is on this phone" footer={<Button title="Cancel" kind="secondary" onPress={()=>router.back()}/>}>
    <Card><Row><ActivityIndicator color={C.primary}/><T>{status}</T></Row></Card>
  </Screen>;
}

