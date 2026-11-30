import { useRef, useState, type ComponentRef } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { D } from '@/lib/i18n';
import { arcanumTitle } from '../daily/arcanumTitles';
import { useApp } from '../state/AppState';
import { useDesign } from '../state/Design';
import { useNavigate } from './AppLink';
import { ArcanumImage } from './ArcanumImage';
import { Icon } from './BrandArt';
import { TabHeading } from './TabHeading';
import { Body, fonts } from './ui';
import { LinearGradient } from 'expo-linear-gradient';
import { LuxCard, Ornament } from './lux/Surfaces';
import { lux } from './lux/palette';
import { c, themed } from '../theme/scheme';
import { CARD } from './cardSize';
import { SwipeLock } from '../native/SwipeLock';
import { useWhyRender } from '../perf/PerformanceLogger';

function Section({ title }: { title: string }) {
  return <View style={{ gap: 6 }}>
    <Text accessibilityRole="header" style={s.section}>{title}</Text>
    <View style={{ width: 120 }}><Ornament /></View>
  </View>;
}

interface LibraryLink { href: string; label: string }
type Kind = keyof typeof D.encSections;
const topicCards: Partial<Record<Kind, number>> = {
  arc: 1, sec: 2, pts: 17, chk: 14, tls: 9, yer: 10, cmp: 6, ptl: 15, art: 5,
};

// The site's encyclopedia index: arcana, sections, then «Статьи». Only the arcana rail is dark.
// The page holds only what is on screen: 22 cards with three shadows each, nine tiles and two dozen article rows were
// all drawn again whenever a screen was pushed over «Знания» (the slide ended on a 100–120 ms frame). The rail mounts
const TILE = 262;
const TAB_BAR = 90;
// the cards near the view; the sections and articles come once the page is scrolled (`below`), a spacer stands for them.
export function LibraryTopics({ links, articles = [], articlesTitle, below = true }: { links: LibraryLink[]; articles?: LibraryLink[]; articlesTitle?: string; below?: boolean }) {
  useWhyRender('LibraryTopics', { links, articles, articlesTitle, below });
  const { locale, t } = useApp();
  const { design } = useDesign();
  const navigate = useNavigate();
  const { fontScale, height } = useWindowDimensions();
  const [query, setQuery] = useState('');
  const [width, setWidth] = useState(280);
  const columns = width / Math.max(1, fontScale) < 280 ? 1 : 2;
  // before any scroll a phone shows one row of tiles; a tall tablet shows more, so they are drawn at once, not as a blank spacer
  const topicsRef = useRef<ComponentRef<typeof View>>(null);
  const [firstRows, setFirstRows] = useState(1);
  const cellWidth = columns === 1 ? width : Math.floor((width - 12) / 2) - 1;
  const needle = query.trim().toLocaleLowerCase(locale);
  const arcana = Array.from({ length: 22 }, (_, i) => ({
    n: i + 1, label: arcanumTitle(locale, i + 1), href: `/encyclopedia/arcanum/${i + 1}`,
  }));
  const topics = links.map((link, index) => {
    const entry = (Object.entries(D.encSections) as [Kind, typeof D.encSections[Kind]][])
      .find(([, item]) => item.title[locale] === link.label);
    return { ...link, n: topicCards[entry?.[0] ?? 'art'] ?? 5, index };
  });
  const found = [
    ...arcana.filter(card => `${card.n} ${card.label}`.toLocaleLowerCase(locale).includes(needle)),
    ...topics.filter(topic => topic.label.toLocaleLowerCase(locale).includes(needle)),
    ...articles.filter(item => item.label.toLocaleLowerCase(locale).includes(needle)).map(item => ({ ...item, n: topicCards.art ?? 5 })),
  ];
  const go = (href: string) => {
    // /year is the website's reference hub and the app's calculator.
    void navigate(href === '/year' ? '/encyclopedia/year' : href)
      .catch(error => Alert.alert(String(error.message)));
  };
  return <View testID="design-library" style={{ gap: 22 }}>
    <TabHeading luxury title={t('Знания', 'Library')} />
    <View style={s.searchBox}>
      <LinearGradient pointerEvents="none" colors={[c('#fffef9'), lux.paper, c('#f4e8cf')]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: 16 }]} />
      <Icon name="book" size={20} color={lux.gold} />
      <TextInput testID="library-search" value={query} onChangeText={setQuery}
        accessibilityLabel={t('Поиск по энциклопедии', 'Search the encyclopedia')}
        placeholder={t('Аркан, число или тема', 'Arcanum, number or topic')}
        placeholderTextColor={design.muted} autoCorrect={false} returnKeyType="search" style={s.search} />
      {!!query && <Pressable accessibilityRole="button" accessibilityLabel={t('Очистить поиск', 'Clear search')}
        onPress={() => setQuery('')} style={s.clear}><Text style={s.clearText}>×</Text></Pressable>}
    </View>
    {needle ? <View testID="library-search-results" style={{ gap: 12 }}>
      <Text accessibilityRole="header" style={s.section}>{t('Найдено', 'Results')} · {found.length}</Text>
      {found.map((item, index) => <Pressable key={`${item.href}-${index}`} accessibilityRole="link"
        accessibilityLabel={item.label} onPress={() => go(item.href)} style={s.result}>
        <ArcanumImage n={item.n} width={CARD.s} decorative />
        <Text style={[s.resultTitle, { flex: 1 }]}>{item.label}</Text>
        <Icon name="arrow" color={design.accent} size={17} />
      </Pressable>)}
      {!found.length && <Body muted>{t('Ничего не найдено', 'No results found')}</Body>}
    </View> : <>
      <View style={{ gap: 12 }}>
        <Section title={t('Арканы', 'Arcana')} />
        <View style={s.rail}>
          <SwipeLock mode="row"><FlatList testID="library-arcana" horizontal data={arcana} keyExtractor={card => String(card.n)}
            showsHorizontalScrollIndicator={false} contentContainerStyle={s.railContent} initialNumToRender={4} maxToRenderPerBatch={3} windowSize={3}
            renderItem={({ item: card }) => <Pressable testID={`library-arcanum-${card.n}`}
              accessibilityRole="link" accessibilityLabel={`${card.n} · ${card.label}`}
              onPress={() => go(card.href)} style={({ pressed }) => [{ width: (CARD.m + 16) * Math.max(1, fontScale), gap: 6, alignItems: 'center' }, pressed && { transform: [{ scale: 0.95 }] }]}>
              <View style={s.cardGlow}><ArcanumImage n={card.n} width={CARD.m} decorative /></View>
              <Text style={s.cardNumber}>{card.n}</Text>
              <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} style={s.cardTitle}>{card.label}</Text>
            </Pressable>} /></SwipeLock>
        </View>
      </View>
      <View style={{ gap: 12 }}>
        <Section title={t('Разделы', 'Topics')} />
        <View testID="library-topics" ref={topicsRef} onLayout={event => {
          setWidth(event.nativeEvent.layout.width);
          topicsRef.current?.measureInWindow((_x, y) => setFirstRows(Math.max(1, Math.ceil((height - y - TAB_BAR) / TILE))));
        }} style={s.grid}>
          {(below ? topics : topics.slice(0, columns * firstRows)).map(topic => {
            const inner = <>
              <View style={{ alignSelf: 'center', transform: [{ rotate: '-6deg' }], boxShadow: c('0 8px 14px -8px #4a3a1a70') }}>
                <ArcanumImage n={topic.n} width={CARD.m} decorative />
              </View>
              <Text style={s.topicTitle}>{topic.label}</Text>
              <View style={{ alignSelf: 'flex-end' }}><Icon name="arrow" color={lux.gold} size={15} /></View>
            </>;
            return <Pressable key={`${topic.href}-${topic.index}`}
              testID={`library-topic-${topic.index}`} accessibilityRole="link" accessibilityLabel={topic.label}
              onPress={() => go(topic.href)} style={({ pressed }) => [{ width: cellWidth, alignSelf: 'stretch', flexDirection: 'column' }, pressed && { transform: [{ scale: 0.97 }], opacity: 0.85 }]}>
              <LuxCard style={s.tile}>{inner}</LuxCard>
            </Pressable>;
          })}
        </View>
      </View>
      {!below && <View testID="library-later" style={{ height: Math.max(0, Math.ceil(topics.length / columns) - firstRows) * TILE + (articles.length ? 60 + articles.length * 52 : 0) }} />}
      {below && articles.length > 0 && <View testID="library-articles" style={{ gap: 12 }}>
        <Section title={articlesTitle ?? t('Статьи', 'Articles')} />
        <LuxCard style={{ gap: 0, paddingVertical: 4 }}>
          {articles.map((item, index) => <Pressable key={item.href} testID={`library-article-${index}`} accessibilityRole="link"
            accessibilityLabel={item.label} onPress={() => go(item.href)}
            style={({ pressed }) => [s.article, index > 0 && s.articleLine, pressed && { opacity: 0.6 }]}>
            <Text style={s.articleTitle}>{item.label}</Text>
            <Icon name="arrow" color={lux.gold} size={15} />
          </Pressable>)}
        </LuxCard>
      </View>}
    </>}
  </View>;
}

const s = themed(() => StyleSheet.create({
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16,
    backgroundColor: lux.paper, borderColor: c('#c8ac70'), borderWidth: 1, borderRadius: 16,
    boxShadow: c('0 10px 20px -12px #66502555') },
  section: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 30, lineHeight: 36, color: lux.ink },
  rail: { borderRadius: 24, overflow: 'hidden', backgroundColor: c('#0b3a3c'), borderWidth: 1, borderColor: c('#b69a5c80'),
    boxShadow: c('0 18px 30px -18px #05272fcc') },
  railContent: { gap: 2, paddingHorizontal: 10, paddingTop: 16, paddingBottom: 12 },
  cardGlow: { borderRadius: 5, boxShadow: c('0 0 18px #efd39a50, 0 10px 14px -8px #00000090, 0 0 0 1px #d6bb7e') },
  cardNumber: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 23, lineHeight: 25, color: c('#efe6cf'), marginTop: 2 },
  search: { flex: 1, minWidth: 0, minHeight: 52, fontFamily: fonts.body, fontSize: 14, color: c('#252c35') },
  clear: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  clearText: { fontFamily: fonts.body, fontSize: 24, color: c('#087b75') },
  cardTitle: { fontFamily: fonts.body, fontSize: 11, lineHeight: 15, color: c('#d4dee4'), textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 12 },
  tile: { flex: 1, padding: 16, gap: 12, justifyContent: 'space-between' },
  topicTitle: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 23, lineHeight: 28, color: c('#243632') },
  result: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14,
    backgroundColor: lux.paper, borderColor: c('#d6bb7e'), borderWidth: 1, borderRadius: 14,
    boxShadow: c('0 8px 16px -12px #66502560') },
  resultTitle: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 24, lineHeight: 30, color: c('#243632') },
  article: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 12 },
  articleLine: { borderTopWidth: 1, borderTopColor: c('#d6bb7e66') },
  articleTitle: { flex: 1, fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 19, lineHeight: 24, color: c('#243632') },
}));
