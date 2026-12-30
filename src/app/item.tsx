import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Picker } from '@/components/picker';
import { Button, Card, Field, IconButton, Notice, Row, Screen, T } from '@/components/ui';
import { C } from '@/constants/theme';
import { MEDICINES, type Item } from '@/data/mock';
import { itemIssues, lineAmounts, money, nextId, usePurchase } from '@/store/purchase';

type NumberKey = 'qty' | 'free' | 'mrp' | 'rate' | 'discount' | 'gst' | 'printedAmount';
const numberFields: [NumberKey, string][][] = [
  [['qty', 'Quantity'], ['free', 'Free quantity']],
  [['mrp', 'MRP'], ['rate', 'Purchase rate']],
  [['discount', 'Discount %'], ['gst', 'GST %']],
  [['printedAmount', 'Printed amount']],
];

export default function ItemEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { items, saveItem, removeItem } = usePurchase();
  const existing = items.find((i) => i.id === id);
  const [item, setItem] = useState<Item>(
    existing ?? { id: nextId(), billName: '', category:'general', code: null, match: 'unmatched', pack: '', batch: '', expiry: '', qty: null, free: null, mrp: null, rate: null, discount: null, gst: null, hsn: '' },
  );
  // Numbers stay as typed text so decimals such as "12." are not lost mid-entry.
  const [text, setText] = useState(() =>
    Object.fromEntries(numberFields.flat().map(([k]) => [k, item[k] == null ? '' : String(item[k])])),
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
      <Field label="Unit (Nos, PKT, etc.)" value={item.unit??''} onChangeText={(unit)=>patch({unit})}/>
      <Row>
        <Button title="General item" kind={item.category==='general'?'primary':'secondary'} style={{flex:1}} onPress={()=>patch({category:'general'})}/>
        <Button title="Medical item" kind={item.category!=='general'?'primary':'secondary'} style={{flex:1}} onPress={()=>patch({category:'medicine'})}/>
      </Row>
      <Row style={{ alignItems: 'flex-end' }}>
        <Field label="Batch number" value={item.batch} onChangeText={(batch) => patch({ batch })} autoCapitalize="characters" style={{ flex: 1 }} />
        <Field label="Expiry (MM/YY)" value={item.expiry} onChangeText={(expiry) => patch({ expiry })} keyboardType="numbers-and-punctuation" maxLength={5} style={{ flex: 1 }} />
      </Row>
      <Field label="Pack size" value={item.pack} onChangeText={(pack) => patch({ pack })} />
      <Field label="HSN code" value={item.hsn ?? ''} onChangeText={(hsn) => patch({ hsn })} />
      {numberFields.map((pair) => (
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
                patch({ [key]: clean === '' || clean === '.' ? null : Number(clean), ...(key==='rate'?{rateSource:'manual' as const}:{}) });
              }}
            />
          ))}
        </Row>
      ))}
      <Row style={{ justifyContent: 'space-between' }}>
        <T color={C.muted}>Line total</T>
        <T v="amount">{money(lineAmounts(item).total)}</T>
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
