//! What the city made, needed and used up in a day, in what the player counts it in. Needs the catalogs: `cargo test -- --ignored`.

mod common;

use std::collections::BTreeMap;

use urbanicompta_core::goods_day::goods_of_day;
use urbanicompta_core::price::PriceCatalog;
use urbanicompta_core::turn::Event;
use urbanicompta_core::world::{Building, Drank, Fire, MealTable, World};
use common::*;
use serde_json::json;

#[test]
#[ignore = "needs the catalogs"]
fn a_day_is_told_in_meals_cubic_metres_and_logs() {
    let catalogs = catalogs();
    let catalog = PriceCatalog::from_export(&catalogs).expect("a complete catalog");
    let portions = catalogs["meals"]["PORTIONS_PER_MEAL"].as_i64().expect("the portions of a meal");
    let meals = |kind: &str, count: i64| BTreeMap::from([(kind.to_owned(), count * portions)]);
    let table = MealTable {
        brought: meals("fish", 3),
        eaten: BTreeMap::from([("fish".to_owned(), portions), ("wheat".to_owned(), portions)]),
        hunger: ["a", "b"].map(|id| (id.to_owned(), 0)).into(),
        drank: Drank { clean: 100, raw: 100, ..Drank::default() },
        fire: Fire { asked: 50, burnt: 25, brought: 500, ..Fire::default() },
        ..MealTable::default()
    };
    let house = Building { kind: "House-Blue".to_owned(), inhabitants: 2, meal_table: Some(table), ..Building::default() };
    let world = World { buildings: [("home".to_owned(), house)].into() };
    let events = [Event::Made { category: "wheat".to_owned(), quantity: 4 }, Event::Made { category: "firewood".to_owned(), quantity: 2 }];
    let day = goods_of_day(&catalog, &world, &events, 5, 1, 0).expect("the day")["details"].clone();

    // Four baskets of a month of five days; two logs of the splitter and one gathered by hand.
    assert_eq!(day["made"], json!({ "firewood": 3.0, "fish": 3.0, "wheat": 20.0 }));
    assert_eq!(day["used"], json!({ "firewood": 0.05, "fish": 1.0, "wheat": 1.0 }));
    // Whoever lacked some still needed it: the water asked is twice each of the two drinks.
    let (clean, raw) = (day["drunk"]["clean"].as_f64(), day["drunk"]["raw"].as_f64());
    assert_eq!(clean, raw);
    let asked: Vec<f64> = day["asked"].as_object().expect("needs").values().filter_map(|amount| amount.as_f64()).collect();
    assert_eq!(asked.len(), 3);
    for wanted in [2.0, 0.1, clean.expect("filtered water") * 2.0] {
        assert!(asked.contains(&wanted), "{wanted} in {asked:?}");
    }
}
