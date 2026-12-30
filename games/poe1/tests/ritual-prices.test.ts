import { expect, it } from 'vitest';
import { priceDbFromNinja } from '../src/app/core/ninja-prices';
import { type RitualItem, ritualLabel, ritualLabels } from '../src/app/reader/ritual-prices';

const line = (name: string, chaos: number, variant?: string) => ({ name, chaos, variant, graph: [] });
const sources = {
  rates: new Map([['Chaos Orb', 1], ['Divine Orb', 200], ['Orb of Fusing', 0.32], ['Mirror Shard', 4000]]),
  prices: priceDbFromNinja({
    currencyOverviews: [],
    itemOverviews: [
      { type: 'UniqueArmour', lines: [line('Tabula Rasa', 12, 'Simple Robe, 6L'), line('Shadowstitch', 396, 'Sacrificial Garb, 6L'), line('Kaom\'s Heart', 900, 'Glorious Plate')] },
      { type: 'UniqueWeapon', lines: [line('Starforge', 971, 'Infernal Sword, 6L'), line('Starforge', 50, 'Infernal Sword')] },
      { type: 'UniqueJewel', lines: [line('Combat Focus', 61, 'Crimson Jewel'), line('Combat Focus', 28, 'Cobalt Jewel')] },
      { type: 'Corpse', lines: [line('Perfect Forest Tiger', 3800), line('Forest Tiger', 5), line('Imperfect Forest Tiger', 1.8), line('Perfect Hydra', 15), line('Hydra', 5.2), line('Imperfect Hydra', 1)] },
      { type: 'Omen', lines: [line('Omen of Fortune', 400)] },
    ],
  }),
};
const item = (names: string[], more: Partial<RitualItem> = {}): RitualItem => ({ x: 10, y: 20, width: 52, height: 104, names, others: [], count: null, ...more });
const text = (names: string[], more?: Partial<RitualItem>) => ritualLabel(item(names, more), sources)?.text;

it('prices uniques, currency and omens in chaos, from a divine up in divines', () => {
  expect(ritualLabel(item(['UNIQUE::Tabula Rasa']), sources)).toMatchObject({ x: 10, y: 20, width: 52, height: 104, kind: 'price', text: '12 c', row: 'Tabula Rasa', parts: [{ amount: '12' }] });
  expect(text(['UNIQUE::Kaom\'s Heart'])).toBe('4.5 div');
  expect(text(['ITEM::Mirror Shard'], { count: 1 })).toBe('20 div');
  expect(text(['ITEM::Omen of Fortune'])).toBe('2 div');
});

it('counts the whole stack', () => {
  expect(text(['ITEM::Orb of Fusing'], { count: 1 })).toBe('0.3 c');
  expect(ritualLabel(item(['ITEM::Orb of Fusing'], { count: 20 }), sources)).toMatchObject({ text: '6.4 c', row: '20x Orb of Fusing' });
  // The number is there, but could not be read: one orb's price.
  expect(text(['ITEM::Divine Orb'], { count: 0 })).toBe('1 div?');
});

it('leaves out rare items, what was not recognized and what has no price', () => {
  expect(text(['BASE::Simple Robe'])).toBeUndefined();
  expect(text(['UNIQUE::Tabula Rasa'], { others: ['BASE::Simple Robe'] })).toBeUndefined();
  expect(text([])).toBeUndefined();
  expect(text(['UNIQUE::Unheard Of'])).toBeUndefined();
});

it('shows the price without links, and a "?" where the kinds cost differently', () => {
  expect(text(['UNIQUE::Starforge'])).toBe('50 c');
  // Known with links only, and may come without.
  expect(text(['UNIQUE::Shadowstitch'])).toBe('2 div?');
  expect(text(['UNIQUE::Combat Focus'])).toBe('28 c?');
  expect(text(['UNIQUE::Tabula Rasa'], { others: ['UNIQUE::Starforge'] })).toBe('12 c?');
  // One picture for both: the cheaper.
  expect(text(['UNIQUE::Starforge', 'UNIQUE::Tabula Rasa'])).toBe('12 c?');
});

it('shows what a corpse costs from the worst quality to the best', () => {
  expect(ritualLabel(item(['CORPSE::Hydra']), sources)).toMatchObject({ text: '1–15 c', parts: [{ amount: '1–15' }] });
  expect(text(['CORPSE::Forest Tiger'])).toBe('0–19 div');
});

it('marks the most valuable', () => {
  const labels = ritualLabels([item(['UNIQUE::Tabula Rasa']), item(['BASE::Simple Robe']), item(['UNIQUE::Kaom\'s Heart'])], sources);
  expect(labels.map(({ text: shown, top }) => [shown, !!top])).toEqual([['12 c', false], ['4.5 div', true]]);
});
