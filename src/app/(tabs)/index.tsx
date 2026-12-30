import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { BillRow } from '@/components/bill-row';
import { Card, Row, Screen, T } from '@/components/ui';
import { C, R, S } from '@/constants/theme';
import { usePurchase } from '@/store/purchase';

export default function Home() {
  const { user, history, newBill, loadSample } = usePurchase();
  const count = (status: string) => history.filter((b) => b.status === status).length;

  return (
    <Screen tab title={`Hello, ${user?.name ?? ''}`} subtitle={user?.company}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          newBill();
          router.push('/scan');
        }}
        style={({ pressed }) => [s.scan, pressed && { opacity: 0.85 }]}>
        <View style={s.scanIcon}>
          <Ionicons name="scan" size={34} color={C.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <T v="title" color={C.white} style={{ fontSize: 22, lineHeight: 28 }}>Scan purchase bill</T>
          <T v="small" color="#CDEBE3">Camera, gallery or PDF</T>
        </View>
      </Pressable>

      <Row style={{ alignItems: 'stretch' }}>
        {[
          ['Drafts', count('draft'), C.warn],
          ['Failed', count('failed'), C.danger],
          ['Submitted', count('submitted'), C.primary],
        ].map(([label, n, color]) => (
          <Card key={label as string} style={{ flex: 1, gap: 0 }} onPress={() => router.push('/history')}>
            <T v="amount" color={color as string}>{n}</T>
            <T v="small" color={C.muted}>{label}</T>
          </Card>
        ))}
      </Row>

      <T v="heading" style={{ marginTop: S.sm }}>Recent bills</T>
      {history.slice(0, 3).map((b) => (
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
    </Screen>
  );
}

const s = StyleSheet.create({
  scan: { flexDirection: 'row', alignItems: 'center', gap: S.lg, backgroundColor: C.primary, borderRadius: R.lg, padding: S.xl },
  scanIcon: { width: 60, height: 60, borderRadius: R.lg, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
});
