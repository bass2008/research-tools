import { useCallback, useEffect, useState } from 'react';
import { selectionHaptic } from '../../native/haptics';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { readDeviceData, writeDeviceData } from '../../native/cache';
import { useApp } from '../../state/AppState';
import { fonts } from '../ui';
import { lux } from '../lux/palette';
import { c, themed } from '../../theme/scheme';
import { todayUi } from '@/lib/today/ui';

export type TodayMode = 'personal' | 'pair';
const KEY = 'arcana.today.mode';
const isMode = (value: unknown): value is TodayMode => value === 'personal' || value === 'pair';
let remembered: TodayMode | null = null;

export function useTodayMode() {
  const [mode, setMode] = useState<TodayMode | null>(remembered);
  useEffect(() => {
    if (remembered) return;
    let live = true;
    void readDeviceData(KEY, isMode).catch(() => /* quiet: the default tab */ null).then(value => {
      remembered = remembered ?? value ?? 'personal';
      if (live) setMode(remembered);
    });
    return () => { live = false; };
  }, []);
  const choose = useCallback((next: TodayMode) => {
    remembered = next;
    setMode(next);
    void writeDeviceData(KEY, next).catch(() => { /* quiet: a tab choice kept on the phone */ });
  }, []);
  return [mode, choose] as const;
}

function ModeIcon({ mode, active }: { mode: TodayMode; active: boolean }) {
  const color = active ? lux.teal : c('#8f8572');
  return mode === 'personal' ? <Svg width={18} height={18} viewBox="0 0 20 20">
    <Circle cx={10} cy={10} r={7.4} fill="none" stroke={color} strokeWidth={1.6} />
    <Circle cx={10} cy={10} r={2.4} fill={color} />
  </Svg> : <Svg width={22} height={18} viewBox="0 0 24 20">
    <Circle cx={8.5} cy={10} r={6.6} fill="none" stroke={color} strokeWidth={1.6} />
    <Circle cx={15.5} cy={10} r={6.6} fill="none" stroke={color} strokeWidth={1.6} />
  </Svg>;
}

export function ModeTabs({ value, onChange }: { value: TodayMode | null; onChange: (mode: TodayMode) => void }) {
  const { locale } = useApp();
  const tabs: { mode: TodayMode; label: string }[] = [
    { mode: 'personal', label: todayUi(locale).modes.personal }, { mode: 'pair', label: todayUi(locale).modes.pair },
  ];
  return <View accessibilityRole="tablist" style={s.bar}>
    {tabs.map(tab => {
      const active = tab.mode === value;
      return <Pressable key={tab.mode} testID={`today-mode-${tab.mode}`} accessibilityRole="tab" accessibilityState={{ selected: active }}
        onPress={() => { if (!active) { selectionHaptic(); onChange(tab.mode); } }}
        style={({ pressed }) => [s.tab, pressed && { opacity: 0.65 }]}>
        <ModeIcon mode={tab.mode} active={active} />
        <Text style={[s.label, active && { color: lux.ink }]}>{tab.label}</Text>
        {active && <View style={s.underline} />}
      </Pressable>;
    })}
  </View>;
}

const s = themed(() => StyleSheet.create({
  bar: { flexDirection: 'row', gap: 26, borderBottomWidth: 1, borderBottomColor: c('#c8ac7066'), marginTop: -6 },
  tab: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, paddingBottom: 11 },
  label: { fontFamily: fonts.bold, fontSize: 15.5, lineHeight: 20, color: c('#8f8572') },
  underline: { position: 'absolute', left: 0, right: 0, bottom: -1, height: 3, borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: lux.teal },
}));
