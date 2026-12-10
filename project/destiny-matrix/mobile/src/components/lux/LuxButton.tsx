import { useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../../native/http';
import { ShownError, report } from '../../native/report';
import { lightHaptic } from '../../native/haptics';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { fonts } from '../ui';
import { useReducedMotion } from './motion';
import { Shimmer } from './Shimmer';
import { buttonFill, buttonInk } from './palette';
import { c, themed } from '../../theme/scheme';

export function LuxButton({ title, onPress, testID, disabled, tone = 'teal', shine = true, lead, label }: {
  title: string; onPress: () => void | Promise<void>; testID?: string; disabled?: boolean;
  tone?: 'teal' | 'gold' | 'siteGold'; shine?: boolean;
  /** a picture before the words; `label` shows instead of `title`, which stays the spoken name */
  lead?: ReactNode; label?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const press = (value: number) => { scale.set(reduced ? 1 : withSpring(value, { damping: 16, stiffness: 250 })); };
  const gold = tone !== 'teal';
  return <View style={{ gap: 8 }}>
    <Animated.View style={animated}>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title}
        disabled={disabled || busy} accessibilityState={{ disabled: disabled || busy, busy }}
        onPressIn={() => press(0.97)} onPressOut={() => press(1)} onPress={() => {
          if (pending.current) return;
          pending.current = true;
          setBusy(true); setError('');
          lightHaptic();
          void Promise.resolve().then(onPress).catch(e => {
            if (!(e instanceof ApiError) && !(e instanceof ShownError)) report('ActionFailed', testID ?? 'lux-button', 'action');
            setError(e instanceof Error ? e.message : String(e));
          })
            .finally(() => { pending.current = false; setBusy(false); });
        }} style={[s.button, (disabled || busy) && { opacity: 0.55 }]}>
        <LinearGradient colors={buttonFill(gold, tone === 'siteGold')}
          start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }} style={s.fill}>
          <View pointerEvents="none" style={s.edge} />
          {lead ? <View style={[{ flexDirection: 'row', alignItems: 'center' }, busy && { opacity: 0 }]}>{lead}
            <Text style={[s.label, { color: buttonInk(gold), flexShrink: 1 }]}>{label ?? title}</Text></View>
            : <Text style={[s.label, { color: buttonInk(gold) }, busy && { opacity: 0 }]}>{label ?? title}</Text>}
          {busy && <ActivityIndicator style={StyleSheet.absoluteFill} color={buttonInk(gold)} />}
          {gold && shine && <Shimmer />}
        </LinearGradient>
      </Pressable>
    </Animated.View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
  </View>;
}

const s = themed(() => StyleSheet.create({
  button: { borderRadius: 12, borderWidth: 1, borderColor: c('#c8ad70'), overflow: 'hidden',
    boxShadow: c('0 7px 14px -5px #062c3d40, 0 1px 2px #ffffff60') },
  fill: { minHeight: 54, paddingHorizontal: 18, paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
  edge: { position: 'absolute', top: 1, left: 8, right: 8, height: 1, backgroundColor: c('#f5f2ca80') },
  label: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  error: { fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: c('#9e3434') },
}));
