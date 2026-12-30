import { Image } from 'expo-image';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Card, IconButton, Screen, T } from '@/components/ui';
import { C, R } from '@/constants/theme';
import { usePurchase } from '@/store/purchase';

export default function Original() {
  const pages = usePurchase((s) => s.pages);
  return (
    <Screen title="Original bill" right={<IconButton icon="close" label="Close" onPress={() => router.back()} />}>
      {pages.length === 0 && <T color={C.muted}>This sample draft has no attached images. Scan a new bill to see its pages here.</T>}
      {pages.map((p, i) =>
        p.kind === 'pdf' ? (
          <Card key={p.id}>
            <T v="heading">{p.name}</T>
            <T v="small" color={C.muted}>PDF viewing is not part of this design preview.</T>
          </Card>
        ) : (
          <View key={p.id} style={{ height: 520, borderRadius: R.lg, overflow: 'hidden', backgroundColor: C.night }}>
            <Image source={{ uri: p.uri }} style={{ flex: 1 }} contentFit="contain" accessibilityLabel={`Bill page ${i + 1}`} />
          </View>
        ),
      )}
    </Screen>
  );
}
