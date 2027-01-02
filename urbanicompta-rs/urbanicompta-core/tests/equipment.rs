//! What a house is equipped with: it waits for a workshop, for its money, then works as long as it has what it runs on; and the logs kept ahead for the winter. Needs the catalogs: `cargo test -- --ignored`.

mod common;

use std::collections::BTreeMap;

use common::*;
use urbanicompta_core::collect::Sellers;
use urbanicompta_core::distribute::Households;
use urbanicompta_core::equipment::switch_on;
use urbanicompta_core::harvest::Conditions;
use urbanicompta_core::price::{PriceCatalog, PriceError};
use urbanicompta_core::serving::Market;
use urbanicompta_core::turn::{Economy, Event, Turn, run};
use urbanicompta_core::world::{Building, Calendar, Outcome, World, amount_of};

/// Every unit costs ten euros, and every household holds the same purse.
struct Purse(i64);

const PRICE: i64 = 1000;

impl Market for Purse {
    fn lot_price(&self, _: &World, _: &str, _: &str, _: i64) -> Result<Option<f64>, PriceError> {
        Ok(Some(PRICE as f64))
    }
    fn external_clients(&self, _: &str) -> Vec<String> {
        Vec::new()
    }
}

impl Sellers for Purse {
    fn selling_price(&self, _: &World, _: &str, _: &str) -> Result<i64, PriceError> {
        Ok(PRICE)
    }
}

impl Households for Purse {
    fn funds_of(&self, _: &str) -> Result<i64, PriceError> {
        Ok(self.0)
    }
    fn is_service_cut_off(&self, _: &str, _: &str, _: i64, _: i64) -> Result<bool, PriceError> {
        Ok(false)
    }
    fn order(&self, _: &str, houses: &[(&str, i64)]) -> Result<Vec<String>, PriceError> {
        Ok(houses.iter().map(|(id, _)| (*id).to_owned()).collect())
    }
}

impl Economy for Purse {
    fn purchasing_power(&self, _: &str) -> Result<i64, PriceError> {
        Ok(self.0)
    }
}

const TURN: i64 = 62;
const PEOPLE: i64 = 6;

fn staffed(kind: &str, x: i64) -> Building {
    Building { kind: kind.to_owned(), x, road_count: 1, workers: Some(50), worker_need: Some(1), ..Building::default() }
}

fn house(level: i64, x: i64) -> Building {
    Building { level, inhabitants: PEOPLE, worker_need: Some(0), lived_in_since: Some(0), ..staffed("House-Blue", x) }
}

fn play(catalog: &PriceCatalog, world: &mut World, purse: i64) -> Vec<Event> {
    let calendar = Calendar { season: "spring".to_owned(), month: "march".to_owned(), year: 1, month_index: 2, turn: TURN, days_per_month: 5 };
    let conditions = Conditions { yield_factors: BTreeMap::new(), deal_volumes: BTreeMap::new() };
    let reach = ["firewood".to_owned()];
    let turn = Turn { calendar: &calendar, day_in_month: 3, days_per_month: 5, conditions: &conditions, reach_categories: &reach, needs: &[] };
    run(catalog, world, &Purse(purse), &turn).expect("a day of supply")
}

#[test]
#[ignore = "needs the catalogs"]
fn an_equipment_comes_from_a_workshop_to_who_can_pay_it_and_runs_on_what_it_needs() {
    let exported = catalogs();
    let catalog = PriceCatalog::from_export(&exported).expect("a complete catalog");
    let kept = whole(&exported["equipment"]["KEPT_PER_PERSON"]) * 100 * PEOPLE;
    let ordering = Building { equipment_orders: [("fridge".to_owned(), "sent".to_owned())].into(), ..house(2, 0) };
    let mut world = World { buildings: [("house".to_owned(), ordering)].into() };
    let state = |world: &World| world.buildings["house"].equipment_orders.get("fridge").cloned();

    play(&catalog, &mut world, 0);
    assert_eq!(state(&world).as_deref(), Some("no_workshop"));
    world.buildings.insert("workshop".to_owned(), staffed("Factory-Equipment", 3));
    play(&catalog, &mut world, 0);
    assert_eq!(state(&world).as_deref(), Some("no_stock"));
    world.buildings.get_mut("workshop").expect("the workshop").stocks.insert("fridge".to_owned(), 2);
    play(&catalog, &mut world, PRICE + kept - 1);
    assert_eq!(state(&world).as_deref(), Some("no_money"));
    let events = play(&catalog, &mut world, PRICE + kept);
    assert_eq!((state(&world), world.buildings["house"].equipment.get("fridge"), amount_of(&world.buildings["workshop"].stocks, "fridge")), (None, Some(&TURN), 1));
    let sold = events.iter().find_map(|event| match event {
        Event::Delivered { distributor_id, transfers } if distributor_id == "workshop" => Some(transfers[0].unit_price),
        _ => None,
    });
    assert_eq!(sold, Some(Some(PRICE)));

    // A fridge without energy is a cupboard.
    let month = 20;
    let working = |world: &mut World| {
        switch_on(&catalog, world, month).expect("the equipment");
        world.buildings["house"].equipped.clone().expect("a house with an equipment")
    };
    let off = working(&mut world);
    assert!(off.working.is_empty() && off.gathered_life_factor == 1);
    let lit = Outcome { month, demand: 1.0, taken: 1, total_unfed: 0, ahead: None, categories_taken: vec!["energy".to_owned()], taken_by_category: BTreeMap::new(), taken_by_circuit: BTreeMap::new() };
    world.buildings.get_mut("house").expect("the house").outcomes.insert("lastEnergyConsumption".to_owned(), lit);
    let on = working(&mut world);
    assert!(on.working == ["fridge"] && on.gathered_life_factor > 1);
}

/// The logs of the month for everybody, then those of the winter for who has money to spare; they rot sooner under canvas.
#[test]
#[ignore = "needs the catalogs"]
fn a_house_stocks_its_wood_for_the_winter_once_it_can_live_a_month() {
    let exported = catalogs();
    let catalog = PriceCatalog::from_export(&exported).expect("a complete catalog");
    let roles = exported["buildings"]["buildingCatalog"]["House-Blue"]["resourceRoles"].as_array().expect("its needs");
    let heat = roles.iter().find(|role| role["burntDaily"] == true).expect("its fire");
    let kept = whole(&heat["stockRoom"]["keptPerPerson"]) * 100 * PEOPLE;
    let stocked = |level: i64, purse: i64| {
        let splitter = Building { stocks: [("firewood".to_owned(), 40)].into(), ..staffed("Lumberjack", 2) };
        let mut world = World { buildings: [("house".to_owned(), house(level, 0)), ("splitter".to_owned(), splitter)].into() };
        play(&catalog, &mut world, purse);
        amount_of(&world.buildings["house"].stocks, "firewood")
    };
    assert_eq!(stocked(0, PRICE), 1, "the month's log comes before the month's money");
    assert_eq!(stocked(0, 100 * PRICE + kept), whole(&heat["stockRoom"]["tent"]));
    assert_eq!(stocked(1, 100 * PRICE + kept), whole(&heat["stockRoom"]["house"]));

    let months = whole(&exported["resourceCategories"]["SHELF_LIFE_MONTHS"]["firewood"]);
    let left = |level: i64| {
        let old = Building { stocks: [("firewood".to_owned(), 3)].into(), stock_ages: [("firewood".to_owned(), vec![((TURN - months * 5 - 1) as u32, 3)])].into(), ..house(level, 0) };
        let mut world = World { buildings: [("house".to_owned(), old)].into() };
        play(&catalog, &mut world, 0);
        amount_of(&world.buildings["house"].stocks, "firewood")
    };
    assert_eq!((left(0), left(1)), (0, 3));
}
