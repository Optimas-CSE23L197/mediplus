import { router } from 'expo-router';
import { useState } from 'react';

import { Picker } from '@/components/picker';
import { Badge, Button, Card, Row, Screen, T, type Tone } from '@/components/ui';
import { C } from '@/constants/theme';
import { MEDICINES, VENDORS, type Match } from '@/data/mock';
import { usePurchase } from '@/store/purchase';

const badge: Record<Match, [string, Tone]> = {
  matched: ['Matched', 'ok'],
  ambiguous: ['Check', 'warn'],
  unmatched: ['Not found', 'danger'],
};

export default function Matching() {
  const { invoice, items, setInvoice, saveItem } = usePurchase();
  const [target, setTarget] = useState<string | null>(null); // 'vendor' or an item id
  const item = items.find((i) => i.id === target);
  const pending = items.filter((i) => !i.code).length + (invoice.vendorCode ? 0 : 1);

  const card = (key: string, onBill: string, match: Match, name?: string) => (
    <Card key={key} onPress={() => setTarget(key)}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="small" color={C.muted} style={{ flex: 1 }}>{onBill}</T>
        <Badge label={badge[match][0]} tone={badge[match][1]} />
      </Row>
      <T v="heading" color={name ? C.ink : C.primary}>{name ?? 'Choose from master list'}</T>
    </Card>
  );

  return (
    <Screen
      back
      title="Match with master data"
      subtitle={pending ? `${pending} need your choice` : 'Everything is matched'}
      footer={<Button title="Continue to review" onPress={() => router.push('/review')} />}>
      <T v="heading">Vendor</T>
      {card('vendor', invoice.vendorOnBill, invoice.vendorMatch, VENDORS.find((v) => v.code === invoice.vendorCode)?.name)}
      <T v="heading">Medicines</T>
      {items.map((i) => card(i.id, i.billName, i.match, MEDICINES.find((m) => m.code === i.code)?.name))}

      <Picker
        visible={target !== null}
        title={target === 'vendor' ? 'Choose vendor' : 'Choose medicine'}
        initialQuery={target === 'vendor' ? invoice.vendorOnBill : item?.billName}
        options={target === 'vendor' ? VENDORS : MEDICINES}
        onClose={() => setTarget(null)}
        onPick={(m) => {
          if (target === 'vendor') setInvoice({ vendorCode: m.code, vendorMatch: 'matched' });
          else if (item) saveItem({ ...item, code: m.code, match: 'matched' });
          setTarget(null);
        }}
      />
    </Screen>
  );
}
