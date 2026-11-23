import { useContext, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { useApp } from '../state/AppState';
import { LANDING } from '../native/navigation';
import { fonts } from './ui';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';

// The cabinet's «＋ Новый разбор» of the site (AccountView cabinet-new), as a Material floating button: the three
// products. The tabs and the cabinet show it (components/ui.tsx Page, lux/LuxPage); `inside` — over a page's scroll
// area, already above its insets.
export function NewReadingFab({ lift = 0, inside = false }: { lift?: number; inside?: boolean }) {
  const { t } = useApp();
  const inset = useContext(SafeAreaInsetsContext)?.bottom ?? 0;
  const [open, setOpen] = useState(false);
  const go = (href: string) => { setOpen(false); router.push(href as Href); };
  return <>
    {open && <Pressable testID="new-reading-scrim" accessibilityLabel={t('Закрыть', 'Close')} style={s.scrim} onPress={() => setOpen(false)} />}
    <View pointerEvents="box-none" style={[s.dock, { bottom: 22 + (inside ? 0 : lift ? lift + inset : inset) }]}>
      {open && <View style={s.menu}>
        <Pressable testID="new-reading-personal" accessibilityRole="link" onPress={() => go('/calculate')} style={({ pressed }) => [s.item, pressed && s.pressed]}>
          <Text style={s.itemText}>{t('Личный разбор', 'Personal reading')}</Text>
        </Pressable>
        <Pressable testID="new-reading-pair" accessibilityRole="link" onPress={() => go('/compatibility')} style={({ pressed }) => [s.item, pressed && s.pressed]}>
          <Text style={s.itemText}>{t('Совместимость', 'Compatibility')}</Text>
        </Pressable>
        <Pressable testID="new-reading-individual" accessibilityRole="link" onPress={() => go(LANDING)} style={({ pressed }) => [s.item, pressed && s.pressed]}>
          <Text style={s.itemText}>{t('Индивидуальный разбор', 'Individual reading')}</Text>
        </Pressable>
      </View>}
      <Pressable testID="new-reading" accessibilityRole="button" accessibilityLabel={t('Новый разбор', 'New reading')}
        accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={({ pressed }) => [s.fab, pressed && s.pressed]}>
        <Text style={[s.plus, open && { transform: [{ rotate: '45deg' }] }]}>+</Text>
      </Pressable>
    </View>
  </>;
}

const s = themed(() => StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: c('#1b253626') },
  dock: { position: 'absolute', right: 20, alignItems: 'flex-end', gap: 12 },
  menu: { alignItems: 'flex-end', gap: 10 },
  item: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: 'center', backgroundColor: c('#fffdf6'),
    borderWidth: 1, borderColor: c('#c8ac70'), boxShadow: c('0 6px 16px -6px #1b253659') },
  itemText: { fontFamily: fonts.bold, fontSize: 14.5, lineHeight: 20, color: lux.ink },
  fab: { width: 58, height: 58, borderRadius: 29, backgroundColor: lux.teal, alignItems: 'center', justifyContent: 'center',
    boxShadow: c('0 8px 18px -6px #0b4f4ccc, 0 2px 6px #00000033') },
  plus: { fontFamily: fonts.body, fontSize: 32, lineHeight: 36, color: c('#ffffff'), marginTop: -2 },
  pressed: { opacity: 0.8 },
}));
