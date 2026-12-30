import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Notice, Row, Screen, T } from '@/components/ui';
import { C, R, S } from '@/constants/theme';
import { usePurchase } from '@/store/purchase';

export default function Preview() {
  const { pages, updatePage, removePage, loadSample } = usePurchase();
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const index = Math.min(selected, Math.max(pages.length - 1, 0));
  const page = pages[index];

  const rotate = async () => {
    setBusy(true);
    setError('');
    try {
      const rendered = await ImageManipulator.manipulate(page.uri).rotate(90).renderAsync();
      const saved = await rendered.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
      updatePage(page.id, saved.uri);
    } catch {
      setError('Could not rotate this image. Retake it or choose another.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      back
      title="Check the pages"
      subtitle={pages.length ? `Page ${index + 1} of ${pages.length}` : 'No pages yet'}
      footer={
        <Button
          title="Read bill"
          icon="sparkles-outline"
          disabled={!pages.length}
          onPress={() => {
            loadSample();
            router.push('/processing');
          }}
        />
      }>
      <View style={s.stage}>
        {!page ? (
          <T color={C.muted}>Add a page to continue.</T>
        ) : page.kind === 'pdf' ? (
          <View style={{ alignItems: 'center', gap: S.sm }}>
            <Ionicons name="document-text" size={64} color={C.primary} />
            <T>{page.name}</T>
          </View>
        ) : (
          <Image source={{ uri: page.uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={`Bill page ${index + 1}`} />
        )}
      </View>
      {error ? <Notice tone="danger" text={error} /> : null}
      {page && (
        <Row>
          {page.kind === 'image' && (
            <>
              <Button title="Rotate" kind="secondary" icon="refresh" loading={busy} onPress={rotate} style={s.tool} />
              <Button title="Crop" kind="secondary" icon="crop" onPress={() => router.push({ pathname: '/crop', params: { id: page.id } })} style={s.tool} />
            </>
          )}
          <Button
            title="Retake"
            kind="secondary"
            icon="camera-outline"
            style={s.tool}
            onPress={() => {
              removePage(page.id);
              router.replace('/scan');
            }}
          />
          <Button title="Delete" kind="danger" icon="trash-outline" onPress={() => removePage(page.id)} style={s.tool} />
        </Row>
      )}
      <ScrollView horizontal contentContainerStyle={{ gap: S.sm }}>
        {pages.map((p, i) => (
          <Pressable key={p.id} accessibilityLabel={`Show page ${i + 1}`} onPress={() => setSelected(i)} style={[s.thumb, i === index && { borderColor: C.primary }]}>
            {p.kind === 'pdf' ? (
              <Ionicons name="document-text" size={28} color={C.muted} />
            ) : (
              <Image source={{ uri: p.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
            )}
          </Pressable>
        ))}
        <Pressable accessibilityLabel="Add page" onPress={() => router.replace('/scan')} style={[s.thumb, { borderStyle: 'dashed' }]}>
          <Ionicons name="add" size={28} color={C.primary} />
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

const s = StyleSheet.create({
  stage: { height: 420, borderRadius: R.lg, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tool: { flex: 1, paddingHorizontal: S.xs, flexDirection: 'column', gap: 2, paddingVertical: S.sm },
  thumb: { width: 64, height: 84, borderRadius: R.sm, borderWidth: 2, borderColor: C.line, backgroundColor: C.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
