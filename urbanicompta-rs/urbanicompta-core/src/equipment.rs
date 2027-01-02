//! What a household equips its house with (`EquipmentCatalog.js`): the player orders it, the workshop that makes it brings it, and the household pays it once it keeps enough to live a month. It stays in
//! the house whoever lives there, and what runs on water or energy does nothing without. Reasons: `docs/gameplay/HOUSE_EQUIPMENT.md`.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::distribute::Handed;
use crate::harvest::is_operational;
use crate::links::{entries, goods, road_met};
use crate::price::{PriceCatalog, PriceError};
use crate::stall::{Buyer, note_sale};
use crate::turn::{Economy, Event, Turn, record};
use crate::world::{Building, Equipped, World, amount_of, distance, take};

/// The fire a dwelling has by itself (`TENT_HEARTH`, `HOUSE_HEARTH`).
const TENT_HEARTH: &str = "open";
const HOUSE_HEARTH: &str = "fireplace";

/// What a delivery waits for (`EQUIPMENT_ORDER_STATES`).
const NO_ROAD: &str = "no_road";
const NO_WORKSHOP: &str = "no_workshop";
const NO_STOCK: &str = "no_stock";
const NO_MONEY: &str = "no_money";

fn error(message: String) -> PriceError {
    PriceError::new(format!("[equipment] {message}"))
}

fn whole(value: &Value, what: &str) -> Result<i64, PriceError> {
    value.as_i64().ok_or_else(|| error(format!("{what} is no whole number")))
}

/// Whether a dwelling is of canvas at its level (`canvasLevel`): a tent, or the founders' camp until it becomes a house.
pub(crate) fn under_canvas(catalog: &PriceCatalog, house: &Building) -> Result<bool, PriceError> {
    let up_to = &catalog.definition(&house.kind)?["canvasLevel"];
    Ok(house.level <= up_to.as_i64().ok_or_else(|| error(format!("the catalog does not say up to which level a \"{}\" is of canvas (canvasLevel)", house.kind)))?)
}

/// The fire that heats a dwelling: the one it bought as long as it works, else its own.
pub(crate) fn hearth_of<'h>(catalog: &PriceCatalog, house: &'h Building) -> Result<&'h str, PriceError> {
    let bought = house.equipped.as_ref().and_then(|equipped| equipped.hearth.as_deref());
    match bought {
        Some(hearth) => Ok(hearth),
        None => Ok(if under_canvas(catalog, house)? { TENT_HEARTH } else { HOUSE_HEARTH }),
    }
}

/// The equipment of a house by the catalog's names, in the catalog's order.
fn listed(catalog: &PriceCatalog) -> Result<&serde_json::Map<String, Value>, PriceError> {
    catalog.figure("equipment", "EQUIPMENT")?.as_object().ok_or_else(|| error("the equipment of the houses is no table".to_owned()))
}

/// Whether a house had what its equipment runs on, this month or the one before: a plant serves once a month.
fn is_supplied(house: &Building, need: &str, month: i64) -> Result<bool, PriceError> {
    let field = match need {
        "water" => "lastWaterConsumption",
        "energy" => "lastEnergyConsumption",
        other => return Err(error(format!("nothing says how a house gets its \"{other}\""))),
    };
    Ok(house.outcomes.get(field).is_some_and(|last| last.taken > 0 && last.month >= month - 1))
}

/// What the equipment of each house does today, read before anything asks for it. `month`: counted from the first of the game.
pub fn switch_on(catalog: &PriceCatalog, world: &mut World, month: i64) -> Result<(), PriceError> {
    let equipment = listed(catalog)?;
    let hearths = catalog.figure("equipment", "HEARTHS")?;
    for house in world.buildings.values_mut() {
        if house.equipment.is_empty() {
            house.equipped = None;
            continue;
        }
        if let Some(unknown) = house.equipment.keys().find(|id| !equipment.contains_key(*id)) {
            return Err(error(format!("\"{unknown}\" is no equipment of the catalog")));
        }
        let mut on = Equipped {
            working: Vec::new(),
            hearth: None,
            illness_percent: BTreeMap::new(),
            sick_days_percent: 100,
            death_percent: 100,
            contagion_percent: 100,
            mind_points: 0,
            gathered_life_factor: 1,
            variety_months: 1,
            alarm: false,
        };
        let mut best = i64::MAX;
        for (id, facts) in equipment.iter().filter(|(id, _)| house.equipment.contains_key(*id)) {
            let mut runs = true;
            for need in facts["needs"].as_array().into_iter().flatten() {
                runs &= is_supplied(house, need.as_str().ok_or_else(|| error(format!("\"{id}\" needs something with no name")))?, month)?;
            }
            if !runs {
                continue;
            }
            on.working.push(id.clone());
            let lowers = |percent: &mut i64, field: &str| -> Result<(), PriceError> {
                if !facts[field].is_null() {
                    *percent = *percent * whole(&facts[field], field)? / 100;
                }
                Ok(())
            };
            lowers(&mut on.sick_days_percent, "sickDaysPercent")?;
            lowers(&mut on.death_percent, "deathPercent")?;
            lowers(&mut on.contagion_percent, "contagionPercent")?;
            for (illness, percent) in facts["illnessPercent"].as_object().into_iter().flatten() {
                let left = on.illness_percent.entry(illness.clone()).or_insert(100);
                *left = *left * whole(percent, "illnessPercent")? / 100;
            }
            on.mind_points += facts["mindPoints"].as_i64().unwrap_or(0);
            on.gathered_life_factor = on.gathered_life_factor.max(facts["gatheredLifeFactor"].as_i64().unwrap_or(1));
            on.variety_months = on.variety_months.max(facts["varietyMonths"].as_i64().unwrap_or(1));
            on.alarm |= facts["alarm"] == true;
            // Of two fires, the one that asks for less wood.
            if let Some(hearth) = facts["hearth"].as_str() {
                let wood = whole(&hearths[hearth]["woodPercent"], "what a fire burns")?;
                if wood < best {
                    (best, on.hearth) = (wood, Some(hearth.to_owned()));
                }
            }
        }
        house.equipped = Some(on);
    }
    Ok(())
}

/// Whether a building makes this equipment and sells it to who orders it.
fn makes_to_order(catalog: &PriceCatalog, kind: &str, good: &str) -> Result<bool, PriceError> {
    Ok(entries(catalog, kind, "producer")?.into_iter().any(|entry| entry["soldToOrder"] == true && goods(entry).contains(&good)))
}

/// What a household keeps when it buys an equipment, in centimes.
fn kept_by(catalog: &PriceCatalog, house: &Building) -> Result<i64, PriceError> {
    Ok(whole(catalog.figure("equipment", "KEPT_PER_PERSON")?, "KEPT_PER_PERSON")? * 100 * house.inhabitants.max(0))
}

/// What the houses ordered is brought to them by the nearest workshop that has it ready; what cannot be says why on the house's row, and waits.
pub(crate) fn deliver_orders(catalog: &PriceCatalog, world: &mut World, economy: &impl Economy, turn: &Turn, events: &mut Vec<Event>) -> Result<(), PriceError> {
    let ordering: Vec<String> = world.buildings.iter().filter(|(_, house)| !house.equipment_orders.is_empty()).map(|(id, _)| id.clone()).collect();
    for id in ordering {
        let wanted: Vec<String> = world.buildings[&id].equipment_orders.keys().cloned().collect();
        for good in wanted {
            let house = &world.buildings[&id];
            if under_canvas(catalog, house)? {
                return Err(error(format!("the tent {id} ordered \"{good}\": only a real house takes an equipment")));
            }
            let mut workshops = Vec::new();
            for (at, maker) in &world.buildings {
                if makes_to_order(catalog, &maker.kind, &good)? && is_operational(catalog, maker)? {
                    workshops.push((distance(house, maker), at.clone(), amount_of(&maker.stocks, &good)));
                }
            }
            workshops.sort();
            let ready = workshops.iter().find(|(.., held)| *held > 0);
            let waits_for = if !road_met(catalog, house)? {
                Some(NO_ROAD)
            } else if workshops.is_empty() {
                Some(NO_WORKSHOP)
            } else if let Some((_, workshop, _)) = ready {
                let price = economy.selling_price(world, workshop, &good)?;
                // Where everything is given, nothing is kept.
                (price > 0 && economy.funds_of(&id)? < price + kept_by(catalog, house)?).then_some(NO_MONEY)
            } else {
                Some(NO_STOCK)
            };
            if let Some(reason) = waits_for {
                world.buildings.get_mut(&id).expect("a house that orders").equipment_orders.insert(good, reason.to_owned());
                continue;
            }
            let workshop = ready.expect("nothing to wait for").1.clone();
            let price = economy.selling_price(world, &workshop, &good)?;
            let (categories, total_key) = catalog.stock_shape(&good, None)?;
            take(&mut world.buildings.get_mut(&workshop).expect("a workshop just listed").stocks, &good, 1, &categories, total_key);
            let house = world.buildings.get_mut(&id).expect("a house that orders");
            house.equipment_orders.remove(&good);
            house.equipment.insert(good.clone(), turn.calendar.turn);
            note_sale(catalog, world, turn.calendar, &workshop, &good, 1, Buyer::Houses)?;
            let handed = Handed { consumer_id: id.clone(), category: good, amount: 1, unit_price: Some(price), circuits: None };
            record(world, economy, events, Event::Delivered { distributor_id: workshop, transfers: vec![handed] })?;
        }
    }
    Ok(())
}

/// What the screens read of it at the end of a day: the `prices` asked by the workshops of the city, by good, and what each household of a real house can `spend` on it, once it has kept enough to live a
/// month and paid what it ordered; in centimes. `cash`: of a house's people; `price`: of a workshop's good.
pub fn equipment_facts(
    catalog: &PriceCatalog,
    world: &World,
    cash: impl Fn(&str) -> i64,
    price: impl Fn(&str, &str, &str) -> Result<i64, PriceError>,
) -> Result<Value, PriceError> {
    let mut prices: BTreeMap<&str, i64> = BTreeMap::new();
    for good in listed(catalog)?.keys() {
        for (id, maker) in &world.buildings {
            if makes_to_order(catalog, &maker.kind, good)? {
                prices.insert(good, price(id, &maker.kind, good)?);
                break;
            }
        }
    }
    let mut spend = BTreeMap::new();
    for (id, house) in &world.buildings {
        if house.inhabitants <= 0 || catalog.category_of(&house.kind)?.is_none() || under_canvas(catalog, house)? {
            continue;
        }
        let ordered: i64 = house.equipment_orders.keys().filter_map(|good| prices.get(good.as_str())).sum();
        spend.insert(id.as_str(), (cash(id) - kept_by(catalog, house)? - ordered).max(0));
    }
    Ok(json!({ "prices": prices, "spend": spend }))
}
