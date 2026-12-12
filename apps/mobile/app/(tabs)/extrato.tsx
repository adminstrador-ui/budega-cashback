import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../src/api';
import { brl, colors, fonts } from '../../src/theme';

const LABEL: Record<string, string> = {
  CREDIT: 'Cashback da compra', REDEMPTION: 'Desconto usado', EXPIRATION: 'Saldo vencido',
  ADJUSTMENT: 'Ajuste da loja', REVERSAL: 'Estorno',
};

export default function Extrato() {
  const [entries, setEntries] = useState<any[]>([]);
  useFocusEffect(useCallback(() => {
    (async () => {
      const me = await api('/me');
      const storeId = me.wallets?.[0]?.storeId;
      if (storeId) setEntries((await api(`/me/statement?storeId=${storeId}`)).entries);
    })();
  }, []));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.fundo }}>
      <Text style={s.title}>Extrato</Text>
      <FlatList
        data={entries}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ paddingHorizontal: 20 }}
        ListEmptyComponent={<Text style={s.empty}>Suas compras com cashback aparecem aqui.</Text>}
        renderItem={({ item }) => (
          <View style={s.row}>
            <View>
              <Text style={s.what}>{LABEL[item.type]}</Text>
              <Text style={s.when}>{new Date(item.createdAt).toLocaleString('pt-BR')}</Text>
            </View>
            <Text style={[s.amount, { color: item.amountCents >= 0 ? colors.verde : colors.rubi }]}>
              {item.amountCents >= 0 ? '+' : '−'}{brl(Math.abs(item.amountCents))}
            </Text>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: fonts.display, fontSize: 30, color: colors.bordo, padding: 20 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#fff', borderRadius: 16, padding: 16, marginBottom: 10 },
  what: { fontFamily: fonts.sansBold, color: colors.texto },
  when: { fontFamily: fonts.sans, color: colors.cinza, fontSize: 12, marginTop: 2 },
  amount: { fontFamily: fonts.display, fontSize: 18 },
  empty: { fontFamily: fonts.sans, color: colors.cinza, textAlign: 'center', marginTop: 40 },
});
