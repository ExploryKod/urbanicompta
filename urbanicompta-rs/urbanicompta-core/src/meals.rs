//! The daily meal of the houses: what their people gather, the meal they eat, what hunger leaves of their work (`HouseMealPolicy.js`, `FeedHouses.js`).

use std::cmp::Reverse;
use std::collections::BTreeMap;

use serde_json::Value;

use crate::distribute::{demand_of, wood_percent};
use crate::employment::StaffingRule;
use crate::founders::{explorers_among_founders, foragers_among_founders, wood_gatherers_among_founders};
use crate::links::{entries, goods};
use crate::losses::{EXPIRED, NO_ROOM, Waste};
use crate::people::Citizens;
use crate::price::{PriceCatalog, PriceError};
use crate::serving::{self, Circuits, Lots};
use crate::stock_places::gathered_room_in_house;
use crate::wild_reserve::{wild_reserve_capacity, wild_reserve_of};
use crate::world::{Building, Drank, Fire, Fresh, MealTable, Outcome, Portions, Stock, World, amount_of, distance, take};

/// The figures of `MealCatalog.js`.
pub(crate) struct HungerFigures<'a> {
    portions_per_meal: i64,
    foraging_min_work: i64,
    range: i64,
    days_ahead: i64,
    starvation_days: i64,
    days_a_meal_erases: i64,
    days_a_drink_erases: i64,
    days_a_fire_erases: i64,
    /// How many people the wood a gatherer brings back keeps warm.
    warmed_by_gatherer: i64,
    /// The meals missed are read over this many days (`hunger_stages`), one bit a day.
    window_days: i64,
    hunger_stages: &'a [Value],
    thirst_stages: &'a [Value],
    /// What the foods give to drink.
    juice: &'a Value,
}

impl<'a> HungerFigures<'a> {
    pub(crate) fn of(catalog: &'a PriceCatalog) -> Result<Self, PriceError> {
        let whole = |name: &str| {
            catalog.figure("meals", name)?.as_i64().ok_or_else(|| PriceError::new(format!("meals.{name} is no whole number")))
        };
        let stages = |name: &str| catalog.figure("meals", name)?.as_array().ok_or_else(|| PriceError::new(format!("meals.{name} is no list")));
        Ok(Self {
            portions_per_meal: whole("PORTIONS_PER_MEAL")?,
            foraging_min_work: whole("FORAGING_MIN_WORK_PERCENT")?,
            range: whole("FORAGING_RANGE")?,
            days_ahead: whole("FORAGING_DAYS_AHEAD")?,
            starvation_days: whole("STARVATION_DAYS")?,
            days_a_meal_erases: whole("DAYS_A_MEAL_ERASES")?,
            days_a_drink_erases: whole("DAYS_A_DRINK_ERASES")?,
            days_a_fire_erases: whole("DAYS_A_FIRE_ERASES")?,
            warmed_by_gatherer: whole("PEOPLE_WARMED_BY_A_WOOD_GATHERER")?,
            window_days: whole("HUNGER_WINDOW_DAYS")?,
            hunger_stages: stages("HUNGER_STAGES")?,
            thirst_stages: stages("THIRST_STAGES")?,
            juice: catalog.figure("meals", "JUICE_PERCENT")?,
        })
    }

    /// How hungry someone is, from the meals he missed over the last days: what is left of his work, and whether he does not eat enough.
    fn hunger(&self, missed: i64) -> Result<(i64, bool), PriceError> {
        let stage = last_reached(self.hunger_stages, "fromMissed", i64::from(missed.count_ones()))?;
        let unfed = stage["unfed"].as_bool().ok_or_else(|| PriceError::new("a stage of hunger does not say who is unfed".to_owned()))?;
        Ok((work_at(stage)?, unfed))
    }

    /// What is left of the work of one person, in percent: the worst of his hunger, his house's thirst and the cold he caught (`strengthOf`).
    pub(crate) fn strength(&self, house: &Building, id: &str) -> Result<i64, PriceError> {
        let fit = house.work_when_ailing(id);
        let Some(table) = &house.meal_table else { return Ok(fit) };
        Ok(fit.min(work_at(last_reached(self.thirst_stages, "fromDays", table.thirst)?)?).min(self.hunger(missed_by(table, id))?.0))
    }

    /// Whether somebody in the house does not eat enough.
    fn somebody_unfed(&self, table: Option<&MealTable>) -> Result<bool, PriceError> {
        let Some(table) = table else { return Ok(false) };
        for id in table.hunger.keys() {
            if self.hunger(missed_by(table, id))?.1 {
                return Ok(true);
            }
        }
        Ok(false)
    }

    fn work_percent(&self, house: Option<&Building>) -> Result<i64, PriceError> {
        let Some((house, table)) = house.and_then(|house| Some((house, house.meal_table.as_ref().filter(|table| !table.hunger.is_empty())?))) else { return Ok(100) };
        let mut sum = 0;
        // Who fights a fire is counted out, not weak.
        let there: Vec<&String> = table.hunger.keys().filter(|id| !house.at_fire.contains(id)).collect();
        if there.is_empty() {
            return Ok(100);
        }
        for id in &there {
            sum += house.work_when_ailing(id).min(self.hunger(missed_by(table, id))?.0);
        }
        Ok(work_at(last_reached(self.thirst_stages, "fromDays", table.thirst)?)?.min(sum / there.len() as i64))
    }

    /// What a house drinks in a day (`drinkOfDay`): the filtered water it keeps, as far as it goes, then raw water, which its fire boils as far as the wood goes. `fire`: once the day's wood is
    /// brought back.
    fn drink(&self, day: &Meals, eaten: &Portions, thirst: i64, tap: i64, fire: Fire) -> Drink {
        let people = day.people.len() as i64;
        let need = people * DAY_OF_DRINK;
        let Filtered { held, per_unit } = day.filtered;
        let Wood { per_log, per_person, heats, .. } = day.wood;
        let clean = need.min(tap + held * per_unit);
        let opened = ((clean - tap).max(0) + per_unit - 1) / per_unit;
        let to_boil = if day.raw_water { need - clean } else { 0 };
        let asked = (if heats { people } else { (to_boil + DAY_OF_DRINK - 1) / DAY_OF_DRINK }) * per_person;
        let burnt = asked.min(fire.hearth + day.wood.held * per_log);
        let logs = ((burnt - fire.hearth).max(0) + per_log - 1) / per_log;
        // Who cooks without wood boils all he wants.
        let boiled = if per_person == 0 { to_boil } else { to_boil.min(burnt * DAY_OF_DRINK / per_person) };
        let juicy: i64 = eaten.iter().map(|(kind, portions)| portions * self.juice[kind].as_i64().unwrap_or(0)).sum();
        let juice = (need - clean - to_boil).min(juicy / self.portions_per_meal);
        let drunk = clean + to_boil + juice;
        let after = if drunk >= need {
            (thirst - self.days_a_drink_erases).max(0)
        } else if 2 * drunk >= need {
            thirst
        } else {
            (thirst + 1).min(self.starvation_days)
        };
        // Half a fire keeps the cold where it is.
        let cold = if !heats {
            0
        } else if burnt >= asked {
            (fire.cold - self.days_a_fire_erases).max(0)
        } else if 2 * burnt >= asked {
            fire.cold
        } else {
            fire.cold + 1
        };
        Drink {
            drank: Drank { clean, boiled, raw: to_boil - boiled, juice },
            thirst: after,
            tap: tap + opened * per_unit - clean,
            opened,
            fire: Fire { hearth: fire.hearth + logs * per_log - burnt, asked, burnt, cold, ..fire },
            logs,
        }
    }

    /// The wood gathered by hand in a day (`gatherWood`): what was left of the last log first, then logs cut from the trees around, until the house has a month of fire. The logs cut.
    fn gather_wood(&self, day: &Meals, before: &Fire, work_percent: i64) -> (Fire, i64) {
        let Wood { held, per_log, per_person, gatherers, in_reach, .. } = day.wood;
        let able = self.warmed_by_gatherer * per_person * gatherers * self.foraging_min_work.max(work_percent) / 100;
        let room = day.people.len() as i64 * per_person * day.meals_per_basket - before.hearth - held * per_log;
        let wanted = able.min(room.max(0));
        let cut = in_reach.min(((wanted - before.on_the_way).max(0) + per_log - 1) / per_log);
        let brought = wanted.min(before.on_the_way + cut * per_log);
        (Fire { hearth: before.hearth + brought, on_the_way: before.on_the_way + cut * per_log - brought, brought, ..before.clone() }, cut)
    }
}

/// What a person drinks in a day.
pub(crate) const DAY_OF_DRINK: i64 = 100;

/// What a house drank in a day, and what it is left with.
struct Drink {
    drank: Drank,
    thirst: i64,
    tap: i64,
    opened: i64,
    fire: Fire,
    logs: i64,
}

/// The wood of a house for a day: the logs it keeps and what each gives to burn, what a person burns today and whether the fire heats or only boils, how many gather, and the logs the wild trees
/// around still hold.
#[derive(Debug, Clone, Copy)]
struct Wood {
    held: i64,
    per_log: i64,
    per_person: i64,
    heats: bool,
    gatherers: i64,
    in_reach: i64,
}

/// What a person's log of a month is counted in: so many hundredths a day.
pub(crate) const LOG_SHARES: i64 = 100;

/// What a person burns in a day of a season, and whether the fire heats then (`burnOfDay`).
fn burn_of_day(need: &Value, season: &str) -> Result<(i64, bool), PriceError> {
    let amount = need["amountBySeason"][season].as_f64().ok_or_else(|| PriceError::new(format!("a house does not say what it burns in \"{season}\"")))?;
    let boiling = need["boiling"].as_f64().ok_or_else(|| PriceError::new("a house does not say what it burns to boil its water".to_owned()))?;
    let hundredths = amount * LOG_SHARES as f64;
    let per_person = hundredths.round();
    if per_person < 1.0 || (per_person - hundredths).abs() > 1e-9 {
        return Err(PriceError::new(format!("a person must burn a whole number of hundredths of a log in \"{season}\", got {amount}")));
    }
    Ok((per_person as i64, amount > boiling))
}

/// What a person of this house burns in a day, by the fire it has (`woodPercent`), and whether it heats then.
fn burn_at_home(catalog: &PriceCatalog, house: &Building, need: &Value, season: &str) -> Result<(i64, bool), PriceError> {
    let (per_person, heats) = burn_of_day(need, season)?;
    Ok(((per_person * wood_percent(catalog, house, need)? + 99) / 100, heats))
}

/// What a house burns to keep warm.
fn heat_of<'c>(catalog: &'c PriceCatalog, house: &Building) -> Result<&'c Value, PriceError> {
    let heat = entries(catalog, &house.kind, "consumer")?.into_iter().find(|need| need["burntDaily"] == true);
    heat.ok_or_else(|| PriceError::new(format!("a \"{}\" declares nothing to burn (burntDaily)", house.kind)))
}

/// Whether the houses are heated in this season.
pub(crate) fn is_heated(catalog: &PriceCatalog, house: &Building, season: &str) -> Result<bool, PriceError> {
    Ok(burn_of_day(heat_of(catalog, house)?, season)?.1)
}

/// The cubic metres of filtered water a house keeps, and what each gives to drink.
#[derive(Debug, Clone, Copy)]
struct Filtered {
    held: i64,
    per_unit: i64,
}

/// What a cubic metre of filtered water gives to drink (`drinkPerUnit`), a person's day being 100.
pub(crate) fn drink_per_unit(need: &Value, days_per_month: i64) -> Result<i64, PriceError> {
    let amount = need["amount"].as_i64().filter(|amount| *amount > 0).ok_or_else(|| PriceError::new("the water of a house names no whole amount".to_owned()))?;
    let drink = DAY_OF_DRINK * days_per_month;
    if drink <= 0 || drink % amount != 0 {
        return Err(PriceError::new(format!("a cubic metre of water must give a whole number of hundredths of a day: {amount} a month of {days_per_month} days")));
    }
    Ok(drink / amount)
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

/// What the hunger, the thirst and a cold leave of the work of a house's people, the worst of them for each, on average and in percent.
pub fn work_percent(catalog: &PriceCatalog, house: Option<&Building>) -> Result<i64, PriceError> {
    HungerFigures::of(catalog)?.work_percent(house)
}

/// Whether everybody in a house eats and drinks enough (`eatsAndDrinksEnough`): nobody unfed, and no thirst that weighs on the work. A slight hunger is no reason.
pub(crate) fn eats_and_drinks_enough(catalog: &PriceCatalog, table: Option<&MealTable>) -> Result<bool, PriceError> {
    let figures = HungerFigures::of(catalog)?;
    let thirst = table.map_or(0, |table| table.thirst);
    Ok(!figures.somebody_unfed(table)? && work_at(last_reached(figures.thirst_stages, "fromDays", thirst)?)? == 100)
}

/// What a well-fed gatherer brings back in a day, in portions, at the difficulty of the game (`foragerPortionsOf`).
pub fn forager_portions(catalog: &PriceCatalog, difficulty: &str) -> Result<i64, PriceError> {
    let by_difficulty = catalog.figure("meals", "FORAGER_PORTIONS_BY_DIFFICULTY")?;
    by_difficulty[difficulty].as_i64().ok_or_else(|| PriceError::new(format!("the difficulty \"{difficulty}\" does not say what a gatherer brings back")))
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

/// The common reserve of the granary as a house finds it: the portions it still takes in, and those nobody may eat, promised to the bags of the explorers.
#[derive(Clone, Copy)]
struct Granary<'a> {
    fresh: &'a Fresh,
    room: i64,
    promised: i64,
    shelf_factor: usize,
}

/// What a day of a house is given.
struct Meals<'a> {
    /// In reach and in season, in the order they are gathered.
    wild: &'a [Baskets<'a>],
    /// In the house, in the catalog's order.
    market: &'a [Baskets<'a>],
    /// How many days each wild food keeps.
    keeps: &'a BTreeMap<String, usize>,
    foragers: i64,
    /// What a well-fed one brings back.
    forager_portions: i64,
    granary: Option<Granary<'a>>,
    /// The portions an explorer's bag still waits for: gathered on top of their own meals, and set aside from them.
    provisions: i64,
    /// The most wild food it may keep ahead, in portions (what is eaten the same day takes no place); none when nothing gathered may come home.
    pantry: Option<i64>,
    /// A basket feeds one person for a month: the days of a month.
    meals_per_basket: i64,
    turn: i64,
    can_die: bool,
    /// The food left in the castle's granary while it is taken down: it makes up for what neither the gatherers nor the market's baskets bring.
    castle_grain: Option<&'a str>,
    /// The filtered water it keeps, and whether there is raw water to drink.
    filtered: Filtered,
    raw_water: bool,
    wood: Wood,
    /// How many times longer a larder keeps what was gathered.
    shelf_factor: usize,
    /// What hunger, thirst and a cold leave of the work of those who gather.
    work_percent: i64,
    /// In their house's order.
    people: &'a [String],
}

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

/// A night has passed: what was brought is a day older, and what no longer keeps is thrown away. `shelf_factor`: how many times longer than in a house it keeps there.
fn aged(keeps: &BTreeMap<String, usize>, fresh: &Fresh, shelf_factor: usize) -> Result<Fresh, PriceError> {
    fresh
        .iter()
        .map(|(kind, batches)| {
            let mut older = vec![0];
            older.extend(batches);
            older.truncate(keeps_of(keeps, kind)? * shelf_factor);
            Ok((kind.clone(), older))
        })
        .collect()
}

fn keep_what_is_left(fresh: &mut Fresh) {
    fresh.retain(|_, batches| batches.iter().any(|portions| *portions > 0));
}

/// What a night makes too old to eat (`aged`), in portions.
fn gone_bad(keeps: &BTreeMap<String, usize>, fresh: &Fresh, shelf_factor: usize) -> Result<Portions, PriceError> {
    let mut lost = Portions::new();
    for (kind, batches) in fresh {
        let portions: i64 = batches.iter().skip(keeps_of(keeps, kind)? * shelf_factor - 1).sum();
        if portions > 0 {
            lost.insert(kind.clone(), portions);
        }
    }
    Ok(lost)
}

/// The gatherers of a house on their day.
struct Gathering<'a> {
    /// The portions they can still carry.
    able: i64,
    /// The baskets taken from nature, and those left of each kind in reach.
    gathered: i64,
    left: Vec<Baskets<'a>>,
    on_the_way: Portions,
    brought: Portions,
    keeps: &'a BTreeMap<String, usize>,
    basket: i64,
}

impl Gathering<'_> {
    fn bring(&mut self, kind: &str, wanted: &mut i64, store: &mut Fresh, shelf_factor: usize) -> Result<(), PriceError> {
        let held = self.on_the_way.get_mut(kind).expect("a food on the way");
        let portions = (*wanted).min(*held);
        *held -= portions;
        *wanted -= portions;
        self.able -= portions;
        add(&mut self.brought, kind, portions);
        let days = keeps_of(self.keeps, kind)? * shelf_factor;
        store.entry(kind.to_owned()).or_insert_with(|| vec![0; days])[0] += portions;
        Ok(())
    }

    /// Brings so many portions back, as far as they can, into `store`: what was left on the way first.
    fn gather(&mut self, wanted: i64, store: &mut Fresh, shelf_factor: usize) -> Result<(), PriceError> {
        let mut wanted = self.able.min(wanted.max(0));
        for kind in self.on_the_way.keys().cloned().collect::<Vec<_>>() {
            self.bring(&kind, &mut wanted, store, shelf_factor)?;
        }
        for at in 0..self.left.len() {
            while self.left[at].1 > 0 && wanted > 0 {
                let kind = self.left[at].0;
                self.left[at].1 -= 1;
                self.gathered += 1;
                add(&mut self.on_the_way, kind, self.basket);
                self.bring(kind, &mut wanted, store, shelf_factor)?;
            }
        }
        Ok(())
    }
}

impl Gathering<'_> {
    /// Of so many portions still wanted, those they could have carried home and that nature still had, by kind.
    fn left_behind(&self, wanted: i64) -> Portions {
        let mut wanted = self.able.min(wanted.max(0));
        let mut left = Portions::new();
        let on_the_way = self.on_the_way.iter().map(|(kind, portions)| (kind.as_str(), *portions));
        for (kind, portions) in on_the_way.chain(self.left.iter().map(|(kind, baskets)| (*kind, baskets * self.basket))) {
            let portions = portions.min(wanted);
            if portions > 0 {
                add(&mut left, kind, portions);
                wanted -= portions;
            }
        }
        left
    }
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
        let (left, came_by) = serving::use_up(catalog, house, good, *baskets)?;
        lots.insert(good.clone(), left);
        circuits.insert(good.clone(), came_by);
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
    /// The granary that gave some of them, and what is left of the common reserve.
    pub reserve: Option<(String, Fresh)>,
}

/// What a house that has eaten puts in its explorer's bag, `meals` at most (`FeedHouses.provisionsOf`): from the common reserve of the granary first, then from its table; none when there is no meal
/// anywhere.
pub fn pack_provisions(catalog: &PriceCatalog, world: &World, house_id: &str, meals: i64, days_per_month: i64, turn: i64) -> Result<Option<Packed>, PriceError> {
    let house = world.buildings.get(house_id).ok_or_else(|| PriceError::new(format!("{house_id} is no building of the hamlet: nobody can take provisions from it")))?;
    let meal = HungerFigures::of(catalog)?.portions_per_meal;
    let need = entries(catalog, &house.kind, "consumer")?.into_iter().find(|need| need["mealByMeal"] == true);
    let need = need.ok_or_else(|| PriceError::new(format!("a \"{}\" has no table: nobody can take provisions from it", house.kind)))?;
    let categories = goods(need);
    let market: Vec<Baskets> = categories.iter().map(|good| (*good, amount_of(&house.stocks, good))).collect();
    let mut table = house.meal_table.clone().unwrap_or_default();
    let (mut opened, mut packed) = (Portions::new(), Portions::new());
    let mut count = 0;
    let mut reserve = None;
    if let Some(mut common) = wild_reserve_of(catalog, world)? {
        while count < meals && fresh_held(&common.fresh) >= meal {
            eat_meal(&mut common.fresh, &mut Portions::new(), &mut packed, meal);
            count += 1;
        }
        keep_what_is_left(&mut common.fresh);
        reserve = (count > 0).then_some((common.id, common.fresh));
    }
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
    keep_what_is_left(&mut table.fresh);
    let total_key = need["totalKey"].as_str().ok_or_else(|| PriceError::new("the diet of a house names no totalKey".to_owned()))?;
    let mut stocks = house.stocks.clone();
    for (good, baskets) in &opened {
        take(&mut stocks, good, *baskets, &categories, total_key);
    }
    let (lots, _) = lots_after(catalog, house, &opened)?;
    Ok(Some(Packed { meals: count, table, stocks, lots, reserve }))
}

fn immigration_figure(catalog: &PriceCatalog, name: &str) -> Result<i64, PriceError> {
    catalog.figure("immigration", name)?.as_i64().ok_or_else(|| PriceError::new(format!("immigration.{name} is no whole number")))
}

/// The foragers bring food back, then each eats a meal, the hungriest first; a meal is left on the table for an explorer's bag while everybody eats enough. While the granary
/// takes wild food in, they keep the meals of the day and carry the rest there; who finds nothing at home eats from it. Returns their table, the baskets taken from nature and those opened, by good, the
/// water and the wood used, and what they leave of the common reserve.
fn meal_day(figures: &HungerFigures, table: Option<&MealTable>, day: &Meals) -> Result<(MealTable, i64, Portions, Used, Option<Fresh>), PriceError> {
    let before = table.cloned().unwrap_or_default();
    let (mut reserve, mut last_eaten) = (before.reserve, before.last_eaten);
    let mut eaten = Portions::new();
    let meal = figures.portions_per_meal;
    let basket = day.meals_per_basket * meal;
    let mut fresh = aged(day.keeps, &before.fresh, day.shelf_factor)?;
    let mut common = day.granary.map(|granary| granary.fresh.clone());

    let mut gathering = Gathering {
        able: day.forager_portions * day.foragers * figures.foraging_min_work.max(day.work_percent) / 100,
        gathered: 0,
        left: day.wild.to_vec(),
        on_the_way: before.on_the_way,
        brought: Portions::new(),
        keeps: day.keeps,
        basket,
    };
    let ahead = |days: i64, fresh: &Fresh| days * meal * day.people.len() as i64 + day.provisions - fresh_held(fresh);
    if day.pantry.is_some() {
        gathering.gather(ahead(1, &fresh), &mut fresh, day.shelf_factor)?;
    }
    if let (Some(granary), Some(common)) = (&day.granary, &mut common) {
        gathering.gather(granary.room, common, granary.shelf_factor)?;
    }
    if let Some(pantry) = day.pantry {
        gathering.gather(ahead(figures.days_ahead, &fresh).min(pantry - fresh_held(&fresh)), &mut fresh, day.shelf_factor)?;
    }
    // A house with no square at all for the gathering is the player's choice: nothing is lacking there.
    let no_room = if day.pantry.is_some() { gathering.left_behind(ahead(figures.days_ahead, &fresh)) } else { Portions::new() };
    let Gathering { gathered, mut on_the_way, mut brought, .. } = gathering;

    let mut opened = Portions::new();
    let mut from_castle = 0;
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
            if let Some(grain) = day.castle_grain {
                let lacking = (on_the_table - fresh_held(&fresh) - portions_in(&reserve)).max(0);
                add(&mut reserve, grain, lacking);
                from_castle += lacking;
            }
            if fresh_held(&fresh) + portions_in(&reserve) >= on_the_table {
                eat_meal(&mut fresh, &mut reserve, &mut eaten, meal);
                ate = true;
            } else if let (Some(granary), Some(common)) = (&day.granary, &mut common)
                && fresh_held(common) - granary.promised >= meal
            {
                eat_meal(common, &mut Portions::new(), &mut eaten, meal);
                ate = true;
            }
            if ate { (days[at] - figures.days_a_meal_erases).max(0) } else { (days[at] + 1).min(figures.starvation_days) }
        };
        hunger.insert(day.people[at].clone(), next);
        missed.insert(day.people[at].clone(), (missed_before[at] * 2 + i64::from(!ate)) & ((1 << figures.window_days) - 1));
    }
    // A meal set aside for an explorer's bag is not eaten.
    let from_castle = day.castle_grain.map_or(0, |grain| from_castle.min(eaten.get(grain).copied().unwrap_or(0)));
    for kind in eaten.keys() {
        last_eaten.insert(kind.clone(), day.turn);
    }
    for food in [&mut reserve, &mut on_the_way, &mut brought, &mut eaten] {
        food.retain(|_, portions| *portions > 0);
    }
    keep_what_is_left(&mut fresh);
    if let Some(common) = &mut common {
        keep_what_is_left(common);
    }
    let (fire, cut) = figures.gather_wood(day, &before.fire, day.work_percent);
    let Drink { drank, thirst, tap, opened: water, fire, logs } = figures.drink(day, &eaten, before.thirst, before.tap, fire);
    Ok((MealTable { fresh, reserve, on_the_way, brought, eaten, from_castle, last_eaten, missed, hunger, drank, thirst, tap, fire }, gathered, opened, Used { water, logs, cut, no_room }, common))
}

/// The cubic metres of filtered water and the logs a house took from its stock in a day, and the logs it cut from the trees around.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Used {
    water: i64,
    logs: i64,
    cut: i64,
    /// The food its people left in nature for want of room to keep it.
    no_room: Portions,
}

/// What a day is fed under.
pub struct MealsDay<'a> {
    /// The founders' plan: who gathers among them.
    pub plan: &'a [StaffingRule],
    /// What a well-fed gatherer brings back in a day (`forager_portions`).
    pub forager_portions: i64,
    /// The calendar's id of the season (`WildFoodCatalog.js` names it so).
    pub season: &'a str,
    pub month_number: i64,
    pub turn: i64,
    pub days_per_month: i64,
    /// Whether hunger kills the founders; the others leave before.
    pub can_die: bool,
    /// Whether there is raw water to drink (`has_raw_water`).
    pub raw_water: bool,
    /// The food the city finds in the castle it takes down (`castle.rs`); its well never runs dry meanwhile.
    pub castle_grain: Option<&'a str>,
}

/// The people of a house who gather food, and those who gather wood: the founders at those posts, the citizens who do it of their free time.
fn gatherers_of(catalog: &PriceCatalog, world: &World, house: &Building, plan: &[StaffingRule], founders: bool) -> Result<(i64, i64), PriceError> {
    if founders {
        return Ok((foragers_among_founders(catalog, world, plan)?, wood_gatherers_among_founders(catalog, world, plan)?));
    }
    Ok((house.at_free_activity("forage"), house.at_free_activity("wood")))
}

/// The people of a settlers' house asked to go and look for newcomers, those already away left out.
pub(crate) fn exploring(house: &Building) -> i64 {
    house.at_free_activity("explore")
}

/// Who eats and works in a house today.
struct Household {
    people: Vec<String>,
    founders: bool,
    foragers: i64,
    wood_gatherers: i64,
    /// The portions the house sets aside for its explorer's bag, once the common reserve has given what it can.
    provisions: i64,
}

/// Every house gathers food and wood around it, eats a meal, lights its fire and drinks, one after the other in the order of their ids: what one took is gone for the next. What they have beyond the meals
/// of the day goes to the common reserve of the granary (`wild_reserve.rs`), where whoever lacks food finds some. The wood is cut from the wild trees, never from those a workplace planted, and a tree
/// with no wood left is felled. Returns the food of nature each building lost.
pub fn feed_houses(catalog: &PriceCatalog, world: &mut World, citizens: &Citizens, day: &MealsDay) -> Result<Vec<Waste>, PriceError> {
    let mut wastes = Vec::new();
    let mut waste = |building_id: &str, lost: Portions, cause: &'static str| {
        wastes.extend(lost.into_iter().map(|(good, units)| Waste { building_id: building_id.to_owned(), good, units, cause }));
    };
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
    let wood = catalog.figure("resourceCategories", "WOOD_RESOURCE")?.as_str().ok_or_else(|| PriceError::new("the wood of the trees has no name".to_owned()))?;
    let wood_per_log = catalog.figure("resourceCategories", "WOOD_PER_LOG")?.as_i64().filter(|units| *units > 0).ok_or_else(|| PriceError::new("what a log takes of a tree is not known".to_owned()))?;
    let logs_in = |tree: &Building| amount_of(&tree.stocks, wood) / wood_per_log;
    let mut nature = Vec::new();
    let mut trees = Vec::new();
    for (id, piece) in &world.buildings {
        if !piece.planted && logs_in(piece) > 0 && catalog.holds_deposit(&piece.kind, wood)? {
            trees.push(id.clone());
        }
        for kind in &in_season {
            if amount_of(&piece.stocks, kind) > 0 && catalog.holds_deposit(&piece.kind, kind)? {
                nature.push((id.clone(), *kind));
            }
        }
    }

    // The common reserve: a day older, and shared house after house.
    let reserve = wild_reserve_of(catalog, world)?;
    if let Some(reserve) = &reserve {
        waste(&reserve.id, gone_bad(&keeps, &reserve.fresh, reserve.shelf_factor)?, EXPIRED);
    }
    let mut common = match &reserve {
        Some(reserve) => Some(aged(&keeps, &reserve.fresh, reserve.shelf_factor)?),
        None => None,
    };
    // Who gathers and who leaves is told before anybody eats: the hunger of the day changes nothing to it.
    let mut households = BTreeMap::new();
    // The bags that are being filled come first: what they wait for is theirs, unless their own house does not eat enough. What the reserve lacks, the house gathers and sets aside.
    let mut promised = 0;
    for (house_id, house) in &world.buildings {
        if !entries(catalog, &house.kind, "consumer")?.into_iter().any(|need| need["mealByMeal"] == true) {
            continue;
        }
        // The explorer on his journey eats what he took along.
        let traveller = house.expedition.as_ref().map(|trip| trip.citizen_id.as_str());
        let people: Vec<String> =
            citizens.get(house_id).into_iter().flatten().map(|citizen| citizen.id.clone()).filter(|id| Some(id.as_str()) != traveller).collect();
        let founders = catalog.category_of(&house.kind)?.is_some_and(|category| category["outsideHealth"] == true);
        let upright = people.iter().filter(|id| !house.is_taken_up(id)).count() as i64;
        let (foragers, wood_gatherers) = gatherers_of(catalog, world, house, day.plan, founders)?;
        let foragers = foragers.min(upright);
        let wood_gatherers = wood_gatherers.min(upright - foragers);
        let about_to_leave = traveller.is_none() && if founders { explorers_among_founders(catalog, world, day.plan)? > 0 } else { exploring(house) > 0 };
        let asked = if about_to_leave { house.bag().lacking(meals_per_group) } else { 0 };
        let given = match &common {
            Some(common) if !figures.somebody_unfed(house.meal_table.as_ref())? => asked.min((fresh_held(common) - promised) / figures.portions_per_meal),
            _ => 0,
        };
        promised += given * figures.portions_per_meal;
        households.insert(house_id.clone(), Household { people, founders, foragers, wood_gatherers, provisions: (asked - given) * figures.portions_per_meal });
    }
    let eaters = households.values().map(|household| household.people.len() as i64).sum();
    let capacity = if reserve.is_some() { wild_reserve_capacity(catalog, world, eaters, day.days_per_month)? } else { 0 };

    for (house_id, Household { people, founders, foragers, wood_gatherers, provisions }) in households {
        let house = &world.buildings[&house_id];
        let need = entries(catalog, &house.kind, "consumer")?.into_iter().find(|need| need["mealByMeal"] == true).expect("a house that eats");
        if people.is_empty() && house.meal_table.is_none() {
            continue;
        }
        let mut sources = Vec::new();
        if foragers > 0 {
            for (id, kind) in &nature {
                // A tree felled by a house before is gone, with what it gave to eat.
                let Some(piece) = world.buildings.get(id) else { continue };
                let (away, held) = (distance(house, piece), amount_of(&piece.stocks, kind));
                if away <= figures.range && held > 0 {
                    sources.push((away, piece.y, piece.x, id.clone(), *kind, held));
                }
            }
            sources.sort();
        }
        let mut to_cut = Vec::new();
        if wood_gatherers > 0 {
            for id in &trees {
                let Some(tree) = world.buildings.get(id) else { continue };
                let (away, logs) = (distance(house, tree), logs_in(tree));
                if away <= figures.range && logs > 0 {
                    to_cut.push((away, tree.y, tree.x, id.clone(), logs));
                }
            }
            to_cut.sort();
        }
        let heat = heat_of(catalog, house)?;
        let heat_goods = goods(heat);
        let log = heat_goods.first().copied().ok_or_else(|| PriceError::new("the fire of a house names no good".to_owned()))?;
        let (per_person, heats) = burn_at_home(catalog, house, heat, day.season)?;
        let (shelf_factor, variety_months) = house.equipped.as_ref().map_or((1, 1), |equipped| (equipped.gathered_life_factor as usize, equipped.variety_months));
        let water = entries(catalog, &house.kind, "consumer")?.into_iter().find(|need| need["drunkDaily"] == true);
        let water = water.ok_or_else(|| PriceError::new(format!("a \"{}\" declares no water to drink (drunkDaily)", house.kind)))?;
        let water_good = goods(water).first().copied().ok_or_else(|| PriceError::new("the water of a house names no good".to_owned()))?;
        let categories = goods(need);
        let periods = need["stockTarget"]["periods"].as_f64().ok_or_else(|| PriceError::new("the diet of a house names no stockTarget".to_owned()))?;
        let wanted = (demand_of(catalog, house, need, day.season)? * periods).ceil() as i64;
        let meals = Meals {
            wild: &sources.iter().map(|source| (source.4, source.5)).collect::<Vec<_>>(),
            market: &categories.iter().map(|good| (*good, amount_of(&house.stocks, good))).collect::<Vec<_>>(),
            keeps: &keeps,
            foragers,
            forager_portions: day.forager_portions,
            granary: common.as_ref().zip(reserve.as_ref()).map(|(common, reserve)| Granary { fresh: common, room: (capacity - fresh_held(common)).max(0), promised, shelf_factor: reserve.shelf_factor }),
            provisions,
            pantry: gathered_room_in_house(catalog, house, categories[0], wanted, day.days_per_month)?,
            meals_per_basket: day.days_per_month,
            turn: day.turn,
            can_die: founders && day.can_die,
            filtered: Filtered { held: amount_of(&house.stocks, water_good), per_unit: drink_per_unit(water, day.days_per_month)? },
            castle_grain: day.castle_grain,
            raw_water: day.raw_water || day.castle_grain.is_some(),
            wood: Wood {
                held: amount_of(&house.stocks, log),
                per_log: LOG_SHARES * day.days_per_month,
                per_person,
                heats,
                gatherers: wood_gatherers,
                in_reach: to_cut.iter().map(|tree| tree.4).sum(),
            },
            shelf_factor,
            work_percent: figures.work_percent(Some(house))?,
            people: &people,
        };
        let (table, mut gathered, mut opened, Used { water: water_opened, logs, cut: mut cutting, no_room }, left) = meal_day(&figures, house.meal_table.as_ref(), &meals)?;
        common = left;
        if let Some(before) = &house.meal_table {
            waste(&house_id, gone_bad(&keeps, &before.fresh, shelf_factor)?, EXPIRED);
        }
        waste(&house_id, no_room, NO_ROOM);

        for (.., id, kind, held) in sources {
            let taken = gathered.min(held);
            if taken == 0 {
                break;
            }
            *world.buildings.get_mut(&id).expect("a piece in reach").stocks.entry(kind.to_owned()).or_default() -= taken;
            gathered -= taken;
        }
        for (.., id, held) in to_cut {
            let taken = cutting.min(held);
            if taken == 0 {
                break;
            }
            let tree = world.buildings.get_mut(&id).expect("a tree in reach");
            *tree.stocks.entry(wood.to_owned()).or_default() -= taken * wood_per_log;
            cutting -= taken;
            if catalog.is_spent(&tree.stocks)? {
                world.buildings.remove(&id);
            }
        }

        let total_key = need["totalKey"].as_str().ok_or_else(|| PriceError::new("the diet of a house names no totalKey".to_owned()))?;
        let field = need["outcomeField"].as_str().ok_or_else(|| PriceError::new("the diet of a house names no outcomeField".to_owned()))?;
        let heat_key = heat["totalKey"].as_str().ok_or_else(|| PriceError::new("the fire of a house names no totalKey".to_owned()))?;
        let heat_field = heat["outcomeField"].as_str().ok_or_else(|| PriceError::new("the fire of a house names no outcomeField".to_owned()))?;
        let house = world.buildings.get_mut(&house_id).expect("a house");
        if logs > 0 {
            opened.insert(log.to_owned(), logs);
        }
        let (lots, mut circuits) = lots_after(catalog, house, &opened)?;
        house.lots = lots;
        opened.remove(log);
        let log_circuits = circuits.remove(log).unwrap_or_default();
        if logs > 0 {
            take(&mut house.stocks, log, logs, &heat_goods, heat_key);
        }
        let outcome = consumption_of_heat(&table, house.outcomes.get(heat_field), log, logs, &log_circuits, (per_person, heats), day.month_number);
        house.outcomes.insert(heat_field.to_owned(), outcome);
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
        // The variety is that of a month's days, or more where the food keeps.
        let eaten_lately = |good: &str| table.last_eaten.get(good).is_some_and(|turn| *turn > day.turn - day.days_per_month * variety_months);
        let categories_taken = categories.iter().filter(|good| eaten_lately(good)).map(|good| (*good).to_owned()).collect();
        let mut total_unfed = 0;
        for id in table.hunger.keys() {
            total_unfed += i64::from(figures.hunger(missed_by(&table, id))?.1);
        }
        let count = table.hunger.len() as i64;
        let outcome = Outcome { month: day.month_number, demand: count as f64, taken: count - total_unfed, total_unfed, ahead: None, categories_taken, taken_by_category, taken_by_circuit };
        house.outcomes.insert(field.to_owned(), outcome);
        if water_opened > 0 {
            *house.stocks.entry(water_good.to_owned()).or_default() -= water_opened;
        }
        let water_field = water["outcomeField"].as_str().ok_or_else(|| PriceError::new("the water of a house names no outcomeField".to_owned()))?;
        let outcome = consumption_of_water(&table, house.outcomes.get(water_field), water_good, water_opened, day.month_number);
        house.outcomes.insert(water_field.to_owned(), outcome);
        house.meal_table = Some(table);
    }
    if let (Some(reserve), Some(common)) = (reserve, common)
        && common != reserve.fresh
    {
        world.buildings.get_mut(&reserve.id).expect("the granary of the reserve").wild_reserve = Some(common);
    }
    Ok(wastes)
}

/// What a house says of its filtered water (`consumptionOfWater`): how many had nothing else to drink on the last day, and the cubic metres opened since the month began.
fn consumption_of_water(table: &MealTable, before: Option<&Outcome>, good: &str, opened: i64, month: i64) -> Outcome {
    let demand = table.hunger.len() as i64;
    let taken = table.drank.clean / DAY_OF_DRINK;
    let units = opened + before.filter(|before| before.month == month).and_then(|before| before.taken_by_category.get(good)).copied().unwrap_or(0);
    Outcome {
        month,
        demand: demand as f64,
        taken,
        total_unfed: demand - taken,
        ahead: None,
        categories_taken: if table.drank.clean > 0 { vec![good.to_owned()] } else { Vec::new() },
        taken_by_category: if units > 0 { BTreeMap::from([(good.to_owned(), units)]) } else { BTreeMap::new() },
        taken_by_circuit: BTreeMap::new(),
    }
}

/// What a house says of its heating (`consumptionOfHeat`): how many were cold on the last day, nobody once the cold season is over, and the logs opened since the month began, by circuit.
fn consumption_of_heat(table: &MealTable, before: Option<&Outcome>, good: &str, opened: i64, circuits: &Circuits, (per_person, heats): (i64, bool), month: i64) -> Outcome {
    let (demand, taken) = if heats { (table.hunger.len() as i64, table.fire.burnt / per_person) } else { (0, 0) };
    let before = before.filter(|before| before.month == month);
    let units = opened + before.and_then(|before| before.taken_by_category.get(good)).copied().unwrap_or(0);
    let mut by_circuit = before.and_then(|before| before.taken_by_circuit.get(good)).cloned().unwrap_or_default();
    for (circuit, logs) in circuits {
        *by_circuit.entry(circuit.clone()).or_default() += logs;
    }
    let burnt = units > 0;
    Outcome {
        month,
        demand: demand as f64,
        taken,
        total_unfed: demand - taken,
        ahead: None,
        categories_taken: if taken > 0 { vec![good.to_owned()] } else { Vec::new() },
        taken_by_category: if burnt { BTreeMap::from([(good.to_owned(), units)]) } else { BTreeMap::new() },
        taken_by_circuit: if burnt { BTreeMap::from([(good.to_owned(), by_circuit)]) } else { BTreeMap::new() },
    }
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
            foraging_min_work: 75,
            range: 12,
            days_ahead: 2,
            starvation_days: 30,
            days_a_meal_erases: 2,
            days_a_drink_erases: 3,
            days_a_fire_erases: 2,
            warmed_by_gatherer: 2,
            window_days: 10,
            hunger_stages: hunger_stages.as_array().expect("stages"),
            thirst_stages: thirst_stages.as_array().expect("stages"),
            juice: &juice,
        };
        let people = ["a", "b", "c"].map(str::to_owned);
        let keeps = BTreeMap::from([("fish".to_owned(), 2), ("game".to_owned(), 4), ("berries".to_owned(), 2)]);
        let day = |foragers, wild: &'static [Baskets<'static>], market: &'static [Baskets<'static>]| Meals {
            wild, market, keeps: &keeps, foragers, forager_portions: 150, granary: None, provisions: 0, pantry: Some(i64::MAX), meals_per_basket: 5, turn: 40, can_die: true, castle_grain: None, filtered: Filtered { held: 0, per_unit: 125 }, raw_water: true, wood: Wood { held: 0, per_log: 500, per_person: 25, heats: true, gatherers: 0, in_reach: 0 }, shelf_factor: 1, work_percent: 100, people: &people,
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
        let (fed, gathered, ..) = played(None, &day(3, &[("fish", 9)], &[]));
        assert_eq!((&fed.brought, &fed.eaten, &fed.fresh["fish"], &fed.on_the_way, gathered), (&food(&[("fish", 450)]), &food(&[("fish", 300)]), &vec![150, 0], &food(&[("fish", 50)]), 1));
        // A pantry with no room left: they eat their meal of the day, and the next one stays in nature.
        let (.., used, _) = played(None, &Meals { pantry: Some(0), ..day(3, &[("fish", 9)], &[]) });
        assert_eq!(used.no_room, food(&[("fish", 150)]));
        assert_eq!(gone_bad(&keeps, &Fresh::from([("fish".to_owned(), vec![10, 30])]), 1).expect("what is lost"), food(&[("fish", 30)]));
        let old = MealTable { fresh: Fresh::from([("fish".to_owned(), vec![100, 80]), ("game".to_owned(), vec![0, 250, 0, 0])]), ..MealTable::default() };
        let (next, ..) = played(Some(&old), &day(0, &[], &[]));
        assert_eq!((next.eaten, next.fresh), (food(&[("fish", 100), ("game", 200)]), Fresh::from([("game".to_owned(), vec![0, 0, 50, 0])])));
        // Their hunger leaves them less than what a gatherer never falls under.
        let (starving, ..) = played(Some(&table([15, 16, 20])), &Meals { work_percent: 60, ..day(1, &[("fish", 9)], &[]) });
        assert_eq!((portions_in(&starving.brought), hunger(&starving)), (112, vec![16, 17, 18]));
        // The castle's granary feeds whoever has nothing else, after what was gathered and the market's baskets: these go on selling.
        let (from_market, ..) = played(Some(&table([5, 0, 0])), &Meals { castle_grain: Some("wheat"), ..day(0, &[], &[("carrot", 1)]) });
        assert_eq!(from_market.from_castle, 0);
        let (from_stores, ..) = played(Some(&table([5, 0, 0])), &Meals { castle_grain: Some("wheat"), ..day(0, &[], &[]) });
        assert_eq!((from_stores.from_castle, &from_stores.eaten, hunger(&from_stores)), (300, &food(&[("wheat", 300)]), vec![3, 0, 0]));
        let (both, ..) = played(None, &Meals { castle_grain: Some("wheat"), ..day(1, &[("fish", 9)], &[]) });
        assert_eq!((both.from_castle, &both.eaten), (150, &food(&[("fish", 150), ("wheat", 150)])));
        let wheat_first = MealTable { last_eaten: BTreeMap::from([("wheat".to_owned(), 39)]), ..table([3, 0, 0]) };
        let (at_market, _, opened, ..) = played(Some(&wheat_first), &day(0, &[], &[("wheat", 1), ("carrot", 1)]));
        assert_eq!((opened, &at_market.reserve, hunger(&at_market)), (food(&[("carrot", 1)]), &food(&[("carrot", 200)]), vec![1, 0, 0]));
        let (dying, ..) = played(Some(&table([29, 30, 4])), &day(0, &[], &[]));
        assert_eq!(hunger(&dying), [30, 30, 5]);
        // A meal is left for the explorer's bag, but never out of the mouth of somebody who does not eat enough.
        let packing = |held: &MealTable, work_percent| {
            let (after, ..) = played(Some(held), &Meals { provisions: 200, work_percent, ..day(2, &[("fish", 9)], &[]) });
            (fresh_held(&after.fresh), after.missed.values().copied().collect::<Vec<_>>())
        };
        assert_eq!(packing(&table([0, 0, 0]), 100), (100, vec![0, 0, 1]));
        assert_eq!(packing(&table([5, 0, 0]), 83).1, [62, 0, 1]);

        let thirsty = MealTable { thirst: 4, ..table([0, 0, 0]) };
        let drinks = |held, raw_water, table: &MealTable| {
            let (after, ..) = played(Some(table), &Meals { filtered: Filtered { held, per_unit: 125 }, raw_water, ..day(0, &[], &[]) });
            ((after.drank.clean, after.drank.raw, after.drank.juice), after.thirst)
        };
        assert_eq!(drinks(3, false, &thirsty), ((300, 0, 0), 1));
        assert_eq!(drinks(0, true, &thirsty), ((0, 300, 0), 1));
        assert_eq!(drinks(0, false, &thirsty), ((0, 0, 0), 5));
        // What is left of the cubic metre opened the day before goes first, and a part of the need covered counts.
        let (after, _, _, used, _) = played(Some(&MealTable { tap: 75, ..thirsty.clone() }), &Meals { filtered: Filtered { held: 1, per_unit: 125 }, ..day(0, &[], &[]) });
        assert_eq!((after.drank.clean, after.drank.raw, after.tap, used.water), (200, 100, 0, 1));
        let (after, _, _, used, _) = played(Some(&MealTable { tap: 75, ..thirsty.clone() }), &Meals { filtered: Filtered { held: 9, per_unit: 125 }, ..day(0, &[], &[]) });
        assert_eq!((after.drank.clean, after.tap, used.water), (300, 25, 2));

        // One fire heats and boils: a log opened, then wood gathered by hand for two people, and the cold grows without either.
        let lit = |wood: Wood, cold| {
            let (after, _, _, used, _) = played(Some(&MealTable { fire: Fire { cold, ..Fire::default() }, ..MealTable::default() }), &Meals { wood, ..day(0, &[], &[]) });
            ((after.drank.boiled, after.drank.raw), (after.fire.hearth, after.fire.on_the_way, after.fire.burnt, after.fire.cold), (used.logs, used.cut))
        };
        let winter = Wood { held: 0, per_log: 500, per_person: 25, heats: true, gatherers: 0, in_reach: 4 };
        assert_eq!(lit(Wood { held: 2, ..winter }, 5), ((300, 0), (425, 0, 75, 3), (1, 0)));
        assert_eq!(lit(Wood { gatherers: 1, ..winter }, 5), ((200, 100), (0, 450, 50, 5), (0, 1)));
        assert_eq!(lit(winter, 5), ((0, 300), (0, 0, 0, 6), (0, 0)));
        assert_eq!(lit(Wood { per_person: 10, heats: false, held: 1, ..winter }, 5), ((300, 0), (470, 0, 30, 0), (1, 0)));
        let berries = MealTable { fresh: Fresh::from([("berries".to_owned(), vec![300])]), ..thirsty.clone() };
        assert_eq!(drinks(0, false, &berries), ((0, 0, 150), 4));
    }
}
