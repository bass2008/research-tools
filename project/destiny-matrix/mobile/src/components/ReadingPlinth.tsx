import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useApp } from '../state/AppState';
import { useBilling, type ProductId } from '../state/Billing';
import { chapterTitle, type ReportParams } from '../native/personalReading';
import { Icon } from './BrandArt';
import { fonts } from './ui';
import { lux } from './lux/palette';
import { c, themed, tokens } from '../theme/scheme';

const plinth = tokens({ read: '#efd39a', open: '#5fd3c9', locked: '#ffffff1f' });

export interface Unlock { product: ProductId; href: string }

export function singleUnlock(params: ReportParams): Unlock {
  const query = new URLSearchParams({ product: 'single' });
  if (params.id) query.set('id', params.id);
  else for (const key of ['birth', 'sex'] as const) if (params[key]) query.set(key, params[key]!);
  return { product: 'single', href: `/purchase?${query}` };
}

export function ReadingPlinth({ sections, readKeys, unlock, onRead, actions }: {
  sections: { key: string; title: string; locked?: boolean }[]; readKeys: string[]; unlock?: Unlock; onRead: (key: string) => void; actions?: ReactNode;
}) {
  const { t } = useApp();
  const billing = useBilling();
  const read = sections.filter(section => !section.locked && readKeys.includes(section.key));
  const open = sections.filter(section => !section.locked);
  const locked = sections.length - open.length;
  const next = open.find(section => !readKeys.includes(section.key)) ?? sections.find(section => section.locked) ?? sections[0];
  const price = unlock && billing.canBuy && locked > 0 ? billing.price(unlock.product) : null;
  const was = price && unlock ? billing.regular?.(unlock.product) ?? null : null;
  const stats = locked > 0 ? [
    { n: read.length, label: t('прочитано', 'read'), color: plinth.read },
    { n: open.length, label: t('открыто', 'open'), color: plinth.open },
    { n: locked, label: t('закрыто', 'locked'), color: c('#c9d6de') },
  ] : [
    { n: read.length, label: t('прочитано', 'read'), color: plinth.read },
    { n: sections.length, label: t('открыты все разделы', 'all sections open'), color: plinth.open },
  ];
  const lead = !next ? '' : next.locked ? t('Дальше', 'Next') : read.length ? t('Продолжить', 'Continue') : t('Начать чтение', 'Start reading');
  return <View testID="reading-plinth" style={s.plinth}>
    <Text style={s.kick}>{t('Мой разбор', 'My reading')}</Text>
    <View accessible accessibilityLabel={stats.map(item => `${item.label} ${item.n}`).join(', ')} style={s.stats}>
      {stats.map(item => <View key={item.label} style={s.stat}>
        <Text style={[s.number, { color: item.color }]}>{item.n}</Text>
        <Text style={s.label}>{item.label}</Text>
      </View>)}
    </View>
    <View accessible={false} importantForAccessibility="no-hide-descendants" style={s.track}>
      {sections.map(section => <View key={section.key} style={[s.cell, {
        backgroundColor: section.locked ? plinth.locked : readKeys.includes(section.key) ? plinth.read : plinth.open,
      }, !section.locked && !readKeys.includes(section.key) && { opacity: 0.75 }]} />)}
    </View>
    {next && <Pressable testID="reading-plinth-next" accessibilityRole="button"
      onPress={() => { void Haptics.selectionAsync().catch(() => {}); onRead(next.key); }}
      style={({ pressed }) => [s.next, pressed && { transform: [{ scale: 0.98 }], opacity: 0.85 }]}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={s.nextKick}>{lead}</Text>
        <Text numberOfLines={2} style={s.nextTitle}>{chapterTitle(next.title)}</Text>
      </View>
      <Icon name="arrow" size={18} color={lux.night} />
    </Pressable>}
    {price && <Pressable testID="reading-plinth-unlock" accessibilityRole="link"
      onPress={() => router.push(unlock!.href as Href)}
      style={({ pressed }) => [s.unlock, pressed && { opacity: 0.7 }]}>
      <Text style={s.unlockText}>{was ? <>{t('✦ Открыть все закрытые разделы · ', '✦ Unlock every locked section · ')}
        <Text style={s.was}>{`${was} `}</Text>{price}</> : t(`✦ Открыть все закрытые разделы · ${price}`, `✦ Unlock every locked section · ${price}`)}</Text>
      <Icon name="arrow" size={15} color={plinth.read} />
    </Pressable>}
    {actions && <View style={s.actions}>{actions}</View>}
  </View>;
}

const s = themed(() => StyleSheet.create({
  plinth: { borderRadius: 24, padding: 16, gap: 14, backgroundColor: c('#0b3a3c'), borderWidth: 1, borderColor: c('#b69a5c80'),
    boxShadow: c('0 18px 30px -18px #05272fcc') },
  kick: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 15, letterSpacing: 2, textTransform: 'uppercase', color: c('#d8b766') },
  stats: { flexDirection: 'row', gap: 4 },
  stat: { flex: 1, minWidth: 0, borderRadius: 12, paddingVertical: 8, alignItems: 'center', backgroundColor: c('#ffffff0a') },
  number: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 34, lineHeight: 38 },
  label: { fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 13, letterSpacing: 0.8, textTransform: 'uppercase', color: c('#d4dee4b8') },
  track: { flexDirection: 'row', gap: 3, height: 6 },
  cell: { flex: 1, borderRadius: 3 },
  next: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10,
    backgroundColor: lux.goldLight, boxShadow: c('0 6px 14px -6px #efd39acc') },
  nextKick: { fontFamily: fonts.bold, fontSize: 9.5, lineHeight: 13, letterSpacing: 1.2, textTransform: 'uppercase', color: c('#5b4519') },
  nextTitle: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 21, lineHeight: 25, color: lux.night },
  unlock: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  unlockText: { flex: 1, fontFamily: fonts.bold, fontSize: 13.5, lineHeight: 20, color: plinth.read },
  was: { textDecorationLine: 'line-through', opacity: 0.72 },
  actions: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderColor: c('#d8b86a33'), paddingTop: 12 },
}));
