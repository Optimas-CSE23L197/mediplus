import { Button, Card, Row, Screen, T } from '@/components/ui';
import { C } from '@/constants/theme';
import { MEDICINES, VENDORS } from '@/data/mock';
import { usePurchase } from '@/store/purchase';

export default function Profile() {
  const { user, signOut } = usePurchase();
  const rows = [
    ['User', user?.name ?? ''],
    ['Company', user?.company ?? ''],
    ['Vendor master', `${VENDORS.length} sample records`],
    ['Medicine master', `${MEDICINES.length} sample records`],
  ];
  return (
    <Screen tab title="Profile">
      <Card>
        {rows.map(([label, value]) => (
          <Row key={label} style={{ justifyContent: 'space-between' }}>
            <T color={C.muted}>{label}</T>
            <T>{value}</T>
          </Row>
        ))}
      </Card>
      <Button title="Sign out" kind="danger" icon="log-out-outline" onPress={signOut} />
    </Screen>
  );
}
