//! Who comes to live in the city, who looks for them, and what those who leave take along (docs/gameplay/IMMIGRATION_AND_PRESTIGE.md): the city's prestige (`PRESTIGE_LEVELS`, `FeatCatalog.js`), the
//! groups that move in (`WelcomeHouseGroups.js`), the explorers (`SendExplorers.js`, `PayExplorer.js`) and the money that goes away (`SettleEmigration.js`).

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use crate::employment::StaffingRule;
use crate::entry::account_key;
use crate::founders::{explorers_among_founders, trades_at_work, traveller_among};
use crate::housing::{Leaver, TENT_LEVEL, activity_access, max_population, moves, requirement};
use crate::journal::Journal;
use crate::ledger::{Chart, Date, LedgerError, Outcome, Request, cash_of, must_record, record};
use crate::meals::{Packed, exploring, pack_provisions};
use crate::mortgages::{Books, property_company};
use crate::people::{Citizen, Citizens, house_ids, is_invalid, noble_level, set_population};
use crate::price::{PriceCatalog, PriceError};
use crate::world::{Booking, Building, Expedition, ExplorerBack, Move, World, distance};

const PERSONAL_ACCOUNT: &str = "particulier";
/// The household's claim on its bank: its savings.
const SAVINGS_ACCOUNT: &str = "275";
const HEALTH_MAX: i64 = 100;
/// Who told a rich group of the city (`BOOKING_ORIGINS`).
const WEALTH: &str = "wealth";

fn error(message: String) -> PriceError {
    PriceError::new(message)
}

/// A figure of `ImmigrationCatalog.js`.
fn figure(catalog: &PriceCatalog, name: &str) -> Result<i64, PriceError> {
    catalog.figure("immigration", name)?.as_i64().ok_or_else(|| error(format!("immigration.{name} is no whole number")))
}

fn percent(part: i64, whole: i64) -> i64 {
    if whole > 0 { 100 * part / whole } else { 0 }
}

fn is_founders(category: &Value) -> bool {
    category["outsideHealth"] == true
}

fn category<'c>(catalog: &'c PriceCatalog, house: &Building) -> Result<&'c Value, PriceError> {
    catalog.category_of(&house.kind)?.ok_or_else(|| error(format!("\"{}\" is no house", house.kind)))
}

/// The id of a house's social category.
fn group<'c>(catalog: &'c PriceCatalog, house: &Building) -> Result<&'c str, PriceError> {
    catalog.definition(&house.kind)?["residentialGroup"].as_str().ok_or_else(|| error(format!("\"{}\" is no house", house.kind)))
}

/// What people tell of the city far away (`FeatCatalog.js`): each feat once, as long as it stands. `castle_kept`: see `castle::is_kept`.
fn feats_of<'c>(catalog: &'c PriceCatalog, world: &World, castle_kept: bool) -> Result<Vec<(&'c str, i64)>, PriceError> {
    let mut feats = Vec::new();
    for feat in catalog.figure("feats", "FEATS")?.as_array().ok_or_else(|| error("the feats are no list".to_owned()))? {
        let kind = feat["type"].as_str().ok_or_else(|| error("a feat names no building".to_owned()))?;
        catalog.definition(kind)?;
        let points = feat["points"].as_i64().ok_or_else(|| error(format!("the feat \"{kind}\" gives no points")))?;
        let while_kept = feat["whileKept"].as_bool().ok_or_else(|| error(format!("the feat \"{kind}\" does not say whether it counts only while it is kept")))?;
        if if while_kept { castle_kept } else { world.buildings.values().any(|building| building.kind == kind) } {
            feats.push((kind, points));
        }
    }
    Ok(feats)
}

/// The figure of each factor a level of prestige can ask for: the inhabitants, the cities the hamlet trades with, the points of its feats, and how its settlers live, in percent.
fn measures_of(catalog: &PriceCatalog, world: &World, citizens: &Citizens, houses: &[String], partners: i64, feats: i64) -> Result<BTreeMap<&'static str, i64>, PriceError> {
    let inhabitants = houses.iter().map(|id| world.buildings[id].inhabitants).sum();
    let (mut pop, mut housed, mut comfort, mut demand, mut taken) = (0, 0, 0, 0, 0);
    let (mut people, mut seekers, mut health, mut working) = (0, 0, 0, 0);
    let invalid_after = catalog.health_figure("INVALIDITY_MONTHS")?;
    for id in houses {
        let house = &world.buildings[id];
        let category = category(catalog, house)?;
        if is_founders(category) {
            continue;
        }
        let tiers = category["tiers"].as_object().into_iter().flat_map(|tiers| tiers.keys()).filter_map(|tier| tier.parse::<i64>().ok());
        let top = tiers.max().ok_or_else(|| error("a category has no tiers".to_owned()))?;
        pop += house.inhabitants;
        housed += if house.level > TENT_LEVEL { house.inhabitants } else { 0 };
        comfort += house.inhabitants * percent(house.level, top);
        if let Some(eaten) = house.outcomes.get("lastConsumption").filter(|_| house.inhabitants > 0) {
            demand += eaten.demand as i64;
            taken += eaten.taken;
        }
        for citizen in citizens.get(id).into_iter().flatten() {
            people += 1;
            // Neither the rich nor an invalid needs a job.
            seekers += i64::from(citizen.workplace_id.is_some() || (!house.wealthy && !is_invalid(category, citizen, invalid_after)));
            health += citizen.health.floor() as i64;
            working += i64::from(citizen.workplace_id.is_some());
        }
    }
    let homes = if pop > 0 { comfort / pop } else { 0 };
    Ok(BTreeMap::from([
        ("inhabitants", inhabitants),
        ("partners", partners),
        ("feats", feats),
        ("food", percent(taken, demand)),
        ("health", percent(health, people * HEALTH_MAX)),
        ("jobs", percent(working, seekers)),
        ("homes", homes),
        ("realHomes", percent(housed, pop)),
    ]))
}

/// How well the city is known, and why: what its groups decide on, and what the player reads.
pub struct Prestige<'c> {
    /// 0 while nobody has heard of the city.
    pub level: usize,
    pub measures: BTreeMap<&'static str, i64>,
    /// The types of its feats.
    pub feats: Vec<&'c str>,
    /// What the catalog gives a city of this level; none at 0.
    facts: Option<&'c Value>,
}

impl Prestige<'_> {
    pub fn to_json(&self) -> Value {
        json!({ "level": self.level, "measures": self.measures, "feats": self.feats })
    }
}

/// The city's prestige: the last level it has `enough` of the assets (`asks`) and all the minimums (`floors`) of, as of every level before it. `partners`: the cities the hamlet trades with.
pub fn prestige_of<'c>(catalog: &'c PriceCatalog, world: &World, citizens: &Citizens, partners: i64, castle_kept: bool) -> Result<Prestige<'c>, PriceError> {
    let feats = feats_of(catalog, world, castle_kept)?;
    let measures = measures_of(catalog, world, citizens, &house_ids(catalog, world)?, partners, feats.iter().map(|(_, points)| points).sum())?;
    let met = |level: &Value, list: &str| -> Result<(i64, i64), PriceError> {
        let asked = level[list].as_object().ok_or_else(|| error(format!("a level of prestige has no {list}")))?;
        let mut met = 0;
        for factor in asked.keys() {
            let value = measures.get(factor.as_str()).ok_or_else(|| error(format!("a level of prestige asks for \"{factor}\", which is not measured")))?;
            met += i64::from(*value >= fact(&level[list], factor)?);
        }
        Ok((met, asked.len() as i64))
    };
    let (mut level, mut facts) = (0, None);
    for step in catalog.figure("immigration", "PRESTIGE_LEVELS")?.as_array().ok_or_else(|| error("the levels of prestige are no list".to_owned()))? {
        let (minimums, all) = met(step, "floors")?;
        if minimums < all || met(step, "asks")?.0 < fact(step, "enough")? {
            break;
        }
        level += 1;
        facts = Some(step);
    }
    Ok(Prestige { level, measures, feats: feats.into_iter().map(|(kind, _)| kind).collect(), facts })
}

fn fact(level: &Value, name: &str) -> Result<i64, PriceError> {
    level[name].as_i64().ok_or_else(|| error(format!("a level of prestige gives no {name}")))
}

fn room_of(catalog: &PriceCatalog, house: &Building) -> Result<i64, PriceError> {
    Ok(max_population(category(catalog, house)?, house.level)? - house.inhabitants)
}

/// Whether a house that lost somebody still mourns: somebody must be left to.
fn mourns(catalog: &PriceCatalog, house: &Building, turn: i64) -> Result<bool, PriceError> {
    let Some(dead) = house.last_deaths.as_ref().filter(|_| house.inhabitants > 0) else { return Ok(false) };
    Ok(turn < dead.turn + moves(catalog, "MOURNING_DAYS")?)
}

/// Whether the house is in a distress that makes people leave.
fn drives_people_away(catalog: &PriceCatalog, house: &Building) -> Result<bool, PriceError> {
    let causes = catalog.departure_causes()?;
    Ok(house.departures.keys().any(|cause| !causes[cause]["threshold"].is_null()))
}

/// Whether a group would settle in this house.
fn can_take_group(catalog: &PriceCatalog, house: &Building, turn: i64) -> Result<bool, PriceError> {
    Ok(!is_founders(category(catalog, house)?)
        && !(house.wealthy && house.inhabitants > 0)
        && room_of(catalog, house)? >= moves(catalog, "ARRIVAL_MIN_ROOM")?
        && !drives_people_away(catalog, house)?
        && house.repopulation_bans.is_empty()
        && !mourns(catalog, house, turn)?)
}

/// Whether a place is still to offer there today: no group has booked it, nor just moved in.
fn is_on_offer(catalog: &PriceCatalog, house: &Building, turn: i64) -> Result<bool, PriceError> {
    Ok(house.booking.is_none() && house.moved_in.as_ref().is_none_or(|last| last.turn != turn) && can_take_group(catalog, house, turn)?)
}

fn first_on_offer(catalog: &PriceCatalog, world: &World, houses: &[String], turn: i64) -> Result<Option<String>, PriceError> {
    for id in houses {
        if is_on_offer(catalog, &world.buildings[id], turn)? {
            return Ok(Some(id.clone()));
        }
    }
    Ok(None)
}

/// The booking of a group that has just decided to come.
fn booking(catalog: &PriceCatalog, house: &Building, turn: i64, by: &str, city_id: Option<String>) -> Result<Booking, PriceError> {
    let count = moves(catalog, "HOUSE_GROUP")?.min(room_of(catalog, house)?);
    Ok(Booking { due: turn + moves(catalog, "ARRIVAL_DELAY_DAYS")?, count, by: by.to_owned(), city_id, since: turn })
}

type Newcomer<'a> = dyn FnMut(&str) -> Result<Citizen, PriceError> + 'a;

/// Brings a house to a population; a household begins the day somebody comes to an empty house.
fn settle(house: &mut Building, citizens: &mut Citizens, id: &str, pop: i64, turn: i64, arrival: &mut Newcomer) -> Result<(), PriceError> {
    if house.inhabitants == 0 && pop > 0 {
        house.lived_in_since = Some(turn);
        house.awaiting = None;
        house.wealthy = house.booking.as_ref().is_some_and(|booking| booking.by == WEALTH);
    }
    house.booking = None;
    set_population(house, citizens, id, pop, &mut |id: &str| arrival(id))
}

/// The day's group moves in. Returns how many they are.
fn arrive(catalog: &PriceCatalog, house: &mut Building, citizens: &mut Citizens, id: &str, turn: i64, arrival: &mut Newcomer) -> Result<i64, PriceError> {
    let count = moves(catalog, "HOUSE_GROUP")?.min(room_of(catalog, house)?);
    settle(house, citizens, id, house.inhabitants + count, turn, arrival)?;
    house.moved_in = Some(Move { turn, count, cause: None, causes: Vec::new() });
    Ok(count)
}

/// Whether an empty house would soon reach the level of the noble trades (`WealthyHomePolicy.js`): all this level asks, but its inhabitants, is there. The needs and the services, which an
/// empty house does not use, are read on the people around too.
fn promises_noble_home(catalog: &PriceCatalog, world: &World, id: &str, houses: &[String], period: i64) -> Result<bool, PriceError> {
    let house = &world.buildings[id];
    let reach = figure(catalog, "WEALTHY_NEIGHBOURHOOD")?;
    let mut homes = vec![house];
    for other_id in houses.iter().filter(|other| *other != id) {
        let other = &world.buildings[other_id];
        if other.inhabitants > 0 && distance(house, other) <= reach && !is_founders(category(catalog, other)?) {
            homes.push(other);
        }
    }
    let access = activity_access(catalog, world, id)?;
    let level = noble_level(catalog)?;
    let rules = category(catalog, house)?["tiers"][level.to_string()]["requirements"].as_array().ok_or_else(|| error(format!("\"{}\" has no level {level}", house.kind)))?;
    for rule in rules.iter().filter(|rule| rule["kind"] != "population") {
        let of_the_place = rule["kind"] == "roadAccess" || rule["kind"] == "activityAccess";
        let mut met = false;
        for home in if of_the_place { &homes[..1] } else { &homes[..] } {
            met |= requirement(rule, home, access, period)?.0;
        }
        if !met {
            return Ok(false);
        }
    }
    Ok(true)
}

/// Who came to live in the city in a day, and the money they bring.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Welcomed {
    /// The houses a rich group has just come to buy.
    pub wealthy: Vec<String>,
    /// What the others bring to live on until their first pay, in centimes, by house.
    pub nest_eggs: BTreeMap<String, i64>,
}

/// The groups that move in, those who decide to come by themselves and those who wait for a house. `partners`: the cities the hamlet trades with; `castle_kept`: the abandoned castle is one of its feats; `held_at`: the inhabitants every house
/// is held at (cheat); `period`: the number of the month.
pub fn welcome_groups(
    catalog: &PriceCatalog,
    world: &mut World,
    citizens: &mut Citizens,
    turn: i64,
    period: i64,
    partners: i64,
    castle_kept: bool,
    held_at: Option<i64>,
    arrival: &mut impl FnMut(&str) -> Result<Citizen, PriceError>,
) -> Result<Welcomed, PriceError> {
    let mut welcomed = Welcomed::default();
    let houses = house_ids(catalog, world)?;
    if let Some(held) = held_at {
        for id in &houses {
            let house = world.buildings.get_mut(id).expect("a house");
            if house.inhabitants != held {
                settle(house, citizens, id, held, turn, arrival)?;
            }
        }
        return Ok(welcomed);
    }
    let prestige = prestige_of(catalog, world, citizens, partners, castle_kept)?.facts;
    // The better known the city, the more its newcomers have.
    let nest_egg = 100 * match prestige {
        Some(level) => fact(level, "nestEgg")?,
        None => figure(catalog, "UNKNOWN_CITY_NEST_EGG")?,
    };

    for id in &houses {
        let house = world.buildings.get_mut(id).expect("a house");
        let ceiling = max_population(category(catalog, house)?, house.level)?;
        if house.inhabitants > ceiling {
            settle(house, citizens, id, ceiling, turn, arrival)?;
        }
        let Some(due) = house.booking.as_ref().map(|booking| booking.due) else { continue };
        if !can_take_group(catalog, house, turn)? {
            house.booking = None;
        } else if turn >= due {
            let rich = house.inhabitants == 0 && house.booking.as_ref().is_some_and(|booking| booking.by == WEALTH);
            let count = arrive(catalog, house, citizens, id, turn, arrival)?;
            if rich {
                welcomed.wealthy.push(id.clone());
            } else {
                welcomed.nest_eggs.insert(id.clone(), count * nest_egg);
            }
        }
    }

    // The list is kept on the founders' house: a hamlet they do not live in has none.
    let mut camp = None;
    let mut standing = BTreeSet::new();
    for id in &houses {
        let house = &world.buildings[id];
        if camp.is_none() && is_founders(category(catalog, house)?) {
            camp = Some(id.clone());
        } else {
            standing.insert(group(catalog, house)?.to_owned());
        }
    }
    let mut applicants = camp.as_ref().map_or_else(BTreeMap::new, |camp| world.buildings[camp].applicants.clone());
    let places = match (&camp, prestige) {
        (Some(_), Some(level)) => fact(level, "waitingGroups")?,
        _ => 0,
    };
    let waiting = |applicants: &BTreeMap<String, i64>| applicants.values().sum::<i64>();
    // A city that attracts less loses the last of the longest list, the first by name among equals.
    while waiting(&applicants) > places {
        let longest = applicants.values().max().copied().unwrap_or(0);
        *applicants.values_mut().find(|groups| **groups == longest).expect("somebody waits") -= 1;
    }
    for id in &houses {
        let house = world.buildings.get_mut(id).expect("a house");
        let Some(groups) = applicants.get_mut(group(catalog, house)?).filter(|groups| **groups > 0) else { continue };
        if is_on_offer(catalog, house, turn)? {
            *groups -= 1;
            // A house takes one group a day (`is_on_offer`).
            let count = arrive(catalog, house, citizens, id, turn, arrival)?;
            welcomed.nest_eggs.insert(id.clone(), count * nest_egg);
        }
    }
    let decides = match prestige {
        Some(level) => turn % fact(level, "everyDays")? == 0,
        None => false,
    };
    if decides {
        // A rich group buys an empty house, never a tent, where it will soon live as it means to; when there is none, the group that comes is like the others.
        let level = prestige.expect("a city that is known");
        let every = fact(level, "wealthyEvery")?;
        let mut bought = None;
        if every > 0 && (turn / fact(level, "everyDays")?) % every == 0 {
            for id in &houses {
                let house = &world.buildings[id];
                if bought.is_none() && house.inhabitants == 0 && house.level > TENT_LEVEL && is_on_offer(catalog, house, turn)? && promises_noble_home(catalog, world, id, &houses, period)? {
                    bought = Some(id.clone());
                }
            }
        }
        let by = if bought.is_some() { WEALTH } else { "renown" };
        let free = match bought {
            None => first_on_offer(catalog, world, &houses, turn)?,
            bought => bought,
        };
        if let Some(id) = free {
            let house = world.buildings.get_mut(&id).expect("a house");
            house.booking = Some(booking(catalog, house, turn, by, None)?);
        } else if waiting(&applicants) < places {
            // The shortest list, the first by name among equals.
            let shortest = standing.iter().min_by_key(|group| applicants.get(*group).copied().unwrap_or(0));
            if let Some(group) = shortest {
                *applicants.entry(group.clone()).or_default() += 1;
            }
        }
    }
    applicants.retain(|_, groups| *groups > 0);
    if let Some(camp) = camp {
        world.buildings.get_mut(&camp).expect("a house").applicants = applicants;
    }
    Ok(welcomed)
}

/// What the explorers' day is played under.
pub struct ExplorersDay<'a> {
    /// The founders' plan: who explores among them.
    pub plan: &'a [StaffingRule],
    pub turn: i64,
    pub days_per_month: i64,
    /// What the State can spend that day, in centimes.
    pub cash: i64,
}

/// A journey that starts, which the city pays.
#[derive(Debug, Clone, PartialEq)]
pub struct Journey {
    pub house_id: String,
    pub city_id: String,
}

/// The explorers come home, reach a city or leave. Returns the journeys that start.
pub fn send_explorers(catalog: &PriceCatalog, world: &mut World, citizens: &Citizens, day: &ExplorersDay) -> Result<Vec<Journey>, PriceError> {
    let turn = day.turn;
    let houses = house_ids(catalog, world)?;
    let cities = catalog.figure("immigration", "EXPLORER_DESTINATIONS")?.as_array().ok_or_else(|| error("the explorers' cities are no list".to_owned()))?;
    let city_at = |at: usize| cities.get(at % cities.len().max(1)).and_then(Value::as_str).ok_or_else(|| error("an explorer has no city to go to".to_owned()));
    let days_per_group = figure(catalog, "EXPEDITION_MEALS_PER_GROUP")?;
    for id in &houses {
        let Some(mut trip) = world.buildings[id].expedition.clone() else { continue };
        let gone = !citizens.get(id).into_iter().flatten().any(|citizen| citizen.id == trip.citizen_id);
        if gone {
            world.buildings.get_mut(id).expect("a house").expedition = None;
        } else if turn >= trip.back {
            let house = world.buildings.get_mut(id).expect("a house");
            house.expedition = None;
            house.explorer_back = Some(ExplorerBack { turn, citizen_id: trip.citizen_id, city_id: trip.city_id, groups: trip.groups, found: trip.found, place_id: trip.place_id });
        } else if trip.visited < trip.groups && turn >= trip.reaches {
            let place = match &trip.place_id {
                Some(id) => first_on_offer(catalog, world, std::slice::from_ref(id), turn)?,
                None => first_on_offer(catalog, world, &houses, turn)?,
            };
            if let Some(place) = &place {
                let house = world.buildings.get_mut(place).expect("a house");
                house.booking = Some(booking(catalog, house, turn, "explorer", Some(trip.city_id.clone()))?);
            }
            trip.visited += 1;
            trip.found += i64::from(place.is_some());
            if trip.visited < trip.groups {
                let here = cities.iter().position(|city| *city == trip.city_id).ok_or_else(|| error(format!("an explorer is in \"{}\", which is no city of the region", trip.city_id)))?;
                trip.city_id = city_at(here + 1)?.to_owned();
                trip.reaches += days_per_group;
            }
            world.buildings.get_mut(id).expect("a house").expedition = Some(trip);
        }
    }

    let mut to_fill = 0;
    for id in &houses {
        let house = &world.buildings[id];
        to_fill += i64::from(is_on_offer(catalog, house, turn)?) - house.expedition.as_ref().map_or(0, |trip| trip.groups - trip.visited);
    }
    let city_id = city_at(turn as usize)?;
    let (sick_below, invalid_after) = (catalog.health_figure("HEALTH_SICK_BELOW")?, catalog.health_figure("INVALIDITY_MONTHS")?);
    let pay = figure(catalog, "EXPEDITION_PAY")? * 100;
    let founders_ready = explorers_among_founders(catalog, world, day.plan)?;
    let at_work = trades_at_work(catalog, world)?;
    let mut cash = day.cash;
    let mut journeys = Vec::new();
    for id in &houses {
        let house = &world.buildings[id];
        let category = category(catalog, house)?;
        let ready = if is_founders(category) { founders_ready } else { exploring(house) };
        let fit = |citizen: &&Citizen| {
            citizen.workplace_id.is_none() && !house.bedridden().contains(&citizen.id) && !is_invalid(category, citizen, invalid_after) && citizen.health >= sick_below && citizen.mental_health >= sick_below
        };
        let people = citizens.get(id).map_or(&[][..], Vec::as_slice);
        let back_today = house.explorer_back.as_ref().is_some_and(|home| home.turn == turn);
        let traveller = if house.expedition.is_none() && !back_today && ready > 0 { traveller_among(catalog, &at_work, people.iter().filter(fit))? } else { None };
        let mut wait = None;
        let before = house.bag();
        let mut bag = before.clone();
        let mut trip = house.expedition.clone();
        let mut packed = None;
        if let Some(traveller) = traveller {
            if bag.lacking(days_per_group) > 0 {
                packed = pack_provisions(catalog, world, id, bag.lacking(days_per_group), day.days_per_month, turn)?;
                bag.meals += packed.as_ref().map_or(0, |packed| packed.meals);
            }
            if bag.lacking(days_per_group) > 0 {
                wait = Some("food");
            } else if to_fill <= 0 {
                wait = Some("home");
            } else if !bag.ordered {
                wait = Some("order");
            } else if cash < pay {
                wait = Some("money");
            } else {
                let groups = bag.groups.min(to_fill);
                cash -= pay;
                to_fill -= groups;
                (bag.meals, bag.ordered) = (bag.meals - groups * days_per_group, false);
                journeys.push(Journey { house_id: id.clone(), city_id: city_id.to_owned() });
                trip = Some(Expedition {
                    citizen_id: traveller.id.clone(),
                    city_id: city_id.to_owned(),
                    left: turn,
                    reaches: turn + figure(catalog, "EXPEDITION_REACH_DAYS")?,
                    back: turn + groups * days_per_group,
                    groups,
                    visited: 0,
                    found: 0,
                    place_id: None,
                });
            }
        } else {
            bag.ordered = false;
        }
        bag.ready_on = if wait == Some("order") { bag.ready_on.or(Some(turn)) } else { None };
        let mut taken = None;
        let house = world.buildings.get_mut(id).expect("a house");
        if let Some(Packed { table, stocks, lots, reserve, .. }) = packed {
            (house.meal_table, house.stocks, house.lots) = (Some(table), stocks, lots);
            taken = reserve;
        }
        if bag != before {
            house.explorer_bag = Some(bag);
        }
        (house.expedition, house.expedition_wait) = (trip, wait.map(str::to_owned));
        if let Some((granary, left)) = taken {
            world.buildings.get_mut(&granary).expect("the granary of the reserve").wild_reserve = Some(left);
        }
    }
    Ok(journeys)
}

/// The city pays the journeys that start to the explorers' households: its line, then theirs.
pub fn pay_explorers(journal: &mut Journal, catalogs: &Value, chart: &Chart, hamlet_id: &str, date: Date, journeys: &[Journey]) -> Result<(), String> {
    let failed = |error: LedgerError| format!("{error:?}");
    let amount = catalogs["immigration"]["EXPEDITION_PAY"].as_i64().ok_or("the catalog gives no pay to the explorers")? * 100;
    for Journey { house_id, city_id } in journeys {
        let cities = catalogs["worldCities"]["WORLD_CITIES"].as_array().into_iter().flatten();
        let city = cities.into_iter().find(|city| city["id"] == city_id.as_str()).and_then(|city| city["name"].as_str());
        let key = format!("exploration:{}:{house_id}", date.turn);
        let common = Request {
            amount,
            description: format!("Voyage d’un explorateur à {}", city.ok_or_else(|| format!("\"{city_id}\" is no city of the world"))?),
            transaction_id: Some(key.clone()),
            ..Request::default()
        };
        let paid = Request { kind: "exploration_pay".to_owned(), counterparty: Some(house_id.clone()), business_key: Some(key.clone()), ..common.clone() };
        let received = Request {
            kind: "household_exploration_pay".to_owned(),
            account_building_id: Some(house_id.clone()),
            account_kind: Some(PERSONAL_ACCOUNT.to_owned()),
            business_key: Some(format!("{key}:household")),
            ..common
        };
        for request in [paid, received] {
            match record(journal, chart, hamlet_id, date, request).map_err(failed)? {
                Outcome::Written => {}
                refused => return Err(format!("the pay of the journey {key} was not written: {refused:?}")),
            }
        }
    }
    Ok(())
}

/// Who lives in each house once the leavers of a stage of the day have left it.
pub fn populations(catalog: &PriceCatalog, world: &World) -> Result<BTreeMap<String, i64>, PriceError> {
    Ok(house_ids(catalog, world)?.into_iter().map(|id| (id.clone(), world.buildings[&id].inhabitants)).collect())
}

/// The departures whose money is settled: `stage` is `day`, or `month` for those the month's settlement caused the same day.
pub struct Emigration<'a> {
    pub stage: &'a str,
    pub leavers: &'a [Leaver],
    pub populations: &'a BTreeMap<String, i64>,
}

/// Those who leave take their share of what their household holds; a house nobody lives in any more keeps nothing.
pub fn settle_emigration(
    journal: &mut Journal,
    catalog: &PriceCatalog,
    chart: &Chart,
    hamlet_id: &str,
    date: Date,
    world: &World,
    emigration: &Emigration,
) -> Result<(), String> {
    let failed = |error: LedgerError| format!("{error:?}");
    let bank = world.buildings.iter().find(|(_, building)| building.kind == "Bank").map(|(id, _)| id.clone());
    let company = property_company(catalog, world).map_err(|error| format!("{error:?}"))?;
    let books = Books { chart, hamlet_id, date };
    for (id, &pop) in emigration.populations {
        let leaver = emigration.leavers.iter().find(|leaver| leaver.house_id == *id);
        if pop > 0 && leaver.is_none() {
            continue;
        }
        let account = account_key(Some(id), Some(PERSONAL_ACCOUNT)).map_err(|error| format!("{error:?}"))?.expect("a house's account");
        let share_of = |held: i64| match leaver {
            Some(leaver) if pop > 0 => (held * leaver.left).div_euclid(leaver.before).max(0),
            _ => held.max(0),
        };
        let kind = &world.buildings[id].kind;
        let name = catalog.definition(kind).map_err(|error| format!("{error:?}"))?["displayName"].as_str().ok_or_else(|| format!("\"{kind}\" has no catalog name"))?;
        if let (0, Some(company)) = (pop, &company) {
            books.return_deposit(journal, id, name, company).map_err(failed)?;
        }
        let cash = share_of(cash_of(journal, hamlet_id, &account));
        let savings = if bank.is_some() { share_of(journal.fold().balance_of(SAVINGS_ACCOUNT, Some(&account), Some(hamlet_id), None)) } else { 0 };
        let key = format!("emigration:{}:{}:{id}", emigration.stage, date.turn);
        let household = |kind: &str, amount: i64, description: String, key: String| Request {
            kind: kind.to_owned(),
            amount,
            description,
            account_building_id: Some(id.clone()),
            account_kind: Some(PERSONAL_ACCOUNT.to_owned()),
            business_key: Some(key),
            ..Request::default()
        };
        if let Some(bank) = bank.as_ref().filter(|_| savings > 0) {
            let key = format!("{key}:savings");
            let line = household("withdrawal", savings, format!("Épargne rendue à ceux qui partent - {name}"), key.clone());
            let line = Request { transaction_id: Some(key.clone()), ..line };
            let paid = Request {
                kind: "withdrawal_paid".to_owned(),
                account_building_id: Some(bank.clone()),
                account_kind: None,
                counterparty: Some(id.clone()),
                business_key: Some(format!("{key}:bank")),
                ..line.clone()
            };
            must_record(journal, chart, hamlet_id, date, Request { counterparty: Some(bank.clone()), ..line }).map_err(failed)?;
            must_record(journal, chart, hamlet_id, date, paid).map_err(failed)?;
        }
        let repaid = if pop == 0 { books.leave_house(journal, id, name, cash + savings).map_err(failed)? } else { 0 };
        let taken = cash + savings - repaid;
        if taken == 0 {
            continue;
        }
        let gone = household("emigration_transfer", taken, format!("Argent emporté par ceux qui partent - {name}"), key);
        must_record(journal, chart, hamlet_id, date, gone).map_err(failed)?;
    }
    Ok(())
}
