import { beforeEach, expect, it, jest } from '@jest/globals';
import { Text } from 'react-native';
import { render, screen, waitFor } from '@testing-library/react-native';
import { useGoogleAvailable } from '../../native/useGoogleAvailable';

const mockApi = jest.fn<(...args: unknown[]) => Promise<unknown>>();
jest.mock('../../state/AppState', () => ({ useApp: () => ({ api: mockApi }) }));
const mockBuild = { store: 'google' };
jest.mock('../../native/config', () => ({ get config() { return mockBuild; } }));

function Probe({ active }: { active: boolean }) {
  return <Text testID="google">{useGoogleAvailable(active) ? 'shown' : 'hidden'}</Text>;
}
beforeEach(() => { jest.clearAllMocks(); mockBuild.store = 'google'; });

it('shows Google only when the server enables it for this country', async () => {
  mockApi.mockResolvedValue({ enabled: true, client_id: '123-client.apps.googleusercontent.com' });
  await render(<Probe active />);
  await waitFor(() => expect(screen.getByTestId('google')).toHaveTextContent('shown'));
  expect(mockApi).toHaveBeenCalledWith('/mobile/auth/google/config', expect.any(Function), { anonymous: true });
});

it.each([
  ['Russia', () => mockApi.mockResolvedValue({ enabled: false, client_id: null })],
  ['an unreachable server', () => mockApi.mockRejectedValue(new Error('offline'))],
  ['an unexpected answer', () => mockApi.mockResolvedValue({ token: 'x' })],
])('keeps Google hidden for %s', async (_case, answer) => {
  answer();
  await render(<Probe active />);
  await waitFor(() => expect(mockApi).toHaveBeenCalled());
  expect(screen.getByTestId('google')).toHaveTextContent('hidden');
});

it('asks nothing where there is no sign-in form', async () => {
  await render(<Probe active={false} />);
  expect(screen.getByTestId('google')).toHaveTextContent('hidden');
  expect(mockApi).not.toHaveBeenCalled();
});

it('the RuStore build shows no Google button and does not ask the server', async () => {
  mockBuild.store = 'rustore';
  mockApi.mockResolvedValue({ enabled: true, client_id: '123-client.apps.googleusercontent.com' });
  await render(<Probe active />);
  expect(screen.getByTestId('google')).toHaveTextContent('hidden');
  expect(mockApi).not.toHaveBeenCalled();
});
