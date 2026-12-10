import { createContext, useContext, useEffect, useId, useMemo, useState, useSyncExternalStore } from 'react';
import { Animated, Keyboard, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import * as SecureStore from 'expo-secure-store';
import { router, useIsFocused, type Href } from 'expo-router';
import { useApp } from '../state/AppState';
import { isTabPath, openTab } from '../native/tabs';
import { TAB_BAR_HEIGHT } from './tabBarHeight';
import { fonts } from './ui';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';

// The cabinet's «＋ Новый разбор» of the site (AccountView cabinet-new), as a Material floating button: the three
// products. One button over the whole tab pager (and one over the cabinet), so a swipe does not carry it away; the
// pages only say whether they want it. It can be dragged anywhere; the place is kept on the device.
const SIZE = 58, EDGE = 8, KEY = 'arcana.fab';
type Place = { right: number; bottom: number };

function stored(): Place | null {
  try {
    const value: unknown = JSON.parse(SecureStore.getItem(KEY) ?? 'null');
    return value && typeof value === 'object' && Number.isFinite((value as Place).right) && Number.isFinite((value as Place).bottom)
      ? value as Place : null;
  } catch {
    return null;
  }
}

let saved = stored();
const moved = new Set<() => void>();
const placed = () => saved;
const onMove = (listener: () => void) => { moved.add(listener); return () => { moved.delete(listener); }; };
function save(place: Place) {
  saved = place;
  try { SecureStore.setItem(KEY, JSON.stringify(place)); } catch { /* quiet: the place still holds until restart */ }
  moved.forEach(listener => listener());
}

export interface NewReadingHost { set: (id: string, on: boolean) => void; subscribe: (listener: () => void) => () => void; visible: () => boolean }

export function createNewReadingHost(): NewReadingHost {
  const wanted = new Set<string>(), listeners = new Set<() => void>();
  let visible = false;
  return {
    set(id, on) {
      if (on) wanted.add(id); else wanted.delete(id);
      if (visible === wanted.size > 0) return;
      visible = !visible;
      listeners.forEach(listener => listener());
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    visible: () => visible,
  };
}

export const NewReadingSlot = createContext<NewReadingHost | null>(null);

function Wish({ host, want }: { host: NewReadingHost; want: boolean }) {
  const focused = useIsFocused(), id = useId();
  useEffect(() => {
    host.set(id, focused && want);
    return () => host.set(id, false);
  }, [host, id, focused, want]);
  return null;
}

// A page under a host only asks for the button while its screen is focused; without a host it draws its own
export function NewReadingWish({ want }: { want: boolean }) {
  const host = useContext(NewReadingSlot);
  if (host) return <Wish host={host} want={want} />;
  return want ? <NewReadingFab /> : null;
}

const always = () => true;
const still = () => () => undefined;

// `inTabs`: drawn inside the tab navigator, where a tab is switched by navigate; dismissTo (POP_TO) only works from a
// screen above the tabs, inside them nothing handles it
export function NewReadingFab({ host, inTabs = false }: { host?: NewReadingHost; inTabs?: boolean }) {
  const { t } = useApp();
  const insets = useContext(SafeAreaInsetsContext);
  const top = insets?.top ?? 0, bottom = insets?.bottom ?? 0;
  const shown = useSyncExternalStore(host?.subscribe ?? still, host?.visible ?? always);
  const place = useSyncExternalStore(onMove, placed) ?? { right: 20, bottom: TAB_BAR_HEIGHT + bottom + 72 };
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) { setSeen(shown); if (!shown) setOpen(false); }
  const [keyboard, setKeyboard] = useState(false);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [offset] = useState(() => new Animated.ValueXY({ x: -place.right, y: -place.bottom }));
  useEffect(() => { offset.setValue({ x: -place.right, y: -place.bottom }); }, [offset, place.right, place.bottom]);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const drag = useMemo(() => {
    const at = (dx: number, dy: number): Place => ({ right: place.right - dx, bottom: place.bottom - dy });
    const drop = (dx: number, dy: number) => {
      const next = at(dx, dy);
      const fitted = !box ? next : {
        right: Math.min(Math.max(next.right, EDGE), box.width - SIZE - EDGE),
        bottom: Math.min(Math.max(next.bottom, bottom + EDGE), box.height - SIZE - top - EDGE),
      };
      offset.setValue({ x: -fitted.right, y: -fitted.bottom });
      save(fitted);
    };
    // the grant restarts dx from the point of capture: the way travelled before it is kept, or the button lags the finger
    const lead = { dx: 0, dy: 0 };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => {
        if (Math.abs(g.dx) + Math.abs(g.dy) <= 8) return false;
        lead.dx = g.dx; lead.dy = g.dy;
        return true;
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => setOpen(false),
      onPanResponderMove: (_, g) => { const next = at(lead.dx + g.dx, lead.dy + g.dy); offset.setValue({ x: -next.right, y: -next.bottom }); },
      onPanResponderRelease: (_, g) => drop(lead.dx + g.dx, lead.dy + g.dy),
      onPanResponderTerminate: (_, g) => drop(lead.dx + g.dx, lead.dy + g.dy),
    });
  }, [offset, place.right, place.bottom, box, top, bottom]);
  const go = (href: string) => {
    setOpen(false);
    if (!isTabPath(href)) router.push(href as Href);
    else if (inTabs) router.navigate(href as Href);
    else openTab(href as Href);
  };
  if (!shown || keyboard) return null;
  const { right, bottom: lift } = place;
  // the menu opens towards the middle of the screen, on the button's side
  const leftSide = !!box && box.width - right - SIZE / 2 < box.width / 2;
  const upper = !!box && box.height - lift - SIZE < box.height / 2;
  const menuPlace = [
    leftSide && box ? { left: box.width - right - SIZE, alignItems: 'flex-start' as const } : { right },
    upper && box ? { top: box.height - lift + 12 } : { bottom: lift + SIZE + 12 },
  ];
  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}
    onLayout={event => setBox({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}>
    {open && <Pressable testID="new-reading-scrim" accessibilityLabel={t('Закрыть', 'Close')} style={s.scrim} onPress={() => setOpen(false)} />}
    {open && <View style={[s.menu, ...menuPlace]}>
      <Pressable testID="new-reading-personal" accessibilityRole="link" onPress={() => go('/calculate')} style={({ pressed }) => [s.item, pressed && s.pressed]}>
        <Text style={s.itemText}>{t('Личный разбор', 'Personal reading')}</Text>
      </Pressable>
      <Pressable testID="new-reading-pair" accessibilityRole="link" onPress={() => go('/compatibility')} style={({ pressed }) => [s.item, pressed && s.pressed]}>
        <Text style={s.itemText}>{t('Совместимость', 'Compatibility')}</Text>
      </Pressable>
      <Pressable testID="new-reading-individual" accessibilityRole="link" onPress={() => go('/individual?landing=1')} style={({ pressed }) => [s.item, pressed && s.pressed]}>
        <Text style={s.itemText}>{t('Индивидуальный разбор', 'Individual reading')}</Text>
      </Pressable>
    </View>}
    <Animated.View {...drag.panHandlers} style={[s.dock, !open && s.rest, { transform: offset.getTranslateTransform() }]}>
      <Pressable testID="new-reading" accessibilityRole="button" accessibilityLabel={t('Новый разбор', 'New reading')}
        accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={({ pressed }) => [s.fab, pressed && s.pressed]}>
        <Text style={[s.plus, open && { transform: [{ rotate: '45deg' }] }]}>+</Text>
      </Pressable>
    </Animated.View>
  </View>;
}

const s = themed(() => StyleSheet.create({
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: c('#1b253626') },
  dock: { position: 'absolute', right: 0, bottom: 0 },
  // over the page it is a little see-through, not to draw the eye; open it is solid
  rest: { opacity: 0.65 },
  menu: { position: 'absolute', alignItems: 'flex-end', gap: 10 },
  item: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: 'center', backgroundColor: c('#fffdf6'),
    borderWidth: 1, borderColor: c('#c8ac70'), boxShadow: c('0 6px 16px -6px #1b253659') },
  itemText: { fontFamily: fonts.bold, fontSize: 14.5, lineHeight: 20, color: lux.ink },
  fab: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: lux.teal, alignItems: 'center', justifyContent: 'center',
    boxShadow: c('0 8px 18px -6px #0b4f4ccc, 0 2px 6px #00000033') },
  plus: { fontFamily: fonts.body, fontSize: 32, lineHeight: 36, color: c('#ffffff'), marginTop: -2 },
  pressed: { opacity: 0.8 },
}));
