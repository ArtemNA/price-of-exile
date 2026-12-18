# Changelog

## Unreleased

- Price check: when the prices take long, the window says why: "The trade site is still answering: 8 s" or "Request limit of the trade site: 40 s left". The log has a line per request to the trade site with how long the site took and how long the request waited for the limits ("[trade] search -> 200: site 840 ms, queue 0 ms, limit 3/15").
- Settings → price check: with the Currency Exchange chosen, when its data was last updated, in your own time zone.

## v0.4.1

- Mods with a sign inside their text are recognized and searchable: "Expeditions have +36% Surpassing chance to contain an additional Verisium Remnant" on tablets, "+# to Limit" and "+# Cooldown Uses" of skills, "Spells Chain +# times", "-# seconds to base Energy Shield Recharge delay" and others (19 wordings in English, 13 in Russian). They were "not recognized".

## v0.4.0

- Expedition price reader: the prices come from the game's own Currency Exchange, made of your league's trades and renewed right after each hour ends: the newest hours for what trades a lot, up to a day for the rest. poe.ninja steps in for items hardly traded at all and when the exchange data cannot be had. The rates in the price check's title bar come from there too (their week still from poe.ninja). Settings → price check switches both back to poe.ninja alone; everything else keeps using poe.ninja.
- Price check: the title bar no longer starts with a divine's icon, which read as one with the exalted's; its list of rates (and of leagues) no longer stays open for the next item when the window was closed with it.

## v0.3.0

- Price check: the title bar shows the divine in both exalted and chaos, with the game's icons. A click lists all the main rates (mirror, divine and chaos) with their change over the last 7 days, in the window's colours; the tenths of a divine are gone from it.

## v0.2.0

- A right click in the app no longer opens the browser's menu (Back, Refresh, Print, More tools…), and browser keys such as F5, Ctrl+R, Ctrl+P and Ctrl+F do nothing, in every window. Copy and paste in text fields still work.
- Uniques on their newer bases (Runemastered and other variants, e.g. Killjoy, Thunderstep, Hyrri's Ire, Zerphi's Serape) are found again: they were "unknown" or broke the price check since 2026-12-12. Data of the 2026-12-17 PoE2 update: Crimson Copper, Leather and Silver are now Sanguar Resin, Thread and Oil (still priced in bulk); new targes (searched as shields), Killjoy and Thunderstep on Runemastered bases, 9 new mods, the new id of "Every 4 seconds, Recover 4 Life…" and 57 more skill names in "+# to Level of all # Skills".
- Price check of equipment (weapons, armour, jewellery, quivers, jewels, flasks, charms) is one card, the same for every item: the item as the game's tooltip, each line its own switch (the tier on its left, the property it is part of on its right, such as pDPS), its min / max beside the card, sums and hidden lines folded into "Show N more", and no modes to keep track of: the card opens on its own choice, "Auto" (the mods that matter, picked by tier, kind and roll); any change makes it "Edited", and a click goes back; "All mods" (every mod at its own value) and "No mods" (this base and item level) are one-off actions. Every mod is a line of its own, a weapon's local damage and the mods behind totals too; a unique shows its DPS and defences; the rarity is the item's own and can be changed (any, not unique, normal, magic, rare). A new unique searches with every mod by itself, and when that finds nothing, once with the card's choice. The tier's tooltip names the next tier and the item level it needs.
- A new default theme, Game, in the game's tooltip colours with its header art; everyone starts on it once. Graphite stays to pick, with the same card in its own colours; the Exiled Exchange 2 theme and the earlier two-column theme are gone.
- The card is laid out as the game's tooltip: properties, implicits, affixes and sums each between the game's separators; the min / max, the rarity and who sells in what currency stand in a panel beside the column, as the listing preview does, so the column is narrower (480 px). Corrupted is a click on its line: not corrupted, corrupted, either (a corrupted item starts on corrupted).
- The price check no longer opens at a default size and then jumps to the game's full height, and no longer shows the item before or the other side for a moment: its content shows once the new item is drawn at its size.
- The search card: the poe.ninja price is a block of its own above Search; related items are a panel under the min / max panel; Search stays above the listings (lit after an edit, to search again); the rarity line is a switch (this rarity or any); a unique shows all its mods; a long name gets smaller instead of breaking the name plate; waystones and currency stand in the same blocks.
- The stash search panel can be moved: drag its title bar; it opens there again, a double click puts it back in the centre.
- Which search an item opens on: a corrupted item with every mod, a base worth crafting on (fractured, quality over 20, an extra rune socket) as a crafting base. The pick takes a skill-level mod ("+2 to Level of all Melee Skills") and crit chance on jewellery, and a weapon's physical or elemental DPS rather than the total. An anointment shows its oils and price under it.
- The popup position setting is gone: every popup opens centred and goes where it is dragged.
- The price check's bottom can be set: drag the strip under it (the listings scroll inside), double click to reach the bottom again; kept with its place.
- A fractured item is priced as a crafting base by default: its fractured mods and item level (as PoE Overlay II does); no mod of a fractured item shows twice any more. Mods that are not searched read in full colour; the card is a little smaller.
- The price check can be moved: drag its title bar; it opens there again next time (kept for each side of the game it opens on), a double click on the title bar puts it back.
- Waystones of the 2026-12 update (their properties start with "Monster Level") are read again: tier, revives, drop chance and rarity were missing.
- Every trade check now uses the card's blocks: waystones, gems, tablets, unidentified items; the "which unique?" picker and read errors stand in the same column. The exchange's trade-site button is the card's. Related items are in two columns again (the item's own versions, and the items around it).
- Properties read as the game writes them: the name grey, the value white. The min / max fields have a visible border over a bright scene.
- The tier's tooltip shows the mod's value and range and its score: tier, the tags that matter for the item, the roll, the total. Crafted mods are picked by the same score. A shown crafting copy of a fractured mod hides its twin.
- The price check is 80% of the game's height by default and only as tall as it needs; with a tall card it goes lower, so a few listings always show. The popup no longer blinks while it hides.
- The listed item's picture keeps to the item's size (no empty grey block under it).
- Expedition price reader: the log says which rows it matched and what price each got, once per change ("Price reader: 1 rows: 1x Hedgewitch Assandra's Rune of Wisdom = 29 ex"), so a row with no price can be told apart from one never read.

## v0.1.3

- Expedition price reader, watch mode: it no longer narrows its look to a wrong part of the panel area on a light scene (it once kept only the left two thirds, so the prices beside the rows went missing for a few seconds). It narrows only to a light run with darker game on both sides, and only after reading at least three lines.

## v0.1.2

- Bulk price check (such as an Expedition Logbook): the table is no longer empty when the cheapest offers are all hidden as bait; it shows the 8 cheapest offers left after hiding them. A seller's listing with several offers gives a row per offer instead of being dropped, and picking another currency loads its offers when the first answer lacked them.
- Expedition price reader: an item the game data does not know yet (such as Ancient Rune of Blades) is priced by its poe.ninja name.
- Expedition price reader reads about twice as fast: the panel is enlarged 2× instead of 3× before the OCR (77–112 ms against 107–208 ms on eight pictures); a Russian row with scraps after its count ("(1) , )") still gets its count.
- Expedition price reader, watch mode: once it has read the panel, it looks only at the panel's columns (the whole height stays, as rows and scrolling change it), and only when all the text read lies inside them; back to the whole area after three reads with no text. Every minute the log says what watching cost: looks and reads, their average and longest times, the area's size and how busy one core was.
- Pale Sovereign's Demand (the new unique Diamond) is priced: its "Grants … Affinity" mods are recognized and searched by the chosen affinity, all 19 lesser, 59 moderate and 19 greater ones, in English and Russian. The game's "(...)" after such a line no longer makes it "not recognized".
- Items and mods of the 2026-12-14 PoE2 update that the trade site lists now (English and Russian): Ancient Runes of Blades and Mechanism, Sevira's three Signets, the lineage support gems (Ngamahu's Fire, Sevira's Malice, Silas' Hunger, Hyrri's Draw and others), 50 skill gems in all, the Runeforged bases (new crest shields searched as shields), Bloodvials, Sovereign Iron, Legacy runes, 11 new uniques such as Makoto and The Sands of Time; 131 new mods and new trade ids (fractured, desecrated and others) of 74 known ones.

## v0.1.1

- Price check: the listed item's card no longer jumps aside as the pointer moves by the eye icon (Graphite and EE2 themes): the window keeps the card's room from the start instead of widening, and moving, as the card shows.

## v0.1.0

- Expedition price reader, watch mode: Alt+Shift+X turns it on or off. While on, the reader looks at the panel's area about three times a second (no OCR, about 6 ms each) and reads it again only once it changed and holds still: the prices follow the panel opening, scrolling and closing by themselves. A green "Watching · Alt+Shift+X" badge stands above the prices the whole time it is on (while the game is in front). Off by default; Alt+X stays the one-time read.
- Prices of every Flux (Chilling, Crackling, Blazing, Void, Perfect, Thaumaturgic) are found again, in the price check and the Expedition price reader: poe.ninja lists them under Expedition. So are the four Crests and Liquid Verisium (under Verisium; Liquid Verisium was looked for among Delirium items).
- Tablets: "increased Quantity of Expedition Logbooks dropped by Runic Monsters" is recognized and searchable again. The game copies it with an invisible zero-width space, which made it "not recognized"; such characters are now ignored in any copied item.

## v0.0.11

- Price check: the buyout currency is a button of its own next to the online filter (any, Exalted, Chaos, Divine, Exalted or Divine), shown before the first search too and highlighted when it differs from the default. Listings priced in another currency (such as an Orb of Chance) are marked with ⚠ and a tooltip: the trade site ranks them by its own rate, so with "any currency" they come first and only look cheap.

## v0.0.10

- Expedition price reader: Alt+X again now hides the prices (a burst of price updates could build a second window nobody hid); a press while prices still load hides them instead of reading again; Esc hides them too (and still closes the panel in the game); they hide by themselves once the panel closes (its area gets much darker, looked at every 0.4 s while shown). A hotkey pressed while the game is not in front is now logged.

## v0.0.9

- Items and mods of the 2026-12-11 game update that the trade site lists are recognised: about 390 new or renamed bases, gems, currencies (bulk prices by their trade tag), runes and uniques, and about 470 new mods, in English and Russian. Culling Strike Threshold, Invocated Spells and Overkill damage search the new trade stats the game moved them to.
- Traps (a new item class) are recognised and searched in the trade site's Trap category; new targes and crest shields search as shields, as the trade site lists them. In Russian, items and gems renamed by the update that kept their Russian name (such as Эспадон, Фламберг, Призрачный лучник) are searched under their new name. Anointments, "Has # Charm Slot" and "#% increased Critical Hit Chance" search every trade stat the trade site lists for that text.

## v0.0.8

- Expedition price reader: Alt+X (Settings → Hotkeys) over the "Runeshape Combinations" panel reads its rows with the OCR built into Windows and shows each row's poe.ninja price beside it (the stack and each one), in a click-through column right of the panel; Alt+X again, or leaving the game, hides it. One picture per press, nothing runs in the background. English first; a Russian game needs Windows' Russian OCR language. The game in exclusive fullscreen cannot be read.
- Expedition rune overlay: Alt+R (Settings → Hotkeys) shows the order to take the remnant runes in (Opulent, Power, Death, Bond, Rebirth, Time) with when in the chain to take each (Opulent's hatched end: only when it does not carry over) and which to skip (Oath and any other rune), in a small see-through window over the game. Clicks pass through it; it shows only while the game is in front and hides while the price check covers it. It stands at the game's right edge; Settings → Overlay moves it (drag it, then Done), puts it back and sets how see-through it is. Rune names follow the game language.
- Mods whose wording the 2026-12-11 game update changed are read again (50 in English, 25 in Russian, such as "Hits with this Weapon Penetrate #% Fire Resistance", "#% chance to inflict Bleeding on Hit", "#% increased Pin Duration"); they search the same trade stats as before.

## v0.0.7

- Map check settings: two buttons, "Without warning or deadly" and "Without deadly", put a stash search into the "Map rolling" group that dims every waystone with a mod marked in the current profile and keeps the others lit (one pair of entries per profile, named once in your interface language and updated on each click). Built from the game's own text in the game's language; a search longer than the game takes (250 characters) is not written, mark fewer mods.
- A mark now covers every wording the map check shows as that one mod ("Area / Map / Your Maps contain an additional Strongbox"): the map check, the editor and the stash search agree, and marking one wording replaces the mark on the others in that profile.
- Number fields keep their number when you click into them, and Backspace erases it digit by digit; clear a stat's minimum or maximum to search without that bound.
- The first click into a number field selects the whole number, so typing replaces it; after that the mouse places the caret or selects part of it, and Ctrl+A selects it all.
- A price check opened right after a map check no longer comes up squeezed, and the map check no longer flashes a scrollbar as it opens.
- Thin scrollbars in the theme's colour.
- Ukrainian and Russian layout: the map check's mark columns no longer run together and its profile buttons stay in view; the update banner and the version row no longer break their labels in two.
- The Graphite and EE2 price check could stay at the default size instead of the game's height, cutting off the listings.
- Graphite and EE2: opening the sockets editor (runes, soul cores, idols) no longer makes the price check jump aside for a moment; the window already has room for it.
- Our theme: the price check grows only downwards, down to the game's bottom, instead of jumping up as it grows (opening the sockets editor), and the list's scrollbar no longer flashes while the window catches up.
- Map check and price check no longer fail on a mod header that shows the mod's level next to its tier or rank ("(Tier: 1, Lvl: 75)", "(Lvl: 75)").
- Less memory: the app asks its WebView2 windows (settings, price check, notifications, built-in browser) to keep a small working set, so memory they do not use right now goes back to the system. WebView2 runtimes too old for this keep working as before.

## v0.0.6

- A new look, Graphite, is the default: Exiled Exchange 2's price check layout on a neutral dark gray with an ice-blue accent, so red, orange and green (map check rows, price drops, warnings) stand out. After this update every install starts once on it; the theme you pick afterwards stays, and all other settings are kept. Exiled Exchange 2's look and the earlier two-column look stay in Settings → Overlay → Theme.
- A new app icon: a gold eye with a crimson "2", also in the settings, the price check and the start message.
- Settings → Stash search and Map check: import your stash searches and map marks from Exiled Exchange 2.
- The listed item over its price, as in Exiled Exchange 2: point at the eye next to a listing and its item shows as the game draws it, with mod tiers (P1, S3), centred on the listing. No key needed, so the game keeps its Shift. Settings → Price check: off, eye icon (default), Shift + hover or hover.

## v0.0.5

- Item data from the current game build, ahead of Exiled Exchange 2: Soul Core of Vizoma, seven new stats (rune skill gem levels, Spirit per corrupted item, Expedition chance), rune and fractured trade filters for two more stats, updated Russian wording.
- Five uniques that had no name now price check: Safrin's Resolve, Eshtera's Path, Zaida's Longevity and two Reverie variants (an unidentified Ring now offers all four of its uniques).

## v0.0.4

- Item editor, as in Exiled Exchange 2: put other runes, soul cores or idols into a weapon's or armour's sockets, or a catalyst's quality on a ring, amulet or jewel, and price the item as it would be (Sockets / Quality under the stats; Reset brings the copied item back).
- Extraction value: what is socketed in the item minus the Orb of Extraction, marked when the cheapest listing costs less.

## v0.0.3

- The price check hotkey no longer stays dead until the next alt-tab: the overlay checks the window in front four times a second and registers again a hotkey another app held (e.g. Exiled Exchange 2 with the same key).
- Shift+Space opens the settings from the game (Settings → Hotkeys → Open settings).

## v0.0.2

- Self-update: the installed overlay checks for a new version when it starts and installs it right away (Settings → About → "Install new versions automatically", on by default), so the restart never comes in the middle of a game. A version found later while you play is only announced in the corner of the screen. The portable exe only announces new versions.
- v0.0.1 had no updater: install this version by hand over it once; later versions come by themselves.

## v0.0.1

The first release: a Path of Exile 2 price check overlay built on Exiled Exchange 2's parser and trade logic.

- Price check (Ctrl+D): stat filters grouped by kind with tiers, pseudo totals and the mods behind them, PoE2 item parts (runes, sockets, Spirit, desecrated and unrevealed mods, fractured), search on the trade site with listing types and buyout currency, listings priced in exalted and chaos.
- poe.ninja: divine / exalted / chaos rates in the title, prices with a 7-day trend, related items.
- Bulk exchange for currency, runes and other stackables, paid in exalted, divine or chaos; baits left out.
- Item check and waystone check (Alt+D): wiki, PoE2DB, Craft of Exile, DPS, Find in Stash; waystone numbers and marked mods.
- Unidentified uniques: picked by base, or a choice when the base has several.
- Chat commands, stash search presets, the built-in browser for the trade site.
- Interface in English, Ukrainian and Russian; the English and Russian game.
- Two themes: Price of Exile 2 and Exiled Exchange 2 (Settings → Overlay → Theme).
- No self-update yet: install a new version over the old one.
