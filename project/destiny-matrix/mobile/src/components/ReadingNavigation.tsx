import { useEffect, useState } from 'react';
import { AccessibilityInfo, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useApp } from '../state/AppState';
import { ChapterContents, chapterCount, chapterNumber, type ContentsItem } from './ChapterContents';
import { Icon } from './BrandArt';
import { LinearGradient } from 'expo-linear-gradient';
import { Heading, colors, fonts } from './ui';
import { lux } from './lux/palette';
import { Ornament } from './lux/Surfaces';
import { c, themed } from '../theme/scheme';

interface NavigationProps {
  items: ContentsItem[];
  activeKey?: string | null;
  contentsOpen: boolean;
  onContents: (open: boolean) => void;
  onSelect: (key: string) => void;
  readKeys?: string[];
  title?: string;
  sectionsLabel?: string;
  // an article has no locked or paid sections: its contents carry no access statuses
  statuses?: boolean;
}

export function ReadingNavigation(props: NavigationProps) {
  const { t } = useApp();
  const { items, activeKey, contentsOpen, onContents, onSelect, readKeys, title } = props;
  const [reducedMotion, setReducedMotion] = useState(true);
  useEffect(() => {
    let live = true;
    const change = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (live) setReducedMotion(value); }).catch(() => { /* quiet: motion stays on by default */ });
    return () => { live = false; change.remove(); };
  }, []);
  return <>
    <ReaderToolbar {...props} />
    <Modal visible={contentsOpen} transparent animationType={reducedMotion ? 'none' : 'slide'}
      onRequestClose={() => onContents(false)}>
      <SafeAreaView style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button"
          accessibilityLabel={t('Закрыть оглавление', 'Close contents')} onPress={() => onContents(false)} />
        <View testID="reader-contents-sheet" style={s.sheet} accessibilityViewIsModal>
          <View style={s.sheetHeading}>
            <View style={{ flex: 1 }}><Heading>{title ?? t('Мой разбор', 'My reading')}</Heading></View>
            <Pressable testID="reader-close-contents" accessibilityRole="button"
              accessibilityLabel={t('Закрыть', 'Close')} onPress={() => onContents(false)} style={s.close}>
              <Text style={s.closeText}>×</Text>
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}><Ornament /></View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 20 }}>
            <ChapterContents sections={items} readKeys={readKeys} selected={activeKey ?? undefined} statuses={props.statuses ?? true}
              onSelect={key => { onContents(false); onSelect(key); }} />
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
  </>;
}

function ReaderToolbar({ items, activeKey, onContents, onSelect, sectionsLabel }: NavigationProps) {
  const { t } = useApp();
  const sections = sectionsLabel ?? t('Разделы разбора', 'Reading sections');
  const { width, fontScale } = useWindowDimensions();
  const compact = width / Math.max(1, fontScale) < 350;
  const [keyboard, setKeyboard] = useState(Keyboard.isVisible());
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  const index = items.findIndex(item => item.key === activeKey);
  const current = items[index], previous = index > 0 ? items[index - 1] : undefined, next = items[index + 1];
  if (keyboard) return null;
  return <View testID="reader-toolbar" style={[s.toolbar, compact && { gap: 6 }]}>
    <LinearGradient pointerEvents="none" colors={['transparent', lux.gold, 'transparent']}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.hairline} />
    {previous && <Pressable testID="reader-previous" accessibilityRole="button"
      accessibilityLabel={`${t('Назад', 'Back')}: ${previous.title}`}
      onPress={() => onSelect(previous.key)}
      style={({ pressed }) => [s.previous, compact && { paddingHorizontal: 8 }, pressed && s.pressed]}>
      <View style={s.flip}><Icon name="arrow" color={lux.teal} size={15} /></View>
      <Text style={s.previousLabel}>{t('Назад', 'Back')}</Text>
    </Pressable>}
    <Pressable testID="reader-contents" accessibilityRole="button"
      accessibilityLabel={current ? `${t('Оглавление', 'Contents')}: ${current.title}` : sections}
      onPress={() => onContents(true)} style={({ pressed }) => [s.current, pressed && s.pressed]}>
      {!compact && <View style={s.bookRing}><Icon name="book" color={lux.gold} size={17} /></View>}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={s.progress}>{current ? `${chapterNumber(items, index) === null ? t('Введение', 'Introduction')
          : `${chapterNumber(items, index)} / ${chapterCount(items)}`} · ${t('Оглавление', 'Contents')}` : sections}</Text>
        <Text testID="reader-current-title" style={s.currentTitle}>{current?.title ?? t('Выбрать раздел', 'Choose a section')}</Text>
      </View>
    </Pressable>
    {next && <Pressable testID="reader-next" accessibilityRole="button" accessibilityLabel={`${t('Далее', 'Next')}: ${next.title}`}
      onPress={() => onSelect(next.key)} style={({ pressed }) => [s.nextWrap, pressed && s.pressed]}>
      <LinearGradient colors={[c('#20938b'), lux.teal, c('#064d4d')]} start={{ x: 0, y: 0 }} end={{ x: 0.8, y: 1 }}
        style={[s.next, compact && { paddingHorizontal: 10 }]}>
        <Text style={s.nextLabel}>{current ? t('Далее', 'Next') : t('Начать', 'Start')}</Text><Icon name="arrow" color={lux.cream} size={15} />
      </LinearGradient>
    </Pressable>}
  </View>;
}
const s = themed(() => StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9,
    backgroundColor: lux.paper, boxShadow: c('0 -8px 18px -12px #4a3a1a40') },
  hairline: { position: 'absolute', top: 0, left: 0, right: 0, height: 1 },
  pressed: { opacity: 0.72, transform: [{ scale: 0.97 }] },
  current: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9 },
  bookRing: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: c('#d6bb7e'),
    alignItems: 'center', justifyContent: 'center', backgroundColor: c('#fff3d7') },
  progress: { fontFamily: fonts.bold, fontSize: 9, lineHeight: 14, letterSpacing: 1.2, color: lux.gold },
  currentTitle: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 16, lineHeight: 20, color: colors.ink },
  previous: { minHeight: 44, paddingHorizontal: 12, borderRadius: 22, flexDirection: 'row', alignItems: 'center', gap: 3,
    borderWidth: 1, borderColor: c('#c8ac70'), backgroundColor: c('#fffdf6') },
  previousLabel: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18, color: lux.teal },
  flip: { transform: [{ rotate: '180deg' }] },
  nextWrap: { borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: c('#c8ad70'),
    boxShadow: c('0 5px 10px -4px #062c3d50') },
  next: { minHeight: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 4 },
  nextLabel: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18, color: lux.cream },
  overlay: { flex: 1, justifyContent: 'flex-start', backgroundColor: 'rgba(27,37,54,0.38)' },
  sheet: { maxHeight: '90%', backgroundColor: colors.paper, borderBottomLeftRadius: 22,
    borderBottomRightRadius: 22, marginHorizontal: 8, overflow: 'hidden', borderWidth: 1, borderTopWidth: 0,
    borderColor: c('#c8ac7090'), boxShadow: c('0 18px 36px -14px #05272f66') },
  sheetHeading: { flexDirection: 'row', alignItems: 'center', padding: 18, paddingBottom: 6 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontFamily: fonts.body, fontSize: 27, color: colors.muted },
}));
