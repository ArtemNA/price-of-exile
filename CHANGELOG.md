# Changelog

Each release takes its "What's new" from the section of its tag.

## Unreleased

- Both games: the windows of the item check (Alt+D), the map check and the craft helper move by their title bar, as the price check and
  the stash search panel do. Each opens where you left it; a double click on the title bar puts it back.
- Both games: Alt+C puts the craft helper away and brings it back as you left it: the item, the modifiers tried on, tags, search,
  the open line and the place in the list. Also after a price check of something else, or after closing it. The key is in
  Settings → Hotkeys; if you gave Alt+C to something else, it starts without one.
- Both games: a pin in the craft helper's title bar keeps it over the game. Clicks beside it and Esc go to the game; after a check of another
  item or a trip to another window it comes back by itself. Its close button or the hotkey puts it away.

## v1.6.0

- Both games: the item check (Alt+D) of a normal, magic or rare item has a "Crafting" button that opens a craft helper. It lists
  the prefixes and suffixes the item can have, with what gives them: essences, desecration, liquid emotions and the Genesis Tree
  in Path of Exile 2; the bench, veiled modifiers, fossils, influences and beasts in Path of Exile 1. By source, as on PoEDB, or
  by modifier: one line for each, with everything that gives it.
- Each line shows the best tier the item can still get, with the ones its level does not reach struck out before it, and on red
  the weight: the more, the easier it comes. A click opens all the tiers under the modifier, with their item levels, rolls and
  weights, where else it comes from and what it does not go with.
- What the item has is marked by itself. What it can no longer get is struck out with the modifier that is in the way, or greyed
  with the reason.
- "+" tries a modifier on. A source that takes a random modifier off asks which one is gone. Too many are allowed with a warning:
  more prefixes or suffixes than the item takes, a second essence, alloy or liquid emotion, a second modifier of a bone (an
  Altered Collarbone counts too), a second one of the bench.
- Search, tags, a choice of the source and "Only possible" shorten the list. "Back" returns to the links and Find in Stash, and
  the next check opens small again.
- The modifiers come with the app. When the helper opens, it also asks PoE2DB / PoEDB for newer ones, at most once a day for a
  kind of item; without an answer the ones of the app stay.

## v1.5.1

- Path of Exile 2: the price check searches for listings priced in Exalted, Chaos or Divine Orbs by default, the trade site's new option, so
  cheap-looking ones in rare currencies no longer come first. If your default was "Any currency", it changes once; another currency
  you picked stays. The choice is in the price check and in Settings.

## v1.5.0

- Path of Exile 2: the price reader (Alt+X) reads the Ritual window too. Uniques, omens and the other special items are told by
  their pictures, also greyed out, red or deferred ones, and each gets its price in its corner; the most valuable stands
  out. The prices come from the same source as the Expedition ones. A "?" after a price means that another item looks the
  same; a "?" alone, that the item was not recognized or has no price. New offers are read again by themselves.
- Path of Exile 1: Alt+X shows prices on the items of the Ritual window: uniques, currency, omens and corpses, told by their pictures,
  with sockets over them or greyed out. A stack shows what all of it is worth. A unique's price is the one without 5 or 6
  links. A corpse looks the same whatever its quality, so it shows a range, from the imperfect one to the perfect one.
  Rare and magic items show nothing. A "?" after a price means that another item looks the same, that the item comes in kinds
  of different prices, or that the stack's number could not be read. The key is in Settings → Hotkeys, the same for both games.
- Path of Exile 2: the price reader shows a price from one chaos up in chaos ("8.8 c" instead of "235 ex"), on the Expedition
  panel too. Divines stay from one divine up, exalted for what is cheaper than a chaos.
- Path of Exile 2: the price reader waits for its page right after a switch from Path of Exile 1: prices read before it had
  loaded were lost.
- Path of Exile 2: a unique that also comes runemastered gets the poe.ninja price of the ordinary one when only its name is
  known; it could be the runemastered one's.
- Path of Exile 2: six items had a wrong picture, or one that did not load, among them Gatecrasher and Call of the Brotherhood.
- Path of Exile 2: the tiers of the tablet mods follow the StashSage prices of 29 December. Twelve mods change their tier. Up to
  S: Mirror Shards on Delirium, Hiveblood on Breach, the additional Runic Modifier on Expedition, the Rare Modifier of Unique
  Monsters on Temple; to A, all on Delirium: Unique Bosses, Simulacrum Splinters, Fracturing Mirrors, 1 additional random
  Modifier. Down to A: Abyssal Depths on Abyss, Omens on Ritual; to B: 1 additional Rogue Exile on Abyss, Rare Monsters on
  Expedition.

## v1.4.4

- Both games: with Ctrl still held after a price check the mouse wheel scrolls the results, and with Alt still held after an item check Esc closes it.

## v1.4.3

- Both games: a hotkey such as Ctrl+D no longer reaches the game as a plain D, which made the character walk with WASD and
  could close the window with the item. This holds for whatever keys you set, except for the hotkeys that open a window: the
  settings, the built-in browser, Wiki, PoEDB, Craft of Exile and FilterBlade.
- Both games: Ctrl, Alt or Shift stays held after a hotkey for as long as you hold it, so the next items can be checked
  without pressing it again.

## v1.4.2

- Path of Exile 2: the price reader (Alt+X) makes the most valuable row on screen stand out: its price is larger, dark on gold,
  with an arrow to the row. Rows worth nearly the same (within 5%) stand out together.
- Path of Exile 2: the price reader no longer leaves out rows with short names, such as a single Chaos Orb, when the count before
  the name is misread. A row whose item it does not know shows "?" instead of nothing.

## v1.4.1

- Path of Exile 2: what the trade site has added since the 23 December patch: the unique tablet Anoint in Blood, runemastered
  versions of 15 more uniques (Abyssus, Kaom's Roots, Seven-League Step and others), 14 bases, among them Enriched Bloodstone
  Amulet, 24 new mods and the effects of the Bat Idol.
- Path of Exile 2: which tablet mods are tier S or A now follows the listings published by StashSage, another free price
  checker, and is refreshed with them now and then. Ten mods change their tier. Up to A: Mirror Shards on Delirium, Rare
  Monsters on Expedition, Effectiveness on Irradiated, 1 additional Azmeri Spirit on Overseer; to S: 1 additional random
  Modifier on Breach. Down: Hiveblood on Breach and the random Modifier on Overseer to A, both Rogue Exile mods on Overseer to
  B and C, the Rare Modifier of Unique Monsters on Expedition to B. Three more lose their "?".
- Path of Exile 2: Settings → Tablet mods shows the day the prices behind the tiers were collected.

## v1.4.0

- Both games: Wiki, PoEDB, Craft of Exile and FilterBlade open right from the price check, by the buttons beside the item's name.
- Both games: FilterBlade shows how your loot filter there treats an item: a button in the item check and a hotkey of its own
  (Settings → Hotkeys, none by default).
- Path of Exile 2: data of the 23 December patch: the uniques Gatecrasher, Goldshaper and Zalatl's Ire, runeforged versions of
  14 more uniques, 13 bases, two support gems, Essence of the Sanguar, Bloodbound Essence, Bat Idol, Mark of Silas, new mods,
  the new "Allocates" passives and the changed Russian names.
- Path of Exile 2: Sanguar Oil, Resin and Thread are found on the trade site's exchange again (their tags there changed), and
  so are Hawk, Panther and Stoat Idol, Raven's Reflection, Shattered Triskelion and The Triskelion Reforged.
- Path of Exile 2: the regexes of the tablet mods follow the present texts of the game: "1 Additional Boss encased in ice",
  for one, was not found by the old one.
- Path of Exile 2: runes you always use can be saved for a kind of item (the sockets beside its name → "Always use for"). A price
  check of such an item with empty sockets then counts them right away; the button is framed in gold, and Reset takes them out.
- Path of Exile 2: a waystone with 8 modifiers searches for ones with as many.
- Path of Exile 2: the number of unrevealed modifiers can be changed before the search; 0 searches for any number.
- Path of Exile 2: twice corrupted items are told from corrupted ones, and a search for a corrupted item leaves them out.
- Path of Exile 2: a search for any crossbow leaves the Trarthan Cannons out, and a cannon is searched by its own base.
- Path of Exile 2: listings priced in greater and perfect orbs show what that is in exalted or divine orbs.
- Path of Exile 2: Mageblood with one known legacy and two duplicates searches for the duplicates too.
- Path of Exile 2: sockets taken by runes that cannot be replaced do not count as available.

## v1.3.1

- Path of Exile 2: Settings → Tablet mods: a Copy button puts the regex of the marked mods on the clipboard.

## v1.3.0

- Path of Exile 2: tablets show how much each mod adds to their value, as a tier from S (most valuable) to D (hardly any
  effect); a "?" marks a tier that is a guess for want of data. The price check picks the valuable mods by itself and
  searches the tablet's own base with at least as many uses left. It searched every mod at once before, and often found nothing.
- Path of Exile 2: Settings → Tablet mods lists the mods of all eight tablets by tier. The tiers are a rough hint, not a
  price: each mod is judged alone, and two weak ones together can be worth far more. "All mods" searches them together.
- Path of Exile 2: mark mods or a whole tier in Settings → Tablet mods and save them to Stash search: the regex finds the
  tablets of that kind with at least one of the marked mods. English and Russian game client.

## v1.2.1

- Both games: the prices on the currency buttons of the Currency Exchange block say that they are the average over 24 hours.

## v1.2.0

- Both games: whatever is traded on the game's own Currency Exchange now shows its real trades of the last 24 hours:
  the price in each currency, how many went for it, and the last hours one by one. That covers currency, fragments,
  runes, lineage gems and divination cards. The trade site's listings, few and often unreal for such items, open with a click.
- Path of Exile 2: the "Market ratio" row is back among the exchange listings, for exalted, chaos and divine.
- Path of Exile 2: the price reader (Alt+X) finds the panel's edges and remembers them, as watch mode did: the prices
  stand right beside the panel.

## v1.1.7

- Path of Exile 2: the price reader (Alt+X) no longer skips rewards with short names (Blazing Flux) when it takes the panel's ornament after the name for letters.

## v1.1.6

- Path of Exile 2: the new lineage gems (Solerai's Spite, Silas' Hunger, Sevira's Devotion and ten more) have prices. All lineage gems and Legacy runes are searched as listings, because the trade site's exchange no longer takes them, and support gems have no empty "Level" any more.
- Path of Exile 2: Sevira's Signets show the uniques Sevira, Sovereign of Silas can drop, with their prices.
- Path of Exile 2: data of the trade site as of 22 December: 78 more "Allocates" passives, new mods, seven items that were not known (Starlit Ore, Lesser Charging Rune, Bloodstone of Sevira, three Zarokh's Reliquary Keys, Runeforged Array Buckler), and prices from the game's exchange for 20 more items.
- Path of Exile 2: pictures for 69 new uniques (the drops of Sevira, Sovereign of Silas among them), 12 Legacy runes and Soul Core of Vizoma.

## v1.1.5

- Path of Exile 2: the price reader hides its prices when the panel closes on light maps too: it now looks for the panel's own picture instead of its brightness.
- Path of Exile 2: fixed a rare freeze of the whole app when the price reader showed its prices.

## v1.1.4

- Path of Exile 2: omens are grouped in related items by what they change (Chaotic omens with Chaos Orb, Blessed with Sanctification, Coronation omens with Regal Orbs, Amelioration, Resurgence and Refreshment together) instead of one group of all Ritual omens; league mechanic omens have no group.

## v1.1.3

- Path of Exile 2: related items for essences (each with its four tiers, weakest first; the six corrupted essences together) and for omens (Ritual omens together, Abyss omens apart).
- Path of Exile 2: more related items: runes with their tiers, Orbs of Sacrifice, Infusers, quality currency, Gazes, Sevira's Signets, Origin fragments, the Triskelion, Fluxes and Thaumaturgic Flux, uncut gems by level, Alloys, Starlit Ores, Crests, Soul Cores and Idols.

## v1.1.2

- Path of Exile 2: Forgemark currency is grouped in related items by what it goes on (weapons, armour, jewellery), weakest first, instead of by tier.

## v1.1.1

- Path of Exile 2: Forgemark and Bloodmark currency of Conquerors of Wraeclast has prices (poe.ninja and the game's exchange) and related items by what it applies: Perfect, Greater, plain (with Raw Bloodstone) and Upgrading Forgemarks, and the Bloodvials.

## v1.1.0

- Prices from the game's Currency Exchange in more places, in both games: related items and the value of your stack ("You have" / "Stack"); in Path of Exile 2 also listing prices in other currencies and the bulk offers' market price. What the exchange hardly trades (under 10 a day) keeps poe.ninja's price. The "Price on poe.ninja" block stays poe.ninja's alone, at poe.ninja's rates. Settings → Price check switches all of it back to poe.ninja.

## v1.0.2

- Path of Exile 2: related items are whole again. Necrotic Catalyst is listed with the other catalysts; Refined Catalysts and Ancient Liquids have lists of their own; Potent Liquids, all bones, Omen of Homogenising Exaltation, Transmutation Shard and the missing Legacies joined theirs.
- Path of Exile: Dextral and Sinistral Catalyst are listed with the other catalysts.
- Both games: a list of related items no longer disappears because one of its items is not in the game data.

## v1.0.1

- Path of Exile 2: the "Which one?" window of an unidentified unique is whole again when the price check was moved aside by its title bar; its side was cut. The same for the message about an item that cannot be read.

## v1.0.0

- One app for Path of Exile and Path of Exile 2. It sees which game is in front and works with that one: its prices, its hotkeys, its settings. Everything the separate Price of Exile 2 app did is here.
- Price of Exile 2 updates to this app by itself. On the first start its settings and shortcuts are taken over and the old app is removed. Hotkeys and chat commands that differ from your Path of Exile ones stay as they were, for Path of Exile 2 only. If it was pinned to the taskbar, pin the new one.
- Settings have tabs for the two games; from the game they open on that game. The interface language, the theme, the hotkeys and the chat commands are shared. Where a setting both games have differs, a line under it says what the other game has and one click makes it the same there. A hotkey changed for both can be kept to one game.
- Path of Exile: currency rates and prices come from the game's own Currency Exchange, from your league's trades over the last day, and are renewed every hour; what is hardly traded, or when the exchange does not answer, comes from poe.ninja as before. Settings → Price check switches back to poe.ninja.
- Path of Exile: the PoEDB link opens the modifiers the item can have, not the page of its base, and in the language of your game.
- Path of Exile: clear messages in your language when there is no connection, the trade site limits requests or is down; the age of a listing is in your language too.
- Path of Exile 2: the exchange (currency, runes) shows related items in a panel like the price check's, with whole names and fewer empty lines; the filter lists are dark to the edge; the name plate of a magic item is no longer cut.
- Settings → Price check: how a listed item is shown is picked with the same buttons in both games.
- Updates also come from a mirror on SourceForge: when GitHub does not answer, or opens but its files do not load or stop halfway, the app takes the same signed installer from there instead of hanging. The release page links the mirror too.
- A hotkey pressed while the window still loads (right after the start or after switching games) works once it has loaded; it was lost before.

## v0.2.0

- Price check: a new look, the search card. The item reads as the game's tooltip and every line is its own switch; a searched line is framed. The tier stands on the left (P1, S2), the property a mod is part of on the right (pDPS, AR…), its min / max in a panel beside the card. Every mod of the item is a line, also the ones behind a weapon's DPS, a defence or a total; totals that are off fold into "Show N more". The tier's tooltip names the mods behind the line and their ranges; pointing at a line shows its roll range (the roll sliders of uniques are gone).
- No presets to keep track of on equipment: the card opens on its own choice ("Auto"), any change makes it "Edited", and a click goes back. "All mods" searches every mod at the item's own value, "No mods" this base and its item level. Auto turns on the same filters as before, except that the DPS total is no longer searched next to the physical or elemental DPS.
- Which search an item opens on: a unique or a corrupted item with every mod (a unique that finds nothing that way is searched once more with the card's choice), a normal or fractured item and one with quality over 20 as a crafting base, the rest with Auto. No mod of a fractured item shows twice any more; its F switches between fractured and regular.
- The rarity is the item's own and can be changed: any, not unique, normal, magic, rare. Corrupted is a click on its line: not corrupted, corrupted, either (a corrupted item starts on corrupted).
- Two themes: Game, new and the default, in the game's tooltip colours with its header art, and Graphite. The Awakened PoE Trade theme is gone. Everyone starts on Game once; Graphite can be picked again in Settings → Overlay.
- The price check can be moved by its title bar and opens there again; the strip under it sets how far down it reaches. A double click on either puts it back. By default it takes at most 80% of the game's height, more when a tall card needs it. The stash search panel moves by its title bar too.
- The "Popup position" setting is gone: every popup opens in the centre of the game, the min / max panel is always on the right of the price check.
- Search stays above the listings and lights up when they are older than the filters. Related items stand in a panel beside the card. Anointments show their oils and price under the line.
- The popup no longer shows the previous item or its default size for a moment when it opens.
- The card of a listed item is in the same look and stands left of the price check when there is room, also when that was moved.
- Game data for the patch of 17 December: legacy unique quivers on the Ornate Quiver base (they were not recognised), new mods "Socketed Gems are Supported by Level # Cull the Weak Support", "Gain # Rage on Hit with Axes or Swords" and "#% increased Damage for each Trap and Mine you have", more trade ids for two mods.
- The app's windows no longer open the browser menu on a right click (Back, Refresh, Save as, Print, More tools, Inspect), and browser keys do nothing there: F5 / Ctrl+R reload, Ctrl+P print, Ctrl+F find, Alt+Left back, the mouse back and forward buttons, Ctrl + wheel zoom. Copy and paste still work.

## v0.1.34

- Game data from Awakened PoE Trade 3.30.103: Doryani's Delusion with its fixed life, three new "Socketed Gems are Supported by" mods, more trade ids for some mods, Facetor's Lens with its icon, the new Exalted Orbs with their Russian names.
- Facetor's Lens: listings show their stored experience (in millions).
- Shields: "increased Chance to Block" counts into the Block filter instead of a separate mod line.
- Chronicle of Atzoatl of area level 84 and above searches from 84.
- Fix: with the game in Russian, rare-only suffixes were read as prefixes.

## v0.1.33

- Less memory: the app asks its WebView2 windows (settings, price check, toast, listing card, built-in browser) to keep a small working set. Measured: about 156 → 53 MB of private memory between checks, a check a millisecond or two slower. WebView2 runtimes too old for this keep working as before.
- Fix: in the price check settings, the "Show the item when pointing at a listing" list opened again after a click beside it instead of closing.

## v0.1.32

- Price check: a button of its own next to "Merchant Only" picks the price currency: any (shown as "≈ chaos", the trade site's chaos equivalent), chaos, divine, both, or the new Mirror of Kalandra. The trade site sorts mixed currencies by its own rates and can put 1-mirror listings before cheaper divine ones; picking divine skips them. The button is there before the first search too, and turns orange when a single currency is picked.
- The title bar shows the divine rate with the divine icon (was "⇄") and the mirror rate in divines with the mirror icon; a click shows the details.
- The "Merchant Only" and currency popovers close on a click elsewhere, have no white edges at their corners, and their labels sit in the middle of their radios and toggles.
- The earlier two-column "Price of Exile" look is gone: Graphite (the default) and Awakened PoE Trade remain. Whoever had it picked gets Graphite.

## v0.1.31

Replaces v0.1.29 and v0.1.30: their map rolling regex let some deadly maps through and dimmed some clean ones.

- Map check settings: two buttons make a stash search regex that skips maps with the current profile's deadly mods, or deadly and warning mods. It goes into the "Map rolling" group as "Non-deadly 1" / "Non warn-deadly 1" (one pair per profile): added the first time, updated after that, named once in the interface language. The result under the buttons shows the regex, its length out of 250 and whether the entry was added or updated; a regex longer than 250 characters is not written.
- Each mod gets the shortest piece of its text that nothing else on a map can match. The stash search reads a map's full (advanced) text, so the regex steers clear of base, rare, magic and unique map names, affix names and tags, reminder texts, roll ranges ("35(35-45)%"), signs ("+50%") and " — Unscalable Value", all taken from the game files. Works with the game in English or Russian.
- Fix: with the game in Russian, the map check settings listed English mods.
- Fix: in Russian and Ukrainian, the update banner in the settings, the version row in "About" and the map check settings ran out of their space (text out of buttons, column titles run together, profile III cut off).

## v0.1.28

- Inscribed Ultimatum: the price check searches by its reward and its sacrifice (each can be switched off), not just by the name. Beside it, the sacrifice and the reward are shown with their poe.ninja prices for their counts. The trade site cannot filter by the sacrifice count, so listings with x1 and x8 show too; a "Sacrifice" column shows each listing's count, and those with the item's count stand out. A note above the listings says so.
- Fix: listing cards showed "{0} {1}" instead of the values on some lines (the ultimatum's sacrifice and reward).

## v0.1.27

- Number fields: the first click selects the whole number, so typing replaces it. After that, clicks place the caret, the mouse selects part or all of the text, and Ctrl+A selects all.

## v0.1.26

- Fix: in the Awakened PoE Trade look, a click left of a centred price check (with related items on its right) did not close it.

## v0.1.25

- Fix: the price check in the Awakened PoE Trade look could still open squeezed (seen on Nightmare Maps): the window sometimes kept its default size instead of growing to the game's height.

## v0.1.24

- Fix: the price check could open squeezed in height, its parts over each other, right after a map or item check. The window now ignores a size meant for another check.
- Fix: a scrollbar flashed for a moment when a map check, item check or the stash panel opened.
- Scrollbars are thin and in the theme's colours in every window; the Awakened PoE Trade look keeps its own in the listings.
- Fix: a click into a number field (stat range, item level and others) blanked it, and Backspace erased nothing until you typed something first. The field now keeps its number, so you can erase digits right away, or the whole bound, and search without it.

## v0.1.23

- Facetor's Lens is priced, with a Stored Experience filter: minimum and maximum start at the lens's own value and can be changed.

## v0.1.22

- Fix: rare and normal items on Vestigial bases (for example a rare "Vestigial Golden Mask") were not recognised. They are priced by their base, mods and the vestigial implicit.

## v0.1.21

- The default look is now **Graphite**: neutral graphite with ice-blue tiers, so red, orange and green (map check, price drops, warnings) stand out. It replaces Vaal, whose crimson base swallowed them: if you picked Vaal, you get Graphite; any other choice stays.
- Settings → Overlay → Theme lists Graphite and Awakened PoE Trade first, the earlier two-column look last.
- Fix: with related items shown beside the price check (for example with "Opposite the cursor"), the listing card stood beyond them, away from its row. It now stands right next to the listings.

## v0.1.20

- New default look, **Vaal**: Awakened PoE Trade's price check layout in near-black, crimson and gold, with the game's font. The APT colours and the earlier two-column look stay in Settings → Overlay → Theme.
- New app icon: a golden eye with a crimson diamond pupil.
- After this update everyone starts on the new look once; a theme you pick later stays. Other settings carry over.
- **Import from Awakened PoE Trade** for stash search groups and map check marks (Settings → Stash search / Map check).

## v0.1.19

- Point at the **eye** next to a listing's price to see the listed item as a game tooltip beside the price check: mods with tiers, sockets, properties (Settings → Price check: the eye, with Shift held, always or never).

## v0.1.18

- **Originator's Exalted Orb** and **Primordial Exalted Orb** (new in 3.30) are priced.

## v0.1.17

- Fix: the price check hotkey sometimes did nothing until the next alt-tab. The app now checks 4 times a second that it knows the game is in front, and retries a hotkey another app held (for example Awakened PoE Trade with the same key).
- **Shift+Space** opens the settings from the game, as in Awakened PoE Trade (Settings → Hotkeys → Open settings).

## v0.1.16

Game data and price check updates from Awakened PoE Trade 3.30.102.

- **Not Catalysed** filter for rings, amulets and belts without quality.
- Chronicle of Atzoatl: the 3.30 rooms (Cradle of Creation, renamed rooms) and what each room does, under its line.
- Twice Corrupted items: the corrupted switch says so, and a once corrupted item is searched without twice corrupted ones.
- Rare-only mods are recognized as prefixes or suffixes and tagged.
- Maps: Atlas Drops and More Threads are read, Atlas Drops can be searched, and maps with 9 mods get the mod count filter.
- **Viscera** are priced: the price check searches the trade category of the body part (head, torso, upper or lower limb).
- Game data 3.30.0.3.

## v0.1.15

- Game data for 3.30 (Covens), taken from Awakened PoE Trade 3.30.101: new items and mods, and the price check reads rolls whose range the game now writes as "(...)". Threads get poe.ninja prices. Items removed from the game in 3.30 (Scarabs, Sacrifice and Mortal fragments, …) are no longer recognized.

## v0.1.14

- Mercenary Warrants are priced the way Awakened PoE Trade shows them: each skill of the mercenary is a group with its icon and its linked supports, opened with the arrow; supports show their tier and Req / N-1; the 6-Link filter and the "None of" group have their proper texts. Fix: opening a skill showed only the 6-Link line and none of its supports.

## v0.1.13

- **Themes**: Settings → Overlay → Theme. Besides ours there is **Awakened PoE Trade**: APT's colours and fonts in every window and APT's price check, laid out as APT does it (one column as tall as the game, next to the inventory or the stash, related items beside it), over Price of Exile's own price check. "Centre of the game" and "Opposite the cursor" apply to both themes.
- [THEMING.md](THEMING.md): how to make your own theme.

## v0.1.12

0.1.11 was built but GitHub refused to publish it, so its changes come in this version.

- Releases are published only once all their files are up, so "Check for updates" no longer fails with "Could not fetch a valid release JSON" while a new version is being published.
- Settings: General had grown long, so it is now three sections. General keeps the languages, the game window title, the league and the account; **Overlay** has the popup position and the start message; **About** has the version, "What's new", the update check, automatic updates and the source code link.

## v0.1.10

- A new version is announced in the corner of the screen (the settings window lives hidden in the tray, so its banner alone went unseen). A click opens the settings with "What's new" and the install button.
- "Install new versions automatically" (on by default, Settings → General → Version): a new version found when the overlay starts is installed right away, with a message in the corner, and the overlay restarts by itself. Found later, while the overlay runs (it looks every 6 hours), it is only announced: the restart never comes in the middle of a game. The portable version only announces it.

## v0.1.9

- Requests to pathofexile.com and poe.ninja name the app as it is now: `PriceOfExile/<version> (+https://github.com/ArtemNA/price-of-exile)`, with the version taken from the release itself (it said `PoeTradeOverlay/0.1.0` until now).

## v0.1.8

- Settings: "What's new" next to the version opens its release page with the list of changes; the update banner links the new version's.
- The Russian version of the game: Settings → General → Game language → Русский. Items copied in Russian are read with APT's Russian game data, and the price check, bulk exchange, leagues, "Open on trade site" and the built-in browser use ru.pathofexile.com (or www.pathofexile.com with "Search on the international site"). The game language is apart from the interface language; with English it is always www.pathofexile.com.
- An item copied in another language than the settings say: the popup says which game language to choose.
- Interface languages: English, Ukrainian and Russian (Settings → General → Interface language). Only the overlay's own texts change; item names and mods stay as the game copies them.
- "Opposite the cursor" puts the popup right next to the game's inventory or stash panel the item is in, as APT does, instead of at the far edge of the game.

## v0.1.7

- Fix: the start message in the screen corner did not show in installed builds.
- Installs updated from "PoE Trade Overlay" (before 0.1.2): the Start menu and desktop shortcuts that still started the old version now start Price of Exile.
- Fix: Corrupted / Not corrupted, the base switch, the iLvl and links chips, "Not unique", the stat count and the trade options summary change at once on a click, not only after switching between Pseudo and Mods.

## v0.1.6

- Related items of an item with mods (uniques such as Farrul's Fur) can be folded into one line, "Related · 4", by a click on their heading.
- Related items are found for linked uniques too: poe.ninja names those by links ("6L"), the sets by base.

## v0.1.5

- A new price check layout. A full-width header holds the item's name and base and a switch between the whole category and this base. It also holds item level and links as chips, corrupted as Any / Not corrupted / Corrupted, and the poe.ninja price with its 7 day trend.
- Currencies, fragments, divination cards, gems and maps show their picture next to the name.
- Stat filters are grouped (Properties, Totals, Implicit, Eldritch implicits, Explicit, Crafted) and show mod tiers (T1, T2, …).
- "Σ Mods behind totals" shows which mods a pseudo total adds up.
- Rarely useful filters sit under "Hidden", each with the reason it is hidden.
- An empty modifier can be searched as Any, Prefix or Suffix. The F button is now a "Fractured" switch.
- Prices, bulk offers and the divine rate show currency icons instead of "c" and "div".
- Related items (the set a fragment, splinter or card belongs to and what it turns into) are shown next to the price whenever there are any, as in APT, instead of only on the poe.ninja tab.

## v0.1.4

- Price check: a **Mods** tab next to Pseudo, with every mod on its own ("+70 to maximum Life", "+18 to Strength") instead of pseudo totals ("+79 total maximum Life").
- Price check: an **F** button on mods that also exist as fractured: search the mod as fractured, or as a regular one.
- The price check window is wider (960 px, so mod texts fit) and as tall as its filters need, up to 900 px: items with many mods no longer scroll.
- After pathofexile.com answers "too many requests", the overlay sends it nothing until the time it named is over, instead of making the restriction longer.
- The popup takes the scale of the game's monitor (matters with monitors at different scales) and hides when the game window moves or changes size under it.
- A warning in the settings when the game runs in exclusive fullscreen, where no overlay can show: switch the game to Windowed Fullscreen.
- The league list is reloaded every few hours, so an ended league is replaced without a restart.

## v0.1.3

- The repository is now [ArtemNA/price-of-exile](https://github.com/ArtemNA/price-of-exile): updates and release links use the new address (the old one still redirects).
- The program file is now `price-of-exile.exe`.

## v0.1.2

- New name: **Price of Exile**. After the update, Windows may still list the old "PoE Trade Overlay" in installed apps: uninstall that entry and leave "Delete the application data" unchecked, so the settings stay.
- A short message in the corner of the screen when the overlay starts: it runs, its hotkeys, where the settings are. Can be turned off in Settings → General.
- The settings window opens on the very first start again (it stayed in the tray).
- Portable version: a single exe that runs without installing; it shows when a new version is out instead of updating itself.
- MIT license, an installer with the app's own icon, and release notes like this one.

## v0.1.1

The first release.

- Price check (Ctrl+D): trade listings with stat filters, bulk exchange, poe.ninja price with a 7-day trend and related items.
- Item check (Alt+D): wiki, PoEDB and Craft of Exile links, Find in Stash, weapon DPS; on maps, contracts and logbooks the map check with your marked mods.
- Stash search presets (Alt+F) and chat commands (F5 `/hideout`, F9 `/exit`, `@last` commands).
- Built-in browser for logging in to pathofexile.com and the Cloudflare check.
- Settings window with hotkey recording; the app lives in the tray and updates itself.
