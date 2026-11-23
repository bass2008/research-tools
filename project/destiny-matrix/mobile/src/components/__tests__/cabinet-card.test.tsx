import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { IndividualCard, ReadingCard } from '../CabinetCard';
import { matrixShown, pairShown, useShownOnTab } from '../../state/shownOnTab';

const mockOpen = jest.fn(async (_href: string) => {});
const mockApi = jest.fn(async (..._args: unknown[]) => ({}));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', api: mockApi, t: (ru: string) => ru }) }));
jest.mock('../../state/Billing', () => ({ useBilling: () => ({ canBuy: true }) }));
jest.mock('../AppLink', () => ({ useNavigate: () => (href: string) => mockOpen(href) }));
const TABS = ['index', 'matrix', 'compatibility', 'encyclopedia', 'individual'];
const mockNavigation = { dispatch: jest.fn(), goBack: jest.fn(), getState: () => ({ index: 1, routes: [{ name: '(tabs)',
  state: { key: 'tabs-1', index: 0, routeNames: TABS, routes: TABS.map(name => ({ name })) } }, { name: 'account/index' }] }) };
jest.mock('expo-router', () => ({ useNavigation: () => mockNavigation }));
function Shown({ tab, what }: { tab: 'matrix' | 'pair'; what: string }) { useShownOnTab(tab, what); return null; }

const base = { id: 5, product: 'personal', birth: '1993-03-31', sex: 'f', inputs: { birth: '1993-03-31', sex: 'f' }, title: null,
  created_at: '2026-11-10T00:00:00Z', can_delete: true, today_hidden: false } as never;

it('shows a saved reading as the site cabinet does: fan, access badge, dates and «Открыть»', async () => {
  await render(<ReadingCard row={{ ...(base as object), access: 'subscription', access_until: '2027-02-13T00:00:00Z' } as never} reload={() => {}} />);
  expect(screen.getByTestId('matrix-card')).toHaveTextContent(/Личная матрица/);
  expect(screen.getByTestId('access-badge')).toHaveTextContent(/По подписке/);
  expect(screen.getByTestId('reading-dates-5')).toHaveTextContent('31 марта 1993');
  expect(screen.getByTestId('matrix-card')).toHaveTextContent(/Полный разбор.*Открыть.*Удалить из кабинета/);
  await fireEvent.press(screen.getByText(/Открыть/));
  expect(mockOpen).toHaveBeenCalledWith('/matrices/5');
});

it('offers to buy a locked reading and marks a bought one for life', async () => {
  const view = await render(<ReadingCard row={{ ...(base as object), access: 'locked' } as never} reload={() => {}} />);
  expect(screen.getByTestId('access-badge')).toHaveTextContent('Бесплатная часть');
  await fireEvent.press(screen.getByText('Купить'));
  expect(mockOpen).toHaveBeenCalledWith('/purchase?product=single&id=5');
  await view.unmount();
  await render(<ReadingCard row={{ ...(base as object), access: 'forever' } as never} reload={() => {}} />);
  expect(screen.getByTestId('access-badge')).toHaveTextContent(/∞.*Куплена/);
});

it('shows an individual reading in progress without a link', async () => {
  const row = { id: 7, kind: 'personal', product: 'personal', status: 'pending', title: null, year: 2027,
    created_at: '2026-11-15T00:00:00Z', href: '/matrix/individual/7', inputs: { birth: '1990-05-14', sex: 'f' } } as never;
  await render(<IndividualCard row={row} />);
  expect(screen.getByTestId('individual-mine-7')).toHaveTextContent(/Индивидуальный разбор.*Куплен.*В работе/);
  expect(screen.queryByText(/Открыть/)).toBeNull();
});

it('names a pair by its partners: two fields, the names go to the server', async () => {
  const reload = jest.fn();
  const pair = { ...(base as object), product: 'pair', birth: undefined, access: 'subscription', access_until: null,
    inputs: { a: { birth: '1993-03-31', name: null }, b: { birth: '1994-12-27', name: null } }, title: 'Пара 31 марта 1993 и 27 декабря 1994' } as never;
  await render(<ReadingCard row={pair} reload={reload} />);
  await fireEvent.press(screen.getByTestId('reading-rename-5'));
  await fireEvent.changeText(screen.getByTestId('pair-name-a-5'), ' Сергей ');
  await fireEvent.changeText(screen.getByTestId('pair-name-b-5'), 'Вика');
  await fireEvent.press(screen.getByTestId('reading-rename-save-5'));
  expect(mockApi).toHaveBeenCalledWith('/readings/5', expect.any(Function), { method: 'PATCH', body: { names: { a: 'Сергей', b: 'Вика' } } });
  expect(reload).toHaveBeenCalled();
});

it('opens the reading its tab already shows by going back to that tab, not by address', async () => {
  const view = await render(<><Shown tab="matrix" what={matrixShown(5)} /><ReadingCard row={{ ...(base as object), access: 'forever' } as never} reload={() => {}} /></>);
  mockOpen.mockClear();
  await fireEvent.press(screen.getByText(/Открыть/));
  expect(mockNavigation.dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'JUMP_TO', payload: expect.objectContaining({ name: 'matrix' }), target: 'tabs-1' }));
  expect(mockNavigation.goBack).toHaveBeenCalledTimes(1); expect(mockOpen).not.toHaveBeenCalled();
  await view.unmount();
  // the tab shows the couple with other labels («Партнёр 1» where the reading says «Вы»): it opens by its address
  const pair = { ...(base as object), id: 9, product: 'pair', birth: null, inputs: { a: { birth: '1993-03-31' }, b: { birth: '1994-12-27', name: 'Вика' } }, access: 'forever' };
  const other = await render(<><Shown tab="pair" what={pairShown('1993-03-31', '1994-12-27', undefined, 'Вика')} /><ReadingCard row={pair as never} reload={() => {}} me="1993-03-31" /></>);
  await fireEvent.press(screen.getByText(/Открыть/));
  expect(mockOpen).toHaveBeenCalledWith('/readings/9'); expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
  await other.unmount();
  await render(<><Shown tab="pair" what={pairShown('1993-03-31', '1994-12-27', 'Вы', 'Вика')} /><ReadingCard row={pair as never} reload={() => {}} me="1993-03-31" /></>);
  await fireEvent.press(screen.getByText(/Открыть/));
  expect(mockNavigation.goBack).toHaveBeenCalledTimes(2);
});
