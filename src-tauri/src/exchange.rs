//! Item prices from the game's own Currency Exchange, in both games: GGG publishes
//! what was swapped for what each hour (https://www.pathofexile.com/developer/docs/reference, "Currency
//! Exchange", a public API). The last day of the player's league is kept in a small file; only the
//! hours missing there are fetched.
//!
//! The price is a weighted median over (hour, currency) pairs, not an average: a cheap item is often
//! swapped "1 for 1 chaos" because less than one orb cannot be paid, and an average takes that for
//! its price. It is made of the newest hours in which enough was traded: the last hour alone for a
//! popular item (its price can double within an hour), up to a day for a rare one.

use std::collections::{BTreeMap, HashMap};
use std::io::Read;
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_http::reqwest;

use crate::game::Game;

const API: &str = "https://web.poecdn.com/api/currency-exchange";
const USER_AGENT: &str = concat!(env!("CARGO_PKG_NAME"), "/", env!("CARGO_PKG_VERSION"), " (+", env!("CARGO_PKG_REPOSITORY"), ")");
const HOUR: u64 = 3600;
/// Hours of history a price is made of at most.
const HOURS: u64 = 24;
/// An hour is published shortly after it ends.
const PUBLISH_DELAY: u64 = 60;
const PARALLEL: usize = 4;
const TIMEOUT: Duration = Duration::from_secs(30);

const PREFIX: &str = "Metadata/Items/";
const EXALTED: &str = "Currency/CurrencyAddModToRare";
const DIVINE: &str = "Currency/CurrencyModValues";
const CHAOS: &str = "Currency/CurrencyRerollRare";

/// How the prices of one game are made.
struct Rules {
    /// Between the API's address and the hour.
    realm: &'static str,
    cache_file: &'static str,
    /// The currencies items are paid with, the dearest first; prices are in the last one.
    money: &'static [&'static str],
    /// Older hours are left out once this many of the item were traded in the newer ones (`WHOLE_DAY`: never).
    enough_traded: u64,
    /// An hour's trades weigh half as much every this many hours.
    half_life_hours: f64,
}

const WHOLE_DAY: u64 = u64::MAX;

/// Measured on each game's own data (FINDINGS F-96): in PoE 1 the last hour is more often noise than a new
/// price, so the whole day counts; in PoE 2, in a young league, prices jump and the newest hours are right.
const RULES: [Rules; 2] = [
    Rules { realm: "", cache_file: "exchange-prices-poe1.json", money: &[DIVINE, CHAOS], enough_traded: WHOLE_DAY, half_life_hours: 2.0 },
    Rules { realm: "/poe2", cache_file: "exchange-prices.json", money: &[DIVINE, CHAOS, EXALTED], enough_traded: 100, half_life_hours: 2.0 },
];

impl Rules {
    fn of(game: Game) -> &'static Rules {
        &RULES[game.index()]
    }
    /// The currency prices are in.
    fn base(&self) -> &'static str {
        self.money[self.money.len() - 1]
    }
    fn rank(&self, id: &str) -> Option<usize> {
        self.money.iter().position(|money| *money == id)
    }
}

#[derive(Deserialize)]
struct Digest {
    next_change_id: u64,
    markets: Vec<Market>,
}

#[derive(Deserialize)]
struct Market {
    league: String,
    market_pair: Vec<String>,
    volume_traded: HashMap<String, u64>,
}

/// `item_count` of `item` went for `paid_count` of `paid` (one of `Rules::money`) in one hour.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct Trade(String, u64, String, u64);

#[derive(Serialize, Deserialize, Default)]
struct Cache {
    league: String,
    /// By the hour's start (unix time).
    hours: BTreeMap<u64, Vec<Trade>>,
}

#[derive(Serialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Prices {
    /// One divine and one chaos in the base currency (exalted in PoE 2, chaos in PoE 1).
    divine: f64,
    chaos: f64,
    /// One divine in chaos, by the trades between the two: not quite divine / chaos.
    divine_in_chaos: f64,
    /// Start of the newest hour the prices include.
    newest: u64,
    /// By the item's id without `Metadata/Items/`: its price in the base currency and how many were traded in a day.
    items: HashMap<String, (f64, u64)>,
}

/// What one item was swapped for one main currency, hour by hour: how the price check shows the market.
#[derive(Serialize, Debug, PartialEq)]
pub struct Side {
    /// The trade site's id of the currency.
    paid: &'static str,
    /// The newest first: the hour's start (unix time), how many of the item, for how much of the currency.
    hours: Vec<(u64, u64, u64)>,
}

/// What the kept trades are from, for the settings window.
#[derive(Serialize, Debug, PartialEq)]
pub struct Synced {
    league: String,
    /// When the last hours were fetched, unix time: the cache file is written only then.
    at: u64,
    /// When the newest hour kept ended, unix time.
    until: u64,
}

/// Sent to the pages after new hours were fetched (`EXCHANGE_SYNCED_EVENT` in constants.ts).
const SYNCED_EVENT: &str = "exchange-synced";

/// By `Game::index`.
static CACHE: [Mutex<Option<Cache>>; 2] = [Mutex::new(None), Mutex::new(None)];

/// The league's trades against the main currencies.
fn league_trades(digest: &Digest, league: &str, rules: &Rules) -> Vec<Trade> {
    let mut trades = Vec::new();
    for market in digest.markets.iter().filter(|m| m.league == league) {
        let [a, b] = market.market_pair.as_slice() else { continue };
        for (item, paid) in [(a, b), (b, a)] {
            let short = |id: &str| id.strip_prefix(PREFIX).unwrap_or(id).to_string();
            let count = |id: &String| market.volume_traded.get(id).copied().unwrap_or(0);
            let (item_id, paid_id) = (short(item), short(paid));
            let Some(paid_rank) = rules.rank(&paid_id) else { continue };
            // Two main currencies once: the dearer one in the cheaper.
            if rules.rank(&item_id).is_some_and(|rank| rank > paid_rank) {
                continue;
            }
            if count(item) > 0 && count(paid) > 0 {
                trades.push(Trade(item_id, count(item), paid_id, count(paid)));
            }
        }
    }
    trades
}

/// The price half of the weight lies below of.
fn weighted_median(mut values: Vec<(f64, f64)>) -> Option<f64> {
    values.sort_by(|a, b| a.0.total_cmp(&b.0));
    let half = values.iter().map(|v| v.1).sum::<f64>() / 2.0;
    let mut sum = 0.0;
    for (value, weight) in values {
        sum += weight;
        if sum >= half {
            return Some(value);
        }
    }
    None
}

/// An item's trades, read from the newest hour back.
#[derive(Default)]
struct Offers {
    /// Price in the base currency and weight.
    values: Vec<(f64, f64)>,
    traded: u64,
    /// The hour being read.
    hour: u64,
    /// The newer hours had enough trades for a price.
    enough: bool,
}

/// None while no hour has the rates of all the main currencies.
fn prices(hours: &BTreeMap<u64, Vec<Trade>>, rules: &Rules) -> Option<Prices> {
    let newest = *hours.keys().next_back()?;
    let pair = |trades: &[Trade], id: &str, paid: &str| trades.iter().find(|t| t.0 == id && t.2 == paid).map(|t| t.3 as f64 / t.1 as f64);
    let base = rules.base();
    let rate = |trades: &[Trade], id: &str| if id == base { Some(1.0) } else { pair(trades, id, base) };
    let latest = |id: &str, paid: &str| hours.values().rev().find_map(|trades| pair(trades, id, paid));
    let divine = latest(DIVINE, base)?;
    let chaos = if base == CHAOS { 1.0 } else { latest(CHAOS, base)? };
    let divine_in_chaos = latest(DIVINE, CHAOS).unwrap_or(divine / chaos);
    let mut offers: HashMap<&str, Offers> = HashMap::new();
    for (&hour, trades) in hours.iter().rev() {
        let weight = 0.5f64.powf((newest - hour) as f64 / HOUR as f64 / rules.half_life_hours);
        // What the currency was worth in that hour: it moves a lot in a young league.
        let hour_divine = rate(trades, DIVINE).unwrap_or(divine);
        let hour_chaos = rate(trades, CHAOS).unwrap_or(chaos);
        for Trade(item, count, paid, paid_count) in trades.iter().filter(|t| rules.rank(&t.0).is_none()) {
            let worth = match paid.as_str() {
                DIVINE => hour_divine,
                CHAOS => hour_chaos,
                _ => 1.0, // the base currency
            };
            let entry = offers.entry(item).or_default();
            if entry.hour != hour {
                entry.enough = entry.traded >= rules.enough_traded;
                entry.hour = hour;
            }
            entry.traded += count;
            if !entry.enough {
                entry.values.push((*paid_count as f64 / *count as f64 * worth, *count as f64 * weight));
            }
        }
    }
    let mut items: HashMap<String, (f64, u64)> = offers
        .into_iter()
        .filter_map(|(id, found)| Some((id.to_string(), (weighted_median(found.values)?, found.traded))))
        .collect();
    for (id, value) in [(base, 1.0), (DIVINE, divine), (CHAOS, chaos)] {
        items.insert(id.to_string(), (value, u64::from(u32::MAX)));
    }
    Some(Prices { divine, chaos, divine_in_chaos, newest, items })
}

/// The trades of an item, by its ids; of a main currency also those where it was the payment.
fn sides(hours: &BTreeMap<u64, Vec<Trade>>, ids: &[String], rules: &Rules) -> Vec<Side> {
    let ours = |id: &String| ids.contains(id);
    rules
        .money
        .iter()
        .filter_map(|&money| {
            let found: Vec<(u64, u64, u64)> = hours
                .iter()
                .rev()
                .filter_map(|(&hour, trades)| {
                    let (mut count, mut paid) = (0, 0);
                    for Trade(item, item_count, currency, currency_count) in trades {
                        if ours(item) && currency == money {
                            count += item_count;
                            paid += currency_count;
                        } else if ours(currency) && item == money {
                            count += currency_count;
                            paid += item_count;
                        }
                    }
                    (count > 0).then_some((hour, count, paid))
                })
                .collect();
            let paid = match money {
                DIVINE => "divine",
                CHAOS => "chaos",
                _ => "exalted",
            };
            (!found.is_empty()).then_some(Side { paid, hours: found })
        })
        .collect()
}

/// The kept trades of an item over the last day; fetches nothing (`load` does).
pub fn trades(app: &AppHandle, game: Game, league: &str, ids: &[String]) -> Result<Vec<Side>, String> {
    let rules = Rules::of(game);
    if let Some(cache) = CACHE[game.index()].lock().unwrap().as_ref().filter(|cache| cache.league == league) {
        return Ok(sides(&cache.hours, ids, rules));
    }
    let path = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join(rules.cache_file);
    Ok(sides(&read_cache(&path, league).hours, ids, rules))
}

/// A test's saved hours (a cache file): the prices and the trades of `ids` made from them.
pub fn saved(path: &Path, game: Game, ids: &[String]) -> Option<(Prices, Vec<Side>)> {
    let cache: Cache = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    let rules = Rules::of(game);
    Some((prices(&cache.hours, rules)?, sides(&cache.hours, ids, rules)))
}

/// The last hour that is over and published.
fn newest_hour(now: u64) -> u64 {
    (now - PUBLISH_DELAY) / HOUR * HOUR - HOUR
}

async fn fetch_hour(client: reqwest::Client, hour: u64, league: String, rules: &'static Rules) -> Result<Vec<Trade>, String> {
    let response = client
        .get(format!("{API}{}/{hour}", rules.realm))
        .header("Accept-Encoding", "gzip")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status().as_u16()));
    }
    // The client is built without gzip support, so the answer comes as it is: about 180 KB instead of 3 MB.
    let packed = response.headers().get("content-encoding").is_some_and(|v| v == "gzip");
    let body = response.bytes().await.map_err(|e| e.to_string())?;
    let mut text = Vec::new();
    if packed {
        flate2::read::GzDecoder::new(&body[..]).read_to_end(&mut text).map_err(|e| e.to_string())?;
    } else {
        text.extend_from_slice(&body);
    }
    let digest: Digest = serde_json::from_slice(&text).map_err(|e| e.to_string())?;
    if digest.next_change_id <= hour {
        return Err("not published yet".into());
    }
    Ok(league_trades(&digest, &league, rules))
}

fn read_cache(path: &Path, league: &str) -> Cache {
    std::fs::read(path)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Cache>(&bytes).ok())
        .filter(|cache| cache.league == league)
        .unwrap_or_else(|| Cache { league: league.to_string(), ..Cache::default() })
}

fn synced_from(path: &Path) -> Option<Synced> {
    let at = std::fs::metadata(path).ok()?.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs();
    let cache: Cache = serde_json::from_slice(&std::fs::read(path).ok()?).ok()?;
    let newest = *cache.hours.keys().next_back()?;
    Some(Synced { league: cache.league, at, until: newest + HOUR })
}

/// When the prices were last fetched, also before a restart; None when never.
pub fn synced(app: &AppHandle, game: Game) -> Option<Synced> {
    synced_from(&app.path().app_local_data_dir().ok()?.join(Rules::of(game).cache_file))
}

/// The league's prices; fetches the hours of the last day not kept yet.
pub async fn load(app: &AppHandle, game: Game, league: String) -> Result<Prices, String> {
    let rules = Rules::of(game);
    let path = app.path().app_local_data_dir().map_err(|e| e.to_string())?.join(rules.cache_file);
    let mut cache = CACHE[game.index()].lock().unwrap().take().filter(|c| c.league == league).unwrap_or_else(|| read_cache(&path, &league));
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_secs();
    let newest = newest_hour(now);
    let oldest = newest - (HOURS - 1) * HOUR;
    cache.hours.retain(|hour, _| (oldest..=newest).contains(hour));
    let missing: Vec<u64> = (0..HOURS).map(|i| newest - i * HOUR).filter(|hour| !cache.hours.contains_key(hour)).collect();
    let mut failed = None;
    if !missing.is_empty() {
        let client = reqwest::Client::builder().user_agent(USER_AGENT).timeout(TIMEOUT).build().map_err(|e| e.to_string())?;
        let mut fetched = 0;
        for hours in missing.chunks(PARALLEL) {
            let tasks: Vec<_> = hours
                .iter()
                .map(|&hour| (hour, tauri::async_runtime::spawn(fetch_hour(client.clone(), hour, league.clone(), rules))))
                .collect();
            for (hour, task) in tasks {
                match task.await.map_err(|e| e.to_string()).and_then(|r| r) {
                    Ok(trades) => {
                        cache.hours.insert(hour, trades);
                        fetched += 1;
                    }
                    Err(e) => failed = Some(e),
                }
            }
            // Offline or refused: not 24 requests that fail the same way.
            if fetched == 0 {
                break;
            }
        }
        if fetched > 0 {
            let saved = serde_json::to_vec(&cache).map_err(|e| e.to_string()).and_then(|bytes| {
                let _ = std::fs::create_dir_all(path.parent().unwrap_or(Path::new(".")));
                std::fs::write(&path, bytes).map_err(|e| e.to_string())
            });
            if let Err(e) = saved {
                log::warn!("exchange prices not saved: {e}");
            }
            let _ = app.emit(SYNCED_EVENT, ());
        }
        log::info!("exchange prices ({}): {fetched} of {} hours fetched{}", game.name(), missing.len(), failed.as_ref().map_or(String::new(), |e| format!(" ({e})")));
    }
    let result = prices(&cache.hours, rules);
    *CACHE[game.index()].lock().unwrap() = Some(cache);
    result.ok_or_else(|| failed.unwrap_or_else(|| format!("no trades in {league}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    const POE2: &Rules = &RULES[1];
    const POE1: &Rules = &RULES[0];

    fn trade(item: &str, count: u64, paid: &str, paid_count: u64) -> Trade {
        Trade(item.into(), count, paid.into(), paid_count)
    }

    /// Divine 200 exalted, chaos 10 exalted.
    fn hour(mut trades: Vec<Trade>) -> Vec<Trade> {
        trades.extend([trade(DIVINE, 10, EXALTED, 2000), trade(CHAOS, 100, EXALTED, 1000), trade(DIVINE, 10, CHAOS, 210)]);
        trades
    }

    #[test]
    fn swaps_for_one_chaos_do_not_raise_a_cheap_item() {
        let hours = BTreeMap::from([(0, hour(vec![trade("Gem", 60, EXALTED, 60), trade("Gem", 40, CHAOS, 40)]))]);
        let found = prices(&hours, POE2).unwrap();
        assert_eq!(found.items["Gem"], (1.0, 100)); // the average would be 4.6
        assert_eq!((found.divine, found.chaos, found.divine_in_chaos), (200.0, 10.0, 21.0));
    }

    #[test]
    fn one_odd_trade_in_the_last_hour_does_not_set_the_price() {
        let mut hours: BTreeMap<u64, Vec<Trade>> = (0..5).map(|h| (h * HOUR, hour(vec![trade("Rune", 8, EXALTED, 160)]))).collect();
        hours.insert(5 * HOUR, hour(vec![trade("Rune", 1, EXALTED, 900)]));
        assert_eq!(prices(&hours, POE2).unwrap().items["Rune"].0, 20.0);
    }

    #[test]
    fn newer_hours_weigh_more() {
        let hours = BTreeMap::from([
            (0, hour(vec![trade("Rune", 10, EXALTED, 100)])),
            (8 * HOUR, hour(vec![trade("Rune", 4, DIVINE, 1)])),
        ]);
        assert_eq!(prices(&hours, POE2).unwrap().items["Rune"].0, 50.0);
    }

    /// Astrid's Creativity, 2026-12-18: 1 divine all day, 2.4 in the last hour.
    #[test]
    fn a_popular_item_follows_a_jump_at_once() {
        let mut hours: BTreeMap<u64, Vec<Trade>> = (0..23).map(|h| (h * HOUR, hour(vec![trade("Rune", 800, DIVINE, 800)]))).collect();
        hours.insert(23 * HOUR, hour(vec![trade("Rune", 450, DIVINE, 1080), trade("Rune", 690, CHAOS, 33120)]));
        let found = prices(&hours, POE2).unwrap();
        assert_eq!(found.items["Rune"], (480.0, 23 * 800 + 450 + 690));
    }

    #[test]
    fn only_the_league_and_the_main_currencies_count() {
        let digest: Digest = serde_json::from_str(
            r#"{"next_change_id":7200,"markets":[
              {"league":"A","market_pair":["Metadata/Items/Rune","Metadata/Items/Currency/CurrencyModValues"],"volume_traded":{"Metadata/Items/Rune":4,"Metadata/Items/Currency/CurrencyModValues":2}},
              {"league":"A","market_pair":["Metadata/Items/Rune","Metadata/Items/Other"],"volume_traded":{"Metadata/Items/Rune":4,"Metadata/Items/Other":2}},
              {"league":"A","market_pair":["Metadata/Items/Idle","Metadata/Items/Currency/CurrencyModValues"],"volume_traded":{"Metadata/Items/Idle":0,"Metadata/Items/Currency/CurrencyModValues":0}},
              {"league":"B","market_pair":["Metadata/Items/Rune","Metadata/Items/Currency/CurrencyModValues"],"volume_traded":{"Metadata/Items/Rune":9,"Metadata/Items/Currency/CurrencyModValues":9}}]}"#,
        )
        .unwrap();
        assert_eq!(league_trades(&digest, "A", POE2), vec![trade("Rune", 4, DIVINE, 2)]);
    }

    #[test]
    fn the_last_fetch_is_read_from_the_cache_file() {
        let path = std::env::temp_dir().join(format!("poe2-exchange-synced-{}.json", std::process::id()));
        assert_eq!(synced_from(&path), None);
        let cache = Cache { league: "A".into(), hours: BTreeMap::from([(5 * HOUR, vec![]), (6 * HOUR, vec![])]) };
        std::fs::write(&path, serde_json::to_vec(&cache).unwrap()).unwrap();
        let found = synced_from(&path);
        std::fs::remove_file(&path).unwrap();
        let found = found.unwrap();
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs();
        assert_eq!((found.league.as_str(), found.until), ("A", 7 * HOUR));
        assert!(now.abs_diff(found.at) < 60, "{} against {now}", found.at);
    }

    #[test]
    fn an_item_s_trades_are_told_apart_by_currency_and_hour() {
        let hours = BTreeMap::from([
            (0, hour(vec![trade("Gem", 4, EXALTED, 30), trade("Gem", 2, CHAOS, 3), trade("Other", 9, CHAOS, 9)])),
            (HOUR, hour(vec![trade("Gem", 1, EXALTED, 9)])),
        ]);
        let of = |id: &str| sides(&hours, &[id.to_string()], POE2);
        assert_eq!(of("Gem"), vec![Side { paid: "chaos", hours: vec![(0, 2, 3)] }, Side { paid: "exalted", hours: vec![(HOUR, 1, 9), (0, 4, 30)] }]);
        assert_eq!(of("None"), vec![]);
        // Chaos is an item against exalted and the payment for divines.
        assert_eq!(of(CHAOS), vec![
            Side { paid: "divine", hours: vec![(HOUR, 210, 10), (0, 210, 10)] },
            Side { paid: "exalted", hours: vec![(HOUR, 100, 1000), (0, 100, 1000)] },
        ]);
    }

    #[test]
    fn no_prices_without_the_rates() {
        assert!(prices(&BTreeMap::from([(0, vec![trade("Rune", 1, EXALTED, 5)])]), POE2).is_none());
    }

    /// The same trades: PoE 2 takes the last hour's price once enough were traded in it, PoE 1 the day's.
    #[test]
    fn poe1_does_not_jump_after_one_busy_hour() {
        let money = |trades: Vec<Trade>| hour(trades);
        let mut hours: BTreeMap<u64, Vec<Trade>> = (0..4).map(|h| (h * HOUR, money(vec![trade("Rune", 900, CHAOS, 9000)]))).collect();
        hours.insert(4 * HOUR, money(vec![trade("Rune", 120, CHAOS, 2400)]));
        assert_eq!(prices(&hours, POE1).unwrap().items["Rune"].0, 10.0);
        assert_eq!(prices(&hours, POE2).unwrap().items["Rune"].0, 200.0); // 20 chaos at 10 exalted
    }

    /// PoE 1 counts in chaos; the exalted is an item like any other there.
    #[test]
    fn poe1_prices_are_in_chaos() {
        let digest: Digest = serde_json::from_str(
            r#"{"next_change_id":7200,"markets":[
              {"league":"A","market_pair":["Metadata/Items/Currency/CurrencyRerollRare","Metadata/Items/Currency/CurrencyModValues"],"volume_traded":{"Metadata/Items/Currency/CurrencyRerollRare":1500,"Metadata/Items/Currency/CurrencyModValues":10}},
              {"league":"A","market_pair":["Metadata/Items/Currency/CurrencyAddModToRare","Metadata/Items/Currency/CurrencyRerollRare"],"volume_traded":{"Metadata/Items/Currency/CurrencyAddModToRare":10,"Metadata/Items/Currency/CurrencyRerollRare":80}},
              {"league":"A","market_pair":["Metadata/Items/Currency/CurrencyAddModToRare","Metadata/Items/Rune"],"volume_traded":{"Metadata/Items/Currency/CurrencyAddModToRare":5,"Metadata/Items/Rune":5}},
              {"league":"A","market_pair":["Metadata/Items/Rune","Metadata/Items/Currency/CurrencyModValues"],"volume_traded":{"Metadata/Items/Rune":4,"Metadata/Items/Currency/CurrencyModValues":2}}]}"#,
        )
        .unwrap();
        let trades = league_trades(&digest, "A", POE1);
        assert_eq!(trades, vec![trade(DIVINE, 10, CHAOS, 1500), trade(EXALTED, 10, CHAOS, 80), trade("Rune", 4, DIVINE, 2)]);
        let found = prices(&BTreeMap::from([(0, trades)]), POE1).unwrap();
        assert_eq!((found.divine, found.chaos, found.divine_in_chaos), (150.0, 1.0, 150.0));
        assert_eq!((found.items[EXALTED].0, found.items["Rune"].0, found.items[CHAOS].0), (8.0, 75.0, 1.0));
    }

    #[test]
    fn an_hour_is_asked_for_once_published() {
        assert_eq!(newest_hour(10 * HOUR + 30), 8 * HOUR);
        assert_eq!(newest_hour(10 * HOUR + 60), 9 * HOUR);
    }
}

#[cfg(test)]
mod live {
    use super::*;

    /// Asks GGG for the last day: `cargo test live_day -- --ignored --nocapture` (EXCHANGE_GAME: poe1 or poe2; EXCHANGE_OUT: a file for the prices).
    #[test]
    #[ignore = "network"]
    fn live_day() {
        let league = std::env::var("EXCHANGE_LEAGUE").expect("EXCHANGE_LEAGUE");
        let rules = &RULES[usize::from(std::env::var("EXCHANGE_GAME").as_deref() != Ok("poe1"))];
        let newest = newest_hour(SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs());
        let client = reqwest::Client::builder().user_agent(USER_AGENT).timeout(TIMEOUT).build().unwrap();
        let started = std::time::Instant::now();
        let mut hours = BTreeMap::new();
        for chunk in (0..HOURS).map(|i| newest - i * HOUR).collect::<Vec<_>>().chunks(PARALLEL) {
            let tasks: Vec<_> = chunk.iter().map(|&h| (h, tauri::async_runtime::spawn(fetch_hour(client.clone(), h, league.clone(), rules)))).collect();
            for (hour, task) in tasks {
                hours.insert(hour, tauri::async_runtime::block_on(task).unwrap().unwrap());
            }
        }
        let found = prices(&hours, rules).unwrap();
        println!("{} hours in {:?}, {} items, divine {}, chaos {}", hours.len(), started.elapsed(), found.items.len(), found.divine, found.chaos);
        println!("cache {} bytes", serde_json::to_vec(&Cache { league, hours }).unwrap().len());
        if let Ok(path) = std::env::var("EXCHANGE_OUT") {
            std::fs::write(path, serde_json::to_vec(&found).unwrap()).unwrap();
        }
    }
}
