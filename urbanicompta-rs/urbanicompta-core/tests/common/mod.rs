//! Reading what the JS parity tests write: journal lines and the catalog export.

// Each test file uses its own part of these.
#![allow(dead_code, unused_imports)]

pub mod world;

use std::collections::BTreeMap;

use urbanicompta_core::entry::{Leg, account_key};
use urbanicompta_core::import::line_from_json;
use urbanicompta_core::journal::Line;
use serde_json::{Value, json};

pub const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");

pub fn read(path: &str) -> Value {
    let file = std::fs::read(path).unwrap_or_else(|error| panic!("nothing at {path}: {error}"));
    serde_json::from_slice(&file).expect("JSON")
}

/// The `catalogs` of the export (`pnpm catalog:export`).
pub fn catalogs() -> Value {
    read(&format!("{ROOT}/catalogs/urbanicompta-catalogs.json"))["catalogs"].take()
}

/// The catalogs as the scenarios recorded in JS knew them (commit 2fbd91b6): without what Rust alone has learnt since. They go on holding all the rest.
pub fn recorded_catalogs() -> Value {
    fn forget(value: &mut Value) {
        match value {
            Value::Object(fields) => {
                for since in ["deliversToHouses", "cityPaidGoods", "stockRoom", "shelterFactor"] {
                    fields.remove(since);
                }
                // Every fire burnt as much wood, let no illness through and set nothing on fire.
                for (field, was) in [("woodPercent", json!(100)), ("fireRisk", json!(0)), ("illnesses", json!([])), ("FIRE_RISK_BASE", json!(0)), ("FIRE_RISK_WORN", json!(0)), ("FIRE_RISK_BY_TYPE", json!({}))] {
                    match fields.get_mut(field) {
                        Some(Value::Object(by_hearth)) if field == "woodPercent" => by_hearth.values_mut().for_each(|percent| *percent = was.clone()),
                        Some(held) => *held = was,
                        None => {}
                    }
                }
                fields.values_mut().for_each(forget);
            }
            Value::Array(items) => items.iter_mut().for_each(forget),
            _ => {}
        }
    }
    let mut catalogs = catalogs();
    forget(&mut catalogs);
    // Nobody made anything to equip a house with.
    catalogs["buildings"]["buildingCatalog"].as_object_mut().expect("the buildings").remove("Factory-Equipment").expect("the workshop");
    // A level of prestige asked for every factor it named, and there was neither a feat nor a minimum.
    let asked = [
        json!({ "inhabitants": 24, "food": 50 }),
        json!({ "inhabitants": 48, "food": 60, "health": 50, "jobs": 30, "realHomes": 20 }),
        json!({ "inhabitants": 90, "partners": 1, "food": 70, "health": 55, "jobs": 45, "realHomes": 35 }),
        json!({ "inhabitants": 150, "partners": 2, "food": 75, "health": 60, "jobs": 60, "homes": 25, "realHomes": 50 }),
        json!({ "inhabitants": 240, "partners": 3, "food": 85, "health": 65, "jobs": 75, "homes": 40, "realHomes": 65 }),
        json!({ "inhabitants": 360, "partners": 4, "food": 95, "health": 75, "jobs": 85, "homes": 60, "realHomes": 80 }),
    ];
    for (level, asks) in catalogs["immigration"]["PRESTIGE_LEVELS"].as_array_mut().expect("the levels of prestige").iter_mut().zip(asked) {
        (level["enough"], level["floors"], level["asks"]) = (asks.as_object().expect("what it asks").len().into(), json!({}), asks);
    }
    catalogs
}

pub fn text<'a>(value: &'a Value, field: &str) -> &'a str {
    value[field].as_str().unwrap_or_else(|| panic!("`{field}` is no text in {value}"))
}

pub fn optional_text<'a>(value: &'a Value, field: &str) -> Option<&'a str> {
    match &value[field] {
        Value::Null => None,
        _ => Some(text(value, field)),
    }
}

pub fn whole(value: &Value) -> i64 {
    value.as_i64().unwrap_or_else(|| panic!("not a whole number: {value}"))
}

pub fn count(value: &Value) -> u32 {
    u32::try_from(whole(value)).unwrap_or_else(|_| panic!("not a count: {value}"))
}

/// The JS keeps amounts in euros.
pub fn centimes(value: &Value) -> i64 {
    let euros = value.as_f64().unwrap_or_else(|| panic!("not an amount: {value}"));
    (euros * 100.0).round() as i64
}

pub fn object(value: &Value) -> &serde_json::Map<String, Value> {
    value.as_object().unwrap_or_else(|| panic!("not an object: {value}"))
}

pub fn list(value: &Value) -> &[Value] {
    value.as_array().unwrap_or_else(|| panic!("not a list: {value}"))
}

pub fn pairs(value: &Value) -> BTreeMap<&str, (i64, i64)> {
    object(value).iter().map(|(key, pair)| (key.as_str(), (whole(&pair[0]), whole(&pair[1])))).collect()
}

pub fn legs_of(legs: &[Value]) -> Vec<Leg> {
    legs.iter()
        .map(|leg| Leg { account: text(leg, "account").to_owned(), debit: whole(&leg["debit"]), credit: whole(&leg["credit"]) })
        .collect()
}

pub fn account_of(line: &Value) -> Option<String> {
    account_key(optional_text(line, "accountBuildingId"), optional_text(line, "accountKind")).expect("account")
}

/// A line that is no à-nouveaux.
pub fn line_of(line: &Value) -> Line {
    line_from_json(line).unwrap_or_else(|error| panic!("{error}"))
}
