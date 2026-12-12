import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Animated, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, clearToken } from '../../src/api';
import { brl, colors, fonts } from '../../src/theme';

/** Saldo em destaque + QR Code pessoal para o caixa ler. */
export default function Home() {
  const [me, setMe] = useState<any>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [pending, setPending] = useState<any[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const anim = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(0);

  const load = useCallback(async () => {
    try {
      const [m, q, p] = await Promise.all([api('/me'), api('/me/qr'), api('/me/redemptions/pending')]);
      setMe(m); setQr(q.qr); setPending(p);
    } catch (e: any) {
      if (e.status === 401) { await clearToken(); router.replace('/login'); }
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { const t = setInterval(load, 4 * 60_000); return () => clearInterval(t); }, [load]); // QR vale 5 min

  const wallet = me?.wallets?.[0];
  useEffect(() => {
    if (!wallet) return;
    anim.setValue(0);
    const id = anim.addListener(({ value }) => setShown(Math.round(value)));
    Animated.timing(anim, { toValue: wallet.availableCents, duration: 900, useNativeDriver: false }).start();
    return () => anim.removeListener(id);
  }, [wallet?.availableCents]); // eslint-disable-line

  async function confirm(id: string) {
    await api(`/me/redemptions/${id}/confirm`, {});
    Alert.alert('Pronto', 'Resgate confirmado. O caixa já pode finalizar.');
    load();
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bordo }} edges={['top']}>
      <ScrollView style={{ backgroundColor: colors.fundo }} contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <View style={s.hero}>
          <Text style={s.hello}>Olá{me?.name ? `, ${me.name.split(' ')[0]}` : ''}</Text>
          <Text style={s.label}>Seu saldo na {wallet?.storeName ?? 'Budega'}</Text>
          <Text style={s.balance}>{brl(shown)}</Text>
          {wallet?.nextExpiring && (
            <View style={s.pill}>
              <Text style={s.pillText}>
                {brl(wallet.nextExpiring.cents)} vence em {new Date(wallet.nextExpiring.expiresAt).toLocaleDateString('pt-BR')}
              </Text>
            </View>
          )}
        </View>

        {pending.map((p) => (
          <View key={p.id} style={s.pending}>
            <Text style={s.pendingTitle}>O caixa quer usar {brl(p.amountCents)} do seu saldo</Text>
            <Pressable style={s.btn} onPress={() => confirm(p.id)}><Text style={s.btnText}>Confirmar</Text></Pressable>
          </View>
        ))}

        <View style={s.card}>
          <Text style={s.cardTitle}>Mostre no caixa</Text>
          <Text style={s.cardSub}>O operador lê este código para dar seu cashback ou usar o saldo.</Text>
          <View style={s.qr}>{qr ? <QRCode value={qr} size={200} color={colors.bordo} /> : <View style={{ height: 200 }} />}</View>
          <Text style={s.small}>O código se renova sozinho por segurança.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.bordo, padding: 24, paddingBottom: 56, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  hello: { color: '#fff', fontFamily: fonts.sansBold, fontSize: 18 },
  label: { color: 'rgba(255,255,255,.7)', fontFamily: fonts.sans, marginTop: 20 },
  balance: { color: '#fff', fontFamily: fonts.display, fontSize: 52, marginTop: 4 },
  pill: { alignSelf: 'flex-start', backgroundColor: 'rgba(246,166,30,.18)', borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6, marginTop: 8 },
  pillText: { color: colors.ouro, fontFamily: fonts.sansBold, fontSize: 13 },
  card: { backgroundColor: '#fff', margin: 20, marginTop: -32, borderRadius: 28, padding: 24, alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 16, elevation: 4 },
  cardTitle: { fontFamily: fonts.display, fontSize: 20, color: colors.texto },
  cardSub: { fontFamily: fonts.sans, color: colors.cinza, textAlign: 'center', marginTop: 4 },
  qr: { padding: 16, marginVertical: 16, borderRadius: 20, borderWidth: 2, borderColor: colors.ouroClaro },
  small: { fontFamily: fonts.sans, fontSize: 12, color: colors.cinza },
  pending: { backgroundColor: colors.ouroClaro, marginHorizontal: 20, marginTop: -20, marginBottom: 40, borderRadius: 20, padding: 16 },
  pendingTitle: { fontFamily: fonts.sansBold, color: colors.bordo, marginBottom: 10 },
  btn: { backgroundColor: colors.rubi, borderRadius: 12, height: 44, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#fff', fontFamily: fonts.sansBold },
});
