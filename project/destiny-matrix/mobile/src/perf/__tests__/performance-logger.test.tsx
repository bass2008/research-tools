import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { act, render } from '@testing-library/react-native';
import { useState } from 'react';
import { setRenderLog, useWhyRender } from '../PerformanceLogger';

const mockStore: Record<string, string> = {};
jest.mock('../../native/config', () => ({ config: { local: true } }));
jest.mock('expo-secure-store', () => ({ getItem: (key: string) => mockStore[key] ?? null, setItem: (key: string, value: string) => { mockStore[key] = value; } }));

const lines = () => (console.log as jest.Mock).mock.calls.map(call => String(call[0])).filter(line => line.startsWith('PERF '));
function Chart({ points, onTap }: { points: number[]; onTap?: () => void }) { useWhyRender('Chart', { points, onTap }); return null; }
function Screen() {
  const [points] = useState([1, 2]);
  useWhyRender('Screen', {});
  return <Chart points={points} />;
}

beforeEach(() => { setRenderLog(false); jest.spyOn(console, 'log').mockImplementation(() => {}); });
afterEach(() => { jest.restoreAllMocks(); });

it('says nothing while switched off, and what changed once switched on', async () => {
  const view = await render(<Screen />);
  await view.rerender(<Screen />);
  expect(lines()).toEqual([]);
  await act(async () => setRenderLog(true));
  await view.rerender(<Screen />);
  expect(lines()).toEqual(['PERF renders on', 'PERF render Chart first', 'PERF render Screen first']);
  (console.log as jest.Mock).mockClear();
  await view.rerender(<Screen />);
  // the parent re-rendered and the chart got the same points: the line says it ran anyway
  expect(lines()).toEqual(['PERF render Chart state/context', 'PERF render Screen state/context']);
  expect(mockStore['arcana.perf.renders']).toBe('1');
});

it('names the props that changed', async () => {
  setRenderLog(true);
  const view = await render(<Chart points={[1]} />);
  (console.log as jest.Mock).mockClear();
  await view.rerender(<Chart points={[1]} onTap={() => {}} />);
  expect(lines()).toEqual(['PERF render Chart points,onTap']);
});
