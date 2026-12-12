import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, setToken } from '../src/api';
import { colors, fonts } from '../src/theme';

/** Login sem senha: celular + código por WhatsApp/SMS. */
export default function Login() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function go() {
    setErr(''); setBusy(true);
    try {
      if (!sent) {
        await api('/auth/customer/otp', { phone });
        setSent(true);
      } else {
        const r = await api('/auth/customer/verify', { phone, code });
        await setToken(r.token);
        router.replace('/(tabs)');
      }
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.wrap}>
      <Image source={require('../assets/logo.png')} style={s.logo} resizeMode="contain" />
      <View style={s.card}>
        <Text style={s.title}>{sent ? 'Digite o código' : 'Seu cashback na Budega'}</Text>
        <Text style={s.sub}>{sent ? `Enviamos um código para ${phone}` : 'Entre só com o celular. Sem senha.'}</Text>
        {!sent ? (
          <TextInput style={s.input} placeholder="(85) 99999-0000" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
        ) : (
          <TextInput style={[s.input, s.code]} placeholder="000000" keyboardType="number-pad" maxLength={6} value={code} onChangeText={setCode} autoFocus />
        )}
        {!!err && <Text style={s.err}>{err}</Text>}
        <Pressable style={s.btn} onPress={go} disabled={busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>{sent ? 'Entrar' : 'Receber código'}</Text>}
        </Pressable>
        <Text style={s.legal}>Ao entrar, você aceita os termos do programa e o uso dos seus dados conforme a LGPD.</Text>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.bordo, justifyContent: 'center', padding: 24 },
  logo: { width: 220, height: 100, alignSelf: 'center', marginBottom: 32 },
  card: { backgroundColor: '#fff', borderRadius: 28, padding: 24 },
  title: { fontFamily: fonts.display, fontSize: 24, color: colors.bordo },
  sub: { fontFamily: fonts.sans, color: colors.cinza, marginTop: 4, marginBottom: 20 },
  input: { borderWidth: 1, borderColor: '#e5e5e5', borderRadius: 14, height: 54, paddingHorizontal: 16, fontSize: 18, fontFamily: fonts.sans },
  code: { letterSpacing: 10, textAlign: 'center', fontFamily: fonts.display, fontSize: 26 },
  err: { color: colors.rubi, marginTop: 10, fontFamily: fonts.sans },
  btn: { backgroundColor: colors.rubi, height: 54, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 16 },
  btnText: { color: '#fff', fontFamily: fonts.sansBold, fontSize: 17 },
  legal: { fontSize: 12, color: colors.cinza, marginTop: 16, textAlign: 'center', fontFamily: fonts.sans },
});
