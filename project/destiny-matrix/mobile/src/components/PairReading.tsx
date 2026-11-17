import { useEffect, useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View, Text } from 'react-native';
import { DP } from '@/lib/i18n/dict/pair';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { computePair, pointsOf } from '@/lib/pair/engine';
import { businessMatrix, businessPoints, BUSINESS_SPHERES, BUSINESS_FREE, businessUnitKey, businessUnitKeys } from '@/lib/pair/business';
import { blocks, characters, sphereCards, visible, unitKeys, FREE, SUMMARY, type PairUnit, type Sphere, type SphereId } from '@/lib/pair/spheres';
import { forLocale as arcanaForLocale } from '@/lib/arcana';
import type { PairResult } from '@/lib/pair/engine';
import { pairChakraMap, pairChakraReading, pairChakraKeys } from '@/lib/pair/chakraReading';
import { useApp } from '../state/AppState';
import { useBilling } from '../state/Billing';
import { useRemote } from '../state/useRemote';
import { useProductAccess } from '../state/useProductAccess';
import { isReading, isReadingList } from '../native/contracts';
import { record } from '../native/http';
import { authHref } from '../native/authReturn';
import { AppLink } from './AppLink';
import { MatrixMap } from './MatrixMap';
import { ChartCover } from './ChartCover';
import { CorpusParagraph, Longform } from './ReadingSections';
import { ReadingActions } from './ReadingActions';
import { Action, Body, Card, Field, Heading, RemoteStatus, RichText, colors, fonts, styles } from './ui';
import { TextLink } from './today/parts';
import { Icon } from './BrandArt';
import { ArcanumImage } from './ArcanumImage';
import { GoldText, LuxCard, Ornament, Reveal, TarotCard, lux } from './lux';
import { ReaderAnchor, ReaderContentsButton, ReaderSectionEnd, useReaderSections } from './ReaderNavigation';
import { c, themed } from '../theme/scheme';
import { CARD } from './cardSize';

export const isUnits = (v: unknown): v is { units: Record<string, PairUnit | null> } => record(v) && record(v.units) && Object.values(v.units).every(x => x === null || record(x) && typeof x.unit === 'string' &&
  (x.text === undefined || x.text === null || typeof x.text === 'string' || Array.isArray(x.text) && x.text.every(t => typeof t === 'string')));
function Unit({ unit }: { unit: PairUnit | null | undefined }) {
  if (!unit) return null;
  return <View style={{ gap: 10 }}>{unit.title && <Heading>{unit.title}</Heading>}
    {unit.meaning && <RichText text={unit.meaning} />}
    {(typeof unit.text === 'string' ? [unit.text] : unit.text ?? []).map((p, i) => <RichText key={i} text={p} />)}
    {unit.captions && Object.entries(unit.captions).map(([key, text]) => <Body key={key} muted>{text}</Body>)}
    {unit.report?.map((p, i) => <CorpusParagraph key={i} paragraph={p} />)}
    {unit.article && <AppLink href={unit.article} label={unit.title ?? unit.article} />}
  </View>;
}
function SphereCard({ title, lead, numbers, locked, cards, children, sectionKey, open: controlledOpen, onOpenChange, footer }: {
  title: string; lead: string; numbers: string; locked: boolean; children: React.ReactNode;
  // a closed sphere still shows its cards with their roles, as on the site
  cards?: { n: number; role: string }[];
  sectionKey: string; open?: boolean; onOpenChange?: (open: boolean) => void; footer?: React.ReactNode;
}) {
  const { t, locale } = useApp(); const [localOpen, setLocalOpen] = useState(false); const { canBuy: canPurchase } = useBilling();
  const [rowWidth, setRowWidth] = useState(0);
  const open = controlledOpen ?? localOpen;
  const arcana = (numbers.match(/\d+/g) ?? []).map(Number).filter(n => n > 0 && n <= 22).slice(0, 3);
  return <Reveal><LuxCard>
    <Pressable testID={`section-${sectionKey}`} accessibilityRole="button" accessibilityState={{ expanded: open }}
      onPress={() => {
        if (controlledOpen === undefined) setLocalOpen(!open);
        onOpenChange?.(!open);
      }} style={{ minHeight: 44, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <View style={{ flex: 1, gap: 5 }}>
        <GoldText style={{ fontSize: 28, lineHeight: 34 }}>{title}</GoldText>
        {!!numbers && <Body muted>{numbers}</Body>}
        {locked && <Text style={[styles.eyebrow, { color: colors.gold, fontSize: 9 }]}>{t('Полный разбор', 'Full reading')}</Text>}
      </View>
      <Icon name={locked ? 'lock' : 'arrow'} size={18} color={colors.gold} />
    </Pressable>
    <Ornament />
    {open && <>
      {locked && !!cards?.length ? <View style={{ gap: 10 }}>{cards.map((card, i) => <View key={i} testID="locked-sphere-card" style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <ArcanumImage n={card.n} width={CARD.s} decorative />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.eyebrow, { color: colors.gold }]}>{card.role}</Text>
          <Text style={{ fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 18, lineHeight: 23, color: lux.ink }}>{`${card.n} · ${arcanaForLocale(locale).arcanumTitle(card.n)}`}</Text>
        </View>
      </View>)}</View> : arcana.length > 0 && <View onLayout={event => setRowWidth(event.nativeEvent.layout.width)}
        style={{ flexDirection: 'row', gap: 12, justifyContent: 'center', marginVertical: 8 }}>
        {rowWidth > 0 && arcana.map((n, i) => <TarotCard key={i} n={n} shine={false}
          width={Math.min(CARD.m, Math.floor((rowWidth - 12 * (arcana.length - 1)) / arcana.length))} />)}
      </View>}
      {!!lead && <Body>{lead}</Body>}
      {locked ? <Body muted>{(canPurchase ? DP.lockedText : DP.lockedInFull)[locale]}</Body> : children}
      {footer}
    </>}
  </LuxCard></Reveal>;
}

type Points = ReturnType<typeof computePair>['a'];
const MERGE_KEYS = ['E', 'A', 'B', 'D', 'N', 'M'] as const;

export function PairSum({ a, b, dates, names }: { a: Points; b: Points; dates: { a: string; b: string }; names?: { a?: string; b?: string } }) {
  const { locale } = useApp();
  const birth = matrixForLocale(locale).birthLabel;
  const side = (points: Points, name: string, date: string) => <View style={m.side}>
    <View pointerEvents="none" style={{ width: '100%' }}><MatrixMap points={points} miniature luxury variant="pair" /></View>
    <Text style={m.name}>{name}</Text>
    <Text style={m.date}>{date}</Text>
  </View>;
  return <View testID="pair-sum"><LuxCard style={{ gap: 6, paddingHorizontal: 12 }}>
    <Text style={m.kicker}>{DP.mergeTitle[locale]}</Text>
    <View style={m.row}>
      {side(a, names?.a || DP.partnerA[locale], birth(dates.a))}
      <GoldText accessibilityRole="text" style={m.op}>+</GoldText>
      {side(b, names?.b || DP.partnerB[locale], birth(dates.b))}
    </View>
    <GoldText accessibilityRole="text" style={m.equals}>=</GoldText>
  </LuxCard></View>;
}

export function PairSumTable({ a, b, p }: { a: Points; b: Points; p: Points }) {
  const { locale } = useApp();
  return <View testID="pair-sum-table" style={m.table}>
    {MERGE_KEYS.map(key => {
      const raw = a[key] + b[key];
      return <View key={key} style={m.tableRow}>
        <Text style={m.cell}>{DP.merge[key][locale]}</Text>
        <Text style={m.sum}>{`${a[key]} + ${b[key]} = ${raw}${raw > 22 ? ` → ${p[key]}` : ''}`}</Text>
        <View style={m.bubble}><Text style={m.bubbleText}>{p[key]}</Text></View>
      </View>;
    })}
  </View>;
}

const m = themed(() => StyleSheet.create({
  kicker: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: 2.2, textTransform: 'uppercase', color: lux.gold, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  side: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2 },
  name: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 18, lineHeight: 22, color: lux.ink, textAlign: 'center' },
  date: { fontFamily: fonts.body, fontSize: 11, lineHeight: 16, color: lux.muted, textAlign: 'center' },
  op: { fontSize: 36, lineHeight: 42, textAlign: 'center' },
  equals: { fontSize: 40, lineHeight: 44, textAlign: 'center' },
  table: { gap: 2 },
  tableRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, borderBottomWidth: 1, borderBottomColor: c('#e6d7b8') },
  cell: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: lux.ink },
  sum: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: lux.muted, fontVariant: ['tabular-nums'] },
  bubble: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: lux.night,
    borderWidth: 1, borderColor: c('#c8ac70') },
  bubbleText: { fontFamily: fonts.bold, fontSize: 14, color: lux.goldLight },
}));

export function PairReading({ dates, partnerName, firstName, sample = false, id, unlocked: savedUnlocked = false, until: savedUntil = null, autoSave = false }: {
  dates: { a: string; b: string }; partnerName?: string; firstName?: string; sample?: boolean; id?: number; unlocked?: boolean; until?: string | null;
  // came back from «Войти и сохранить пару»: the sign-in promised the save, so it happens at once
  autoSave?: boolean;
}) {
  const { locale, api, session, t } = useApp();
  const billing = useBilling();
  const rights = useProductAccess('pair');
  const unlocked = savedUnlocked || rights.unlimited;
  const until = savedUnlocked ? savedUntil : rights.until;
  const [title, setTitle] = useState('');
  // the couple is already in the account: open it there instead of saving it twice, as the site does
  const saved = useRemote(session && !session.deletion && !id && !sample ? '/readings' : null, isReadingList, { private: true });
  const known = saved.data?.items?.find(row => {
    const a = (row.inputs.a as { birth?: string } | undefined)?.birth, b = (row.inputs.b as { birth?: string } | undefined)?.birth;
    return row.product === 'pair' && ((a === dates.a && b === dates.b) || (a === dates.b && b === dates.a));
  });
  const save = async () => {
    const row = await api('/readings', isReading, { method: 'POST', body: { product: 'pair', inputs: { a: firstName ? { birth: dates.a, name: firstName } : { birth: dates.a }, b: partnerName ? { birth: dates.b, name: partnerName } : { birth: dates.b } }, title } });
    router.navigate({ pathname: '/compatibility', params: { id: String(row.id) } });
  };
  const saving = useRef(false);
  const [autoError, setAutoError] = useState('');
  useEffect(() => {
    if (!autoSave || sample || id || !session || saved.loading || known || saving.current) return;
    saving.current = true;
    // one attempt: a refusal (no free place) is shown, as after «Сохранить в кабинет»
    save().catch(e => { router.setParams({ save: undefined }); setAutoError(e instanceof Error ? e.message : String(e)); });
  }, [autoSave, sample, id, session, saved.loading, known]); // eslint-disable-line react-hooks/exhaustive-deps
  const result = useMemo(() => computePair(dates.a, dates.b, locale), [dates.a, dates.b, locale]);
  const spheres = visible(result.a, result.b);
  const business = useMemo(() => businessMatrix(dates.a, dates.b, locale), [dates.a, dates.b, locale]);
  const bp = businessPoints(business);
  const query = new URLSearchParams(Object.fromEntries(['A', 'B', 'E', 'M', 'N', 'D', 'spiritual'].map(k => [k, String(result.p[k as keyof typeof result.p])])));
  query.set('base', String(bp.base)); query.set('plus', String(bp.plus));
  const allKeys = [...spheres.flatMap(s => unitKeys(s, result.a, result.b, result.p)), ...businessUnitKeys(bp), ...pairChakraKeys(locale, dates)];
  const units = useRemote(id && unlocked ? `/pair/reading-units?id=${id}` : rights.unlimited ? `/pair/units?keys=${encodeURIComponent(allKeys.join(','))}` : `/pair/preview?${query}`, isUnits, {
    private: unlocked, grant: () => unlocked && session ? { userId: session.user.id, until, readingId: id } : undefined,
  });
  const chakraReading = useMemo(() => {
    if (!unlocked || !units.data) return null;
    try { return pairChakraReading(locale, dates, units.data.units); } catch { return null; }
  }, [unlocked, units.data, locale, dates]);
  const positions = (numbers: number[]) => numbers.map(arcanum => ({ arcanum }));
  const chakraTotals = pairChakraMap(locale, dates).totals;
  const reader = useReaderSections([
    ...spheres.map(s => ({ key: `pair-${s.id}`, title: DP.sphere[s.id].title[locale], locked: !unlocked && !FREE.includes(s.id),
      positions: positions(s.id === 'characters' ? characters(result.a, result.b).map(item => item.card)
        : (s.cards ?? []).map(([key]) => result.p[key])),
    })),
    { key: 'pair-merge', title: DP.mergeTitle[locale], positions: positions([result.a.E, result.b.E]) },
    { key: 'pair-chakras', title: DP.chakras.title[locale], locked: !unlocked,
      positions: positions([chakraTotals.physics, chakraTotals.energy, chakraTotals.emotions]) },
    { key: 'business-map', title: DP.business.title[locale], positions: positions([pointsOf(business).E]) },
    ...BUSINESS_SPHERES.map(s => ({ key: `business-${s.id}`, title: DP.business.sphere[s.id].title[locale], locked: !unlocked && !(BUSINESS_FREE as readonly string[]).includes(s.id),
      positions: positions(s.points.map(point => bp[point])),
    })),
  ], JSON.stringify([session?.user.id ?? null, id, dates.a, dates.b, unlocked]), !rights.loading && !units.loading);
  const navigation = (key: string) => ({ sectionKey: key, open: reader ? reader.openKey === key : undefined,
    onOpenChange: (open: boolean) => reader?.toggle(key, open), footer: <ReaderSectionEnd sectionKey={key} /> });
  return <>
    <PairSum a={result.a} b={result.b} dates={dates} names={{ a: firstName, b: partnerName }} />
    <ChartCover luxury showDetails title={DP.mapTitle[locale]} dates={[matrixForLocale(locale).birthLabel(dates.a), matrixForLocale(locale).birthLabel(dates.b)]}
      points={result.p} variant="pair" />
    <RemoteStatus {...units} />
    {sample ? null : id ? <ReadingActions id={id} unlocked={unlocked} until={until} /> : known ? <View testID="pair-saved"><Card>
      <Body>{known.title || DP.savedAlready[locale]}</Body>
      <TextLink testID="pair-saved-open" title={DP.openSaved[locale]} onPress={() => router.navigate({ pathname: '/compatibility', params: { id: String(known.id) } })} /></Card></View> : session ? <Card>
      {!!autoError && <Text testID="save-pair-error" accessibilityRole="alert" style={styles.error}>{autoError}</Text>}
      <Field label={t('Подпись пары (необязательно)', 'Couple label (optional)')} value={title} onChangeText={setTitle} maxLength={200} />
      <Action testID="save-pair" title={DP.saveToAccount[locale]} onPress={save} /></Card> : <AppLink testID="save-pair-auth" href={authHref('login', `/compatibility?${new URLSearchParams({ ...dates, save: '1' })}`)} label={t('Войти и сохранить пару', 'Sign in to save this couple')} />}
    <PairSummary result={result} units={units.data?.units} unlocked={unlocked} />
    <GoldText style={{ fontSize: 34, lineHeight: 40 }}>{DP.readingTitle[locale]}</GoldText>
    <Ornament />
    <ReaderContentsButton />
    {!sample && billing.canBuy && !unlocked && <AppLink href={`/purchase?product=pair&${id ? `id=${id}` : `a=${dates.a}&b=${dates.b}`}`} label={DP.openFull[locale]} />}
    {spheres.map(s => <ReaderAnchor key={s.id} sectionKey={`pair-${s.id}`}><SphereCard {...navigation(`pair-${s.id}`)} title={DP.sphere[s.id].title[locale]} lead={DP.sphere[s.id].lead[locale]}
      numbers={s.nums?.(result.p) ?? ''} locked={!unlocked && !FREE.includes(s.id)}
      cards={sphereCards(s, result.a, result.b, result.p).map(card => ({ n: card.n, role: DP.role[card.role][locale] }))}>
      {unitKeys(s, result.a, result.b, result.p).map(key => <Unit key={key} unit={units.data?.units[key]} />)}
    </SphereCard></ReaderAnchor>)}
    <ReaderAnchor sectionKey="pair-merge"><SphereCard {...navigation('pair-merge')} title={DP.mergeTitle[locale]} lead={DP.mergeLead[locale]} numbers="" locked={false}>
      <PairSumTable a={result.a} b={result.b} p={result.p} />
    </SphereCard></ReaderAnchor>
    <ReaderAnchor sectionKey="pair-chakras"><SphereCard {...navigation('pair-chakras')} title={DP.chakras.title[locale]} lead="" numbers="" locked={!unlocked}>
      {chakraReading ? <Longform value={chakraReading} /> : <View style={{ gap: 6 }}>
        <Text style={[styles.eyebrow, { color: colors.gold }]}>{t('Физика / энергия / эмоции', 'Physics / energy / emotions')}</Text>
        {pairChakraMap(locale, dates).rows.map(row => <Text key={row.key} testID="locked-pair-chakra" style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: lux.ink }}>
          {`${row.title}: ${row.physics} / ${row.energy} / ${row.emotions}`}</Text>)}
        <Body muted>{t('Разбор чакр пары входит в полный разбор.', 'The chakra reading is included in the full couple reading.')}</Body>
      </View>}
    </SphereCard></ReaderAnchor>
    <ReaderAnchor sectionKey="business-map"><SphereCard {...navigation('business-map')} title={DP.business.title[locale]} lead={DP.business.lead[locale]} numbers="" locked={false}>
      <MatrixMap points={pointsOf(business)} />
    </SphereCard></ReaderAnchor>
    {BUSINESS_SPHERES.map(s => <ReaderAnchor key={s.id} sectionKey={`business-${s.id}`}><SphereCard {...navigation(`business-${s.id}`)} title={DP.business.sphere[s.id].title[locale]} lead={DP.business.sphere[s.id].lead[locale]}
      numbers={s.points.map(p => bp[p]).join(' · ')} locked={!unlocked && !(BUSINESS_FREE as readonly string[]).includes(s.id)}>
      {s.points.map(p => <Unit key={p} unit={units.data?.units[businessUnitKey(p, bp[p])]} />)}
    </SphereCard></ReaderAnchor>)}
  </>;
}

// «Главное о вашей паре» as on the site: the main line of five spheres, the locked ones named only.
function PairSummary({ result, units, unlocked }: { result: PairResult; units?: Record<string, PairUnit | null>; unlocked: boolean }) {
  const { locale } = useApp();
  const catalog = arcanaForLocale(locale);
  const all = visible(result.a, result.b);
  const open = (id: SphereId) => unlocked || FREE.includes(id);
  const rows = SUMMARY.map(id => all.find(sphere => sphere.id === id)).filter((sphere): sphere is Sphere => !!sphere).map(sphere => {
    const unit = unitKeys(sphere, result.a, result.b, result.p).map(key => units?.[key]).find(Boolean);
    const cards = [...new Set(sphere.kind === 'cards' ? sphere.cards!.map(([key]) => result.p[key])
      : blocks(sphere, result.a, result.b, result.p).map(block => block.card))];
    return { sphere, text: unit?.meaning ?? null, cards };
  }).filter(row => row.text || !open(row.sphere.id));
  if (!rows.length) return null;
  return <View testID="pair-summary"><LuxCard style={{ gap: 14 }}>
    <GoldText style={{ fontSize: 26, lineHeight: 31 }}>{DP.summaryTitle[locale]}</GoldText>
    {rows.map(({ sphere, text, cards }) => <View key={sphere.id} testID={`pair-summary-${sphere.id}`} style={{ gap: 4 }}>
      <Text style={summary.label}>{DP.summary[sphere.id as keyof typeof DP.summary][locale]}</Text>
      <Text style={summary.cards}>{cards.map(n => `${n} · ${catalog.arcanumTitle(n)}`).join(', ')}</Text>
      {open(sphere.id) ? <Text style={summary.text}>{text}</Text>
        : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="lock" size={13} color={lux.muted} />
          <Text style={summary.locked}>{DP.inFull[locale]}</Text></View>}
    </View>)}
  </LuxCard></View>;
}

const summary = themed(() => StyleSheet.create({
  label: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: lux.goldDark },
  cards: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: lux.ink },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: lux.ink },
  locked: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: lux.muted },
}));
