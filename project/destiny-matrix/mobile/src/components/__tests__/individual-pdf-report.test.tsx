import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { IndividualReading } from '@/lib/individualReading';
import sample from '@/content/individual-examples/personal.json';
import { IndividualReport } from '../../components/IndividualReport';

const mockReport = jest.fn();
jest.mock('../../native/errors', () => ({ reportError: (...a: unknown[]) => mockReport(...a) }));
const mockApi = jest.fn(async () => ({ url: 'https://storage.example/individual.pdf?X-Amz-Signature=abc' }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() },
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]) }));
const mockApp = { locale: 'ru', t: (ru: string) => ru, session: { user: { id: 1 } }, base: 'https://arcana-sense.com', connection: {}, api: mockApi };
jest.mock('../../state/AppState', () => ({ useApp: () => mockApp }));
jest.mock('../../native/cache', () => ({ cacheGeneration: () => 0, readCache: async () => null, writeCache: async () => {},
  privateDir: () => ({ uri: 'file:///private/', create: () => {} }) }));
jest.mock('../../state/useRemote', () => ({ useRemote: () => ({ loading: false, data: undefined, reload: jest.fn() }) }));
jest.mock('../../components/AppLink', () => ({ AppLink: () => null, useNavigate: () => jest.fn() }));
jest.mock('../../components/MatrixMap', () => ({ MatrixMap: () => null }));
jest.mock('expo-file-system', () => {
  class File { uri: string; constructor(...p: unknown[]) { this.uri = String(p.length); }
    static downloadFileAsync = jest.fn(async () => { throw new Error('java.net.SocketTimeoutException: timeout'); });
    canPreview = async () => true; preview = async () => {}; }
  class Directory { uri = 'file:///private/'; create() {} }
  return { File, Directory, Paths: { document: { uri: 'file:///doc/' }, cache: { uri: 'file:///cache/' } } };
});
jest.setTimeout(30_000);

it('paid individual reading: the storage download fails — a plain text, and Hawk hears it', async () => {
  const row = { ...(sample as unknown as IndividualReading), public_id: '5d1c2f0e-8b3a-4c6d-9e7f-0a1b2c3d4e5f', can_pdf: true, status: 'done' } as IndividualReading;
  await render(<IndividualReport row={row} />);
  await fireEvent.press(screen.getByTestId('individual-pdf'));
  expect(await screen.findByText('Не удалось скачать PDF. Повторите.')).toBeTruthy();
  await waitFor(() => expect(mockApi).toHaveBeenCalledTimes(1));
  expect(mockReport.mock.calls.map(([e, code]) => `${(e as Error).message} | ${code}`)).toEqual(['ArcanaPdfFailed individual_download | pdf']);
});
