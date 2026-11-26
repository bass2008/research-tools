import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { NewReadingFab } from '../NewReadingFab';

const mockPush = jest.fn(), mockTab = jest.fn(), mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a), dismissTo: (...a: unknown[]) => mockTab(...a),
  navigate: (...a: unknown[]) => mockNavigate(...a) } }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (ru: string) => ru }) }));

it('offers a new personal reading, compatibility or an individual reading', async () => {
  await render(<NewReadingFab />);
  expect(screen.queryByTestId('new-reading-personal')).toBeNull();
  await fireEvent.press(screen.getByTestId('new-reading'));
  await fireEvent.press(screen.getByTestId('new-reading-personal'));
  expect(mockPush).toHaveBeenLastCalledWith('/calculate');
  expect(screen.queryByTestId('new-reading-pair')).toBeNull();
  await fireEvent.press(screen.getByTestId('new-reading'));
  await fireEvent.press(screen.getByTestId('new-reading-pair'));
  expect(mockTab).toHaveBeenLastCalledWith('/compatibility');
  await fireEvent.press(screen.getByTestId('new-reading'));
  await fireEvent.press(screen.getByTestId('new-reading-individual'));
  expect(mockTab).toHaveBeenLastCalledWith('/individual?landing=1');
});

it('switches the tab by navigate when drawn inside the tabs', async () => {
  await render(<NewReadingFab inTabs />);
  await fireEvent.press(screen.getByTestId('new-reading'));
  await fireEvent.press(screen.getByTestId('new-reading-individual'));
  expect(mockNavigate).toHaveBeenLastCalledWith('/individual?landing=1');
});
