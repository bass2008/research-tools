import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { monthNumber, yearOf } from '@/lib/today/model';
import { useApp } from '../state/AppState';
import { AppLink, useNavigate } from './AppLink';
import { ArcanumImage } from './ArcanumImage';
import { fonts } from './ui';
import { LuxCard, lux } from './lux';
import { c, themed } from '../theme/scheme';
import { CARD } from './cardSize';
import type { Link } from '@/lib/today/cards';
import { useCards } from './today/corpus';
import { FoldArrow, Kick, RingIcon, TextLink } from './today/parts';
import { useJump, type JumpTarget } from './today/scroll';

const PERIODS = ['P1', 'P2', 'P3'] as const;

// The month and year rings of the dial, folded like on the site: the heading says the arcanum,
// the text opens on a tap.
function Ring({ testID, ring, kick, title, sub, n, open, onToggle, target, children }: {
  testID: string; ring: 'month' | 'year'; kick: string; title: string; sub: string; n: number; open: boolean;
  onToggle: () => void; target: JumpTarget; children: ReactNode;
}) {
  return <View testID={testID} ref={target}><LuxCard style={s.card}>
    <Pressable testID={`${testID}-toggle`} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle}
      style={({ pressed }) => [s.head, pressed && { opacity: 0.75 }]}>
      <RingIcon ring={ring} size={30} />
      <View style={{ flex: 1, gap: 3 }}>
        <Kick>{kick}</Kick>
        <Text style={s.title}>{title}</Text>
        <Text style={s.sub}>{sub}</Text>
      </View>
      <ArcanumImage n={n} width={CARD.s} decorative />
    </Pressable>
    {open && <View style={s.body}>{children}</View>}
    <FoldArrow testID={`${testID}-arrow`} open={open} onPress={onToggle} />
  </LuxCard></View>;
}

// `ring`: a ring of the dial was tapped — its card opens and comes into view, as on the site
export function TodayForecast({ birth, year, month, ring }: { birth: string; year: number; month: number; ring?: { which: 'month' | 'year'; at: number } | null }) {
  const { t, base, locale } = useApp();
  const navigate = useNavigate();
  const { cards } = useCards();
  const [open, setOpen] = useState({ month: false, year: false });
  const monthRef: JumpTarget = useRef(null), yearRef: JumpTarget = useRef(null), jump = useJump();
  const [handled, setHandled] = useState<number | null>(null);
  if (ring && ring.at !== handled) { setHandled(ring.at); setOpen(state => ({ ...state, [ring.which]: true })); }
  useEffect(() => {
    if (!ring) return;
    const id = requestAnimationFrame(() => jump(ring.which === 'year' ? yearRef : monthRef));
    return () => cancelAnimationFrame(id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ring?.at]);
  const date = new Date(year, month - 1, 15);
  const mm = cards.month({ date, n: monthNumber(birth, year, month) });
  const ym = cards.year({ date, today: new Date(), year: yearOf(birth, year, month), next: month === 12 ? yearOf(birth, year + 1, 1) : undefined });
  const go = (link: Link) => {
    if (link.to.kind === 'page') void navigate(link.to.path === '/individual' ? `${base}/${locale}/individual` : link.to.path);
  };
  return <View style={s.stack}>
    <Ring testID="today-month" ring="month" target={monthRef} open={open.month} onToggle={() => setOpen({ ...open, month: !open.month })}
      kick={mm.kick} title={mm.title} sub={mm.sub} n={mm.n}>
      <Text style={s.text}>{mm.text}</Text>
      {mm.step && <View style={s.step}><Text style={s.text}><Text style={{ fontFamily: fonts.bold }}>{`${mm.step.label} `}</Text>{mm.step.text}</Text></View>}
      {mm.links.filter(link => link.to.kind === 'page').map(link => <TextLink key={link.label} testID="today-month-about" title={link.label} onPress={() => go(link)} />)}
    </Ring>
    <Ring testID="today-year" ring="year" target={yearRef} open={open.year} onToggle={() => setOpen({ ...open, year: !open.year })}
      kick={ym.kick} title={ym.title} sub={ym.next ? `${ym.sub}\n${ym.next}` : ym.sub} n={ym.n}>
      <Text style={s.text}>{ym.text}</Text>
      {ym.periods.map((p, index) => <View key={index} testID={`year-period-${PERIODS[index]}`} style={[s.period, p.now && s.current]}>
        <ArcanumImage n={p.n} width={CARD.s} decorative />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.periodHead}>{`${p.range} · ${p.n} · ${p.name}`}
            {p.now && <Text style={s.now}>{`  ${ym.nowLabel}`}</Text>}</Text>
          <Text style={s.periodText}>{p.short}</Text>
          <TextLink title={p.link.label} onPress={() => go(p.link)} />
        </View>
      </View>)}
      <View style={s.step}>
        <Text style={s.text}>{`✦ ${ym.individual.text}`}</Text>
        <TextLink testID="today-year-individual" title={ym.individual.link.label} onPress={() => go(ym.individual.link)} />
      </View>
      {ym.links.filter(link => link.to.kind === 'page').map(link => <TextLink key={link.label} testID="today-year-about" title={link.label} onPress={() => go(link)} />)}
      <AppLink testID="today-year-chart" href={`/year?birth=${birth}&year=${year}`} label={t('Посмотреть схему года →', 'View the year chart →')} />
    </Ring>
  </View>;
}

const s = themed(() => StyleSheet.create({
  stack: { gap: 14 },
  card: { gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 26 },
  title: { fontFamily: fonts.display, fontSize: 21, lineHeight: 26, color: lux.ink, fontVariant: ['lining-nums'] },
  sub: { fontFamily: fonts.body, fontSize: 13.5, lineHeight: 19, color: lux.muted },
  body: { gap: 10, borderTopWidth: 1, borderColor: c('#d6bb7e66'), paddingTop: 12 },
  text: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23, color: lux.ink },
  step: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: c('#efe7d4') },
  period: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 8, borderRadius: 12 },
  current: { backgroundColor: c('#f3e5c5') },
  periodHead: { fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 19, color: lux.ink },
  now: { fontFamily: fonts.bold, fontSize: 12, color: lux.teal },
  periodText: { fontFamily: fonts.body, fontSize: 13, lineHeight: 19, color: lux.muted },
}));
