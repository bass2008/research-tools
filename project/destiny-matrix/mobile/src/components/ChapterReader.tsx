import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { router, type Href } from 'expo-router';
import type { SectionOut } from '@/lib/publicSpec';
import { useApp } from '../state/AppState';
import { useBilling } from '../state/Billing';
import { usePersonalReport } from '../state/usePersonalReport';
import { useReadingProgress } from '../state/useReadingProgress';
import { chapterTitle, type ReportParams } from '../native/personalReading';
import { Action, Page, RemoteStatus, RichText, fonts } from './ui';
import { AppLink } from './AppLink';
import { ArcanumCards } from './ArcanumCards';
import { ArcanumImage } from './ArcanumImage';
import { ReadingNavigation } from './ReadingNavigation';
import { ReadingSectionBody } from './ReadingSections';
import { ReadingActions } from './ReadingActions';
import { Icon } from './BrandArt';
import { chapterHaptic } from '../native/haptics';
import { GoldText } from './lux/GoldText';
import { NightSurface, Ornament } from './lux/Surfaces';
import { lux } from './lux/palette';
import { useSwipePages } from './useSwipePages';
import { c, themed } from '../theme/scheme';
import { CARD } from './cardSize';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI', 'XXII', 'XXIII', 'XXIV'];

function ChapterCards({ section }: { section: SectionOut }) {
  const cards = section.positions.map(p => ({ arcanum: p.arcanum,
    label: section.locked ? String(p.arcanum) : p.label }));
  if (cards.length <= 4) return <ArcanumCards maxWidth={92}
    columns={cards.length === 4 && section.locked ? 4 : undefined} cards={cards} />;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false}
    contentContainerStyle={{ gap: 16, paddingVertical: 8 }}>
    {cards.map((card, index) => <View key={index} style={{ width: 92, alignItems: 'center', gap: 8 }}>
      <ArcanumImage n={card.arcanum} width={CARD.m} decorative />
      <Text style={{ fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 17, lineHeight: 21, textAlign: 'center', color: c('#243632') }}>
        {card.arcanum} · {card.label}
      </Text>
    </View>)}
  </ScrollView>;
}

export function LockedChapter({ section, sections, params }: {
  section: SectionOut; sections: SectionOut[]; params: ReportParams;
}) {
  const { t, session } = useApp();
  const billing = useBilling();
  const count = sections.filter(s => s.locked).length;
  const price = billing.canPurchase && !session?.deletion ? billing.price('single') : null;
  const query = new URLSearchParams({ product: 'single', chapter: section.key });
  if (params.id) query.set('id', params.id);
  else for (const key of ['birth', 'sex'] as const) if (params[key]) query.set(key, params[key]!);
  const target = !!(params.id || params.birth);
  return <View style={{ gap: 22 }}>
    <ChapterCards section={section} />
    {typeof section.teaser === 'string' && !!section.teaser && <RichText
      text={section.teaser.replace(/^(\d+) позиций в полном разборе$/, 'Позиций в полном разборе: $1')} />}
    <NightSurface style={{ marginHorizontal: -4 }}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={s.lockRing}><Icon name="lock" size={20} color={lux.goldLight} /></View>
        <Text style={s.nightKicker}>{t('Полный разбор', 'Full reading')}</Text>
        <Text style={s.nightBody}>{t('Этот раздел входит в полный разбор вашей даты.', 'This section is part of your date’s full reading.')}</Text>
      </View>
      {billing.canPurchase && !session?.deletion && target && <>
        <Ornament light />
        <Text accessibilityRole="header" style={s.offerTitle}>{t(`Откроются все закрытые разделы · ${count}`, `Unlock every locked section · ${count}`)}</Text>
        <Text style={s.nightMuted}>{t('Разовая покупка: все разделы этой даты и PDF без ограничения срока.',
          'One-time purchase: every section for this date and a PDF, with no expiry.')}</Text>
        {price ? <Action testID="chapter-purchase" tone="gold"
          title={t(`Открыть разбор · ${price}`, `Unlock reading · ${price}`)}
          onPress={() => router.push(`/purchase?${query}` as Href)} />
          : <Text style={s.nightMuted}>{t('Цена Google Play пока не загрузилась.', 'The Google Play price has not loaded yet.')}</Text>}
      </>}
      <Pressable accessibilityRole="link" onPress={() => router.push('/account' as Href)} style={s.nightLink}>
        <Text style={s.nightLinkText}>{t('Уже купленное — в кабинете', 'Find purchased readings in your account')}</Text>
      </Pressable>
    </NightSurface>
  </View>;
}

export function ChapterReader({ params }: { params: ReportParams }) {
  const { t } = useApp();
  const report = usePersonalReport(params);
  const { readKeys, complete, remember } = useReadingProgress(report.readerKey);
  const [contents, setContents] = useState(false);
  const scroll = useRef<ScrollViewInstance | null>(null);
  const completed = useRef(false);
  const endY = useRef<{ key: string; y: number } | null>(null);
  const { sections = [], calculation, saved, remote } = report;
  const index = sections.findIndex(section => section.key === params.chapter);
  const section = sections[index], next = sections[index + 1], previous = index > 0 ? sections[index - 1] : undefined;
  const contentY = useRef(0);
  const rememberRef = useRef(remember);
  useEffect(() => { rememberRef.current = remember; }, [remember]);
  const sectionKey = section?.key;
  useEffect(() => {
    completed.current = false;
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (sectionKey) {
      chapterHaptic();
      void rememberRef.current(sectionKey);
    }
  }, [sectionKey, report.readerKey]);
  const select = useCallback((key: string) => {
    setContents(false);
    router.setParams({ chapter: key });
  }, []);
  const nextKey = next?.key, previousKey = previous?.key, unlockedKey = section && !section.locked ? section.key : undefined;
  const goNext = useCallback(() => {
    if (unlockedKey) void complete(unlockedKey);
    if (nextKey) select(nextKey);
  }, [unlockedKey, nextKey, complete, select]);
  const goPrevious = useCallback(() => { if (previousKey) select(previousKey); }, [previousKey, select]);
  const swipe = useSwipePages(nextKey ? goNext : undefined, previousKey ? goPrevious : undefined);
  return <>
    <Page footer={sections.length > 0 && <ReadingNavigation items={sections.map(item => ({
      ...item, title: chapterTitle(item.title),
    }))} activeKey={section?.key} contentsOpen={contents} onContents={setContents}
      onSelect={select} readKeys={readKeys} />} scrollRef={scroll} onScroll={event => {
      if (!section || section.locked || completed.current || endY.current?.key !== section.key) return;
      const { contentOffset, layoutMeasurement } = event.nativeEvent;
      if (contentOffset.y + layoutMeasurement.height >= endY.current.y + 36) {
        completed.current = true; void complete(section.key);
      }
    }}>

      <RemoteStatus {...remote} />
      {section && <Animated.View {...swipe.handlers} onLayout={event => { contentY.current = event.nativeEvent.layout.y; }}
        style={[{ gap: 22 }, swipe.style]}>
        <View testID={`chapter-${section.key}`} style={s.header}>
          <GoldText accessibilityRole="text" style={s.numeral}>{ROMAN[index] ?? String(index + 1)}</GoldText>
          <Text style={s.chapterKicker}>{t(`Раздел ${String(index + 1).padStart(2, '0')} · из ${sections.length}`, `Section ${String(index + 1).padStart(2, '0')} · of ${sections.length}`)}</Text>
          <Text accessibilityRole="header" style={s.title}>{chapterTitle(section.title)}</Text>
          {calculation?.birth && <Text style={s.birth}>{report.engine.birthLabel(calculation.birth)}</Text>}
          <Ornament />
        </View>
        {section.locked ? <LockedChapter section={section} sections={sections}
          params={{ ...params, birth: calculation?.birth, sex: calculation?.sex }} />
          : <>
            {section.longform && section.positions.length > 0 && <ChapterCards section={section} />}
            <ReadingSectionBody section={section} />
          </>}
        <View testID="chapter-end" onLayout={event => {
          endY.current = { key: section.key, y: contentY.current + event.nativeEvent.layout.y };
        }} style={s.end}>
          {next ? <Pressable testID="chapter-next" accessibilityRole="button" onPress={() => {
            if (!section.locked) void complete(section.key);
            select(next.key);
          }} style={s.next}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={s.nightKicker}>{t(`Следующий раздел · ${ROMAN[index + 1] ?? index + 2}`, `Next section · ${ROMAN[index + 1] ?? index + 2}`)}</Text>
              <Text style={s.nextTitle}>{chapterTitle(next.title)}</Text>
            </View>
            <View style={s.nextRing}><Icon name={next.locked ? 'lock' : 'arrow'} color={lux.goldLight} size={18} /></View>
          </Pressable> : <Action secondary title={t('К оглавлению', 'Back to contents')}
            onPress={() => { if (!section.locked) void complete(section.key); setContents(true); }} />}
        </View>
        {saved.data?.row.unlocked && <ReadingActions id={saved.data.row.id} unlocked until={saved.data.row.access_until} />}
      </Animated.View>}
      {!section && !remote.loading && !remote.error && <AppLink href="/matrix"
        label={t('Открыть оглавление моей матрицы', 'Open my matrix contents')} />}
    </Page>

  </>;
}

const s = themed(() => StyleSheet.create({
  header: { gap: 8, alignItems: 'center', paddingTop: 4 },
  numeral: { fontSize: 64, lineHeight: 70, textAlign: 'center' },
  chapterKicker: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 14, letterSpacing: 2.4, color: lux.gold, textTransform: 'uppercase' },
  title: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 34, lineHeight: 40, color: c('#243632'), textAlign: 'center' },
  birth: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, letterSpacing: 0.6, color: lux.muted },
  end: { marginTop: 12, paddingBottom: 36 },
  next: { flexDirection: 'row', gap: 14, alignItems: 'center', minHeight: 84, padding: 18, borderRadius: 18,
    backgroundColor: lux.night, borderWidth: 1, borderColor: c('#b69a5c'),
    boxShadow: c('0 14px 26px -12px #05272f88, 0 2px 4px #ac812926') },
  nextTitle: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 23, lineHeight: 28, color: lux.cream },
  nextRing: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: c('#d8b86a80'),
    alignItems: 'center', justifyContent: 'center' },
  lockRing: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: c('#d8b86a90'),
    alignItems: 'center', justifyContent: 'center', backgroundColor: c('#ffffff0d') },
  nightKicker: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 14, letterSpacing: 2.4, color: c('#d8b766'), textTransform: 'uppercase' },
  nightBody: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: lux.cream, textAlign: 'center' },
  nightMuted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 20, color: c('#c9d6cf'), textAlign: 'center' },
  offerTitle: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 29, lineHeight: 35, textAlign: 'center', color: lux.goldLight },
  nightLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  nightLinkText: { fontFamily: fonts.bold, fontSize: 13, color: c('#7fc9bf') },
}));
