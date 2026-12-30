import { CameraView, useCameraPermissions } from 'expo-camera';
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, T } from '@/components/ui';
import { C, R, S } from '@/constants/theme';
import { usePurchase } from '@/store/purchase';

export default function Scan() {
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { pages, addPages } = usePurchase();

  const capture = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const photo = await camera.current?.takePictureAsync({ quality: 0.8 });
      if (photo) {
        addPages([{ uri: photo.uri, name: `Page ${pages.length + 1}`, kind: 'image' }]);
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }
    } catch {
      setError('Could not take the photo. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const fromGallery = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, quality: 0.8 });
    if (res.canceled) return;
    addPages(res.assets.map((a, i) => ({ uri: a.uri, name: a.fileName ?? `Image ${i + 1}`, kind: 'image' as const })));
    router.replace('/preview');
  };

  const fromFiles = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: 'image/*', copyToCacheDirectory: true, multiple: true });
    if (res.canceled) return;
    addPages(res.assets.map((a) => ({ uri: a.uri, name: a.name, kind: a.mimeType === 'application/pdf' ? ('pdf' as const) : ('image' as const) })));
    router.replace('/preview');
  };

  return (
    <View style={[s.screen, { paddingTop: insets.top + S.sm, paddingBottom: insets.bottom + S.lg }]}>
      <StatusBar style="light" />
      <View style={s.bar}>
        <IconButton icon="close" label="Close scanner" color={C.white} onPress={() => router.back()} />
        <T v="heading" color={C.white}>{pages.length ? `${pages.length} page${pages.length > 1 ? 's' : ''} added` : 'Scan bill'}</T>
        <IconButton icon={torch ? 'flash' : 'flash-off'} label="Toggle torch" color={C.white} onPress={() => setTorch((t) => !t)} />
      </View>

      <View style={s.viewport}>
        {permission?.granted ? (
          <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} />
        ) : (
          <View style={s.permission}>
            <T color={C.white} style={{ textAlign: 'center' }}>Allow camera access to photograph bills. You can also upload a file below.</T>
            <Button title="Allow camera" onPress={requestPermission} />
          </View>
        )}
        <View pointerEvents="none" style={[s.corner, s.tl]} />
        <View pointerEvents="none" style={[s.corner, s.tr]} />
        <View pointerEvents="none" style={[s.corner, s.bl]} />
        <View pointerEvents="none" style={[s.corner, s.br]} />
      </View>

      <T v="small" color={error ? '#FFB4AE' : '#BFD5DA'} style={{ textAlign: 'center' }}>
        {error || 'Fit the whole bill inside the corners'}
      </T>

      <View style={s.controls}>
        <View style={s.side}>
          <IconButton icon="images-outline" label="Upload from gallery" color={C.white} onPress={fromGallery} />
          <T v="small" color={C.white}>Gallery</T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Take photo"
          disabled={!permission?.granted || busy}
          onPress={capture}
          style={({ pressed }) => [s.shutter, (!permission?.granted || busy) && { opacity: 0.4 }, pressed && { transform: [{ scale: 0.94 }] }]}>
          <View style={s.shutterInner} />
        </Pressable>
        <View style={s.side}>
          <IconButton icon="document-outline" label="Upload image file" color={C.white} onPress={fromFiles} />
          <T v="small" color={C.white}>File</T>
        </View>
      </View>

      <View style={{ paddingHorizontal: S.lg, minHeight: 52 }}>
        {pages.length > 0 && <Button title="Review pages" onPress={() => router.replace('/preview')} />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.night, gap: S.md },
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: S.sm },
  viewport: { flex: 1, marginHorizontal: S.lg, borderRadius: R.lg, overflow: 'hidden', backgroundColor: '#122A32' },
  permission: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: S.xl, gap: S.lg },
  corner: { position: 'absolute', width: 36, height: 36, borderColor: '#3FE0B5' },
  tl: { top: 14, left: 14, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 10 },
  tr: { top: 14, right: 14, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 10 },
  bl: { bottom: 14, left: 14, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 10 },
  br: { bottom: 14, right: 14, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 10 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  side: { alignItems: 'center', width: 72 },
  shutter: { width: 76, height: 76, borderRadius: R.pill, borderWidth: 4, borderColor: C.white, alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 58, height: 58, borderRadius: R.pill, backgroundColor: C.white },
});
