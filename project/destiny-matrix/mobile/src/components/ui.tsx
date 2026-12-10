import { TabBarSlot } from './tabBarSlot';
import { lightHaptic } from '../native/haptics';
import { ApiError } from '../native/http';
import { ShownError, report } from '../native/report';
import { useContext, useState, type ReactNode, type Ref } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type ScrollViewProps, type TextInputProps, type StyleProp, type ViewStyle } from 'react-native';
import { HeaderHeightContext } from 'expo-router/react-navigation';
import { SafeArea } from './safeArea';
import { useApp } from '../state/AppState';
import { NewReadingWish } from './NewReadingFab';
import { useNavigate } from './AppLink';
import { DesignSurface, useDesign, usePalette, type DesignScene } from '../state/Design';
import { LinearGradient } from 'expo-linear-gradient';
import { LuxSkeleton, Shimmer } from './lux/Shimmer';
import { buttonFill, buttonInk } from './lux/palette';
import { useSharedValue } from 'react-native-reanimated';
import { ScrollMotion } from './lux/motion';
import { c, themed, tokens } from '../theme/scheme';
import { useTabTop } from './tabTop';

export const colors = tokens({ ink: '#1b2536', muted: '#6c6d72', teal: '#0e8f88', bg: '#f1ebdf', border: '#e2d6bd', white: '#ffffff', error: '#9e3434', paper: '#fffdf8', gold: '#b8902a', card2: '#faf6ec' });
export const fonts = { body: 'Manrope-Regular', bold: 'Manrope-Bold', display: 'CormorantGaramond-SemiBold' };
export const styles = themed(() => StyleSheet.create({
  page: { flexGrow: 1, padding: 18, paddingBottom: 30, gap: 18, width: '100%', maxWidth: 760, alignSelf: 'center' },
  title: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 32, color: colors.ink, lineHeight: 40, paddingBottom: 3 },
  heading: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 26, color: colors.ink, lineHeight: 33, paddingBottom: 2 },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 24, color: colors.ink },
  muted: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 20, color: colors.muted },
  eyebrow: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 16, letterSpacing: 1.4, textTransform: 'uppercase', color: c('#087c76') },
  card: { backgroundColor: colors.paper, borderRadius: 16, borderWidth: 1, borderColor: c('#c8ac7090'), padding: 18, gap: 12, boxShadow: c('0 12px 24px -12px #66502535, 0 2px 5px #82622d10') },
  cardInner: { position: 'absolute', top: 4, bottom: 4, left: 4, right: 4, borderWidth: 1, borderColor: c('#d6bb7e55'), borderRadius: 13 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  input: { minHeight: 50, borderColor: c('#d6c39a'), borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontFamily: fonts.body, fontSize: 16, color: colors.ink, backgroundColor: c('#fffdf7'), boxShadow: c('inset 0 1px 3px #6650251a') },
  label: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.muted, lineHeight: 17 },
  button: { minHeight: 48, borderRadius: 12, backgroundColor: colors.teal, paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 21, color: colors.white },
  link: { fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: c('#087c76') },
  error: { fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: colors.error },
  // same line height as the paragraph: a taller nested line stretches the whole paragraph on Android
  initial: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 30, lineHeight: 24, color: c('#a07624') },
}));
export interface PageProps {
  title?: string; children: ReactNode; tab?: boolean; scrollRef?: Ref<ScrollViewInstance>;
  onScroll?: ScrollViewProps['onScroll']; onContentSizeChange?: ScrollViewProps['onContentSizeChange']; footer?: ReactNode;
  header?: ReactNode;
  scene?: DesignScene; reveal?: boolean;
  // false when the screen puts the app's own bottom panel under the page: the panel keeps the system inset
  bottomInset?: boolean;
  // the «+» of the three products: only where one chooses what to do next — the tabs and the cabinet (owner's rule
  // 22.11.2026); a reading, an article or a form has none: it covered the text and «Далее»
  newReading?: boolean;
}
export function Page({ title, children, tab = false, scrollRef, onScroll, onContentSizeChange, footer, header, scene, reveal = false, bottomInset = true, newReading = tab }: PageProps) {
  const scroll = useSharedValue(0);
  const top = useTabTop(scrollRef, tab);
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const topBar = useContext(TabBarSlot);
  const { design } = useDesign(); const { locale } = useApp();
  // The tab bar owns its bottom inset. Stack pages must keep their whole viewport above system navigation.
  return <DesignSurface kind="canvas">
    <LinearGradient colors={[c('#fffaf0'), design.background, c('#e3d4b8')]} locations={[0, 0.55, 1]} style={{ flex: 1 }}>
    <SafeArea testID={scene ? `design-ready-atelier-${scene}-${locale}` : undefined} style={{ flex: 1 }}
      edges={tab ? ['top', 'left', 'right'] : bottomInset ? ['left', 'right', 'bottom'] : ['left', 'right']}>
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
    {tab && topBar}
    {header}
    <ScrollMotion.Provider value={reveal ? scroll : null}>
    <View style={{ flex: 1 }}>
    <ScrollView testID="page-scroll" ref={top} contentContainerStyle={[styles.page, { gap: design.spacing }, newReading && { paddingBottom: 150 }]} keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets onScroll={reveal ? event => { scroll.value = event.nativeEvent.contentOffset.y; onScroll?.(event); } : onScroll}
      scrollEventThrottle={reveal || onScroll ? 16 : undefined} onContentSizeChange={onContentSizeChange}>
      {title && <Text accessibilityRole="header" style={[styles.title, { color: design.ink }]}>{title}</Text>}{children}
    </ScrollView>
    <NewReadingWish want={newReading} />
    </View>
    </ScrollMotion.Provider>
    {footer}
    </KeyboardAvoidingView>
  </SafeArea></LinearGradient></DesignSurface>;
}
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { design } = useDesign();
  const flat = StyleSheet.flatten(style) ?? {};
  const plain = flat.backgroundColor === 'transparent' || flat.borderWidth === 0;
  return <DesignSurface kind="paper"><View style={[styles.card, { backgroundColor: design.paper }, style]}>
    {!plain && <LinearGradient pointerEvents="none" colors={[c('#fffef9'), design.paper, c('#f3e7cd')]} locations={[0, 0.65, 1]}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 15 }]} />}
    {!plain && <View pointerEvents="none" style={styles.cardInner} />}
    {children}
  </View></DesignSurface>;
}
export const Paper = Card;
export function Body({ children, muted = false }: { children: ReactNode; muted?: boolean }) { const p = usePalette(); return <Text style={[muted ? styles.muted : styles.text, { color: muted ? p.muted : p.ink }]}>{children}</Text>; }
export function Heading({ children }: { children: ReactNode }) { const p = usePalette(); return <Text accessibilityRole="header" style={[styles.heading, { color: p.ink }]}>{children}</Text>; }
export function Action({ title, onPress, testID, disabled, secondary = false, tone = 'teal', lead, label }: {
  title: string; onPress: () => void | Promise<void>; testID?: string; disabled?: boolean; secondary?: boolean; tone?: 'teal' | 'gold' | 'night';
  /** a picture before the words; `label` shows instead of `title`, which stays the spoken name */
  lead?: ReactNode; label?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const palette = usePalette();
  const gold = tone === 'gold', night = tone === 'night';
  const plain = secondary || night;
  const ink = night ? c('#f3ecd9') : secondary ? palette.ink : buttonInk(gold);
  return <View style={{ gap: 8 }}><Pressable accessibilityRole="button" accessibilityLabel={title} testID={testID} disabled={disabled || busy}
    accessibilityState={{ disabled: disabled || busy, busy }} onPress={() => {
      setError(''); setBusy(true);
      if (!plain) lightHaptic();
      void Promise.resolve().then(onPress).catch(e => {
        // the server's own words (ApiError) are already reported by native/http.ts; anything else here (files, storage, a
        // native module, our own bug) reached nobody: the button's id names the place
        if (!(e instanceof ApiError) && !(e instanceof ShownError)) report('ActionFailed', testID ?? 'button', 'action');
        setError(e instanceof Error ? e.message : String(e));
      }).finally(() => setBusy(false));
    }} style={({ pressed }) => [actionStyles.frame, night ? actionStyles.night : secondary ? actionStyles.secondary : actionStyles.raised,
      (disabled || busy) && { opacity: 0.55 }, pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 }]}>
      {!plain && <LinearGradient pointerEvents="none" colors={buttonFill(gold)}
        start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }} style={StyleSheet.absoluteFill} />}
      {!plain && <View pointerEvents="none" style={actionStyles.edge} />}
      {lead ? <View style={[{ flexDirection: 'row', alignItems: 'center' }, busy && { opacity: 0 }]}>{lead}
        <Text style={[styles.buttonText, { textAlign: 'center', color: ink, flexShrink: 1 }]}>{label ?? title}</Text></View>
        : <Text style={[styles.buttonText, { textAlign: 'center', color: ink }, busy && { opacity: 0 }]}>{label ?? title}</Text>}
      {busy && <ActivityIndicator style={{ position: 'absolute' }} color={ink} />}
      {gold && !secondary && <Shimmer />}
    </Pressable>{error ? <Text accessibilityRole="alert" style={[styles.error, { color: palette.error }]}>{error}</Text> : null}</View>;
}
const actionStyles = themed(() => StyleSheet.create({
  frame: { minHeight: 52, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 13, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  raised: { borderWidth: 1, borderColor: c('#c8ad70'), boxShadow: c('0 7px 14px -5px #062c3d40') },
  secondary: { borderWidth: 1, borderColor: c('#c8ac70'), backgroundColor: c('#fffdf6') },
  night: { minHeight: 46, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: c('#fff3d733'), backgroundColor: c('#ffffff10') },
  edge: { position: 'absolute', top: 1, left: 8, right: 8, height: 1, backgroundColor: c('#f5f2ca80') },
}));
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const [focused, setFocused] = useState(false);
  const palette = usePalette();
  return <View style={{ gap: 6, flexGrow: 1 }}><Text style={[styles.label, { color: palette.muted }]}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={c("#686b66")} selectionColor={colors.teal} {...props}
    onFocus={e => { setFocused(true); props.onFocus?.(e); }} onBlur={e => { setFocused(false); props.onBlur?.(e); }}
    style={[styles.input, focused && { borderColor: colors.teal, backgroundColor: c('#f7fcfb'), boxShadow: c('0 0 0 3px #087b7522') }, props.style]} /></View>;
}
export function Segments<T extends string>({ value, onChange, options }: { value: T; onChange: (value: T) => void; options: { value: T; label: string; testID?: string }[] }) {
  return <View style={{ flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: c('#e7dcc6'), gap: 4, borderWidth: 1, borderColor: c('#d6c39a') }}>
    {options.map(option => <Pressable key={option.value} testID={option.testID} accessibilityRole="button" accessibilityState={{ selected: value === option.value }} onPress={() => onChange(option.value)}
      style={({ pressed }) => ({ flex: 1, minHeight: 44, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 10, backgroundColor: value === option.value ? colors.paper : 'transparent', borderWidth: value === option.value ? 1 : 0, borderColor: c('#c8ac70'), boxShadow: value === option.value ? c('0 3px 8px -3px #66502550') : undefined, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <Text style={{ fontFamily: value === option.value ? fonts.bold : fonts.body, fontSize: 12.5, color: value === option.value ? colors.ink : colors.muted, textAlign: 'center' }}>{option.label}</Text>
    </Pressable>)}
  </View>;
}
export function RemoteStatus({ loading, error, gone, offline, reload }: { loading: boolean; error?: string; gone?: boolean; offline?: boolean; reload: () => void }) {
  const { t } = useApp();
  return <>{loading && <LuxSkeleton />}
    {error && <Card><Text style={styles.eyebrow}>{t('Не удалось загрузить', 'Unable to load')}</Text><Text accessibilityRole="alert" style={styles.error}>{error}</Text>{!gone && <Action title={t('Повторить', 'Retry')} onPress={reload} secondary />}</Card>}
    {offline && <DesignSurface kind="paper"><View style={{ borderLeftWidth: 2, borderLeftColor: colors.gold, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: colors.card2, borderRadius: 4 }}><Body muted>{t('Сохранённая версия · нет связи с сервером', 'Saved version · server unavailable')}</Body></View></DesignSurface>}</>;
}
export function RichText({ text, initial = false }: { text: string; initial?: boolean }) {
  const navigate = useNavigate();
  const palette = usePalette();
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(\/[^)\s]*\))/g);
  const cap = initial && /^[A-Za-zА-Яа-яЁё]/.test(parts[0] ?? '') ? parts[0]![0] : '';
  return <Text selectable style={[styles.text, { color: palette.ink }, cap ? { paddingTop: 6 } : null]}>
    {!!cap && <Text style={styles.initial}>{cap}</Text>}
    {parts.map((part, i) => {
      const link = /^\[([^\]]+)\]\((\/[^)\s]*)\)$/.exec(part);
      if (link) return <Text key={i} accessibilityRole="link" style={[styles.link, { color: palette.accent }]} onPress={() => { void navigate(link[2]); }}>{link[1]}</Text>;
      if (part.startsWith('**')) return <Text key={i} style={{ fontFamily: fonts.bold }}>{part.slice(2, -2)}</Text>;
      return i === 0 && cap ? part.slice(1) : part;
    })}
  </Text>;
}
