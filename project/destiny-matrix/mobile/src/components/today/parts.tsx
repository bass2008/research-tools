import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { fonts } from '../ui';
import { Icon } from '../BrandArt';
import { lux } from '../lux/palette';
import { c, themed } from '../../theme/scheme';

export function plural(n: number, one: string, few: string, many: string) {
  const tens = n % 100, units = n % 10;
  return tens >= 11 && tens <= 14 ? many : units === 1 ? one : units >= 2 && units <= 4 ? few : many;
}
export { cap as capital } from '@/lib/today/text';

export function RingIcon({ ring, size = 20 }: { ring: 'week' | 'month' | 'year'; size?: number }) {
  const radii = { week: 9, month: 12.5, year: 16 } as const;
  return <Svg width={size} height={size} viewBox="0 0 36 36">
    {(['week', 'month', 'year'] as const).map(key => <Circle key={key} cx={18} cy={18} r={radii[key]} fill="none"
      stroke={key === ring ? lux.teal : c('#c9b78d')} strokeWidth={key === ring ? 2.6 : 1.2} />)}
    <Circle cx={18} cy={18} r={3} fill={lux.night} />
  </Svg>;
}

export function PagerButton({ title, onPress, disabled = false, night = false, testID, label }: {
  title: string; onPress: () => void; disabled?: boolean; night?: boolean; testID?: string; label?: string;
}) {
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress} hitSlop={4}
    style={({ pressed }) => [s.button, night ? s.night : s.light, disabled && { opacity: 0.32 }, pressed && { opacity: 0.6 }]}>
    <Text numberOfLines={1} style={[s.buttonText, { color: night ? c('#f3ecd9') : lux.ink }]}>{title}</Text>
  </Pressable>;
}

export function Kick({ children, light = false, style }: { children: string; light?: boolean; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.kick, { color: light ? c('#d8b766') : lux.goldDark }, style]}>{children}</Text>;
}

export function LockNote({ children, open = false }: { children: string; open?: boolean }) {
  return <View style={s.lock}>
    {!open && <Icon name="lock" size={13} color={lux.muted} />}
    <Text style={s.lockText}>{children}</Text>
  </View>;
}

export function TextLink({ title, onPress, testID, color = lux.teal }: { title: string; onPress: () => void; testID?: string; color?: string }) {
  return <Pressable testID={testID} accessibilityRole="link" onPress={onPress} hitSlop={6}
    style={({ pressed }) => [s.link, pressed && { opacity: 0.6 }]}>
    <Text style={[s.linkText, { color }]}>{title}</Text>
  </Pressable>;
}

// the fold arrow of a card, in its bottom right corner; `label` makes it the card's control for screen readers
export function FoldArrow({ open, onPress, testID, label }: { open: boolean; onPress: () => void; testID?: string; label?: string }) {
  return <Pressable testID={testID} onPress={onPress} accessible={!!label} accessibilityRole={label ? 'button' : undefined}
    accessibilityLabel={label} accessibilityState={label ? { expanded: open } : undefined}
    importantForAccessibility={label ? 'auto' : 'no-hide-descendants'}
    style={({ pressed }) => [s.fold, pressed && { opacity: 0.6 }]}>
    <Svg width={18} height={18} viewBox="0 0 18 18" style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
      <Path d="M4 7l5 5 5-5" fill="none" stroke={lux.muted} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  </Pressable>;
}

const s = themed(() => StyleSheet.create({
  fold: { position: 'absolute', right: 1, bottom: 1, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 44, minWidth: 92, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center' },
  night: { borderColor: c('#fff3d733'), backgroundColor: c('#ffffff10') },
  light: { borderColor: c('#c8ac70'), backgroundColor: c('#fffdf6') },
  buttonText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19 },
  kick: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: 2, textTransform: 'uppercase' },
  lock: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lockText: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: lux.muted },
  link: { minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 21 },
}));
