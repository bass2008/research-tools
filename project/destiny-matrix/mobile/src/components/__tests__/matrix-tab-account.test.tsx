import { beforeEach, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import MyMatrix from '../../app/(tabs)/matrix';

let mockParams: Record<string, string | undefined>;
let mockUser: number | undefined;
let mockFocused = false;
const mockSetParams = jest.fn();
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams, useIsFocused: () => mockFocused,
  useNavigation: () => ({ setParams: (...a: unknown[]) => mockSetParams(...a) }) }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ t: (ru: string) => ru, session: mockUser ? { token: 't', user: { id: mockUser } } : null }) }));
jest.mock('../../state/useMyReading', () => ({ useMyReading: () => ({ me: { birth: '1996-04-01', sex: 'f' }, params: { birth: '1996-04-01', sex: 'f' } }) }));
jest.mock('../../state/shownOnTab', () => ({ useShownOnTab: () => {}, matrixShown: (id: string) => id }));
jest.mock('../../components/PersonalReport', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  const React = jest.requireActual<typeof import('react')>('react');
  return { PersonalReport: ({ params }: { params: Record<string, unknown> }) => React.createElement(Text, { testID: 'report' }, JSON.stringify(params)) };
});

beforeEach(() => { jest.clearAllMocks(); mockParams = { id: '82' }; mockUser = 7; mockFocused = false; });

it('a reading of the previous account leaves the tab when another account signs in elsewhere', async () => {
  const view = await render(<MyMatrix />);
  expect(screen.getByTestId('report')).toHaveTextContent(/"id":"82"/);
  expect(mockSetParams).not.toHaveBeenCalled();
  mockUser = 9;
  await view.rerender(<MyMatrix />);
  expect(mockSetParams).toHaveBeenCalledWith({ id: undefined });
});

it('a letter that signs in and opens its bought reading on this tab keeps it', async () => {
  const view = await render(<MyMatrix />);
  mockFocused = true; mockUser = 9; mockParams = { id: '67' };
  await view.rerender(<MyMatrix />);
  expect(mockSetParams).not.toHaveBeenCalled();
  expect(screen.getByTestId('report')).toHaveTextContent(/"id":"67"/);
});

it('the same account, or my own matrix without a reading, changes nothing', async () => {
  const view = await render(<MyMatrix />);
  await view.rerender(<MyMatrix />);
  mockParams = {}; mockUser = 9;
  await view.rerender(<MyMatrix />);
  expect(mockSetParams).not.toHaveBeenCalled();
  expect(screen.getByTestId('report')).toHaveTextContent(/"birth":"1996-04-01"/);
});
