import type { FilterNumeric, ItemFilters } from '../../lib/apt/web/price-check/filters/interfaces';
import type { ItemLine } from '@shared/price-check/price-check-view';
import { t } from '../core/i18n';

/** The item lines in APT's order (`FiltersBlock.vue`). */
export function itemLines(filters: ItemFilters): ItemLine[] {
  const chips: ItemLine[] = [];
  const numeric = (key: keyof typeof filters, i18n: string) => {
    const filter = filters[key] as FilterNumeric | undefined;
    if (filter) chips.push({ kind: 'numeric', key, name: t(i18n, ''), filter });
  };
  const readonly = (key: string, text: string) => chips.push({ kind: 'logical', key, text, active: true });
  const logical = (key: string, filter: { disabled: boolean } | undefined, text: string, always = false, img?: string) => {
    if (filter) {
      chips.push({ kind: 'logical', key, text, img, active: always || !filter.disabled, toggle: () => (filter.disabled = !filter.disabled) });
    }
  };
  numeric('linkedSockets', 'item.linked_sockets');
  numeric('mapTier', 'item.map_tier');
  if (filters.mapCompletionReward) readonly('reward', t('item.map_foil_reward', filters.mapCompletionReward.name));
  numeric('areaLevel', 'item.area_level');
  numeric('sentinelCharge', 'item.sentinel_charge');
  if (filters.mapBlighted?.value) readonly('blighted', t(filters.mapBlighted.value));
  numeric('itemLevel', 'item.item_level');
  numeric('stackSize', 'item.stock');
  numeric('storedExperience', 'item.stored_experience');
  numeric('whiteSockets', 'item.white_sockets');
  numeric('gemLevel', 'item.gem_level');
  numeric('quality', 'item.quality');
  logical('notCatalysed', filters.notCatalysed, t('item.not_catalysed'));
  for (const influence of filters.influences ?? []) {
    logical(`influence-${influence.value}`, influence, t(influence.value), false, `pc-influence pc-influence-${influence.value}`);
  }
  if (filters.ultimatumReward) logical('ultimatumReward', filters.ultimatumReward, t('item.ultimatum_reward', filters.ultimatumReward.text));
  if (filters.ultimatumSacrifice) logical('ultimatumSacrifice', filters.ultimatumSacrifice, t('item.ultimatum_sacrifice', filters.ultimatumSacrifice.text));
  logical('unidentified', filters.unidentified, t('item.unidentified'));
  logical('veiled', filters.veiled, t('item.veiled'));
  logical('foil', filters.foil, t('item.foil_unique'));
  if (filters.mirrored && !filters.mirrored.hidden) {
    logical('mirrored', filters.mirrored, t(filters.mirrored.disabled ? 'item.not_mirrored' : 'item.mirrored'), true);
  }
  if (filters.split && !filters.split.hidden) {
    logical('split', filters.split, t(filters.split.disabled ? 'item.not_split' : 'item.split'), true);
  }
  return chips;
}
