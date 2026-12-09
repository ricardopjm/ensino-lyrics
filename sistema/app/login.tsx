import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../src/lib/auth';
import { notify } from '../src/notify';
import { DEMO } from '../src/lib/supabase';
import { c, f, label } from '../src/theme';
import { Button, Field, LogoL } from '../src/ui';

export default function Login() {
  const { signIn, signInDemo } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    try { await signIn(email.trim(), password); }
    catch (e: any) { notify('Não foi possível entrar', e.message); }
    setBusy(false);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top + 48, maxWidth: 560, width: '100%', alignSelf: 'center' }}>
      <View style={{ paddingHorizontal: 24 }}>
        <LogoL size={56} />
        <Text style={{ fontFamily: f.title, fontSize: 26, color: c.text, lineHeight: 34, marginTop: 28, marginBottom: 28 }}>
          Tudo pronto{'\n'}para <Text style={{ color: c.amber }}>você.</Text>
        </Text>

        {DEMO ? (
          <>
            <Text style={{ fontFamily: f.regular, fontSize: 15, lineHeight: 22, color: c.muted, marginBottom: 12 }}>
              Demonstração com dados fictícios. Nada é salvo.
            </Text>
          </>
        ) : (
          <>
            <Field name="E-mail" value={email} onChangeText={setEmail} keyboardType="email-address" />
            <Field name="Senha" value={password} onChangeText={setPassword} secureTextEntry />
          </>
        )}
      </View>
      {DEMO ? (
        <>
          <Button text="Entrar como administrador" onPress={() => signInDemo('admin')} />
          <Button text="Entrar como professor" kind="line" onPress={() => signInDemo('teacher')} />
        </>
      ) : (
        <Button text={busy ? 'Entrando…' : 'Entrar'} onPress={submit} disabled={busy || !email || !password} />
      )}
      <Text onPress={() => router.push('/disponibilidade')}
        style={{ fontFamily: f.bold, fontSize: 14, color: c.amber, textAlign: 'center', marginTop: 24, padding: 10 }}>
        Primeiro acesso? Veja os horários
      </Text>
    </KeyboardAvoidingView>
  );
}
