import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '../state/AppState';
import { usePalette } from '../state/Design';
import { Icon } from './BrandArt';
import { DisplayTitle, Kicker } from './DesignElements';
import { GoldText, lux } from './lux';
import { c } from '../theme/scheme';

export function TabHeading({ title, eyebrow, settings = false, luxury = false }: {
  title: string; eyebrow?: string; settings?: boolean; luxury?: boolean;
}) {
  const { t } = useApp();
  const palette = usePalette();
  return <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
    <View style={{ flex: 1, gap: 4 }}>
      {eyebrow && (luxury ? <Text style={{ fontFamily: 'Manrope-Bold', fontSize: 10,
        lineHeight: 17, letterSpacing: 1.7, textTransform: 'uppercase', color: lux.goldDark }}>{eyebrow}</Text>
        : <Kicker>{eyebrow}</Kicker>)}
      {luxury ? <GoldText>{title}</GoldText> : <DisplayTitle>{title}</DisplayTitle>}
    </View>
    {settings && <Pressable testID="open-settings" accessibilityRole="button"
      accessibilityLabel={t('Настройки', 'Settings')} onPress={() => router.push('/settings')}
      style={[{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
        luxury && { borderWidth: 1, borderColor: c('#c8ac7070'), borderRadius: 22, backgroundColor: c('#fffaf080') }]}>
      <Icon name="settings" color={luxury ? lux.goldDark : palette.ink} size={21} />
    </Pressable>}
  </View>;
}
