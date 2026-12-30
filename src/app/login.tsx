import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Field, Notice, T } from '@/components/ui';
import { C, R, S } from '@/constants/theme';
import { usePurchase } from '@/store/purchase';

export default function Login() {
  const insets = useSafeAreaInsets();
  const signIn = usePurchase((s) => s.signIn);
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    if (!user.trim() || !password) return setError('Enter your user ID and password.');
    signIn(user.trim());
  };

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={[s.brand, { paddingTop: insets.top + S.xxl }]}>
          <View style={s.mark}>
            <Ionicons name="medical" size={30} color={C.primary} />
          </View>
          <T v="title" color={C.white} style={{ fontSize: 34, lineHeight: 40 }}>Mediplus</T>
          <T color="#BFD5DA">Scan a purchase bill. Check it. Save the entry.</T>
        </View>
        <View style={[s.form, { paddingBottom: insets.bottom + S.xl }]}>
          <Field label="User ID" value={user} onChangeText={setUser} autoCapitalize="none" autoCorrect={false} placeholder="Your Mediplus user ID" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry placeholder="Password" onSubmitEditing={submit} />
          {error ? <Notice tone="danger" text={error} /> : null}
          <Button title="Sign in" onPress={submit} />
          <T v="small" color={C.muted} style={{ textAlign: 'center' }}>Design preview. Any ID and password will work.</T>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  brand: { backgroundColor: C.ink, padding: S.xl, paddingBottom: S.xxl * 2, gap: S.sm, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  mark: { width: 56, height: 56, borderRadius: R.lg, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', marginBottom: S.md },
  form: { padding: S.xl, gap: S.lg, width: '100%', maxWidth: 440, alignSelf: 'center' },
});
