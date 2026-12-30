import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Picker } from '@/components/picker';
import { Button, Card, Field, Notice, Row, Screen, T } from '@/components/ui';
import { C, F, R, S } from '@/constants/theme';
import { MEDICINES, VENDORS, type Item } from '@/data/mock';
import { invoiceIssues, itemIssues, lineAmounts, money, totals, usePurchase } from '@/store/purchase';

function ItemRow({ item }: { item: Item }) {
  const issues = itemIssues(item);
  const color = issues.some((i) => i.level === 'error') ? C.danger : issues.length ? C.warn : C.primary;
  const name = MEDICINES.find((m) => m.code === item.code)?.name ?? item.billName;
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
          <T v="heading">{money(lineAmounts(item).total)}</T>
        </Row>
        <T v="small" color={C.muted}>Batch {item.batch || 'missing'}, expiry {item.expiry || 'missing'}</T>
        <T v="small" color={C.muted}>
          {item.qty ?? '—'} + {item.free ?? '—'} free at {money(item.rate)}, MRP {money(item.mrp)}
        </T>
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
  const [printedText, setPrintedText] = useState(invoice.printedTotal === null ? '' : String(invoice.printedTotal));
  const header = invoiceIssues(invoice, items, history, draftId);
  const vendor = VENDORS.find(v => v.code === invoice.vendorCode);
  if (vendor && invoice.gstin && vendor.detail !== invoice.gstin.trim().toUpperCase()) header.push({level:'warn', text:'Scanned GSTIN differs from the selected demo vendor; verify the supplier.'});
  const all = [...header, ...items.flatMap(itemIssues)];
  const errors = all.filter(i => i.level === 'error').length;
  const warnings = all.length-errors;
  const t = totals(items);
  const save = () => {
    const bill=saveDraft();
    if (bill) router.replace({ pathname:'/success', params:{id:bill.id} });
  };

  return (
    <Screen
      back
      title="Review purchase"
      subtitle={errors ? `${errors} fields need correction` : warnings ? `${warnings} to double-check` : 'Ready for review'}
      footer={<Button title={isSample ? 'Demo only' : 'Save draft (this session)'} disabled={isSample} onPress={save} />}>
      <Notice tone="warn" text={isSample ? 'Sample data only. This is not your scanned invoice.' : 'Prototype: master data is demo data. No purchase is sent to Mediplus.'} />
      {header.map((i) => (
        <Notice key={i.text} tone={i.level === 'error' ? 'danger' : 'warn'} text={i.text} />
      ))}

      <Button title="View original bill" kind="secondary" icon="image-outline" onPress={() => router.push('/original')} />

      <Card>
        <Pressable accessibilityRole="button" onPress={() => setPicking(true)} style={{ minHeight: 44 }}>
          <T v="small" color={C.muted}>Vendor (tap to change)</T>
          <T v="heading">{VENDORS.find((v) => v.code === invoice.vendorCode)?.name ?? invoice.vendorOnBill}</T>
        </Pressable>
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
        <T v="heading">Medicines ({items.length})</T>
        <Button title="Add medicine" kind="secondary" icon="add" onPress={() => router.push('/item')} />
      </Row>
      {items.map((i) => (
        <ItemRow key={i.id} item={i} />
      ))}

      <View style={s.slip}>
        {[
          ['Gross amount', t.gross],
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
          <T v="heading">Total</T>
          <T v="amount">{money(t.total)}</T>
        </Row>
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
