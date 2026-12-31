//! The month of the houses: the ladder of tiers (`HouseLevelPolicy.js`, `HouseTierRequirementPolicy.js`, `DescribeActivitySupplyAccess.js`) and the departures
//! (`RunDepartures.js`). Who comes is in `immigration.rs`.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::harvest::is_operational;
use crate::links::{entries, range_of, with_role};
use crate::meals::longest_hunger;
use crate::people::{Citizen, Citizens, house_ids, is_invalid, noble_level, seeking_work, set_population};
use crate::price::{PriceCatalog, PriceError};
use crate::world::{Awaiting, Ban, Building, Crisis, Move, World, distance};

/// The level of a tent: a dwelling with no walls, which a building site turns into a house of the first level.
pub const TENT_LEVEL: i64 = 0;

fn error(message: String) -> PriceError {
    PriceError::new(message)
}

fn whole(value: &Value, what: &str) -> Result<i64, PriceError> {
    value.as_i64().ok_or_else(|| error(format!("the catalog does not give {what}")))
}

/// The ceiling of a house at its level (its category's first tier for a level it does not declare).
pub(crate) fn max_population(category: &Value, level: i64) -> Result<i64, PriceError> {
    let tiers = &category["tiers"];
    let ceiling = tiers[level.to_string()]["maxPopulation"].as_i64().or_else(|| tiers["1"]["maxPopulation"].as_i64());
    ceiling.ok_or_else(|| error("a category declares no population ceiling".to_owned()))
}

/// A figure of `HouseMovesCatalog.js`.
pub(crate) fn moves(catalog: &PriceCatalog, name: &str) -> Result<i64, PriceError> {
    whole(catalog.figure("houseMoves", name)?, name)
}

/// Whether a requirement of a tier holds, with the count it reads and the count it asks.
pub(crate) fn requirement(
    rule: &Value,
    house: &Building,
    activity_access: bool,
    period: i64,
) -> Result<(bool, i64, i64), PriceError> {
    let kind = rule["kind"].as_str().ok_or_else(|| error("a requirement has no kind".to_owned()))?;
    let flag = |met: bool| (met, i64::from(met), 1);
    let outcome = |field: &str| house.outcomes.get(field).filter(|outcome| outcome.month == period);
    let field = || rule["outcomeField"].as_str().ok_or_else(|| error(format!("the requirement \"{kind}\" names no outcomeField")));
    Ok(match kind {
        "realHouse" => flag(house.level > TENT_LEVEL),
        "roadAccess" => (house.road_count > 0, house.road_count, 1),
        "population" => {
            let min = whole(&rule["min"], "a population's minimum")?;
            (house.inhabitants >= min, house.inhabitants, min)
        }
        "serviceCoverage" => {
            let category = rule["category"].as_str().ok_or_else(|| error("a coverage names no service".to_owned()))?;
            let lasts = whole(&rule["coveragePeriods"], "how long a coverage lasts")?;
            flag(house.served_flags.get(category).is_some_and(|served| period - served < lasts))
        }
        "serviceDemandMet" => flag(outcome(field()?).is_some_and(|outcome| outcome.total_unfed == 0)),
        "activityAccess" => flag(activity_access),
        "demandMet" => flag(outcome("lastConsumption").is_some_and(|outcome| outcome.total_unfed == 0)),
        "goodsVariety" => {
            let taken = outcome(field()?).map_or(0, |outcome| outcome.categories_taken.len() as i64);
            let min = whole(&rule["min"], "a variety's minimum")?;
            (taken >= min, taken, min)
        }
        other => return Err(error(format!("unknown requirement \"{other}\""))),
    })
}

/// Whether every input a house's business draws from a hub has one in reach: a structural gap, whatever the stocks.
pub(crate) fn activity_access(catalog: &PriceCatalog, world: &World, id: &str) -> Result<bool, PriceError> {
    let house = &world.buildings[id];
    for entry in entries(catalog, &house.kind, "producer")? {
        let Some(cycle) = entry["cycle"].as_array() else { continue };
        for input in cycle.iter().filter_map(|step| step["inputs"].as_array()).flatten() {
            let from = &input["from"];
            if from.is_null() {
                continue;
            }
            let role = from["role"].as_str().ok_or_else(|| error("an input names no source role".to_owned()))?;
            let category = input["category"].as_str().ok_or_else(|| error("an input names no good".to_owned()))?;
            let range = if from["range"].is_null() { i64::MAX } else { range_of(&from["range"])? };
            let mut reached = false;
            for holder_id in with_role(catalog, world, role, Some(&[category]))? {
                let holder = &world.buildings[&holder_id];
                if holder_id != id && distance(house, holder) <= range && is_operational(catalog, holder)? {
                    reached = true;
                    break;
                }
            }
            if !reached {
                return Ok(false);
            }
        }
    }
    Ok(true)
}

#[derive(Debug, Clone, PartialEq)]
pub struct Unmet {
    pub kind: String,
    pub category: Option<String>,
    pub current: i64,
    pub target: i64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct LevelChange {
    pub house_id: String,
    pub previous_level: i64,
    pub target_level: i64,
    pub previous_pop: i64,
    pub target_pop: i64,
    /// Why a house went down.
    pub unmet: Vec<Unmet>,
}

pub struct Evolution {
    /// Since the game began (`Calendar::month_number`).
    pub month_number: i64,
    /// Every house at its category's highest tier (cheat).
    pub levels_unlocked: bool,
    pub held_at: Option<i64>,
}

/// One tier up or down for every house, as its requirements say.
pub fn evolve_houses(
    catalog: &PriceCatalog,
    world: &mut World,
    citizens: &mut Citizens,
    evolution: &Evolution,
    arrival: &mut impl FnMut(&str) -> Result<Citizen, PriceError>,
) -> Result<Vec<LevelChange>, PriceError> {
    let mut changes = Vec::new();
    for id in house_ids(catalog, world)? {
        let access = activity_access(catalog, world, &id)?;
        let house = &world.buildings[&id];
        let category = catalog.category_of(&house.kind)?.expect("a house");
        let tiers = category["tiers"].as_object().ok_or_else(|| error("a category has no tiers".to_owned()))?;
        let (level, pop) = (house.level, house.inhabitants);
        let (mut target_level, mut target_pop, mut unmet) = (level, pop, Vec::new());
        if evolution.levels_unlocked {
            let highest = tiers.keys().filter_map(|tier| tier.parse::<i64>().ok()).max().unwrap_or(level);
            target_level = level.max(highest);
        } else {
            let requirements = |tier: i64| tiers.get(&tier.to_string()).map(|facts| facts["requirements"].as_array());
            let mut next_met = false;
            if let Some(rules) = requirements(level + 1) {
                next_met = true;
                for rule in rules.into_iter().flatten() {
                    next_met &= requirement(rule, house, access, evolution.month_number)?.0;
                }
            }
            if next_met {
                target_level = level + 1;
            } else if tiers.contains_key(&(level - 1).to_string()) {
                for rule in requirements(level).flatten().into_iter().flatten() {
                    let (met, current, target) = requirement(rule, house, access, evolution.month_number)?;
                    if !met {
                        unmet.push(Unmet {
                            kind: rule["kind"].as_str().unwrap_or_default().to_owned(),
                            category: rule["category"].as_str().map(str::to_owned),
                            current,
                            target,
                        });
                    }
                }
                if !unmet.is_empty() {
                    target_level = level - 1;
                    let ceiling = match evolution.held_at {
                        Some(held) => held,
                        None => max_population(category, target_level)?,
                    };
                    target_pop = pop.min(ceiling);
                }
            }
        }
        if target_level == level && target_pop == pop {
            continue;
        }
        let house = world.buildings.get_mut(&id).expect("a house");
        house.level = target_level;
        set_population(house, citizens, &id, target_pop, arrival)?;
        changes.push(LevelChange {
            house_id: id,
            previous_level: level,
            target_level,
            previous_pop: pop,
            target_pop,
            unmet,
        });
    }
    Ok(changes)
}

type Signals = BTreeMap<String, BTreeMap<String, i64>>;

/// The day or month being judged, as the causes of its unit count it.
struct Judgement<'a> {
    unit: &'a str,
    now: i64,
    turn: i64,
    /// What sets the pace of the causes counted in days; none for those counted in months.
    pace: Option<&'a Pace>,
}

/// What makes people wait longer, or not, before they leave (`DeparturePacePolicy.js`).
pub struct Pace {
    pub days_per_month: i64,
    /// By the difficulty of the game, in percent.
    pub patience: i64,
    /// The rate of the unemployment benefit in force, in percent.
    pub benefit_percent: i64,
    /// The city pays those who gather (`GatheringAidCatalog.js`): it counts as a job for their house.
    pub gathering_paid: bool,
}

/// The percent of a day a day of distress counts for: the more distresses at once, the more; the benefits spare some of it.
fn distress_rate(catalog: &PriceCatalog, active: usize, relief: i64) -> Result<i64, PriceError> {
    let speeds = catalog.figure("departureCauses", "DISTRESS_SPEEDS")?.as_array().ok_or_else(|| error("the speeds of the distresses are no list".to_owned()))?;
    let speed = active.min(speeds.len()).checked_sub(1).ok_or_else(|| error("a house in distress is in one distress at least".to_owned()))?;
    let relief = relief.min(whole(catalog.figure("departureCauses", "MAX_RELIEF_PERCENT")?, "MAX_RELIEF_PERCENT")?);
    Ok(whole(&speeds[speed], "a speed of the distresses")? * (100 - relief) / 100)
}

/// What a distress counts for beyond its days, after one more day at `rate`: never more than if the house had been at that rate from the start.
fn strain_after(extra: i64, count: i64, rate: i64) -> i64 {
    let step = rate - 100;
    if step >= 0 { (extra + step).min(count * step) } else { (extra + step).max(count * step) }
}

/// The days left before people leave. `limit`: in percent of a day.
fn days_before_leaving(count: i64, extra: i64, limit: i64, rate: i64) -> i64 {
    let left = limit - count * 100 - extra;
    if left <= 0 { 0 } else { (left + rate - 1) / rate }
}

/// Those who left a house, out of how many who lived there: they take their share of its money along (`immigration.rs`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Leaver {
    pub house_id: String,
    pub left: i64,
    pub before: i64,
}

/// The causes counted in days, read on how the day before ended: somebody of the house could work (an invalid cannot), and nobody has a paid job nor is on an explorer's journey, no money has come in for more than a month, somebody has
/// gone without a meal, the house has had nothing to drink, somebody is ill.
pub fn run_daily_departures(
    catalog: &PriceCatalog,
    world: &mut World,
    citizens: &mut Citizens,
    turn: i64,
    pace: &Pace,
    arrival: &mut impl FnMut(&str) -> Result<Citizen, PriceError>,
) -> Result<Vec<Leaver>, PriceError> {
    let mut signals: Signals = ["jobless", "noIncome", "hungry", "thirsty", "sick"].into_iter().map(|signal| (signal.to_owned(), BTreeMap::new())).collect();
    let invalid_after = catalog.health_figure("INVALIDITY_MONTHS")?;
    let mut houses = Vec::new();
    for id in house_ids(catalog, world)? {
        let house = world.buildings.get_mut(&id).expect("a house");
        let category = catalog.category_of(&house.kind)?.expect("a house");
        if category["outsideHealth"] == true {
            continue;
        }
        let residents = citizens.get(&id).map(Vec::as_slice).unwrap_or_default();
        let works = residents.iter().any(|citizen| citizen.workplace_id.is_some());
        let can_work = residents.iter().any(|citizen| !is_invalid(category, citizen, invalid_after));
        let gathers = pace.gathering_paid && house.free_time.as_ref().and_then(|doing| doing.get("forage")).is_some_and(|&hands| hands > 0);
        let jobless = seeking_work(category, house) > 0 && house.expedition.is_none() && !gathers && can_work && !works;
        house.jobless_since = jobless.then(|| house.jobless_since.unwrap_or(turn));
        let lived = house.inhabitants > 0;
        let no_income = if house.expedition.is_some() {
            // The city pays the explorer on his journey.
            house.income_on = Some(turn);
            0
        } else if lived && !house.wealthy {
            let since = house.lived_in_since.ok_or_else(|| error(format!("the house {id} is lived in and does not say since when")))?;
            (turn - house.income_on.unwrap_or(0).max(since) - pace.days_per_month).max(0)
        } else {
            0
        };
        let hungry = if lived { longest_hunger(house.meal_table.as_ref()) } else { 0 };
        let thirsty = if lived { house.meal_table.as_ref().map_or(0, |table| table.thirst) } else { 0 };
        let sick = i64::from(lived && (house.sick_count > 0 || !house.bedridden().is_empty()));
        let jobless = house.jobless_since.map_or(0, |since| turn - since);
        for (signal, count) in [("jobless", jobless), ("noIncome", no_income), ("hungry", hungry), ("thirsty", thirsty), ("sick", sick)] {
            signals.get_mut(signal).expect("given").insert(id.clone(), count);
        }
        houses.push(id);
    }
    judge(catalog, world, citizens, &houses, &Judgement { unit: "day", now: turn, turn, pace: Some(pace) }, &signals, arrival)
}

/// How long each rich household has been waiting for what it came for (`WatchWealthyHouses.js`): its house's level, then a noble trade. One that waits with its fortune spent waits no longer.
/// `money_of`: a household's account and savings, in centimes.
pub fn watch_wealthy(
    catalog: &PriceCatalog,
    world: &mut World,
    citizens: &Citizens,
    month_key: i64,
    money_of: impl Fn(&str) -> i64,
) -> Result<BTreeMap<String, i64>, PriceError> {
    let noble = noble_level(catalog)?;
    let floor = whole(catalog.figure("immigration", "WEALTHY_FLOOR")?, "WEALTHY_FLOOR")? * 100;
    let limit = whole(&catalog.departure_causes()?["disappointed"]["threshold"], "how long the rich wait")?;
    let mut months = BTreeMap::new();
    for (id, house) in world.buildings.iter_mut().filter(|(_, house)| house.wealthy) {
        let works = citizens.get(id).is_some_and(|residents| residents.iter().any(|citizen| citizen.workplace_id.is_some()));
        let stage = match house.level {
            _ if house.inhabitants == 0 => None,
            level if level < noble => Some("level"),
            _ => (!works).then_some("job"),
        };
        house.awaiting = stage.map(|stage| match house.awaiting.take() {
            Some(before) if before.stage == stage => before,
            _ => Awaiting { stage: stage.to_owned(), since: month_key },
        });
        if let Some(wait) = &house.awaiting {
            months.insert(id.clone(), if money_of(id) < floor { limit } else { month_key - wait.since });
        }
    }
    Ok(months)
}

/// The causes counted in months, once the month's accounts are closed. `signals` gives each signal's months of distress by house, `paid` the houses money came into that month.
pub fn run_monthly_departures(
    catalog: &PriceCatalog,
    world: &mut World,
    citizens: &mut Citizens,
    month_key: i64,
    turn: i64,
    signals: &Signals,
    paid: &BTreeSet<String>,
    arrival: &mut impl FnMut(&str) -> Result<Citizen, PriceError>,
) -> Result<Vec<Leaver>, PriceError> {
    let houses = house_ids(catalog, world)?;
    for id in houses.iter().filter(|id| paid.contains(*id)) {
        world.buildings.get_mut(id).expect("a house").income_on = Some(turn);
    }
    judge(catalog, world, citizens, &houses, &Judgement { unit: "month", now: month_key, turn, pace: None }, signals, arrival)
}

/// How long a house has been in the distress of a cause.
fn reading(signals: &Signals, cause_id: &str, cause: &Value, house: &str) -> Result<i64, PriceError> {
    let signal = cause["signal"].as_str().ok_or_else(|| error(format!("the cause \"{cause_id}\" reads no signal")))?;
    let readings = signals.get(signal).ok_or_else(|| error(format!("the signal \"{signal}\" of \"{cause_id}\" was not provided")))?;
    Ok(readings.get(house).copied().unwrap_or(0))
}

/// Judges the houses against each cause of the unit, in the order of their ids. Returns who left.
fn judge(
    catalog: &PriceCatalog,
    world: &mut World,
    citizens: &mut Citizens,
    houses: &[String],
    judgement: &Judgement,
    signals: &Signals,
    arrival: &mut impl FnMut(&str) -> Result<Citizen, PriceError>,
) -> Result<Vec<Leaver>, PriceError> {
    let now = judgement.now;
    let group = moves(catalog, "HOUSE_GROUP")?;
    let mut leavers = Vec::new();
    for id in houses {
        let house = world.buildings.get_mut(id).expect("a house");
        let before = house.inhabitants;
        let mut pop = before;
        let (mut left, mut why) = (0, None);
        // The distresses the house is in at once: those of the day, and those the last month left.
        let mut active = 0;
        for (cause_id, cause) in catalog.departure_causes()?.iter().filter(|(_, cause)| judgement.pace.is_some() && cause["accumulates"] == true) {
            let there = if cause["unit"] == judgement.unit {
                reading(signals, cause_id, cause, id)? >= whole(&cause["warnFrom"], "a warning delay")?
            } else {
                house.departures.contains_key(cause_id)
            };
            active += usize::from(there);
        }
        for (cause_id, cause) in catalog.departure_causes()? {
            if cause["unit"] != judgement.unit {
                continue;
            }
            match house.repopulation_bans.get_mut(cause_id) {
                Some(ban) if now < ban.until => ban.remaining = ban.until - now,
                Some(_) => {
                    house.repopulation_bans.remove(cause_id);
                }
                None => {}
            }
            let count = reading(signals, cause_id, cause, id)?;
            let crisis = house.departures.get(cause_id).cloned();
            if count < whole(&cause["warnFrom"], "a warning delay")? {
                // Over: a house that lost people to it is not repopulated at once; a mere warning leaves nothing.
                if crisis.is_some_and(|crisis| crisis.left > 0) {
                    let delay = whole(&cause["repopulationDelay"], "a repopulation delay")?;
                    let until = house.repopulation_bans.get(cause_id).map_or(0, |ban| ban.until).max(now + delay);
                    house.repopulation_bans.insert(cause_id.clone(), Ban { until, remaining: until - now });
                }
                house.departures.remove(cause_id);
                continue;
            }
            if crisis.as_ref().is_some_and(|crisis| crisis.settled_at == now) {
                continue;
            }
            // A house that is lost empties at once, whatever its size.
            let group = if cause["wholeHouse"] == true { pop } else { group };
            let threshold = if cause["threshold"].is_null() { None } else { Some(whole(&cause["threshold"], "a threshold")?) };
            let (extra, remaining) = match judgement.pace {
                Some(pace) => {
                    let relief = if cause_id == "jobless" && !house.wealthy { pace.benefit_percent } else { 0 };
                    let rate = distress_rate(catalog, active, relief)?;
                    let extra = strain_after(crisis.as_ref().map_or(0, |crisis| crisis.extra), count, rate);
                    (extra, threshold.map(|days| days_before_leaving(count, extra, days * pace.patience, rate)))
                }
                None => (0, threshold.map(|months| (months - count).max(0))),
            };
            let leaves = if remaining == Some(0) { group.min(pop) } else { 0 };
            let left_before = crisis.as_ref().map_or(0, |crisis| crisis.left);
            let of = match &crisis {
                Some(crisis) if left_before > 0 => crisis.of,
                _ => crisis.as_ref().map_or(0, |crisis| crisis.of).max(pop),
            };
            house.departures.insert(cause_id.clone(), Crisis { of, left: left_before + leaves, count, settled_at: now, extra, remaining });
            pop -= leaves;
            left += leaves;
            if leaves > 0 {
                why = Some(cause_id.clone());
            }
        }
        if left > 0 {
            set_population(house, citizens, id, pop, arrival)?;
            // The month's judgement may follow the day's on the same turn: both groups left that day.
            let (mut count, mut causes) = match house.moved_out.take() {
                Some(last) if last.turn == judgement.turn => (last.count, last.causes),
                _ => (0, Vec::new()),
            };
            count += left;
            causes.extend(house.departures.keys().cloned());
            causes.sort();
            causes.dedup();
            house.moved_out = Some(Move { turn: judgement.turn, count, cause: why, causes });
            // Those who stay have their own time to find a job or an income.
            if judgement.unit == "day" {
                house.income_on = Some(judgement.turn);
                if house.jobless_since.is_some() {
                    house.jobless_since = (pop > 0).then_some(judgement.turn);
                }
            }
            leavers.push(Leaver { house_id: id.clone(), left, before });
        }
    }
    Ok(leavers)
}
