import { Tabs } from 'expo-router';
import { Text } from 'react-native';
import { colors } from '../../src/theme';

const icon = (glyph: string) => ({ color }: { color: string }) => <Text style={{ color, fontSize: 20 }}>{glyph}</Text>;

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: colors.rubi, tabBarStyle: { height: 64, paddingBottom: 10 } }}>
      <Tabs.Screen name="index" options={{ title: 'Saldo', tabBarIcon: icon('◉') }} />
      <Tabs.Screen name="extrato" options={{ title: 'Extrato', tabBarIcon: icon('≡') }} />
    </Tabs>
  );
}
