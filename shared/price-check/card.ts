import { NgTemplateOutlet } from '@angular/common';
import { Component, input, type TemplateRef } from '@angular/core';
import { TrPipe } from '@game/core/i18n';
import { NumInput } from '../ui/num-input';
import { PcIcon } from './icon';
import { ItemLinks } from './item-links';
import { ListingFilters } from './listing-filters';
import { NinjaPrice, RelatedItems } from './parts';
import type { PriceCheckView } from './price-check-view';

/**
 * The search card: the item as the game's tooltip, each line its own switch, with its min / max in a panel
 * beside the card, the related items under that panel and the poe.ninja price below. What only one game has
 * comes as templates.
 */
@Component({
  selector: 'pc-card',
  imports: [NgTemplateOutlet, TrPipe, NumInput, PcIcon, ItemLinks, ListingFilters, NinjaPrice, RelatedItems],
  templateUrl: './card.html',
  host: { class: 'pc-card block', 'data-test': 'card', '[attr.data-rarity]': 'm().rarityKey()', '[attr.data-rail]': 'railSide()' },
})
export class SearchCard {
  readonly m = input.required<PriceCheckView>();
  /** The side of the column the min / max panel stands on. */
  readonly railSide = input<'left' | 'right'>('right');
  /** Beside the name plate (an item editor). */
  readonly headSide = input<TemplateRef<unknown>>();
  /** The tooltip of a line's tier; its `$implicit` is `modDetail` of the line. */
  readonly tierTip = input<TemplateRef<unknown>>();
  /** Before a line's tier code; `$implicit`: the filter. */
  readonly tierMark = input<TemplateRef<unknown>>();
  /** Before a line's text; `$implicit`: the filter. */
  readonly textMark = input<TemplateRef<unknown>>();
  /** At a line's right end, before its note; `$implicit`: the filter, `group`: its group. */
  readonly endMark = input<TemplateRef<unknown>>();
  /** A row of its own under a line; `$implicit`: the filter. */
  readonly below = input<TemplateRef<unknown>>();
  /** More rows among the affixes. */
  readonly affixRows = input<TemplateRef<unknown>>();
}
