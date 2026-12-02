import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { ReminderSetting } from '../ReminderSetting';

const mockNative: { value: object | null } = { value: null };
jest.mock('../../native/dailyNative', () => ({
  get dailyNative() { return mockNative.value; },
  reminderTime: ({ hour, minute }: { hour: number; minute: number }) => `${hour}:${String(minute).padStart(2, '0')}`,
}));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (ru: string) => ru, locale: 'ru' }) }));
const mockChange = jest.fn(async (..._args: unknown[]) => true);
jest.mock('../../state/Reminder', () => ({ useReminder: () => ({ state: { enabled: true, hour: 9, minute: 0, locale: 'ru' }, ready: true, change: (...a: unknown[]) => mockChange(...a) }) }));
const mockOpen = jest.fn();
// the wheel turns to 7:30 when pressed; the Android dialog is only counted
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true,
  default: (props: { testID: string; onChange: (e: unknown, d: Date) => void }) => {
    const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native');
    return <MockText testID={props.testID} onPress={() => props.onChange({ type: 'set' }, new Date(2026, 0, 1, 7, 30))}>wheel</MockText>;
  },
  DateTimePickerAndroid: { open: (...a: unknown[]) => mockOpen(...a) } }));
jest.mock('../../state/Me', () => ({ useMe: () => ({ me: null }) }));

it('without the reminder module (a native part older than the JS) there is no dead switch', async () => {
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

it('on an iPhone the time opens a wheel in a sheet and «Готово» saves it; Android keeps its own dialog', async () => {
  mockNative.value = {};
  jest.replaceProperty(Platform, 'OS', 'ios');
  await render(<ReminderSetting settings />);
  await fireEvent.press(screen.getByTestId('reminder-time'));
  await fireEvent.press(screen.getByTestId('reminder-time-wheel'));
  await fireEvent.press(screen.getByTestId('reminder-time-done'));
  expect(mockChange).toHaveBeenCalledWith(true, 7, 30);
  expect(mockOpen).not.toHaveBeenCalled();
  jest.restoreAllMocks();
});
