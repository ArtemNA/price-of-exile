import { Component, computed, signal } from '@angular/core';
import { interfaceLanguage, TrPipe } from '../core/i18n';
import { TABLETS, TABLET_UPDATED, TIERS } from '../tablets/tablet-mods';

/** Settings → Tablet mods: which mods make a tablet worth more, in tiers. */
@Component({
  selector: 'app-tablet-settings',
  imports: [TrPipe],
  template: `
    <div class="flex items-start justify-between gap-6 text-[12px] text-muted">
      <span class="flex max-w-lg flex-col gap-1"><span>{{ 'Which mods make a tablet worth more. A rough hint, not a price: each mod is judged alone and at its best roll.' | tr }}</span>
        <span class="text-text" data-test="tablets-together">{{ 'Two "weak" mods together can be worth far more than each alone, e.g. monster Effectiveness with monster Rarity: search them with All mods.' | tr }}</span></span>
      <span class="shrink-0" data-test="tablets-updated">{{ 'Data updated: {0}' | tr: updated() }}</span>
    </div>
    <div class="grid grid-cols-8 gap-1" role="group" [attr.aria-label]="'Tablet' | tr">
      @for (tablet of tablets; track tablet.base; let i = $index) {
        <button class="h-8 border text-[12px]" [attr.data-test]="'tablet-' + i" [attr.aria-pressed]="i === index()" (click)="index.set(i)"
          [class]="i === index() ? 'border-gold bg-selected text-gold-soft' : 'border-line-strong bg-raised hover:border-gold'">{{ tablet.base.replace(' Tablet', '') }}</button>
      }
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto border border-line">
      @for (group of groups(); track group.tier) {
        @if (group.tier !== 'D') {
          <h2 class="flex items-center gap-2.5 border-b border-line-strong bg-raised px-3 py-1.5" [attr.data-test]="'tier-' + group.tier">
            <span class="tablet-tier" [attr.data-tier]="group.tier">{{ group.tier }}</span>
            <span class="font-semibold" [class]="group.tier === 'C' ? 'text-muted' : 'text-gold-soft'">{{ group.label | tr }}</span>
            <span class="ml-auto text-muted">{{ group.mods.length }}</span>
          </h2>
        } @else {
          <button class="flex w-full items-center gap-2.5 border-b border-line-strong bg-raised px-3 py-1.5 text-left text-muted hover:text-bright" data-test="tier-D"
            [attr.aria-expanded]="showLowest()" (click)="showLowest.set(!showLowest())">
            <span class="tablet-tier" data-tier="D">D</span><span class="font-semibold">{{ group.label | tr }}</span>
            <span class="ml-auto">{{ group.mods.length }} {{ showLowest() ? '▴' : '▾' }}</span>
          </button>
        }
        @if (group.tier !== 'D' || showLowest()) {
          <ul>
            @for (mod of group.mods; track mod.statId) {
              <li class="flex items-baseline gap-2.5 border-b border-line px-3 py-1.5" data-test="tablet-mod" [class]="group.tier === 'C' || group.tier === 'D' ? 'text-muted' : 'text-bright'">
                <span class="w-2.5 shrink-0 text-[12px] font-semibold" [class]="mod.affix === 'P' ? 'text-[#d98a7a]' : 'text-[#8fb4e8]'" [title]="(mod.affix === 'P' ? 'Prefix' : 'Suffix') | tr">{{ mod.affix }}</span>
                <span class="flex-1">{{ mod.text }}</span>
                @if (mod.unsure) {<span class="tablet-unsure" data-test="tablet-unsure" [title]="'Little data: the tier is a guess' | tr">?</span>}
              </li>
            }
          </ul>
        }
      }
    </div>
    <span class="text-[12px] text-muted">{{ 'The price check turns on S, A and B mods by itself.' | tr }} <span class="tablet-unsure">?</span> {{ 'Little data, the tier is a guess: such a B is not turned on.' | tr }}</span>
  `,
  host: { class: 'flex min-h-0 flex-1 flex-col gap-3' },
})
export class TabletSettings {
  protected readonly tablets = TABLETS;
  protected readonly updated = computed(() => TABLET_UPDATED.toLocaleDateString(interfaceLanguage() === 'en' ? 'en-GB' : interfaceLanguage(), { dateStyle: 'long' }));
  protected readonly index = signal(0);
  protected readonly showLowest = signal(false);
  protected readonly groups = computed(() => {
    const { mods } = TABLETS[this.index()];
    return TIERS.map(({ tier, label }) => ({ tier, label, mods: mods.filter((mod) => mod.tier === tier) })).filter((group) => group.mods.length);
  });
}
