import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Lang } from '@/lib/i18n/hosts';
import type { SectionOut } from '@/lib/publicSpec';
import Calculator from '../../app/calculate';
import Account from '../../app/account/index';
import NotFound from '../../app/+not-found';
import { AuthForm } from '../AuthForm';
import { Article } from '../Article';
import { ReadingSection, CorpusParagraph } from '../ReadingSections';

let mockMe: { birth: string; sex: 'f' | 'm' } | null = { birth: '1990-01-01', sex: 'f' };
jest.mock('../../state/Me', () => ({ useMe: () => ({ me: mockMe, saveMe: jest.fn() }) }));
let mockLocale: Lang = 'ru';
let mockSession: { user: { id: number; email: string } } | null = null;
const mockPush = jest.fn(), mockReplace = jest.fn(), mockApi = jest.fn<(...args: unknown[]) => Promise<unknown>>(), mockAuthenticate = jest.fn();
let mockRemote: Record<string, unknown> = { loading: false, reload: jest.fn() };
let mockParams: Record<string, string> = {};
const mockPaths: (string | null)[] = [];
const TABS = ['index', 'matrix', 'compatibility', 'encyclopedia', 'individual'];
let mockTabsBelow = 1;
const mockNavigation = { dispatch: jest.fn(), goBack: jest.fn(), getState: () => ({ index: 1, routes: [{ name: '(tabs)',
  state: { key: 'tabs-1', index: mockTabsBelow, routeNames: TABS, routes: TABS.map(name => ({ name })) } }, { name: 'account/index' }] }) };
jest.mock('expo-router', () => ({ router: { dismissTo: (...args: unknown[]) => mockReplace(...args), push: (...args: unknown[]) => mockPush(...args), navigate: (...args: unknown[]) => mockPush(...args), replace: (...args: unknown[]) => mockReplace(...args), setParams: jest.fn() }, useLocalSearchParams: () => mockParams, usePathname: () => '/account', useNavigation: () => mockNavigation, useIsFocused: () => true }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: mockLocale, t: (ru: string, en: string) => mockLocale === 'ru' ? ru : en,
  api: mockApi, authenticate: mockAuthenticate, session: mockSession }) }));
jest.mock('../../state/useRemote', () => ({ useRemote: (path: string | null) => { mockPaths.push(path); return { recheck: () => {}, ...mockRemote }; } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('../../state/Billing', () => ({ ...jest.requireActual<object>('../../state/Billing'), useBilling: () => ({ discount: null }) }));
// The native Google surface has its own tests; these cover email and reading screens.
jest.mock('../GoogleSignIn', () => ({ GoogleSignIn: () => null }));
const mockPushListeners = new Set<() => void>();
jest.mock('../../native/push', () => ({ onPush: (listener: () => void) => { mockPushListeners.add(listener); return () => mockPushListeners.delete(listener); } }));

beforeEach(() => { mockParams = {}; mockPaths.length = 0; mockLocale = 'ru'; mockSession = null; mockMe = { birth: '1990-01-01', sex: 'f' }; jest.clearAllMocks(); mockRemote = { loading: false, reload: jest.fn() }; });
it('keeps a date while changing language and calculates with the shared engine', async () => {
  const view = await render(<Calculator />);
  await fireEvent.changeText(screen.getByTestId('birth-day'), '14');
  await fireEvent.changeText(screen.getByTestId('birth-month'), '6');
  await fireEvent.changeText(screen.getByTestId('birth-year'), '1987');
  mockLocale = 'en'; await view.rerender(<Calculator />);
  expect(screen.getByDisplayValue('1987')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('calculate'));
  // the tabs already open take the chosen date: no second copy of them
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({ pathname: '/matrix', params: { birth: '1987-06-14', sex: 'f' } }));
});
it('rejects an impossible date before navigating', async () => {
  await render(<Calculator />);
  for (const [field, value] of [['day', '31'], ['month', '02'], ['year', '2000']]) await fireEvent.changeText(screen.getByTestId(`birth-${field}`), value);
  await fireEvent.press(screen.getByTestId('calculate'));
  await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
  expect(mockPush).not.toHaveBeenCalled();
});
it.each(['ru', 'en'] as Lang[])('a locked section never renders its supplied private text (%s)', async locale => {
  mockLocale = locale;
  const section: SectionOut = { key: 'money', title: 'Money', lead: 'PRIVATE LEAD', access: 'paid', locked: true,
    positions: [{ label: 'Test', arcanum: 5, href: '/encyclopedia/arcanum/5', text: 'PRIVATE TEXT' }] };
  await render(<ReadingSection section={section} />);
  await fireEvent.press(screen.getByTestId('section-money'));
  expect(screen.queryByText('PRIVATE TEXT')).toBeNull(); expect(screen.queryByText('PRIVATE LEAD')).toBeNull();
});
it('preserves structured report paragraphs instead of silently dropping list and heading blocks', async () => {
  await render(<><CorpusParagraph paragraph={{ h3: 'Tail heading' }} /><CorpusParagraph paragraph={{ ul: ['First practice', 'Second practice'] }} /></>);
  expect(screen.getByText('Tail heading')).toBeTruthy(); expect(screen.getByText('• Second practice')).toBeTruthy();
});
it('saves my date from an empty account in one tap', async () => {
  mockSession = { user: { id: 1, email: 'reader@example.org' } };
  const reload = jest.fn();
  mockRemote = { loading: false, reload, data: { user: mockSession.user, items: [] } };
  mockApi.mockResolvedValue({ id: 7 });
  await render(<Account />);
  await fireEvent.press(screen.getByTestId('account-save-mine'));
  await waitFor(() => expect(reload).toHaveBeenCalled());
  expect(mockApi).toHaveBeenCalledWith('/readings', expect.any(Function), { method: 'POST', body: {
    product: 'personal', inputs: { birth: '1990-01-01', sex: 'f' }, title: '',
  } });
  expect(mockPush).not.toHaveBeenCalled();
});
it('says until when the subscription is active, without how it was obtained', async () => {
  const user = { id: 1, email: 'me@example.com' };
  mockSession = { user };
  const right = { products: ['*'], per_reading: false, expires_at: '2027-02-08T12:00:00+00:00' };
  mockRemote = { loading: false, reload: jest.fn(), data: { user, items: [], access: { all_free: false, rights: [right] } } };
  await render(<Account />);
  expect(screen.getByTestId('account-subscription')).toHaveTextContent('Подписка активна до 08.02.2027');
});

it('keeps the top bar in the cabinet: the palette and «Купить» at hand, «Кабинет» stays put', async () => {
  mockSession = { user: { id: 1, email: 'reader@example.org' } };
  mockRemote = { loading: false, reload: jest.fn(), data: { user: mockSession.user, items: [] } };
  await render(<Account />);
  expect(screen.getByTestId('top-bar')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('top-account'));
  expect(mockPush).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('top-buy'));
  expect(mockPush).toHaveBeenLastCalledWith('/buy');
});

it('a tab pressed in the cabinet switches the tab underneath and closes the cabinet, without going there by address', async () => {
  mockSession = { user: { id: 1, email: 'reader@example.org' } };
  mockRemote = { loading: false, reload: jest.fn(), data: { user: mockSession.user, items: [] } };
  await render(<Account />);
  await fireEvent.press(screen.getByTestId('tab-today'));
  expect(mockNavigation.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'JUMP_TO', payload: expect.objectContaining({ name: 'index' }), target: 'tabs-1' }));
  expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
  // the tab already underneath: the cabinet only closes
  mockNavigation.dispatch.mockClear();
  await fireEvent.press(screen.getByTestId('tab-matrix'));
  expect(mockNavigation.dispatch).not.toHaveBeenCalled(); expect(mockNavigation.goBack).toHaveBeenCalledTimes(2);
  expect(mockReplace).not.toHaveBeenCalled();
});

it('starts date input from an empty account and the not-found calculator link', async () => {
  mockLocale = 'en'; mockSession = { user: { id: 1, email: 'reader@example.org' } }; mockMe = null;
  mockRemote = { loading: false, reload: jest.fn(), data: { user: mockSession.user, items: [] } };
  const account = await render(<Account />);
  await fireEvent.press(screen.getByRole('button', { name: 'Calculate my chart' }));
  expect(mockPush).toHaveBeenLastCalledWith('/calculate');
  await account.unmount(); mockPush.mockClear();
  await render(<NotFound />);
  await fireEvent.press(screen.getByRole('link', { name: 'Calculator' }));
  expect(mockPush).toHaveBeenLastCalledWith('/calculate');
});
it('keeps reading calculator and pair slots pointed at their own input forms', async () => {
  await render(<><CorpusParagraph paragraph={{ slot: 'calc' }} /><CorpusParagraph paragraph={{ slot: 'pair' }} /></>);
  await fireEvent.press(screen.getByRole('link', { name: '→' }));
  expect(mockPush).toHaveBeenLastCalledWith('/calculate');
  // a tab opens where the tabs already are
  await fireEvent.press(screen.getByRole('link', { name: '↗' }));
  expect(mockReplace).toHaveBeenLastCalledWith('/compatibility');
});
describe('authentication', () => {
  it.each(['ru', 'en'] as Lang[])('shows a failed sign-in without accepting a token (%s)', async locale => {
    mockLocale = locale; mockApi.mockRejectedValue(new Error('Invalid credentials'));
    await render(<AuthForm mode="login" />);
    await fireEvent.changeText(screen.getByTestId('auth-email'), 'tester@example.org');
    await fireEvent.changeText(screen.getByTestId('auth-password'), 'incorrect');
    await fireEvent.press(screen.getByTestId('auth-submit'));
    await screen.findByText('Invalid credentials'); expect(mockAuthenticate).not.toHaveBeenCalled();
  });
  it('stores the returned token and opens the account, with cookie-less credentials', async () => {
    const response = { token: 'new-token', user: { id: 1, email: 'test@example.org' } };
    mockApi.mockResolvedValue(response); await render(<AuthForm mode="login" />);
    await fireEvent.press(screen.getByTestId('auth-submit'));
    await waitFor(() => expect(mockAuthenticate).toHaveBeenCalledWith(response));
    expect(mockApi.mock.calls[0][2]).toMatchObject({ anonymous: true });
    expect(mockReplace).toHaveBeenCalledWith('/account');
  });
  it('does not submit a password reset without an email token', async () => {
    await render(<AuthForm mode="reset" />);
    expect(screen.queryByTestId('auth-submit')).toBeNull(); expect(mockApi).not.toHaveBeenCalled();
  });
});
it.each(['ru', 'en'] as Lang[])('article reader exposes loading, retry and offline states (%s)', async locale => {
  mockLocale = locale; mockRemote = { loading: true, reload: jest.fn() };
  const view = await render(<Article path="/encyclopedia" />);
  expect(screen.getByLabelText(locale === 'ru' ? 'Загрузка' : 'Loading')).toBeTruthy();
  expect(screen.getByTestId('design-library')).toBeTruthy();
  expect(screen.queryByTestId('library-offline-demo')).toBeNull();
  mockRemote = { loading: false, error: 'Server unavailable', reload: jest.fn() }; await view.rerender(<Article path="/encyclopedia" />);
  expect(screen.queryByTestId('library-offline-daily')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: locale === 'ru' ? 'Повторить' : 'Retry' }));
  expect(mockRemote.reload).toHaveBeenCalled();
  mockRemote = { loading: false, offline: true, reload: jest.fn(), data: { title: 'Offline article', lead: '', breadcrumbs: [], access: 'public',
    blocks: [{ type: 'paragraph', text: 'Saved text' }, { type: 'heading', text: 'Saved heading', level: 2 }] } };
  await view.rerender(<Article path="/encyclopedia/arcanum/5" />);
  expect(screen.getByText('Saved text')).toBeTruthy(); expect(screen.getByText('Saved heading')).toBeTruthy();
});


it('lists notifications a page of 50 at a time, unread first and by default, grouped by day', async () => {
  const user = { id: 1, email: 'me@example.com' };
  mockSession = { user };
  mockParams = { tab: 'notifications' };
  const note = { delivery_id: 7, title: 'Разбор доступен', text: 'Личный разбор', delivered_at: '2026-11-24T10:00:00Z', read_at: '2026-11-24T10:01:00Z',
    action: { label: 'Открыть', href: '/matrices/1' } };
  mockRemote = { loading: false, reload: jest.fn(), data: { user, items: [note], access: {}, unread_count: 0, total: 120, through_id: 7 } };
  await render(<Account />);
  expect(screen.getByTestId('notices-filter-unread')).toBeSelected();
  expect(screen.getAllByTestId('notices-day')[0]).toHaveTextContent(/24 ноября/);
  expect(screen.getByTestId('notices-pages')).toHaveTextContent(/1 из 3/);
  expect(mockPaths).toContain('/notifications?page=1&page_size=50&unread_only=true');
  await fireEvent.press(screen.getByTestId('notices-older'));
  expect(mockPaths).toContain('/notifications?page=2&page_size=50&unread_only=true');
  expect(screen.getByTestId('notices-pages')).toHaveTextContent(/2 из 3/);
  await fireEvent.press(screen.getByTestId('notices-filter-all'));
  expect(mockPaths).toContain('/notifications?page=1&page_size=50&unread_only=false');
});

describe('notifications in the cabinet, as the site’s bell', () => {
  const user = { id: 1, email: 'me@example.com' };
  const note = (fields: Record<string, unknown>) => ({ delivery_id: 7, title: 'Ваш индивидуальный разбор готов', text: 'Приятного чтения!',
    delivered_at: '2026-11-25T01:20:00Z', read_at: null, action: { label: 'Открыть', href: '/matrix/individual/5d1c2f0e-8b3a-4c6d-9e7f-0a1b2c3d4e5f' }, ...fields });
  beforeEach(() => { mockSession = { user }; mockParams = { tab: 'notifications' }; mockApi.mockResolvedValue({ ok: true }); });

  it('an unread one is marked read by its own button and the list reloads', async () => {
    mockRemote = { loading: false, reload: jest.fn(), data: { user, items: [note({})], access: {}, unread_count: 1, total: 1, through_id: 7 } };
    await render(<Account />);
    await fireEvent.press(screen.getByRole('button', { name: 'Прочитано' }));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/notifications/7/read', expect.any(Function), { method: 'POST', body: {} }));
    expect(mockRemote.reload).toHaveBeenCalled();
  });

  it('a push brings its notification into the open list at once', async () => {
    mockRemote = { loading: false, reload: jest.fn(), data: { user, items: [note({})], access: {}, unread_count: 1, total: 1, through_id: 7 } };
    const view = await render(<Account />);
    mockPushListeners.forEach(listener => listener());
    expect(mockRemote.reload).toHaveBeenCalledTimes(1);
    await view.unmount();
    expect(mockPushListeners.size).toBe(0);
  });

  it('«Прочитать все» marks everything up to the newest shown', async () => {
    mockRemote = { loading: false, reload: jest.fn(), data: { user, items: [note({}), note({ delivery_id: 6 })], access: {}, unread_count: 2, total: 2, through_id: 7 } };
    await render(<Account />);
    await fireEvent.press(screen.getByRole('button', { name: 'Прочитать все' }));
    await waitFor(() => expect(mockApi).toHaveBeenCalledWith('/notifications/read-all', expect.any(Function), { method: 'POST', body: { through_id: 7 } }));
  });

  it('a read one has no button, and nothing to mark offers no «Прочитать все»', async () => {
    mockRemote = { loading: false, reload: jest.fn(), data: { user, items: [note({ read_at: '2026-11-25T01:21:00Z' })], access: {}, unread_count: 0, total: 1, through_id: 7 } };
    await render(<Account />);
    expect(screen.getByText('Ваш индивидуальный разбор готов')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Прочитано' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Прочитать все' })).toBeNull();
  });

  it('its link opens what it announces', async () => {
    mockRemote = { loading: false, reload: jest.fn(), data: { user, items: [note({})], access: {}, unread_count: 1, total: 1, through_id: 7 } };
    await render(<Account />);
    await fireEvent.press(screen.getByText('Открыть'));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/individual-reading/5d1c2f0e-8b3a-4c6d-9e7f-0a1b2c3d4e5f'));
  });
});
