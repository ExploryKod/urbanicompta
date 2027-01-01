//! What is lost keeps the reason why it had not been sold, until the next production. Needs the catalogs: `cargo test -- --ignored`.

mod common;

use std::collections::BTreeMap;

use urbanicompta_core::collect::Sellers;
use urbanicompta_core::distribute::Households;
use urbanicompta_core::harvest::Conditions;
use urbanicompta_core::losses::{EXPIRED, note_losses, note_unsold};
use urbanicompta_core::price::{PriceCatalog, PriceError};
use urbanicompta_core::serving::Market;
use urbanicompta_core::turn::{Economy, Event, Turn};
use urbanicompta_core::world::{Building, Calendar, Loss, World};
use common::*;

/// Every unit costs ten, and every buyer holds the same purse.
struct Purse(i64);

impl Market for Purse {
    fn lot_price(&self, _: &World, _: &str, _: &str, _: i64) -> Result<Option<f64>, PriceError> {
        Ok(Some(10.0))
    }
    fn external_clients(&self, _: &str) -> Vec<String> {
        Vec::new()
    }
}

impl Sellers for Purse {
    fn selling_price(&self, _: &World, _: &str, _: &str) -> Result<i64, PriceError> {
        Ok(10)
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

#[test]
#[ignore = "needs the catalogs"]
fn a_lost_good_says_why_it_had_not_been_sold() {
    let catalog = PriceCatalog::from_export(&catalogs()).expect("a complete catalog");
    let staffed = |kind: &str, x: i64| Building { kind: kind.to_owned(), x, road_count: 1, workers: Some(50), worker_need: Some(1), ..Building::default() };
    let farm = Building { stocks: BTreeMap::from([("egg".to_owned(), 8)]), ..staffed("Farm-Hens", 0) };
    let mut world = World { buildings: [("farm".to_owned(), farm)].into() };
    let calendar = Calendar { season: "summer".to_owned(), month: "july".to_owned(), year: 1, month_index: 6, turn: 90, days_per_month: 5 };
    let conditions = Conditions { yield_factors: BTreeMap::new(), deal_volumes: BTreeMap::new() };
    let turn = Turn { calendar: &calendar, day_in_month: 1, days_per_month: 5, conditions: &conditions, reach_categories: &[], needs: &[] };
    let reason = |world: &mut World, purse: i64| {
        note_unsold(&catalog, world, &Purse(purse), &turn).expect("the reasons");
        world.buildings["farm"].unsold["egg"].clone()
    };
    assert_eq!(reason(&mut world, 1000), "no_buyer");

    let granary = Building { max_stock: Some(100), ..staffed("Windmill-001", 1) };
    world.buildings.insert("granary".to_owned(), granary);
    assert_eq!(reason(&mut world, 1000), "waiting");
    assert_eq!(reason(&mut world, 9), "too_expensive");

    let month = calendar.month_number();
    let spoiled = [Event::Spoiled { building_id: "farm".to_owned(), category: "egg".to_owned(), quantity: 3 }];
    for _ in 0..2 {
        note_losses(&catalog, &mut world, &spoiled, &[], month).expect("the losses");
    }
    let lost = Loss { good: "egg".to_owned(), month, units: 6, cause: EXPIRED.to_owned(), unsold: Some("too_expensive".to_owned()) };
    assert_eq!(world.buildings["farm"].losses, [lost]);
    // Hens lay every month: what was lost the month before is no longer told.
    note_losses(&catalog, &mut world, &[], &[], month + 1).expect("the losses");
    assert!(world.buildings["farm"].losses.is_empty());
}
