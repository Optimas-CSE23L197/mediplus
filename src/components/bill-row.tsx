import { View } from 'react-native';

import { Badge, Card, Row, T, type Tone } from '@/components/ui';
import { C } from '@/constants/theme';
import type { Bill, Status } from '@/data/mock';
import { money } from '@/store/purchase';

const status: Record<Status, [string, Tone]> = {
  draft: ['Draft', 'warn'],
  submitted: ['Submitted', 'ok'],
  failed: ['Failed', 'danger'],
};

export function BillRow({ bill, onPress }: { bill: Bill; onPress?: () => void }) {
  return (
    <Card onPress={onPress}>
      <Row>
        <View style={{ flex: 1 }}>
          <T v="heading" numberOfLines={1}>{bill.vendor}</T>
          <T v="small" color={C.muted}>{bill.number}, {bill.date}</T>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <T v="heading">{money(bill.amount)}</T>
          <View style={{ alignSelf: 'flex-end' }}>
            <Badge label={status[bill.status][0]} tone={status[bill.status][1]} />
          </View>
        </View>
      </Row>
    </Card>
  );
}
