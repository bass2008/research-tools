import { expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { ModeTabs, useTodayMode } from '../today/ModeTabs';
import { writeDeviceData } from '../../native/cache';

jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', t: (ru: string) => ru }) }));
jest.mock('../../native/cache', () => ({
  readDeviceData: jest.fn(async () => 'pair'),
  writeDeviceData: jest.fn(async () => {}),
}));

function Screen() {
  const [mode, setMode] = useTodayMode();
  return <><ModeTabs value={mode} onChange={setMode} /><Text testID="mode">{String(mode)}</Text></>;
}

it('restores the remembered mode and remembers a new choice on the device', async () => {
  await render(<Screen />);
  await act(async () => {});
  expect(screen.getByTestId('mode')).toHaveTextContent('pair');
  expect(screen.getByTestId('today-mode-pair').props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByTestId('today-mode-personal'));
  expect(screen.getByTestId('mode')).toHaveTextContent('personal');
  expect(writeDeviceData).toHaveBeenCalledWith('arcana.today.mode', 'personal');
});
