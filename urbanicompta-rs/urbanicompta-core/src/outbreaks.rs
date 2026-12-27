//! The illnesses the raw water gives (`RunOutbreaks.js`): who falls ill, for how long, and who dies of it.

use std::collections::BTreeMap;

use serde_json::Value;

use crate::people::{Citizens, house_ids};
use crate::price::{PriceCatalog, PriceError};
use crate::world::{Deaths, Outbreak, World};

fn error(message: String) -> PriceError {
    PriceError::new(message)
}

/// A day of the illnesses, once the houses have drunk, in the order of their ids: an outbreak that has lasted its days ends, and the frailest of the sick may die of it; a house that drank raw
/// water and has none may catch one. Returns how many died.
pub fn run_outbreaks(
    catalog: &PriceCatalog,
    world: &mut World,
    citizens: &mut Citizens,
    turn: i64,
    days_per_month: i64,
    deaths_enabled: bool,
    random: &mut impl FnMut() -> f64,
) -> Result<i64, PriceError> {
    let illnesses = catalog.figure("outbreaks", "OUTBREAKS")?;
    let raw_water = catalog.figure("outbreaks", "RAW_WATER_OUTBREAK")?.as_str().ok_or_else(|| error("the illness of the raw water has no name".to_owned()))?;
    let figure = |illness: &str, name: &str| -> Result<i64, PriceError> {
        illnesses[illness][name].as_i64().ok_or_else(|| error(format!("the illness \"{illness}\" gives no {name}")))
    };
    let mut deaths = 0;
    for id in house_ids(catalog, world)? {
        let house = world.buildings.get_mut(&id).expect("a house");
        let founders = catalog.category_of(&house.kind)?.is_some_and(|category: &Value| category["outsideHealth"] == true);
        let traveller = house.expedition.as_ref().map(|trip| trip.citizen_id.clone());
        let mut present: Vec<(f64, String)> =
            citizens.get(&id).into_iter().flatten().filter(|citizen| Some(&citizen.id) != traveller.as_ref()).map(|citizen| (citizen.health, citizen.id.clone())).collect();
        if let Some(outbreak) = house.outbreak.as_mut() {
            outbreak.sick.retain(|sick| present.iter().any(|(_, person)| person == sick));
        }
        house.outbreak = house.outbreak.take().filter(|outbreak| !outbreak.sick.is_empty());
        match house.outbreak.take_if(|outbreak| outbreak.until <= turn) {
            Some(over) => {
                let may_die = deaths_enabled && !founders;
                if may_die && random() * 100.0 < figure(&over.illness, "deathChancePercent")? as f64 {
                    let cause = illnesses[&over.illness]["deathCause"].as_str().ok_or_else(|| error(format!("the illness \"{}\" names no cause of death", over.illness)))?;
                    let residents = citizens.get_mut(&id).expect("the sick live there");
                    residents.retain(|citizen| citizen.id != over.sick[0]);
                    house.inhabitants = residents.len() as i64;
                    let mut causes = house.last_deaths.take().filter(|last| last.turn == turn).map_or_else(BTreeMap::new, |last| last.causes);
                    *causes.entry(cause.to_owned()).or_default() += 1;
                    house.last_deaths = Some(Deaths { turn, causes });
                    deaths += 1;
                }
            }
            None if house.outbreak.is_none() && !present.is_empty() && house.meal_table.as_ref().is_some_and(|table| table.drank.raw > 0) => {
                if random() * 100.0 * (days_per_month as f64) < figure(raw_water, "monthlyChancePercent")? as f64 {
                    // The order of the house among equals.
                    present.sort_by(|a, b| a.0.total_cmp(&b.0));
                    let sick = present.into_iter().take(figure(raw_water, "people")? as usize).map(|(_, person)| person).collect();
                    house.outbreak = Some(Outbreak { illness: raw_water.to_owned(), since: turn, until: turn + figure(raw_water, "days")?, sick });
                }
            }
            None => {}
        }
    }
    Ok(deaths)
}
