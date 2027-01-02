//! A fire: left alone it takes the building, the neighbours put it out with water near and lose their day, and the firefighters leave everybody at work. Needs the catalogs: `cargo test -- --ignored`.

mod common;

use common::*;
use serde_json::Value;
use urbanicompta_core::fires::{FireDay, Fires, fires_of_day};
use urbanicompta_core::people::{Citizen, Citizens};
use urbanicompta_core::price::PriceCatalog;
use urbanicompta_core::world::{Blaze, Building, World};

const PEOPLE: i64 = 12;

fn town() -> (World, Citizens) {
    let resident = |at: i64| Citizen {
        id: format!("citizen-{at:02}"), arrival_turn: 0, convergence: 0.5, sensitivity: 1.0, workplace_id: None, trade: None, health: 90.0, mental_health: 90.0, severe_months: 0, invalid: false,
    };
    let burning = Building { kind: "Sawmill".to_owned(), x: 0, road_count: 1, solidity: Some(100), blaze: Some(Blaze { strength: 25, since: 1, ..Blaze::default() }), ..Building::default() };
    let house = Building { kind: "House-Blue".to_owned(), x: 9, road_count: 1, level: 1, inhabitants: PEOPLE, solidity: Some(100), ..Building::default() };
    (World { buildings: [("house".to_owned(), house), ("sawmill".to_owned(), burning)].into() }, [("house".to_owned(), (0..PEOPLE).map(resident).collect())].into())
}

/// The days until nothing burns any more, and what the last one told. Nothing else happens: every draw spares.
fn burn(catalogs: &Value, world: &mut World, citizens: &Citizens) -> (i64, Fires) {
    let catalog = PriceCatalog::from_export(catalogs).expect("a complete catalog");
    for turn in 2..40 {
        let day = FireDay { turn, days_per_month: 5, drought: false };
        let told = fires_of_day(&catalog, world, citizens, &day, &mut || 0.9999).expect("a day of fires");
        if !told.out.is_empty() || !told.burnt.is_empty() {
            return (turn, told);
        }
    }
    panic!("the fire never ends");
}

#[test]
#[ignore = "needs the catalogs"]
fn a_fire_is_lost_without_water_put_out_by_the_neighbours_and_sooner_by_the_firefighters() {
    let catalogs = catalogs();
    let (mut world, citizens) = town();
    let (lost_on, told) = burn(&catalogs, &mut world, &citizens);
    assert_eq!((told.burnt[0].building_id.as_str(), world.buildings["house"].at_fire.len()), ("sawmill", 0));

    let (mut world, citizens) = town();
    world.buildings.insert("pond".to_owned(), Building { kind: "Water-Piece".to_owned(), x: 1, ..Building::default() });
    let first = FireDay { turn: 1, days_per_month: 5, drought: false };
    let catalog = PriceCatalog::from_export(&catalogs).expect("a complete catalog");
    fires_of_day(&catalog, &mut world, &citizens, &first, &mut || 0.9999).expect("a day of fires");
    let helpers = whole(&catalogs["fires"]["FIRE_NEIGHBOURS"]["most"]);
    let house = &world.buildings["house"];
    assert_eq!((house.at_fire.len() as i64, house.taken_up(), house.work_when_ailing("citizen-00")), (helpers, helpers, 0));
    let (neighbours_on, told) = burn(&catalogs, &mut world, &citizens);
    assert_eq!(told.out, ["sawmill"]);
    assert!(world.buildings["sawmill"].solidity < Some(100) && world.buildings["house"].at_fire.is_empty());

    let (mut world, citizens) = town();
    world.buildings.insert("station".to_owned(), Building { kind: "FireStation".to_owned(), x: 20, road_count: 1, workers: Some(3), worker_need: Some(3), ..Building::default() });
    fires_of_day(&catalog, &mut world, &citizens, &first, &mut || 0.9999).expect("a day of fires");
    assert!(world.buildings["house"].at_fire.is_empty(), "the firefighters are enough: nobody else stops working");
    let (firefighters_on, told) = burn(&catalogs, &mut world, &citizens);
    assert_eq!(told.out, ["sawmill"]);
    assert!(firefighters_on < neighbours_on && neighbours_on < lost_on, "{firefighters_on}, {neighbours_on}, {lost_on}");
}
