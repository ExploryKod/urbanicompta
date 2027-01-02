//! The fires of the city (`FireCatalog.js`): what makes the risk of each building, where one breaks out, how it grows and spreads, and who fights it. The firefighters of the working stations come
//! first; where they are missing or too few, the people around leave what they were doing for the day, as long as there is water near. Reasons: `docs/gameplay/FIRES.md`.

use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::equipment::hearth_of;
use crate::harvest::is_operational;
use crate::people::Citizens;
use crate::price::{PriceCatalog, PriceError};
use crate::world::{Blaze, Building, FireRisk, World, distance};

/// The service of the firefighters, as the houses ask for it.
const SERVICE: &str = "fire";
/// What a risk and a chance are counted out of.
const OUT_OF: f64 = 10_000.0;

fn error(message: String) -> PriceError {
    PriceError::new(format!("[fire] {message}"))
}

fn whole(value: &Value, what: &str) -> Result<i64, PriceError> {
    value.as_i64().ok_or_else(|| error(format!("{what} is no whole number")))
}

fn figure(catalog: &PriceCatalog, name: &str) -> Result<i64, PriceError> {
    whole(catalog.figure("fires", name)?, name)
}

/// What a day is played under. `drought`: the ponds are dry.
pub struct FireDay {
    pub turn: i64,
    pub days_per_month: i64,
    pub drought: bool,
}

/// A building lost to a fire, and who died in it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Burnt {
    pub building_id: String,
    pub dead: Vec<String>,
}

/// What a day of fires leaves to tell.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Fires {
    /// The fires that broke out, with the building each came from when it spread.
    pub started: Vec<(String, Option<String>)>,
    pub out: Vec<String>,
    pub burnt: Vec<Burnt>,
}

impl Fires {
    pub fn to_json(&self) -> Value {
        json!({
            "started": self.started.iter().map(|(id, from)| json!({ "id": id, "from": from })).collect::<Vec<_>>(),
            "out": self.out,
            "burnt": self.burnt.iter().map(|one| json!({ "id": one.building_id, "dead": one.dead })).collect::<Vec<_>>(),
        })
    }
}

/// Whether a building may catch fire: it has walls or canvas that wear, and is no water.
fn can_burn(catalog: &PriceCatalog, kind: &str) -> Result<bool, PriceError> {
    Ok(!catalog.figure("derived", "monthlyWearByType")?[kind].is_null() && !gives_water(catalog, kind)?)
}

fn gives_water(catalog: &PriceCatalog, kind: &str) -> Result<bool, PriceError> {
    let kinds = catalog.figure("fires", "FIRE_WATER_TYPES")?.as_array().ok_or_else(|| error("FIRE_WATER_TYPES is no list".to_owned()))?;
    Ok(kinds.iter().any(|one| one == kind))
}

/// The firefighters at work, in all the working stations.
fn firefighters(catalog: &PriceCatalog, world: &World) -> Result<i64, PriceError> {
    let mut count = 0;
    for building in world.buildings.values() {
        if catalog.has_role(&building.kind, "distributor", SERVICE)? && is_operational(catalog, building)? {
            count += building.workers.unwrap_or(0).max(0);
        }
    }
    Ok(count)
}

/// The risk of a building, cause by cause; none when nothing makes any.
fn risk_of(catalog: &PriceCatalog, building: &Building, drought: bool, inspected: bool) -> Result<Option<FireRisk>, PriceError> {
    let mut causes = BTreeMap::new();
    causes.insert("base", figure(catalog, "FIRE_RISK_BASE")?);
    if building.inhabitants > 0 {
        let hearth = hearth_of(catalog, building)?;
        causes.insert("hearth", whole(&catalog.figure("equipment", "HEARTHS")?[hearth]["fireRisk"], "the risk of a hearth")?);
    }
    // Most trades set nothing on fire.
    causes.insert("trade", catalog.figure("fires", "FIRE_RISK_BY_TYPE")?[&building.kind].as_i64().unwrap_or(0));
    let worn_below = whole(catalog.figure("solidity", "WARNING_BELOW")?, "WARNING_BELOW")?;
    if building.solidity.is_some_and(|solidity| solidity < worn_below) {
        causes.insert("worn", figure(catalog, "FIRE_RISK_WORN")?);
    }
    let mut monthly: i64 = causes.values().sum();
    for (applies, cause, percent) in [(drought, "drought", "FIRE_DROUGHT_PERCENT"), (inspected, "inspection", "FIRE_INSPECTION_PERCENT")] {
        if applies {
            let change = monthly * (figure(catalog, percent)? - 100) / 100;
            causes.insert(cause, change);
            monthly += change;
        }
    }
    let causes: BTreeMap<String, i64> = causes.into_iter().filter(|(_, points)| *points != 0).map(|(cause, points)| (cause.to_owned(), points)).collect();
    Ok((monthly > 0).then_some(FireRisk { monthly, causes }))
}

fn has_alarm(building: &Building) -> bool {
    building.equipped.as_ref().is_some_and(|equipped| equipped.alarm)
}

fn set_on_fire(catalog: &PriceCatalog, building: &mut Building, turn: i64) -> Result<(), PriceError> {
    let strength = figure(catalog, if has_alarm(building) { "FIRE_SEEN_AT_WITH_ALARM" } else { "FIRE_SEEN_AT" })?;
    building.blaze = Some(Blaze { strength, since: turn, ..Blaze::default() });
    Ok(())
}

/// Who was inside a building that is lost, and died: each draws his chance.
fn casualties(catalog: &PriceCatalog, id: &str, building: &Building, citizens: &Citizens, random: &mut impl FnMut() -> f64) -> Result<Vec<String>, PriceError> {
    let percent = figure(catalog, if has_alarm(building) { "FIRE_CASUALTY_PERCENT_WITH_ALARM" } else { "FIRE_CASUALTY_PERCENT" })? as f64;
    let traveller = building.expedition.as_ref().map(|trip| trip.citizen_id.as_str());
    let residents = citizens.get(id).into_iter().flatten().filter(|citizen| Some(citizen.id.as_str()) != traveller);
    let workers = citizens.values().flatten().filter(|citizen| citizen.workplace_id.as_deref() == Some(id));
    Ok(residents.chain(workers).filter(|_| random() * 100.0 < percent).map(|citizen| citizen.id.clone()).collect())
}

/// What the distance of the nearest water leaves of the neighbours' work, in percent: nothing when there is none around.
fn water_percent(catalog: &PriceCatalog, world: &World, at: &Building, drought: bool) -> Result<i64, PriceError> {
    let mut nearest = None;
    for source in world.buildings.values() {
        if !gives_water(catalog, &source.kind)? {
            continue;
        }
        // A pond is dry in a drought, a tank works or does not.
        let built = can_wear(catalog, &source.kind)?;
        if if built { is_operational(catalog, source)? } else { !drought } {
            let away = distance(at, source);
            nearest = Some(nearest.map_or(away, |least: i64| least.min(away)));
        }
    }
    let Some(away) = nearest else { return Ok(0) };
    let steps = catalog.figure("fires", "FIRE_NEIGHBOURS")?["water"].as_array().ok_or_else(|| error("the water of the neighbours is no list".to_owned()))?;
    for step in steps {
        if away <= whole(&step["within"], "how far the water is")? {
            return whole(&step["percent"], "what the water leaves");
        }
    }
    Ok(0)
}

fn can_wear(catalog: &PriceCatalog, kind: &str) -> Result<bool, PriceError> {
    Ok(!catalog.figure("derived", "monthlyWearByType")?[kind].is_null())
}

/// A day of fires: those of the day before grow or go down by what was done against them, and damage the walls; some spread, others break out; then those who will fight them tomorrow are called.
/// A building lost stays on fire until the game has taken it down. `random`: a draw in [0, 1) for each risk.
pub fn fires_of_day(catalog: &PriceCatalog, world: &mut World, citizens: &Citizens, day: &FireDay, random: &mut impl FnMut() -> f64) -> Result<Fires, PriceError> {
    let mut told = Fires::default();
    let most = figure(catalog, "FIRE_MAX")?;
    let (growth, damage) = (figure(catalog, "FIRE_DAILY_GROWTH")?, figure(catalog, "FIRE_DAMAGE_PERCENT")?);
    let burning: Vec<String> = world.buildings.iter().filter(|(_, building)| building.blaze.is_some()).map(|(id, _)| id.clone()).collect();
    for id in burning {
        let building = world.buildings.get_mut(&id).expect("a building on fire");
        let blaze = building.blaze.as_mut().expect("its fire");
        blaze.strength = (blaze.strength + growth - blaze.power).clamp(0, most);
        let strength = blaze.strength;
        let stands = catalog.definition(&building.kind)?["undemolishable"] == true;
        let held = building.solidity.ok_or_else(|| error(format!("the \"{}\" {id} burns and has no solidity", building.kind)))?;
        // What nobody may demolish stays up, in a poor state.
        let floor = if stands { figure(catalog, "SOLIDITY_AFTER_FIRE")?.min(held) } else { 0 };
        building.solidity = Some((held - strength * damage / 100).max(floor));
        if strength == 0 {
            building.blaze = None;
            told.out.push(id);
        } else if strength == most && stands {
            (building.blaze, building.solidity) = (None, Some(floor));
            told.out.push(id);
        } else if strength == most {
            let dead = casualties(catalog, &id, &world.buildings[&id], citizens, random)?;
            told.burnt.push(Burnt { building_id: id, dead });
        }
    }

    // The strong ones reach their neighbours.
    let spread = catalog.figure("fires", "FIRE_SPREAD")?;
    let (from_strength, range, daily) = (whole(&spread["fromStrength"], "fromStrength")?, whole(&spread["range"], "range")?, whole(&spread["dailyPercent"], "dailyPercent")?);
    let strong: Vec<String> = world.buildings.iter().filter(|(_, one)| one.blaze.as_ref().is_some_and(|blaze| blaze.strength >= from_strength)).map(|(id, _)| id.clone()).collect();
    for from in strong {
        let around: Vec<String> = world.buildings.iter().filter(|(_, one)| one.blaze.is_none() && distance(&world.buildings[&from], one) <= range).map(|(id, _)| id.clone()).collect();
        for id in around {
            let building = world.buildings.get_mut(&id).expect("a neighbour");
            if can_burn(catalog, &building.kind)? && random() * 100.0 < daily as f64 {
                set_on_fire(catalog, building, day.turn)?;
                told.started.push((id, Some(from.clone())));
            }
        }
    }

    // Others break out.
    let crew = firefighters(catalog, world)?;
    for (id, building) in world.buildings.iter_mut() {
        building.at_fire.clear();
        building.fire_risk = if can_burn(catalog, &building.kind)? { risk_of(catalog, building, day.drought, crew > 0)? } else { None };
        let monthly = building.fire_risk.as_ref().map_or(0, |risk| risk.monthly);
        if monthly > 0 && building.blaze.is_none() && !told.out.contains(id) && random() * OUT_OF * (day.days_per_month as f64) < monthly as f64 {
            set_on_fire(catalog, building, day.turn)?;
            told.started.push((id.clone(), None));
        }
    }
    let lost: Vec<&str> = told.burnt.iter().map(|one| one.building_id.as_str()).collect();
    call_for_help(catalog, world, citizens, crew, day.drought, &lost)?;
    Ok(told)
}

/// Who fights each fire tomorrow, the strongest first: the firefighters, then the nearest houses where they are not enough.
fn call_for_help(catalog: &PriceCatalog, world: &mut World, citizens: &Citizens, crew: i64, drought: bool, lost: &[&str]) -> Result<(), PriceError> {
    let (pros, people) = (catalog.figure("fires", "FIREFIGHTERS")?, catalog.figure("fires", "FIRE_NEIGHBOURS")?);
    let (pro_power, per_fire, enough) = (whole(&pros["power"], "power")?, whole(&pros["perFire"], "perFire")?, whole(&pros["enough"], "enough")?);
    let (power, most) = (whole(&people["power"], "power")?, whole(&people["most"], "most")?);
    let mut fires: Vec<(i64, String)> =
        world.buildings.iter().filter(|(id, _)| !lost.contains(&id.as_str())).filter_map(|(id, one)| Some((-one.blaze.as_ref()?.strength, id.clone()))).collect();
    fires.sort();
    let mut left = crew;
    for (_, id) in fires {
        let firefighters = left.min(per_fire);
        left -= firefighters;
        let water = if firefighters >= enough { 0 } else { water_percent(catalog, world, &world.buildings[&id], drought)? };
        let mut neighbours = 0;
        if water > 0 {
            let mut houses: Vec<(i64, String)> = world.buildings.iter().filter(|(_, one)| one.inhabitants > 0).map(|(house, one)| (distance(one, &world.buildings[&id]), house.clone())).collect();
            houses.sort();
            for (_, house_id) in houses {
                let house = world.buildings.get_mut(&house_id).expect("a house just listed");
                let traveller = house.expedition.as_ref().map(|trip| trip.citizen_id.clone());
                for citizen in citizens.get(&house_id).into_iter().flatten() {
                    if neighbours < most && !citizen.invalid && !house.is_taken_up(&citizen.id) && traveller.as_ref() != Some(&citizen.id) {
                        house.at_fire.push(citizen.id.clone());
                        neighbours += 1;
                    }
                }
                if neighbours == most {
                    break;
                }
            }
        }
        let blaze = world.buildings.get_mut(&id).expect("a building on fire").blaze.as_mut().expect("its fire");
        (blaze.firefighters, blaze.neighbours, blaze.water) = (firefighters, neighbours, water);
        blaze.power = firefighters * pro_power + neighbours * power * water / 100;
    }
    Ok(())
}
