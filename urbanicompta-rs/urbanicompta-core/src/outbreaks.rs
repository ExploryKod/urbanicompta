//! The illnesses the water and the cold give (`RunOutbreaks.js`): who falls ill, for how long, and who dies of it.

use std::collections::BTreeMap;

use serde_json::Value;

use crate::castle::CastleDay;
use crate::people::{Citizens, house_ids};
use crate::price::{PriceCatalog, PriceError};
use crate::world::{Deaths, MealTable, Outbreak, World};

fn error(message: String) -> PriceError {
    PriceError::new(message)
}

/// What a house risks on a day, in the order it is drawn (`illnessRisksOf`): its waters, then the cold, by the days it has lasted. The illness and the chance to catch it in a month, in percent.
/// `old_well`: they drink from the castle's, whose illnesses come on their own days.
fn risks_of<'c>(catalog: &'c PriceCatalog, table: &MealTable, old_well: bool) -> Result<Vec<(&'c str, i64)>, PriceError> {
    let list = |name: &str| catalog.figure("outbreaks", name)?.as_array().ok_or_else(|| error(format!("outbreaks.{name} is no list")));
    let told = |risk: &'c Value| -> Result<(&'c str, i64), PriceError> {
        let illness = risk["illness"].as_str().zip(risk["monthlyChancePercent"].as_i64());
        illness.ok_or_else(|| error(format!("{risk} names no illness or no chance to catch it")))
    };
    let mut risks = Vec::new();
    for risk in list("WATER_RISKS")? {
        let drunk = match risk["drink"].as_str() {
            Some("raw") => table.drank.raw,
            Some("boiled") => table.drank.boiled,
            _ => return Err(error(format!("{} is no water that makes ill", risk["drink"]))),
        };
        if drunk > 0 && !old_well {
            risks.push(told(risk)?);
        }
    }
    let cold = list("COLD_RISKS")?.iter().rfind(|risk| risk["fromColdDays"].as_i64().is_some_and(|from| table.fire.cold >= from));
    if let Some(risk) = cold {
        risks.push(told(risk)?);
    }
    Ok(risks)
}

/// A day of the illnesses, once the houses have drunk and lit their fire, in the order of their ids: an outbreak that has lasted its days ends, and the frailest of the sick may die of it; a house that
/// has none may catch one. Returns how many died, by cause.
pub fn run_outbreaks(
    catalog: &PriceCatalog,
    world: &mut World,
    citizens: &mut Citizens,
    turn: i64,
    days_per_month: i64,
    deaths_enabled: bool,
    castle: &CastleDay,
    random: &mut impl FnMut() -> f64,
) -> Result<BTreeMap<String, i64>, PriceError> {
    let illnesses = catalog.figure("outbreaks", "OUTBREAKS")?;
    let figure = |illness: &str, name: &str| -> Result<i64, PriceError> {
        illnesses[illness][name].as_i64().ok_or_else(|| error(format!("the illness \"{illness}\" gives no {name}")))
    };
    let mut deaths = BTreeMap::new();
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
        // The water of the castle's well, in every house that drank from it: others than the last time, and it takes the place of a lighter illness. Filtered water spares the house.
        let drank_there = house.meal_table.as_ref().is_some_and(|table| table.drank.raw + table.drank.boiled > 0);
        if let Some(caught) = castle.sickness.filter(|_| drank_there) {
            let residents: Vec<&String> = citizens.get(&id).into_iter().flatten().map(|citizen| &citizen.id).collect();
            let sick: Vec<String> = (0..residents.len())
                .map(|at| residents[(at + caught.spared) % residents.len()])
                .filter(|resident| present.iter().any(|(_, person)| person == *resident))
                .take(caught.people)
                .cloned()
                .collect();
            if !sick.is_empty() {
                let (work_percent, days) = (figure(caught.illness, "workPercent")?, figure(caught.illness, "days")?);
                house.outbreak = Some(Outbreak { illness: caught.illness.to_owned(), work_percent, since: turn, until: turn + days, sick });
            }
            continue;
        }
        if let Some(over) = house.outbreak.take_if(|outbreak| outbreak.until <= turn) {
            let chance = figure(&over.illness, "deathChancePercent")?;
            if deaths_enabled && chance > 0 && !founders && random() * 100.0 < chance as f64 {
                let cause = illnesses[&over.illness]["deathCause"].as_str().ok_or_else(|| error(format!("the illness \"{}\" names no cause of death", over.illness)))?;
                let residents = citizens.get_mut(&id).expect("the sick live there");
                residents.retain(|citizen| citizen.id != over.sick[0]);
                house.inhabitants = residents.len() as i64;
                let mut causes = house.last_deaths.take().filter(|last| last.turn == turn).map_or_else(BTreeMap::new, |last| last.causes);
                *causes.entry(cause.to_owned()).or_default() += 1;
                house.last_deaths = Some(Deaths { turn, causes });
                *deaths.entry(cause.to_owned()).or_default() += 1;
            }
            continue;
        }
        let Some(table) = house.meal_table.as_ref().filter(|_| house.outbreak.is_none() && !present.is_empty()) else { continue };
        // One draw for each risk, in order, until one is caught.
        let caught = risks_of(catalog, table, castle.grain.is_some())?.into_iter().find(|(_, chance)| random() * 100.0 * (days_per_month as f64) < *chance as f64);
        if let Some((illness, _)) = caught {
            // The order of the house among equals.
            present.sort_by(|a, b| a.0.total_cmp(&b.0));
            let sick = present.into_iter().take(figure(illness, "people")? as usize).map(|(_, person)| person).collect();
            house.outbreak = Some(Outbreak { illness: illness.to_owned(), work_percent: figure(illness, "workPercent")?, since: turn, until: turn + figure(illness, "days")?, sick });
        }
    }
    Ok(deaths)
}
