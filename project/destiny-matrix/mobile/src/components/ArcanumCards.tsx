import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ArcanumImage } from './ArcanumImage';
import { useNavigate } from './AppLink';
import { colors, fonts } from './ui';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';

export interface ArcanumCardItem { arcanum: number; label: string; href?: string; caption?: string }

/** The same deck and captions as the website, measured inside their actual panel. */
// A caption that already starts with the card's number (a locked chapter labels cards by number) is not prefixed again.
export const cardLabel = (card: { arcanum: number; label: string }) =>
  new RegExp(`^${card.arcanum}(?:\\s|$)`).test(card.label) ? card.label : `${card.arcanum} · ${card.label}`;

export function ArcanumCards({ cards, columns, maxWidth = 150, luxury = false }: {
  cards: ArcanumCardItem[]; columns?: 1 | 2 | 3 | 4; maxWidth?: number; luxury?: boolean;
}) {
  const navigate = useNavigate();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(280);
  const count = columns ?? (cards.length === 1 ? 1 : cards.length === 3 && width / Math.max(1, fontScale) >= 330 ? 3 : 2);
  // Leave one logical pixel per cell for Yoga's device-pixel rounding.
  const cellWidth = Math.max(40, Math.floor((width - (count - 1) * 12) / count) - 1);
  return <View testID="arcanum-grid" style={s.grid} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {cards.map((card, i) => {
      const label = cardLabel(card);
      return <Pressable key={`${card.arcanum}-${i}`} accessibilityRole={card.href ? 'link' : undefined}
        accessibilityLabel={card.caption ? `${label}. ${card.caption}` : label} disabled={!card.href} testID={`arcanum-card-${card.arcanum}-${i}`}
        onPress={() => { if (card.href) void navigate(card.href).catch(error => Alert.alert(String(error.message))); }}
        style={[s.cell, { width: cellWidth }]}>
        <View style={luxury && { borderRadius: 7, boxShadow: c('0 10px 16px -8px #4a3a1a80, 0 0 20px #d6bb7e45') }}>
          <ArcanumImage n={card.arcanum} width={Math.min(maxWidth, cellWidth)} decorative />
        </View>
        <Text style={[s.caption, luxury && { color: lux.goldDark }]}>{label}</Text>
        {!!card.caption && <Text style={s.hint}>{card.caption}</Text>}
      </Pressable>;
    })}
  </View>;
}

const s = themed(() => StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center', width: '100%', paddingVertical: 8 },
  cell: { alignItems: 'center', gap: 9, minWidth: 0, paddingBottom: 6 },
  caption: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 18, lineHeight: 21, color: colors.ink, textAlign: 'center' },
  hint: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted, textAlign: 'center' },
}));
