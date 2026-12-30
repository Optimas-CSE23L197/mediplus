import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Notice, Screen, T } from '@/components/ui';
import { C, R, S } from '@/constants/theme';
import { usePurchase } from '@/store/purchase';

const STEP = 0.05;
const edges = ['top', 'bottom', 'left', 'right'] as const;
type Edge = (typeof edges)[number];

export default function Crop() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const page = usePurchase((s) => s.pages.find((p) => p.id === id));
  const updatePage = usePurchase((s) => s.updatePage);
  const [trim, setTrim] = useState<Record<Edge, number>>({ top: 0, bottom: 0, left: 0, right: 0 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Where the image actually sits inside the stage with contentFit="contain".
  const scale = size.width ? Math.min(box.width / size.width, box.height / size.height) : 0;
  const shown = { width: size.width * scale, height: size.height * scale };

  const change = (edge: Edge, by: number) =>
    setTrim((t) => ({ ...t, [edge]: Math.min(0.4, Math.max(0, +(t[edge] + by).toFixed(2))) }));

  const apply = async () => {
    if (!page) return;
    setBusy(true);
    setError('');
    try {
      const rendered = await ImageManipulator.manipulate(page.uri)
        .crop({
          originX: Math.round(size.width * trim.left),
          originY: Math.round(size.height * trim.top),
          width: Math.round(size.width * (1 - trim.left - trim.right)),
          height: Math.round(size.height * (1 - trim.top - trim.bottom)),
        })
        .renderAsync();
      const saved = await rendered.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
      updatePage(page.id, saved.uri);
      router.back();
    } catch {
      setError('Could not crop this image. Go back and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen back title="Crop page" footer={<Button title="Save crop" onPress={apply} loading={busy} disabled={!size.width} />}>
      <View style={s.stage} onLayout={(e) => setBox(e.nativeEvent.layout)}>
        {page && (
          <Image source={{ uri: page.uri }} style={StyleSheet.absoluteFill} contentFit="contain" onLoad={(e) => setSize(e.source)} />
        )}
        {scale > 0 && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: (box.width - shown.width) / 2 + shown.width * trim.left,
              top: (box.height - shown.height) / 2 + shown.height * trim.top,
              width: shown.width * (1 - trim.left - trim.right),
              height: shown.height * (1 - trim.top - trim.bottom),
              borderWidth: 3,
              borderColor: C.primary,
            }}
          />
        )}
      </View>
      {error ? <Notice tone="danger" text={error} /> : null}
      {edges.map((edge) => (
        <View key={edge} style={s.row}>
          <T style={{ flex: 1 }}>Trim {edge}: {Math.round(trim[edge] * 100)}%</T>
          <Button title="Less" kind="secondary" onPress={() => change(edge, -STEP)} />
          <Button title="More" kind="secondary" onPress={() => change(edge, STEP)} />
        </View>
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({
  stage: { height: 360, borderRadius: R.lg, backgroundColor: C.night, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: S.sm },
});
