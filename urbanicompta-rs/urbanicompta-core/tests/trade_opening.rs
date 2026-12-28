//! Parity of the opening of a trade (`tests/parity/tradeOpening.test.js`): the same city opens the same partners, for the same goods.
//! On demand: `TRADE_OPENING_OUT=$PWD/tests/parity/reference/trade-opening.json pnpm test tests/parity/tradeOpening`, `pnpm catalog:export`,
//! then `cargo test -- --ignored`.

mod common;

use std::collections::BTreeMap;

use common::world::building_of;
use common::*;
use urbanicompta_core::price::PriceCatalog;
use urbanicompta_core::trade_opening::{Grounds, Opening, collected_over};
use urbanicompta_core::world::World;
use serde_json::{Value, json};

#[test]
#[ignore = "needs the generated scenario and the catalogs"]
fn the_partners_open_as_in_js() {
    let scenario = read(&format!("{ROOT}/tests/parity/reference/trade-opening.json"));
    let catalogs = catalogs();
    let catalog = PriceCatalog::from_export(&catalogs).expect("a catalog");
    let goods = |value: &Value| list(value).iter().map(|good| good.as_str().expect("a good").to_owned()).collect::<Vec<_>>();
    for (at, city) in list(&scenario["cities"]).iter().enumerate() {
        let world = World { buildings: list(&city["rows"]).iter().map(building_of).collect(), ..World::default() };
        let collected: BTreeMap<String, i64> = object(&city["collected"]).iter().map(|(good, units)| (good.clone(), whole(units))).collect();
        let grounds = Grounds::of(&catalog, &world, collected).expect("grounds");
        for (entry, expected) in list(&catalogs["trade"]["TRADE_CATALOG"]).iter().zip(list(&city["openings"])) {
            let opening = Opening { sells: goods(&expected["sells"]), buys: goods(&expected["buys"]), open: expected["open"].as_bool().expect("open or not") };
            assert_eq!(grounds.opening_of(entry).expect("an opening"), opening, "city {at}, partner {}", entry["cityId"]);
        }
    }
}

#[test]
fn what_was_collected_is_read_over_the_closed_months_only() {
    let row = |month: i64, kind: &str| json!({ "transactionType": kind, "foodType": "wheat", "quantity": 5, "year": 1, "month": month });
    // A market bought 5 units: 2 straight from the field, 3 from the granary that had collected them.
    let mut market = row(0, "source_to_distributor");
    market["circuits"] = json!({ "direct": 2, "hub": 3 });
    let rows = [row(0, "source_to_hub"), row(3, "source_to_hub"), row(3, "hub_to_building"), row(4, "source_to_hub"), market];
    assert_eq!(collected_over(&rows, 16, 12).expect("units").get("wheat"), Some(&12));
    assert_eq!(collected_over(&rows, 16, 2).expect("units").get("wheat"), Some(&5));
}
