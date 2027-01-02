/**
 * Static, tunable values of the app in one place. Rust counterparts: src-tauri/src/constants.rs.
 * Which hosts the app may call at all is the HTTP allowlist in src-tauri/capabilities/default.json.
 * Ported APT code (src/lib/apt) keeps its own constants, identical to upstream.
 */

import type { Game } from '@shared/game';
import tauriConfig from '../../../../src-tauri/tauri.conf.json';

/** The game this page is for; the other game has a page of its own (shared/game.ts). */
export const GAME: Game = 'poe1';

/** Identifies the app to GGG and other APIs (name, version, contact, as GGG asks of third-party tools). */
export const APP_NAME = 'PriceOfExile';
/** The released version, read from tauri.conf.json at build time, so it cannot fall behind. */
export const APP_VERSION: string = tauriConfig.version;
export const APP_CONTACT = 'https://github.com/ArtemNA/price-of-exile';
export const USER_AGENT = `${APP_NAME}/${APP_VERSION} (+${APP_CONTACT})`;

/**
 * Game data language: the language the game copies items in (public/data/<id>, from APT) and the
 * trade site that goes with it. Apart from the interface language below.
 */
export type Lang = 'en' | 'ru';
export const DEFAULT_LANG: Lang = 'en';
/** `itemClass`: first line of an item the game copies in that language (as in client_strings.js). */
export const GAME_LANGS: ReadonlyArray<{ id: Lang; label: string; itemClass: string }> = [
  { id: 'en', label: 'English', itemClass: 'Item Class: ' },
  { id: 'ru', label: 'Русский', itemClass: 'Класс предмета: ' },
];

/**
 * Interface language, apart from the game data language above: only the overlay's own texts
 * change. English is the source text; the others come from public/i18n/<id>.json.
 */
export type UiLang = 'en' | 'uk' | 'ru';
export const DEFAULT_UI_LANG: UiLang = 'en';
export const UI_LANGS: ReadonlyArray<{ id: UiLang; label: string }> = [
  { id: 'en', label: 'English' },
  { id: 'uk', label: 'Українська' },
  { id: 'ru', label: 'Русский' },
];
/** Interface translations folder, relative to the app base URL. */
export const UI_I18N_PATH = 'i18n';

/** Game data folder, relative to the app base URL. */
export const DATA_PATH = 'data';

/** Official site per game language (APT `poeWebApi`). Also used when "force English site" is on. */
export const POE_WEB_API: Record<Lang, string> = {
  en: 'www.pathofexile.com',
  ru: 'ru.pathofexile.com',
};
export const POE_INTL_WEB_API = 'www.pathofexile.com';
export const POE_REALM = 'pc';

/** Seconds added to every server rate-limit window to absorb latency (APT default `apiLatencySeconds`). */
export const API_LATENCY_SECONDS = 2;

/** Leagues never offered for trade (APT `Leagues.ts`). Names on pc-ggg and pc-garena. */
export const PERMANENT_SC_LEAGUES = ['Standard', '標準模式'];
export const PERMANENT_HC_LEAGUES = ['Hardcore', '專家模式'];

export type CurrencyPriceSource = 'exchange' | 'ninja';

/** Price check defaults (APT price-check widget `initInstance`). */
export const PRICE_CHECK_DEFAULTS = {
  /** Currency rates and prices of what the game's Currency Exchange trades: from its trades, or poe.ninja's. */
  currencyPrices: 'exchange' as CurrencyPriceSource,
  /** ±% around each roll used for min/max of stat filters. */
  searchStatRange: 10,
  /** Only listings with instant buyout (merchant tabs). */
  merchantOnly: true,
  /** Group same-seller listings by the trade API ('api') or by the app ('app'). */
  collapseListings: 'api' as 'api' | 'app',
  activateStockFilter: false,
  /** Buyout currency filter: null = any. */
  defaultCurrency: null as string | null,
  /** Search immediately when the hotkey is pressed, for items where filters rarely need edits. */
  smartInitialSearch: true,
  /** Trade requests through the built-in browser's page, with its login and Cloudflare clearance (APT `builtinBrowser`). */
  builtinBrowser: false,
  showSeller: false as false | 'account' | 'ign',
  /** The card of a listed item beside its row (EE2 "Show item when hovering over price"): on the row's eye icon, with Shift held, always, never. */
  listingCard: 'eye' as 'eye' | 'keybind' | 'always' | 'off',
};

/** pathofexile.com hosts: rate limits, Cloudflare checks and the built-in browser apply to them. */
export const POE_OFFICIAL_HOSTS: readonly string[] = ['www.pathofexile.com', 'ru.pathofexile.com'];
/** Error text when pathofexile.com answers with a Cloudflare check instead of data; the UI offers the browser. */
export const CLOUDFLARE_CHECK_ERROR = 'pathofexile.com asks to confirm you are human (Cloudflare)';
/** pathofexile.com restricts our requests (429 or a rate limit state): seconds, or minutes from RATE_LIMIT_MINUTES_FROM s. */
export const RATE_LIMIT_ERROR = 'pathofexile.com limits requests: retry in {0} s';
export const RATE_LIMIT_ERROR_MINUTES = 'pathofexile.com limits requests: retry in {0} min';
export const RATE_LIMIT_MINUTES_FROM = 120;
/** The request did not reach the site (offline, DNS, the connection dropped): `{0}` is the host. */
export const NETWORK_ERROR = 'No connection to {0}. Check the internet connection.';
/** pathofexile.com sent a web page (maintenance, a Cloudflare error) where its API sends JSON. */
export const NOT_DATA_ERROR = 'pathofexile.com sent a web page instead of data (HTTP {0}). The site may be down for maintenance.';
/**
 * Error messages built from a `{0}` template, shown translated with their number (`trError`).
 * The last one is APT's (`preventQueueCreation`).
 */
export const ERROR_TEMPLATES: readonly string[] = [
  CLOUDFLARE_CHECK_ERROR,
  RATE_LIMIT_ERROR,
  RATE_LIMIT_ERROR_MINUTES,
  NETWORK_ERROR,
  NOT_DATA_ERROR,
  'Retry after {0} seconds',
];

/** Asked by a theme whose price check is as tall as the game: the host clamps it to the game. */
export const PRICE_CHECK_FULL_HEIGHT = 100_000;

/** The leagues list is loaded again on a check when it is older than this (ms). */
export const LEAGUES_REFRESH_AFTER = 3 * 60 * 60 * 1000;

/** While the overlay runs, look for a new version this often (found then: only a message). */
export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Event from the host to the corner message page (src-tauri/src/constants.rs). */
export const TOAST_MESSAGE_EVENT = 'toast-message';
/** Event to the card window: the card of a listed item to draw, or null (src-tauri/src/card.rs). */
export const LISTING_CARD_EVENT = 'listing-card';

/** Upper limit of the stat filter range setting, % (APT `settings-price-check.vue`). */
export const SEARCH_STAT_RANGE_MAX = 50;
/** Buyout currency filter choices in the settings; values are trade API price options. */
export const DEFAULT_CURRENCY_OPTIONS: Array<{ value: string | null; label: string }> = [
  { value: null, label: 'Any currency' },
  { value: 'chaos', label: 'Chaos Orb' },
  { value: 'divine', label: 'Divine Orb' },
];

/** Trade listings (APT `TradeListing.vue`). */
export const TRADE_LISTING = {
  /** Rows shown in the popup. */
  showResults: 20,
  /** Ids per /api/trade/fetch request (API maximum is 10). */
  fetchChunk: 10,
  /** Never fetch beyond this many results of one search. */
  apiFetchLimit: 100,
  /** Keep fetching while there are fewer distinct sellers than this… */
  minNotGrouped: 7,
  /** …or fewer rows after grouping than this. */
  minGrouped: 10,
};

/** The host fetched new hours of the Currency Exchange (`SYNCED_EVENT` in exchange.rs). */
export const EXCHANGE_SYNCED_EVENT = 'exchange-synced';
/** Currency Exchange item ids (without `Metadata/Items/`) → English names. */
export const EXCHANGE_IDS_URL = 'data/exchange-ids.json';
/**
 * GGG publishes an hour's trades right after the hour ends (seen at XX:00:04): the next hour is asked
 * for from XX:01, whenever the last request was, and not before. Same as `PUBLISH_DELAY` in exchange.rs.
 */
export const EXCHANGE_PUBLISH_DELAY_MS = 60 * 1000;
/** The hour was not there yet: again on a read after this long. */
export const EXCHANGE_RETRY_MS = 60 * 1000;
/** The request failed: again on a read after this long; poe.ninja's prices until then. */
export const EXCHANGE_ERROR_RETRY_MS = 4 * 60 * 1000;
/** Not here after this long: poe.ninja's prices show until it is. */
export const EXCHANGE_PATIENCE_MS = 6 * 1000;
/** Prices whose newest hour ended longer ago than this are too old to show: poe.ninja's are taken. */
export const EXCHANGE_MAX_AGE_MS = 3 * 60 * 60 * 1000;
/**
 * Traded less than this over a day: poe.ninja's price is taken when it has one. Nothing else is held
 * against poe.ninja: it lags behind a jump.
 */
export const EXCHANGE_MIN_TRADED = 10;

/** poe.ninja currency and item prices (APT `Prices.ts` endpoint), host + path without scheme. */
export const POE_NINJA_OVERVIEWS = 'poe.ninja/poe1/api/economy/current/dense/overviews';
/** Re-fetch poe.ninja prices this often while the app runs. */
export const POE_NINJA_REFRESH_MS = 10 * 60 * 1000;
/**
 * poe.ninja item overview types priced by name for bulk exchange (stackable, one price per name).
 * Uniques, gems, bases and maps are left out: one name has many variants there.
 */
export const POE_NINJA_BULK_TYPES = [
  'Essence', 'Fossil', 'Resonator', 'Oil', 'Vial', 'DeliriumOrb', 'Invitation', 'Fragment',
  'DivinationCard', 'Omen', 'Tattoo', 'AllflameEmber', 'Runegraft', 'Wombgift', 'Artifact', 'Thread',
];

/** poe.ninja item pages: `${POE_NINJA_SITE}/${league slug}/${overview url}/${details id}`. */
export const POE_NINJA_SITE = 'https://poe.ninja/poe1/economy';

/**
 * poe.ninja overview types APT prices items from (`Prices.ts` NAMESPACE_MAP): game data
 * namespace, site URL segment, overview type. Earlier entries win for the same name.
 */
export const POE_NINJA_NAMESPACES: ReadonlyArray<{ ns: string; url: string; type: string }> = [
  { ns: 'ITEM', url: 'currency', type: 'Currency' },
  { ns: 'ITEM', url: 'fragments', type: 'Fragment' },
  { ns: 'ITEM', url: 'delirium-orbs', type: 'DeliriumOrb' },
  { ns: 'ITEM', url: 'artifacts', type: 'Artifact' },
  { ns: 'ITEM', url: 'base-types', type: 'BaseType' },
  { ns: 'ITEM', url: 'fossils', type: 'Fossil' },
  { ns: 'ITEM', url: 'resonators', type: 'Resonator' },
  { ns: 'ITEM', url: 'incubators', type: 'Incubator' },
  { ns: 'ITEM', url: 'oils', type: 'Oil' },
  { ns: 'ITEM', url: 'vials', type: 'Vial' },
  { ns: 'ITEM', url: 'invitations', type: 'Invitation' },
  { ns: 'ITEM', url: 'blighted-maps', type: 'BlightedMap' },
  { ns: 'ITEM', url: 'blight-ravaged-maps', type: 'BlightRavagedMap' },
  { ns: 'ITEM', url: 'essences', type: 'Essence' },
  { ns: 'ITEM', url: 'maps', type: 'Map' },
  { ns: 'ITEM', url: 'tattoos', type: 'Tattoo' },
  { ns: 'ITEM', url: 'omens', type: 'Omen' },
  { ns: 'ITEM', url: 'coffins', type: 'Coffin' },
  { ns: 'ITEM', url: 'allflame-embers', type: 'AllflameEmber' },
  { ns: 'ITEM', url: 'djinn-coins', type: 'DjinnCoin' },
  { ns: 'ITEM', url: 'astrolabes', type: 'Astrolabe' },
  { ns: 'ITEM', url: 'runegrafts', type: 'Runegraft' },
  { ns: 'ITEM', url: 'ducats', type: 'Ducat' },
  { ns: 'ITEM', url: 'enshrouding-crystals', type: 'EnshroudingCrystal' },
  { ns: 'ITEM', url: 'corpses', type: 'Corpse' },
  { ns: 'ITEM', url: 'threads', type: 'Thread' },
  { ns: 'DIVINATION_CARD', url: 'divination-cards', type: 'DivinationCard' },
  { ns: 'CAPTURED_BEAST', url: 'beasts', type: 'Beast' },
  { ns: 'UNIQUE', url: 'unique-jewels', type: 'UniqueJewel' },
  { ns: 'UNIQUE', url: 'unique-flasks', type: 'UniqueFlask' },
  { ns: 'UNIQUE', url: 'unique-weapons', type: 'UniqueWeapon' },
  { ns: 'UNIQUE', url: 'unique-armours', type: 'UniqueArmour' },
  { ns: 'UNIQUE', url: 'unique-accessories', type: 'UniqueAccessory' },
  { ns: 'UNIQUE', url: 'unique-maps', type: 'UniqueMap' },
  { ns: 'UNIQUE', url: 'unique-relics', type: 'UniqueRelic' },
  { ns: 'UNIQUE', url: 'unique-tinctures', type: 'UniqueTincture' },
  { ns: 'GEM', url: 'skill-gems', type: 'SkillGem' },
];

/** Item check links (APT `item-check/hotkeyable-actions.ts`). */
export const POE_WIKI_SITE = 'https://www.poewiki.net/wiki';
export const POEDB_SITE = 'https://poedb.tw';
/** PoEDB language segment per game language. */
export const POEDB_LANGS: Record<Lang, string> = { en: 'us', ru: 'ru' };
export const CRAFT_OF_EXILE_SITE = 'https://craftofexile.com';
export const FILTERBLADE_SITE = 'https://filterblade.xyz';

/** APT shows chaos prices from this share of the divine rate up as divines (≈ 1 div in ±6 %). */
export const NINJA_DIVINE_ROUNDING = 0.06;

/** Bulk offers below this share of the poe.ninja price are treated as bait. */
export const BULK_BAIT_RATIO = 0.5;


/** Name plate colors per item rarity (PoE conventions). Keyed by ParsedItem rarity or category. */
export const RARITY_COLORS: Record<string, { text: string; plate: string; rule: string }> = {
  Normal: { text: '#c8c8c8', plate: 'linear-gradient(#2a2826, #161514)', rule: '#5e5a54' },
  Magic: { text: '#8888ff', plate: 'linear-gradient(#22223a, #12121f)', rule: '#4a4a8a' },
  Rare: { text: '#ffff77', plate: 'linear-gradient(#3a2c18, #1f170d)', rule: '#7a5f36' },
  Unique: { text: '#d97a3a', plate: 'linear-gradient(#3a2414, #1f130a)', rule: '#8a5426' },
  Gem: { text: '#1ba29b', plate: 'linear-gradient(#123230, #0a1a19)', rule: '#2a6a66' },
  Currency: { text: '#d8cfa8', plate: 'linear-gradient(#2a2822, #16150f)', rule: '#5e5a4a' },
  'Divination Card': { text: '#0ebaff', plate: 'linear-gradient(#0f2a36, #08161d)', rule: '#2a5a70' },
};

/** localStorage key of the settings from before the settings file; read once to move them into the store. */
// The old name stays: it is where the first versions kept the settings.
export const LEGACY_SETTINGS_STORAGE_KEY = 'poe-trade-overlay.settings';
/** Settings file of `tauri-plugin-store`, in the app config folder. */
export const SETTINGS_FILE = 'settings.json';
/** Key of the game played last in the settings file, beside the settings (shared/settings-file.ts). */
export const LAST_GAME_STORE_KEY = 'lastGame';
/**
 * Current settings format; `upgradeSettings` brings older files up to it.
 * 2 (0.1.20): the theme goes back to the build's default once (then Vaal, Graphite since 0.1.21); later choices stay.
 */
export const SETTINGS_VERSION = 3;
/** Settings older than this get the default theme once (see SETTINGS_VERSION). */
export const THEME_RESET_VERSION = 3;
/** Event the window that changed the settings sends to the other windows. */
export const SETTINGS_CHANGED_EVENT = 'settings-changed';

/** Chat commands (APT `Config.ts` `commands`). `@last` is the last whisper partner. */
export const DEFAULT_CHAT_COMMANDS: Array<{ text: string; hotkey: string | null; send: boolean }> = [
  { text: '/hideout', hotkey: 'F5', send: true },
  { text: '/exit', hotkey: 'F9', send: true },
  { text: '@last ty', hotkey: null, send: true },
  { text: '/invite @last', hotkey: null, send: true },
  { text: '/tradewith @last', hotkey: null, send: true },
  { text: '/hideout @last', hotkey: null, send: true },
];


/** Window labels, as in `tauri.conf.json`. */
export const MAIN_WINDOW_LABEL = 'main';
/** sessionStorage key: the settings section the other game's page opens on. */
export const SETTINGS_SECTION_KEY = 'settings-section';
export const POPUP_WINDOW_LABEL = 'popup';
export const TOAST_WINDOW_LABEL = 'toast';

/** Where the portable build sends the user for a new version. */
export const RELEASES_URL = 'https://github.com/ArtemNA/price-of-exile/releases/latest';
/** A version's release page, with its "What's new" (the tag's CHANGELOG section) and files. */
export const releaseUrl = (version: string) => `https://github.com/ArtemNA/price-of-exile/releases/tag/v${version}`;

/** Identifier suffix of dev builds (`tauri.dev.conf.json`), see `src-tauri/src/constants.rs`. */
export const DEV_IDENTIFIER_SUFFIX = '.dev';

/** Exact title of the game window (APT `windowTitle`). */
export const DEFAULT_GAME_TITLE = 'Path of Exile';

/** What a hotkey does: open a check of the hovered item, or act on it without the popup. */
export const HOTKEY_ACTIONS = ['price-check', 'item-check', 'wiki', 'poedb', 'craft-of-exile', 'filterblade', 'stash-search', 'stash-panel', 'craft-panel', 'browser', 'settings', 'price-reader'] as const;
export type HotkeyAction = (typeof HOTKEY_ACTIONS)[number];

/** Hotkeys in `tauri-plugin-global-shortcut` format (modifiers + `KeyboardEvent.code`); null = none. */
export const DEFAULT_HOTKEYS: Record<HotkeyAction, string | null> = {
  /** APT default. */
  'price-check': 'Ctrl+KeyD',
  /** APT has none by default, Alt+D here. */
  'item-check': 'Alt+KeyD',
  /** APT `wikiKey`, `poedbKey`, `craftOfExileKey`, `stashSearchKey`: none by default. */
  wiki: null,
  poedb: null,
  'craft-of-exile': null,
  /** EE2 `filterBladeKey`: none by default. */
  filterblade: null,
  'stash-search': null,
  /** The stash search presets; APT shows them in its overlay mode (Shift+Space) instead. */
  'stash-panel': 'Alt+KeyF',
  /** The craft helper: away and back as it was. Not Shift+Tab, which is Steam's overlay. */
  'craft-panel': 'Alt+KeyC',
  /** The built-in browser ↔ the game; none by default. */
  browser: null,
  /** Opens the settings window from the game: APT opens its overlay with Shift+Space. */
  settings: 'Shift+Space',
  /** Prices on the items of the Ritual window; the same key reads Expedition too in PoE 2. */
  'price-reader': 'Alt+KeyX',
};

/** Host event to the popup page: the items of the Ritual window, told by their pictures (`reader.rs`). */
export const READER_ITEMS_EVENT = 'reader-items';

/**
 * Stash search presets (APT `WidgetStashSearch.vue defaultInstances`). APT's "Reflect" preset
 * looked for map reflect mods, which left the game: "less Recovery" takes its place.
 */
export const DEFAULT_STASH_SEARCH = [
  {
    id: 1,
    title: 'Map rolling',
    enableHotkeys: true,
    entries: [
      { id: 1, name: '', text: '"Pack Size: +3"', hotkey: null },
      { id: 2, name: '', text: '"less Recovery"', hotkey: null },
      { id: 3, name: '', text: '"Cannot Leech Life"', hotkey: null },
      { id: 4, name: '', text: '"Cannot Leech Mana"', hotkey: null },
    ],
  },
  {
    id: 2,
    title: 'Dump sorting',
    enableHotkeys: true,
    entries: [
      { id: 1, name: '', text: 'Currency', hotkey: null },
      { id: 2, name: '', text: '"Divination Card"', hotkey: null },
      { id: 3, name: '', text: 'Fossil', hotkey: null },
      { id: 4, name: '', text: '"Map Tier"', hotkey: null },
      { id: 5, name: '', text: '"Map Device" "Rarity: Normal"', hotkey: null },
      { id: 6, name: '', text: 'Tane Laboratory', hotkey: null },
    ],
  },
];
/** The game's stash search takes at most this many characters (APT marks longer texts red). */
export const STASH_SEARCH_MAX_LENGTH = 250;

/** Popup widths the item check asks for (logical pixels); the height follows the content. */
export const ITEM_CHECK_WIDTH = 380;
export const MAP_CHECK_WIDTH = 440;
/** Item check with the craft helper: the item on the left, what it can get in two columns beside it. */
export const CRAFT_CHECK_WIDTH = 1160;
/** Its height does not follow the open tab; the host keeps it inside a smaller game. */
export const CRAFT_CHECK_HEIGHT = 860;
export const STASH_PANEL_WIDTH = 360;

/** Map check (APT `map-check/MapCheck.vue`): maps whose boss counts for a Maven's Invitation. */
export const MEMORY_MAPS = ['Courtyard of Wasting', 'Chambers of Impurity', 'Theatre of Lies'];
/** Map check profiles, shown as roman numerals; decisions are stored one character per profile. */
export const MAP_CHECK_PROFILES = ['I', 'II', 'III'];
/**
 * Map lines the stash search reads that no client string holds (from a real map's text, 27.11.2026).
 * English only (the rest comes per language from the game files); extra lines only make tokens stricter.
 */
export const MAP_SEARCH_EXTRA_LINES = ['Modifiable with Limited Currency', 'Note: ~price # chaos', 'Note: ~b/o # divine', '+#% (augmented)'];
/** Ranks of the Eldritch implicit headers ("Searing Exarch Implicit Modifier (Perfect)"). */
export const ELDRITCH_IMPLICIT_RANKS = ['Lesser', 'Greater', 'Grand', 'Exceptional', 'Exquisite', 'Perfect'];
/**
 * Names of the map rolling regex entries, "<name> <profile>". The interface
 * language picks the name once, when the entry is made; later clicks find it by any of these and
 * update its text only.
 */
export const MAP_ROLLING_ENTRY_NAMES: Record<UiLang, { deadly: string; warnDeadly: string }> = {
  en: { deadly: 'Non-deadly', warnDeadly: 'Non warn-deadly' },
  uk: { deadly: 'Без deadly', warnDeadly: 'Без warn-deadly' },
  ru: { deadly: 'Без deadly', warnDeadly: 'Без warn-deadly' },
};
/**
 * Default map check marks (APT `WidgetItemCheck.vue initInstance`). APT also marks physical and
 * elemental reflect, which left the game and would show the "outdated wording" banner:
 * here the less recovery mod takes their place.
 */
export const DEFAULT_MAP_CHECK = {
  profile: 1,
  showNewStats: false,
  selectedStats: [
    { matcher: 'Players have #% to all maximum Resistances', decision: 'w--' },
    { matcher: 'Players have #% less Recovery Rate of Life and Energy Shield', decision: 'd--' },
    { matcher: 'Area contains two Unique Bosses', decision: 'g--' },
  ],
};

/**
 * Browser keys the app windows swallow (`KeyboardEvent.code`, so they work in any keyboard layout):
 * reload, print, save, find, view source, history, downloads, devtools, caret browsing, back and
 * forward, page zoom. Editing keys (copy, paste, cut, undo, select all) stay.
 */
export const BLOCKED_BROWSER_KEYS = [
  'F3', 'F5', 'F7', 'F12', 'BrowserBack', 'BrowserForward', 'BrowserRefresh',
  'Ctrl+F5', 'Shift+F5', 'Shift+F3',
  'Ctrl+KeyR', 'Ctrl+Shift+KeyR', 'Ctrl+KeyP', 'Ctrl+Shift+KeyP', 'Ctrl+KeyS', 'Ctrl+KeyF', 'Ctrl+KeyG', 'Ctrl+Shift+KeyG',
  'Ctrl+KeyU', 'Ctrl+KeyH', 'Ctrl+KeyJ', 'Ctrl+Shift+KeyI', 'Ctrl+Shift+KeyJ', 'Ctrl+Shift+KeyC',
  'Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+Home',
  'Ctrl+Equal', 'Ctrl+Shift+Equal', 'Ctrl+Minus', 'Ctrl+Digit0', 'Ctrl+NumpadAdd', 'Ctrl+NumpadSubtract', 'Ctrl+Numpad0',
];

/** Mouse buttons that make the browser go back (3) and forward (4). */
export const BLOCKED_MOUSE_BUTTONS = [3, 4];

/** APT's interface texts that need another wording (none; PoE 2 has some). */
export const APP_I18N_FIXES: Record<string, string> = {};

/** Number fields widen with a long number (shared/ui/num-input.ts). */
export const NUM_INPUT_GROWS = true;
