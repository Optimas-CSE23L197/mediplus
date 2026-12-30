import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { Button, Card, Row, Screen, T } from '@/components/ui';
import { C } from '@/constants/theme';
import type { Invoice } from '@/data/mock';
import { parseBill, type Word } from '@/ocr/parse-bill';
import { recognize } from '@/ocr/recognize';
import { logOCR } from '@/ocr/debug';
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
        const result=parseBill(words,[],[],nativeText);
        const extractionWarnings=[...warnings,...(result.invoice.extractionWarnings??[])];
        if(!result.items.length)extractionWarnings.push('No product rows extracted. Use OCR debug to see raw text; retake the photo or enter rows manually.');
        const invoice={...result.invoice,scannedText:raw.join('\n\n'),ocrPages:diagnostics,extractionWarnings:[...new Set(extractionWarnings)],ocrWords:__DEV__?words:undefined};
        setInvoice(invoice);
        if(__DEV__){
          const fields={...result.invoice,layoutText:undefined,extractionWarnings:invoice.extractionWarnings};
          logOCR('MEDIPLUS OCR JSON',JSON.stringify({invoice:fields,items:result.items},null,2));
        }
        setItems(result.items);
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
