import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { NewReadingFab } from '../NewReadingFab';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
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
  expect(mockPush).toHaveBeenLastCalledWith('/compatibility');
  await fireEvent.press(screen.getByTestId('new-reading'));
  await fireEvent.press(screen.getByTestId('new-reading-individual'));
  expect(mockPush).toHaveBeenLastCalledWith(`/web?path=${encodeURIComponent('/individual')}`);
});
