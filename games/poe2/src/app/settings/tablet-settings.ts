import { Component, computed, signal } from '@angular/core';
import { COPIED_SHOWN_MS, STASH_SEARCH_MAX_LENGTH } from '../constants';
import { interfaceLanguage, TrPipe } from '../core/i18n';
import { settings, updateSettings } from '../core/settings';
import { withMapRollingEntry } from '../map-check/map-rolling-entry';
import { TABLETS, TABLET_UPDATED, type TabletMod, TIERS } from '../tablets/tablet-mods';
import { modsOfRegex, savedTabletRegex, tabletRegex, TABLETS_GROUP } from '../tablets/tablet-regex';

/** Settings → Tablet mods: which mods make a tablet worth more, in tiers, and a stash search for the marked ones. */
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
        <div class="flex items-center gap-2.5 border-b border-line-strong bg-raised px-3 py-1.5" [attr.data-test]="'tier-' + group.tier">
          <input type="checkbox" class="accent-gold" [attr.data-test]="'mark-' + group.tier" [attr.aria-label]="'Mark the whole tier {0}' | tr: group.tier" [title]="'Mark the whole tier {0}' | tr: group.tier"
            [checked]="group.marked === group.mods.length" [indeterminate]="group.marked > 0 && group.marked < group.mods.length" (change)="mark(group.mods, group.marked < group.mods.length)" />
          <span class="tablet-tier" [attr.data-tier]="group.tier">{{ group.tier }}</span>
          @if (group.tier !== 'D') {
            <h2 class="font-semibold" [class]="group.tier === 'C' ? 'text-muted' : 'text-gold-soft'">{{ group.label | tr }}</h2>
            <span class="ml-auto text-muted">{{ group.mods.length }}</span>
          } @else {
            <button class="flex flex-1 text-left font-semibold text-muted hover:text-bright" data-test="show-D" [attr.aria-expanded]="showLowest()" (click)="showLowest.set(!showLowest())">
              {{ group.label | tr }}<span class="ml-auto font-normal">{{ group.mods.length }} {{ showLowest() ? '▴' : '▾' }}</span>
            </button>
          }
        </div>
        @if (group.tier !== 'D' || showLowest()) {
          <ul>
            @for (mod of group.mods; track mod.statId) {
              <li class="border-b border-line" data-test="tablet-mod"><label class="flex cursor-pointer items-baseline gap-2.5 px-3 py-1.5 hover:bg-raised" [class]="marked().has(mod.statId) ? 'bg-selected text-bright' : group.tier === 'C' || group.tier === 'D' ? 'text-muted' : 'text-bright'">
                <input type="checkbox" class="self-center accent-gold" [checked]="marked().has(mod.statId)" (change)="mark([mod], !marked().has(mod.statId))" />
                <span class="w-2.5 shrink-0 text-[12px] font-semibold" [class]="mod.affix === 'P' ? 'text-[#d98a7a]' : 'text-[#8fb4e8]'" [title]="(mod.affix === 'P' ? 'Prefix' : 'Suffix') | tr">{{ mod.affix }}</span>
                <span class="flex-1">{{ mod.text }}</span>
                @if (mod.unsure) {<span class="tablet-unsure" data-test="tablet-unsure" [title]="'Little data: the tier is a guess' | tr">?</span>}
              </label></li>
            }
          </ul>
        }
      }
    </div>
    <span class="text-[12px] text-muted">{{ 'The price check turns on S, A and B mods by itself.' | tr }} <span class="tablet-unsure">?</span> {{ 'Little data, the tier is a guess: such a B is not turned on.' | tr }}</span>
    <div class="flex h-8 items-center gap-2.5 whitespace-nowrap" data-test="tablet-regex">
      @if (regex().text; as text) {
        <code class="min-w-0 flex-1 truncate border border-line bg-well px-2 py-1 text-[12px] text-bright" [title]="text" data-test="tablet-regex-text">{{ text }}</code>
        <span class="text-[12px] tabular-nums" [class]="regex().tooLong ? 'text-warn' : 'text-muted'" [title]="regex().tooLong ? ('Longer than the game takes: mark fewer mods.' | tr) : ''">{{ text.length }}/{{ maxLength }}</span>
        <button class="h-8 px-1.5 text-[12px] text-muted hover:text-bright" data-test="tablet-regex-clear" (click)="mark(tablet().mods, false)">{{ 'Clear' | tr }}</button>
        <button class="h-8 border border-line-strong bg-raised px-3 hover:border-gold disabled:opacity-50" data-test="tablet-regex-copy" aria-live="polite" [disabled]="regex().tooLong" (click)="copy(text)"
          [class.text-good]="copied() === 'yes'" [class.text-bad]="copied() === 'failed'">{{ (copied() === 'yes' ? 'Copied' : copied() === 'failed' ? 'Not copied' : 'Copy') | tr }}</button>
        <button class="h-8 border px-3" data-test="tablet-regex-save" [disabled]="regex().tooLong || saved()" (click)="save()" [title]="'In the group {0} of Stash search; in the game the stash search presets hotkey shows it' | tr: group"
          [class]="saved() ? 'border-line text-good' : regex().tooLong ? 'border-line text-warn' : 'border-gold bg-selected text-gold-soft'">{{ (regex().tooLong ? 'Too long: mark fewer mods' : saved() ? 'Saved in Stash search' : 'Save to Stash search') | tr }}</button>
      } @else {
        <span class="text-[12px] text-muted">{{ 'Mark mods or a whole tier: a stash search finds the tablets with at least one of them.' | tr }}</span>
      }
    </div>
  `,
  host: { class: 'flex min-h-0 flex-1 flex-col gap-3' },
})
export class TabletSettings {
  protected readonly tablets = TABLETS;
  protected readonly updated = computed(() => TABLET_UPDATED.toLocaleDateString(interfaceLanguage() === 'en' ? 'en-GB' : interfaceLanguage(), { dateStyle: 'long' }));
  protected readonly index = signal(0);
  protected readonly showLowest = signal(false);
  protected readonly tablet = computed(() => TABLETS[this.index()]);
  protected readonly maxLength = STASH_SEARCH_MAX_LENGTH;
  protected readonly group = TABLETS_GROUP;
  /** Marks set here, by tablet; until then those of the saved search. */
  private readonly marks = signal<Readonly<Record<string, ReadonlySet<string>>>>({});
  private readonly savedText = computed(() => savedTabletRegex(settings().stashSearch, this.tablet().base));
  protected readonly marked = computed<ReadonlySet<string>>(() => {
    const { base, mods } = this.tablet();
    return this.marks()[base] ?? modsOfRegex(this.savedText() ?? '', mods.map((mod) => mod.statId), settings().language);
  });
  protected readonly regex = computed(() => tabletRegex(this.tablet().base, this.marked(), settings().language));
  protected readonly saved = computed(() => this.regex().text === this.savedText());
  protected readonly groups = computed(() =>
    TIERS.map(({ tier, label }) => {
      const mods = this.tablet().mods.filter((mod) => mod.tier === tier);
      return { tier, label, mods, marked: mods.filter((mod) => this.marked().has(mod.statId)).length };
    }).filter((group) => group.mods.length),
  );

  protected mark(mods: readonly TabletMod[], on: boolean): void {
    const marked = new Set(this.marked());
    for (const { statId } of mods) if (on) marked.add(statId); else marked.delete(statId);
    this.marks.update((marks) => ({ ...marks, [this.tablet().base]: marked }));
  }

  /** What the copy button says for a moment after a click. */
  protected readonly copied = signal<'' | 'yes' | 'failed'>('');
  private copiedTimer?: ReturnType<typeof setTimeout>;

  protected async copy(text: string): Promise<void> {
    const done = await navigator.clipboard.writeText(text).then(() => 'yes' as const, () => 'failed' as const);
    clearTimeout(this.copiedTimer);
    this.copied.set(done);
    this.copiedTimer = setTimeout(() => this.copied.set(''), COPIED_SHOWN_MS);
  }

  protected save(): void {
    const { base } = this.tablet();
    updateSettings({ stashSearch: withMapRollingEntry(settings().stashSearch, base, this.regex().text, [base], TABLETS_GROUP) });
  }
}
