import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';

import { Button, Card, Row, Screen, T } from '@/components/ui';
import { C } from '@/constants/theme';

const steps = ['Cleaning up the images', 'Reading bill details', 'Matching the vendor', 'Matching medicines', 'Checking the totals'];

export default function Processing() {
  const [done, setDone] = useState(0);

  // Simulated progress until the extraction service is connected.
  useEffect(() => {
    const timer = setTimeout(
      () => (done < steps.length ? setDone(done + 1) : router.replace('/match')),
      done < steps.length ? 700 : 300,
    );
    return () => clearTimeout(timer);
  }, [done]);

  return (
    <Screen title="Reading your bill" subtitle="This takes a few seconds" footer={<Button title="Cancel" kind="secondary" onPress={() => router.back()} />}>
      <Card>
        {steps.map((label, i) => (
          <Row key={label} style={{ minHeight: 40 }}>
            {i < done ? (
              <Ionicons name="checkmark-circle" size={24} color={C.primary} />
            ) : i === done ? (
              <ActivityIndicator color={C.primary} />
            ) : (
              <Ionicons name="ellipse-outline" size={24} color={C.line} />
            )}
            <T color={i <= done ? C.ink : C.muted}>{label}</T>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
