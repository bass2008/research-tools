import { CloseToday } from '../../components/today/CloseToday';
import { useCallback, useRef, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Alert, Pressable, Text, View } from 'react-native';
import type Animated from 'react-native-reanimated';
import { dayLit, isEvening } from '@/lib/today/model';
import { todayPhrases } from '@/lib/today/phrases';
import { useCards } from '../../components/today/corpus';
import { useApp } from '../../state/AppState';
import { useMe } from '../../state/Me';
import { TextLink } from '../../components/today/parts';
import { useMyReading } from '../../state/useMyReading';
import { readReaderPosition, readerPosition } from '../../native/readerPosition';
import { useDailySelection } from '../../daily/DailyProvider';
import { selectionForDate } from '../../daily/calendar';
import { dailyContent } from '../../daily/content';
import { Body, Heading, fonts } from '../../components/ui';
import { Kicker } from '../../components/DesignElements';
import { DeckFan, GoldText, LuxCard, LuxPage, Ornament, Reveal, lux } from '../../components/lux';
import { Icon } from '../../components/BrandArt';
import { DailyTheme } from '../../components/DailyTheme';
import { AppLink, useNavigate } from '../../components/AppLink';
import { MyDateForm } from '../../components/MyDateForm';
import { TabHeading } from '../../components/TabHeading';
import { TodayForecast } from '../../components/TodayForecast';
import { chapterHref, chapterTitle } from '../../native/personalReading';
import { MyDay } from '../../components/MyDay';
import { ModeTabs, useTodayMode } from '../../components/today/ModeTabs';
import { GhostPeopleRow } from '../../components/today/PeopleRow';
import { TodayCells } from '../../components/today/TodayCells';
import { PairToday } from '../../components/today/PairToday';
import { Tomorrow } from '../../components/today/Tomorrow';
import { c } from '../../theme/scheme';
import { TodayScroll } from '../../components/today/scroll';
import { AccountDates } from '../../components/today/AccountDates';
import { todayUi } from '@/lib/today/ui';

export default function Home() {
  const { locale, t, session, base } = useApp();
  const { me, points, sections, readerKey, params } = useMyReading();
  const { cards } = useCards();
  const day = useDailySelection();
  const navigate = useNavigate();
  const [chapterKey, setChapterKey] = useState<string | null>(null);
  const [mode, setMode] = useTodayMode();
  const { forgetMe } = useMe();
  const page = useRef<Animated.ScrollView>(null);
  // the day picked in «Мой день»: the theme of the day follows it, as on the site
  const [picked, setPicked] = useState({ key: '', offset: 0 });
  const [ring, setRing] = useState<{ which: 'month' | 'year'; at: number } | null>(null);
  const pickKey = `${day.dateKey}:${me?.birth ?? ''}`;
  const offset = picked.key === pickKey ? picked.offset : 0;
  const userId = session?.user.id;
  const deleting = !!session?.deletion;
  useFocusEffect(useCallback(() => {
    let live = true;
    const position = readerPosition(readerKey, { userId, deleting, base });
    void readReaderPosition(position).then(value => { if (live) setChapterKey(value); });
    return () => { live = false; };
  }, [readerKey, userId, deleting, base]));
  const start = cards.start({ n: day.arcanum });
  const intro = todayUi(locale).intro;
  // as on the site: both modes begin with the date; «Совместимость» says what the pair view will show
  if (!me) return <LuxPage key="first">
    <Reveal><DeckFan /></Reveal>
    <ModeTabs value={mode ?? 'personal'} onChange={setMode} />
    {mode === 'pair' ? <Reveal order={1}><View testID="today-pair-intro" style={{ gap: 12 }}>
      <Kicker>{intro.kick}</Kicker>
      <GoldText style={{ fontSize: 32 }}>{intro.title}</GoldText>
      <Body>{intro.lead}</Body>
      <GhostPeopleRow />
    </View></Reveal> : <Reveal order={1}><GoldText style={{ textAlign: 'center', fontSize: 38 }}>
      {t('Начните с себя', 'Begin with yourself')}
    </GoldText></Reveal>}
    <Ornament />
    <Reveal order={2}><View style={{ gap: 14 }}><AccountDates /><LuxCard><MyDateForm luxury day /></LuxCard></View></Reveal>
    <Reveal order={3}><View testID="today-preview"><LuxCard style={{ gap: 12 }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: lux.ink }}>
        {start.theme.head}
        <Text style={{ fontFamily: fonts.bold }}>{`${start.theme.n} · ${start.theme.name}`}</Text>
        {` — ${start.theme.title ?? todayPhrases(locale).quote(dailyContent(locale, day.arcanum).title)}.`}
      </Text>
      <AppLink href="/encyclopedia/day" label={start.about.label} />
      <Kicker>{start.seeKick}</Kicker>
      {mode === 'pair' ? intro.see.map(([head, text], i) => <Body key={i}>{`${i + 1}. `}<Text style={{ fontFamily: fonts.bold }}>{head}</Text>{text}</Body>)
        : start.see.map((line, i) => <Body key={i}>{`${i + 1}. ${line}`}</Body>)}
      <Body muted>{mode === 'pair' ? intro.honestFree : cards.honest}</Body>
    </LuxCard></View></Reveal>
    <AppLink testID="home-demo-preview" href="/encyclopedia/demo?view=reading"
      label={t('Пример разбора', 'A sample reading')} />
  </LuxPage>;
  const [year, month, date] = day.dateKey.split('-').map(Number);
  const now = new Date(year, month - 1, date, 12);
  const clock = new Date(), evening = clock.getDate() === date && isEvening(clock);
  const dateLabel = (evening ? `${cards.ui.evening(clock.getHours())} · ` : '') + todayPhrases(locale).dateLong(now);
  const pickedDate = new Date(year, month - 1, date + offset, 12);
  const theme = offset ? selectionForDate(pickedDate) : day;
  const matches = dayLit(points, theme.arcanum);
  const mine = cards.theme({ i: offset, date: pickedDate, n: theme.arcanum, points, lit: matches }).mine;
  const chapter = sections?.find(section => section.key === chapterKey);
  const matchLabel = mine ? `${mine.lead}${mine.label}${mine.more}` : '';
  return <TodayScroll.Provider value={page}><LuxPage key="me" scrollRef={page}>
    <Reveal><TabHeading title={t('Сегодня', 'Today')} eyebrow={dateLabel} settings luxury /></Reveal>
    <ModeTabs value={mode} onChange={setMode} />
    <View testID="today-birth" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, marginTop: -6 }}>
      <Text style={{ fontFamily: fonts.body, fontSize: 13.5, color: lux.muted }}>{me.birth.split('-').reverse().join('.')}</Text>
      <Text style={{ color: lux.muted }}>·</Text>
      <TextLink testID="today-change-date" title={todayUi(locale).date.change} onPress={() => router.push({ pathname: '/my-date', params: { day: '1' } })} />
      <Text style={{ color: lux.muted }}>·</Text>
      <TextLink testID="today-forget-date" title={todayUi(locale).date.forget} onPress={() => Alert.alert(
        t('Забыть дату?', 'Forget the date?'), t('Дата рождения удалится.', 'The date of birth will be deleted.'), [
          { text: t('Отмена', 'Cancel'), style: 'cancel' },
          { text: t('Забыть', 'Forget'), style: 'destructive', onPress: () => { void forgetMe(); } },
        ])} />
    </View>
    {mode === 'pair' && <PairToday me={me.birth} dateKey={day.dateKey} />}
    {mode === 'personal' && <>
      <MyDay birth={me.birth} points={points} dateKey={day.dateKey} sections={sections} onSelect={index => setPicked({ key: pickKey, offset: index })}
        onRing={which => setRing({ which, at: Date.now() })}
        onChapter={key => { void navigate(chapterHref(params, key)); }} />
      {chapter && <Reveal order={1}><Pressable testID="continue-reading" accessibilityRole="link"
        onPress={() => { void navigate(chapterHref(params, chapter.key)); }}
        style={({ pressed }) => [pressed && { transform: [{ scale: 0.98 }], opacity: 0.85 }]}>
        <LuxCard style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Kicker>{t('Продолжить чтение', 'Continue reading')}</Kicker>
            <Heading>{chapterTitle(chapter.title)}</Heading>
          </View>
          <Icon name="arrow" size={19} color={lux.gold} />
        </LuxCard>
      </Pressable></Reveal>}
      <TodayForecast birth={me.birth} year={year} month={month} ring={ring} />
      <Reveal order={1}><View style={{ gap: 18 }}>
        <DailyTheme compact selection={offset ? theme : undefined} offset={offset}>
        {!!mine && <Pressable testID="daily-matrix-point" accessibilityRole="button"
          onPress={() => router.navigate({ pathname: '/matrix', params: {
            point: mine.point, chapter: '', selection: String(Date.now()),
          } })} style={({ pressed }) => ({
            minHeight: 52, paddingVertical: 14, borderTopWidth: 1, borderColor: c('#d6bb7e80'),
            flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.65 : 1,
          })}>
          <Text style={{ flex: 1, fontFamily: fonts.bold, fontSize: 13, lineHeight: 21, color: lux.teal }}>{matchLabel}</Text>
          <Icon name="arrow" size={19} color={lux.teal} />
        </Pressable>}
        </DailyTheme>
        <Tomorrow birth={me.birth} points={points} dateKey={day.dateKey} />
      </View></Reveal>
      <Reveal><CloseToday me={me.birth} date={now} onPair={() => { setMode('pair'); page.current?.scrollTo({ y: 0, animated: true }); }} /></Reveal>
      <Reveal><TodayCells birth={me.birth} points={points} dateKey={day.dateKey} /></Reveal>
    </>}
  </LuxPage></TodayScroll.Provider>;
}
