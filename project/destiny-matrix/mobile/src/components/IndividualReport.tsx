import { useRef, useState, type ReactNode } from 'react';
import { ShownError, report } from '../native/report';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import chakraLevels from '@/lib/__fixtures__/chakras.json';
import { forLocale as arcanaForLocale } from '@/lib/arcana';
import type { Paragraph } from '@/lib/contentReader';
import {
  CHAPTER_LABEL, CHILD_LABEL, individualDates, individualKind, isChildMatrix, type ChapterKind, type Finding, type ForecastPoints,
  type Formula, type FormulaItem, type IndividualArticle, type IndividualCard, type IndividualReading, type IndividualReport as Report,
  type IndividualSection, type ReportBlock, type SelfCheckItem, type TimelineItem,
} from '@/lib/individualReading';
import { lettersOf } from '@/lib/individualLinks';
import { matrixSchemeCaption, schemeLabel, yearSchemeCaption } from '@/lib/individualSchemes';
import { forLocale as matrixForLocale, type Matrix } from '@/lib/matrix';
import { monthPoints, yearPoints } from '@/lib/yearMatrix';
import { useApp } from '../state/AppState';
import { isUrl } from '../native/contracts';
import { lettersArticle } from '../native/personalReading';
import { privateDir } from '../native/cache';
import { ArcanumCards } from './ArcanumCards';
import { ArcanumImage } from './ArcanumImage';
import { useNavigate } from './AppLink';
import { GoldScheme, type SchemeKind } from './GoldScheme';
import { CorpusParagraph, Longform } from './ReadingSections';
import { ReaderAnchor, ReaderContentsButton, ReaderPage, useReader, useReaderSections } from './ReaderNavigation';
import { Action, Body, Heading, RichText, colors, fonts } from './ui';
import { GoldText, LuxCard, Ornament, lux } from './lux';
import { AfterArrival } from './AfterArrival';
import { useDrawInSteps } from './drawInSteps';
import { useDesign } from '../state/Design';
import { c, themed } from '../theme/scheme';

// The individual reading drawn natively, chapter by chapter as the site's IndividualReportView
// (web/components/account/IndividualReportView.tsx), with the reader's contents like every other reading.

const PAIR_LABEL: Partial<Record<ChapterKind, [string, string]>> = {
  key: ['Ключ пары', 'The key of the couple'], talents: ['Что каждый приносит в пару', 'What each brings to the couple'],
  character: ['Пара глазами других и изнутри', 'The couple seen from outside and within'], body: ['Что вас наполняет', 'What fills you up'],
  money: ['Деньги пары', 'The couple’s money'], relations: ['Отношения и общие цели', 'Relationship and shared goals'],
  family: ['Пара как родители', 'The couple as parents'], karma: ['Задачи пары', 'The couple’s tasks'],
  close: ['Трудности и ссоры', 'Difficulties and quarrels'], selfcheck: ['Самопроверка для двоих', 'Self-check for two'],
  plan: ['План для двоих', 'Plan for two'],
};
const OPERATOR: Record<string, [string, string]> = { '+': ['плюс', 'plus'], '=': ['равно', 'equals'], '↔': ['симметрично', 'mirrors'], '→': ['переходит в', 'leads to'] };
const MONTHS: [string[], string[]] = [
  ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
];
const CHAKRA_COLUMNS = [['physics', 'Физика', 'Physics'], ['energy', 'Энергия', 'Energy'], ['emotions', 'Эмоции', 'Emotions']] as const;

type Ctx = {
  en: boolean; pair: boolean; matrix?: IndividualReading['matrix']; row: IndividualReading;
  title: (n: number) => string; values?: Record<string, number>;
  forecast?: { year: number; birth: { y: number; m: number; d: number } };
};
const arcanumHref = (n: number) => `/encyclopedia/arcanum/${n}`;
// Decision 46, as the site's cardHref: a card of the personal reading leads to its point's article when there is one
const cardHref = (ctx: Ctx, n: number, letters: readonly string[] = []) =>
  ctx.pair ? arcanumHref(n) : lettersArticle(ctx.en ? 'en' : 'ru', letters, n);
const hasForecast = (ctx: Ctx, at: ForecastPoints) => Boolean(ctx.forecast && (at.month?.points?.length || at.year?.length));

function forecastOf(row: IndividualReading) {
  const birth = typeof row.inputs?.birth === 'string' ? /^(\d{4})-(\d{2})-(\d{2})/.exec(row.inputs.birth) : null;
  return row.year && birth ? { year: row.year, birth: { y: Number(birth[1]), m: Number(birth[2]), d: Number(birth[3]) } } : undefined;
}

function Mini({ points, focus, kind, caption }: { points: Record<string, number>; focus: string[]; kind: SchemeKind; caption?: string }) {
  return <View style={s.mini}>
    <View pointerEvents="none" style={{ width: '100%' }}><GoldScheme kind={kind} values={points} focus={focus} mini label={caption ?? ''} /></View>
    {!!caption && <Text style={s.mapCaption}>{caption}</Text>}
  </View>;
}

// A card of the year or of a month shows its own matrix; a card that also stands on the personal scheme shows both.
function Maps({ ctx, at, letters }: { ctx: Ctx; at: ForecastPoints; letters: string[] }) {
  const f = ctx.forecast;
  const month = at.month?.points?.length ? at.month : null;
  const forecast = f && (month || at.year?.length) ? <Mini kind={month ? 'month' : 'year'}
    points={month ? monthPoints(f.birth, f.year, month.n) : yearPoints(f.birth, f.year)} focus={month ? month.points : at.year ?? []}
    caption={month ? (ctx.en ? `${MONTHS[1][month.n - 1]} ${f.year} matrix` : `Матрица ${MONTHS[0][month.n - 1]}`) : (ctx.en ? `${f.year} matrix` : `Матрица ${f.year} года`)} /> : null;
  const shown = letters.filter(k => ctx.values?.[k] !== undefined);
  const own = ctx.values && shown.length ? <Mini points={ctx.values} focus={shown} kind={ctx.pair ? 'pair' : 'personal'}
    caption={forecast ? (ctx.en ? 'Your matrix' : 'Ваша матрица') : undefined} /> : null;
  if (!forecast && !own) return null;
  return <View style={s.maps}>{forecast}{own}</View>;
}

function Cards({ ctx, cards }: { ctx: Ctx; cards: IndividualCard[] }) {
  return <View style={{ gap: 18 }}>{cards.map((card, j) => <View key={j} style={s.cardBlock}>
    <ArcanumCards luxury columns={1} maxWidth={150} cards={[{ arcanum: card.arcanum, label: card.label, href: cardHref(ctx, card.arcanum, card.points) }]} />
    {(Boolean(card.points?.length) || hasForecast(ctx, card)) && <Maps ctx={ctx} at={card} letters={card.points ?? []} />}
    <RichText text={card.caption} />
  </View>)}</View>;
}

function FormulaCard({ ctx, item }: { ctx: Ctx; item: FormulaItem }) {
  const navigate = useNavigate();
  return <Pressable accessibilityRole="link" accessibilityLabel={`${item.label}: ${item.arcanum} ${ctx.title(item.arcanum)}`}
    onPress={() => { void navigate(arcanumHref(item.arcanum)); }} style={({ pressed }) => [s.fcard, pressed && { opacity: 0.7 }]}>
    <Text style={s.who} numberOfLines={2}>{item.label}</Text>
    <ArcanumImage n={item.arcanum} width={68} decorative />
    <Text style={s.fname} numberOfLines={2}>{item.arcanum} {ctx.title(item.arcanum)}</Text>
  </Pressable>;
}

function FormulaView({ ctx, formula }: { ctx: Ctx; formula: Formula }) {
  const cards = formula.items.filter((item): item is FormulaItem => typeof item !== 'string');
  const month = cards.find(item => item.month?.points?.length)?.month;
  const at: ForecastPoints = month
    ? { month: { n: month.n, points: cards.flatMap(item => item.month?.n === month.n ? item.month.points : []) } }
    : { year: cards.flatMap(item => item.year ?? []) };
  return <View testID="ir-formula" style={s.formula}>
    <View style={s.formulaRow}>{formula.items.map((item, k) => typeof item === 'string'
      ? <Text key={k} style={s.op} accessibilityLabel={OPERATOR[item]?.[ctx.en ? 1 : 0] ?? item}>{item}</Text>
      : <FormulaCard key={k} ctx={ctx} item={item} />)}</View>
    <Maps ctx={ctx} at={at} letters={cards.flatMap(item => item.points ?? [])} />
    {!!formula.caption && <RichText text={formula.caption} />}
  </View>;
}

function FindingView({ ctx, finding, number }: { ctx: Ctx; finding: Finding; number: number }) {
  return <View testID="ir-finding" style={s.finding}>
    <View style={s.findingHead}><Text style={s.findingNum}>{number}</Text><View style={{ flex: 1 }}><Heading>{finding.title}</Heading></View></View>
    {finding.formula && <FormulaView ctx={ctx} formula={finding.formula} />}
    {finding.text.map((p, i) => <RichText key={i} text={p} />)}
    {!!finding.action && <View style={s.action}><RichText text={`**${ctx.en ? 'What to do: ' : 'Что делать: '}**${finding.action}`} /></View>}
  </View>;
}

function TimelineView({ ctx, items }: { ctx: Ctx; items: TimelineItem[] }) {
  const navigate = useNavigate();
  return <View style={{ gap: 14 }}>{items.map((item, i) => <View key={i} style={[s.tl, item.now && s.tlNow]}>
    <Pressable accessibilityRole="link" onPress={() => { void navigate(arcanumHref(item.arcanum)); }}><ArcanumImage n={item.arcanum} width={48} decorative /></Pressable>
    <View style={{ flex: 1, gap: 3 }}>
      <Text style={s.age}>{item.age}{item.now ? `  ·  ${ctx.en ? 'you are here' : 'вы здесь'}` : ''}</Text>
      <Text style={s.tlArcanum}>{item.arcanum} {ctx.title(item.arcanum)}</Text>
      <Text style={s.tlTitle}>{item.title}</Text>
      <RichText text={item.text} />
    </View>
  </View>)}</View>;
}

function SelfCheckView({ ctx, items }: { ctx: Ctx; items: SelfCheckItem[] }) {
  return <View style={{ gap: 18 }}>{items.map((item, i) => <View key={i} style={s.sc}>
    <ArcanumCards luxury columns={1} maxWidth={130} cards={[{ arcanum: item.arcanum, label: item.label, href: cardHref(ctx, item.arcanum, item.points) }]} />
    <Maps ctx={ctx} at={item} letters={item.points ?? []} />
    <View style={s.scCol}><Text style={[s.scLabel, { color: c('#1f7a52') }]}>{ctx.en ? 'In balance' : 'В плюсе'}</Text>
      {item.plus.map((x, k) => <RichText key={k} text={`• ${x}`} />)}</View>
    <View style={s.scCol}><Text style={[s.scLabel, { color: c('#9e3434') }]}>{ctx.en ? 'Out of balance' : 'В минусе'}</Text>
      {item.minus.map((x, k) => <RichText key={k} text={`• ${x}`} />)}</View>
  </View>)}</View>;
}

function ChakraFigure({ ctx, chakra }: { ctx: Ctx; chakra: string }) {
  const m = ctx.matrix && !('p' in ctx.matrix) ? ctx.matrix as Matrix : undefined;
  const row = !m ? undefined : chakra === 'total' ? m.chakra_totals : m.chakras?.find(r => r.key === chakra);
  if (!row) return null;
  const level = (chakraLevels as { key: string; physics: string; energy: string }[]).find(l => l.key === chakra);
  return <View style={{ gap: 10 }}>
    <ArcanumCards luxury columns={3} cards={CHAKRA_COLUMNS.map(([column, ru, en]) => ({ arcanum: row[column], label: ctx.en ? en : ru, href: arcanumHref(row[column]) }))} />
    {level && ctx.values && <Mini kind="personal" points={ctx.values} focus={[...new Set([level.physics, level.energy])]} />}
  </View>;
}

function Insert({ ctx, name }: { ctx: Ctx; name: 'chakras' | 'karmic_tail' }) {
  const inserts = ctx.row.inserts ?? {};
  if (name === 'chakras' && inserts.chakras) return <View style={s.insert}>
    <Text style={s.insertLabel}>{ctx.en ? 'From your automatic reading · chakras' : 'Из автоматического разбора · чакры'}</Text>
    <Longform value={inserts.chakras} />
  </View>;
  if (name === 'karmic_tail' && inserts.karmic_tail) {
    const tail = ctx.matrix && !('p' in ctx.matrix) ? (ctx.matrix as Matrix).karmic_tail?.join('-') : '';
    return <View style={s.insert}>
      <Text style={s.insertLabel}>{ctx.en ? 'From your automatic reading · karmic tail' : 'Из автоматического разбора · кармический хвост'}{tail ? ` ${tail}` : ''}</Text>
      {inserts.karmic_tail.paragraphs.map((p, i) => <CorpusParagraph key={i} paragraph={p} />)}
    </View>;
  }
  return null;
}

function Blocks({ ctx, blocks }: { ctx: Ctx; blocks: ReportBlock[] }) {
  let findings = 0;
  return <>{blocks.map((block, k) => {
    if (typeof block !== 'object' || 'h3' in block || 'ul' in block || 'ol' in block || 'table' in block) return <CorpusParagraph key={k} paragraph={block as Paragraph} />;
    if ('chakra' in block) return <ChakraFigure key={k} ctx={ctx} chakra={block.chakra} />;
    if ('formula' in block) return <FormulaView key={k} ctx={ctx} formula={block.formula} />;
    if ('finding' in block) return <FindingView key={k} ctx={ctx} finding={block.finding} number={++findings} />;
    if ('timeline' in block) return <TimelineView key={k} ctx={ctx} items={block.timeline} />;
    if ('selfcheck' in block) return <SelfCheckView key={k} ctx={ctx} items={block.selfcheck} />;
    if ('insert' in block) return <Insert key={k} ctx={ctx} name={block.insert} />;
    return null;
  })}</>;
}

function Section({ id, children }: { id: string; children: ReactNode }) {
  return <ReaderAnchor sectionKey={id} open><LuxCard style={s.section}>{children}</LuxCard></ReaderAnchor>;
}

function Question({ q, a, first }: { q: string; a: Paragraph[]; first: boolean }) {
  const [open, setOpen] = useState(first);
  return <View style={s.q}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={s.qHead}>
      <Text style={s.qText}>{q}</Text><Text style={s.qSign}>{open ? '−' : '+'}</Text>
    </Pressable>
    {open && <View style={{ gap: 10 }}>{a.map((p, i) => <CorpusParagraph key={i} paragraph={p} />)}</View>}
  </View>;
}

function Sources({ sources, en }: { sources: { url: string; title: string; note: string }[]; en: boolean }) {
  return <Section id="sources"><GoldText style={s.h2}>{en ? 'Sources' : 'Источники'}</GoldText>
    {sources.map((source, i) => <View key={i} style={{ gap: 4 }}>
      <Pressable accessibilityRole="link" onPress={() => { void WebBrowser.openBrowserAsync(source.url); }}><Text style={s.link}>{source.title}</Text></Pressable>
      <RichText text={source.note} />
    </View>)}
  </Section>;
}

// Every item of the contents carries arcana (owner's rule 22.11.2026): the chapter's own cards, otherwise the arcana
// it discusses, otherwise the reading's main cards
const fan = (list: number[]) => [...new Set(list.filter(n => n >= 1 && n <= 22))].slice(0, 3).map(arcanum => ({ arcanum }));
const formulaArcana = (formula?: Formula | null) => (formula?.items ?? []).flatMap(item => typeof item === 'string' ? [] : [item.arcanum]);
const blockArcana = (blocks: ReportBlock[]) => blocks.flatMap(block => typeof block !== 'object' ? []
  : 'finding' in block ? formulaArcana(block.finding.formula) : 'formula' in block ? formulaArcana(block.formula)
    : 'timeline' in block ? block.timeline.map(item => item.arcanum) : 'selfcheck' in block ? block.selfcheck.map(item => item.arcanum) : []);

function ReportBody({ ctx, report, scrolled }: { ctx: Ctx; report: Report; scrolled: { current: number } }) {
  const { en, row, pair } = ctx;
  const child = isChildMatrix(row);
  const pad = (n: number) => String(n).padStart(2, '0');
  const main = fan(report.chapters.flatMap(chapter => (chapter.cards ?? []).map(card => card.arcanum)));
  const own = (chapter: Report['chapters'][number]) => {
    const cards = fan((chapter.cards ?? []).map(card => card.arcanum));
    if (cards.length) return cards;
    const discussed = fan(blockArcana(chapter.blocks));
    return discussed.length ? discussed : main;
  };
  useReaderSections([
    { key: 'summary', title: en ? 'The main points in a minute' : 'Главное за минуту', intro: true, positions: main },
    ...report.chapters.map((chapter, i) => ({ key: `c${i + 1}`, title: chapter.h2, positions: own(chapter) })),
    ...(report.faq?.length ? [{ key: 'faq', title: en ? 'Questions and answers' : 'Вопросы и ответы', positions: main }] : []),
    ...(report.sources?.length ? [{ key: 'sources', title: en ? 'Sources' : 'Источники', positions: main }] : []),
  ], `individual:${row.id}`);
  // fifteen chapters with their schemes took seconds to draw at once: they follow one by one
  const total = report.chapters.length;
  const wanted = useReader()?.openKey;
  const asked = wanted && /^c\d+$/.test(wanted) ? Number(wanted.slice(1)) : wanted === 'faq' || wanted === 'sources' ? total : 0;
  const shown = useDrawInSteps(total, scrolled, { start: 0, floor: asked });
  return <>
    <ReaderContentsButton />
    <Section id="summary">
      <GoldText style={s.h2}>{en ? 'The main points in a minute' : 'Главное за минуту'}</GoldText>
      {report.summary.map((item, i) => <View key={i} style={s.li}><Text style={s.liNum}>{i + 1}</Text><View style={{ flex: 1 }}><RichText text={item} /></View></View>)}
    </Section>
    {report.chapters.slice(0, shown).map((chapter, i) => <Section key={i} id={`c${i + 1}`}>
      <Text style={s.kicker}>{pad(i + 1)}  {(chapter.kind === 'key' && row.year ? ['Ключ года', 'The key of the year']
        : (pair && PAIR_LABEL[chapter.kind]) || (child && CHILD_LABEL[chapter.kind]) || CHAPTER_LABEL[chapter.kind])?.[en ? 1 : 0]}</Text>
      <GoldText style={s.h2}>{chapter.h2}</GoldText>
      <View style={s.conclusion}><RichText text={chapter.conclusion} /></View>
      {Boolean(chapter.cards?.length) && <Cards ctx={ctx} cards={chapter.cards!} />}
      <Blocks ctx={ctx} blocks={chapter.blocks} />
      {Boolean(chapter.actions?.length) && <View style={s.actions}>
        <Text style={s.actionsTitle}>{en ? 'What to do with it' : 'Что с этим делать'}</Text>
        {chapter.actions!.map((action, k) => <View key={k} style={s.li}><Text style={s.liNum}>{k + 1}</Text><View style={{ flex: 1 }}><RichText text={action} /></View></View>)}
      </View>}
    </Section>)}
    {shown >= total && Boolean(report.faq?.length) && <Section id="faq">
      <GoldText style={s.h2}>{en ? 'Questions and answers' : 'Вопросы и ответы'}</GoldText>
      {report.faq!.map((q, i) => <Question key={i} q={q.q} a={q.a} first={i === 0} />)}
    </Section>}
    {shown >= total && Boolean(report.sources?.length) && <Sources sources={report.sources!} en={en} />}
  </>;
}

// the first format of the reading: sections with cards and paragraphs
function ArticleBody({ ctx, article }: { ctx: Ctx; article: IndividualArticle }) {
  const main = fan(article.sections.flatMap(section => (section.cards ?? []).map(card => card.arcanum)));
  useReaderSections(article.sections.map((section, i) => {
    const cards = fan((section.cards ?? []).map(card => card.arcanum));
    return { key: `s${i + 1}`, title: section.h2, positions: cards.length ? cards : main };
  }), `individual:${ctx.row.id}`);
  const body = (items: IndividualSection['paragraphs']) => items.map((item, k) => typeof item === 'object' && 'chakra' in item
    ? <ChakraFigure key={k} ctx={ctx} chakra={item.chakra} /> : <CorpusParagraph key={k} paragraph={item as Paragraph} />);
  return <>
    <ReaderContentsButton />
    {article.sections.map((section, i) => <Section key={i} id={`s${i + 1}`}>
      <GoldText style={s.h2}>{section.h2}</GoldText>
      {Boolean(section.cards?.length) && <Cards ctx={ctx} cards={section.cards!} />}
      {body(section.paragraphs)}
    </Section>)}
  </>;
}

function SaveActions({ row }: { row: IndividualReading }) {
  const { api, base, connection, locale, t } = useApp();
  const id = row.public_id ?? String(row.id);
  async function pdf() {
    const result = await api(row.public_id ? `/individual-readings/public/${row.public_id}/pdf` : `/individual-readings/${row.id}/pdf`, isUrl,
      { method: 'POST', body: {}, timeout: 180000 });
    const url = new URL(result.url, base);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Invalid PDF URL');
    const dir = privateDir(); dir.create({ idempotent: true, intermediates: true });
    const output = new File(dir, `individual-${id}-${locale}.pdf`);
    // the PDF address is signed: the account token never goes to a storage host. Storage is fetched past native/http.ts,
    // so its failures are reported here, and the person reads a plain text instead of a Java exception
    try {
      await File.downloadFileAsync(url.href, output, { idempotent: true,
        headers: connection.basic && url.origin === base ? { Authorization: `Basic ${connection.basic}` } : undefined });
    } catch {
      report('PdfFailed', 'individual_download', 'pdf');
      throw new ShownError(t('Не удалось скачать PDF. Повторите.', 'The PDF could not be downloaded. Try again.'));
    }
    const handle = output.open();
    let pdfHead = '';
    try { pdfHead = String.fromCharCode(...handle.readBytesSync(5)); } finally { handle.close(); }
    if (pdfHead !== '%PDF-') {
      report('PdfFailed', 'individual_not_pdf', 'pdf');
      throw new ShownError(t('Некорректный PDF', 'Invalid PDF'));
    }
    if (await output.canPreview()) await output.preview({ mimeType: 'application/pdf' });
    else await Sharing.shareAsync(output.uri, { mimeType: 'application/pdf' });
  }
  const share = () => { void Share.share({ message: `${base}/${locale}${row.href}` }); };
  return <View style={s.saveRow}>
    {row.can_pdf !== false && row.status === 'done' && <View style={{ flex: 1 }}><Action secondary testID="individual-pdf" title={t('Скачать PDF', 'Download the PDF')} onPress={pdf} /></View>}
    {row.status === 'done' && !!row.public_id && <View style={{ flex: 1 }}><Action secondary testID="individual-share" title={t('Поделиться', 'Share')} onPress={share} /></View>}
  </View>;
}

export function IndividualReport({ row }: { row: IndividualReading }) {
  const { t } = useApp();
  const { design } = useDesign();
  const scrolled = useRef(0);
  const en = row.locale === 'en';
  const { arcanumTitle } = arcanaForLocale(row.locale);
  const matrix = row.matrix;
  const pair = Boolean(matrix && 'p' in matrix);
  const forecast = pair ? undefined : forecastOf(row);
  const values: Record<string, number> | undefined = !matrix ? undefined
    : 'p' in matrix ? matrix.p as unknown as Record<string, number> : lettersOf(matrix as Matrix);
  const ctx: Ctx = { en, pair, matrix, row, title: arcanumTitle, values, forecast };
  const article = row.article;
  const report = article && 'version' in article && article.version === 2 ? article as Report : undefined;
  const title = report?.title ?? (article as IndividualArticle | undefined)?.title ?? row.title ?? t('Индивидуальный разбор', 'Individual reading');
  const lead = report?.lead ?? (article as IndividualArticle | undefined)?.lead;
  // it opens at the top: jumping to the last chapter read, with its vibration, came a moment after the page was
  // already on screen
  return <ReaderPage reveal readerKey={`individual:${row.id}`} restorePosition={false} onScroll={() => { scrolled.current = Date.now(); }}
    contentsTitle={t('Индивидуальный разбор', 'Individual reading')}
    sectionsLabel={t('Главы разбора', 'Chapters of the reading')}>
    <View testID="individual-report" style={{ gap: 12 }}>
      <Text style={s.heroKicker}>{individualKind(row, row.locale)} · {individualDates(row, matrixForLocale(row.locale).birthLabel)}</Text>
      {row.status === 'review' && <Body muted>{en ? 'Draft · awaiting review' : 'Черновик · ожидает проверки'}</Body>}
      <GoldText style={s.title}>{title}</GoldText>
      <Ornament />
      {!!lead && <RichText text={lead} />}
      <SaveActions row={row} />
    </View>
    <AfterArrival style={{ gap: design.spacing }}>
    {forecast && <LuxCard style={s.heroMap}>
      <GoldScheme kind="year" values={yearPoints(forecast.birth, forecast.year)} all label={schemeLabel(row.locale, 'year', forecast.year)} />
      <Text style={s.mapCaption}>{yearSchemeCaption(row.locale, forecast.year)}</Text>
    </LuxCard>}
    {values && <LuxCard style={s.heroMap}>
      <GoldScheme kind={pair ? 'pair' : 'personal'} values={values} all label={schemeLabel(row.locale, pair ? 'pair' : 'personal')} />
      <Text style={s.mapCaption}>{matrixSchemeCaption(row.locale, !!forecast)}</Text>
    </LuxCard>}
    {report ? <ReportBody ctx={ctx} report={report} scrolled={scrolled} /> : article ? <ArticleBody ctx={ctx} article={article as IndividualArticle} />
      : <Body muted>{en ? 'The reading is being written.' : 'Разбор ещё пишется.'}</Body>}
    </AfterArrival>
  </ReaderPage>;
}

const s = themed(() => StyleSheet.create({
  heroKicker: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 17, letterSpacing: 1.2, textTransform: 'uppercase', color: lux.goldDark },
  title: { fontSize: 34, lineHeight: 40 },
  heroMap: { gap: 6, alignItems: 'center' },
  section: { gap: 14 },
  h2: { fontSize: 28, lineHeight: 34 },
  kicker: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 17, letterSpacing: 1.2, textTransform: 'uppercase', color: lux.goldDark },
  conclusion: { borderLeftWidth: 3, borderLeftColor: c('#c9a240'), paddingLeft: 12 },
  li: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  liNum: { width: 22, fontFamily: fonts.display, fontVariant: ['lining-nums'], fontSize: 20, lineHeight: 24, color: lux.goldDark },
  cardBlock: { gap: 10 },
  maps: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  mini: { flex: 1, maxWidth: 220, alignItems: 'center', gap: 4 },
  mapCaption: { fontFamily: fonts.body, fontSize: 11.5, lineHeight: 16, color: colors.muted, textAlign: 'center' },
  formula: { gap: 12, padding: 12, borderRadius: 14, backgroundColor: c('#fbf4e3'), borderWidth: 1, borderColor: c('#e6d3a6') },
  formulaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8 },
  fcard: { width: 92, alignItems: 'center', gap: 5 },
  who: { fontFamily: fonts.bold, fontSize: 10.5, lineHeight: 14, letterSpacing: 0.4, textTransform: 'uppercase', color: lux.goldDark, textAlign: 'center' },
  fname: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.ink, textAlign: 'center' },
  op: { fontFamily: fonts.display, fontSize: 28, lineHeight: 32, color: lux.goldDark },
  finding: { gap: 10, paddingTop: 6 },
  findingHead: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  findingNum: { width: 30, height: 30, borderRadius: 15, textAlign: 'center', lineHeight: 30, overflow: 'hidden', backgroundColor: c('#c9a240'),
    color: c('#ffffff'), fontFamily: fonts.bold, fontSize: 15 },
  action: { padding: 12, borderRadius: 12, backgroundColor: c('#eef6f4') },
  tl: { flexDirection: 'row', gap: 12, padding: 10, borderRadius: 12 },
  tlNow: { backgroundColor: c('#fbf4e3'), borderWidth: 1, borderColor: c('#c9a240') },
  age: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 0.6, textTransform: 'uppercase', color: lux.goldDark },
  tlArcanum: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.ink },
  tlTitle: { fontFamily: fonts.display, fontSize: 19, lineHeight: 24, color: colors.ink },
  sc: { gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border },
  scCol: { gap: 6 },
  scLabel: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 0.8, textTransform: 'uppercase' },
  insert: { gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: c('#e6d3a6'), backgroundColor: c('#fffaf0') },
  insertLabel: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 16, letterSpacing: 0.6, textTransform: 'uppercase', color: lux.goldDark },
  actions: { gap: 8, padding: 14, borderRadius: 14, backgroundColor: c('#eef6f4') },
  actionsTitle: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18, letterSpacing: 0.8, textTransform: 'uppercase', color: c('#087c76') },
  q: { borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 10, gap: 8 },
  qHead: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  qText: { flex: 1, fontFamily: fonts.bold, fontSize: 15, lineHeight: 21, color: colors.ink },
  qSign: { fontFamily: fonts.body, fontSize: 24, color: lux.goldDark },
  link: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: c('#087c76'), textDecorationLine: 'underline' },
  saveRow: { flexDirection: 'row', gap: 10 },
}));
