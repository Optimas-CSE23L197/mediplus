import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { BillRow } from '@/components/bill-row';
import { Button, Screen, T } from '@/components/ui';
import { C, R, S } from '@/constants/theme';
import { usePurchase } from '@/store/purchase';

export default function Success() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bill = usePurchase((s) => s.history.find((b) => b.id === id));
  return (
    <Screen
      title=""
      footer={
        <>
          <Button title="Scan another bill" icon="scan" onPress={() => { usePurchase.getState().newBill(); router.dismissAll(); router.push('/scan'); }} />
          <Button title="Go to home" kind="secondary" onPress={() => router.dismissAll()} />
        </>
      }>
      <View style={{ alignItems: 'center', gap: S.md, paddingVertical: S.xl }}>
        <View style={{ width: 96, height: 96, borderRadius: R.pill, backgroundColor: C.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="checkmark" size={52} color={C.primary} />
        </View>
        <T v="title">Draft saved</T>
        <T color={C.muted} style={{ textAlign: 'center' }}>Draft stored for this session only. Nothing was sent to Mediplus.</T>
      </View>
      {bill && <BillRow bill={bill} />}
    </Screen>
  );
}
