import { useContext, useEffect, useRef, useState, type ComponentRef } from 'react';
import { NavigationContext } from 'expo-router/react-navigation';
import { Alert, Pressable, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { D } from '@/lib/i18n';
import { isMobileArticle, type ContentBlock, type MobileArticle } from '@/lib/mobileContentContract';
import { forLocale as navigationForLocale } from '@/lib/encyclopediaNavigation';
import { useRemote } from '../state/useRemote';
import { useApp } from '../state/AppState';
import { arcanumTitle } from '../daily/arcanumTitles';
import { DesignSurface, useDesign } from '../state/Design';
import { useNavigate } from './AppLink';
import { MatrixMap } from './MatrixMap';
import { ArcanumImage } from './ArcanumImage';
import { ArcanumCards } from './ArcanumCards';
import { LibraryTopics } from './LibraryTopics';
import { Action, Body, Page, Paper, RemoteStatus, RichText, colors, fonts } from './ui';
import { GoldText, LuxCard, LuxSkeleton, NightSurface, Ornament, Reveal, TarotCard, lux } from './lux';
import { c, themed } from '../theme/scheme';
import type { JumpTarget } from './today/scroll';
import { ReaderAnchor, ReaderPage, useReaderSections } from './ReaderNavigation';
import { useWhyRender } from '../perf/PerformanceLogger';
import { useDrawInSteps } from './drawInSteps';

const PORTION = 3;

// This reader uses the shared public cache. Private reports have their own
// account-scoped reader and must never be admitted by this cache's guard.
const isPublicArticle = (value: unknown): value is MobileArticle => isMobileArticle(value) && value.access === 'public';

type ArticleLink = Extract<ContentBlock, { type: 'link' }>;
function linkArcana(href: string): number[] {
  const match = /^(?:\/encyclopedia\/(?:arcanum|compatibility)|\/year)\/(\d{1,2})(?:\?|$)/.exec(href)
    ?? /^\/encyclopedia\/(?:combination|karmic-tail|compatibility\/tails)\/(\d{1,2}(?:-\d{1,2}){1,2})(?:\?|$)/.exec(href);
  const numbers = match?.[1].split('-').map(Number) ?? [];
  return numbers.every(n => n >= 1 && n <= 22) ? numbers : [];
}
function Links({ links }: { links: ArticleLink[] }) {
  const navigate = useNavigate();
  const { design } = useDesign();
  if (links.length >= 4 && links.every(link => linkArcana(link.href).length === 1)) {
    return <Paper style={{ padding: 8 }}><ArcanumCards luxury columns={2} cards={links.map(link => ({ arcanum: linkArcana(link.href)[0], label: link.label, href: link.href, caption: link.caption }))} /></Paper>;
  }
  return <DesignSurface kind="paper"><View style={s.links}>{links.map((link, index) => {
    const numbers = link.href === '/encyclopedia/arcanum' ? [1, 2, 3] : linkArcana(link.href);
    return <Pressable key={`${link.href}-${index}`} accessibilityRole="link" accessibilityLabel={link.caption ? `${link.label}. ${link.caption}` : link.label}
      onPress={() => { void navigate(link.href).catch(error => Alert.alert(String(error.message))); }} style={[s.linkRow, { backgroundColor: design.paper }]}>
      {numbers.length > 0 && <View style={s.miniatures}>{numbers.map((n, i) => <ArcanumImage key={i} n={n} width={numbers.length === 1 ? 44 : 32} decorative />)}</View>}
      <View style={{ flex: 1 }}><Text style={s.linkLabel}>{link.label}</Text>
        {!!link.caption && <Text style={s.linkCaption}>{link.caption}</Text>}</View>
      <Text style={s.arrow} accessible={false}>›</Text>
    </Pressable>;
  })}</View></DesignSurface>;
}
type CatalogGroup = { title?: string; links: ArticleLink[] };
// The section's own list, as /api/content marks it: its head, its group headings and its items
const inList = (block: ContentBlock) => (block.type === 'heading' || block.type === 'paragraph' || block.type === 'link') && block.list !== undefined;
function catalogParts(blocks: ContentBlock[]) {
  const links = blocks.filter((block): block is ArticleLink => block.type === 'link' && block.list !== undefined);
  const head = blocks.filter(block => (block.type === 'heading' || block.type === 'paragraph') && block.list === 'head');
  const groups: CatalogGroup[] = [];
  for (const link of links) {
    const title = link.list?.group;
    if (groups.at(-1)?.title !== title || !groups.length) groups.push({ title, links: [] });
    groups[groups.length - 1].links.push(link);
  }
  return { head, links, groups: groups.some(group => group.title) ? groups : [] };
}
// the site's 22×22 table of couples: one arcanum picked is its row and its column
const pairOf = (href: string) => /\/combination\/(\d{1,2})-(\d{1,2})$/.exec(href)?.slice(1).map(Number);
function Catalog({ links, head = [], groups = [] }: { links: ArticleLink[]; head?: ContentBlock[]; groups?: CatalogGroup[] }) {
  const { t } = useApp();
  const { design } = useDesign();
  const [limit, setLimit] = useState(24);
  const [arcanum, setArcanum] = useState<number | null>(null);
  const pairs = links.length > 0 && links.every(link => pairOf(link.href));
  const filtered = links.filter(link => !arcanum || pairOf(link.href)!.includes(arcanum));
  let left = limit;
  const shown = !groups.length ? [] : groups.flatMap(group => {
    if (left <= 0) return [];
    const part = group.links.slice(0, left);
    left -= part.length;
    return [{ ...group, links: part }];
  });
  return <View style={s.catalog}>
    {head.map((block, i) => <Block key={i} block={block} />)}
    {pairs && <View testID="combination-picker" style={s.picker}>{Array.from({ length: 22 }, (_, i) => i + 1).map(n =>
      <Pressable key={n} testID={`combination-pick-${n}`} accessibilityRole="button" accessibilityState={{ selected: arcanum === n }}
        onPress={() => { setArcanum(value => value === n ? null : n); setLimit(24); }}
        style={[s.pick, { borderColor: design.border, backgroundColor: arcanum === n ? colors.teal : design.paper }]}>
        <Text style={[s.pickText, arcanum === n && { color: colors.white }]}>{n}</Text>
      </Pressable>)}</View>}
    {shown.length ? shown.map((group, i) => <View key={i} style={s.catalog}>
      {!!group.title && <GoldText style={[s.heading, s.subheading]}>{group.title}</GoldText>}
      <Links links={group.links} />
    </View>) : filtered.length ? <Links links={filtered.slice(0, limit)} /> : <Body muted>{t('Ничего не найдено', 'No results found')}</Body>}
    {filtered.length > limit && <Action secondary title={t('Показать ещё', 'Show more')} onPress={() => setLimit(value => value + 24)} />}
  </View>;
}

function Block({ block, waite }: { block: ContentBlock; waite?: number }) {
  const { locale } = useApp();
  switch (block.type) {
    case 'paragraph': return <RichText text={block.text} />;
    case 'heading': return <View style={block.level === 2 ? s.sectionHead : s.subsectionHead}>
      {block.level === 2 && <Ornament />}
      <GoldText style={[s.heading, block.level === 3 && s.subheading]}>{block.text}</GoldText>
      {waite !== undefined && <View style={s.waite}><ArcanumImage n={waite} width={156} waite />
        <Text style={s.linkCaption}>{D.encArcanum.waiteCaption[locale](arcanumTitle(locale, waite))}</Text></View>}
    </View>;
    case 'link': return <Links links={[block]} />;
    case 'list': return <View style={s.list}>{block.items.map((item, i) => <RichText key={i} text={`${block.ordered ? `${i + 1}.` : '•'} ${item}`} />)}</View>;
    case 'matrix': return <Paper style={{ padding: 12 }}><MatrixMap points={block.points} highlight={block.highlight} /></Paper>;
    case 'cards': return <Paper style={{ padding: 10 }}><ArcanumCards luxury cards={block.cards} /></Paper>;
    // Decision 33: a row is a card «column: value», nothing hides behind a sideways swipe
    case 'table': return <View testID="article-table" style={{ gap: 10 }}>
      {block.rows.map((row, i) => <DesignSurface key={i} kind="paper"><View style={[s.tableCard, { borderColor: lux.line }]}>
        {row.map((cell, j) => <View key={j} style={[s.tableField, j > 0 && { borderTopWidth: 1, borderColor: lux.line }]}>
          {!!block.head[j] && <Text style={s.tableLabel}>{block.head[j]}</Text>}
          <RichText text={cell} />
        </View>)}
      </View></DesignSurface>)}
    </View>;
  }
}
function Blocks({ blocks, arcanum, anchor, anchorRef }: { blocks: ContentBlock[]; arcanum?: number; anchor?: string; anchorRef?: JumpTarget }) {
  const waiteAt = blocks.findIndex(block => block.type === 'heading' && /Уэйт|Waite/i.test(block.text));
  const result = [];
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.type === 'link') {
      const start = i, links: ArticleLink[] = [block];
      while (blocks[i + 1]?.type === 'link') links.push(blocks[++i] as ArticleLink);
      result.push(result.length < 6 ? <Reveal key={start}><Links links={links} /></Reveal> : <Links key={start} links={links} />);
    } else {
      const item = <Block block={block} waite={i === waiteAt ? arcanum : undefined} />;
      const at = block.type === 'heading' && block.text === anchor ? anchorRef : undefined;
      result.push(result.length < 6 ? <Reveal key={i}>{item}</Reveal> : <View key={i} ref={at}>{item}</View>);
    }
  }
  return <View style={s.prose}>{result}</View>;
}
// The site's contents column (h2 of the article) as the reader's contents, the way a matrix reading is read
function sectionsOf(blocks: ContentBlock[]) {
  const intro: ContentBlock[] = [], sections: { key: string; title: string; blocks: ContentBlock[] }[] = [];
  for (const block of blocks) {
    if (block.type === 'heading' && block.level === 2) sections.push({ key: `s${sections.length + 1}`, title: block.toc ?? block.text, blocks: [block] });
    else (sections.at(-1)?.blocks ?? intro).push(block);
  }
  return { intro, sections };
}
// every item of the contents carries arcana (owner's rule 22.11.2026): those its section shows or links to,
// otherwise the article's own
const sectionArcana = (blocks: ContentBlock[]) => blocks.flatMap(block => block.type === 'cards' ? block.cards.map(card => card.arcanum)
  : block.type === 'link' ? linkArcana(block.href) : []);
const articleFan = (list: number[]) => [...new Set(list.filter(n => n >= 1 && n <= 22))].slice(0, 3).map(n => ({ arcanum: n }));
function ArticleSections({ path, sections, arcanum, anchor, anchorRef, own = [], scrolled }: { path: string; sections: ReturnType<typeof sectionsOf>['sections']; arcanum?: number; anchor?: string; anchorRef?: JumpTarget; own?: number[]; scrolled: { current: number } }) {
  const main = articleFan([...(arcanum ? [arcanum] : []), ...own, ...sections.flatMap(section => sectionArcana(section.blocks))]);
  const reader = useReaderSections(sections.map(({ key, title, blocks }) => {
    const shown = articleFan(sectionArcana(blocks));
    return { key, title, positions: shown.length ? shown : main };
  }), path);
  // a whole section per step still cost 70 ms frames: blocks come in portions across the sections; a section chosen
  // in the contents, or a part to scroll to, brings everything up to it at once
  const offsets = sections.map((_, i) => sections.slice(0, i).reduce((n, section) => n + section.blocks.length, 0));
  const total = sections.reduce((n, section) => n + section.blocks.length, 0);
  const asked = sections.findIndex(section => section.key === reader?.openKey);
  const upTo = anchor ? total : asked >= 0 ? offsets[asked] + sections[asked].blocks.length : 0;
  const shown = useDrawInSteps(Math.ceil(total / PORTION), scrolled, { floor: Math.ceil(upTo / PORTION) }) * PORTION;
  return <>{sections.map((section, i) => offsets[i] < shown && <ReaderAnchor key={section.key} sectionKey={section.key} open>
    <Blocks blocks={section.blocks.slice(0, shown - offsets[i])} arcanum={arcanum} anchor={anchor} anchorRef={anchorRef} />
  </ReaderAnchor>)}</>;
}

// The article mounts after the push animation: mounting it inside the first frames stalls the slide.
function useTransitionSettled() {
  const navigation = useContext(NavigationContext);
  const [settled, setSettled] = useState(!navigation);
  useEffect(() => {
    if (settled || !navigation) return;
    const done = () => setSettled(true);
    const off = navigation.addListener('transitionEnd' as never, done);
    const timer = setTimeout(done, 650);
    return () => { off(); clearTimeout(timer); };
  }, [navigation, settled]);
  return settled;
}

export function Article({ path, tab = false }: { path: string; tab?: boolean }) {
  useWhyRender('Article', { path, tab });
  const { locale, t } = useApp();
  const settled = useTransitionSettled();
  const remote = useRemote(`/content?path=${encodeURIComponent(path)}`, isPublicArticle);
  const article = remote.data?.access === 'public' ? remote.data : undefined;
  const first = article?.blocks[0];
  const heroCards = first?.type === 'cards' ? first.cards : undefined;
  const arcanum = /^\/encyclopedia\/arcanum\/(\d{1,2})(?:\?|$)/.exec(path)?.[1];
  const arcanumHero = arcanum && heroCards?.length === 1 ? heroCards[0] : undefined;
  const stackedHero = !!arcanumHero;
  const articlePath = (article?.path ?? path).split('?')[0];
  const isLibrary = articlePath === '/encyclopedia';
  const catalog = isLibrary ? article?.blocks.filter((block): block is ArticleLink => block.type === 'link') ?? [] : [];
  const parts = catalogParts(article && !isLibrary ? article.blocks : []);
  const listed = parts.links;
  const isCatalog = isLibrary || listed.length > 0;
  const body = (heroCards ? article?.blocks.slice(1) : article?.blocks)?.filter(block => !inList(block) && !(isLibrary && block.type === 'link')) ?? [];
  // the library index sends its sections first and its articles after the «Статьи» heading
  const libraryHead = isLibrary && article ? article.blocks.findIndex(block => block.type === 'heading') : -1;
  const HeroSurface = arcanumHero ? NightSurface : LuxCard;
  // the site opens an arcanum page on the tab its link names («Все сочетания 1 аркана»); the app scrolls to that part
  const part = arcanum ? /[?&]tab=(combos|where)(?:&|$)/.exec(path)?.[1] : undefined;
  const anchor = part ? (part === 'combos' ? D.encArcanum.tabCombos : D.encArcanum.tabWhere)[locale] : undefined;
  const scrollRef = useRef<ScrollViewInstance>(null), anchorRef: JumpTarget = useRef<ComponentRef<typeof View>>(null);
  const scrolled = useRef(0);
  const [down, setDown] = useState(false);
  useEffect(() => {
    if (!anchor || !article || !settled) return;
    const id = setTimeout(() => {
      const page = scrollRef.current as unknown as { getInnerViewRef?: () => unknown; scrollTo: (o: { y: number; animated: boolean }) => void } | null;
      const content = page?.getInnerViewRef?.();
      if (!page || !content || !anchorRef.current) return;
      anchorRef.current.measureLayout(content as never, (_x: number, y: number) => page.scrollTo({ y: Math.max(0, y - 12), animated: true }), () => {});
    }, 400);
    return () => clearTimeout(id);
  }, [anchor, article, settled]);
  const split = sectionsOf(body);
  const reading = !isLibrary && !isCatalog && split.sections.length >= 2;
  // an article without sections comes in portions of blocks
  const portions = useDrawInSteps(Math.ceil(body.length / PORTION), scrolled, { active: settled && !!article && !reading, floor: anchor ? Infinity : 0 });
  const pageProps = { reveal: true, tab, scrollRef, scene: isLibrary ? 'library' as const : undefined, title: article || isLibrary ? undefined : t('Энциклопедия', 'Encyclopedia'),
    onScroll: (event: { nativeEvent: { contentOffset: { y: number } } }) => {
      scrolled.current = Date.now();
      if (!down && event.nativeEvent.contentOffset.y > 24) setDown(true);
    } };
  const content = <>
    {isLibrary && <LibraryTopics
      links={article ? catalog.filter(link => libraryHead < 0 || article.blocks.indexOf(link) < libraryHead) : navigationForLocale(locale).ENCYCLOPEDIA_SECTIONS.flatMap(item => 'hub' in item ? [{ href: item.hub, label: item.title }] : [])}
      articles={article && libraryHead >= 0 ? catalog.filter(link => article.blocks.indexOf(link) > libraryHead) : []}
      articlesTitle={libraryHead >= 0 && article?.blocks[libraryHead].type === 'heading' ? article.blocks[libraryHead].text : undefined}
      below={down} />}
    <RemoteStatus {...remote} />
    {article && !isLibrary && !settled && <LuxSkeleton />}
    {article && !isLibrary && settled && <>
      {!isLibrary && <HeroSurface><View testID="article-hero" style={[s.hero, stackedHero && s.heroStacked]}>
        {arcanumHero && <View testID="article-card-intro" style={s.cardIntro}>
          <TarotCard n={arcanumHero.arcanum} width={168} />
          <Text style={[s.eyebrow, { color: lux.goldLight }]}>{arcanumHero.arcanum} · {arcanumHero.label}</Text>
        </View>}
        <View testID="article-heading" style={[s.heroText, stackedHero && s.heroTextFull]}>
          <GoldText light={!!arcanumHero} style={[s.title]}>{arcanumHero ? arcanumTitle(locale, arcanumHero.arcanum) : article.title}</GoldText>
        </View>
      </View><Ornament light={!!arcanumHero} /></HeroSurface>}
      {!arcanumHero && heroCards && <Paper style={{ padding: 10 }}><ArcanumCards luxury cards={heroCards} /></Paper>}
      {!isCatalog && !!article.lead && <RichText text={article.lead} />}
      {listed.length > 0 && !isLibrary && <Catalog key={articlePath} links={listed} head={parts.head} groups={parts.groups} />}
      {isCatalog && !!article.lead && <View testID="catalog-reference" style={s.reference}>
        <GoldText style={[s.heading]}>{t('О разделе', 'About this section')}</GoldText>
        <RichText text={article.lead} />
      </View>}
      {reading ? <>
        {split.intro.length > 0 && <Blocks blocks={split.intro} arcanum={arcanum ? Number(arcanum) : undefined} />}
        <ArticleSections path={articlePath} sections={split.sections} arcanum={arcanum ? Number(arcanum) : undefined} anchor={anchor} anchorRef={anchorRef}
          own={heroCards?.map(card => card.arcanum) ?? []} scrolled={scrolled} />
      </> : <Blocks blocks={body.slice(0, portions * PORTION)} arcanum={arcanum ? Number(arcanum) : undefined} anchor={anchor} anchorRef={anchorRef} />}
    </>}
  </>;
  return reading
    ? <ReaderPage {...pageProps} readerKey={`article:${articlePath}`} restorePosition={false} contentsTitle={article?.title}
        sectionsLabel={t('Разделы статьи', 'Article sections')} statuses={false}>{content}</ReaderPage>
    : <Page {...pageProps}>{content}</Page>;
}

const s = themed(() => StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  heroStacked: { flexDirection: 'column', alignItems: 'stretch' },
  cardIntro: { alignItems: 'center', gap: 18 },
  heroText: { flex: 1, minWidth: 0, gap: 8 },
  heroTextFull: { flex: 0, width: '100%' },
  title: { fontSize: 34, lineHeight: 40, textAlign: 'center' },
  eyebrow: { fontFamily: fonts.bold, color: colors.teal, fontSize: 11, lineHeight: 16, letterSpacing: 0.7 },
  reference: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 22, gap: 12 },
  prose: { gap: 18 },
  sectionHead: { paddingTop: 10, marginTop: 8, gap: 14 },
  subsectionHead: { paddingTop: 6, gap: 12 },
  heading: { fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 29, lineHeight: 35, paddingBottom: 2, color: lux.goldDark },
  subheading: { fontSize: 23, lineHeight: 29 },
  list: { gap: 10, paddingLeft: 6 },
  waite: { alignItems: 'center', gap: 6, paddingVertical: 8 },
  links: { gap: 9 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: c('#d6bb7e'), backgroundColor: colors.paper, boxShadow: c('0 8px 16px -12px #66502560') },
  miniatures: { flexDirection: 'row', gap: 3 },
  linkLabel: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.ink },
  picker: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pick: { width: 40, height: 36, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pickText: { fontFamily: fonts.bold, fontSize: 14, color: colors.ink, fontVariant: ['lining-nums'] },
  linkCaption: { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18, color: colors.muted },
  arrow: { color: colors.gold, fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 26 },
  linkNumber: { width: 28, color: colors.gold, fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 24 },
  catalog: { gap: 16 },
  tableCard: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4 },
  tableField: { paddingVertical: 9, gap: 2 },
  tableLabel: { fontFamily: fonts.bold, fontSize: 10.5, lineHeight: 16, letterSpacing: 1, textTransform: 'uppercase', color: lux.muted },
}));
