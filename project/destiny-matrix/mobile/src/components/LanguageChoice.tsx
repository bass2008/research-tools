import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Lang } from '@/lib/i18n/hosts';
import { useApp } from '../state/AppState';
import { track } from '../native/analytics';
import { useDesign } from '../state/Design';
import { BrandLogo } from './BrandArt';
import { colors, fonts } from './ui';
import { c, themed } from '../theme/scheme';

const SIZE = 34;

// the centre of the Union Jack (60×30) inside a circle
function UkFlag() {
  return <Svg width={SIZE} height={SIZE} viewBox="15 0 30 30" accessible={false}>
    <Defs>
      <ClipPath id="uk-round"><Circle cx={30} cy={15} r={15} /></ClipPath>
      <ClipPath id="uk-diagonals"><Path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" /></ClipPath>
    </Defs>
    <G clipPath="url(#uk-round)">
      <Rect x={0} y={0} width={60} height={30} fill="#012169" />
      <Path d="M0,0 L60,30 M60,0 L0,30" stroke="#ffffff" strokeWidth={6} />
      <Path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#uk-diagonals)" stroke="#C8102E" strokeWidth={4} />
      <Path d="M30,0 v30 M0,15 h60" stroke="#ffffff" strokeWidth={10} />
      <Path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth={6} />
    </G>
    <Circle cx={30} cy={15} r={14.6} stroke="#00000022" strokeWidth={0.8} fill="none" />
  </Svg>;
}

function RuFlag() {
  return <Svg width={SIZE} height={SIZE} viewBox="0 0 30 30" accessible={false}>
    <Defs><ClipPath id="ru-round"><Circle cx={15} cy={15} r={15} /></ClipPath></Defs>
    <G clipPath="url(#ru-round)">
      <Rect x={0} y={0} width={30} height={10} fill="#ffffff" />
      <Rect x={0} y={10} width={30} height={10} fill="#0039A6" />
      <Rect x={0} y={20} width={30} height={10} fill="#D52B1E" />
    </G>
    <Circle cx={15} cy={15} r={14.6} stroke="#00000022" strokeWidth={0.8} fill="none" />
  </Svg>;
}

const LANGUAGES: { value: Lang; label: string; Flag: typeof UkFlag }[] = [
  { value: 'en', label: 'English', Flag: UkFlag },
  { value: 'ru', label: 'Русский', Flag: RuFlag },
];

export function LanguageChoice() {
  const { setLocale } = useApp();
  const { design } = useDesign();
  return <SafeAreaView testID="language-choice" style={[s.page, { backgroundColor: design.background }]}>
    <BrandLogo />
    <Text accessibilityRole="header" style={[s.title, { color: design.chromeInk }]}>Choose your language{'\n'}Выберите язык</Text>
    <View style={s.list}>
      {LANGUAGES.map(({ value, label, Flag }) => <Pressable key={value} testID={`language-${value}`} accessibilityRole="button"
        accessibilityLabel={label} onPress={() => { track('language_chosen', { lang: value }); setLocale(value); }}
        style={({ pressed }) => [s.button, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}>
        <Flag />
        <Text style={s.label}>{label}</Text>
      </Pressable>)}
    </View>
  </SafeAreaView>;
}

const s = themed(() => StyleSheet.create({
  page: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 28 },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 32, textAlign: 'center' },
  list: { alignSelf: 'stretch', gap: 14, maxWidth: 420, width: '100%', marginHorizontal: 'auto' },
  button: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 64, paddingHorizontal: 20, borderRadius: 14,
    borderWidth: 1, borderColor: c('#c8ac70'), backgroundColor: c('#fffdf6'), boxShadow: c('0 6px 14px -6px #66502540') },
  label: { fontFamily: fonts.bold, fontSize: 18, color: colors.ink },
}));
