//! Where each square of a stock may be filled from (`StockPlacesPolicy.js`, `StockRoomPolicy.js`): open to any source by default, kept for one or closed when the player says so.
//! What a square holds stays until it is used up or sold: the rule is for what comes in.

use std::collections::BTreeMap;

use serde_json::Value;

use crate::price::{PriceCatalog, PriceError};
use crate::serving::{self, circuits_of};
use crate::world::{Building, Stock, amount_of};

/// The squares the player reserved, by zone, then by source (or closed).
pub type StockPlaces = BTreeMap<String, BTreeMap<String, i64>>;

/// The units held, by the source they came from.
pub(crate) type Held = BTreeMap<String, i64>;

const CLOSED: &str = "closed";
const HUB_ZONE: &str = "hub";

fn error(message: String) -> PriceError {
    PriceError::new(message)
}

/// A stock of a building the player may reserve squares of, as the catalog's export gives it (`derived.stockZonesByType`).
pub(crate) struct Zone<'c> {
    id: &'c str,
    goods: Vec<&'c str>,
    sources: Vec<&'c str>,
    squares: i64,
    /// None for a house, whose needs follow its people.
    capacity: Option<i64>,
}

fn zones<'c>(catalog: &'c PriceCatalog, kind: &str) -> Result<Vec<Zone<'c>>, PriceError> {
    let words = |value: &'c Value| value.as_array().into_iter().flatten().filter_map(Value::as_str).collect::<Vec<_>>();
    let listed = catalog.figure("derived", "stockZonesByType")?[kind].as_array();
    let mut found = Vec::new();
    for zone in listed.into_iter().flatten() {
        found.push(Zone {
            id: zone["id"].as_str().ok_or_else(|| error(format!("a stock of \"{kind}\" has no id")))?,
            goods: words(&zone["goods"]),
            sources: words(&zone["sources"]),
            squares: zone["squares"].as_i64().ok_or_else(|| error(format!("a stock of \"{kind}\" does not say how many squares it has")))?,
            capacity: zone["capacity"].as_i64(),
        });
    }
    Ok(found)
}

fn zone<'c>(catalog: &'c PriceCatalog, kind: &str, id: &str) -> Result<Zone<'c>, PriceError> {
    zones(catalog, kind)?.into_iter().find(|zone| zone.id == id).ok_or_else(|| error(format!("a \"{kind}\" has no stock \"{id}\" to reserve")))
}

impl Zone<'_> {
    /// The squares the player reserved, checked; none when all are open.
    fn places<'b>(&self, building: &'b Building) -> Result<Option<&'b BTreeMap<String, i64>>, PriceError> {
        let Some(places) = building.stock_places.get(self.id) else { return Ok(None) };
        if let Some((source, squares)) = places.iter().find(|(source, squares)| **squares < 0 || (*source != CLOSED && !self.sources.contains(&source.as_str()))) {
            return Err(error(format!("the stock \"{}\" cannot keep {squares} squares for \"{source}\"", self.id)));
        }
        let taken: i64 = places.values().sum();
        if taken > self.squares {
            return Err(error(format!("{taken} squares are reserved in the stock \"{}\", which has {}", self.id, self.squares)));
        }
        Ok((taken > 0).then_some(places))
    }

    /// The source a unit counts for, by the circuit it came by: what nobody can tell came through a hub, or the only source there is; a deal to import keeps the place of the import.
    fn source_of(&self, catalog: &PriceCatalog, good: &str, circuit: &str) -> &str {
        let find = |name: &str| self.sources.iter().find(|source| **source == name).copied();
        if catalog.import_good_of(good).is_some()
            && let Some(import) = find("import")
        {
            return import;
        }
        find(circuit).or(find("hub")).unwrap_or(self.sources[0])
    }

    /// The units it holds, by source; `units_of` tells how many of each good are read.
    fn held(&self, catalog: &PriceCatalog, building: &Building, units_of: impl Fn(&str) -> i64) -> Held {
        let mut held = Held::new();
        for good in &self.goods {
            let units = units_of(good).max(0);
            if units == 0 {
                continue;
            }
            if let [only] = self.sources[..] {
                *held.entry(only.to_owned()).or_default() += units;
                continue;
            }
            let lots: Vec<(String, i64)> = serving::reconcile(building.lots.get(*good), units).into_iter().collect();
            for (circuit, amount) in circuits_of(&lots, false) {
                *held.entry(self.source_of(catalog, good, &circuit).to_owned()).or_default() += amount;
            }
        }
        held
    }

    /// How many units a source may still bring in: the squares kept for it, then the open ones the other units leave. `built`: what all its squares hold; `capacity`: what they hold now.
    fn room(&self, places: Option<&BTreeMap<String, i64>>, source: &str, built: i64, capacity: i64, held: &Held) -> i64 {
        let total: i64 = held.values().sum();
        let Some(places) = places else { return (capacity - total).max(0) };
        let units_of = |name: &str| built * places.get(name).copied().unwrap_or(0) / self.squares;
        let held_of = |name: &str| held.get(name).copied().unwrap_or(0);
        let closed = units_of(CLOSED);
        let reserved: i64 = self.sources.iter().map(|name| units_of(name)).sum();
        let in_open_squares: i64 = self.sources.iter().map(|name| (held_of(name) - units_of(name)).max(0)).sum();
        let own = (units_of(source) - held_of(source)).max(0) + (built - closed - reserved - in_open_squares).max(0);
        own.min(capacity.min(built - closed) - total).max(0)
    }

    fn whole_capacity(&self) -> Result<i64, PriceError> {
        self.capacity.ok_or_else(|| error(format!("the stock \"{}\" has no capacity of its own", self.id)))
    }
}

/// The units a market still takes from a source for one need.
pub(crate) fn stall_room_for(catalog: &PriceCatalog, market: &Building, zone_id: &str, source: &str) -> Result<i64, PriceError> {
    let zone = zone(catalog, &market.kind, zone_id)?;
    let built = zone.whole_capacity()?;
    let held = zone.held(catalog, market, |good| amount_of(&market.stocks, good));
    Ok(zone.room(zone.places(market)?, source, built, built, &held))
}

/// The units of a raw material a workplace still takes from a source, `bought` being what is already planned from each.
pub(crate) fn material_room_for(catalog: &PriceCatalog, workplace: &Building, category: &str, source: &str, bought: &Held) -> Result<i64, PriceError> {
    let zone = zone(catalog, &workplace.kind, &format!("material:{category}"))?;
    let built = zone.whole_capacity()?;
    let mut held = zone.held(catalog, workplace, |good| amount_of(&workplace.stocks, good));
    for (from, units) in bought {
        *held.entry(from.clone()).or_default() += units;
    }
    Ok(zone.room(zone.places(workplace)?, source, built, built, &held))
}

/// How many units of a good a source may still bring into a hub, in the places open now and with all its workers; no limit when the player reserved nothing. `stocks` may be ahead of the
/// hub's own (a collection in progress): what is new in it came from the producers.
pub(crate) fn hub_source_rooms(catalog: &PriceCatalog, hub: &Building, good: &str, stocks: &Stock, source: &str) -> Result<(i64, i64), PriceError> {
    if hub.stock_places.is_empty() {
        return Ok((i64::MAX, i64::MAX));
    }
    let zone = zone(catalog, &hub.kind, HUB_ZONE)?;
    let Some(places) = zone.places(hub)? else { return Ok((i64::MAX, i64::MAX)) };
    let before = |category: &str| amount_of(stocks, category).min(amount_of(&hub.stocks, category));
    let mut held = zone.held(catalog, hub, before);
    for category in &zone.goods {
        *held.entry(zone.source_of(catalog, category, "direct").to_owned()).or_default() += amount_of(stocks, category) - before(category);
    }
    let open = hub.room().ok_or_else(|| error(format!("a {} declares no maxStock", hub.kind)))?.max(0);
    let built = open + hub.closed_room();
    let source = zone.source_of(catalog, good, source);
    Ok((zone.room(Some(places), source, built, open, &held), zone.room(Some(places), source, built, built, &held)))
}

/// What a house may keep of a need and what it holds of it: the food its people gathered and the market's baskets share one pantry, counted in baskets (a person's month).
struct Pantry<'c> {
    zone: Zone<'c>,
    held: Held,
}

fn pantry<'c>(catalog: &'c PriceCatalog, house: &Building, category: &str, basket: i64) -> Result<Option<Pantry<'c>>, PriceError> {
    let Some(zone) = zones(catalog, &house.kind)?.into_iter().find(|zone| zone.goods.contains(&category)) else { return Ok(None) };
    let mut held = Held::from([("market".to_owned(), zone.goods.iter().map(|good| amount_of(&house.stocks, good).max(0)).sum())]);
    if zone.sources.contains(&"gathering") {
        let fresh: i64 = house.meal_table.iter().flat_map(|table| table.fresh.values()).flatten().sum();
        held.insert("gathering".to_owned(), fresh / basket);
    }
    Ok(Some(Pantry { zone, held }))
}

/// The portions of a basket.
fn basket_of(catalog: &PriceCatalog, days_per_month: i64) -> Result<i64, PriceError> {
    let meal = catalog.figure("meals", "PORTIONS_PER_MEAL")?.as_i64().ok_or_else(|| error("meals.PORTIONS_PER_MEAL is no whole number".to_owned()))?;
    Ok(meal * days_per_month)
}

/// The units a market may still bring to a house that wants to hold `wanted` of a need; none for a need that is no stock of goods.
pub(crate) fn market_room_in_house(catalog: &PriceCatalog, house: &Building, category: &str, wanted: i64, days_per_month: i64) -> Result<Option<i64>, PriceError> {
    let Some(Pantry { zone, held }) = pantry(catalog, house, category, basket_of(catalog, days_per_month)?)? else { return Ok(None) };
    Ok(Some(zone.room(zone.places(house)?, "market", wanted, wanted, &held)))
}

/// The wild food a house may keep ahead, in portions: what is eaten the very day takes no place. None when the player leaves no square to what its people gather.
pub(crate) fn gathered_room_in_house(catalog: &PriceCatalog, house: &Building, category: &str, wanted: i64, days_per_month: i64) -> Result<Option<i64>, PriceError> {
    let basket = basket_of(catalog, days_per_month)?;
    let Pantry { zone, held } = pantry(catalog, house, category, basket)?.ok_or_else(|| error(format!("a \"{}\" has no pantry", house.kind)))?;
    let places = zone.places(house)?;
    if places.is_some_and(|places| places.get("gathering").copied().unwrap_or(0) == 0 && places.values().sum::<i64>() == zone.squares) {
        return Ok(None);
    }
    Ok(Some((zone.room(places, "gathering", wanted, wanted, &held) + held["gathering"]) * basket))
}
