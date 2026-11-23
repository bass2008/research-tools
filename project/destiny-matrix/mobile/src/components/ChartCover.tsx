import { StyleSheet, Text, View } from 'react-native';
import { useDesign } from '../state/Design';
import { MatrixMap, type MatrixMapProps } from './MatrixMap';
import { Action, Body, Paper, fonts, styles } from './ui';
import { GoldText, LuxCard, Ornament } from './lux';
import { c, themed } from '../theme/scheme';
import { useWhyRender } from '../perf/PerformanceLogger';

interface ChartCoverProps extends MatrixMapProps {
  title: string; showDetails?: boolean;
  dates?: string[];
  subtitle?: string;
  caption?: string;
  action?: { title: string; onPress: () => void; testID?: string };
  testID?: string;
}

export function ChartCover({ title, dates = [], subtitle, caption, action, testID, showDetails = false, ...map }: ChartCoverProps) {
  useWhyRender('ChartCover', { title, dates, subtitle, caption, action, testID, showDetails, ...map });
  const { design } = useDesign();
  const titleBlock = <View style={{ gap: 6, alignItems: 'center' }}>
    <Text style={[styles.eyebrow, { color: design.gold, textAlign: 'center' }]}>{title}</Text>
    {dates.map((date, i) => <Text key={`${date}-${i}`} accessibilityRole="header" style={[s.date, map.luxury && { color: c('#79551d') }]}>{date}</Text>)}
    {subtitle && <Text style={[styles.muted, { textAlign: 'center' }]}>{subtitle}</Text>}
  </View>;
  const chart = <View testID={testID} style={s.chart}><MatrixMap {...map} /></View>;
  const end = <>{caption && <Body muted>{caption}</Body>}{action && <Action {...action} />}</>;
  if (map.luxury) return <View testID="chart-cover-atelier">
    <LuxCard style={{ padding: 14, gap: 12, boxShadow: c('0 0 26px #c6a45b25, 0 14px 28px -8px #65502640') }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 6 }}>
        <GoldText style={{ fontFamily: fonts.body, fontSize: 12, lineHeight: 20, letterSpacing: 2.4 }}>ARCANA SENSE</GoldText>
        <GoldText style={{ fontSize: 24, lineHeight: 30 }}>I</GoldText>
      </View>
      <Ornament />
      {showDetails && titleBlock}
      {chart}
      {!!(caption || action) && <View style={{ alignItems: 'center', paddingBottom: 4 }}>{end}</View>}
    </LuxCard>
  </View>;
  return <View testID="chart-cover-atelier">
    <Paper style={{ gap: 18, padding: 16, marginRight: 3, boxShadow: `3px 3px 0 0 ${design.border}, 0 12px 24px -18px rgba(50,40,20,0.3)` }}>
      <View style={[s.rule, { borderColor: design.border }]}><Text style={[styles.eyebrow, { color: design.gold }]}>ARCANA SENSE</Text><Text style={[s.folio, { color: design.gold }]}>I</Text></View>
      {titleBlock}{chart}<View style={[s.endRule, { borderColor: design.border }]}>{end}</View>
    </Paper>

  </View>;
}

const s = themed(() => StyleSheet.create({
  chart: { width: '100%', alignSelf: 'center' },
  date: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 29, lineHeight: 37, paddingBottom: 3, color: c('#243632'), textAlign: 'center' },
  rule: { borderBottomWidth: 1, paddingBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  folio: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 23, lineHeight: 28 },
  endRule: { borderTopWidth: 1, paddingTop: 14, gap: 12 },
}));
