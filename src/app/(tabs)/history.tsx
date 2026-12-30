import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import { BillRow } from '@/components/bill-row';
import { Field, Row, Screen, T } from '@/components/ui';
import { C, R, S } from '@/constants/theme';
import type { Status } from '@/data/mock';
import { usePurchase } from '@/store/purchase';

const filters: (Status | 'all')[] = ['all', 'draft', 'submitted', 'failed'];

export default function History() {
  const { history, loadSample } = usePurchase();
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [query, setQuery] = useState('');

  const list = history.filter(
    (b) => (filter === 'all' || b.status === filter) && `${b.vendor} ${b.number}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <Screen tab title="Purchase history">
      <Field label="Search" value={query} onChangeText={setQuery} placeholder="Vendor or invoice number" />
      <Row style={{ flexWrap: 'wrap' }}>
        {filters.map((f) => (
          <Pressable
            key={f}
            accessibilityRole="button"
            accessibilityState={{ selected: f === filter }}
            onPress={() => setFilter(f)}
            style={[s.chip, f === filter && s.chipOn]}>
            <T v="small" color={f === filter ? C.white : C.ink}>{f[0].toUpperCase() + f.slice(1)}</T>
          </Pressable>
        ))}
      </Row>
      {list.map((b) => (
        <BillRow
          key={b.id}
          bill={b}
          onPress={
            b.status === 'submitted'
              ? undefined
              : () => {
                  loadSample();
                  router.push('/review');
                }
          }
        />
      ))}
      {list.length === 0 && <T color={C.muted}>No bills match. Try another search or filter.</T>}
    </Screen>
  );
}

const s = StyleSheet.create({
  chip: { borderRadius: R.pill, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, paddingHorizontal: S.lg, minHeight: 40, justifyContent: 'center' },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
});
