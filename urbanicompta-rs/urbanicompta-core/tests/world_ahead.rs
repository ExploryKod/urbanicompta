//! A hamlet that comes later than another finds the world the other has lived: its months and its years are read, never drawn anew
//! (`docs/gameplay/HAMLET_CLOCKS.md`).
//! On demand: `pnpm catalog:export` and the recorded month of the starter city, then `cargo test -- --ignored`.

mod common;

use common::*;
use serde_json::json;
use urbanicompta_core::choices::Choices;
use urbanicompta_core::price::PriceCatalog;

#[test]
#[ignore = "needs the generated scenario and the catalogs"]
fn a_month_already_lived_is_read_and_the_next_is_drawn() {
    let month = read(&format!("{ROOT}/tests/parity/reference/prefab-month.json"));
    let catalog = PriceCatalog::from_export(&catalogs()).expect("a catalog");
    let mut recorded = month["choices"].clone();
    let stands = i64::from(count(&recorded["worldMarket"]["monthKey"]));
    let year = i64::from(count(&recorded["climate"]["year"]));
    let opening = (year + 1) * 12;
    let mut dear = recorded["worldMarket"]["indices"].clone();
    for index in dear.as_object_mut().expect("indices").values_mut() {
        *index = json!(1.75);
    }
    recorded["worldMarket"]["ahead"] = (stands + 1..=opening).map(|key| (key.to_string(), dear.clone())).collect::<serde_json::Map<_, _>>().into();
    let known = json!({ (year + 1).to_string(): { "phase": "poor", "harvestFactor": 0.5 } });
    recorded["climate"]["ahead"] = known.clone();
    recorded["worldClimate"]["ahead"] = known;
    let mut choices = Choices::from_json(&recorded).expect("the choices");

    let prices = choices.world_prices(&catalog, opening, &mut || unreachable!("no draw"), &mut || unreachable!("no draw")).expect("the prices");
    assert!(prices.values().all(|&index| index == 1.75), "the prices the other hamlet lived");
    let factor = choices.new_climate(&catalog, year + 1, &mut || unreachable!("no draw")).expect("the climate");
    assert_eq!((factor, choices.climate_phase()), (Some(0.5), "poor"), "the year the other hamlet lived");

    let mut draws = 0;
    let mut random = || {
        draws += 1;
        Ok(0.5)
    };
    choices.world_prices(&catalog, opening + 1, &mut random, &mut || unreachable!("the year is known")).expect("the prices");
    assert!(draws > 0, "nobody lived the month after: it is drawn");
}
