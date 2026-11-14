import { existsSync, readFileSync, writeFileSync } from 'node:fs';

// Titles only, for the locked spheres of the pair dial; texts stay on the server (web/lib/pair/corpus.ts).
const LOCKED = ['image', 'fills', 'material', 'money', 'relations', 'tasks', 'spoils', 'values'];
const read = (path) => JSON.parse(readFileSync(new URL(`../../web/content/${path}`, import.meta.url), 'utf8'));
const snapshot = {};
for (const locale of ['ru', 'en']) {
  const titles = {};
  for (const unit of read(`${locale}/pair-units.json`).items) {
    if (LOCKED.includes(unit.unit.split(':')[0]) && typeof unit.title === 'string' && unit.title.trim()) titles[unit.unit] = unit.title;
  }
  // The reading shows the article title for a karmic tail that has an article.
  if (existsSync(new URL(`../../web/content/${locale}/compatibility-karmic-tails.json`, import.meta.url))) {
    for (const item of read(`${locale}/compatibility-karmic-tails.json`).items) {
      if (item.report?.length && item.unit?.title) titles[`tasks:${item.key}`] = item.unit.title;
    }
  }
  if (Object.keys(titles).length < 700) throw new Error(`Too few ${locale} pair titles`);
  snapshot[locale] = titles;
}
writeFileSync(new URL('../src/daily/pair-titles.json', import.meta.url), `${JSON.stringify(snapshot)}\n`);
