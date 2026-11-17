import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { computePair } from '@/lib/pair/engine';
import { DP } from '@/lib/i18n/dict/pair';
import { useMe } from '../../state/Me';
import { useApp } from '../../state/AppState';
import { DateFields, birthCheck, isoDate } from '../../components/DateFields';
import { Field, Page, RemoteStatus, fonts, styles } from '../../components/ui';
import { ArcanumImage } from '../../components/ArcanumImage';
import { GoldText } from '../../components/lux/GoldText';
import { LuxButton } from '../../components/lux/LuxButton';
import { LuxCard, NightSurface, Ornament } from '../../components/lux/Surfaces';
import { lux } from '../../components/lux/palette';
import { PairReading } from '../../components/PairReading';
import { TabHeading } from '../../components/TabHeading';
import { ResultHeading } from '../../components/ResultHeading';
import { ReaderPage } from '../../components/ReaderNavigation';
import { useClose, type Close } from '../../components/today/close';
import { TextLink } from '../../components/today/parts';
import { c, themed } from '../../theme/scheme';
import { CARD } from '../../components/cardSize';
import { useRemote } from '../../state/useRemote';
import { isReading } from '../../native/contracts';
import { pairView } from '@/lib/pair/view';
import { authHref } from '../../native/authReturn';
import { AppLink } from '../../components/AppLink';

function linkedDates(a?: string, b?: string) {
  if (typeof a !== 'string' || typeof b !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return null;
  try { computePair(a, b, 'ru'); return { a, b }; } catch { return null; }
}
// the name of someone close goes into the saved couple, or the account shows only a date
function closeName(close: Close[], birth: string) {
  const person = close.find(item => !item.saved && item.birth === birth);
  return person && !/^\d/.test(person.name) ? person.name : undefined;
}
// the site's sample couple, so the two show the same example
const SAMPLE = { a: '2000-01-01', b: '2000-06-01' };
export default function Compatibility() {
  const { me } = useMe();
  const params = useLocalSearchParams<{ a?: string; b?: string; save?: string; id?: string }>();
  if (params.id) return <SavedPair key={params.id} id={params.id} />;
  return <CompatibilityScreen key={JSON.stringify([params.a, params.b, me?.birth])} initial={linkedDates(params.a, params.b)} autoSave={params.save === '1'} />;
}
// A couple saved in the account opens here, on the «Пара» tab with the bottom panel, as on the site
function SavedPair({ id }: { id: string }) {
  const { session, t, locale, invalidateAccess } = useApp();
  const { me } = useMe();
  const row = useRemote(`/readings/${id}`, isReading, { private: true });
  const data = row.data;
  const savedId = data?.id, savedOpen = data?.unlocked;
  const revoked = useRef<number | null>(null);
  useEffect(() => {
    if (savedId && savedOpen === false && revoked.current !== savedId) { revoked.current = savedId; invalidateAccess(savedId); }
    else if (savedId && savedOpen) revoked.current = null;
  }, [savedId, savedOpen, invalidateAccess]);
  const view = data?.product === 'pair' ? pairView(data.inputs, locale, { title: data.title, renamed: data.renamed, me: me?.birth }) : null;
  return <ReaderPage reveal tab contentsTitle={t('Разбор пары', 'Couple reading')} readerKey={`saved-pair:${id}:${session?.user.id ?? 'guest'}`}>
    <ResultHeading luxury title={view?.title ?? data?.title ?? t('Разбор пары', 'Couple reading')} eyebrow={t('Отношения и общие задачи', 'Relationships & shared purpose')}
      editLabel={t('Другие даты', 'Other dates')} onEdit={() => router.setParams({ id: undefined })} />
    {!session ? <AppLink testID="reading-auth" href={authHref('login', `/reading/${id}`)} label={t('Войти', 'Sign in')} /> : <><RemoteStatus {...row} />
      {data && view && <PairReading dates={view.dates} firstName={view.names.a} partnerName={view.names.b} id={data.id} unlocked={!!data.unlocked} until={data.access_until} />}
    </>}
  </ReaderPage>;
}

function CompatibilityScreen({ initial, autoSave }: { initial: { a: string; b: string } | null; autoSave: boolean }) {
  const { locale, t, session } = useApp();
  const { me } = useMe();
  const [a, setA] = useState(initial?.a ?? me?.birth ?? ''), [b, setB] = useState(initial?.b ?? '');
  const [chosen, setChosen] = useState<{ a: string; b: string; name?: string; first?: string; sample?: boolean } | null>(initial);
  // as on the site: names are optional and folded away until asked for
  const [names, setNames] = useState<{ open: boolean; a: string; b: string }>({ open: false, a: '', b: '' });
  const [errors, setErrors] = useState<{ a?: string; b?: string }>({});
  const { list: close } = useClose(me?.birth);
  useFocusEffect(useCallback(() => {
    if (!chosen) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setChosen(null); return true; });
    return () => back.remove();
  }, [chosen]));
  if (chosen) return <ReaderPage reveal tab contentsTitle={t('Разбор пары', 'Couple reading')} readerKey={`pair:${chosen.a}:${chosen.b}:${session?.user.id ?? 'guest'}`}>
    <ResultHeading luxury title={chosen.sample ? DP.example[locale] : t('Ваша матрица пары', 'Your couple’s chart')} eyebrow={t('Отношения и общие задачи', 'Relationships & shared purpose')}
      editLabel={t('Изменить даты', 'Edit dates')} onEdit={() => setChosen(null)} />
    <PairReading dates={{ a: chosen.a, b: chosen.b }} sample={chosen.sample} autoSave={autoSave && chosen.a === initial?.a && chosen.b === initial?.b} partnerName={chosen.sample ? undefined : chosen.name ?? closeName(close, chosen.b)} firstName={chosen.sample ? undefined : chosen.first} />
  </ReaderPage>;
  return <Page tab><TabHeading luxury title={t('Пара', 'Pair')} eyebrow={t('Матрица отношений', 'Your relationship chart')} />
    <NightSurface>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={s.cards}>
        <View style={[s.card, { transform: [{ rotate: '-8deg' }, { translateX: 10 }] }]}><ArcanumImage n={6} width={CARD.m} decorative /></View>
        <View style={[s.card, { transform: [{ rotate: '8deg' }, { translateX: -10 }, { translateY: 6 }] }]}><ArcanumImage n={14} width={CARD.m} decorative /></View>
      </View>
      <GoldText light style={s.title}>{t('Две даты — одна история', 'Two dates, one story')}</GoldText>
      <Ornament light />
    </NightSurface>
    <LuxCard style={{ gap: 20, padding: 22 }}>
      <View style={s.partner}>
        <GoldText accessibilityRole="text" style={s.numeral}>I</GoldText>
        <Text style={s.label}>{DP.first[locale]}</Text>
      </View>
      <DateFields prefix="partner-a" value={a} onChange={value => { setA(value); setErrors({}); }} />
      {!!errors.a && <Text testID="partner-a-error" accessibilityRole="alert" style={styles.error}>{errors.a}</Text>}
      {names.open && <Field testID="partner-a-name" label={`${DP.name[locale]} · ${DP.optional[locale]}`} value={names.a} maxLength={60}
        onChangeText={a => setNames(n => ({ ...n, a }))} />}
      <View style={s.partner}>
        <GoldText accessibilityRole="text" style={s.numeral}>II</GoldText>
        <Text style={s.label}>{DP.second[locale]}</Text>
      </View>
      {!!close.length && <View style={s.pills}>
        {close.map(person => {
          const active = isoDate(b) === person.birth;
          return <Pressable key={person.id} testID={`partner-b-close-${person.id}`} accessibilityRole="button" accessibilityState={{ selected: active }}
            onPress={() => { void Haptics.selectionAsync().catch(() => {}); Keyboard.dismiss(); setB(person.birth); if (!/^\d/.test(person.name)) setNames(n => ({ ...n, b: person.name })); }}
            style={({ pressed }) => [s.pill, active && s.pillActive, pressed && { opacity: 0.7 }]}>
            <Text numberOfLines={1} style={[s.pillText, active && { color: lux.cream }]}>{person.name}</Text>
          </Pressable>;
        })}
      </View>}
      <DateFields prefix="partner-b" value={b} onChange={value => { setB(value); setErrors({}); }} />
      {!!errors.b && <Text testID="partner-b-error" accessibilityRole="alert" style={styles.error}>{errors.b}</Text>}
      {names.open ? <Field testID="partner-b-name" label={`${DP.name[locale]} · ${DP.optional[locale]}`} value={names.b} maxLength={60}
        onChangeText={b => setNames(n => ({ ...n, b }))} />
        : <TextLink testID="pair-add-names" title={`+ ${DP.addNames[locale]}`} onPress={() => setNames(n => ({ ...n, open: true }))} />}
      <LuxButton testID="calculate-pair" title={DP.submit[locale]} onPress={() => {
        const checkA = birthCheck(a, locale), checkB = birthCheck(b, locale);
        if (!('iso' in checkA) || !('iso' in checkB)) {
          setErrors({ a: 'iso' in checkA ? undefined : checkA.message, b: 'iso' in checkB ? undefined : checkB.message });
          return;
        }
        const dates = { a: checkA.iso, b: checkB.iso }; computePair(dates.a, dates.b, locale); Keyboard.dismiss();
        setChosen({ ...dates, name: names.b.trim() || closeName(close, dates.b), first: names.a.trim() || undefined });
      }} />
    </LuxCard>
    <TextLink testID="pair-sample" title={t('Посмотреть пример пары →', 'See a sample couple →')} onPress={() => setChosen({ ...SAMPLE, sample: true })} />
    <View accessible={false} style={{ height: 28 }} />
  </Page>;
}

const s = themed(() => StyleSheet.create({
  cards: { flexDirection: 'row', justifyContent: 'center', paddingTop: 4 },
  card: { borderRadius: 5, boxShadow: c('0 0 22px #efd39a55, 0 12px 18px -10px #00000090, 0 0 0 1px #d6bb7e') },
  title: { fontSize: 30, lineHeight: 36, textAlign: 'center' },
  partner: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  numeral: { fontSize: 34, lineHeight: 40, minWidth: 34 },
  label: { flex: 1, fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 22, lineHeight: 27, color: lux.ink },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: -8 },
  pill: { minHeight: 40, maxWidth: 240, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: lux.line, justifyContent: 'center', backgroundColor: c('#fffdf6') },
  pillActive: { backgroundColor: lux.night, borderColor: lux.night },
  pillText: { fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 18, color: lux.ink },
}));
