//! The daily meal of the houses: what their people gather, the meal they eat, what hunger leaves of their work (`HouseMealPolicy.js`, `FeedHouses.js`).

use std::cmp::Reverse;
use std::collections::BTreeMap;

use serde_json::Value;

use crate::distribute::demand_of;
use crate::employment::StaffingRule;
use crate::founders::{explorers_among_founders, foragers_among_founders};
use crate::links::{entries, goods};
use crate::people::Citizens;
use crate::price::{PriceCatalog, PriceError};
use crate::serving::{self, Circuits, Lots};
use crate::stock_places::gathered_room_in_house;
use crate::wild_reserve::{wild_reserve_capacity, wild_reserve_of};
use crate::world::{Building, Drank, Fresh, MealTable, Outcome, Portions, Stock, World, amount_of, distance, take};

/// The figures of `MealCatalog.js`.
pub(crate) struct HungerFigures<'a> {
    portions_per_meal: i64,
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

    /// What hunger and thirst leave of the work of one person, the worse of the two (`strengthOf`).
    pub(crate) fn strength(&self, table: Option<&MealTable>, id: &str) -> Result<i64, PriceError> {
        let Some(table) = table else { return Ok(100) };
        Ok(work_at(last_reached(self.thirst_stages, "fromDays", table.thirst)?)?.min(self.hunger(missed_by(table, id))?.0))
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
        let raw = if day.raw_water { need - clean } else { 0 };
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
    /// Whether the water of a tank reached the house for all its people, and whether there is raw water to drink.
    clean_water: bool,
    raw_water: bool,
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
/// takes wild food in, they keep the meals of the day and carry the rest there; who finds nothing at home eats from it. Returns their table, the baskets taken from nature and those opened, by good, and what
/// they leave of the common reserve.
fn meal_day(figures: &HungerFigures, table: Option<&MealTable>, day: &Meals) -> Result<(MealTable, i64, Portions, Option<Fresh>), PriceError> {
    let before = table.cloned().unwrap_or_default();
    let (mut reserve, mut last_eaten) = (before.reserve, before.last_eaten);
    let mut eaten = Portions::new();
    let meal = figures.portions_per_meal;
    let basket = day.meals_per_basket * meal;
    let mut fresh = aged(day.keeps, &before.fresh, 1)?;
    let mut common = day.granary.map(|granary| granary.fresh.clone());

    let mut gathering = Gathering {
        able: day.forager_portions * day.foragers * figures.foraging_min_work.max(figures.work_percent(table)?) / 100,
        gathered: 0,
        left: day.wild.to_vec(),
        on_the_way: before.on_the_way,
        brought: Portions::new(),
        keeps: day.keeps,
        basket,
    };
    let ahead = |days: i64, fresh: &Fresh| days * meal * day.people.len() as i64 + day.provisions - fresh_held(fresh);
    if day.pantry.is_some() {
        gathering.gather(ahead(1, &fresh), &mut fresh, 1)?;
    }
    if let (Some(granary), Some(common)) = (&day.granary, &mut common) {
        gathering.gather(granary.room, common, granary.shelf_factor)?;
    }
    if let Some(pantry) = day.pantry {
        gathering.gather(ahead(figures.days_ahead, &fresh).min(pantry - fresh_held(&fresh)), &mut fresh, 1)?;
    }
    let Gathering { gathered, mut on_the_way, mut brought, .. } = gathering;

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
    let (drank, thirst) = figures.drink(day, &eaten, before.thirst);
    Ok((MealTable { fresh, reserve, on_the_way, brought, eaten, last_eaten, missed, hunger, drank, thirst }, gathered, opened, common))
}

/// What the row of a house says of the water its tank gives it (the `outcomeField` of that need).
const WATER_OUTCOME: &str = "lastWaterConsumption";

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

/// Who eats and works in a house today.
struct Household {
    people: Vec<String>,
    founders: bool,
    foragers: i64,
    /// The portions the house sets aside for its explorer's bag, once the common reserve has given what it can.
    provisions: i64,
}

/// Every house gathers around it and eats a meal, one after the other in the order of their ids: what one took is gone for the next. What they have beyond the meals of the day goes to the common reserve of
/// the granary (`wild_reserve.rs`), where whoever lacks food finds some.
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

    // The common reserve: a day older, and shared house after house.
    let reserve = wild_reserve_of(catalog, world)?;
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
        let foragers = foragers_of(catalog, world, house, day.plan, founders)?.min((people.len() - house.bedridden().iter().filter(|sick| people.contains(sick)).count()) as i64);
        let about_to_leave = traveller.is_none() && if founders { explorers_among_founders(catalog, world, day.plan)? > 0 } else { exploring(house) > 0 };
        let asked = if about_to_leave { house.bag().lacking(meals_per_group) } else { 0 };
        let given = match &common {
            Some(common) if !figures.somebody_unfed(house.meal_table.as_ref())? => asked.min((fresh_held(common) - promised) / figures.portions_per_meal),
            _ => 0,
        };
        promised += given * figures.portions_per_meal;
        households.insert(house_id.clone(), Household { people, founders, foragers, provisions: (asked - given) * figures.portions_per_meal });
    }
    let eaters = households.values().map(|household| household.people.len() as i64).sum();
    let capacity = if reserve.is_some() { wild_reserve_capacity(catalog, world, eaters, day.days_per_month)? } else { 0 };

    for (house_id, Household { people, founders, foragers, provisions }) in households {
        let house = &world.buildings[&house_id];
        let need = entries(catalog, &house.kind, "consumer")?.into_iter().find(|need| need["mealByMeal"] == true).expect("a house that eats");
        if people.is_empty() && house.meal_table.is_none() {
            continue;
        }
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
        let periods = need["stockTarget"]["periods"].as_f64().ok_or_else(|| PriceError::new("the diet of a house names no stockTarget".to_owned()))?;
        let wanted = (demand_of(house, need, day.season)? * periods).ceil() as i64;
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
            clean_water: house.outcomes.get(WATER_OUTCOME).is_some_and(|water| water.month == day.month_number && water.total_unfed == 0),
            raw_water: day.raw_water,
            people: &people,
        };
        let (table, mut gathered, opened, left) = meal_day(&figures, house.meal_table.as_ref(), &meals)?;
        common = left;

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
        let outcome = Outcome { month: day.month_number, demand: count as f64, taken: count - total_unfed, total_unfed, ahead: None, categories_taken, taken_by_category, taken_by_circuit };
        house.outcomes.insert(field.to_owned(), outcome);
        house.meal_table = Some(table);
    }
    if let (Some(reserve), Some(common)) = (reserve, common)
        && common != reserve.fresh
    {
        world.buildings.get_mut(&reserve.id).expect("the granary of the reserve").wild_reserve = Some(common);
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
            foraging_min_work: 75,
            range: 12,
            days_ahead: 2,
            starvation_days: 30,
            days_a_meal_erases: 2,
            days_a_drink_erases: 3,
            window_days: 10,
            hunger_stages: hunger_stages.as_array().expect("stages"),
            thirst_stages: thirst_stages.as_array().expect("stages"),
            juice: &juice,
        };
        let people = ["a", "b", "c"].map(str::to_owned);
        let keeps = BTreeMap::from([("fish".to_owned(), 2), ("game".to_owned(), 4), ("berries".to_owned(), 2)]);
        let day = |foragers, wild: &'static [Baskets<'static>], market: &'static [Baskets<'static>]| Meals {
            wild, market, keeps: &keeps, foragers, forager_portions: 150, granary: None, provisions: 0, pantry: Some(i64::MAX), meals_per_basket: 5, turn: 40, can_die: true, clean_water: false, raw_water: true, people: &people,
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
        let old = MealTable { fresh: Fresh::from([("fish".to_owned(), vec![100, 80]), ("game".to_owned(), vec![0, 250, 0, 0])]), ..MealTable::default() };
        let (next, ..) = played(Some(&old), &day(0, &[], &[]));
        assert_eq!((next.eaten, next.fresh), (food(&[("fish", 100), ("game", 200)]), Fresh::from([("game".to_owned(), vec![0, 0, 50, 0])])));
        let (starving, ..) = played(Some(&table([15, 16, 20])), &day(1, &[("fish", 9)], &[]));
        assert_eq!((portions_in(&starving.brought), hunger(&starving)), (112, vec![16, 17, 18]));
        let wheat_first = MealTable { last_eaten: BTreeMap::from([("wheat".to_owned(), 39)]), ..table([3, 0, 0]) };
        let (at_market, _, opened, _) = played(Some(&wheat_first), &day(0, &[], &[("wheat", 1), ("carrot", 1)]));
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
        let drinks = |clean_water, raw_water, held: &MealTable| {
            let (after, ..) = played(Some(held), &Meals { clean_water, raw_water, ..day(0, &[], &[]) });
            ((after.drank.clean, after.drank.raw, after.drank.juice), after.thirst)
        };
        assert_eq!(drinks(true, false, &thirsty), ((300, 0, 0), 1));
        assert_eq!(drinks(false, true, &thirsty), ((0, 300, 0), 1));
        assert_eq!(drinks(false, false, &thirsty), ((0, 0, 0), 5));
        let berries = MealTable { fresh: Fresh::from([("berries".to_owned(), vec![300])]), ..thirsty.clone() };
        assert_eq!(drinks(false, false, &berries), ((0, 0, 150), 4));
    }
}
