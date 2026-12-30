import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { C, F, R, S } from '@/constants/theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

const type = {
  title: { fontFamily: F.heavy, fontSize: 26, lineHeight: 32 },
  heading: { fontFamily: F.bold, fontSize: 17, lineHeight: 23 },
  body: { fontFamily: F.medium, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: F.medium, fontSize: 13, lineHeight: 18 },
  amount: { fontFamily: F.heavy, fontSize: 30, lineHeight: 36, fontVariant: ['tabular-nums' as const] },
};

export function T({ v = 'body', color = C.ink, style, ...rest }: TextProps & { v?: keyof typeof type; color?: string }) {
  return <Text {...rest} style={[type[v], { color }, style]} />;
}

export function Screen({
  title,
  subtitle,
  back,
  tab,
  right,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  tab?: boolean;
  right?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[s.header, { paddingTop: insets.top + S.md + (tab && Platform.OS === 'web' ? 56 : 0) }]}>
        {back && (
          <IconButton icon="arrow-back" label="Go back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        )}
        <View style={{ flex: 1 }}>
          <T v={back ? 'heading' : 'title'}>{title}</T>
          {subtitle ? <T v="small" color={C.muted}>{subtitle}</T> : null}
        </View>
        {right}
      </View>
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {footer ? <View style={[s.footer, { paddingBottom: insets.bottom + S.md }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}

export function IconButton({ icon, label, onPress, color = C.ink }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.iconBtn, pressed && s.pressed]}>
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  );
}

export function Button({
  title,
  onPress,
  icon,
  kind = 'primary',
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  kind?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const fg = kind === 'primary' ? C.white : kind === 'danger' ? C.danger : C.primary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading) }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [s.btn, s[kind], (disabled || loading) && { opacity: 0.45 }, pressed && s.pressed, style]}>
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Ionicons name={icon} size={19} color={fg} /> : null}
      <T v="heading" color={fg} style={{ fontSize: 15 }}>{title}</T>
    </Pressable>
  );
}

export function Card({ children, onPress, style }: { children: ReactNode; onPress?: () => void; style?: ViewStyle }) {
  if (!onPress) return <View style={[s.card, style]}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.card, style, pressed && s.pressed]}>
      {children}
    </Pressable>
  );
}

const tones = {
  ok: [C.primarySoft, C.primary],
  warn: [C.warnSoft, C.warn],
  danger: [C.dangerSoft, C.danger],
} as const;
export type Tone = keyof typeof tones;

export function Badge({ label, tone }: { label: string; tone: Tone }) {
  return (
    <View style={[s.badge, { backgroundColor: tones[tone][0] }]}>
      <T v="small" color={tones[tone][1]} style={{ fontFamily: F.bold, fontSize: 12 }}>{label}</T>
    </View>
  );
}

export function Notice({ tone, text }: { tone: Tone; text: string }) {
  return (
    <View style={[s.notice, { backgroundColor: tones[tone][0] }]}>
      <Ionicons name={tone === 'ok' ? 'checkmark-circle' : 'alert-circle'} size={18} color={tones[tone][1]} />
      <T v="small" color={tones[tone][1]} style={{ flex: 1 }}>{text}</T>
    </View>
  );
}

export function Field({ label, style, ...rest }: TextInputProps & { label: string }) {
  return (
    <View style={[{ gap: S.xs }, style]}>
      <T v="small" color={C.muted}>{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor="#8A9BA0" {...rest} style={s.input} />
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.row, style]}>{children}</View>;
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: S.sm, paddingHorizontal: S.lg, paddingBottom: S.md },
  content: { padding: S.lg, paddingTop: S.xs, gap: S.md, paddingBottom: S.xxl, width: '100%', maxWidth: 640, alignSelf: 'center' },
  footer: { padding: S.lg, paddingTop: S.md, gap: S.sm, backgroundColor: C.surface, borderTopWidth: 1, borderColor: C.line },
  iconBtn: { width: 44, height: 44, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  btn: { minHeight: 52, borderRadius: R.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: S.sm, paddingHorizontal: S.lg },
  primary: { backgroundColor: C.primary },
  secondary: { backgroundColor: C.primarySoft },
  danger: { backgroundColor: C.dangerSoft },
  card: { backgroundColor: C.surface, borderRadius: R.lg, padding: S.lg, gap: S.sm, borderWidth: 1, borderColor: C.line },
  badge: { borderRadius: R.pill, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' },
  notice: { flexDirection: 'row', gap: S.sm, borderRadius: R.md, padding: S.md, alignItems: 'center' },
  input: {
    minHeight: 48,
    borderRadius: R.md,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.surface,
    paddingHorizontal: S.md,
    fontFamily: F.semi,
    fontSize: 15,
    color: C.ink,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: S.sm },
});
