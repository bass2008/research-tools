import { beforeAll, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import type { JsonElement, JsonNode } from 'test-renderer';
import { GoldText } from '../lux/GoldText';
import { setScheme } from '../../theme/scheme';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

beforeAll(() => setScheme('gold'));

it('keeps one accessible label and an invisible measuring text for the SVG gold', async () => {
  await render(<GoldText style={{ fontSize: 30, lineHeight: 36 }}>Сегодня</GoldText>);
  expect(screen.getByRole('header', { name: 'Сегодня' })).toBeTruthy();
  const style = StyleSheet.flatten(screen.getByText('Сегодня').props.style);
  expect(style).toEqual(expect.objectContaining({ fontSize: 30, color: 'transparent', opacity: 0.001 }));
});

it('matches the native cap height instead of enlarging SVG glyphs by the system font scale', async () => {
  await render(<GoldText style={{ fontSize: 40, lineHeight: 48 }}>Настройки</GoldText>);
  const metrics = { x: 8, y: 0, width: 180, height: 50, ascender: 40, descender: 10, xHeight: 16 };
  await fireEvent(screen.getByTestId('gold-font-metrics'), 'textLayout', {
    nativeEvent: { lines: [{ ...metrics, text: ' ', capHeight: 65 }] },
  });
  await fireEvent(screen.getByText('Настройки'), 'textLayout', {
    nativeEvent: { lines: [{ ...metrics, text: 'Настройки', capHeight: 28.6 }] },
  });
  function glyphs(node: JsonNode): JsonElement | undefined {
    if (typeof node === 'string') return;
    if (node.type === 'RNSVGText') return node;
    return node.children.map(glyphs).find(Boolean);
  }
  const text = glyphs(screen.toJSON()!);
  expect(text?.props.font.fontSize).toBeCloseTo(44);
  expect(text?.props.x).toEqual([8]);
  expect(text?.props.y).toEqual([40]);
});

it('prints a plain ink heading in the light scheme', async () => {
  setScheme('light');
  await render(<GoldText style={{ fontSize: 30, lineHeight: 36 }}>Сегодня</GoldText>);
  const heading = screen.getByRole('header', { name: 'Сегодня' });
  expect(StyleSheet.flatten(heading.props.style)).toEqual(expect.objectContaining({ fontSize: 30, color: '#16283c' }));
  expect(screen.queryByTestId('gold-font-metrics')).toBeNull();
  setScheme('gold');
});
