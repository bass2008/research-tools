import { useState, type ReactNode } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { D } from '@/lib/i18n';
import { forLocale as formatForLocale } from '@/lib/i18n/format';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { readingTrio, type Trio } from '@/lib/arcanaTrio';
import { INDIVIDUAL_PENDING_NOTE, individualDates, individualHeading, individualKindLine } from '@/lib/individualReading';
import { pairOnToday } from '@/lib/today/close';
import { pairView } from '@/lib/pair/view';
import { todayPhrases } from '@/lib/today/phrases';
import type { ReadingItem } from '@/lib/api';
import { useApp } from '../state/AppState';
import { useBilling } from '../state/Billing';
import type { IndividualItem } from '../native/contracts';
import { isReading } from '../native/contracts';
import { isEmpty, isRecord } from '../native/http';
import { useNavigate } from './AppLink';
import { useNavigation } from 'expo-router';
import { returnToTab } from '../native/tabs';
import { matrixShown, pairShown, shownOnTab } from '../state/shownOnTab';
import { ArcanumImage } from './ArcanumImage';
import { Field, fonts } from './ui';
import { c, themed } from '../theme/scheme';

// The site cabinet's card (web/components/account/AccountView.tsx readingCard / individualCard).
// Its gold is the product's (bought for life), the same in both schemes: it bypasses c().

export function TrioFan({ trio, width = 50 }: { trio: Trio; width?: number }) {
  const step = width * 0.6;
  return <View style={{ width: width + 2 * step + 8, height: width * 1.72 + 10 }} accessible={false} importantForAccessibility="no-hide-descendants">
    {trio.map((n, i) => <View key={i} style={[s.fanCard, { left: step + (i - 1) * step, top: i === 1 ? 0 : 8, zIndex: i === 1 ? 2 : 1,
      transform: [{ rotate: `${(i - 1) * 8}deg` }] }]}><ArcanumImage n={n} width={width} decorative /></View>)}
  </View>;
}

function Pill({ tone, children, testID }: { tone: 'own' | 'sub' | 'off'; children: ReactNode; testID?: string }) {
  return <View testID={testID} style={[s.pill, s[`pill_${tone}`]]}>
    {tone === 'own' && <View style={s.lifetime}><Text style={s.lifetimeText}>∞</Text></View>}
    <Text style={[s.pillText, s[`pillText_${tone}`]]}>{children}</Text>
  </View>;
}

function AccessPill({ row }: { row: ReadingItem }) {
  const { locale: L } = useApp();
  const day = (iso: string | null | undefined) => iso ? formatForLocale(L).dayLabel(iso, L) : '';
  if (row.access === 'forever') return <Pill tone="own" testID="access-badge">{D.account.badgeBought[L]}</Pill>;
  if (row.access === 'open') return <Pill tone="sub" testID="access-badge">{D.account.badgeOpen[L]}</Pill>;
  if (row.access === 'granted') return <Pill tone="sub" testID="access-badge">{D.account.badgeGranted[L]}</Pill>;
  if (row.access === 'subscription') return <Pill tone="sub" testID="access-badge">{D.account.badgeSubscription[L](day(row.access_until))}</Pill>;
  return <Pill tone="off" testID="access-badge">{D.account.badgeClosed[L]}</Pill>;
}

function Frame({ testID, kind, badges, fan, children }: { testID: string; kind: string; badges: ReactNode; fan: ReactNode; children: ReactNode }) {
  return <View testID={testID} style={s.card}>
    <View style={s.top}>
      <View>{fan}</View>
      <View style={s.tags}><Text style={s.kind}>{kind}</Text>{badges}</View>
    </View>
    {children}
  </View>;
}

function Bottom({ left, onOpen, openLabel }: { left: string; onOpen?: () => void; openLabel: string }) {
  return <View style={s.bottom}>
    <Text style={[s.link, { flexShrink: 1 }]}>{left}</Text>
    {onOpen && <Pressable accessibilityRole="link" hitSlop={10} onPress={onOpen}><Text style={s.link}>{`${openLabel}  →`}</Text></Pressable>}
  </View>;
}

export function ReadingCard({ row, reload, me }: { row: ReadingItem; reload: () => void; me?: string }) {
  const { api, locale: L } = useApp();
  const en = L === 'en';
  const navigate = useNavigate();
  const billing = useBilling();
  const [rename, setRename] = useState(false);
  const [title, setTitle] = useState(row.title ?? '');
  const pair = row.product === 'pair';
  const named = (key: 'a' | 'b') => isRecord(row.inputs[key]) && typeof row.inputs[key].name === 'string' ? row.inputs[key].name as string : '';
  const [names, setNames] = useState({ a: named('a'), b: named('b') });
  const label = matrixForLocale(L).birthLabel;
  const a = isRecord(row.inputs.a) && typeof row.inputs.a.birth === 'string' ? row.inputs.a.birth : null;
  const b = isRecord(row.inputs.b) && typeof row.inputs.b.birth === 'string' ? row.inputs.b.birth : null;
  let dates = '';
  try { dates = pair ? (a && b ? `${label(a)} + ${label(b)}` : '') : row.birth ? label(row.birth) : ''; } catch { /* quiet: a broken historical date keeps its link */ }
  let trio: Trio | null = null;
  try { trio = readingTrio({ birth: row.birth, ...row.inputs }); } catch { trio = null; }
  const navigation = useNavigation();
  const open = () => {
    const view = pair ? pairView(row.inputs, L, { title: row.title, renamed: row.renamed, me }) : null;
    const same = pair ? !!view && shownOnTab('pair') === pairShown(view.dates.a, view.dates.b, view.names.a, view.names.b)
      : shownOnTab('matrix') === matrixShown(row.id);
    if (same && returnToTab(navigation, pair ? 'compatibility' : 'matrix')) return;
    void navigate(pair ? `/readings/${row.id}` : `/matrices/${row.id}`).catch(e => Alert.alert(String(e.message)));
  };
  const onToday = pairOnToday(row, me), toggle = todayPhrases(L).onToday(!!row.today_hidden);
  return <Frame testID={pair ? 'pair-card' : 'matrix-card'} kind={pair ? (en ? 'Compatibility' : 'Совместимость') : D.account.kindPersonal[L]}
    badges={<AccessPill row={row} />} fan={trio ? <TrioFan trio={trio} /> : null}>
    <Pressable accessibilityRole="link" onPress={open} style={s.nameRow}>
      <Text style={s.title}>{row.title || dates}</Text>
      <Pressable testID={`reading-rename-${row.id}`} accessibilityRole="button" hitSlop={12}
        accessibilityLabel={pair ? (en ? "Partners' names" : 'Имена партнёров') : (en ? 'Rename' : 'Переименовать')}
        onPress={() => { setNames({ a: named('a'), b: named('b') }); setRename(!rename); }}><Text style={s.pencil}>✎</Text></Pressable>
    </Pressable>
    {!!dates && <Text testID={`reading-dates-${row.id}`} style={s.dates}>{dates}</Text>}
    {rename && <View style={{ gap: 10 }}>
      {/* a pair is named by its partners; the title is built from their names */}
      {pair ? <>
        <Field label={`${en ? 'First partner' : 'Первый партнёр'}${a ? ` · ${label(a)}` : ''}`} testID={`pair-name-a-${row.id}`} value={names.a} onChangeText={v => setNames({ ...names, a: v })} maxLength={60} />
        <Field label={`${en ? 'Second partner' : 'Второй партнёр'}${b ? ` · ${label(b)}` : ''}`} testID={`pair-name-b-${row.id}`} value={names.b} onChangeText={v => setNames({ ...names, b: v })} maxLength={60} />
      </> : <Field label={en ? 'Label' : 'Подпись'} value={title} onChangeText={setTitle} maxLength={200} />}
      <View style={s.extra}>
        <Pressable testID={`reading-rename-save-${row.id}`} accessibilityRole="button" hitSlop={10} onPress={async () => {
          await api(`/readings/${row.id}`, isReading, { method: 'PATCH', body: pair ? { names: { a: names.a.trim(), b: names.b.trim() } } : { title } }); setRename(false); reload();
        }}><Text style={s.link}>{en ? 'Save' : 'Сохранить'}</Text></Pressable>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setRename(false)}><Text style={s.muted}>{en ? 'Cancel' : 'Отмена'}</Text></Pressable>
      </View>
    </View>}
    <Bottom left={row.access === 'locked' ? (en ? 'Free sections' : 'Бесплатные разделы') : (en ? 'Full reading' : 'Полный разбор')}
      onOpen={open} openLabel={D.account.open[L]} />
    {onToday && <View testID={`pair-today-${row.id}`} style={s.extra}>
      <Text style={[s.muted, { flexShrink: 1 }]}>{toggle.state}</Text>
      <Pressable testID={`pair-today-toggle-${row.id}`} accessibilityRole="button" hitSlop={12}
        onPress={() => { void api(`/readings/${row.id}/today`, isRecord, { method: 'POST', body: { shown: !!row.today_hidden } }).then(reload).catch(e => Alert.alert(String(e.message))); }}>
        <Text style={s.link}>{toggle.act}</Text></Pressable>
    </View>}
    {(row.can_delete || (row.access === 'locked' && billing.canBuy)) && <View style={s.extra}>
      {row.can_delete && <Pressable accessibilityRole="button" hitSlop={12} onPress={() => {
        Alert.alert(en ? 'Remove this reading from your account?' : 'Удалить разбор из личного кабинета?', '', [{ text: en ? 'Cancel' : 'Отмена', style: 'cancel' }, {
          text: en ? 'Remove' : 'Удалить', style: 'destructive', onPress: () => { void api(`/readings/${row.id}`, isEmpty, { method: 'DELETE' }).then(reload).catch(e => Alert.alert(en ? 'Unable to remove' : 'Не удалось удалить', String(e.message))); },
        }]);
      }}><Text style={s.link}>{en ? 'Remove from account' : 'Удалить из кабинета'}</Text></Pressable>}
      {row.access === 'locked' && billing.canBuy && <Pressable accessibilityRole="link" hitSlop={12}
        onPress={() => { void navigate(`/purchase?product=${pair ? 'pair' : 'single'}&id=${row.id}`); }}><Text style={s.link}>{D.nav.buy[L]}</Text></Pressable>}
    </View>}
  </Frame>;
}

export function IndividualCard({ row }: { row: IndividualItem }) {
  const { locale: L } = useApp();
  const navigate = useNavigate();
  const ready = row.status === 'done';
  const dates = individualDates(row, matrixForLocale(L).birthLabel);
  const trio = readingTrio(row.inputs, row.year);
  const open = ready ? () => { void navigate(/^https?:/.test(row.href) ? row.href : `https://arcana-sense.com/${L}${row.href}`); } : undefined;
  return <Frame testID={`individual-mine-${row.id}`} kind={L === 'en' ? 'Individual reading' : 'Индивидуальный разбор'}
    badges={<View style={{ gap: 6, alignItems: 'flex-end' }}>
      <Pill tone="own">{D.account.badgeBoughtReading[L]}</Pill>
      {!ready && <Pill tone="sub">{D.account.badgeInWork[L]}</Pill>}
    </View>} fan={trio ? <TrioFan trio={trio} /> : null}>
    <Pressable accessibilityRole={ready ? 'link' : undefined} disabled={!ready} onPress={open}><Text style={s.title}>{individualHeading(row, L)}</Text></Pressable>
    {!!dates && <Text style={s.dates}>{dates}</Text>}
    {!ready && <Text style={s.dates}>{INDIVIDUAL_PENDING_NOTE[L]}</Text>}
    <Bottom left={individualKindLine(row, L)} onOpen={open} openLabel={D.account.open[L]} />
  </Frame>;
}

const s = themed(() => StyleSheet.create({
  card: { backgroundColor: c('#ffffff'), borderRadius: 22, borderWidth: 1, borderColor: c('#e1e7eb'), padding: 20, gap: 12,
    boxShadow: c('0 10px 24px -16px #1b253640') },
  top: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  tags: { flex: 1, alignItems: 'flex-end', gap: 8, paddingTop: 4 },
  kind: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: c('#6c7682'), textAlign: 'right' },
  fanCard: { position: 'absolute', borderRadius: 4, boxShadow: '0 6px 10px -5px rgba(18,40,60,0.45)' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-end', maxWidth: '100%', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pill_own: { backgroundColor: '#fbf4e2', borderWidth: 1.5, borderColor: '#c9a24a' },
  pill_sub: { backgroundColor: c('#e2f1ef') },
  pill_off: { backgroundColor: c('#eef1f4') },
  pillText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 15, letterSpacing: 1.4, textTransform: 'uppercase', flexShrink: 1, textAlign: 'right' },
  pillText_own: { color: '#7d5d14' },
  pillText_sub: { color: c('#0b746e') },
  pillText_off: { color: c('#6c7682') },
  lifetime: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#b8902a', alignItems: 'center', justifyContent: 'center' },
  lifetimeText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 15, color: c('#ffffff') },
  nameRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flexShrink: 1, fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 27, lineHeight: 33, paddingBottom: 2, color: c('#1b2536') },
  pencil: { fontSize: 17, lineHeight: 30, color: c('#8a94a0') },
  dates: { fontFamily: fonts.body, fontVariant: ['lining-nums'], fontSize: 14, lineHeight: 20, color: c('#7a838e') },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderTopColor: c('#e1e7eb'), paddingTop: 14, marginTop: 4 },
  extra: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  link: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c('#0b847d') },
  muted: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20, color: c('#6c7682') },
}));
