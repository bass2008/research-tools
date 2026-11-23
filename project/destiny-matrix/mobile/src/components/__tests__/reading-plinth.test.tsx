import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { SectionOut } from '@/lib/publicSpec';
import { ReadingPlinth, singleUnlock } from '../ReadingPlinth';

let mockAllowed = true;
let mockLocale: 'ru' | 'en' = 'ru';
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: mockLocale, session: null,
  t: (ru: string, en: string) => mockLocale === 'ru' ? ru : en }) }));
jest.mock('../../state/Billing', () => ({ useBilling: () => ({ canPurchase: mockAllowed, canBuy: mockAllowed, price: () => '€5.00' }) }));

const section = (key: string, locked = false): SectionOut => ({ key, title: `Title ${key}`, access: locked ? 'paid' : 'free',
  lead: '', locked, positions: [{ arcanum: 3, label: 'Public', href: '/encyclopedia/arcanum/3' }] });
const sections = [section('character'), section('center'), section('purpose', true), section('money', true)];

beforeEach(() => { mockAllowed = true; mockLocale = 'ru'; jest.clearAllMocks(); });

it('counts read, open and locked chapters and continues with the first unread one', async () => {
  const read = jest.fn();
  await render(<ReadingPlinth sections={sections} readKeys={['character']} unlock={singleUnlock({ birth: '1987-06-14', sex: 'f' })} onRead={read} />);
  expect(screen.getByLabelText('прочитано 1, открыто 2, закрыто 2')).toBeTruthy();
  expect(screen.getByText('Продолжить')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('reading-plinth-next'));
  expect(read).toHaveBeenCalledWith('center');
  await fireEvent.press(screen.getByTestId('reading-plinth-unlock'));
  expect(mockPush).toHaveBeenCalledWith('/purchase?product=single&birth=1987-06-14&sex=f');
});

it('shows no purchase link where purchases are unavailable', async () => {
  mockAllowed = false;
  await render(<ReadingPlinth sections={sections} readKeys={[]} unlock={singleUnlock({ id: '9' })} onRead={jest.fn()} />);
  expect(screen.queryByTestId('reading-plinth-unlock')).toBeNull();
  expect(screen.queryByText(/€/)).toBeNull();
  expect(screen.getByText('Начать чтение')).toBeTruthy();
});

it('has no purchase link once every chapter is open', async () => {
  mockLocale = 'en';
  await render(<ReadingPlinth sections={[section('character'), section('center')]} readKeys={['character', 'center']}
    unlock={singleUnlock({ id: '9' })} onRead={jest.fn()} />);
  expect(screen.queryByTestId('reading-plinth-unlock')).toBeNull();
  expect(screen.getByLabelText('read 2, all sections open 2')).toBeTruthy();
});

it('offers the full couple reading on the pair page', async () => {
  await render(<ReadingPlinth sections={[{ key: 'pair-summary', title: 'Главное' }, { key: 'pair-money', title: 'Деньги', locked: true }]}
    readKeys={[]} unlock={{ product: 'pair', href: '/purchase?product=pair&a=1990-01-01&b=1991-02-02' }} onRead={jest.fn()} />);
  await fireEvent.press(screen.getByTestId('reading-plinth-unlock'));
  expect(mockPush).toHaveBeenCalledWith('/purchase?product=pair&a=1990-01-01&b=1991-02-02');
});
