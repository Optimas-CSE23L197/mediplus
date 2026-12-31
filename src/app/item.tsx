import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Picker } from '@/components/picker';
import { Button, Card, Field, IconButton, Notice, Row, Screen, T } from '@/components/ui';
import { C } from '@/constants/theme';
import { MEDICINES, type Item } from '@/data/mock';
import { itemIssues, lineAmounts, money, nextId, usePurchase } from '@/store/purchase';

type NumberKey = 'qty' | 'rate' | 'discount' | 'gst' | 'printedAmount' | 'mrp' | 'free';
const numberFields: [NumberKey, string][][] = [
  [['qty', 'Quantity'], ['rate', 'Purchase rate']],
  [['discount', 'Discount %'], ['gst', 'GST %']],
  [['printedAmount', 'Printed amount']],
];

export default function ItemEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { items, invoice, saveItem, removeItem } = usePurchase();
  const existing = items.find((i) => i.id === id);
  const [item, setItem] = useState<Item>(
    existing ?? { id: nextId(), billName: '', category:'general', code: null, match: 'unmatched', pack: '', batch: '', expiry: '', qty: null, free: null, mrp: null, rate: null, discount: null, gst: null, hsn: '' },
  );
  const fields=item.category==='medicine'?[...numberFields,[['mrp','MRP'],['free','Free quantity']] as [NumberKey,string][]]:numberFields;
  // Numbers stay as typed text so decimals such as "12." are not lost mid-entry.
  const [text, setText] = useState(() =>
    Object.fromEntries(fields.flat().map(([k]) => [k, item[k] == null ? '' : String(item[k])])),
  );
  const [picking, setPicking] = useState(false);
  const patch = (p: Partial<Item>) => setItem((i) => ({ ...i, ...p }));
  const master = MEDICINES.find((m) => m.code === item.code);

  return (
    <Screen
      title={existing ? 'Edit product' : 'Add product'}
      right={<IconButton icon="close" label="Close without saving" onPress={() => router.back()} />}
      footer={
        <Row>
          {existing && (
            <Button
              title="Remove"
              kind="danger"
              icon="trash-outline"
              onPress={() => {
                removeItem(existing.id);
                router.back();
              }}
            />
          )}
          <Button
            title="Save product"
            style={{ flex: 1 }}
            onPress={() => {
              saveItem(item);
              router.back();
            }}
          />
        </Row>
      }>
      <Card onPress={() => setPicking(true)}>
        <T v="small" color={C.muted}>Product master (optional)</T>
        <T v="heading" color={master ? C.ink : C.primary}>{master?.name ?? 'Choose from master list'}</T>
      </Card>
      <Field label="Product name on bill" value={item.billName} onChangeText={(billName)=>patch({billName})}/>
      <Field label="Unit" value={item.unit??''} onChangeText={(unit)=>patch({unit})}/>
      <Field label="HSN / SAC" value={item.hsn??''} onChangeText={(hsn)=>patch({hsn})}/>
      {item.category==='medicine' && <>
        <Field label="Batch" value={item.batch} onChangeText={(batch)=>patch({batch})}/>
        <Field label="Expiry (MM/YY)" value={item.expiry} onChangeText={(expiry)=>patch({expiry})}/>
        <Field label="Pack" value={item.pack} onChangeText={(pack)=>patch({pack})}/>
      </>}
      {fields.map((pair) => (
        <Row key={pair[0][0]} style={{ alignItems: 'flex-end' }}>
          {pair.map(([key, label]) => (
            <Field
              key={key}
              label={label}
              value={text[key]}
              keyboardType="decimal-pad"
              style={{ flex: 1 }}
              onChangeText={(v) => {
                if (!/^\d*\.?\d*$/.test(v)) return;
                const clean = v;
                setText((t) => ({ ...t, [key]: clean }));
                patch({ [key]: clean === '' || clean === '.' ? null : Number(clean), ...(key==='rate'?{rateSource:'manual' as const}:key==='qty'?{qtyCalculated:false}:{}) });
              }}
            />
          ))}
        </Row>
      ))}
      <Row style={{ justifyContent: 'space-between' }}>
        <T color={C.muted}>Line total</T>
        <T v="amount">{money(lineAmounts(item).total,invoice.currency)}</T>
      </Row>
      {itemIssues(item).map((i) => (
        <Notice key={i.text} tone={i.level === 'error' ? 'danger' : 'warn'} text={i.text} />
      ))}
      <Picker
        visible={picking}
        title="Choose product"
        initialQuery={item.billName}
        options={MEDICINES}
        onClose={() => setPicking(false)}
        onPick={(m) => {
          patch({ code: m.code, match: 'matched', pack: item.pack || m.detail });
          setPicking(false);
        }}
      />
    </Screen>
  );
}

