import { Pressable, StyleSheet, Text, View } from 'react-native';
import { D } from '@/lib/i18n';
import { INDIVIDUAL_PENDING_NOTE, individualAt, individualDates, individualHeading, individualKindLine } from '@/lib/individualReading';
import { forLocale as matrixForLocale } from '@/lib/matrix';
import { useApp } from '../state/AppState';
import type { IndividualItem } from '../native/contracts';
import { useNavigate } from './AppLink';
import { Icon } from './BrandArt';
import { ArcanumImage } from './ArcanumImage';
import { fonts } from './ui';
import { readingTrio, type Trio } from '@/lib/arcanaTrio';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';

// the site's ArcanaFan of the reading: mask · centre · talent, or the year's periods around its centre
function TrioFan({ trio }: { trio: Trio }) {
  return <View style={s.fan} accessible={false} importantForAccessibility="no-hide-descendants">
    {trio.map((n, i) => <View key={i} style={[s.fanCard, { left: 27 + (i - 1) * 25, top: i === 1 ? 0 : 7, zIndex: i === 1 ? 2 : 1,
      transform: [{ rotate: `${(i - 1) * 9}deg` }] }]}><ArcanumImage n={n} width={42} decorative /></View>)}
  </View>;
}

// The cabinet card of the site (AccountView individualCard): a reading in progress has no link.
export function IndividualRow({ row, standalone = false }: { row: IndividualItem; standalone?: boolean }) {
  const { locale: L } = useApp();
  const navigate = useNavigate();
  const ready = row.status === 'done';
  const dates = individualDates(row, matrixForLocale(L).birthLabel);
  const trio = readingTrio(row.inputs, row.year);
  const body = <>
    {trio && <TrioFan trio={trio} />}
    <View style={{ flex: 1, gap: 3 }}>
      <Text style={standalone ? s.kickCard : s.kick}>{`${L === 'en' ? 'Individual reading' : 'Индивидуальный разбор'}${standalone ? '' : ` · ${D.account.badgeBoughtReading[L]}`}${ready ? '' : ` · ${D.account.badgeInWork[L]}`}`}</Text>
      <Text style={standalone ? s.titleCard : s.title}>{individualHeading(row, L)}</Text>
      {!!dates && <Text style={s.muted}>{dates}</Text>}
      {!ready && <Text style={s.muted}>{INDIVIDUAL_PENDING_NOTE[L]}</Text>}
      <Text style={s.kind}>{individualKindLine(row, L)}</Text>
    </View>
    {ready && <Icon name="arrow" size={17} color={lux.goldDark} />}
  </>;
  const style = [s.row, standalone && s.standalone];
  return ready
    ? <Pressable testID={`individual-mine-${row.id}`} accessibilityRole="link" style={({ pressed }) => [...style, pressed && { opacity: 0.7 }]}
        onPress={() => { void navigate(/^https?:/.test(row.href) ? row.href : `https://arcana-sense.com/${L}${row.href}`); }}>{body}</Pressable>
    : <View testID={`individual-mine-${row.id}`} style={style}>{body}</View>;
}

const s = themed(() => StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 14, borderTopWidth: 1, borderColor: c('#d6bb7e55'), paddingVertical: 12 },
  standalone: { borderTopWidth: 0, paddingVertical: 0 },
  fan: { width: 96, height: 72 },
  fanCard: { position: 'absolute', borderRadius: 4, boxShadow: '0 6px 10px -5px rgba(18,40,60,0.45)' },
  kick: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.6, textTransform: 'uppercase', color: lux.goldDark },
  title: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21, color: lux.ink },
  kickCard: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 16, letterSpacing: 1.8, textTransform: 'uppercase', color: lux.gold },
  titleCard: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 23, lineHeight: 29, paddingBottom: 2, color: lux.ink },
  muted: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.muted },
  kind: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.ink },
}));

// the order of the site cabinet
export const byCabinetOrder = (rows: IndividualItem[]) => [...rows].sort((a, b) => individualAt(b) - individualAt(a));
