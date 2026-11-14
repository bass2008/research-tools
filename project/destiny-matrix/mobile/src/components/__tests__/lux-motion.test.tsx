import { afterEach, expect, it, jest } from '@jest/globals';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, AppState } from 'react-native';
import { useMotion } from '../lux/motion';

afterEach(() => { jest.restoreAllMocks(); });

it('stops effects on a live system preference change and when the app goes into the background', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  let preference: (value: boolean) => void = () => {};
  let activity: (value: 'active' | 'background') => void = () => {};
  const removedPreference = jest.fn(), removedActivity = jest.fn();
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((event, listener) => {
    if (event === 'reduceMotionChanged') preference = listener as typeof preference;
    return { remove: removedPreference };
  });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((event, listener) => {
    if (event === 'change') activity = listener as typeof activity;
    return { remove: removedActivity };
  });
  const hook = await renderHook(() => useMotion());
  await act(() => activity('active'));
  await waitFor(() => expect(hook.result.current.running).toBe(true));
  await act(() => preference(true));
  expect(hook.result.current.running).toBe(false);
  await act(() => preference(false));
  expect(hook.result.current.running).toBe(true);
  await act(() => activity('background'));
  expect(hook.result.current.running).toBe(false);
  await hook.unmount();
  expect(removedPreference).toHaveBeenCalled();
  expect(removedActivity).toHaveBeenCalled();
});
