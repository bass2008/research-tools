import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { PermissionsAndroid, Platform, Pressable, Text } from 'react-native';
import { ReminderProvider, useReminder } from '../Reminder';
import { dailyNative, defaultReminder } from '../../native/dailyNative';

jest.mock('../../native/dailyNative', () => {
  const defaults = { enabled: false, hour: 9, minute: 0, locale: 'ru' };
  return { defaultReminder: defaults, dailyNative: {
    configure: jest.fn<() => Promise<typeof defaults>>().mockResolvedValue(defaults),
    setReminder: jest.fn(async (enabled: boolean, hour: number, minute: number) => ({ ...defaults, enabled, hour, minute })),
    setBirth: jest.fn<() => Promise<typeof defaults>>().mockResolvedValue(defaults),
  } };
});
jest.mock('../../daily/DailyWidget', () => ({ updateDailyWidget: jest.fn<() => Promise<void>>().mockResolvedValue(undefined) }));
jest.mock('../AppState', () => ({ useApp: () => ({ locale: 'ru', ready: true }) }));
let mockMe: { birth: string } | null = null;
jest.mock('../Me', () => ({ useMe: () => ({ me: mockMe, ready: true }) }));

function Harness() {
  const { state, change, ready } = useReminder();
  return <>
    <Text>{ready ? 'ready' : 'loading'}</Text><Text>{state.enabled ? 'on' : 'off'}</Text>
    <Pressable testID="enable" onPress={() => change(true)} />
    <Pressable testID="disable" onPress={() => change(false)} />
    <Pressable testID="time" onPress={() => change(state.enabled, 8, 30)} />
  </>;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockMe = null;
  Platform.OS = 'android';
  Object.defineProperty(Platform, 'Version', { get: () => 35, configurable: true });
  jest.spyOn(PermissionsAndroid, 'check').mockResolvedValue(false);
  jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
  jest.mocked(dailyNative!.configure).mockResolvedValue(defaultReminder);
});

it('starts off, and editing time while off does not ask permission or enable it', async () => {
  await render(<ReminderProvider><Harness /></ReminderProvider>);
  await waitFor(() => expect(screen.getByText('ready')).toBeTruthy());
  expect(screen.getByText('off')).toBeTruthy();
  expect(PermissionsAndroid.request).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('time'));
  await waitFor(() => expect(dailyNative!.setReminder).toHaveBeenCalledWith(false, 8, 30));
  expect(PermissionsAndroid.request).not.toHaveBeenCalled();
});

it('asks only on enable, persists the choice, and cancels without asking again', async () => {
  await render(<ReminderProvider><Harness /></ReminderProvider>);
  await waitFor(() => expect(screen.getByText('ready')).toBeTruthy());
  await fireEvent.press(screen.getByTestId('enable'));
  await waitFor(() => expect(screen.getByText('on')).toBeTruthy());
  expect(PermissionsAndroid.request).toHaveBeenCalledTimes(1);
  await fireEvent.press(screen.getByTestId('disable'));
  await waitFor(() => expect(screen.getByText('off')).toBeTruthy());
  expect(dailyNative!.setReminder).toHaveBeenLastCalledWith(false, 9, 0);
  expect(PermissionsAndroid.request).toHaveBeenCalledTimes(1);
});

it('does not schedule a reminder when permission is denied', async () => {
  jest.mocked(PermissionsAndroid.request).mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);
  await render(<ReminderProvider><Harness /></ReminderProvider>);
  await waitFor(() => expect(screen.getByText('ready')).toBeTruthy());
  await fireEvent.press(screen.getByTestId('enable'));
  expect(dailyNative!.setReminder).not.toHaveBeenCalled();
  expect(screen.getByText('off')).toBeTruthy();
});

it('hands the native reminder my birth date and personal day texts', async () => {
  mockMe = { birth: '1987-06-14' };
  await render(<ReminderProvider><Harness /></ReminderProvider>);
  await waitFor(() => expect(screen.getByText('ready')).toBeTruthy());
  expect(dailyNative!.setBirth).toHaveBeenCalledWith('1987-06-14');
  const titles = (jest.mocked(dailyNative!.configure).mock.calls.at(-1) as unknown as [string, string[]])[1];
  expect(titles).toHaveLength(22);
  expect(titles[5]).toMatch(/^6 · Влюблённые\. \S/);
});

it('clears the birth date in the native reminder without my date', async () => {
  await render(<ReminderProvider><Harness /></ReminderProvider>);
  await waitFor(() => expect(screen.getByText('ready')).toBeTruthy());
  expect(dailyNative!.setBirth).toHaveBeenCalledWith('');
});
