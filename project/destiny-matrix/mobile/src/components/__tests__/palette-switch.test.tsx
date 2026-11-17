import { expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PaletteSwitch } from '../PaletteSwitch';
import { getScheme } from '../../theme/scheme';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItem: (key: string) => mockStore.get(key) ?? null,
  setItem: (key: string, value: string) => { mockStore.set(key, value); },
}));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (ru: string) => ru }) }));

it('is gold on the first launch, flips to silver and back, and keeps the choice', async () => {
  jest.useFakeTimers();
  await render(<PaletteSwitch />);
  expect(getScheme()).toBe('gold');
  expect(screen.getByTestId('palette-switch').props.accessibilityState).toEqual({ checked: true });
  await fireEvent.press(screen.getByTestId('palette-switch'));
  await act(async () => { jest.advanceTimersByTime(400); });
  expect(getScheme()).toBe('light');
  expect(mockStore.get('arcana.scheme')).toBe('light');
  expect(screen.getByTestId('palette-switch')).toHaveProp('accessibilityLabel', 'Палитра: серебристая');
  await fireEvent.press(screen.getByTestId('palette-switch'));
  await act(async () => { jest.advanceTimersByTime(400); });
  expect(mockStore.get('arcana.scheme')).toBe('gold');
  jest.useRealTimers();
});
