//! Parity with the JS distribution and consumption (docs/perf.language.plan.md, P3): the same hand-outs and buildings after each drawn pass.
//! On demand: `DISTRIBUTE_OUT=$PWD/tests/parity/reference/distribute.json pnpm test tests/parity/distribute`, `pnpm catalog:export`, then
//! `cargo test -- --ignored`.

mod common;

use urbanicompta_core::collect::Sellers;
use urbanicompta_core::distribute::{Households, consume, distribute};
use urbanicompta_core::price::{PriceCatalog, PriceError};
use urbanicompta_core::producer_inputs::service_flows;
use urbanicompta_core::world::{Building, Calendar, Stock, World};
use common::world::{building_of, map_of};
use common::*;
use serde_json::{Value, json};

/// What the JS drew for this pass: prices and funds in centimes, cut-offs, the order of a service's queue.
struct Drawn<'v>(&'v Value);

impl Sellers for Drawn<'_> {
    fn selling_price(&self, _: &World, source_id: &str, category: &str) -> Result<i64, PriceError> {
        Ok(whole(&self.0["prices"][format!("{category} {source_id}")]))
    }
}

impl Households for Drawn<'_> {
    fn funds_of(&self, consumer_id: &str) -> Result<i64, PriceError> {
        Ok(whole(&self.0["funds"][consumer_id]))
    }
    fn is_service_cut_off(&self, house_id: &str, service: &str, _: i64, _: i64) -> Result<bool, PriceError> {
        Ok(self.0["cutOff"][format!("{service} {house_id}")].as_bool().expect("asked by the JS too"))
    }
    fn order(&self, rule: &str, _: &[(&str, i64)]) -> Result<Vec<String>, PriceError> {
        Ok(list(&self.0["order"][rule]).iter().map(|id| id.as_str().expect("an id").to_owned()).collect())
    }
}

/// Logs at one euro, and nobody who has a centime.
struct Penniless;

impl Sellers for Penniless {
    fn selling_price(&self, _: &World, _: &str, _: &str) -> Result<i64, PriceError> {
        Ok(100)
    }
}

impl Households for Penniless {
    fn funds_of(&self, _: &str) -> Result<i64, PriceError> {
        Ok(0)
    }
    fn is_service_cut_off(&self, _: &str, _: &str, _: i64, _: i64) -> Result<bool, PriceError> {
        Ok(false)
    }
    fn order(&self, _: &str, _: &[(&str, i64)]) -> Result<Vec<String>, PriceError> {
        panic!("no service is handed out")
    }
}

#[test]
#[ignore = "needs the catalogs"]
fn the_splitter_brings_its_logs_to_the_houses_and_the_city_pays_those_of_the_founders() {
    let catalog = PriceCatalog::from_export(&catalogs()).expect("a complete catalog");
    let home = |kind: &str| Building { kind: kind.to_owned(), inhabitants: 6, road_count: 1, ..Building::default() };
    let splitter = Building { workers: Some(1), worker_need: Some(2), stocks: Stock::from([("firewood".to_owned(), 10)]), ..home("Lumberjack") };
    let mut world = World {
        buildings: [("splitter", splitter), ("camp", home("House-Mayor")), ("poor", home("House-Red"))].map(|(id, one)| (id.to_owned(), one)).into(),
    };
    let calendar =
        Calendar { season: "winter".to_owned(), month: "january".to_owned(), year: 1, month_index: 0, turn: 60, days_per_month: 5 };
    let done = distribute(&catalog, &mut world, &Penniless, &Penniless, &calendar, "splitter", &["camp", "poor"], Some("firewood"), 5).expect("delivered");

    // The founders owe nothing for it and need no money; the others pay on delivery, or go without.
    assert!(!done.transfers.is_empty());
    assert!(done.transfers.iter().all(|one| one.consumer_id == "camp" && one.unit_price.is_none()), "{:?}", done.transfers);
    let units = done.transfers.len() as i64;
    let camp = &world.buildings["camp"];
    assert_eq!((camp.stocks["firewood"], camp.stocks["heat"]), (units, units));
    assert_eq!(camp.lots["firewood"], [("splitter".to_owned(), units)].into());
    assert_eq!(world.buildings["splitter"].stocks, Stock::from([("firewood".to_owned(), 10 - units)]));
    assert!(world.buildings["poor"].shortfall_of_supply.as_ref().is_some_and(|missed| missed.current.by_need["heat"].unpaid > 0));

    // At the month's end the city owes the whole price to the splitter, and what a house paid on delivery is not billed again.
    let row = |house: &str| json!({ "transactionType": "distributor_to_consumer", "fromId": "splitter", "toId": house, "foodType": "firewood", "quantity": 3, "price": 1, "year": 1, "month": 0 });
    let pays = |house: &str, good: &str| catalog.house_pays_for(&world.buildings[house].kind, good).map_err(|error| format!("{error:?}"));
    let billed = service_flows(&catalog, &[row("camp"), row("poor")], 1, 0, pays, |_, _| Ok(1.0)).expect("the month's bills");
    assert_eq!(billed.iter().map(|flow| (flow.house.as_str(), flow.units, flow.house_pays)).collect::<Vec<_>>(), [("camp", 3, false)]);
}

#[test]
#[ignore = "needs the generated scenario and the catalogs"]
fn the_distribution_does_what_the_js_does() {
    let scenario = read(&format!("{ROOT}/tests/parity/reference/distribute.json"));
    let catalog = PriceCatalog::from_export(&recorded_catalogs()).expect("a complete catalog");
    let mut world = World { buildings: list(&scenario["start"]).iter().map(building_of).collect() };
    let days_per_month = whole(&scenario["daysPerMonth"]) as u32;

    for (index, step) in list(&scenario["steps"]).iter().enumerate() {
        let date = &step["period"];
        let calendar = Calendar {
            season: text(date, "season").to_owned(),
            month: text(date, "month").to_owned(),
            year: whole(&date["year"]),
            month_index: whole(&date["monthIndex"]),
            turn: whole(&date["turn"]),
            days_per_month: i64::from(days_per_month),
        };
        let category = text(step, "category");
        let at = format!("step {index}, {category} at turn {}", calendar.turn);
        let reason = optional_text(&step["outcome"], "reason");
        if text(step, "kind") == "consume" {
            let done = consume(&catalog, &mut world, &calendar, text(step, "buildingId"), Some(category)).expect("consumed");
            assert_eq!(done, reason, "{at}");
        } else {
            for change in list(&step["changed"]) {
                let building = world.buildings.get_mut(text(change, "id")).expect("a building");
                building.stocks.extend(map_of(&change["stocks"], whole));
                building.stock_ages = map_of(&change["stockAges"], |batches| {
                    list(batches).iter().map(|batch| (whole(&batch[0]) as u32, whole(&batch[1]))).collect()
                });
            }
            let consumers: Vec<&str> = list(&step["consumerIds"]).iter().map(|id| id.as_str().expect("an id")).collect();
            let drawn = Drawn(step);
            let source = text(step, "sourceId");
            let done =
                distribute(&catalog, &mut world, &drawn, &drawn, &calendar, source, &consumers, Some(category), days_per_month)
                    .unwrap_or_else(|error| panic!("{at}: {error:?}"));
            assert_eq!(done.reason, reason, "{at} from {source}");
            let handed: Vec<(&str, &str, Option<i64>)> = done
                .transfers
                .iter()
                .map(|transfer| (transfer.consumer_id.as_str(), transfer.category.as_str(), transfer.unit_price))
                .collect();
            let expected: Vec<(&str, &str, Option<i64>)> = list(&step["outcome"]["transfers"])
                .iter()
                .map(|row| {
                    let price = row["unitPrice"].as_f64().map(|euros| (euros * 100.0).round() as i64);
                    (text(row, "consumerId"), text(row, "category"), price)
                })
                .collect();
            assert_eq!(handed, expected, "{at} from {source}");
        }
        for row in list(&step["after"]) {
            let (id, expected) = building_of(row);
            assert_eq!(world.buildings[&id], expected, "{id}, {at}");
        }
    }
}
