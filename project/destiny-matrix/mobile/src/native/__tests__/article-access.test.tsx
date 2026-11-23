import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { MobileArticle } from '@/lib/mobileContentContract';
import { D } from '@/lib/i18n';
import type { Guard } from '../http';
import { Article } from '../../components/Article';
import { theme } from '../../state/Design';
import { setScheme } from '../../theme/scheme';

let mockArticle: MobileArticle;
let mockLocale: 'ru' | 'en' = 'en';
let mockDimensions = { width: 393, height: 852, fontScale: 1, scale: 2.75 };
const mockNavigate = jest.fn<(href: string) => Promise<void>>(() => Promise.resolve());
const mockRemote = jest.fn<(path: string, guard: Guard<MobileArticle>) => void>();
jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => {} }));
jest.mock('../../state/useRemote', () => ({ useRemote: (path: string, guard: Guard<MobileArticle>) => {
  mockRemote(path, guard);
  return { data: mockArticle, loading: false, offline: false, reload: jest.fn() };
} }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: mockLocale, t: (ru: string, en: string) => mockLocale === 'ru' ? ru : en }) }));
jest.mock('../../components/AppLink', () => ({ AppLink: () => null, useNavigate: () => mockNavigate }));
jest.mock('../../components/MatrixMap', () => ({ MatrixMap: () => null }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockDimensions }));
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn<() => Promise<string | null>>().mockResolvedValue(null), setItemAsync: jest.fn<() => Promise<void>>().mockResolvedValue(undefined) }));

beforeEach(() => {
  jest.clearAllMocks();
  mockLocale = 'en';
  mockDimensions = { width: 393, height: 852, fontScale: 1, scale: 2.75 };
  mockArticle = { schemaVersion: 1, path: '/encyclopedia/arcanum/5', locale: 'en', title: 'Private title',
    lead: 'Private lead', breadcrumbs: [{ label: 'Private breadcrumb' }],
    blocks: [{ type: 'paragraph', text: 'Private interpretation' }], access: 'private', accessUntil: null };
});

it.each(['private', 'locked'] as const)('rejects %s documents at the public cache boundary', async access => {
  mockArticle.access = access;
  await render(<Article path={mockArticle.path} />);
  const guard = mockRemote.mock.calls[0][1];
  expect(guard(mockArticle)).toBe(false);
  expect(guard({ ...mockArticle, access: 'public' })).toBe(true);
  expect(guard({ ...mockArticle, access: 'public', blocks: [{ type: 'unknown' }] })).toBe(false);
});

it.each(['private', 'locked'] as const)('never renders %s article text even if stale data bypassed the remote guard', async access => {
  mockArticle.access = access;
  await render(<Article path={mockArticle.path} />);
  for (const text of ['Private title', 'Private lead', 'Private breadcrumb', 'Private interpretation']) {
    expect(screen.queryByText(text)).toBeNull();
  }
});

it('renders validated public content with the public cache policy', async () => {
  mockArticle.access = 'public';
  await render(<Article path={mockArticle.path} />);
  expect(screen.getByText('Private interpretation')).toBeTruthy();
  expect(mockRemote.mock.calls[0][1](mockArticle)).toBe(true);
});

it('places the actual arcanum image in the header and the Waite image beside its own section', async () => {
  mockArticle.access = 'public';
  mockArticle.blocks = [
    { type: 'cards', cards: [{ arcanum: 5, label: 'The Hierophant', href: '/encyclopedia/arcanum/5' }] },
    { type: 'paragraph', text: 'Opening interpretation' },
    { type: 'heading', text: 'The Hierophant in Waite’s deck', level: 2 },
    { type: 'paragraph', text: 'The traditional card description' },
  ];
  await render(<Article path={mockArticle.path} />);
  expect(screen.getAllByTestId(/^arcanum-image-/).map(image => image.props.testID)).toEqual(['arcanum-image-5', 'arcanum-image-5-waite']);
  expect(screen.getByText('Opening interpretation')).toBeTruthy();
  expect(screen.getByText('The traditional card description')).toBeTruthy();
});

it.each([
  { width: 360, fontScale: 1.3, stacked: true },
  { width: 393, fontScale: 1.3, stacked: true },
  { width: 360, fontScale: 1, stacked: true },
  { width: 393, fontScale: 1, stacked: true },
])('uses a readable article heading at $width dp and font scale $fontScale', async ({ width, fontScale, stacked }) => {
  mockDimensions = { ...mockDimensions, width, fontScale };
  mockArticle = { ...mockArticle, access: 'public', title: '5 in the destiny matrix — The Hierophant, the arcanum of teachers, tradition and a promise kept',
    blocks: [{ type: 'cards', cards: [{ arcanum: 5, label: 'The Hierophant', href: '/encyclopedia/arcanum/5' }] },
      { type: 'paragraph', text: 'Complete canonical interpretation' }] };
  await render(<Article path={mockArticle.path} />);
  expect(screen.getByRole('header', { name: 'The Hierophant' })).toBeTruthy();
  expect(screen.getByText('5 · The Hierophant')).toBeTruthy();
  expect(screen.getByText('Complete canonical interpretation')).toBeTruthy();
  expect(screen.getAllByTestId(/^arcanum-image-/)).toHaveLength(1);
  expect(StyleSheet.flatten(screen.getByTestId('article-hero').props.style).flexDirection).toBe(stacked ? 'column' : 'row');
  expect(StyleSheet.flatten(screen.getByTestId('article-heading').props.style).width).toBe(stacked ? '100%' : undefined);
  expect(Boolean(screen.queryByTestId('article-card-intro'))).toBe(stacked);
  expect(StyleSheet.flatten(screen.getByTestId('arcanum-image-5').props.style).width).toBe(168);
});

it('lists the whole encyclopedia catalogue with the article prose, without a search field', async () => {
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia/arcanum', blocks: [
    { type: 'paragraph', text: 'Canonical explanation of the 22 arcana' },
    ...Array.from({ length: 22 }, (_, i) => ({ type: 'link' as const, label: `Card ${i + 1}`, href: `/encyclopedia/arcanum/${i + 1}`, list: {} })),
  ] };
  await render(<Article path={mockArticle.path} />);
  expect(screen.getAllByTestId(/^arcanum-image-/)).toHaveLength(22);
  expect(screen.queryByTestId('encyclopedia-search')).toBeNull();
  expect(screen.getByText('Canonical explanation of the 22 arcana')).toBeTruthy();
});

it.each(['ru', 'en'] as const)('keeps every %s library destination', async locale => {
  mockLocale = locale;
  mockDimensions = { width: 360, height: 800, fontScale: 1.3, scale: 2 };
  const destinations: [keyof typeof D.encSections, string][] = [
    ['arc', '/encyclopedia/arcanum'], ['sec', '/encyclopedia/position'], ['pts', '/encyclopedia/position'],
    ['chk', '/encyclopedia/chakra'], ['tls', '/encyclopedia/karmic-tail'], ['yer', '/year'],
    ['cmp', '/encyclopedia/compatibility'], ['ptl', '/encyclopedia/compatibility/tails'], ['cmb', '/encyclopedia/combination'],
  ];
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia', locale,
    lead: 'Complete canonical library introduction', blocks: [
      ...destinations.map(([key, href]) => ({ type: 'link' as const, href, label: D.encSections[key].title[locale] })),
      { type: 'heading', text: 'Articles heading', level: 2 },
      { type: 'link', href: '/encyclopedia/month', label: 'Month article' },
    ] };
  await render(<Article path={mockArticle.path} tab />);
  await screen.findByTestId(`design-ready-atelier-library-${locale}`);
  expect(screen.getByTestId('design-library')).toBeTruthy();
  // the first row of sections is there at once; the rest and the articles come once the page is scrolled
  const firstRow = screen.getAllByTestId(/^library-topic-\d/).length;
  expect(firstRow).toBeGreaterThan(0); expect(firstRow).toBeLessThan(9);
  expect(screen.queryByTestId('library-articles')).toBeNull();
  await fireEvent.scroll(screen.getByTestId('page-scroll'), { nativeEvent: { contentOffset: { y: 120, x: 0 }, contentSize: { height: 4000, width: 400 }, layoutMeasurement: { height: 800, width: 400 } } });
  // as on the site: the sections are tiles, articles sit in their own block under the heading
  expect(screen.getAllByTestId(/^library-topic-\d/)).toHaveLength(9);
  expect(screen.getByTestId('library-articles')).toHaveTextContent(/^Articles heading.*Month article/);
  expect(screen.getAllByTestId(/^arcanum-image-/, { includeHiddenElements: true }).length).toBeGreaterThan(0);
  for (const [key, href] of destinations) {
    await fireEvent.press(screen.getByRole('link', { name: D.encSections[key].title[locale] }));
    expect(mockNavigate).toHaveBeenLastCalledWith(href === '/year' ? '/encyclopedia/year' : href);
  }
  await fireEvent.press(screen.getByRole('link', { name: 'Month article' }));
  expect(mockNavigate).toHaveBeenLastCalledWith('/encyclopedia/month');
  expect(screen.queryByText(mockArticle.lead)).toBeNull();
});

it('keeps prose readable on canvas and tables/cards on paper without marking an article as the library', async () => {
  setScheme('gold');
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia/position/character', title: 'Canvas title', lead: 'Canvas lead', blocks: [
    { type: 'heading', level: 2, text: 'Canvas heading' }, { type: 'paragraph', text: 'Canvas interpretation' },
    { type: 'table', head: ['Table heading'], rows: [['Table meaning']] },
    { type: 'cards', cards: [{ arcanum: 5, label: 'Card caption', href: '/encyclopedia/arcanum/5' }] },
  ] };
  await render(<Article path={mockArticle.path} />);
  for (const text of ['Canvas interpretation', 'Canvas lead']) {
    expect(StyleSheet.flatten(screen.getByText(text).props.style).color).toBe(theme.ink);
  }
  expect(screen.getByRole('header', { name: 'Canvas title' })).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Canvas heading' })).toBeTruthy();
  expect(StyleSheet.flatten(screen.getByText('Table meaning').props.style).color).toBe('#243632');
  // the fourth block comes with the next portion (drawInSteps)
  expect(StyleSheet.flatten((await screen.findByText('5 · Card caption')).props.style).color).toBe('#79551d');
  expect(screen.queryByTestId('design-library')).toBeNull();
  expect(screen.queryByTestId(/^design-ready-.*-library-/)).toBeNull();
});

it('puts the card catalogue before the complete reference introduction', async () => {
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia/arcanum', lead: 'Complete canonical catalogue lead', blocks: [
    { type: 'paragraph', text: 'Complete canonical reference paragraph' },
    ...Array.from({ length: 22 }, (_, i) => ({ type: 'link' as const, label: `Card ${i + 1}`, href: `/encyclopedia/arcanum/${i + 1}`, list: {} })),
  ] };
  await render(<Article path={mockArticle.path} />);
  const tree = JSON.stringify(screen.toJSON());
  expect(tree.indexOf('arcanum-grid')).toBeLessThan(tree.indexOf('Complete canonical catalogue lead'));
  expect(screen.getByText('Complete canonical catalogue lead')).toBeTruthy();
  expect(screen.getByText('Complete canonical reference paragraph')).toBeTruthy();
});

it.each(['ru', 'en'] as const)('sends the %s calculator CTA to the site calculator address, preserving Home links', async locale => {
  mockLocale = locale;
  mockArticle = { ...mockArticle, access: 'public', locale, blocks: [
    { type: 'link', href: '/#calc', label: D.matrixPages.calcMatrix[locale] },
    { type: 'link', href: '/', label: D.nav.home[locale] },
  ] };
  await render(<Article path={mockArticle.path} />);
  await fireEvent.press(screen.getByRole('link', { name: D.matrixPages.calcMatrix[locale] }));
  expect(mockNavigate).toHaveBeenLastCalledWith('/#calc');
  await fireEvent.press(screen.getByRole('link', { name: D.nav.home[locale] }));
  expect(mockNavigate).toHaveBeenLastCalledWith('/');
});


it.each(['ru', 'en'] as const)('searches the %s arcana and clears back to all 22 cards', async locale => {
  mockLocale = locale;
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia', blocks: [] };
  await render(<Article path="/encyclopedia" tab />);
  // the rail holds all 22 and mounts the cards near the view
  expect(screen.getByTestId('library-arcana').props.data).toHaveLength(22);
  expect(screen.getByTestId('library-arcanum-1')).toBeTruthy();
  await fireEvent.changeText(screen.getByTestId('library-search'), locale === 'ru' ? 'Жрица' : 'Priestess');
  expect(screen.queryByTestId('library-arcanum-1')).toBeNull();
  await fireEvent.press(screen.getByRole('link', { name: locale === 'ru' ? 'Жрица' : 'The High Priestess' }));
  expect(mockNavigate).toHaveBeenLastCalledWith('/encyclopedia/arcanum/2');
  await fireEvent.press(screen.getByRole('button', { name: locale === 'ru' ? 'Очистить поиск' : 'Clear search' }));
  expect(screen.getByTestId('library-arcana').props.data).toHaveLength(22);
  expect(screen.getByTestId('library-arcanum-1')).toBeTruthy();
});

it('omits website breadcrumbs from a public article', async () => {
  mockArticle = { ...mockArticle, access: 'public' };
  await render(<Article path={mockArticle.path} />);
  expect(screen.queryByText('Private breadcrumb')).toBeNull();
  expect(screen.getByText('Private interpretation')).toBeTruthy();
});

it('heads the catalogue with its list title and hint and keeps its groups, as the site panel does', async () => {
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia/compatibility/tails', blocks: [
    { type: 'paragraph', text: 'About pair tails' },
    { type: 'heading', text: 'Related reading', level: 3 }, { type: 'link', label: 'Tail 1-2-3 related', href: '/encyclopedia/compatibility/tails/1-2-3' },
    { type: 'heading', text: 'Pair tails by main task', level: 2, list: 'head' }, { type: 'paragraph', text: 'Grouped by the third arcanum', list: 'head' },
    { type: 'heading', text: 'Main task 3', level: 3, list: 'group' },
    { type: 'link', label: '1-2-3 · A', href: '/encyclopedia/compatibility/tails/1-2-3', list: { group: 'Main task 3' } },
    { type: 'link', label: '4-5-3 · B', href: '/encyclopedia/compatibility/tails/4-5-3', list: { group: 'Main task 3' } },
    { type: 'heading', text: 'Main task 4', level: 3, list: 'group' },
    { type: 'link', label: '1-3-4 · C', href: '/encyclopedia/compatibility/tails/1-3-4', list: { group: 'Main task 4' } },
  ] };
  await render(<Article path={mockArticle.path} />);
  const tree = JSON.stringify(screen.toJSON());
  const at = (text: string) => tree.indexOf(text);
  expect(at('Pair tails by main task')).toBeLessThan(at('Grouped by the third arcanum'));
  expect(at('Grouped by the third arcanum')).toBeLessThan(at('Main task 3'));
  expect(at('Main task 3')).toBeLessThan(at('4-5-3 · B'));
  expect(at('4-5-3 · B')).toBeLessThan(at('Main task 4'));
  expect(at('Main task 4')).toBeLessThan(at('1-3-4 · C'));
  expect(at('1-3-4 · C')).toBeLessThan(at('Tail 1-2-3 related'));
  expect(screen.getAllByText('Main task 3')).toHaveLength(1);
  expect(screen.getAllByText('Pair tails by main task')).toHaveLength(1);
});

it('leaves a link to another section list where the page put it', async () => {
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia/compatibility', blocks: [
    ...Array.from({ length: 4 }, (_, i) => ({ type: 'link' as const, label: `Pair ${i + 1}`, href: `/encyclopedia/compatibility/${i + 1}`, list: {} })),
    { type: 'heading', text: 'Pair karmic tails', level: 2 }, { type: 'link', label: 'All pair tails', href: '/encyclopedia/compatibility/tails' },
  ] };
  await render(<Article path={mockArticle.path} />);
  const tree = JSON.stringify(screen.toJSON());
  expect(tree.indexOf('Pair karmic tails')).toBeLessThan(tree.indexOf('All pair tails'));
  expect(tree.indexOf('Pair 4')).toBeLessThan(tree.indexOf('Pair karmic tails'));
});

it('picks the couples of one arcanum, as a row and a column of the site table', async () => {
  const pairs = [[1, 2], [1, 4], [4, 22], [3, 5], [2, 4]];
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia/combination', blocks:
    pairs.map(([a, b]) => ({ type: 'link' as const, label: `Pair ${a} and ${b}`, href: `/encyclopedia/combination/${a}-${b}`, list: {} })) };
  await render(<Article path={mockArticle.path} />);
  await fireEvent.press(screen.getByTestId('combination-pick-4'));
  expect(screen.getAllByRole('link').map(link => link.props.accessibilityLabel)).toEqual(['Pair 1 and 4', 'Pair 4 and 22', 'Pair 2 and 4']);
  await fireEvent.press(screen.getByTestId('combination-pick-4'));
  expect(screen.getAllByRole('link')).toHaveLength(5);
});

it('keeps a couple caption inside its card', async () => {
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia/arcanum/1', blocks: [
    { type: 'heading', text: 'Combos', level: 2 }, { type: 'link', label: 'The Magician and The Priestess', caption: 'idea and intuition', href: '/encyclopedia/combination/1-2' },
  ] };
  await render(<Article path={mockArticle.path} />);
  expect(screen.getByText('The Magician and The Priestess')).toBeTruthy();
  expect(screen.getByText('idea and intuition')).toBeTruthy();
});

it('gives a long article the contents of its sections, as the matrix reading has', async () => {
  mockLocale = 'ru';
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia/method', title: 'Метод', lead: '', blocks: [
    { type: 'paragraph', text: 'Вступление' },
    { type: 'heading', level: 2, text: 'Как считается' }, { type: 'paragraph', text: 'Первый раздел' },
    { type: 'heading', level: 2, text: 'Что значит' }, { type: 'paragraph', text: 'Второй раздел' },
  ] } as MobileArticle;
  await render(<Article path="/encyclopedia/method" />);
  expect(await screen.findByTestId('reader-toolbar')).toHaveTextContent(/Разделы статьи/);
  expect(screen.getByTestId('reader-section-s1')).toHaveTextContent(/Как считается/);
  // blocks follow in portions (drawInSteps): the end of the second section is there a moment later
  await waitFor(() => expect(screen.getByTestId('reader-section-s2')).toHaveTextContent(/Второй раздел/));
});

it('draws a long article without sections in portions, all of it a moment later', async () => {
  mockLocale = 'ru';
  mockArticle = { ...mockArticle, access: 'public', path: '/encyclopedia/long', title: 'Длинная', lead: '',
    blocks: Array.from({ length: 14 }, (_, i) => ({ type: 'paragraph', text: `Абзац ${i + 1}.` })) } as MobileArticle;
  await render(<Article path="/encyclopedia/long" />);
  expect(await screen.findByText('Абзац 3.')).toBeTruthy();
  expect(screen.queryByText('Абзац 14.')).toBeNull();
  expect(await screen.findByText('Абзац 14.')).toBeTruthy();
});

it('keeps a short article without contents', async () => {
  mockArticle = { ...mockArticle, access: 'public', blocks: [{ type: 'heading', level: 2, text: 'One' }, { type: 'paragraph', text: 'Text' }] } as MobileArticle;
  await render(<Article path={mockArticle.path} />);
  expect(screen.queryByTestId('reader-toolbar')).toBeNull();
});

it('lists a section by its short name in the contents and keeps the full heading in the text', async () => {
  mockArticle = { ...mockArticle, access: 'public', blocks: [
    { type: 'heading', level: 2, text: 'What Sahasrara is: from the thousand-petalled lotus to the question “what for”', toc: 'What Sahasrara is' },
    { type: 'paragraph', text: 'First section text' },
    { type: 'heading', level: 2, text: 'Short heading' },
    { type: 'paragraph', text: 'Second section text' },
  ] };
  await render(<Article path={mockArticle.path} />);
  expect(screen.getByText('What Sahasrara is: from the thousand-petalled lotus to the question “what for”')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('reader-contents'));
  const sheet = within(screen.getByTestId('reader-contents-sheet'));
  expect(sheet.getByText('What Sahasrara is')).toBeTruthy();
  expect(sheet.getByText('Short heading')).toBeTruthy();
  expect(sheet.queryByText(/thousand-petalled/)).toBeNull();
});
