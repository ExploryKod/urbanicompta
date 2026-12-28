//! The daily meal of the houses: what their people gather, the meal they eat, what hunger leaves of their work (`HouseMealPolicy.js`, `FeedHouses.js`).

use std::cmp::Reverse;
use std::collections::BTreeMap;

use serde_json::Value;

use crate::employment::StaffingRule;
use crate::founders::{explorers_among_founders, foragers_among_founders};
use crate::links::{entries, goods};
use crate::people::Citizens;
use crate::price::{PriceCatalog, PriceError};
use crate::serving::{self, Circuits, Lots};
use crate::world::{Building, Drank, MealTable, Outcome, Portions, Stock, World, amount_of, distance, take};

/// The figures of `MealCatalog.js`.
pub(crate) struct HungerFigures<'a> {
    portions_per_meal: i64,
    forager_daily: i64,
    foraging_min_work: i64,
    range: i64,
    days_ahead: i64,
    starvation_days: i64,
    days_a_meal_erases: i64,
    days_a_drink_erases: i64,
    /// The meals missed are read over this many days (`hunger_stages`), one bit a day.
    window_days: i64,
    hunger_stages: &'a [Value],
    thirst_stages: &'a [Value],
    /// How many people a forager brings raw water for, from how far, and what the foods give to drink.
    people_per_forager: i64,
    water_range: i64,
    juice: &'a Value,
}

impl<'a> HungerFigures<'a> {
    pub(crate) fn of(catalog: &'a PriceCatalog) -> Result<Self, PriceError> {
        let whole = |name: &str| {
            catalog.figure("meals", name)?.as_i64().ok_or_else(|| PriceError::new(format!("meals.{name} is no whole number")))
        };
        let stages = |name: &str| catalog.figure("meals", name)?.as_array().ok_or_else(|| PriceError::new(format!("meals.{name} is no list")));
        let water = catalog.figure("meals", "DRINKING")?;
        let drinking = |name: &str| water[name].as_i64().ok_or_else(|| PriceError::new(format!("meals.DRINKING.{name} is no whole number")));
        Ok(Self {
            portions_per_meal: whole("PORTIONS_PER_MEAL")?,
            forager_daily: whole("FORAGER_DAILY_PORTIONS")?,
            foraging_min_work: whole("FORAGING_MIN_WORK_PERCENT")?,
            range: whole("FORAGING_RANGE")?,
            days_ahead: whole("FORAGING_DAYS_AHEAD")?,
            starvation_days: whole("STARVATION_DAYS")?,
            days_a_meal_erases: whole("DAYS_A_MEAL_ERASES")?,
            days_a_drink_erases: whole("DAYS_A_DRINK_ERASES")?,
            window_days: whole("HUNGER_WINDOW_DAYS")?,
            hunger_stages: stages("HUNGER_STAGES")?,
            thirst_stages: stages("THIRST_STAGES")?,
            people_per_forager: drinking("peoplePerForager")?,
            water_range: drinking("range")?,
            juice: catalog.figure("meals", "JUICE_PERCENT")?,
        })
    }

    /// How hungry someone is, from the meals he missed over the last days: what is left of his work, and whether he does not eat enough.
    fn hunger(&self, missed: i64) -> Result<(i64, bool), PriceError> {
        let stage = last_reached(self.hunger_stages, "fromMissed", i64::from(missed.count_ones()))?;
        let unfed = stage["unfed"].as_bool().ok_or_else(|| PriceError::new("a stage of hunger does not say who is unfed".to_owned()))?;
        Ok((work_at(stage)?, unfed))
    }

    /// What hunger and thirst leave of the work of one person, the worse of the two (`strengthOf`).
    pub(crate) fn strength(&self, table: Option<&MealTable>, id: &str) -> Result<i64, PriceError> {
        let Some(table) = table else { return Ok(100) };
        Ok(work_at(last_reached(self.thirst_stages, "fromDays", table.thirst)?)?.min(self.hunger(missed_by(table, id))?.0))
    }

    fn work_percent(&self, table: Option<&MealTable>) -> Result<i64, PriceError> {
        let Some(table) = table.filter(|table| !table.hunger.is_empty()) else { return Ok(100) };
        let mut sum = 0;
        for id in table.hunger.keys() {
            sum += self.hunger(missed_by(table, id))?.0;
        }
        Ok(work_at(last_reached(self.thirst_stages, "fromDays", table.thirst)?)?.min(sum / table.hunger.len() as i64))
    }

    /// What a house drinks in a day (`drinkOfDay`), and its days without enough to drink after it.
    fn drink(&self, day: &Meals, eaten: &Portions, thirst: i64) -> (Drank, i64) {
        let need = day.people.len() as i64 * 100;
        let clean = if day.clean_water { need } else { 0 };
        let raw = if day.raw_water_in_reach { (need - clean).min(day.foragers * self.people_per_forager * 100) } else { 0 };
        let juicy: i64 = eaten.iter().map(|(kind, portions)| portions * self.juice[kind].as_i64().unwrap_or(0)).sum();
        let juice = (need - clean - raw).min(juicy / self.portions_per_meal);
        let drunk = clean + raw + juice;
        let after = if drunk >= need {
            (thirst - self.days_a_drink_erases).max(0)
        } else if 2 * drunk >= need {
            thirst
        } else {
            (thirst + 1).min(self.starvation_days)
        };
        (Drank { clean, raw, juice }, after)
    }
}

/// The last stage reached of a list, by the field that says where each begins.
fn last_reached<'a>(stages: &'a [Value], from: &str, count: i64) -> Result<&'a Value, PriceError> {
    stages.iter().rfind(|stage| stage[from].as_i64().is_some_and(|start| count >= start)).ok_or_else(|| PriceError::new(format!("no stage with a {from} for {count}")))
}

fn work_at(stage: &Value) -> Result<i64, PriceError> {
    stage["workPercent"].as_i64().ok_or_else(|| PriceError::new("a stage of hunger or thirst has no workPercent".to_owned()))
}

/// The meals someone missed over the last days, a bit a day: none before his first day in the house.
fn missed_by(table: &MealTable, id: &str) -> i64 {
    table.missed.get(id).copied().unwrap_or(0)
}

/// What the hunger and the thirst of a house, the worse of the two, leave of its people's work, on average and in percent.
pub fn work_percent(catalog: &PriceCatalog, table: Option<&MealTable>) -> Result<i64, PriceError> {
    HungerFigures::of(catalog)?.work_percent(table)
}

/// How many hands a paid crew lacks one day because its people are too weak (`handsLost`): over the days, exactly the share of their work that is lost.
pub(crate) fn hands_lost(lost: i64, day: i64) -> i64 {
    (day + 1) * lost / 100 - day * lost / 100
}

/// The days without a meal of the hungriest of a house.
pub fn longest_hunger(table: Option<&MealTable>) -> i64 {
    table.and_then(|table| table.hunger.values().max().copied()).unwrap_or(0)
}

/// Baskets of a kind of food.
type Baskets<'a> = (&'a str, i64);

/// What a day of a house is given.
struct Meals<'a> {
    /// In reach and in season, in the order they are gathered.
    wild: &'a [Baskets<'a>],
    /// In the house, in the catalog's order.
    market: &'a [Baskets<'a>],
    /// How many days each wild food keeps.
    keeps: &'a BTreeMap<String, usize>,
    foragers: i64,
    /// The portions an explorer's bag still waits for: gathered on top of their own meals, and set aside from them.
    provisions: i64,
    /// A basket feeds one person for a month: the days of a month.
    meals_per_basket: i64,
    turn: i64,
    can_die: bool,
    /// Whether the water of a tank reached the house for all its people, and whether there is raw water to fetch around it.
    clean_water: bool,
    raw_water_in_reach: bool,
    /// In their house's order.
    people: &'a [String],
}

type Fresh = BTreeMap<String, Vec<i64>>;

fn portions_in(food: &Portions) -> i64 {
    food.values().sum()
}

fn fresh_held(fresh: &Fresh) -> i64 {
    fresh.values().flatten().sum()
}

fn add(food: &mut Portions, kind: &str, portions: i64) {
    *food.entry(kind.to_owned()).or_default() += portions;
}

fn keeps_of(keeps: &BTreeMap<String, usize>, kind: &str) -> Result<usize, PriceError> {
    keeps.get(kind).copied().ok_or_else(|| PriceError::new(format!("\"{kind}\" is no wild food: how long it keeps is not known")))
}

/// What goes bad first, then what the house holds the most of (it holds a meal at least).
fn eat_meal(fresh: &mut Fresh, reserve: &mut Portions, eaten: &mut Portions, meal: i64) {
    let mut left = meal;
    while left > 0 {
        let mut best: Option<(usize, String, usize)> = None;
        for (kind, batches) in fresh.iter() {
            for (age, portions) in batches.iter().enumerate() {
                // The batches are as many as the days it keeps.
                let days_left = batches.len() - age;
                if *portions > 0 && best.as_ref().is_none_or(|(least, ..)| days_left < *least) {
                    best = Some((days_left, kind.clone(), age));
                }
            }
        }
        let (kind, held) = match best {
            Some((_, kind, age)) => {
                let batch = &mut fresh.get_mut(&kind).expect("a food there is")[age];
                (kind, batch)
            }
            None => {
                let (kind, held) = reserve.iter_mut().max_by_key(|(kind, held)| (**held, Reverse((*kind).clone()))).expect("a house that holds a meal");
                (kind.clone(), held)
            }
        };
        let portions = left.min(*held);
        *held -= portions;
        add(eaten, &kind, portions);
        left -= portions;
    }
}

/// Opens the basket of the market food it has not eaten for the longest, the first of the catalog among equals; false when there is none left.
fn open_basket(market: &[Baskets], opened: &mut Portions, reserve: &mut Portions, last_eaten: &mut BTreeMap<String, i64>, basket: i64, turn: i64) -> bool {
    let closed = market.iter().filter(|(kind, held)| *held > opened.get(*kind).copied().unwrap_or(0));
    let Some((kind, _)) = closed.min_by_key(|(kind, _)| last_eaten.get(*kind).copied().unwrap_or(-1)) else { return false };
    add(opened, kind, 1);
    add(reserve, kind, basket);
    last_eaten.insert((*kind).to_owned(), turn);
    true
}

/// What is left of the lots of a house once it has opened these baskets, and the circuit each basket came by. Read before its stocks are written.
fn lots_after(catalog: &PriceCatalog, house: &Building, opened: &Portions) -> Result<(BTreeMap<String, Lots>, BTreeMap<String, Circuits>), PriceError> {
    let (mut lots, mut circuits) = (house.lots.clone(), BTreeMap::new());
    for (good, baskets) in opened {
        let mut held = serving::lots_of(house, good);
        let takes = serving::draw_from(&held, *baskets)?;
        serving::take_from(&mut held, &takes);
        lots.insert(good.clone(), held);
        circuits.insert(good.clone(), serving::circuits_of(&takes, catalog.has_role(&house.kind, "producer", good)?));
    }
    Ok((lots, circuits))
}

/// What a house is once it has filled an explorer's bag: the meals that went, and its own fields then.
#[derive(Debug, Clone, PartialEq)]
pub struct Packed {
    pub meals: i64,
    pub table: MealTable,
    pub stocks: Stock,
    pub lots: BTreeMap<String, Lots>,
}

/// What a house that has eaten puts in its explorer's bag, `meals` at most (`FeedHouses.provisionsOf`); none when it has no meal left.
pub fn pack_provisions(catalog: &PriceCatalog, house: &Building, meals: i64, days_per_month: i64, turn: i64) -> Result<Option<Packed>, PriceError> {
    let meal = HungerFigures::of(catalog)?.portions_per_meal;
    let need = entries(catalog, &house.kind, "consumer")?.into_iter().find(|need| need["mealByMeal"] == true);
    let need = need.ok_or_else(|| PriceError::new(format!("a \"{}\" has no table: nobody can take provisions from it", house.kind)))?;
    let categories = goods(need);
    let market: Vec<Baskets> = categories.iter().map(|good| (*good, amount_of(&house.stocks, good))).collect();
    let mut table = house.meal_table.clone().unwrap_or_default();
    let (mut opened, mut packed) = (Portions::new(), Portions::new());
    let mut count = 0;
    while count < meals {
        if fresh_held(&table.fresh) + portions_in(&table.reserve) < meal {
            open_basket(&market, &mut opened, &mut table.reserve, &mut table.last_eaten, days_per_month * meal, turn);
        }
        if fresh_held(&table.fresh) + portions_in(&table.reserve) < meal {
            break;
        }
        eat_meal(&mut table.fresh, &mut table.reserve, &mut packed, meal);
        count += 1;
    }
    if count == 0 {
        return Ok(None);
    }
    table.reserve.retain(|_, portions| *portions > 0);
    table.fresh.retain(|_, batches| batches.iter().any(|portions| *portions > 0));
    let total_key = need["totalKey"].as_str().ok_or_else(|| PriceError::new("the diet of a house names no totalKey".to_owned()))?;
    let mut stocks = house.stocks.clone();
    for (good, baskets) in &opened {
        take(&mut stocks, good, *baskets, &categories, total_key);
    }
    let (lots, _) = lots_after(catalog, house, &opened)?;
    Ok(Some(Packed { meals: count, table, stocks, lots }))
}

fn immigration_figure(catalog: &PriceCatalog, name: &str) -> Result<i64, PriceError> {
    catalog.figure("immigration", name)?.as_i64().ok_or_else(|| PriceError::new(format!("immigration.{name} is no whole number")))
}

/// The foragers bring food back, then each eats a meal, the hungriest first; a meal is left on the table for an explorer's bag while everybody eats enough. Returns their table, the baskets taken from nature and those opened, by good.
fn meal_day(figures: &HungerFigures, table: Option<&MealTable>, day: &Meals) -> Result<(MealTable, i64, Portions), PriceError> {
    let before = table.cloned().unwrap_or_default();
    let (mut reserve, mut on_the_way, mut last_eaten) = (before.reserve, before.on_the_way, before.last_eaten);
    let (mut brought, mut eaten) = (Portions::new(), Portions::new());
    let meal = figures.portions_per_meal;
    let basket = day.meals_per_basket * meal;
    // A night has passed.
    let mut fresh = Fresh::new();
    for (kind, batches) in before.fresh {
        let mut aged = vec![0];
        aged.extend(batches);
        aged.truncate(keeps_of(day.keeps, &kind)?);
        fresh.insert(kind, aged);
    }

    let able = figures.forager_daily * day.foragers * figures.foraging_min_work.max(figures.work_percent(table)?) / 100;
    let mut wanted = able.min((figures.days_ahead * meal * day.people.len() as i64 + day.provisions - fresh_held(&fresh)).max(0));
    let mut bring = |kind: &str, on_the_way: &mut Portions, wanted: &mut i64| -> Result<(), PriceError> {
        let held = on_the_way.get_mut(kind).expect("a food on the way");
        let portions = (*wanted).min(*held);
        *held -= portions;
        *wanted -= portions;
        add(&mut brought, kind, portions);
        let days = keeps_of(day.keeps, kind)?;
        fresh.entry(kind.to_owned()).or_insert_with(|| vec![0; days])[0] += portions;
        Ok(())
    };
    for kind in on_the_way.keys().cloned().collect::<Vec<_>>() {
        bring(&kind, &mut on_the_way, &mut wanted)?;
    }
    let mut gathered = 0;
    for (kind, held) in day.wild {
        for _ in 0..*held {
            if wanted == 0 {
                break;
            }
            gathered += 1;
            add(&mut on_the_way, kind, basket);
            bring(kind, &mut on_the_way, &mut wanted)?;
        }
    }

    let mut opened = Portions::new();
    // Someone who has just arrived has missed no meal.
    let days: Vec<i64> = day.people.iter().map(|id| before.hunger.get(id).copied().unwrap_or(0)).collect();
    let missed_before: Vec<i64> = day.people.iter().map(|id| before.missed.get(id).copied().unwrap_or(0)).collect();
    let mut set_aside = if day.provisions > 0 { meal } else { 0 };
    for missed in &missed_before {
        if figures.hunger(*missed)?.1 {
            set_aside = 0;
        }
    }
    let on_the_table = meal + set_aside;
    let mut order: Vec<usize> = (0..days.len()).collect();
    order.sort_by_key(|&at| (Reverse(missed_before[at].count_ones()), Reverse(days[at]), at));
    let (mut hunger, mut missed) = (BTreeMap::new(), BTreeMap::new());
    for at in order {
        let mut ate = false;
        let next = if day.can_die && days[at] >= figures.starvation_days {
            days[at]
        } else {
            while fresh_held(&fresh) + portions_in(&reserve) < on_the_table && open_basket(day.market, &mut opened, &mut reserve, &mut last_eaten, basket, day.turn) {}
            if fresh_held(&fresh) + portions_in(&reserve) >= on_the_table {
                eat_meal(&mut fresh, &mut reserve, &mut eaten, meal);
                ate = true;
                (days[at] - figures.days_a_meal_erases).max(0)
            } else {
                (days[at] + 1).min(figures.starvation_days)
            }
        };
        hunger.insert(day.people[at].clone(), next);
        missed.insert(day.people[at].clone(), (missed_before[at] * 2 + i64::from(!ate)) & ((1 << figures.window_days) - 1));
    }
    for kind in eaten.keys() {
        last_eaten.insert(kind.clone(), day.turn);
    }
    for food in [&mut reserve, &mut on_the_way, &mut brought, &mut eaten] {
        food.retain(|_, portions| *portions > 0);
    }
    fresh.retain(|_, batches| batches.iter().any(|portions| *portions > 0));
    let (drank, thirst) = figures.drink(day, &eaten, before.thirst);
    Ok((MealTable { fresh, reserve, on_the_way, brought, eaten, last_eaten, missed, hunger, drank, thirst }, gathered, opened))
}

/// What the row of a house says of the water its tank gives it (the `outcomeField` of that need).
const WATER_OUTCOME: &str = "lastWaterConsumption";

/// What a day is fed under.
pub struct MealsDay<'a> {
    /// The founders' plan: who gathers among them.
    pub plan: &'a [StaffingRule],
    /// The calendar's id of the season (`WildFoodCatalog.js` names it so).
    pub season: &'a str,
    pub month_number: i64,
    pub turn: i64,
    pub days_per_month: i64,
    /// Whether hunger kills the founders; the others leave before.
    pub can_die: bool,
}

/// The people of a house who gather: the founders at that post, the citizens who do it of their free time.
fn foragers_of(catalog: &PriceCatalog, world: &World, house: &Building, plan: &[StaffingRule], founders: bool) -> Result<i64, PriceError> {
    if founders {
        return foragers_among_founders(catalog, world, plan);
    }
    Ok(house.free_time.as_ref().and_then(|doing| doing.get("forage")).copied().unwrap_or(0))
}

/// The people of a settlers' house asked to go and look for newcomers, those already away left out.
pub(crate) fn exploring(house: &Building) -> i64 {
    house.free_time.as_ref().and_then(|doing| doing.get("explore")).copied().unwrap_or(0)
}

/// Every house gathers around it and eats a meal, one after the other in the order of their ids: what one took is gone for the next.
pub fn feed_houses(catalog: &PriceCatalog, world: &mut World, citizens: &Citizens, day: &MealsDay) -> Result<(), PriceError> {
    let figures = HungerFigures::of(catalog)?;
    let meals_per_group = immigration_figure(catalog, "EXPEDITION_MEALS_PER_GROUP")?;
    let mut keeps = BTreeMap::new();
    let mut in_season = Vec::new();
    let foods = catalog.figure("wildFoods", "WILD_FOODS")?;
    for (kind, food) in foods.as_object().ok_or_else(|| PriceError::new("the wild foods are no table".to_owned()))? {
        let days = food["keepsDays"].as_u64().ok_or_else(|| PriceError::new(format!("\"{kind}\" does not say how long it keeps")))?;
        keeps.insert(kind.clone(), days as usize);
        let seasons = food["gatheredIn"].as_array().ok_or_else(|| PriceError::new(format!("\"{kind}\" says no season to gather it in")))?;
        if seasons.iter().any(|season| season == day.season) {
            in_season.push(kind.as_str());
        }
    }
    let mut nature = Vec::new();
    for (id, piece) in &world.buildings {
        for kind in &in_season {
            if amount_of(&piece.stocks, kind) > 0 && catalog.holds_deposit(&piece.kind, kind)? {
                nature.push((id.clone(), *kind));
            }
        }
    }

    let raw_water = catalog.figure("meals", "RAW_WATER_TYPE")?.as_str().ok_or_else(|| PriceError::new("the raw water of the map has no type".to_owned()))?;
    let waters: Vec<Building> = world.buildings.values().filter(|building| building.kind == raw_water).cloned().collect();

    for house_id in world.buildings.keys().cloned().collect::<Vec<_>>() {
        let house = &world.buildings[&house_id];
        let Some(need) = entries(catalog, &house.kind, "consumer")?.into_iter().find(|need| need["mealByMeal"] == true) else { continue };
        // The explorer on his journey eats what he took along.
        let traveller = house.expedition.as_ref().map(|trip| trip.citizen_id.as_str());
        let people: Vec<String> =
            citizens.get(&house_id).into_iter().flatten().map(|citizen| citizen.id.clone()).filter(|id| Some(id.as_str()) != traveller).collect();
        if people.is_empty() && house.meal_table.is_none() {
            continue;
        }
        let founders = catalog.category_of(&house.kind)?.is_some_and(|category| category["outsideHealth"] == true);
        let foragers = foragers_of(catalog, world, house, day.plan, founders)?.min((people.len() - house.bedridden().iter().filter(|sick| people.contains(sick)).count()) as i64);
        let about_to_leave = traveller.is_none() && if founders { explorers_among_founders(catalog, world, day.plan)? > 0 } else { exploring(house) > 0 };
        let provisions = if about_to_leave { house.bag().lacking(meals_per_group) * figures.portions_per_meal } else { 0 };
        let mut sources = Vec::new();
        if foragers > 0 {
            for (id, kind) in &nature {
                let piece = &world.buildings[id];
                let (away, held) = (distance(house, piece), amount_of(&piece.stocks, kind));
                if away <= figures.range && held > 0 {
                    sources.push((away, piece.y, piece.x, id.clone(), *kind, held));
                }
            }
            sources.sort();
        }
        let categories = goods(need);
        let meals = Meals {
            wild: &sources.iter().map(|source| (source.4, source.5)).collect::<Vec<_>>(),
            market: &categories.iter().map(|good| (*good, amount_of(&house.stocks, good))).collect::<Vec<_>>(),
            keeps: &keeps,
            foragers,
            provisions,
            meals_per_basket: day.days_per_month,
            turn: day.turn,
            can_die: founders && day.can_die,
            clean_water: house.outcomes.get(WATER_OUTCOME).is_some_and(|water| water.month == day.month_number && water.total_unfed == 0),
            raw_water_in_reach: foragers > 0 && waters.iter().any(|piece| distance(house, piece) <= figures.water_range),
            people: &people,
        };
        let (table, mut gathered, opened) = meal_day(&figures, house.meal_table.as_ref(), &meals)?;

        for (.., id, kind, held) in sources {
            let taken = gathered.min(held);
            if taken == 0 {
                break;
            }
            *world.buildings.get_mut(&id).expect("a piece in reach").stocks.entry(kind.to_owned()).or_default() -= taken;
            gathered -= taken;
        }

        let total_key = need["totalKey"].as_str().ok_or_else(|| PriceError::new("the diet of a house names no totalKey".to_owned()))?;
        let field = need["outcomeField"].as_str().ok_or_else(|| PriceError::new("the diet of a house names no outcomeField".to_owned()))?;
        let house = world.buildings.get_mut(&house_id).expect("a house");
        let (lots, circuits) = lots_after(catalog, house, &opened)?;
        house.lots = lots;
        // The baskets opened since the month began, and the circuits they came by.
        let (mut taken_by_category, mut taken_by_circuit) = house
            .outcomes
            .get(field)
            .filter(|before| before.month == day.month_number)
            .map(|before| (before.taken_by_category.clone(), before.taken_by_circuit.clone()))
            .unwrap_or_default();
        for (good, units) in circuits {
            let taken = taken_by_circuit.entry(good).or_default();
            for (circuit, baskets) in units {
                *taken.entry(circuit).or_default() += baskets;
            }
        }
        for (good, baskets) in &opened {
            take(&mut house.stocks, good, *baskets, &categories, total_key);
            *taken_by_category.entry(good.clone()).or_default() += baskets;
        }
        // The variety is that of a month's days.
        let eaten_lately = |good: &str| table.last_eaten.get(good).is_some_and(|turn| *turn > day.turn - day.days_per_month);
        let categories_taken = categories.iter().filter(|good| eaten_lately(good)).map(|good| (*good).to_owned()).collect();
        let mut total_unfed = 0;
        for id in table.hunger.keys() {
            total_unfed += i64::from(figures.hunger(missed_by(&table, id))?.1);
        }
        let count = table.hunger.len() as i64;
        let outcome = Outcome { month: day.month_number, demand: count as f64, taken: count - total_unfed, total_unfed, categories_taken, taken_by_category, taken_by_circuit };
        house.outcomes.insert(field.to_owned(), outcome);
        house.meal_table = Some(table);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn food(held: &[(&str, i64)]) -> Portions {
        held.iter().map(|(kind, portions)| ((*kind).to_owned(), *portions)).collect()
    }

    #[test]
    fn a_house_eats_what_goes_bad_first_and_the_hungriest_eats_first() {
        let hunger_stages = serde_json::json!([{ "fromMissed": 0, "workPercent": 100, "unfed": false }, { "fromMissed": 2, "workPercent": 90, "unfed": false }, { "fromMissed": 5, "workPercent": 60, "unfed": true }]);
        let thirst_stages = serde_json::json!([{ "fromDays": 0, "workPercent": 100 }, { "fromDays": 3, "workPercent": 50 }]);
        let juice = serde_json::json!({ "berries": 50 });
        let figures = HungerFigures {
            portions_per_meal: 100,
            forager_daily: 150,
            foraging_min_work: 75,
            range: 12,
            days_ahead: 2,
            starvation_days: 30,
            days_a_meal_erases: 2,
            days_a_drink_erases: 3,
            window_days: 10,
            hunger_stages: hunger_stages.as_array().expect("stages"),
            thirst_stages: thirst_stages.as_array().expect("stages"),
            people_per_forager: 6,
            water_range: 22,
            juice: &juice,
        };
        let people = ["a", "b", "c"].map(str::to_owned);
        let keeps = BTreeMap::from([("fish".to_owned(), 2), ("game".to_owned(), 4), ("berries".to_owned(), 2)]);
        let day = |foragers, wild: &'static [Baskets<'static>], market: &'static [Baskets<'static>]| Meals {
            wild, market, keeps: &keeps, foragers, provisions: 0, meals_per_basket: 5, turn: 40, can_die: true, clean_water: false, raw_water_in_reach: true, people: &people,
        };
        // Whoever went without for some days missed the meals of the last ones.
        let table = |hunger: [i64; 3]| MealTable {
            missed: people.iter().cloned().zip(hunger.map(|days| (1 << days.min(10)) - 1)).collect(),
            hunger: people.iter().cloned().zip(hunger).collect(),
            ..MealTable::default()
        };
        let hunger = |table: &MealTable| table.hunger.values().copied().collect::<Vec<_>>();
        let played = |table: Option<&MealTable>, day: &Meals| meal_day(&figures, table, day).expect("a day");

        // The same cases as tests/shared/population/houseMeals.test.js.
        let (fed, gathered, _) = played(None, &day(3, &[("fish", 9)], &[]));
        assert_eq!((&fed.brought, &fed.eaten, &fed.fresh["fish"], &fed.on_the_way, gathered), (&food(&[("fish", 450)]), &food(&[("fish", 300)]), &vec![150, 0], &food(&[("fish", 50)]), 1));
        let old = MealTable { fresh: Fresh::from([("fish".to_owned(), vec![100, 80]), ("game".to_owned(), vec![0, 250, 0, 0])]), ..MealTable::default() };
        let (next, ..) = played(Some(&old), &day(0, &[], &[]));
        assert_eq!((next.eaten, next.fresh), (food(&[("fish", 100), ("game", 200)]), Fresh::from([("game".to_owned(), vec![0, 0, 50, 0])])));
        let (starving, ..) = played(Some(&table([15, 16, 20])), &day(1, &[("fish", 9)], &[]));
        assert_eq!((portions_in(&starving.brought), hunger(&starving)), (112, vec![16, 17, 18]));
        let wheat_first = MealTable { last_eaten: BTreeMap::from([("wheat".to_owned(), 39)]), ..table([3, 0, 0]) };
        let (at_market, _, opened) = played(Some(&wheat_first), &day(0, &[], &[("wheat", 1), ("carrot", 1)]));
        assert_eq!((opened, &at_market.reserve, hunger(&at_market)), (food(&[("carrot", 1)]), &food(&[("carrot", 200)]), vec![1, 0, 0]));
        let (dying, ..) = played(Some(&table([29, 30, 4])), &day(0, &[], &[]));
        assert_eq!(hunger(&dying), [30, 30, 5]);
        // A meal is left for the explorer's bag, but never out of the mouth of somebody who does not eat enough.
        let packing = |held: &MealTable| {
            let (after, ..) = played(Some(held), &Meals { provisions: 200, ..day(2, &[("fish", 9)], &[]) });
            (fresh_held(&after.fresh), after.missed.values().copied().collect::<Vec<_>>())
        };
        assert_eq!(packing(&table([0, 0, 0])), (100, vec![0, 0, 1]));
        assert_eq!(packing(&table([5, 0, 0])).1, [62, 0, 1]);

        let thirsty = MealTable { thirst: 4, ..table([0, 0, 0]) };
        let drinks = |foragers, clean_water, raw_water_in_reach, held: &MealTable| {
            let (after, ..) = played(Some(held), &Meals { clean_water, raw_water_in_reach, ..day(foragers, &[], &[]) });
            ((after.drank.clean, after.drank.raw, after.drank.juice), after.thirst)
        };
        assert_eq!(drinks(0, true, false, &thirsty), ((300, 0, 0), 1));
        assert_eq!(drinks(1, false, true, &thirsty), ((0, 300, 0), 1));
        assert_eq!(drinks(2, false, false, &thirsty), ((0, 0, 0), 5));
        let berries = MealTable { fresh: Fresh::from([("berries".to_owned(), vec![300])]), ..thirsty.clone() };
        assert_eq!(drinks(0, false, false, &berries), ((0, 0, 150), 4));
    }
}
