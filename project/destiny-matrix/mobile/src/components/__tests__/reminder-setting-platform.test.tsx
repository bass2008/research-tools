import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import { ReminderSetting } from '../ReminderSetting';

const mockNative: { value: object | null } = { value: null };
jest.mock('../../native/dailyNative', () => ({
  get dailyNative() { return mockNative.value; },
  reminderTime: ({ hour, minute }: { hour: number; minute: number }) => `${hour}:${String(minute).padStart(2, '0')}`,
}));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (ru: string) => ru }) }));
jest.mock('../../state/Reminder', () => ({ useReminder: () => ({ state: { enabled: false, hour: 9, minute: 0, locale: 'ru' }, ready: true, change: async () => true }) }));
jest.mock('../../state/Me', () => ({ useMe: () => ({ me: null }) }));

it('without the reminder module (the iPhone build so far) there is no dead switch', async () => {
  mockNative.value = null;
  await render(<ReminderSetting settings />);
  expect(screen.queryByTestId('reminder-toggle')).toBeNull();
});

it('with the module the switch and the time are there', async () => {
  mockNative.value = {};
  await render(<ReminderSetting settings />);
  expect(screen.getByTestId('reminder-toggle')).toBeTruthy();
  expect(screen.getByTestId('reminder-time')).toBeTruthy();
});
