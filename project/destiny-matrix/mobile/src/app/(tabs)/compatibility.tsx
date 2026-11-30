import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { computePair } from '@/lib/pair/engine';
import { PAIR_NAME_MAX } from '@/lib/pair/inputs';
import { DP } from '@/lib/i18n/dict/pair';
import { useChosenPair, useMe } from '../../state/Me';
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
import { ReaderPage } from '../../components/ReaderNavigation';
import { useClose, type Close } from '../../components/today/close';
import { TextLink } from '../../components/today/parts';
import { c, themed } from '../../theme/scheme';
import { CARD } from '../../components/cardSize';
import { useRemote } from '../../state/useRemote';
import { isReading } from '../../native/contracts';
import { pairNames, pairView } from '@/lib/pair/view';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { Reveal } from '../../components/lux';
import { authHref } from '../../native/authReturn';
import { AppLink, LinkButton } from '../../components/AppLink';
import { pairShown, useShownOnTab } from '../../state/shownOnTab';

function linkedDates(a?: string, b?: string) {
  if (typeof a !== 'string' || typeof b !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return null;
  try { computePair(a, b, 'ru'); return { a, b }; } catch { return null; }
}
// the name of someone close goes into the saved couple, or the account shows only a date
function closeName(close: Close[], birth: string) {
  const person = close.find(item => !item.saved && item.birth === birth);
  return person && !/^\d/.test(person.name) ? person.name : undefined;
}
// as the personal matrix: the big title, the dates under it and «Изменить» beside them
function PairHeading({ title, dates, onEdit }: { title: string; dates?: { a: string; b: string }; onEdit: () => void }) {
  const { locale, t } = useApp();
  const birth = matrixForLocale(locale).birthLabel;
  return <Reveal><View testID="calculation-result" style={{ gap: 3 }}>
    <TabHeading title={title} luxury />
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <Text style={s.dates}>{dates ? `${birth(dates.a)} · ${birth(dates.b)}` : ''}</Text>
      <LinkButton testID="edit-calculation" label={t('Изменить', 'Edit')} onPress={onEdit} />
    </View>
  </View></Reveal>;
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
  useShownOnTab('pair', session && data && view ? pairShown(view.dates.a, view.dates.b, view.names.a, view.names.b) : null);
  return <ReaderPage reveal tab contentsTitle={t('Разбор пары', 'Couple reading')} readerKey={`saved-pair:${id}:${session?.user.id ?? 'guest'}`}>
    <PairHeading title={t('Матрица отношений', 'Relationship matrix')} dates={view?.dates} onEdit={() => router.setParams({ id: undefined })} />
    {!session ? <AppLink testID="reading-auth" href={authHref('login', `/reading/${id}`)} label={t('Войти', 'Sign in')} /> : <><RemoteStatus {...row} />
      {data && view && <PairReading dates={view.dates} firstName={view.names.a} partnerName={view.names.b} id={data.id} unlocked={!!data.unlocked} until={data.access_until} />}
    </>}
  </ReaderPage>;
}

function CompatibilityScreen({ initial, autoSave }: { initial: { a: string; b: string } | null; autoSave: boolean }) {
  const { locale, t, session } = useApp();
  const { me } = useMe();
  const [a, setA] = useState(initial?.a ?? me?.birth ?? ''), [b, setB] = useState(initial?.b ?? '');
  const { pair: stored, savePair } = useChosenPair();
  // undefined follows the couple chosen for the account (site and app alike), null is the form, a value is shown here
  const [local, setLocal] = useState<{ a: string; b: string; name?: string; first?: string; sample?: boolean } | null | undefined>(initial ?? undefined);
  const chosen: { a: string; b: string; name?: string; first?: string; sample?: boolean } | null = local === undefined ? stored : local;
  // a link that names a couple makes it the chosen one
  useEffect(() => { if (initial) void savePair(initial); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = () => { if (chosen && !chosen.sample) { setA(chosen.a); setB(chosen.b); } setLocal(null); };
  // as on the site: names are optional and folded away until asked for
  const [names, setNames] = useState<{ open: boolean; a: string; b: string }>({ open: false, a: '', b: '' });
  const [errors, setErrors] = useState<{ a?: string; b?: string }>({});
  const { list: close } = useClose(me?.birth);
  useFocusEffect(useCallback(() => {
    if (!chosen) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setLocal(null); return true; });
    return () => back.remove();
  }, [chosen]));
  const partnerName = chosen && !chosen.sample ? chosen.name ?? closeName(close, chosen.b) : undefined;
  // called as the saved couple is everywhere (pairNames): «Вы» for one's own date. The same labels let the cabinet open
  // this couple by going back to the tab instead of rebuilding it (300 ms frames); the names saved stay the typed ones.
  const labels = chosen && !chosen.sample ? pairNames({ birth: chosen.a, name: chosen.first }, { birth: chosen.b, name: partnerName }, locale, { me: me?.birth }) : undefined;
  useShownOnTab('pair', chosen && labels ? pairShown(chosen.a, chosen.b, labels.a, labels.b) : null);
  if (chosen) return <ReaderPage reveal tab contentsTitle={t('Разбор пары', 'Couple reading')} readerKey={`pair:${chosen.a}:${chosen.b}:${session?.user.id ?? 'guest'}`}>
    <PairHeading title={chosen.sample ? DP.example[locale] : t('Матрица отношений', 'Relationship matrix')} dates={chosen} onEdit={edit} />
    <PairReading dates={{ a: chosen.a, b: chosen.b }} sample={chosen.sample} autoSave={autoSave && chosen.a === initial?.a && chosen.b === initial?.b} partnerName={labels?.b} firstName={labels?.a} saveNames={{ a: chosen.first, b: partnerName }} />
  </ReaderPage>;
  return <Page tab><TabHeading luxury title={t('Матрица отношений', 'Relationship matrix')} />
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
      {names.open && <Field testID="partner-a-name" label={`${DP.name[locale]} · ${DP.optional[locale]}`} value={names.a} maxLength={PAIR_NAME_MAX}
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
      {names.open ? <Field testID="partner-b-name" label={`${DP.name[locale]} · ${DP.optional[locale]}`} value={names.b} maxLength={PAIR_NAME_MAX}
        onChangeText={b => setNames(n => ({ ...n, b }))} />
        : <TextLink testID="pair-add-names" title={`+ ${DP.addNames[locale]}`} onPress={() => setNames(n => ({ ...n, open: true }))} />}
      <LuxButton testID="calculate-pair" title={DP.submit[locale]} onPress={() => {
        const checkA = birthCheck(a, locale), checkB = birthCheck(b, locale);
        if (!('iso' in checkA) || !('iso' in checkB)) {
          setErrors({ a: 'iso' in checkA ? undefined : checkA.message, b: 'iso' in checkB ? undefined : checkB.message });
          return;
        }
        const dates = { a: checkA.iso, b: checkB.iso }; computePair(dates.a, dates.b, locale); Keyboard.dismiss();
        const next = { ...dates, name: names.b.trim() || closeName(close, dates.b), first: names.a.trim() || undefined };
        setLocal(next); void savePair(next);
      }} />
    </LuxCard>
    <TextLink testID="pair-sample" title={t('Посмотреть пример пары →', 'See a sample couple →')} onPress={() => setLocal({ ...SAMPLE, sample: true })} />
    <View accessible={false} style={{ height: 28 }} />
  </Page>;
}

const s = themed(() => StyleSheet.create({
  dates: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 22, color: lux.muted },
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
