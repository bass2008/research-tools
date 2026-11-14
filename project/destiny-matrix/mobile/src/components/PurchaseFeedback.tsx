import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { CardFan, Icon } from './BrandArt';
import { Action, colors, fonts, styles } from './ui';
import { DesignSurface } from '../state/Design';
import { NightSurface, Ornament } from './lux/Surfaces';
import { GoldBurst } from './lux/GoldBurst';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';

/** Payment results occupy their own page, with a single next step into reading. */
export function PurchaseComplete({ cards, eyebrow, title, description, context, facts, note, action, onRead }: {
  cards: number[]; eyebrow: string; title: string; description: string; context?: string;
  facts: string[]; note?: string; action: string; onRead: () => void;
}) {
  return <View testID="purchase-complete"><NightSurface>
    <View style={s.art}><View style={s.glow} /><CardFan compact cards={cards} /><GoldBurst /></View>
    <View style={s.seal}><Icon name="book" size={18} color={lux.goldLight} /><Text style={[styles.eyebrow, s.sealText]}>{eyebrow}</Text></View>
    <Text accessibilityRole="header" style={s.title}>{title}</Text>
    <Text style={[styles.text, s.center, { color: lux.cream }]}>{description}</Text>
    {context && <Text style={s.context}>{context}</Text>}
    <Action testID="purchase-read" tone="gold" title={action} onPress={onRead} />
    <Ornament light />
    <View style={s.facts}>{facts.map(fact => <View key={fact} style={s.fact}>
      <Text accessible={false} style={s.check}>✦</Text><Text style={[styles.text, s.factText, { color: lux.cream }]}>{fact}</Text>
    </View>)}</View>
    {note && <Text style={[styles.muted, s.center, { color: c('#c9d6cf') }]}>{note}</Text>}
  </NightSurface></View>;
}

export function PurchaseNotice({ title, description, detail, waiting = false, error = false, children }: {
  title: string; description: string; detail?: string; waiting?: boolean; error?: boolean; children?: ReactNode;
}) {
  return <DesignSurface kind="paper"><View testID={waiting ? 'purchase-waiting' : 'purchase-notice'} style={[s.notice, error && s.failure]}>
    {waiting ? <ActivityIndicator accessibilityLabel={title} color={colors.teal} size="large" />
      : <View style={s.mark}><Icon name={error ? 'lock' : 'book'} color={error ? colors.error : colors.teal} size={25} /></View>}
    <Text accessibilityRole="header" style={[styles.heading, s.center]}>{title}</Text>
    <Text style={[styles.text, s.center]}>{description}</Text>
    {detail && <Text accessibilityRole={error ? 'alert' : undefined} style={[error ? styles.error : styles.muted, s.center]}>{detail}</Text>}
    {children}
  </View></DesignSurface>;
}

const s = themed(() => StyleSheet.create({
  paper: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 22, gap: 18,
    boxShadow: '0 12px 28px -16px rgba(70,50,15,0.25)' },
  art: { marginHorizontal: -22, alignItems: 'center', overflow: 'visible' },
  glow: { position: 'absolute', top: 10, width: 200, height: 120, borderRadius: 100, backgroundColor: c('#efd39a30'), boxShadow: c('0 0 60px 30px #efd39a40') },
  seal: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8 },
  sealText: { flexShrink: 1, textAlign: 'center', color: c('#d8b766'), letterSpacing: 2.2 },
  title: { fontFamily: fonts.display, fontVariant: ['lining-nums'], color: lux.goldLight, fontSize: 38, lineHeight: 44, textAlign: 'center' },
  center: { textAlign: 'center' },
  context: { fontFamily: fonts.display, fontVariant: ['lining-nums'], color: lux.cream, fontSize: 26, lineHeight: 32, textAlign: 'center' },
  facts: { gap: 12, paddingVertical: 4 },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  factText: { flex: 1 },
  check: { color: lux.goldLight, fontSize: 14, lineHeight: 24 },
  notice: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 22, gap: 16 },
  failure: { borderColor: c('#dec5bb') },
  mark: { alignSelf: 'center', padding: 13, borderRadius: 30, backgroundColor: colors.card2 },
}));
