import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { Platform } from 'react-native';
import { act } from '@testing-library/react-native';
import { Stack, router } from 'expo-router';
import { overTabs } from '../tabs';

// its type declarations re-declare jest's matchers and break toHaveTextContent in every other test: loaded untyped
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { renderRouter } = require('expo-router/testing-library') as { renderRouter: (routes: Record<string, unknown>, options: { initialUrl: string }) => Promise<unknown> };

beforeEach(() => { jest.replaceProperty(Platform, 'OS', 'android'); });
afterEach(() => { jest.restoreAllMocks(); });

// the last options worked out per screen, as the navigator hands them to the native stack
const last: Record<string, string> = {};
const record = (name: string) => (args: Parameters<typeof overTabs>[0]) => {
  const options = overTabs(args);
  last[name] = options.presentation ?? 'card';
  return options;
};

it('opens a screen right over the tabs without detaching them, and one from it as an ordinary card', async () => {
  await renderRouter({
    _layout: () => <Stack><Stack.Screen name="(tabs)" /><Stack.Screen name="cabinet" options={record('cabinet')} /><Stack.Screen name="article" options={record('article')} /></Stack>,
    '(tabs)/_layout': () => <Stack />, '(tabs)/index': () => null, cabinet: () => null, article: () => null,
  }, { initialUrl: '/' });
  await act(async () => router.push('/cabinet'));
  expect(last.cabinet).toBe('transparentModal');
  await act(async () => router.push('/article'));
  expect(last.article).toBe('card');
  // covered once, the cabinet comes back as a card: the article detached the tabs, they return with the cabinet's return
  await act(async () => router.back());
  expect(last.cabinet).toBe('card');
  await act(async () => router.back());
  await act(async () => router.push('/article'));
  expect(last.article).toBe('transparentModal');
  await act(async () => router.back());
  await act(async () => router.push('/cabinet'));
  expect(last.cabinet).toBe('transparentModal');
});
