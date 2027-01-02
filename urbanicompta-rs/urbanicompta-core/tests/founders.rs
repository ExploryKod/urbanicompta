//! Parity of the days of the houses (`tests/parity/founders.test.js`): the same food gathered around the same houses, the same meals, the same hunger.
//! On demand: `FOUNDERS_OUT=$PWD/tests/parity/reference/founders.json pnpm test tests/parity/founders`, `pnpm catalog:export`, then
//! `cargo test -- --ignored`.

mod common;

use std::collections::BTreeMap;

use urbanicompta_core::employment::StaffingRule;
use urbanicompta_core::city_row::building_of;
use urbanicompta_core::founders::taxes_levied;
use urbanicompta_core::meals::{MealsDay, feed_houses, pack_provisions, work_percent};
use urbanicompta_core::people::Citizen;
use urbanicompta_core::price::PriceCatalog;
use urbanicompta_core::world::{Building, World};
use common::*;
use serde_json::{Value, json};

fn stocks_of(value: &Value) -> BTreeMap<String, i64> {
    object(value).iter().map(|(good, units)| (good.clone(), whole(units))).collect()
}

/// Wild food, by its kind and by its age.
fn wild(value: &Value) -> BTreeMap<String, Vec<i64>> {
    object(value).iter().map(|(kind, batches)| (kind.clone(), list(batches).iter().map(whole).collect())).collect()
}

#[test]
#[ignore = "needs the generated scenario and the catalogs"]
fn the_founders_live_the_same_days_as_in_js() {
    let scenario = read(&format!("{ROOT}/tests/parity/reference/founders.json"));
    let catalog = PriceCatalog::from_export(&catalogs()).expect("a catalog");
    let citizen = |id: &Value| Citizen {
        id: id.as_str().expect("an id").to_owned(),
        arrival_turn: 0,
        convergence: 0.5,
        sensitivity: 1.0,
        workplace_id: None,
        trade: None,
        health: 80.0,
        mental_health: 80.0,
        severe_months: 0,
        invalid: false,
    };
    let citizens: BTreeMap<String, Vec<Citizen>> =
        object(&scenario["people"]).iter().map(|(house, ids)| (house.clone(), list(ids).iter().map(citizen).collect())).collect();
    let houses = ["camp", "house-1", "house-2"];
    let mut checked = 0;
    for (number, game) in list(&scenario["games"]).iter().enumerate() {
        let mut world = World::default();
        for row in list(&game["start"]) {
            let kind = text(row, "type");
            let ceiling = catalog.max_stock(kind).expect("a ceiling").filter(|ceiling| ceiling.is_finite() && *ceiling > 0.0);
            let building = Building {
                kind: kind.to_owned(),
                max_stock: ceiling.map(|ceiling| ceiling as i64),
                room_posts: catalog.room_posts(kind).expect("the posts"),
                x: whole(&row["x"]),
                y: whole(&row["y"]),
                inhabitants: row["pop"].as_i64().unwrap_or(0),
                stocks: stocks_of(&row["stocks"]),
                planted: row["planted"] == true,
                stock_places: row["stockPlaces"].as_object().into_iter().flatten().map(|(zone, places)| (zone.clone(), stocks_of(places))).collect(),
                ..Building::default()
            };
            world.buildings.insert(text(row, "instanceId").to_owned(), building);
        }
        for (at, day) in list(&game["days"]).iter().enumerate() {
            if day["granary"].is_object() {
                let granary = world.buildings.get_mut("granary").expect("a granary");
                granary.workers = Some(whole(&day["granary"]["workers"]));
                granary.stocks = stocks_of(&day["granary"]["stocks"]);
            }
            for (house, delivered) in houses.iter().zip(list(&day["delivered"])) {
                let row = world.buildings.get_mut(*house).expect("a house");
                for (good, units) in stocks_of(delivered) {
                    *row.stocks.entry(good).or_default() += units;
                    *row.stocks.entry("food".to_owned()).or_default() += units;
                }
            }
            let foragers: Vec<i64> = list(&day["foragers"]).iter().map(whole).collect();
            let wood_gatherers: Vec<i64> = list(&day["woodGatherers"]).iter().map(whole).collect();
            let explorers: Vec<i64> = list(&day["explorers"]).iter().map(whole).collect();
            for at in [0, 1, 2] {
                // The journey, read by the reader of a row.
                let read = json!({ "id": "x", "type": "x", "x": 0, "y": 0, "roadCount": 0, "stocks": {}, "outbreak": day["houses"][at]["outbreak"], "expedition": day["houses"][at]["expedition"], "explorerBag": day["houses"][at]["bag"] });
                let house = world.buildings.get_mut(houses[at]).expect("a house");
                let read = building_of(&read).1;
                (house.expedition, house.explorer_bag, house.outbreak) = (read.expedition, read.explorer_bag, read.outbreak);
                *house.stocks.entry("water".to_owned()).or_default() += whole(&day["houses"][at]["water"]);
                for good in ["firewood", "heat"] {
                    *house.stocks.entry(good.to_owned()).or_default() += whole(&day["logs"][at]);
                }
                if at > 0 {
                    house.free_time = Some(BTreeMap::from([("forage".to_owned(), foragers[at]), ("wood".to_owned(), wood_gatherers[at]), ("explore".to_owned(), explorers[at])]));
                }
            }
            // The foragers and the explorer first, the others levy the taxes.
            let plan: Vec<StaffingRule> = list(&scenario["posts"])
                .iter()
                .map(|post| {
                    let kind = post.as_str().expect("a post").to_owned();
                    let limit = if post == &scenario["forager"] {
                        Some(foragers[0])
                    } else if post == &scenario["wood"] {
                        Some(wood_gatherers[0])
                    } else if post == &scenario["explorer"] {
                        Some(explorers[0])
                    } else {
                        None
                    };
                    StaffingRule { kind, priority: if limit.is_some() { 1 } else { 2 }, limit }
                })
                .collect();
            let fed = MealsDay {
                plan: &plan,
                forager_portions: whole(&game["foragerPortions"]),
                season: text(day, "season"),
                month_number: whole(&day["monthNumber"]),
                turn: whole(&day["turn"]),
                days_per_month: whole(&game["daysPerMonth"]),
                can_die: game["canDie"] == true,
                raw_water: day["rawWater"].as_bool().expect("whether there is raw water"),
                castle_grain: None,
            };
            feed_houses(&catalog, &mut world, &citizens, &fed).expect("a day");

            for (house, expected) in houses.iter().zip(list(&day["houses"])) {
                let at = format!("{house}, game {number}, day {at}");
                let row = &world.buildings[*house];
                // Read by the reader of a row, the rest of which does not matter.
                let read = json!({ "id": house, "type": row.kind, "x": 0, "y": 0, "roadCount": 0, "stocks": {}, "mealTable": expected["table"] });
                assert_eq!(row.meal_table, building_of(&read).1.meal_table, "{at}");
                assert_eq!(row.stocks["food"], whole(&expected["food"]), "the market's food, {at}");
                let ate = &row.outcomes["lastConsumption"];
                let held = |stocks: BTreeMap<String, i64>| stocks.into_iter().filter(|(_, units)| *units > 0).collect::<BTreeMap<_, _>>();
                let packed = pack_provisions(&catalog, &world, house, whole(&expected["asked"]), fed.days_per_month, fed.turn).expect("provisions");
                let by_js = &expected["provisions"];
                let packed_by_js = by_js.is_object().then(|| {
                    let read = json!({ "id": house, "type": row.kind, "x": 0, "y": 0, "roadCount": 0, "stocks": {}, "mealTable": by_js["fields"]["mealTable"] });
                    let left = by_js["reserve"].is_object().then(|| (text(&by_js["reserve"], "id").to_owned(), wild(&by_js["reserve"]["fields"]["wildReserve"])));
                    (whole(&by_js["meals"]), building_of(&read).1.meal_table.expect("a table"), held(stocks_of(&by_js["fields"]["stocks"])), left)
                });
                assert_eq!(packed.map(|packed| (packed.meals, packed.table, held(packed.stocks), packed.reserve)), packed_by_js, "the provisions, {at}");
                let by_js = &expected["consumption"];
                assert_eq!(
                    json!([ate.month, ate.demand as i64, ate.taken, ate.total_unfed, ate.categories_taken, ate.taken_by_category, ate.taken_by_circuit]),
                    json!([by_js["month"], by_js["demand"], by_js["taken"], by_js["totalUnfed"], by_js["categoriesTaken"], by_js["takenByCategory"], by_js["takenByCircuit"]]),
                    "{at}"
                );
                let (drunk, by_js) = (&row.outcomes["lastWaterConsumption"], &expected["drunk"]);
                assert_eq!(
                    json!([row.stocks.get("water").copied().unwrap_or(0), drunk.month, drunk.demand as i64, drunk.taken, drunk.total_unfed, drunk.categories_taken, drunk.taken_by_category]),
                    json!([expected["waterLeft"], by_js["month"], by_js["demand"], by_js["taken"], by_js["totalUnfed"], by_js["categoriesTaken"], by_js["takenByCategory"]]),
                    "the water, {at}"
                );
                let (burnt, by_js) = (&row.outcomes["lastHeatConsumption"], &expected["heated"]);
                assert_eq!(
                    json!([row.stocks["firewood"], burnt.month, burnt.demand as i64, burnt.taken, burnt.total_unfed, burnt.categories_taken, burnt.taken_by_category, burnt.taken_by_circuit]),
                    json!([expected["logsLeft"], by_js["month"], by_js["demand"], by_js["taken"], by_js["totalUnfed"], by_js["categoriesTaken"], by_js["takenByCategory"], by_js["takenByCircuit"]]),
                    "the fire, {at}"
                );
                assert_eq!(work_percent(&catalog, Some(row)),Ok(whole(&expected["workPercent"])), "{at}");
            }
            if day["granary"].is_object() {
                let by_js = &day["granary"]["after"];
                assert_eq!(world.buildings["granary"].wild_reserve, by_js.is_object().then(|| wild(by_js)), "the common reserve, game {number}, day {at}");
            }
            for (piece, held) in list(&day["wild"]).iter().enumerate() {
                assert_eq!(world.buildings.get(&format!("piece-{piece}")).map(|piece| piece.stocks.clone()), held.is_object().then(|| stocks_of(held)),"piece {piece}, game {number}, day {at}");
            }
            assert_eq!(taxes_levied(&catalog, &world, &plan).expect("a share"), whole(&day["taxes"]), "the taxes levied, game {number}, day {at}");
            checked += 1;
        }
    }
    assert!(checked > 1000, "only {checked} days compared");
}
