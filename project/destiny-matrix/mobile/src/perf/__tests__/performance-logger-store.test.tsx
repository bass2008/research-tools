import { afterEach, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { perfAvailable, profilerAvailable, setRenderLog, stopProfiling, useWhyRender } from '../PerformanceLogger';

jest.mock('../../native/config', () => ({ config: { local: false } }));
jest.mock('expo-secure-store', () => ({ getItem: () => '1', setItem: () => {} }));
afterEach(() => { jest.restoreAllMocks(); });

function Chart({ points }: { points: number[] }) { useWhyRender('Chart', { points }); return null; }

it('has no render log and no profiler in a store build, whatever the device keeps', async () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  setRenderLog(true);
  const view = await render(<Chart points={[1]} />);
  await view.rerender(<Chart points={[2]} />);
  expect(log.mock.calls.filter(call => String(call[0]).startsWith('PERF '))).toEqual([]);
  expect(perfAvailable()).toBe(false); expect(profilerAvailable()).toBe(false); expect(stopProfiling()).toBeNull();
});
