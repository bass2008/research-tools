import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, View, Text } from 'react-native';
import { DP } from '@/lib/i18n/dict/pair';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { computePair, pointsOf } from '@/lib/pair/engine';
import { pairInputs, pairNamesKey, type PairPartner } from '@/lib/pair/inputs';
import { businessMatrix, businessPoints, BUSINESS_SPHERES, BUSINESS_FREE, businessUnitKey, businessUnitKeys } from '@/lib/pair/business';
import { blocks, characters, singleCard, sphereCards, visible, unitKeys, FREE, SUMMARY, type OwnPart, type PairUnit, type RoleBlock, type RoleId, type Sphere, type SphereId } from '@/lib/pair/spheres';
import { arrivalKey, arrivals, brings, energyKey, extraCards, extraKeys, pairEnergies, partLines, yearKeys, yearRows, EXTRAS, type ExtraId, type PartLabel, type YearWho } from '@/lib/pair/extras';
import { D } from '@/lib/i18n';
import { forLocale as arcanaForLocale } from '@/lib/arcana';
import type { PairResult, PointKey } from '@/lib/pair/engine';
import { pairChakraMap, pairChakraReading, pairChakraKeys } from '@/lib/pair/chakraReading';
import { useApp } from '../state/AppState';
import { useBilling } from '../state/Billing';
import { useRemote } from '../state/useRemote';
import { useProductAccess } from '../state/useProductAccess';
import { isReading, isReadingList } from '../native/contracts';
import { record } from '../native/http';
import { AppLink, useNavigate } from './AppLink';
import { MatrixMap } from './MatrixMap';
import { ChartCover } from './ChartCover';
import { CorpusParagraph, LabeledParts, Longform, RoleCard, RoleParts } from './ReadingSections';
import { ReadingActions } from './ReadingActions';
import { Action, Body, Heading, RemoteStatus, RichText, colors, fonts, styles } from './ui';
import { Icon } from './BrandArt';
import { ArcanumImage } from './ArcanumImage';
import { GoldText, LuxCard, NightSurface, Ornament, lux } from './lux';
import { ChapterContents } from './ChapterContents';
import { SaveCard } from './SaveMatrix';
import { ReadingPlinth } from './ReadingPlinth';
import { ChapterPager } from './ChapterReader';
import { NyCap, NyCorners, NyCornersSpacer, NySaleLine, useNyTree } from './NewYear';
import { ArcanumCards } from './ArcanumCards';
import { useReadingProgress } from '../state/useReadingProgress';
import { c, themed } from '../theme/scheme';
import { CARD } from './cardSize';
import { openTab } from '../native/tabs';
import { useWhyRender } from '../perf/PerformanceLogger';

export const isUnits = (v: unknown): v is { units: Record<string, PairUnit | null> } => record(v) && record(v.units) && Object.values(v.units).every(x => x === null || record(x) && typeof x.unit === 'string' &&
  (x.text === undefined || x.text === null || typeof x.text === 'string' || Array.isArray(x.text) && x.text.every(t => typeof t === 'string')));
// what each partner brings to a card of the couple, under its block
type BringsCtx = { a: Points; b: Points; units?: Record<string, PairUnit | null>; names: { a: string; b: string } };
function Unit({ unit, ctx }: { unit: PairUnit | null | undefined; ctx?: BringsCtx }) {
  if (!unit) return null;
  return <View style={{ gap: 10 }}>{unit.title && <Heading>{unit.title}</Heading>}
    {unit.meaning && <RichText text={unit.meaning} />}
    {(typeof unit.text === 'string' ? [unit.text] : unit.text ?? []).map((p, i) => <RichText key={i} text={p} />)}
    {unit.captions && Object.entries(unit.captions).map(([key, text]) => <Body key={key} muted>{text}</Body>)}
    {unit.report?.map((p, i) => <CorpusParagraph key={i} paragraph={p} />)}
    {unit.article && <AppLink href={unit.article} label={unit.title ?? unit.article} />}
    {unit.work && <WorkParts work={unit.work} />}
    {unit.parts && <WorkParts work={unit.parts} />}
    {unit.parts && ctx && singleCard(unit.unit) && <Brings role={singleCard(unit.unit)![1]} point={singleCard(unit.unit)![0]} ctx={ctx} />}
    {Array.isArray(unit.blocks) && unit.blocks.length > 0 && <PairRoles blocks={unit.blocks} ctx={ctx} />}
  </View>;
}
function WorkParts({ work }: { work: NonNullable<PairUnit['work']> }) {
  const { locale } = useApp();
  return <LabeledParts parts={[[D.sheet.strength[locale], work.strength], [D.sheet.risk[locale], work.risk], [D.sheet.action[locale], work.action]]} />;
}
function Brings({ role, point, ctx }: { role: RoleId; point: PointKey; ctx: BringsCtx }) {
  const { locale } = useApp();
  const title = arcanaForLocale(locale).arcanumTitle;
  const list = brings(role, point, ctx.a, ctx.b).flatMap(y => {
    const text = ctx.units?.[y.key]?.text;
    return typeof text === 'string' ? [{ ...y, text }] : [];
  });
  if (!list.length) return null;
  return <View testID="pair-brings" style={roles.brings}>
    <Text style={styles.label}>{DP.extra.brings[locale]}</Text>
    <LabeledParts parts={list.map(y => [`${y.who === 'both' ? DP.extra.both[locale] : ctx.names[y.who]} · ${y.n} ${title(y.n)}.`, y.text] as [string, string])} />
  </View>;
}
function PairRoles({ blocks, ctx }: { blocks: RoleBlock[]; ctx?: BringsCtx }) {
  const { locale } = useApp();
  const title = arcanaForLocale(locale).arcanumTitle;
  return <View testID="pair-roles" style={roles.list}>{blocks.map(block => <View key={block.role} testID={`pair-role-${block.role}`} style={roles.item}>
    <RoleCard label={DP.role[block.role][locale]} arcanum={block.n} title={title(block.n)} href={`/encyclopedia/compatibility/${block.n}`} />
    <Text style={roles.caption}>{block.caption}</Text>
    <RoleParts role={block} />
    {ctx && <Brings role={block.role} point={block.point} ctx={ctx} />}
  </View>)}</View>;
}
type Who = 'a' | 'b' | 'both';
// The sections past the spheres, as on the site: each partner's own tail, the energies of the pair, each partner's year.
function PairExtra({ id, result, dates, units, names }: { id: ExtraId; result: PairResult; dates: { a: string; b: string };
  units?: Record<string, PairUnit | null>; names: { a: string; b: string } }) {
  const { locale } = useApp();
  const navigate = useNavigate();
  const title = arcanaForLocale(locale).arcanumTitle;
  const who = (w: Who) => (w === 'both' ? DP.extra.both[locale] : names[w]);
  const big = (n: number, label: string, href: string) => <RoleCard label={label} arcanum={n} title={title(n)} href={href} />;
  const head = (n: number, label: string, href: string) => <Pressable accessibilityRole="link" onPress={() => void navigate(href)} style={roles.head}>
    <ArcanumImage n={n} width={CARD.s} decorative />
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[styles.eyebrow, { color: colors.gold }]}>{label}</Text>
      <Text style={roles.name}>{`${n} · ${title(n)}`}</Text>
    </View>
  </Pressable>;
  const partLabel: Record<PartLabel, string> = {
    essence: D.sheet.essence[locale], strength: D.sheet.strength[locale], partner: DP.extra.partnerLabel[locale],
    risk: D.sheet.risk[locale], action: D.sheet.action[locale], both: DP.extra.bothLabel[locale],
  };
  const parts = (part: OwnPart, kind: 'one' | 'both' | 'short') =>
    <LabeledParts parts={partLines(part, kind).map(([label, text]): [string, string] => [partLabel[label], text])} />;
  if (id === 'arrival') return <View testID="pair-arrival" style={roles.list}>{arrivals(result.a, result.b).map(x => {
    const u = units?.[arrivalKey(x.tail)];
    return <View key={x.who} style={roles.item}>
      <Text style={[styles.eyebrow, { color: colors.gold }]}>{who(x.who)}</Text>
      <Text style={roles.name}>{DP.extra.tail[locale](x.tail)}</Text>
      <ArcanumCards columns={3} cards={x.cards.map(n => ({ arcanum: n, label: title(n), href: `/encyclopedia/arcanum/${n}` }))} />
      {u?.part && <><Text style={roles.caption}>{u.part.caption}</Text>{parts(u.part, x.who === 'both' ? 'both' : 'one')}</>}
      {u?.article && <AppLink href={u.article} label={DP.extra.tailLink[locale](x.tail)} />}
    </View>;
  })}</View>;
  if (id === 'energies') return <View testID="pair-energies" style={roles.list}>{pairEnergies(result.p).map(x => {
    const u = units?.[energyKey(x.n)];
    return <View key={x.n} style={roles.item}>
      {(x.points.length > 1 ? big : head)(x.n, DP.extra.points[locale](x.points.length), `/encyclopedia/compatibility/${x.n}`)}
      <Text style={styles.label}>{x.roles.map(r => DP.role[r][locale]).join(' · ')}</Text>
      {x.points.length > 1 && u?.part ? <>
        <Text style={roles.caption}>{u.part.caption}</Text>
        <LabeledParts parts={[[D.sheet.essence[locale], u.part.essence],
          ...(u.part.repeat ? [[DP.extra.repeatLabel[locale], u.part.repeat] as [string, string]] : []),
          ...(u.part.strength ? [[D.sheet.strength[locale], u.part.strength] as [string, string]] : []),
          [D.sheet.risk[locale], u.part.risk], [D.sheet.action[locale], u.part.action]]} />
      </> : x.points.length > 1 && !!u?.meaning && <RichText text={u.meaning} />}
      {u?.article && <AppLink href={u.article} label={DP.inCompatibility[locale](title(x.n))} />}
    </View>;
  })}</View>;
  const yearLabel = (w: YearWho) => (w === 'common' ? DP.extra.commonYear[locale] : who(w));
  return <View testID="pair-year" style={roles.list}>{yearRows(dates).map(y => <View key={y.year} style={{ gap: 14 }}>
    <Heading>{DP.extra.yearHead[locale](y.year)}</Heading>
    {y.rows.map(r => {
      const u = units?.[r.key];
      return <View key={r.who} testID={`pair-year-${r.who}`} style={roles.item}>
        {big(r.n, yearLabel(r.who), `/encyclopedia/year/${r.n}`)}
        {u?.part && <><Text style={roles.caption}>{u.part.caption}</Text>
          {r.readIn ? <View testID="pair-year-same"><Body muted>{DP.extra.yearSame[locale](r.readIn.year, yearLabel(r.readIn.who))}</Body></View> : parts(u.part, r.mode)}</>}
        <AppLink href={`/encyclopedia/year/${r.n}`} label={DP.extra.yearLink[locale](r.n)} />
      </View>;
    })}
  </View>)}</View>;
}
const roles = themed(() => StyleSheet.create({
  list: { gap: 22, marginTop: 8 },
  item: { gap: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 18 },
  head: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  name: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 18, lineHeight: 23, color: lux.ink },
  caption: { fontFamily: fonts.display, fontSize: 19, lineHeight: 25, color: lux.goldDark },
  brings: { gap: 8, borderTopWidth: 1, borderTopColor: colors.border, borderStyle: 'dashed', paddingTop: 12 },
}));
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

export interface PairChapter { key: string; title: string; locked: boolean; positions: { arcanum: number }[]; lead: string; numbers: string;
  cards?: { n: number; role: string }[]; body: ReactNode; intro?: boolean }

// Everything the couple's reading shows, chapter by chapter: the main page lists the chapters, the pair chapter screen
// (app/pair-chapter.tsx) reads one of them, as the personal reading does.
export function usePairReading({ dates, id, savedUnlocked = false, savedUntil = null, names: typed }: {
  dates: { a: string; b: string }; id?: number; savedUnlocked?: boolean; savedUntil?: string | null; names?: { a?: string; b?: string };
}) {
  const { locale, session, t } = useApp();
  const names = { a: typed?.a || DP.partnerA[locale], b: typed?.b || DP.partnerB[locale] };
  const rights = useProductAccess('pair');
  const unlocked = savedUnlocked || rights.unlimited;
  const until = savedUnlocked ? savedUntil : rights.until;
  const result = useMemo(() => computePair(dates.a, dates.b, locale), [dates.a, dates.b, locale]);
  const spheres = visible(result.a, result.b);
  const business = useMemo(() => businessMatrix(dates.a, dates.b, locale), [dates.a, dates.b, locale]);
  const bp = businessPoints(business);
  const query = new URLSearchParams(Object.fromEntries(['A', 'B', 'E', 'M', 'N', 'D', 'spiritual'].map(k => [k, String(result.p[k as keyof typeof result.p])])));
  query.set('base', String(bp.base)); query.set('plus', String(bp.plus));
  const allKeys = [...spheres.flatMap(s => unitKeys(s, result.a, result.b, result.p)), ...businessUnitKeys(bp), ...pairChakraKeys(locale, dates),
    ...extraKeys(result.a, result.b, result.p), ...yearKeys(dates)];
  const units = useRemote(id && unlocked ? `/pair/reading-units?id=${id}` : rights.unlimited ? `/pair/units?keys=${encodeURIComponent(allKeys.join(','))}` : `/pair/preview?${query}`, isUnits, {
    private: unlocked, grant: () => unlocked && session ? { userId: session.user.id, until, readingId: id } : undefined,
  });
  const chakraReading = useMemo(() => {
    if (!unlocked || !units.data) return null;
    try { return pairChakraReading(locale, dates, units.data.units); } catch { return null; }
  }, [unlocked, units.data, locale, dates]);
  const positions = (numbers: number[]) => numbers.map(arcanum => ({ arcanum }));
  const chakraTotals = pairChakraMap(locale, dates).totals;
  const unit = (key: string) => <Unit key={key} unit={units.data?.units[key]} ctx={{ a: result.a, b: result.b, units: units.data?.units, names }} />;
  const chapters: PairChapter[] = [
    { key: 'pair-summary', title: DP.summaryTitle[locale], locked: false, intro: true, lead: '', numbers: '',
      positions: positions([...new Set(summaryRows(result, units.data?.units).flatMap(row => row.cards))].slice(0, 3)),
      body: <PairSummary result={result} units={units.data?.units} unlocked={unlocked} /> },
    ...spheres.map(s => ({ key: `pair-${s.id}`, title: DP.sphere[s.id].title[locale], locked: !unlocked && !FREE.includes(s.id),
      positions: positions(s.id === 'characters' ? characters(result.a, result.b).map(item => item.card) : (s.cards ?? []).map(([key]) => result.p[key])),
      lead: DP.sphere[s.id].lead[locale], numbers: s.nums?.(result.p) ?? '',
      cards: sphereCards(s, result.a, result.b, result.p).map(card => ({ n: card.n, role: DP.role[card.role][locale] })),
      body: <>{unitKeys(s, result.a, result.b, result.p).map(unit)}</> })),
    { key: 'pair-merge', title: DP.mergeTitle[locale], locked: false, positions: positions([result.a.E, result.b.E]), lead: DP.mergeLead[locale], numbers: '',
      body: <PairSumTable a={result.a} b={result.b} p={result.p} /> },
    { key: 'pair-chakras', title: DP.chakras.title[locale], locked: !unlocked, positions: positions([chakraTotals.physics, chakraTotals.energy, chakraTotals.emotions]),
      lead: '', numbers: '', body: chakraReading ? <Longform value={chakraReading} /> : <View style={{ gap: 6 }}>
        <Text style={[styles.eyebrow, { color: colors.gold }]}>{t('Физика / энергия / эмоции', 'Physics / energy / emotions')}</Text>
        {pairChakraMap(locale, dates).rows.map(row => <Text key={row.key} testID="locked-pair-chakra" style={{ fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: lux.ink }}>
          {`${row.title}: ${row.physics} / ${row.energy} / ${row.emotions}`}</Text>)}
      </View> },
    ...EXTRAS.map(x => ({ key: `pair-${x}`, title: DP.extra[x].title[locale], locked: !unlocked, lead: DP.extra[x].lead[locale], numbers: '',
      positions: positions(extraCards(x, result.a, result.b, result.p, dates)),
      cards: extraCards(x, result.a, result.b, result.p, dates).map(n => ({ n, role: DP.extra[x].title[locale] })),
      body: <PairExtra id={x} result={result} dates={dates} units={units.data?.units} names={names} /> })),
    { key: 'business-map', title: DP.business.title[locale], locked: false, positions: positions([pointsOf(business).E]), lead: DP.business.lead[locale], numbers: '',
      body: <MatrixMap points={pointsOf(business)} pointArticles={false} /> },
    ...BUSINESS_SPHERES.map(s => ({ key: `business-${s.id}`, title: DP.business.sphere[s.id].title[locale],
      locked: !unlocked && !(BUSINESS_FREE as readonly string[]).includes(s.id), positions: positions(s.points.map(point => bp[point])),
      lead: DP.business.sphere[s.id].lead[locale], numbers: s.points.map(p => bp[p]).join(' · '),
      body: <>{s.points.map(p => unit(businessUnitKey(p, bp[p])))}</> })),
  ];
  const readerKey = id ? `saved-pair:${id}:${session?.user.id ?? 'guest'}` : `pair:${dates.a}:${dates.b}:${session?.user.id ?? 'guest'}`;
  return { result, units, unlocked, until, chapters, readerKey, loading: rights.loading || units.loading };
}

export function pairChapterHref({ dates, id, first, partner, typed }: { dates: { a: string; b: string }; id?: number; first?: string; partner?: string; typed?: PairNames }, chapter: string) {
  const query = new URLSearchParams({ a: dates.a, b: dates.b, chapter });
  if (id) query.set('id', String(id));
  if (first) query.set('first', first);
  if (partner) query.set('partner', partner);
  if (typed?.a) query.set('an', typed.a);
  if (typed?.b) query.set('bn', typed.b);
  return `/pair-chapter?${query}`;
}

type PairNames = { a?: string | null; b?: string | null };

// The purchase saves the couple: it carries the typed names, as the site's form does.
export function pairPurchaseHref({ dates, id, names }: { dates: { a: string; b: string }; id?: number; names?: PairNames }) {
  const inputs = pairInputs(dates, names);
  return `/purchase?${new URLSearchParams({ product: 'pair', ...(id ? { id: String(id) } : dates),
    ...(inputs.a.name ? { an: inputs.a.name } : {}), ...(inputs.b.name ? { bn: inputs.b.name } : {}) })}`;
}

// A chapter of the couple's reading, open: its cards, the lead and the texts
export function PairChapterBody({ chapter }: { chapter: PairChapter }) {
  const { locale } = useApp();
  // the introduction shows each sphere's own cards beside its text
  const cards = chapter.intro ? [] : chapter.positions.filter(p => p.arcanum > 0 && p.arcanum <= 22);
  return <View style={{ gap: 18 }}>
    {cards.length > 0 && <ArcanumCards columns={cards.length >= 4 ? 4 : undefined}
      cards={cards.map(p => ({ arcanum: p.arcanum, label: arcanaForLocale(locale).arcanumTitle(p.arcanum), href: `/encyclopedia/arcanum/${p.arcanum}` }))} />}
    {!!chapter.numbers && <Body muted>{chapter.numbers}</Body>}
    {!!chapter.lead && <Body>{chapter.lead}</Body>}
    {chapter.body}
  </View>;
}

// A closed chapter: its cards with their roles, as on the site, and the full reading on offer
export function PairLockedChapter({ chapter, dates, id, typed }: { chapter: PairChapter; dates: { a: string; b: string }; id?: number; typed?: PairNames }) {
  const { t, locale } = useApp();
  const billing = useBilling();
  const nyTree = useNyTree();
  return <View style={{ gap: 22 }}>
    {!!chapter.cards?.length && <View style={{ gap: 10 }}>{chapter.cards.map((card, i) => <View key={i} testID="locked-sphere-card" style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <ArcanumImage n={card.n} width={CARD.s} decorative />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.eyebrow, { color: colors.gold }]}>{card.role}</Text>
        <Text style={{ fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 18, lineHeight: 23, color: lux.ink }}>{`${card.n} · ${arcanaForLocale(locale).arcanumTitle(card.n)}`}</Text>
      </View>
    </View>)}</View>}
    {!!chapter.lead && <Body>{chapter.lead}</Body>}
    <NightSurface style={{ marginHorizontal: -4 }}>
      <NyCorners />
      <NyCornersSpacer />
      <View style={{ alignItems: 'center', gap: 10 }}>
        <View style={locked.ring}><Icon name="lock" size={20} color={lux.goldLight} /></View>
        <Text style={locked.kicker}>{t('Полный разбор', 'Full reading')}</Text>
        <Text style={locked.body}>{(billing.canBuy ? DP.lockedText : DP.lockedInFull)[locale]}</Text>
      </View>
      {billing.canBuy && <><Ornament light />
        <NySaleLine />
        <NyCap><Action testID="pair-chapter-purchase" tone="gold" title={DP.openFull[locale]} lead={nyTree}
          onPress={() => router.push(pairPurchaseHref({ dates, id, names: typed }) as Href)} /></NyCap></>}
    </NightSurface>
  </View>;
}

const locked = themed(() => StyleSheet.create({
  ring: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: c('#d8b86a90'), alignItems: 'center', justifyContent: 'center', backgroundColor: c('#ffffff0d') },
  kicker: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 14, letterSpacing: 2.4, color: c('#d8b766'), textTransform: 'uppercase' },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: lux.cream, textAlign: 'center' },
}));

export function PairReading({ dates, partnerName, firstName, saveNames, sample = false, id, unlocked: savedUnlocked = false, until: savedUntil = null, autoSave = false }: {
  dates: { a: string; b: string }; partnerName?: string; firstName?: string; sample?: boolean; id?: number; unlocked?: boolean; until?: string | null;
  // the names a save writes, when the shown ones are labels («Вы», «Партнёр 1») rather than typed names
  saveNames?: { a?: string; b?: string };
  // came back from «Войти и сохранить пару»: the sign-in promised the save, so it happens at once
  autoSave?: boolean;
}) {
  useWhyRender('PairReading', { dates, partnerName, firstName, sample, id, savedUnlocked, savedUntil, autoSave });
  const { locale, api, session } = useApp();
  const saved = useRemote(session && !session.deletion && !id && !sample ? '/readings' : null, isReadingList, { private: true });
  const known = saved.data?.items?.find(row => {
    const a = (row.inputs.a as { birth?: string } | undefined)?.birth, b = (row.inputs.b as { birth?: string } | undefined)?.birth;
    return row.product === 'pair' && ((a === dates.a && b === dates.b) || (a === dates.b && b === dates.a));
  });
  // the couple already in the account is the one shown here: its access and actions, with no detour to «open» it
  const here = id ? { id, unlocked: savedUnlocked, until: savedUntil } : known ? { id: known.id, unlocked: !!known.unlocked, until: known.access_until } : null;
  const { result, units, unlocked, until, chapters, readerKey } = usePairReading({ dates, id: here?.id, savedUnlocked: here?.unlocked ?? false, savedUntil: here?.until ?? null,
    names: { a: firstName, b: partnerName } });
  const { readKeys } = useReadingProgress(readerKey);
  const typed = saveNames ?? { a: firstName, b: partnerName };
  const inputs = pairInputs(dates, typed);
  const save = async (title = '') => {
    const row = await api('/readings', isReading, { method: 'POST', body: { product: 'pair', inputs, title } });
    openTab({ pathname: '/compatibility', params: { id: String(row.id) } });
  };
  // the PDF and share of a couple not in the account save it first, without leaving the screen
  const [made, setMade] = useState<{ key: string; id: number } | null>(null);
  const datesKey = `${dates.a}+${dates.b}`;
  const madeId = made?.key === datesKey ? made.id : undefined;
  const saveForActions = async () => {
    const row = await api('/readings', isReading, { method: 'POST', body: { product: 'pair', inputs, title: '' } });
    setMade({ key: datesKey, id: row.id });
    return row.id;
  };
  const purchaseHref = pairPurchaseHref({ dates, id: here?.id, names: typed });
  // a saved couple recalculated with other typed names takes them, so its reading, PDF and share link agree
  const savedNames = known ? pairNamesKey(known.inputs.a as PairPartner, known.inputs.b as PairPartner) : '';
  const renamed = known && !sample && session && (inputs.a.name || inputs.b.name)
    && savedNames !== pairNamesKey(inputs.a, inputs.b) ? `${known.id}:${pairNamesKey(inputs.a, inputs.b)}` : '';
  useEffect(() => {
    if (!renamed) return;
    void api('/readings', isReading, { method: 'POST', body: { product: 'pair', inputs, title: '' } }).then(() => saved.reload()).catch(() => /* quiet: the request reports itself; the name stays as it was */ undefined);
  }, [renamed]); // eslint-disable-line react-hooks/exhaustive-deps
  const saving = useRef(false);
  const [autoError, setAutoError] = useState('');
  useEffect(() => {
    if (!autoSave || sample || id || !session || saved.loading || known || saving.current) return;
    saving.current = true;
    // one attempt: a refusal (no free place) is shown, as after «Сохранить в кабинет»
    save().catch(e => { router.setParams({ save: undefined }); setAutoError(e instanceof Error ? e.message : String(e)); });
  }, [autoSave, sample, id, session, saved.loading, known]); // eslint-disable-line react-hooks/exhaustive-deps
  // the chapters read one by one on their own screen, as the personal reading does
  const openChapter = (key: string) => router.push(pairChapterHref({ dates, id: here?.id, first: firstName, partner: partnerName, typed }, key) as Href);
  return <>
    <PairSum a={result.a} b={result.b} dates={dates} names={{ a: firstName, b: partnerName }} />
    <ChartCover luxury title={DP.mapTitle[locale]} dates={[matrixForLocale(locale).birthLabel(dates.a), matrixForLocale(locale).birthLabel(dates.b)]}
      points={result.p} variant="pair" />
    {!sample && !here && madeId === undefined && <SaveCard what="pair" hideKey={[dates.a, dates.b].sort().join('+')}
      authReturn={`/compatibility?${new URLSearchParams({ ...dates, save: '1' })}`} saved={!!known} busy={saved.loading}
      error={autoError} onSave={save} />}
    {/* one element for a saved couple and a new one: a save made by the PDF button keeps the button's own wait */}
    {!sample && <ReadingActions id={here?.id ?? madeId} save={saveForActions} unlocked={unlocked} until={until} />}
    <RemoteStatus {...units} />
    <ReadingPlinth sections={chapters} readKeys={readKeys} onRead={openChapter}
      unlock={sample ? undefined : { product: 'pair', href: purchaseHref }} />
    <LuxCard style={{ paddingTop: 2, paddingBottom: 5, paddingHorizontal: 16, gap: 0 }}>
      <ChapterContents sections={chapters} readKeys={readKeys} onSelect={openChapter} />
    </LuxCard>
  </>;
}

// One chapter of the couple's reading on its own screen (app/pair-chapter.tsx), the personal reading's reader
export function PairChapterReader({ dates, id, chapter, firstName, partnerName, typed }: {
  dates: { a: string; b: string }; id?: number; chapter?: string; firstName?: string; partnerName?: string; typed?: PairNames;
}) {
  const { locale, t } = useApp();
  const row = useRemote(id ? `/readings/${id}` : null, isReading, { private: true });
  const { chapters, readerKey, units } = usePairReading({ dates, id, savedUnlocked: !!row.data?.unlocked, savedUntil: row.data?.access_until ?? null,
    names: { a: firstName, b: partnerName } });
  const names = [firstName, partnerName].filter(Boolean).join(t(' и ', ' and '));
  const label = `${matrixForLocale(locale).birthLabel(dates.a)} · ${matrixForLocale(locale).birthLabel(dates.b)}`;
  return <ChapterPager items={chapters} chapterKey={chapter} readerKey={readerKey} remote={units} subtitle={names ? `${names} · ${label}` : label}
    renderBody={item => item.locked ? <PairLockedChapter chapter={item} dates={dates} id={id} typed={typed} /> : <PairChapterBody chapter={item} />} />;
}

// «Главное о вашей паре» as on the site: the main line of five spheres with their cards, the locked ones named only.
function summaryRows(result: PairResult, units?: Record<string, PairUnit | null>) {
  const all = visible(result.a, result.b);
  return SUMMARY.map(id => all.find(sphere => sphere.id === id)).filter((sphere): sphere is Sphere => !!sphere).map(sphere => {
    const unit = unitKeys(sphere, result.a, result.b, result.p).map(key => units?.[key]).find(Boolean);
    const cards = [...new Set(sphere.kind === 'cards' ? sphere.cards!.map(([key]) => result.p[key])
      : blocks(sphere, result.a, result.b, result.p).map(block => block.card))];
    return { sphere, text: unit?.meaning ?? null, cards };
  });
}

function PairSummary({ result, units, unlocked }: { result: PairResult; units?: Record<string, PairUnit | null>; unlocked: boolean }) {
  const { locale } = useApp();
  const catalog = arcanaForLocale(locale);
  const open = (id: SphereId) => unlocked || FREE.includes(id);
  const rows = summaryRows(result, units).filter(row => row.text || !open(row.sphere.id));
  if (!rows.length) return null;
  return <View testID="pair-summary" style={{ gap: 22 }}>
    {rows.map(({ sphere, text, cards }) => <View key={sphere.id} testID={`pair-summary-${sphere.id}`} style={{ gap: 6 }}>
      <Text style={summary.label}>{DP.summary[sphere.id as keyof typeof DP.summary][locale]}</Text>
      <ArcanumCards maxWidth={84} columns={Math.min(cards.length, 4) as 1 | 2 | 3 | 4}
        cards={cards.map(n => ({ arcanum: n, label: catalog.arcanumTitle(n), href: `/encyclopedia/arcanum/${n}` }))} />
      {open(sphere.id) ? <Text style={summary.text}>{text}</Text>
        : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Icon name="lock" size={13} color={lux.muted} />
          <Text style={summary.locked}>{DP.inFull[locale]}</Text></View>}
    </View>)}
  </View>;
}

const summary = themed(() => StyleSheet.create({
  label: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase', color: lux.goldDark },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: lux.ink },
  locked: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: lux.muted },
}));
