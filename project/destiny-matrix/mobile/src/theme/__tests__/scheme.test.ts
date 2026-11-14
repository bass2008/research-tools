import { afterEach, expect, it, jest } from '@jest/globals';
import { StyleSheet } from 'react-native';
import { c, getScheme, setScheme, themed, tokens } from '../scheme';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItem: (key: string) => mockStore.get(key) ?? null,
  setItem: (key: string, value: string) => { mockStore.set(key, value); },
}));

afterEach(() => setScheme('light'));

it('starts in the light scheme when nothing was chosen', () => {
  expect(getScheme()).toBe('light');
});

it('maps gold colours to the site palette and keeps alpha and unknown colours', () => {
  expect(c('#fffaf0')).toBe('#ffffff');
  expect(c('#ac8129')).toBe('#0e8f88');
  expect(c('#c8ac7090')).toBe('#c4d2d990');
  expect(c('0 12px 24px -10px #66502530, 0 2px 5px #82622d12')).not.toMatch(/665025|82622d/);
  expect(c('#0e8f88')).toBe('#0e8f88');
  setScheme('gold');
  expect(c('#ac8129')).toBe('#ac8129');
});

it('remembers the choice and rebuilds style sheets and tokens for the new scheme', () => {
  const sheet = themed(() => StyleSheet.create({ card: { backgroundColor: c('#fffaf0') } }));
  const palette = tokens({ paper: '#fffaf0', radius: 5 });
  expect(sheet.card.backgroundColor).toBe('#ffffff');
  expect(palette.paper).toBe('#ffffff');
  setScheme('gold');
  expect(mockStore.get('arcana.scheme')).toBe('gold');
  expect(sheet.card.backgroundColor).toBe('#fffaf0');
  expect(palette).toEqual({ paper: '#fffaf0', radius: 5 });
});
