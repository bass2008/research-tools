import { expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';
import type { SectionOut } from '@/lib/publicSpec';
import { ReadingSectionBody } from '../ReadingSections';

jest.mock('../../state/AppState', () => ({ useApp: () => ({ locale: 'ru', t: (ru: string) => ru }) }));
jest.mock('../AppLink', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return { AppLink: ({ label }: { label: string }) => <Text>{label}</Text>, useNavigate: () => jest.fn() };
});

const role = (key: string, arcanum: number) => ({ key, label: `Карта ${key}`, question: `Вопрос ${key}`, arcanum, title: `Аркан ${arcanum}`,
  essence: `Суть ${key}`, strength: `Сила ${key}`, risk: `Риск ${key}`, action: `Действие ${key}` });

// Decision 47: the «N аркан в …» link of a point stands under its own card, as on the site, not after the whole chapter.
it('puts each point article link right under its card', async () => {
  const section = { key: 'comfort', title: 'Центр', lead: 'Лид', access: 'free', locked: false,
    positions: [
      { arcanum: 8, label: 'Центр карты', href: '/encyclopedia/arcanum/8', article: { href: '/encyclopedia/position/center/8', label: '8 аркан в центре' } },
      { arcanum: 12, label: 'Вход', href: '/encyclopedia/arcanum/12', article: { href: '/encyclopedia/position/relations/12', label: '12 аркан в отношениях' } },
    ],
    longform: { slug: 'x', title: 'Центр', testId: 'x', lead: 'Лид', summary: 'Итог', strength: 'Опора', tension: 'Напряжение', practice: 'Практика',
      roles: [role('a', 8), role('b', 12)] },
  } as unknown as SectionOut;
  await render(<ReadingSectionBody section={section} />);
  const text = JSON.stringify(screen.toJSON());
  const at = (s: string) => text.indexOf(s);
  expect(at('Действие a')).toBeGreaterThan(-1);
  expect(at('8 аркан в центре')).toBeGreaterThan(at('Действие a'));
  expect(at('8 аркан в центре')).toBeLessThan(at('Карта b'));
  expect(at('12 аркан в отношениях')).toBeGreaterThan(at('Действие b'));
  expect(at('12 аркан в отношениях')).toBeLessThan(at('Практика'));
});
