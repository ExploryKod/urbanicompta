//! The buildings in memory and their stocks (`ResourceStock.js`), the turn's calendar and the gates of a workplace
//! (`OperationalGatePolicy.js`). Ordered maps only: the same world is always walked in the same order.

use std::collections::BTreeMap;

use serde_json::Value;

use crate::ages::Batches;
use crate::depots::DepotStaff;
use crate::price::PriceError;
use crate::rates::MONTHS_PER_YEAR;
use crate::serving::{Circuits, ClientSetting, Demand, Lots};
use crate::stock_places::StockPlaces;

/// Whole units by category and by aggregate.
pub type Stock = BTreeMap<String, i64>;

#[derive(Debug, Clone, PartialEq)]
pub struct CycleState {
    /// The step awaited.
    pub index: usize,
    /// The running product.
    pub value: f64,
    /// Whether that step's window has been seen since the previous step was done.
    pub opened: bool,
}

/// What a recipe's inputs took the last time a step succeeded.
#[derive(Debug, Clone, PartialEq)]
pub struct InputsTaken {
    pub year: i64,
    pub month_index: i64,
    pub by_category: BTreeMap<String, i64>,
}

/// The harvest of a field in a year: the hands' days it has had, and the baskets it gave (none until it is in).
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct HarvestWork {
    pub year: i64,
    pub days: i64,
    pub gave: Option<i64>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Building {
    pub kind: String,
    pub x: i64,
    pub y: i64,
    pub road_count: i64,
    pub workers: Option<i64>,
    pub worker_need: Option<i64>,
    pub stocks: Stock,
    /// The period each field of its own last ran in.
    pub locks: BTreeMap<String, i64>,
    /// The period each good without a field of its own last ran in.
    pub served_flags: BTreeMap<String, i64>,
    /// A field: the year of its first harvest (none until the day it is first seen), and the hands' days the year's harvest has had.
    pub first_harvest_year: Option<i64>,
    pub harvest_work: Option<HarvestWork>,
    pub cycle_state: BTreeMap<String, CycleState>,
    pub shortfall: BTreeMap<String, bool>,
    pub inputs_taken: BTreeMap<String, InputsTaken>,
    /// A hub's stock of each good, by where it came from.
    pub lots: BTreeMap<String, Lots>,
    /// What a hub's clients wanted of each good.
    pub client_demand: BTreeMap<String, BTreeMap<String, Demand>>,
    /// The order a producer serves its clients in, by good.
    pub client_priorities: BTreeMap<String, ClientSetting>,
    /// The most a hub holds; where its workers open its room (`roomByStaff`), how many of them open all of it. Read `room()` for what is open.
    pub max_stock: Option<i64>,
    pub room_posts: Option<i64>,
    /// What the player lets a hub take, by good; a good with no order is accepted up to the default share.
    pub storage_orders: BTreeMap<String, StorageOrder>,
    /// The lines the player ranked, the first first: each has its place kept.
    pub storage_priority: Vec<String>,
    /// The squares of its stocks the player reserved for a source or closed (`stock_places.rs`); the others are open.
    pub stock_places: StockPlaces,
    /// What the player sends to other hubs, a little each day.
    pub hub_transfers: Vec<HubTransfer>,
    /// The age of each perishable good's stock.
    pub stock_ages: BTreeMap<String, Batches>,
    /// What it lost since its last production, and why each good it holds to sell is still there (`losses.rs`).
    pub losses: Vec<Loss>,
    pub unsold: BTreeMap<String, String>,
    /// A hub could not pay this producer in full.
    pub unpaid_by_hub: bool,
    pub inhabitants: i64,
    /// What each consumption came to, by the field its need files it under.
    pub outcomes: BTreeMap<String, Outcome>,
    pub shortfall_of_supply: Option<Shortfalls>,
    /// The services cut off for an unpaid bill, in the month last visited.
    pub cut_off: Option<CutOff>,
    /// The building of bounded capacity that reached this house, by service.
    pub served_by: BTreeMap<String, String>,
    /// The hub each of a distributor's links draws on, by the link's field.
    pub links: BTreeMap<String, String>,
    /// The distributors linked to a hub.
    pub linked: Vec<HubLink>,
    pub marks: Marks,
    /// The record of a tree or plant set on a producer's plot.
    pub planted: bool,
    /// A house's tier; 0 for a building that is no house.
    pub level: i64,
    /// Where a workplace's workers come from, by house; those of them who are sick; those named to a post (the central bank's, or a founder at a workplace, unpaid).
    pub worker_sources: BTreeMap<String, i64>,
    pub absent_sources: BTreeMap<String, i64>,
    /// Of its other workers, how many are missing today, too weak from hunger or thirst: they keep their wage.
    pub weakened: i64,
    pub appointed_from: BTreeMap<String, i64>,
    /// What the last health judgement of a house found.
    pub sick_count: i64,
    pub invalid_count: i64,
    /// A house's crises of departure and the penalties that follow them, by cause.
    pub departures: BTreeMap<String, Crisis>,
    pub repopulation_bans: BTreeMap<String, Ban>,
    /// The group that will come to live in a house, the journey one of its people is on, and why somebody who is ready to leave does not.
    pub booking: Option<Booking>,
    pub expedition: Option<Expedition>,
    /// Its last explorer, once he is home.
    pub explorer_back: Option<ExplorerBack>,
    pub expedition_wait: Option<String>,
    /// What the next explorer of a house takes along; none in a house that never prepared one.
    pub explorer_bag: Option<ExplorerBag>,
    /// The groups that wait for a house to be built, by social category: kept on the founders' house.
    pub applicants: BTreeMap<String, i64>,
    /// The day the household that lives there began.
    pub lived_in_since: Option<i64>,
    /// Its household came rich: it takes only the noble trades, and lives on its fortune meanwhile.
    pub wealthy: bool,
    /// What a rich household still waits for, and from which month.
    pub awaiting: Option<Awaiting>,
    /// The day nobody there had a paid job any more, and who moved last.
    pub jobless_since: Option<i64>,
    /// A company the Treasury cannot fund yet: it hires nobody, a founder may hold it meanwhile.
    pub waits_for_capital: bool,
    /// The day money last came into the household.
    pub income_on: Option<i64>,
    pub outbreak: Option<Outbreak>,
    pub moved_in: Option<Move>,
    pub moved_out: Option<Move>,
    /// Who died last there: the house mourns them (`MourningPolicy.js`).
    pub last_deaths: Option<Deaths>,
    /// How many of a house's people do each free activity (`FreeActivityCatalog.js`); none before the first distribution, nor in another building.
    pub free_time: Option<BTreeMap<String, i64>>,
    /// What a house keeps to eat; none before its first day, nor in another building.
    pub meal_table: Option<MealTable>,
    /// The common reserve of wild food (`wild_reserve.rs`), on the granary that holds it; none until some is brought.
    pub wild_reserve: Option<Fresh>,
    /// A construction company's staff, crew by crew; none in another building.
    pub depot: Option<DepotStaff>,
    /// What a household bought for its house, by the day each came, and what it ordered, by what the delivery waits for (`equipment.rs`).
    pub equipment: BTreeMap<String, i64>,
    pub equipment_orders: BTreeMap<String, String>,
    /// What that equipment does today; none in a house that has none.
    pub equipped: Option<Equipped>,
    /// Its walls, from 0 to 100; none for what does not wear (a road, the nature).
    pub solidity: Option<i64>,
    /// The fire it is burning with, and what makes the risk of one (`fires.rs`).
    pub blaze: Option<Blaze>,
    pub fire_risk: Option<FireRisk>,
    /// Who of a house fights a fire today, and does nothing else.
    pub at_fire: Vec<String>,
}

/// What the equipment of a house does on a day (`EquipmentCatalog.js`): what runs on water or energy does nothing without.
#[derive(Debug, Clone, PartialEq)]
pub struct Equipped {
    pub working: Vec<String>,
    /// The fire that takes the place of the house's own.
    pub hearth: Option<String>,
    /// What is left of the chance to catch each illness, of its days and of the chance to die of it, in percent.
    pub illness_percent: BTreeMap<String, i64>,
    pub sick_days_percent: i64,
    pub death_percent: i64,
    pub contagion_percent: i64,
    pub mind_points: i64,
    /// How many times longer what was gathered keeps, and over how many months the kinds of food eaten are counted.
    pub gathered_life_factor: i64,
    pub variety_months: i64,
    /// A fire is seen sooner.
    pub alarm: bool,
}

/// A fire, from 0 to 100, and who fights it today: what they take off it together.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Blaze {
    pub strength: i64,
    pub since: i64,
    pub firefighters: i64,
    pub neighbours: i64,
    /// What the distance of the water leaves of the neighbours' work, in percent.
    pub water: i64,
    pub power: i64,
}

/// The chance a building has to catch fire in a month, out of 10 000, and what makes it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FireRisk {
    pub monthly: i64,
    pub causes: BTreeMap<String, i64>,
}

/// What a rich household came for and does not have yet: its house's level (`level`), then a noble trade (`job`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Awaiting {
    pub stage: String,
    pub since: i64,
}

/// Food in portions, by its kind.
pub type Portions = BTreeMap<String, i64>;

/// Wild food in portions, by its kind and by the age of what is left of it: today's first, a batch for each day it keeps.
pub type Fresh = BTreeMap<String, Vec<i64>>;

/// The food of a house and the hunger of its people (`HouseMealPolicy.js`).
#[derive(Debug, Clone, Default, PartialEq)]
pub struct MealTable {
    /// The wild food brought back.
    pub fresh: Fresh,
    /// What is left of the market baskets that were opened.
    pub reserve: Portions,
    /// What is left of the baskets taken from nature and not brought back yet.
    pub on_the_way: Portions,
    /// What the last day brought back.
    pub brought: Portions,
    /// What was eaten that day.
    pub eaten: Portions,
    /// Of it, what came from the castle's old granary, in portions.
    pub from_castle: i64,
    /// The last day each food was eaten.
    pub last_eaten: BTreeMap<String, i64>,
    /// The meals each person missed over the last days, a bit a day, the last day first.
    pub missed: BTreeMap<String, i64>,
    /// The days without a meal of each person that no later meal made up for.
    pub hunger: BTreeMap<String, i64>,
    /// What was drunk that day, a person's day being 100, and the days without enough to drink.
    pub drank: Drank,
    pub thirst: i64,
    /// What is left to drink of the cubic metre of filtered water that was opened, in the measure of `drank`. The whole ones wait in the house's stock.
    pub tap: i64,
    pub fire: Fire,
}

/// What a house drank: the water a tank filtered, raw water its fire boiled, raw water, the juice of its food.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Drank {
    pub clean: i64,
    pub boiled: i64,
    pub raw: i64,
    pub juice: i64,
}

/// The fire of a house, in hundredths of a person's log a day.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Fire {
    /// What is left to burn of the logs opened and of the wood gathered. The whole logs wait in the house's stock.
    pub hearth: i64,
    /// Of the log cut from a tree, what was not brought back yet.
    pub on_the_way: i64,
    /// What the last day brought back, asked for and burnt.
    pub brought: i64,
    pub asked: i64,
    pub burnt: i64,
    /// The days of the cold season without enough fire.
    pub cold: i64,
}

/// An illness of people of a house (`OutbreakCatalog.js`), the frailest first.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Outbreak {
    pub illness: String,
    /// What it leaves of their work, in percent: nothing when it keeps them in bed.
    pub work_percent: i64,
    pub since: i64,
    pub until: i64,
    pub sick: Vec<String>,
}

/// What a house remembers of a cause of departure that lasts.
#[derive(Debug, Clone, PartialEq)]
pub struct Crisis {
    /// The inhabitants when the distress began.
    pub of: i64,
    pub left: i64,
    /// How long it has lasted, in days or in months as its cause is counted, and the day or month judged last.
    pub count: i64,
    pub settled_at: i64,
    /// What it counts for beyond its days, in percent of a day, because other distresses came with it.
    pub extra: i64,
    /// What is left before the next departure; none for a distress nobody leaves for alone.
    pub remaining: Option<i64>,
}

/// The group that has decided to come: when, how many, who told it of the city (`BOOKING_ORIGINS`), and where it comes from when an explorer did.
#[derive(Debug, Clone, PartialEq)]
pub struct Booking {
    pub due: i64,
    pub count: i64,
    pub by: String,
    pub city_id: Option<String>,
    pub since: i64,
}

/// An explorer's bag (`ExpeditionPolicy.js`): the meals in it, the groups the player prepares him for, whether he was told to leave, and since which day he only waits for that order.
#[derive(Debug, Clone, PartialEq)]
pub struct ExplorerBag {
    pub meals: i64,
    pub groups: i64,
    pub ordered: bool,
    pub ready_on: Option<i64>,
}

impl ExplorerBag {
    /// The meals it still waits for.
    pub fn lacking(&self, meals_per_group: i64) -> i64 {
        (self.groups * meals_per_group - self.meals).max(0)
    }
}

impl Building {
    /// The room a hub has open with the workers present (`stockRoomOf`, resourceRoleQueries.js); none without a ceiling.
    pub fn room(&self) -> Option<i64> {
        let built = self.max_stock?;
        Some(self.room_posts.map_or(built, |posts| built * self.workers.unwrap_or(0).clamp(0, posts) / posts))
    }

    /// The places of a hub its missing workers would open (`closedCapacityOf`, HubStorageOrdersPolicy.js): none in the others.
    pub fn closed_room(&self) -> i64 {
        self.max_stock.zip(self.room()).map_or(0, |(built, open)| built - open)
    }

    /// Its explorer's bag, new when it was never opened.
    pub fn bag(&self) -> ExplorerBag {
        self.explorer_bag.clone().unwrap_or(ExplorerBag { meals: 0, groups: 1, ordered: false, ready_on: None })
    }

    /// How many of its people do this of their free time.
    pub fn at_free_activity(&self, activity: &str) -> i64 {
        self.free_time.as_ref().and_then(|doing| doing.get(activity)).copied().unwrap_or(0)
    }

    /// How many gather, food or wood: those the sharing of the treasure pays (`gatherersIn`).
    pub fn gatherers(&self) -> i64 {
        self.at_free_activity("forage") + self.at_free_activity("wood")
    }

    /// The people an illness keeps in bed.
    pub fn bedridden(&self) -> &[String] {
        self.outbreak.as_ref().filter(|outbreak| outbreak.work_percent == 0).map_or(&[], |outbreak| &outbreak.sick)
    }

    /// How many of its people can do nothing else today: an illness keeps them in bed, or they fight a fire.
    pub fn taken_up(&self) -> i64 {
        (self.bedridden().len() + self.at_fire.iter().filter(|id| !self.bedridden().contains(id)).count()) as i64
    }

    pub fn is_taken_up(&self, id: &String) -> bool {
        self.bedridden().contains(id) || self.at_fire.contains(id)
    }

    /// What an illness that does not keep someone in bed leaves of his work, in percent (`workWhenAiling`): the bedridden are counted apart. Nothing for who fights a fire.
    pub fn work_when_ailing(&self, id: &str) -> i64 {
        if self.at_fire.iter().any(|one| one == id) {
            return 0;
        }
        self.outbreak.as_ref().filter(|outbreak| outbreak.work_percent > 0 && outbreak.sick.iter().any(|sick| sick == id)).map_or(100, |outbreak| outbreak.work_percent)
    }
}

/// An explorer's journey (`ExpeditionPolicy.js`): the groups he took provisions for, a city for each, the cities he has been to and the groups that will come.
#[derive(Debug, Clone, PartialEq)]
pub struct Expedition {
    pub citizen_id: String,
    pub city_id: String,
    pub left: i64,
    pub reaches: i64,
    pub back: i64,
    pub groups: i64,
    pub visited: i64,
    pub found: i64,
    /// The one house it is for, when the property company looks for tenants.
    pub place_id: Option<String>,
}

/// What a house keeps of its last explorer, and the day he came home (`comeHome`, ExpeditionPolicy.js): nobody prepares the next journey that day.
#[derive(Debug, Clone, PartialEq)]
pub struct ExplorerBack {
    pub turn: i64,
    pub citizen_id: String,
    pub city_id: String,
    pub groups: i64,
    pub found: i64,
    pub place_id: Option<String>,
}

/// A group that came to live in a house, or left it (with the cause).
#[derive(Debug, Clone, PartialEq)]
pub struct Move {
    pub turn: i64,
    pub count: i64,
    pub cause: Option<String>,
    /// Every distress the house was in when they left it; none for a group that came.
    pub causes: Vec<String>,
}

/// The people of a house who died on one day, counted by cause.
#[derive(Debug, Clone, PartialEq)]
pub struct Deaths {
    pub turn: i64,
    pub causes: BTreeMap<String, i64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Ban {
    pub until: i64,
    pub remaining: i64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct HubLink {
    pub distributor_id: String,
    pub x: i64,
    pub y: i64,
    pub allocated: Stock,
}

/// What a building lost of a good in a month, for one cause. Food of nature is in portions, the rest in units.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Loss {
    pub good: String,
    /// Counted from the first month of the game.
    pub month: i64,
    pub units: i64,
    pub cause: String,
    /// Why it had not been sold; none for what was not to be sold.
    pub unsold: Option<String>,
}

/// What a supply turn leaves on a building for the screens to tell.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Marks {
    pub is_collecting: bool,
    pub collected_by_hub: bool,
    pub distributor_too_far: bool,
    pub no_sources_nearby: bool,
    pub sale_window_open: bool,
    pub unmet_demand: i64,
    /// `(year, month_index)` of the last goods bought or collected.
    pub last_transaction: Option<(i64, i64)>,
    /// `(year, month_index, units)` drawn from a hub in its last month of activity.
    pub last_outflow: Option<(i64, i64, i64)>,
    /// `(reason, category, turn)`.
    pub transfer_refusal: Option<(String, String, i64)>,
    pub collection_refusals: Option<CollectionRefusals>,
    pub hub_emptying: BTreeMap<String, String>,
    /// `(amount, turn)` of the last collection of each good from a producer.
    pub activity_collected: BTreeMap<String, (i64, i64)>,
    pub failed_sale: Option<FailedSale>,
    pub carry_over: Option<CarryOver>,
    pub last_collection: Option<Stock>,
    pub sales_to_hub: Vec<Sale>,
    /// Its sales straight to a market, one line a good and a market.
    pub sales_to_distributor: Vec<Sale>,
    /// What it brought itself to the houses, one line a good; they are not named (`buyer_id` is empty).
    pub sales_to_houses: Vec<Sale>,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct CollectionRefusals {
    pub hub_reason: Option<String>,
    /// Good to `(waiting, limits by reason, turn)`.
    pub goods: BTreeMap<String, (i64, BTreeMap<String, i64>, i64)>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct FailedSale {
    pub year: i64,
    pub month_index: i64,
    pub units: i64,
    pub cause: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CarryOver {
    pub year: i64,
    pub stocks: Stock,
    pub harvested: Stock,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Sale {
    pub year: i64,
    pub category: String,
    pub quantity: i64,
    pub count: i64,
    pub buyer_id: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Outcome {
    pub month: i64,
    pub demand: f64,
    pub taken: i64,
    pub total_unfed: i64,
    /// What is left of the last unit opened, for the months to come (`MonthlyNeedPolicy.js`); none for the meals, whose baskets the table keeps.
    pub ahead: Option<f64>,
    pub categories_taken: Vec<String>,
    pub taken_by_category: BTreeMap<String, i64>,
    /// The same units by the circuit they came by, for the goods followed from their producer; empty for the others.
    pub taken_by_circuit: BTreeMap<String, Circuits>,
}

/// What a consumer missed of one need over a month, the last day counted apart so that a later pass of that day replaces it.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Missed {
    pub unpaid: i64,
    pub shortage: i64,
    pub turn: Option<i64>,
    pub day_unpaid: i64,
    pub day_shortage: i64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ShortfallMonth {
    pub year: i64,
    pub month_index: i64,
    pub by_need: BTreeMap<String, Missed>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Shortfalls {
    pub current: ShortfallMonth,
    pub previous: Option<ShortfallMonth>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CutOff {
    pub year: i64,
    pub month_index: i64,
    pub categories: Vec<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct HubTransfer {
    pub good: String,
    pub to_id: String,
    /// What is left to move.
    pub units: i64,
    /// `moving` or `blocked`.
    pub state: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct StorageOrder {
    /// `accept`, `refuse`, `fetch` or `empty`.
    pub mode: String,
    pub max_percent: i64,
}

#[derive(Debug, Clone, Default)]
pub struct World {
    pub buildings: BTreeMap<String, Building>,
}

#[derive(Debug, Clone)]
pub struct Calendar {
    pub season: String,
    pub month: String,
    pub year: i64,
    pub month_index: i64,
    pub turn: i64,
    pub days_per_month: i64,
}

impl Calendar {
    /// The number of the month since the game began, the first one being 1 (`monthNumberOf` in `TimeCalendar.js`): what a record of a month is dated with.
    pub fn month_number(&self) -> i64 {
        self.year * MONTHS_PER_YEAR + self.month_index + 1
    }

    pub fn text(&self, unit: &str) -> Result<&str, PriceError> {
        match unit {
            "season" => Ok(&self.season),
            "month" => Ok(&self.month),
            _ => Err(PriceError::new(format!("the calendar has no named \"{unit}\""))),
        }
    }

    pub fn number(&self, unit: &str) -> Result<i64, PriceError> {
        match unit {
            "year" => Ok(self.year),
            "month" | "monthIndex" => Ok(self.month_index),
            "turn" | "totalDays" => Ok(self.turn),
            _ => Err(PriceError::new(format!("the calendar has no counted \"{unit}\""))),
        }
    }
}

/// Whether a catalog schedule (`ResourceSchedulePolicy.js`) opens at this turn; no schedule never does.
pub fn matches(schedule: &Value, calendar: &Calendar) -> Result<bool, PriceError> {
    if schedule.is_null() {
        return Ok(false);
    }
    let whole = |value: &Value| value.as_i64().ok_or_else(|| PriceError::new(format!("a schedule needs a whole number, got {value}")));
    let unit = schedule["unit"].as_str().ok_or_else(|| PriceError::new("a schedule names no unit".to_owned()))?;
    if unit == "always" {
        return Ok(true);
    }
    if let Some(values) = schedule["values"].as_array() {
        if values.iter().all(Value::is_string) {
            let current = calendar.text(unit)?;
            return Ok(values.iter().any(|value| value == current));
        }
        let current = calendar.number(unit)?;
        return Ok(values.iter().any(|value| value.as_i64() == Some(current)));
    }
    let interval = whole(&schedule["interval"])?;
    let offset = if schedule["offset"].is_null() { 0 } else { whole(&schedule["offset"])? };
    Ok(interval > 0 && (calendar.number(unit)? - offset).rem_euclid(interval) == 0)
}

pub fn distance(a: &Building, b: &Building) -> i64 {
    (a.x - b.x).abs() + (a.y - b.y).abs()
}

/// The stock of a building written through a shape: the categories and the aggregate filed together.
/// The categories it does not hold yet are written as none; the other goods are left alone.
pub fn normalise(stock: &mut Stock, categories: &[&str], total_key: &str) {
    let total = stock.get(total_key).copied();
    for category in categories {
        let amount = stock.entry((*category).to_owned()).or_default();
        *amount = (*amount).max(0);
    }
    let sum = categories.iter().map(|category| stock[*category]).sum();
    stock.insert(total_key.to_owned(), total.map_or(sum, |total| total.max(0)));
}

pub fn amount_of(stock: &Stock, category: &str) -> i64 {
    stock.get(category).copied().unwrap_or(0)
}

/// Removes up to `amount` units of a category, the aggregate following.
pub fn take(stock: &mut Stock, category: &str, amount: i64, categories: &[&str], total_key: &str) {
    normalise(stock, categories, total_key);
    let available = amount_of(stock, category);
    let taken = available.min(amount.max(0));
    let total = stock[total_key];
    stock.insert(category.to_owned(), available - taken);
    stock.insert(total_key.to_owned(), (total - taken).max(0));
}

/// Adds units to a category, the aggregate following.
pub fn add(stock: &mut Stock, category: &str, amount: i64, categories: &[&str], total_key: &str) {
    normalise(stock, categories, total_key);
    let amount = amount.max(0);
    let held = amount_of(stock, category);
    let total = stock[total_key];
    stock.insert(category.to_owned(), held + amount);
    stock.insert(total_key.to_owned(), total + amount);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_hub_opens_its_room_with_its_workers() {
        let open = |workers, room_posts| Building { workers, max_stock: Some(2880), room_posts, ..Building::default() }.room();
        assert_eq!([None, Some(1), Some(3), Some(6), Some(9)].map(|workers| open(workers, Some(6))), [0, 480, 1440, 2880, 2880].map(Some));
        assert_eq!(open(None, None), Some(2880));
    }
}
