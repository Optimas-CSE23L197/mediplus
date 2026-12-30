import { useState } from 'react';
import { Modal, View } from 'react-native';

import { Card, Field, IconButton, Screen, T } from '@/components/ui';
import { C } from '@/constants/theme';
import type { Master } from '@/data/mock';

export function Picker({
  visible,
  title,
  initialQuery = '',
  options,
  onPick,
  onClose,
}: {
  visible: boolean;
  title: string;
  initialQuery?: string;
  options: Master[];
  onPick: (m: Master) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const list = options.filter((o) => `${o.name} ${o.code} ${o.detail}`.toLowerCase().includes(term));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <Screen title={title} subtitle={initialQuery ? `On the bill: ${initialQuery}` : undefined} right={<IconButton icon="close" label="Close" onPress={onClose} />}>
        <Field label="Search" value={query} onChangeText={setQuery} placeholder="Name or code" autoCorrect={false} />
        <View style={{ gap: 8 }}>
          {list.map((o) => (
            <Card
              key={o.code}
              onPress={() => {
                setQuery('');
                onPick(o);
              }}
              style={{ gap: 0 }}>
              <T v="heading">{o.name}</T>
              <T v="small" color={C.muted}>{o.code}, {o.detail}</T>
            </Card>
          ))}
          {list.length === 0 && <T color={C.muted}>Nothing found. Try a shorter name.</T>}
        </View>
      </Screen>
    </Modal>
  );
}
