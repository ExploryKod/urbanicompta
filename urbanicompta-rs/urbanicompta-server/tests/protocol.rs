//! The protocol on the starter city, opened as a client opens its own game. On demand: `pnpm catalog:export`, then `cargo test -- --ignored`.
//! `starter_month.json` is what the client sends beside the city (`rustGameInputs.js`): a new setting the server asks for is one line there.

use urbanicompta_core::chance::Seeded;
use urbanicompta_core::city::{citizens_from_export, world_from_export};
use urbanicompta_core::import::line_from_json;
use urbanicompta_core::price::PriceCatalog;
use urbanicompta_server::files::read;
use urbanicompta_server::protocol::{answer, open, snapshot};
use serde_json::{Value, json};

const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
const PREFAB: &str = "src/shared/prefabs/urbanicompta-tour-107";
const ADVANCE: &str = r#"{"version":1,"type":"advance"}"#;

fn file(path: &str) -> Value {
    read(&format!("{ROOT}/{path}")).expect("a file of the game")
}

fn prefab(name: &str) -> Value {
    file(&format!("{PREFAB}/{name}-2026-10-25-132501.json"))
}

/// The message a client opens its game with (`rustGameInputs.js`), made of the starter city's files and of its settings.
fn opening(catalogs: &Value) -> Value {
    let mut given = file("urbanicompta-rs/urbanicompta-server/tests/starter_month.json");
    let mut city = prefab("city");
    let hamlet = city["citizens"][0]["hamletId"].clone();
    city["config"]["hamletId"] = hamlet.clone();
    let mut entries = prefab("journal")["entries"].as_array().expect("the journal").clone();
    entries.extend(prefab("flux-prives")["entries"].as_array().expect("the private flows").clone());
    assert!(catalogs.is_object());
    json!({
        "version": 1, "type": "open", "hamletId": hamlet, "city": city, "transactions": prefab("transactions"), "entries": entries,
        "conditions": given["conditions"].take(), "settings": given["settings"].take(), "choices": given["choices"].take(), 
        "trade": { "relations": file(&format!("{PREFAB}/relations-2026-10-25T12-25-01-522Z.json"))["relations"].take(), "events": [], "volumeLimits": [] }, "sites": [],
    })
}

#[test]
#[ignore = "needs the catalogs"]
fn an_opened_game_is_answered_by_a_diff_or_a_refusal() {
    let catalogs = file("catalogs/urbanicompta-catalogs.json")["catalogs"].take();
    let refused = open(&catalogs, r#"{"version":1,"type":"open"}"#, &mut Seeded::new(1)).err().expect("a game with nothing in it");
    assert_eq!(refused["reason"], "open_refused");

    let mut game = open(&catalogs, &opening(&catalogs).to_string(), &mut Seeded::new(1)).expect("the starter city opens");
    let start = game.turn;
    assert_eq!(snapshot(&game)["turn"], start);
    for (message, reason) in [
        ("advance", "malformed"),
        (r#"{"version":2,"type":"advance"}"#, "unknown_version"),
        (r#"{"version":1,"type":"demolish"}"#, "unknown_command"),
    ] {
        assert_eq!(answer(&mut game, message)["reason"], reason, "{message}");
    }
    assert_eq!(game.turn, start);

    let day = answer(&mut game, ADVANCE);
    assert_eq!(day["type"], "day", "{day}");
    assert_eq!(day["turn"], start + 1);
    let changed = day["buildings"].as_object().expect("the changed buildings").len();
    assert!(changed > 0 && changed < game.world.buildings.len(), "only what changed, not {changed} buildings");

    // Across several months, what the days tell, laid on the game as it was sent, gives the server's game back: that is what a client saves.
    let message = opening(&catalogs);
    let mut game = open(&catalogs, &message.to_string(), &mut Seeded::new(2)).expect("the starter city opens");
    let mut city = message["city"].clone();
    for _ in 0..20 {
        let before = game.journal.lines().len();
        let day = answer(&mut game, ADVANCE);
        assert_eq!(day["type"], "day", "{day}");
        apply(&mut city, &day);
        let told: Vec<_> = day["lines"].as_array().expect("the lines").iter().map(|line| line_from_json(line).expect("a line")).collect();
        assert_eq!(told, game.journal.lines()[before..]);
    }
    let catalog = PriceCatalog::from_export(&catalogs).expect("the catalog");
    let rebuilt = world_from_export(&city, &catalog).expect("the patched city");
    for (id, building) in &game.world.buildings {
        assert_eq!(&rebuilt.buildings[id], building, "{id}");
    }
    assert_eq!(rebuilt.buildings.len(), game.world.buildings.len());
    let mut citizens = citizens_from_export(&city).expect("the patched citizens");
    citizens.retain(|_, residents| !residents.is_empty());
    let mut held = game.citizens.clone();
    held.retain(|_, residents| !residents.is_empty());
    assert_eq!(citizens, held);
}

/// The starter city as if it had lived on gifts until now: nothing in its books but the founders' treasure.
fn given_city(catalogs: &Value, treasure: f64) -> Value {
    let mut message = opening(catalogs);
    let mut capital = message["entries"].as_array().expect("the journal").iter().find(|line| line["type"] == "capital_funds").expect("the treasure").clone();
    capital["amount"] = treasure.into();
    let centimes = (treasure * 100.0) as i64;
    (capital["legs"][0]["debit"], capital["legs"][1]["credit"]) = (centimes.into(), centimes.into());
    message["entries"] = json!([capital]);
    message["transactions"] = json!([]);
    message
}

#[test]
#[ignore = "needs the catalogs"]
fn a_city_passes_from_gifts_to_money_on_the_first_of_the_month_after_somebody_takes_a_post() {
    let catalogs = file("catalogs/urbanicompta-catalogs.json")["catalogs"].take();
    let message = given_city(&catalogs, 200_000.0);
    let days_per_month = message["city"]["config"]["daysPerMonth"].as_i64().expect("the days of a month");
    let mut game = open(&catalogs, &message.to_string(), &mut Seeded::new(3)).expect("the city opens");
    let kinds = |day: &Value| -> Vec<String> { day["lines"].as_array().expect("the lines").iter().map(|line| line["type"].as_str().expect("a type").to_owned()).collect() };

    // Everything is given: no price, no wage, no tax, no company has an account.
    let mut agreed_on = None;
    let started_on = loop {
        let day = answer(&mut game, ADVANCE);
        assert_eq!(day["type"], "day", "{day}");
        let written = kinds(&day);
        if written.iter().any(|kind| kind == "info_money_started") {
            let lines = day["lines"].as_array().expect("the lines");
            let given = lines.iter().filter(|line| line["type"].as_str().is_some_and(|kind| kind.starts_with("od_stock_given"))).count();
            assert!(given > 0, "what the companies held is their first capital");
            assert!(written.iter().any(|kind| kind == "company_capital_received"));
            assert!(!written.iter().any(|kind| kind.contains("wage") || kind == "house_rent" || kind == "vat"), "the month of gifts is not billed: {written:?}");
            break game.turn;
        }
        if written.iter().any(|kind| kind == "info_money_agreed") {
            assert!(agreed_on.replace(game.turn).is_none(), "said once");
        }
        for line in day["lines"].as_array().expect("the lines") {
            assert!(line["accountBuildingId"].is_null() || line["accountKind"] == "particulier", "no company has an account yet: {line}");
        }
        for delivery in day["deliveries"].as_array().expect("the deliveries") {
            assert!(delivery["price"].is_null() || delivery["price"] == 0.0, "nothing has a price yet: {delivery}");
        }
        assert!(game.turn < 1000, "money never starts");
    };
    assert!(agreed_on.is_some_and(|turn| turn < started_on));
    assert_eq!(started_on % days_per_month, 0, "the first day of a month");

    // Then the goods are sold, and the month that closes pays its workers.
    let mut after = Vec::new();
    for _ in 0..3 * days_per_month {
        let day = answer(&mut game, ADVANCE);
        assert_eq!(day["type"], "day", "{day}");
        after.extend(kinds(&day));
    }
    for kind in ["producer_revenue", "consumer_purchase", "producer_wage"] {
        assert!(after.iter().any(|written| written == kind), "no {kind} in {after:?}");
    }
    assert!(!after.iter().any(|kind| kind.starts_with("info_money") || kind.starts_with("od_stock_given")), "it happens once");

    // A Treasury that cannot fund a company: it hires nobody, and opens the day the money is there.
    let mut poor = open(&catalogs, &given_city(&catalogs, 10.0).to_string(), &mut Seeded::new(3)).expect("the city opens");
    while poor.turn < started_on {
        assert_eq!(answer(&mut poor, ADVANCE)["type"], "day");
    }
    let waiting: Vec<_> = poor.world.buildings.values().filter(|building| building.waits_for_capital).collect();
    assert!(!waiting.is_empty() && poor.state_unpaid["company_capital_paid"] > 0);
    assert!(waiting.iter().all(|building| building.worker_sources.is_empty()));
}

/// Lays a day on a city as the client does (`applyServerDay.js`).
fn apply(city: &mut Value, day: &Value) {
    let removed: Vec<&Value> = day["removed"].as_array().expect("the removed").iter().collect();
    let buildings = city["buildings"].as_array_mut().expect("the buildings");
    buildings.retain(|row| !removed.contains(&&row["instanceId"]));
    for row in buildings {
        let id = row["instanceId"].as_str().expect("an id").to_owned();
        for (field, value) in day["buildings"][&id].as_object().into_iter().flatten() {
            if field == "employees" {
                for (part, figure) in value.as_object().expect("the employees") {
                    row["employees"][part] = figure.clone();
                }
            } else {
                row[field] = value.clone();
            }
        }
    }
    let citizens = city["citizens"].as_array_mut().expect("the citizens");
    for (house, residents) in day["citizens"].as_object().expect("the changed houses") {
        citizens.retain(|citizen| citizen["houseId"] != house.as_str());
        for resident in residents.as_array().expect("residents") {
            let mut resident = resident.clone();
            resident["houseId"] = house.as_str().into();
            citizens.push(resident);
        }
    }
}
