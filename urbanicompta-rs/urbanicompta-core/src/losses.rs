//! What a building lost since its last production, and why what it holds does not sell (`docs/gameplay/STOCK_SQUARES.md`): written on its row for the screens to tell, nothing else reads it.

use std::collections::{BTreeMap, BTreeSet};

use crate::distribute::{deficit, total_key_of};
use crate::harvest::is_operational;
use crate::links::{entries, goods, range_of, with_role};
use crate::price::{PriceCatalog, PriceError};
use crate::serving;
use crate::stall::{Stall, cap_of, direct_purchase, sale_block, stalls};
use crate::storage::rooms_for;
use crate::surplus::collector_range;
use crate::turn::{Economy, Event, Turn, consumers_around};
use crate::world::{Building, Loss, World, amount_of, distance};

/// It outlived its shelf life, or there was no room to keep it (`LossCauseCatalog.js`).
pub const EXPIRED: &str = "expired";
pub const NO_ROOM: &str = "no_room";

/// Food of nature a building lost, in portions.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Waste {
    pub building_id: String,
    pub good: String,
    pub units: i64,
    pub cause: &'static str,
}

/// How many months a loss of a good is told: until its next production comes in.
fn told_for(catalog: &PriceCatalog, good: &str) -> Result<i64, PriceError> {
    catalog.figure("derived", "lossMonthsByGood")?[good].as_i64().ok_or_else(|| PriceError::new(format!("nothing says how long the losses of \"{good}\" are told (lossMonthsByGood)")))
}

/// Adds the day's losses to those of each building, and forgets those of a production before the last. `month`: counted from the first of the game.
pub fn note_losses(catalog: &PriceCatalog, world: &mut World, events: &[Event], wastes: &[Waste], month: i64) -> Result<(), PriceError> {
    for building in world.buildings.values_mut().filter(|building| !building.losses.is_empty()) {
        let mut kept = Vec::new();
        for loss in building.losses.drain(..) {
            if loss.month > month - told_for(catalog, &loss.good)? {
                kept.push(loss);
            }
        }
        building.losses = kept;
    }
    let spoiled = events.iter().filter_map(|event| match event {
        // An agreement is no good: nothing is thrown away when it ends.
        Event::Spoiled { building_id, category, quantity } if catalog.is_good(category) => Some((building_id, category, *quantity, EXPIRED)),
        _ => None,
    });
    for (id, good, units, cause) in spoiled.chain(wastes.iter().map(|waste| (&waste.building_id, &waste.good, waste.units, waste.cause))) {
        told_for(catalog, good)?;
        let building = world.buildings.get_mut(id).ok_or_else(|| PriceError::new(format!("{id} lost some {good} and is not in the hamlet")))?;
        // Why it had not been sold the evening before.
        let unsold = building.unsold.get(good).cloned();
        match building.losses.iter_mut().find(|loss| loss.good == *good && loss.month == month && loss.cause == cause && loss.unsold == unsold) {
            Some(loss) => loss.units += units,
            None => building.losses.push(Loss { good: good.clone(), month, units, cause: cause.to_owned(), unsold }),
        }
    }
    Ok(())
}

/// How far the buyers of a good go before something stops them all.
#[derive(Default)]
struct Buyers {
    near: bool,
    allowed: bool,
    open: bool,
    wanting: bool,
    lacking_hands: bool,
    paying: bool,
}

impl Buyers {
    fn stopped_by(&self) -> &'static str {
        if !self.near {
            "no_buyer"
        } else if !self.allowed {
            "refused"
        } else if !self.open {
            "buyer_closed"
        } else if !self.wanting {
            if self.lacking_hands { "buyer_short_staffed" } else { "buyer_full" }
        } else if !self.paying {
            "too_expensive"
        } else {
            "waiting"
        }
    }

    /// The houses a building hands a good to, as the day left them.
    fn add_houses(&mut self, catalog: &PriceCatalog, world: &World, seller: &str, reach: &serde_json::Value, good: &str, turn: &Turn) -> Result<(), PriceError> {
        let total_key = total_key_of(reach, &world.buildings[seller].kind)?;
        for id in consumers_around(catalog, world, seller, &goods(reach), range_of(&reach["range"])?)? {
            let house = &world.buildings[&id];
            if house.inhabitants <= 0 {
                continue;
            }
            (self.near, self.allowed, self.open) = (true, true, true);
            if deficit(catalog, house, good, turn.calendar)? <= 0 {
                continue;
            }
            self.wanting = true;
            let missed = house.shortfall_of_supply.as_ref().and_then(|kept| kept.current.by_need.get(total_key));
            self.paying |= !missed.is_some_and(|missed| missed.turn == Some(turn.calendar.turn) && missed.day_unpaid > 0);
        }
        Ok(())
    }
}

/// What the buyers may still spend, read once each.
struct Purses<'e, E: Economy> {
    economy: &'e E,
    read: BTreeMap<String, i64>,
}

impl<E: Economy> Purses<'_, E> {
    fn can_pay(&mut self, buyer: &str, price: i64) -> Result<bool, PriceError> {
        if !self.read.contains_key(buyer) {
            self.read.insert(buyer.to_owned(), self.economy.purchasing_power(buyer)?);
        }
        Ok(self.read[buyer] >= price)
    }
}

/// Why what a producer holds of its own making is still there; none when it has none to sell.
fn unsold_by_producer<E: Economy>(catalog: &PriceCatalog, world: &World, id: &str, good: &str, markets: &[Stall], purses: &mut Purses<E>, turn: &Turn) -> Result<Option<&'static str>, PriceError> {
    let producer = &world.buildings[id];
    if serving::sellable(producer, good) <= 0 {
        return Ok(None);
    }
    if entries(catalog, &producer.kind, "producer")?.into_iter().any(|entry| entry["soldToOrder"] == true && goods(entry).contains(&good)) {
        let ordered = world.buildings.values().any(|house| house.equipment_orders.contains_key(good));
        return Ok(Some(if producer.road_count <= 0 {
            "no_road"
        } else if ordered {
            "waiting"
        } else {
            "not_ordered"
        }));
    }
    match sale_block(catalog, producer, good, turn.calendar)? {
        Some("source_no_road") => return Ok(Some("no_road")),
        Some(_) => return Ok(Some("sale_closed")),
        None => {}
    }
    let price = purses.economy.selling_price(world, id, good)?;
    let mut buyers = Buyers::default();
    for role in catalog.roles(&producer.kind)?.iter().filter(|role| role["role"] == "producer" && goods(role).contains(&good)) {
        if !role["deliversToHouses"].is_null() {
            buyers.add_houses(catalog, world, id, &role["deliversToHouses"], good, turn)?;
        }
    }
    for market_id in with_role(catalog, world, "distributor", Some(&[good]))? {
        let market = &world.buildings[&market_id];
        for entry in entries(catalog, &market.kind, "distributor")? {
            let Some(direct) = direct_purchase(entry)? else { continue };
            if market_id == id || !goods(entry).contains(&good) || distance(market, producer) > direct.range {
                continue;
            }
            buyers.near = true;
            if !serving::sells_to(producer, good, &market_id) {
                continue;
            }
            buyers.allowed = true;
            // Only the markets that work have a stall.
            let Some(stall) = markets.iter().find(|stall| stall.id == market_id && stall.categories.contains(&good)) else { continue };
            buyers.open = true;
            if cap_of(catalog, world, stall, markets, producer, good, turn)? > 0 {
                buyers.wanting = true;
                buyers.paying |= purses.can_pay(&market_id, price)?;
            }
        }
    }
    for hub_id in with_role(catalog, world, "collector", Some(&[good]))? {
        let hub = &world.buildings[&hub_id];
        if distance(hub, producer) > collector_range(catalog, &hub.kind)? {
            continue;
        }
        buyers.near = true;
        if !serving::sells_to(producer, good, &hub_id) {
            continue;
        }
        buyers.allowed = true;
        if !is_operational(catalog, hub)? {
            continue;
        }
        buyers.open = true;
        let (room, closed_room) = rooms_for(catalog, hub, good, &hub.stocks, "direct")?;
        buyers.lacking_hands |= closed_room > 0;
        if room > 0 {
            buyers.wanting = true;
            buyers.paying |= purses.can_pay(&hub_id, price)?;
        }
    }
    Ok(Some(buyers.stopped_by()))
}

/// Why a hub still holds a good: read from what its clients asked of it over the last month.
fn unsold_by_hub(catalog: &PriceCatalog, hub: &Building, good: &str, turn: &Turn) -> Result<&'static str, PriceError> {
    if !is_operational(catalog, hub)? {
        return Ok("closed");
    }
    let asked = hub.client_demand.get(good).into_iter().flat_map(|clients| clients.values()).filter(|demand| demand.turn > turn.calendar.turn - i64::from(turn.days_per_month));
    let mut buyers = Buyers::default();
    for demand in asked {
        (buyers.near, buyers.allowed, buyers.open) = (true, true, true);
        buyers.wanting |= demand.wanted > demand.served;
    }
    // There is some left and they got less than they asked for: their purse stopped them.
    Ok(buyers.stopped_by())
}

/// At the end of the day's supply, why each good on sale is still there, building by building.
pub fn note_unsold<E: Economy>(catalog: &PriceCatalog, world: &mut World, economy: &E, turn: &Turn) -> Result<(), PriceError> {
    let markets = stalls(catalog, world, turn.calendar)?;
    let mut purses = Purses { economy, read: BTreeMap::new() };
    let mut told: BTreeMap<String, BTreeMap<String, String>> = BTreeMap::new();
    let mut sellers = BTreeSet::new();
    for role in ["producer", "hub", "distributor"] {
        sellers.extend(with_role(catalog, world, role, None)?);
    }
    for id in sellers {
        let building = &world.buildings[&id];
        let mut reasons: BTreeMap<String, String> = BTreeMap::new();
        for role in ["producer", "hub", "distributor"] {
            for entry in entries(catalog, &building.kind, role)? {
                for good in goods(entry) {
                    if reasons.contains_key(good) || !catalog.is_good(good) || amount_of(&building.stocks, good) <= 0 {
                        continue;
                    }
                    let reason = match role {
                        "producer" => unsold_by_producer(catalog, world, &id, good, &markets, &mut purses, turn)?,
                        "hub" => Some(unsold_by_hub(catalog, building, good, turn)?),
                        _ if !is_operational(catalog, building)? => Some("closed"),
                        _ => {
                            let mut houses = Buyers::default();
                            houses.add_houses(catalog, world, &id, entry, good, turn)?;
                            Some(houses.stopped_by())
                        }
                    };
                    let Some(reason) = reason else { continue };
                    // Once its season of sale is over, what stopped the sale during it is still the reason.
                    let before = building.unsold.get(good).filter(|_| reason == "sale_closed");
                    reasons.insert(good.to_owned(), before.map_or(reason, String::as_str).to_owned());
                }
            }
        }
        if reasons != building.unsold {
            told.insert(id, reasons);
        }
    }
    for (id, reasons) in told {
        world.buildings.get_mut(&id).expect("a seller just read").unsold = reasons;
    }
    Ok(())
}
