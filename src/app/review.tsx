import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Picker } from '@/components/picker';
import { Button, Card, Field, Notice, Row, Screen, T } from '@/components/ui';
import { C, F, R, S } from '@/constants/theme';
import { MEDICINES, VENDORS, type Item } from '@/data/mock';
import { logOCR } from '@/ocr/debug';
import { invoiceIssues, itemIssues, lineAmounts, money, totals, usePurchase } from '@/store/purchase';

function ItemRow({ item }: { item: Item }) {
  const issues = itemIssues(item);
  const color = issues.some((i) => i.level === 'error') ? C.danger : issues.length ? C.warn : C.primary;
  const name = item.billName || 'Unreadable product';
  const mapped=MEDICINES.find(m=>m.code===item.code)?.name;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Edit ${name}`}
      onPress={() => router.push({ pathname: '/item', params: { id: item.id } })}
      style={({ pressed }) => [s.item, pressed && { opacity: 0.7 }]}>
      <View style={[s.rail, { backgroundColor: color }]} />
      <View style={{ flex: 1, padding: S.md, gap: 2 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <T v="heading" style={{ flex: 1 }}>{name}</T>
          <T v="heading">{money(item.printedAmount ?? lineAmounts(item).total)}</T>
        </Row>
        {mapped && <T v="small" color={C.muted}>Matched: {mapped}</T>}
        <T v="small" color={C.muted}>HSN: {item.hsn || '—'} · {item.category==='general'?'General item':'Medical / supply item'}</T>
        {item.category!=='general' && <T v="small" color={C.muted}>Batch: {item.batch || '—'} · Expiry: {item.expiry || '—'} · Pack: {item.pack || '—'}</T>}
        <T v="small" color={C.muted}>
          {item.qty ?? '—'} {item.unit ?? ''} · Rate {money(item.rate)}{item.rateSource==='calculated'?' (calculated)':''} · GST {item.gst===null?'—':item.gst+'%'}
        </T>
        {item.category!=='general' && <T v="small" color={C.muted}>Free: {item.free ?? '—'} · MRP: {money(item.mrp)}</T>}
        <T v="small" color={C.muted}>Printed amount: {money(item.printedAmount ?? null)} · Discount: {item.discount===null?'—':item.discount+'%'}</T>
        {item.taxInclusiveRate!=null && <T v="small" color={C.muted}>Printed tax-inclusive rate: {money(item.taxInclusiveRate)}</T>}
        {issues.map((i) => (
          <T key={i.text} v="small" color={i.level === 'error' ? C.danger : C.warn} style={{ fontFamily: F.bold }}>
            {i.text}
          </T>
        ))}
      </View>
    </Pressable>
  );
}

export default function Review() {
  const { invoice, items, history, setInvoice, saveDraft, draftId, isSample } = usePurchase();
  const [picking, setPicking] = useState(false);
  const [debug,setDebug]=useState<'none'|'text'|'layout'|'json'>('none');
  const [printedText, setPrintedText] = useState(invoice.printedTotal === null ? '' : String(invoice.printedTotal));
  const header = invoiceIssues(invoice, items, history, draftId);
  const vendor = VENDORS.find(v => v.code === invoice.vendorCode);
  if (vendor && invoice.gstin && vendor.detail !== invoice.gstin.trim().toUpperCase()) header.push({level:'warn', text:'Scanned GSTIN differs from the selected demo vendor; verify the supplier.'});
  const all = [...header, ...items.flatMap(itemIssues)];
  const errors = all.filter(i => i.level === 'error').length;
  const warnings = all.length-errors;
  const t = totals(items);
  const calculatedTotal=t.total===null?null:Math.round((t.total+(invoice.roundOff??0))*100)/100;
  const {scannedText,layoutText,ocrPages,ocrWords,...invoiceFields}=invoice;
  const save = () => {
    const bill=saveDraft();
    if (bill) router.replace({ pathname:'/success', params:{id:bill.id} });
  };

  return (
    <Screen
      back
      title="Extracted bill preview"
      subtitle={`${items.length} product rows · ${errors} missing or invalid fields · ${warnings} warnings`}
      footer={<Button title={isSample ? 'Demo only' : 'Save draft (this session)'} disabled={isSample} onPress={save} />}>
      <Notice tone="warn" text={isSample ? 'Sample data only. This is not your scanned invoice.' : 'Scanned fields are shown before matching. No data is sent to Mediplus.'} />
      {ocrPages && <Card>
        <T v="heading">Local OCR diagnostics</T>
        {ocrPages.map(p=><T key={p.page} v="small" color={p.error||!p.characters?C.danger:C.muted}>Page {p.page}: {p.characters} characters · {p.words} positioned words{p.invalidFrames?` · ${p.invalidFrames} invalid frames`:''}{p.error?` · ${p.error}`:''}</T>)}
        <Row>
          <Button title="Raw text" kind={debug==='text'?'primary':'secondary'} style={{flex:1}} onPress={()=>setDebug(debug==='text'?'none':'text')}/>
          <Button title="Layout text" kind={debug==='layout'?'primary':'secondary'} style={{flex:1}} onPress={()=>setDebug(debug==='layout'?'none':'layout')}/>
          <Button title="JSON" kind={debug==='json'?'primary':'secondary'} style={{flex:1}} onPress={()=>setDebug(debug==='json'?'none':'json')}/>
        </Row>
        {debug!=='none'&&<T selectable v="small">{debug==='text'?(scannedText||'No raw text received.'):debug==='layout'?(layoutText||'No positioned text received.'):JSON.stringify({invoice:invoiceFields,items},null,2)}</T>}
        {__DEV__ && !!ocrWords && <Button title="Print OCR coordinates to terminal" kind="secondary" onPress={()=>{
          ocrWords.forEach((page,index)=>logOCR('MEDIPLUS OCR WORDS PAGE '+(index+1),JSON.stringify(page,null,2)));
          logOCR('MEDIPLUS OCR RAW',scannedText??'');
          logOCR('MEDIPLUS OCR LAYOUT',layoutText??'');
        }}/>}
        <T v="small" color={C.muted}>Debug data stays on the device. Development logs may contain invoice details; redact sensitive details before sharing.</T>
      </Card>}
      {header.map((i,index) => (
        <Notice key={index} tone={i.level === 'error' ? 'danger' : 'warn'} text={i.text} />
      ))}

      <Button title="View original bill" kind="secondary" icon="image-outline" onPress={() => router.push('/original')} />

      <Card>
        <Pressable accessibilityRole="button" onPress={() => setPicking(true)} style={{ minHeight: 44 }}>
          <T v="small" color={C.muted}>Demo vendor master (optional)</T>
          <T v="heading">{VENDORS.find((v) => v.code === invoice.vendorCode)?.name ?? 'Not matched'}</T>
        </Pressable>
        <Field label="Supplier name on bill" value={invoice.vendorOnBill} onChangeText={(vendorOnBill)=>setInvoice({vendorOnBill})} />
        <Field label="GSTIN" value={invoice.gstin} onChangeText={(gstin) => setInvoice({ gstin })} autoCapitalize="characters" />
        <Row style={{ alignItems: 'flex-end' }}>
          <Field label="Invoice number" value={invoice.number} onChangeText={(number) => setInvoice({ number })} style={{ flex: 1 }} />
          <Field label="Date" value={invoice.date} onChangeText={(date) => setInvoice({ date })} style={{ flex: 1 }} />
        </Row>
        <Field label="Printed invoice total" value={printedText} keyboardType="decimal-pad" onChangeText={(v) => {
          if (!/^\d*\.?\d*$/.test(v)) return;
          setPrintedText(v); setInvoice({printedTotal: v === '' || v === '.' ? null : Number(v)});
        }} />
      </Card>

      <Row style={{ justifyContent: 'space-between' }}>
        <T v="heading">Products ({items.length})</T>
        <Button title="Add product" kind="secondary" icon="add" onPress={() => router.push('/item')} />
      </Row>
      {items.map((i) => (
        <ItemRow key={i.id} item={i} />
      ))}

      <View style={s.slip}>
        {[
          ['Printed subtotal', invoice.printedSubtotal ?? null],
          ['Printed tax', invoice.printedTax ?? null],
          ['Printed round-off', invoice.roundOff ?? null],
          ['Gross amount (calculated)', t.gross],
          ['Discount', t.discount === null ? null : -t.discount],
          ['GST', t.gst],
        ].map(([label, value]) => (
          <Row key={label} style={{ justifyContent: 'space-between' }}>
            <T color={C.muted}>{label}</T>
            <T>{money(value as number | null)}</T>
          </Row>
        ))}
        <View style={s.tear} />
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="heading">Calculated total</T>
          <T v="amount">{money(calculatedTotal)}</T>
        </Row>
        <Row style={{justifyContent:'space-between'}}><T v="heading">Printed invoice total</T><T v="amount">{money(invoice.printedTotal)}</T></Row>
      </View>

      <Picker
        visible={picking}
        title="Choose vendor"
        initialQuery={invoice.vendorOnBill}
        options={VENDORS}
        onClose={() => setPicking(false)}
        onPick={(v) => {
          setInvoice({ vendorCode: v.code, vendorMatch: 'matched' });
          setPicking(false);
        }}
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  item: { flexDirection: 'row', backgroundColor: C.surface, borderRadius: R.md, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  rail: { width: 6 },
  slip: { backgroundColor: C.surface, padding: S.lg, gap: S.sm, borderWidth: 1, borderColor: C.line, borderRadius: R.sm },
  tear: { borderTopWidth: 2, borderStyle: 'dashed', borderColor: C.line, marginVertical: S.xs },
});
