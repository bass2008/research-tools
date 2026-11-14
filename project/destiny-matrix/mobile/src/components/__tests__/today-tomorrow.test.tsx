import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { personalPoints } from '@/lib/pair/engine';
import { dayNumber as dayArcanum } from '@/lib/today/model';
import { Tomorrow } from '../today/Tomorrow';

const mockApi = async () => null;
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', t: (ru: string) => ru, api: mockApi }) }));
jest.mock('../ReminderSetting', () => ({ ReminderSetting: () => null }));
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

it('shows tomorrow’s energy next to the reminder', async () => {
  const birth = '1993-03-31';
  const n = dayArcanum({ y: 1993, m: 3, d: 31 }, new Date(2026, 10, 13, 12));
  await render(<Tomorrow birth={birth} points={personalPoints(birth, 'ru') as Record<string, number>} dateKey="2026-11-12" />);
  expect(screen.getByTestId('today-tomorrow')).toHaveTextContent(/Завтра · пятница, 13 ноября/);
  expect(screen.getByTestId('today-tomorrow-title')).toHaveTextContent(new RegExp(`^${n} · `));
});
