//! The short circuit (`BuyFromProducers.js`, `StallStockPolicy.js`): a producer on sale sells to the markets that buy straight from it, in the order of its clients,
//! before the hubs collect what is left. And what a market that buys both ways asks of its hubs.

use std::collections::BTreeSet;

use serde_json::Value;

use crate::ages;
use crate::distribute::{deficit, demand_of, total_key_of};
use crate::harvest::is_operational;
use crate::links::{all_goods, entries, goods, range_of, road_met, with_role};
use crate::price::{PriceCatalog, PriceError};
use crate::serving::{self, Priority};
use crate::stock_places::stall_room_for;
use crate::storage::room_for;
use crate::transfer::{Moved, move_ages};
use crate::turn::{Economy, Event, Turn, consumers_around, deliver_own_output, record};
use crate::world::{Building, Calendar, Sale, World, add, amount_of, distance, matches, take};

fn error(message: String) -> PriceError {
    PriceError::new(message)
}

/// How a distributor buys a good straight from its producers.
pub(crate) struct Direct {
    pub(crate) range: i64,
    max_share: f64,
}

/// `None` when the entry buys from the hubs only (`directPurchaseOf`). It also says which goods are followed from their producer to the house.
pub(crate) fn direct_purchase(entry: &Value) -> Result<Option<Direct>, PriceError> {
    let given = &entry["buysFromProducers"];
    if given.is_null() {
        return Ok(None);
    }
    let max_share = given["maxShare"].as_f64().filter(|share| *share > 0.0 && *share <= 1.0);
    let max_share = max_share.ok_or_else(|| error(format!("a market that buys from its producers declares no maxShare: {given}")))?;
    Ok(Some(Direct { range: range_of(&given["range"])?, max_share }))
}

/// Why nobody can buy a good from this producer now (`saleBlockOf`).
pub(crate) fn sale_block(catalog: &PriceCatalog, producer: &Building, category: &str, calendar: &Calendar) -> Result<Option<&'static str>, PriceError> {
    if !road_met(catalog, producer)? {
        return Ok(Some("source_no_road"));
    }
    let sale = entries(catalog, &producer.kind, "producer")?.into_iter().find(|entry| !entry["sale"].is_null() && goods(entry).contains(&category));
    Ok(match sale {
        Some(entry) if !matches(&entry["sale"]["schedule"], calendar)? => Some("source_sale_window"),
        _ => None,
    })
}

/// What a market holds and what its houses use up, for one good (`directPurchaseCap`).
struct Shelf<'s> {
    deficit: i64,
    /// Each month of the year to come, the current one first: the firewood bought in spring is burnt in winter.
    monthly_needs: &'s [f64],
    /// Infinite for a good that never goes bad.
    life_left_turns: f64,
    days_per_month: f64,
    held_by_stalls: i64,
    /// What it may still take straight from the producers, all goods of the need together.
    room: i64,
    held_of_good: i64,
    max_stock: i64,
    max_share: f64,
}

/// The most units of a good a market still buys straight: what it can sell before the good spoils, within its room and the good's share of the stall.
fn purchase_cap(shelf: &Shelf) -> i64 {
    let room = shelf.room.min((shelf.max_stock as f64 * shelf.max_share).floor() as i64 - shelf.held_of_good);
    let eaten = if shelf.life_left_turns.is_infinite() {
        i64::MAX
    } else {
        shelf.deficit + used_up_within(shelf.monthly_needs, shelf.life_left_turns.max(0.0), shelf.days_per_month).floor() as i64 - shelf.held_by_stalls
    };
    eaten.min(room).max(0)
}

/// What is used up in so many turns: a year after another of the months to come, a month begun counting for its days (`usedUpWithin`).
fn used_up_within(monthly_needs: &[f64], turns: f64, days_per_month: f64) -> f64 {
    let months = (turns / days_per_month).floor();
    let need_of = |ahead: usize| monthly_needs[ahead % monthly_needs.len()];
    let used: f64 = (0..months as usize).map(need_of).sum();
    ((used + need_of(months as usize) * (turns - months * days_per_month) / days_per_month) * 1e6).round() / 1e6
}

/// What a market asks of a hub (`askOfHub`): a good it holds counts for its equal share of the demand, no more. Returns the units wanted in all, and which goods to ask for.
pub(crate) fn ask_of_hub(demand: i64, held: &[i64], offered: &[i64], drawn: i64) -> (i64, Vec<bool>) {
    let kinds = held.iter().zip(offered).filter(|(held, offered)| **held > 0 || **offered > 0).count() as i64;
    let share = if kinds > 0 { (demand + kinds - 1).div_euclid(kinds) } else { 0 };
    let counted: i64 = held.iter().map(|units| (*units).min(share)).sum();
    ((demand - counted - drawn).max(0), held.iter().map(|units| *units < share).collect())
}

/// Who bought from a producer.
pub(crate) enum Buyer<'a> {
    Hub(&'a str),
    Market(&'a str),
    /// The houses around it, one line for them all.
    Houses,
}

/// What a producer keeps of a sale (`ProducerSales.js`).
pub(crate) fn note_sale(catalog: &PriceCatalog, world: &mut World, calendar: &Calendar, source_id: &str, category: &str, amount: i64, buyer: Buyer) -> Result<(), PriceError> {
    let Some(source) = world.buildings.get_mut(source_id) else { return Ok(()) };
    let marks = &mut source.marks;
    marks.collected_by_hub = true;
    marks.activity_collected.insert(category.to_owned(), (amount, calendar.turn));
    let (sales, buyer_id, one_line_a_buyer) = match buyer {
        Buyer::Hub(id) => (&mut marks.sales_to_hub, id, false),
        Buyer::Market(id) => (&mut marks.sales_to_distributor, id, true),
        Buyer::Houses => (&mut marks.sales_to_houses, "", false),
    };
    sales.retain(|sale| sale.year == calendar.year);
    match sales.iter_mut().find(|sale| sale.category == category && (!one_line_a_buyer || sale.buyer_id == buyer_id)) {
        Some(sale) => {
            sale.quantity += amount;
            sale.count += 1;
        }
        None => sales.push(Sale { year: calendar.year, category: category.to_owned(), quantity: amount, count: 1, buyer_id: buyer_id.to_owned() }),
    }
    // Where some buy straight from the producer, a hub is one of its clients.
    if let Buyer::Hub(id) = buyer
        && bought_directly(catalog, category)?
    {
        serving::record_demand(world, source_id, category, id, calendar.turn, amount, amount)?;
    }
    Ok(())
}

/// Whether the catalog has a building that buys this good straight from its producers.
pub(crate) fn bought_directly(catalog: &PriceCatalog, category: &str) -> Result<bool, PriceError> {
    for kind in catalog.building_types() {
        for entry in entries(catalog, kind, "distributor")? {
            if goods(entry).contains(&category) && direct_purchase(entry)?.is_some() {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

/// A working market that buys straight, for one entry of the catalog that does, and what the houses it reaches needed when the day's sales began.
pub(crate) struct Stall<'c> {
    pub(crate) id: String,
    kind: String,
    entry: &'c Value,
    pub(crate) categories: Vec<&'c str>,
    total_key: &'c str,
    direct: Direct,
    deficit: i64,
    monthly_needs: Vec<f64>,
}

pub(crate) fn stalls<'c>(catalog: &'c PriceCatalog, world: &World, calendar: &Calendar) -> Result<Vec<Stall<'c>>, PriceError> {
    let mut found = Vec::new();
    let seasons = catalog.figure("derived", "seasonByMonth")?.as_array().into_iter().flatten();
    let seasons = seasons.map(|season| season.as_str().ok_or_else(|| error(format!("a month's season is no text: {season}")))).collect::<Result<Vec<_>, _>>()?;
    for id in with_role(catalog, world, "distributor", None)? {
        let building = &world.buildings[&id];
        if !is_operational(catalog, building)? {
            continue;
        }
        for entry in entries(catalog, &building.kind, "distributor")? {
            let Some(direct) = direct_purchase(entry)? else { continue };
            let categories = goods(entry);
            let first = categories.first().copied().ok_or_else(|| error(format!("{id} distributes no good")))?;
            let (mut lacking, mut monthly_needs) = (0, vec![0.0; seasons.len()]);
            for house in consumers_around(catalog, world, &id, &categories, range_of(&entry["range"])?)? {
                let house = &world.buildings[&house];
                lacking += deficit(catalog, house, first, calendar)?;
                let need = catalog.role_entry(&house.kind, "consumer", Some(first), Some("quantity"))?;
                if let Some(need) = need {
                    for (ahead, total) in monthly_needs.iter_mut().enumerate() {
                        *total += demand_of(catalog, house, need, seasons[(calendar.month_index as usize + ahead) % seasons.len()])?;
                    }
                }
            }
            let total_key = total_key_of(entry, &building.kind)?;
            found.push(Stall { id: id.clone(), kind: building.kind.clone(), entry, categories, total_key, direct, deficit: lacking, monthly_needs });
        }
    }
    Ok(found)
}

/// What a market would still buy of a good from a producer that holds some.
pub(crate) fn cap_of(catalog: &PriceCatalog, world: &World, stall: &Stall, all: &[Stall], producer: &Building, category: &str, turn: &Turn) -> Result<i64, PriceError> {
    let held = &world.buildings[&stall.id].stocks;
    let now = turn.calendar.turn as u32;
    let book = producer.stock_ages.get(category).map_or(&[][..], Vec::as_slice);
    let oldest = ages::reconcile(book, amount_of(&producer.stocks, category), now);
    let born = oldest.first().ok_or_else(|| error(format!("a {} on sale holds no {category}", producer.kind)))?.0;
    let life = catalog.shelf_life_months_at(&stall.kind, category)? * f64::from(turn.days_per_month);
    Ok(purchase_cap(&Shelf {
        deficit: stall.deficit,
        monthly_needs: &stall.monthly_needs,
        life_left_turns: life - (f64::from(now) - f64::from(born)),
        days_per_month: f64::from(turn.days_per_month),
        held_by_stalls: all.iter().filter(|other| other.total_key == stall.total_key).map(|other| amount_of(&world.buildings[&other.id].stocks, stall.total_key)).sum(),
        room: stall_room_for(catalog, &world.buildings[&stall.id], stall.total_key, "direct")?,
        held_of_good: amount_of(held, category),
        max_stock: stall.entry["maxStock"].as_i64().ok_or_else(|| error(format!("a {} that buys from its producers declares no maxStock", stall.kind)))?,
        max_share: stall.direct.max_share,
    }))
}

/// Whether a hub ranked before a market takes the producer's good today.
fn takes_now(catalog: &PriceCatalog, hub: &Building, producer: &Building, category: &str) -> Result<bool, PriceError> {
    let role = catalog.role_entry(&hub.kind, "collector", None, None)?;
    let range = match role {
        Some(role) if !role["range"].is_null() => range_of(&role["range"])?,
        _ => i64::MAX,
    };
    Ok(is_operational(catalog, hub)? && distance(hub, producer) <= range && !producer.unpaid_by_hub && room_for(catalog, hub, category, &hub.stocks, "direct")? > 0)
}

/// The goods of a producer that a market buys straight, and that are on sale now.
fn offers(catalog: &PriceCatalog, world: &World, calendar: &Calendar) -> Result<Vec<(String, String)>, PriceError> {
    let mut direct = BTreeSet::new();
    for category in all_goods(catalog, "distributor")? {
        if bought_directly(catalog, category)? {
            direct.insert(category);
        }
    }
    let wanted: Vec<&str> = direct.iter().copied().collect();
    let mut found = Vec::new();
    for id in with_role(catalog, world, "producer", Some(&wanted))? {
        let producer = &world.buildings[&id];
        let mut seen = BTreeSet::new();
        for category in entries(catalog, &producer.kind, "producer")?.into_iter().flat_map(goods) {
            if direct.contains(category) && seen.insert(category) && serving::sellable(producer, category) > 0 && sale_block(catalog, producer, category, calendar)?.is_none() {
                found.push((id.clone(), category.to_owned()));
            }
        }
    }
    Ok(found)
}

/// Each producer that delivers by itself serves its houses, then each market buys straight from the producers on sale. `collecting`: the hubs in their collection period.
pub(crate) fn buy_from_producers(
    catalog: &PriceCatalog,
    world: &mut World,
    economy: &impl Economy,
    turn: &Turn,
    collecting: &[String],
    events: &mut Vec<Event>,
) -> Result<(), PriceError> {
    let calendar = turn.calendar;
    deliver_own_output(catalog, world, economy, turn, events)?;
    let offers = offers(catalog, world, calendar)?;
    if offers.is_empty() {
        return Ok(());
    }
    let stalls = stalls(catalog, world, calendar)?;
    // One purse and one delivery a building, whatever the entries of the catalog it buys for.
    let mut buyers: Vec<(&str, Option<i64>, Vec<Moved>)> = Vec::new();
    for stall in &stalls {
        if buyers.last().is_none_or(|(id, ..)| *id != stall.id) {
            buyers.push((&stall.id, None, Vec::new()));
        }
    }

    for (source_id, category) in &offers {
        let producer = world.buildings[source_id].clone();
        let reached: Vec<&Stall> = stalls
            .iter()
            .filter(|stall| stall.id != *source_id && stall.categories.contains(&category.as_str()) && distance(&world.buildings[&stall.id], &producer) <= stall.direct.range)
            .collect();
        let mut hubs = Vec::new();
        for id in collecting {
            let role = catalog.role_entry(&world.buildings[id].kind, "collector", None, None)?;
            if role.is_some_and(|role| goods(role).contains(&category.as_str())) {
                hubs.push(id.as_str());
            }
        }
        let markets: Vec<(&str, &str)> = reached.iter().map(|stall| (stall.kind.as_str(), stall.id.as_str())).collect();
        let Priority { order, disabled } = serving::sale_order(catalog, &producer, category, &markets, &hubs)?;

        let mut left = serving::sellable(&producer, category);
        // What a market wants while a hub ranked before it takes the good is still written down.
        let mut held_for_hub = false;
        for id in order.iter().filter(|id| !disabled.contains(*id)) {
            if hubs.contains(&id.as_str()) {
                held_for_hub |= takes_now(catalog, &world.buildings[id], &producer, category)?;
                continue;
            }
            let stall = reached.iter().find(|stall| stall.id == *id).expect("a market just ranked");
            let cap = cap_of(catalog, world, stall, &stalls, &producer, category, turn)?;
            if cap <= 0 {
                continue;
            }
            let wanted = if held_for_hub { 0 } else { cap.min(left) };
            let (_, purse, delivery) = buyers.iter_mut().find(|(buyer, ..)| buyer == id).expect("every stall has its purse");
            let amount = sell(catalog, world, economy, calendar, source_id, category, stall, wanted, purse, delivery)?;
            left -= amount;
            serving::record_demand(world, source_id, category, id, calendar.turn, cap, amount)?;
        }
    }
    let bought: Vec<(String, Vec<Moved>)> = buyers.into_iter().filter(|(.., delivery)| !delivery.is_empty()).map(|(id, _, delivery)| (id.to_owned(), delivery)).collect();
    for (distributor_id, transfers) in bought {
        record(world, economy, events, Event::Restocked { distributor_id, transfers })?;
    }
    Ok(())
}

/// Returns the units sold: what the market can pay of what it wants.
#[allow(clippy::too_many_arguments)]
fn sell(
    catalog: &PriceCatalog,
    world: &mut World,
    economy: &impl Economy,
    calendar: &Calendar,
    source_id: &str,
    category: &str,
    stall: &Stall,
    wanted: i64,
    purse: &mut Option<i64>,
    delivery: &mut Vec<Moved>,
) -> Result<i64, PriceError> {
    if wanted <= 0 {
        return Ok(0);
    }
    let unit_price = economy.selling_price(world, source_id, category)?;
    if unit_price < 0 {
        return Err(error(format!("{source_id} sells {category} at {unit_price}: {} cannot buy it", stall.id)));
    }
    // Read once a day: what it buys here is not in its books yet.
    let budget = match purse {
        Some(left) => *left,
        None => economy.purchasing_power(&stall.id)?,
    };
    *purse = Some(budget);
    // A price of nothing: the good is given.
    let amount = if unit_price == 0 { wanted } else { wanted.min(budget.div_euclid(unit_price)) };
    if amount <= 0 {
        return Ok(0);
    }
    *purse = Some(budget - amount * unit_price);

    let (from, to) = (amount_of(&world.buildings[source_id].stocks, category), amount_of(&world.buildings[&stall.id].stocks, category));
    move_ages(catalog, world, source_id, &stall.id, category, amount, from, to, calendar.turn as u32)?;
    let (categories, total_key) = catalog.stock_shape(category, None)?;
    take(&mut world.buildings.get_mut(source_id).expect("the producer").stocks, category, amount, &categories, total_key);
    let market = world.buildings.get_mut(&stall.id).expect("the market");
    add(&mut market.stocks, category, amount, &stall.categories, stall.total_key);
    market.marks.last_transaction = Some((calendar.year, calendar.month_index));
    serving::deposit(world, &stall.id, category, source_id, amount, to + amount)?;
    note_sale(catalog, world, calendar, source_id, category, amount, Buyer::Market(&stall.id))?;
    delivery.push(Moved {
        source_id: source_id.to_owned(),
        category: category.to_owned(),
        amount,
        unit_price,
        circuits: Some(serving::circuits_of(&[(source_id.to_owned(), amount)], false)),
    });
    Ok(amount)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The same figures as `tests/contexts/supply/shortCircuit.test.js`.
    #[test]
    fn a_market_buys_what_it_sells_in_time_and_asks_its_hubs_for_the_foods_it_lacks() {
        let shelf = |life_left_turns, held_of_good| Shelf {
            deficit: 20, monthly_needs: &[40.0; 12], life_left_turns, days_per_month: 5.0, held_by_stalls: held_of_good, room: 240 - held_of_good, held_of_good, max_stock: 240, max_share: 0.5,
        };
        assert_eq!(purchase_cap(&shelf(5.0, 0)), 60);
        assert_eq!(purchase_cap(&shelf(5.0, 50)), 10);
        assert_eq!(purchase_cap(&shelf(30.0, 0)), 120);
        assert_eq!(purchase_cap(&shelf(f64::INFINITY, 100)), 20);
        assert_eq!(ask_of_hub(30, &[120, 0, 0], &[0, 50, 50], 0), (20, vec![false, true, true]));
    }
}
