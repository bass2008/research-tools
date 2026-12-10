import { useEffect, useState, type ComponentProps } from 'react';
import { selectionHaptic } from '../native/haptics';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeArea } from './safeArea';
import * as SecureStore from 'expo-secure-store';
import { useIsFocused } from 'expo-router';
import { forLocale as mapForLocale } from '@/lib/matrixMap';
import { forLocale as arcanaForLocale } from '@/lib/arcana';
import type { SectionOut } from '@/lib/publicSpec';
import { useApp } from '../state/AppState';
import { DesignSurface, useDesign } from '../state/Design';
import { chapterForPoint, chapterTitle, pointArticle } from '../native/personalReading';
import { ChartCover } from './ChartCover';
import { ArcanumImage } from './ArcanumImage';
import { Action, Body, Heading, fonts } from './ui';
import { AppLink } from './AppLink';
import { useReader } from './ReaderNavigation';
import { GoldText, LuxButton, Ornament, TarotCard, useReducedMotion } from './lux';
import { LinearGradient } from 'expo-linear-gradient';
import { c } from '../theme/scheme';
import { useWhyRender } from '../perf/PerformanceLogger';

export function PersonalChart({ points, sections = [], initialPoint, onReadChapter, birthLabel, luxury = false }: {
  birthLabel?: string; points: Record<string, number>; sections?: SectionOut[]; initialPoint?: string;
  onReadChapter?: (key: string) => void; luxury?: boolean;
}) {
  useWhyRender('PersonalChart', { points, sections, initialPoint, onReadChapter, birthLabel, luxury });
  const { locale, t } = useApp();
  const { design } = useDesign();
  const reader = useReader();
  const reduced = useReducedMotion();
  const Button = luxury ? LuxButton : Action;
  const [selected, setSelected] = useState<string | null>(initialPoint ?? null);
  const [open, setOpen] = useState(!!initialPoint);
  const [hint, setHint] = useState(false);
  useEffect(() => {
    let live = true;
    void SecureStore.getItemAsync('arcana.point-tapped').then(value => {
      if (live) setHint(value !== '1');
    }).catch(() => { /* quiet: a hint flag */ });
    return () => { live = false; };
  }, []);
  const point = mapForLocale(locale).MAP_POINTS.find(p => p.symbol === selected || p.key === selected);
  const n = point ? points[point.symbol] ?? points[point.key] : undefined;
  const arcanum = n ? arcanaForLocale(locale).arcanum(n) : null;
  const chapter = point && n ? chapterForPoint(sections, point, n) : undefined;
  const href = point && n ? pointArticle(locale, point.key, n) : '';
  return <>
    <ChartCover title={t('Личная матрица', 'Personal matrix')} dates={birthLabel ? [birthLabel] : []}
      caption={hint ? t('Нажмите на любую точку', 'Tap any point') : undefined}
      points={points} selectedPoint={point?.symbol} showCaption={false} luxury={luxury}
        onSelectPoint={symbol => {
          setSelected(symbol); setOpen(true); setHint(false);
          selectionHaptic();
          void SecureStore.setItemAsync('arcana.point-tapped', '1').catch(() => { /* quiet: a hint flag */ });
        }} />
    <FocusedModal visible={open && !!arcanum} transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={() => setOpen(false)}>
      <SafeArea style={s.overlay} edges={['top', 'right', 'bottom', 'left']}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button"
          accessibilityLabel={t('Закрыть', 'Close')} onPress={() => setOpen(false)} />
        <DesignSurface kind="paper">
          <View testID="point-sheet" accessibilityViewIsModal style={[s.sheet, { backgroundColor: design.paper },
            luxury && { borderWidth: 1, borderColor: c('#c4a465'), boxShadow: c('0 -6px 28px #051e3560') }]}>
            {luxury && <LinearGradient colors={[c('#fffdf6'), c('#fffaf0'), c('#eee0c1')]} style={StyleSheet.absoluteFill} />}
            {luxury && <View style={{ alignSelf: 'center', width: 36, height: 3,
              borderRadius: 2, backgroundColor: c('#c9ae74'), marginTop: 12 }} />}
            <View style={s.header}>
              <View style={{ flex: 1 }}><Heading>{point?.label}</Heading></View>
              <Pressable testID="close-point-sheet" accessibilityRole="button"
                accessibilityLabel={t('Закрыть', 'Close')} onPress={() => setOpen(false)} style={s.close}>
                <Text style={{ fontFamily: fonts.body, fontSize: 27, color: c('#6b726b') }}>×</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={s.content}>
              {arcanum && <>
                <View style={{ alignItems: 'center', gap: 16 }}>
                  {luxury ? <TarotCard n={arcanum.n} width={154} /> : <ArcanumImage n={arcanum.n} width={142} decorative />}
                  {luxury ? <GoldText style={{ fontSize: 32, lineHeight: 39, textAlign: 'center' }}>{`${arcanum.n} · ${arcanum.title}`}</GoldText>
                    : <Heading>{`${arcanum.n} · ${arcanum.title}`}</Heading>}
                </View>
                {luxury && <Ornament />}
                <Body>{arcanum.short}</Body>
                {chapter && <Button testID="point-read-chapter"
                  title={t(`Читать раздел «${chapterTitle(chapter.title)}»`, `Read “${chapterTitle(chapter.title)}”`)}
                  onPress={() => {
                    setOpen(false);
                    if (onReadChapter) onReadChapter(chapter.key);
                    else reader?.select(chapter.key);
                  }} />}
                <AppLink testID="point-article" href={href} onNavigate={() => setOpen(false)}
                  label={href.includes('/position/')
                    ? t(`${arcanum.n} в этой позиции`, `${arcanum.n} in this position`)
                    : t(`Об аркане ${arcanum.n}`, `About arcanum ${arcanum.n}`)} />
              </>}
            </ScrollView>
          </View>
        </DesignSurface>
      </SafeArea>
    </FocusedModal>
  </>;
}

// the sheet hides while another screen is on top; only it follows the focus, so the chart is not re-rendered
function FocusedModal({ visible, ...props }: ComponentProps<typeof Modal>) {
  const focused = useIsFocused();
  return <Modal visible={focused && visible} {...props} />;
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(27,37,54,0.38)' },
  sheet: { maxHeight: '88%', marginHorizontal: 8, borderTopLeftRadius: 20,
    borderTopRightRadius: 20, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18, paddingBottom: 6 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 20, paddingTop: 10, gap: 18 },
});
