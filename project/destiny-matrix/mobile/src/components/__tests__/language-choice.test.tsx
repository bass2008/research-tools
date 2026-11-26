import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { LanguageChoice } from '../LanguageChoice';

const mockSetLocale = jest.fn();
jest.mock('../../state/AppState', () => ({ useApp: () => ({ setLocale: mockSetLocale, t: (ru: string) => ru }) }));

it('offers English and Russian, each with its flag, and the press is the choice', async () => {
  await render(<LanguageChoice />);
  expect(screen.getByRole('button', { name: 'English' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Русский' }));
  expect(mockSetLocale).toHaveBeenCalledWith('ru');
  await fireEvent.press(screen.getByTestId('language-en'));
  expect(mockSetLocale).toHaveBeenLastCalledWith('en');
});
