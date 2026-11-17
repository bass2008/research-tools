import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppTabBar, tabHref } from '../AppTabBar';

jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (ru: string) => ru }) }));
jest.mock('../../state/Design', () => ({ useDesign: () => ({ design: { chrome: '#fff' } }) }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(async () => {}) }));
jest.mock('../../state/unread', () => ({ refreshUnread: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));

it('shows the five buttons of the app and opens the chosen screen, on the tabs and on the account', async () => {
  const onSelect = jest.fn();
  await render(<AppTabBar active="matrix" onSelect={onSelect} />);
  for (const id of ['tab-today', 'tab-matrix', 'tab-pair', 'tab-library', 'tab-individual']) expect(screen.getByTestId(id)).toBeTruthy();
  expect(screen.getByTestId('tab-matrix').props.accessibilityState).toEqual({ selected: true });
  await fireEvent.press(screen.getByTestId('tab-pair'));
  expect(onSelect).toHaveBeenCalledWith('compatibility');
  expect([tabHref('index'), tabHref('individual')]).toEqual(['/', '/individual']);
});
