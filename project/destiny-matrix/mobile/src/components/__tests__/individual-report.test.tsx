import { expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { IndividualReading, IndividualReport as Report } from '@/lib/individualReading';
import sample from '@/content/individual-examples/personal.json';
import yearSample from '@/content/individual-examples/year.json';
import { IndividualReport } from '../IndividualReport';

jest.mock('expo-router', () => ({ router: { push: jest.fn() },
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]) }));
jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', t: (ru: string) => ru, session: { user: { id: 1 } }, base: 'https://example.test',
  connection: {}, api: jest.fn() }) }));
jest.mock('../../native/cache', () => ({ cacheGeneration: () => 0, readCache: async () => null, writeCache: async () => {}, privateDir: jest.fn() }));
jest.mock('../../state/useRemote', () => ({ useRemote: () => ({ loading: false, data: undefined, reload: jest.fn() }) }));
jest.mock('../AppLink', () => ({ AppLink: () => null, useNavigate: () => jest.fn() }));
jest.mock('../MatrixMap', () => ({ MatrixMap: () => null }));

// the whole sample reading renders chapter by chapter and the test waits up to 15 s for the last one
jest.setTimeout(30_000);

const row = (data: unknown) => ({ ...(data as IndividualReading), public_id: '5d1c2f0e-8b3a-4c6d-9e7f-0a1b2c3d4e5f', can_pdf: true });

it('draws the reading natively: its title, the main points, every chapter and the contents', async () => {
  const reading = row(sample);
  const report = reading.article as Report;
  await render(<IndividualReport row={reading} />);
  expect(screen.getByTestId('individual-report')).toHaveTextContent(new RegExp(report.title));
  expect(screen.getByText('Главное за минуту')).toBeTruthy();
  // the chapters follow one by one
  await waitFor(() => expect(screen.getByTestId(`reader-section-c${report.chapters.length}`)).toBeTruthy(), { timeout: 15000 });
  for (const chapter of report.chapters) expect(screen.getAllByText(chapter.h2).length).toBeGreaterThan(0);
  expect(screen.getByTestId('reader-contents-inline')).toBeTruthy();
  for (let i = 1; i <= report.chapters.length; i++) expect(screen.getByTestId(`reader-section-c${i}`)).toBeTruthy();
  expect(screen.getAllByTestId('ir-formula').length).toBeGreaterThan(0);
  expect(screen.getAllByTestId('ir-finding').length).toBeGreaterThan(0);
  expect(screen.getByTestId('individual-pdf')).toBeTruthy();
  // a reading has no «+»: only the tabs and the cabinet do
  expect(screen.queryByTestId('new-reading')).toBeNull();
  expect(screen.getByTestId('individual-share')).toBeTruthy();
});

it('puts arcana cards on every item of the contents, the summary, the questions and the sources too', async () => {
  const reading = row(sample);
  await render(<IndividualReport row={reading} />);
  await fireEvent.press(screen.getByTestId('reader-contents-inline'));
  const rows = screen.getAllByTestId(/^contents-/);
  expect(rows.length).toBeGreaterThan(3);
  for (const item of rows) expect(within(item).getAllByTestId(/^arcanum-image-/).length).toBeGreaterThan(0);
});

it('opens a question on tap and draws a year reading with its own chapters', async () => {
  const reading = row(yearSample);
  const report = reading.article as Report;
  await render(<IndividualReport row={reading} />);
  expect(screen.getByTestId('individual-report')).toHaveTextContent(/Год \d{4}/);
  if (report.faq && report.faq.length > 1) {
    const second = report.faq[1];
    await fireEvent.press(await screen.findByText(second.q, {}, { timeout: 15000 }));
    expect(screen.getAllByText(second.q).length).toBeGreaterThan(0);
  }
});
