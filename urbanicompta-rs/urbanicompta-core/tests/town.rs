//! Parity with the JS months of a town (docs/perf.language.plan.md, P3): growth, tiers, health, workers and departures give the same
//! houses, citizens and labour market. On demand: `TOWN_OUT=$PWD/tests/parity/reference/town.json pnpm test tests/parity/town`,
//! `pnpm catalog:export`, then `cargo test -- --ignored`.

mod common;

use std::collections::{BTreeMap, VecDeque};

use urbanicompta_core::chance::{Chance, Seeded};
use urbanicompta_core::depots::SiteDemand;
use urbanicompta_core::employment::{SkillMarket, distribute_workers, free_time_plan, staffing_plan};
use urbanicompta_core::health::{Month, evolve_health};
use urbanicompta_core::housing::{Evolution, Leaver, LevelChange, Pace, Unmet, evolve_houses, run_daily_departures, run_monthly_departures, watch_wealthy};
use urbanicompta_core::immigration::{ExplorersDay, Journey, send_explorers, welcome_groups};
use urbanicompta_core::journal::Journal;
use urbanicompta_core::ledger::{Chart, Date, Request, cash_of, record};
use urbanicompta_core::mortgages::Books;
use urbanicompta_core::castle::CastleDay;
use urbanicompta_core::outbreaks::run_outbreaks;
use urbanicompta_core::people::{Citizen, Citizens};
use urbanicompta_core::price::{PriceCatalog, PriceError};
use urbanicompta_core::world::{Booking, Building, World};
use common::world::{building_of, map_of};
use common::*;
use serde_json::Value;

/// Regression: a game opened again (each month, each change of the player's) gave its arrivals the identity of the previous ones, which emptied their houses.
#[test]
#[ignore = "needs the catalogs"]
fn a_game_opened_again_never_draws_the_same_people() {
    let catalog = PriceCatalog::from_export(&catalogs()).expect("a complete catalog");
    let mut chance = Seeded::new(1);
    let mut arrival = || chance.branch().newcomer(&catalog, "house", 1).expect("somebody").id;
    assert_ne!(arrival(), arrival());
}

/// Regression: an ordinary group came with nothing, so it could buy nothing until its first pay.
#[test]
#[ignore = "needs the catalogs"]
fn a_group_that_moves_in_can_buy_before_its_first_pay() {
    let exported = catalogs();
    let catalog = PriceCatalog::from_export(&exported).expect("a complete catalog");
    let booking = Booking { due: 9, count: 6, by: "explorer".to_owned(), city_id: None, since: 6 };
    let tent = Building { kind: "House-Red".to_owned(), booking: Some(booking), ..Building::default() };
    let mut world = World { buildings: [("tent".to_owned(), tent)].into() };
    let mut chance = Seeded::new(1);
    let mut arrive = |house: &str| chance.newcomer(&catalog, house, 9);
    let welcomed = welcome_groups(&catalog, &mut world, &mut Citizens::new(), 9, 1, 0, false, None, &mut arrive).expect("a group");
    let each = whole(&exported["immigration"]["UNKNOWN_CITY_NEST_EGG"]) * 100;
    assert_eq!(welcomed.nest_eggs, [("tent".to_owned(), world.buildings["tent"].inhabitants * each)].into());

    let (mut journal, chart) = (Journal::default(), Chart::from_json(&exported).expect("a chart"));
    let books = Books { chart: &chart, hamlet_id: "h1", date: Date { turn: 9, year: 1, month_index: 1 } };
    books.bring_nest_egg(&mut journal, "tent", "Tente", welcomed.nest_eggs["tent"]).expect("the money they bring");
    assert_eq!(cash_of(&journal, "h1", "tent/particulier"), 6 * each);
}

/// A tenant's deposit comes back less the rent it still owes, and what a household cannot repay of a loan of the bank is the bank's loss, never the city's.
#[test]
#[ignore = "needs the catalogs"]
fn a_household_that_leaves_settles_its_deposit_and_its_loan_with_who_holds_them() {
    let exported = catalogs();
    let (mut journal, chart) = (Journal::default(), Chart::from_json(&exported).expect("a chart"));
    let books = Books { chart: &chart, hamlet_id: "h1", date: Date { turn: 40, year: 1, month_index: 1 } };
    let company = ("camp".to_owned(), "entreprise:sci".to_owned());
    let line = |kind: &str, amount: i64, account: Option<(&str, &str)>, counterparty: Option<&str>| Request {
        kind: kind.to_owned(),
        amount,
        description: kind.to_owned(),
        account_building_id: account.map(|(id, _)| id.to_owned()),
        account_kind: account.map(|(_, kind)| kind.to_owned()),
        counterparty: counterparty.map(str::to_owned),
        ..Request::default()
    };
    let held = |journal: &Journal, account: &str| cash_of(journal, "h1", account);

    books.bring_nest_egg(&mut journal, "let", "Maison", 1000).expect("some money");
    books.take_deposit(&mut journal, "let", "Maison", 800, &company).expect("a deposit");
    assert_eq!((held(&journal, "let/particulier"), held(&journal, "camp/entreprise:sci")), (200, 800));
    record(&mut journal, &chart, "h1", books.date, line("info_rent_due", 300, Some(("camp", "entreprise:sci")), Some("let"))).expect("a rent");
    books.return_deposit(&mut journal, "let", "Maison", &company).expect("the deposit back");
    assert_eq!((held(&journal, "let/particulier"), held(&journal, "camp/entreprise:sci")), (700, 300));

    let owner = Some(("own", "particulier"));
    record(&mut journal, &chart, "h1", books.date, line("info_mortgage_signed", 5000, owner, Some("bank"))).expect("a loan");
    record(&mut journal, &chart, "h1", books.date, Request { account_building_id: Some("bank".to_owned()), ..line("bank_mortgage_drawn", 5000, None, Some("own")) }).expect("the bank's side");
    record(&mut journal, &chart, "h1", books.date, line("mortgage_received", 5000, owner, Some("bank"))).expect("the household's side");
    assert_eq!(books.leave_house(&mut journal, "own", "Maison", 2000).expect("the loan is closed"), 2000);
    let owed = journal.fold().balance_of("274", Some("bank"), Some("h1"), None);
    let lost = journal.fold().balance_of("654", Some("bank"), Some("h1"), None);
    assert_eq!((owed, lost), (0, 3000));
    assert!(!journal.lines().iter().any(|line| line.kind == "od_mortgage_lost"), "the city lent nothing");
}

fn exact(value: &Value) -> f64 {
    value.as_str().expect("a figure as text").parse().expect("a figure")
}

fn citizen_of(value: &Value) -> Citizen {
    Citizen {
        id: text(value, "id").to_owned(),
        arrival_turn: whole(&value["arrivalTurn"]),
        convergence: exact(&value["convergence"]),
        sensitivity: exact(&value["sensitivity"]),
        workplace_id: optional_text(value, "workplaceId").map(str::to_owned),
        trade: optional_text(value, "trade").map(str::to_owned),
        health: exact(&value["health"]),
        mental_health: exact(&value["mentalHealth"]),
        severe_months: whole(&value["severeMonths"]),
        invalid: value["invalid"].as_bool().expect("invalid or not"),
    }
}

fn residents_of(value: &Value) -> Citizens {
    object(value).iter().map(|(house, people)| (house.clone(), list(people).iter().map(citizen_of).collect())).collect()
}

fn buildings_of(rows: &Value) -> BTreeMap<String, Building> {
    list(rows).iter().map(building_of).collect()
}

/// By the ids of their houses, the order the core judges them in.
fn leavers_of(value: &Value) -> Vec<Leaver> {
    let mut leavers: Vec<Leaver> =
        list(value).iter().map(|one| Leaver { house_id: text(one, "houseId").to_owned(), left: whole(&one["left"]), before: whole(&one["before"]) }).collect();
    leavers.sort_by(|a, b| a.house_id.cmp(&b.house_id));
    leavers
}

fn change_of(value: &Value) -> LevelChange {
    LevelChange {
        house_id: text(value, "houseId").to_owned(),
        previous_level: whole(&value["previousLevel"]),
        target_level: whole(&value["targetLevel"]),
        previous_pop: whole(&value["previousPop"]),
        target_pop: whole(&value["targetPop"]),
        unmet: list(&value["unmet"])
            .iter()
            .map(|unmet| Unmet {
                kind: text(unmet, "kind").to_owned(),
                category: optional_text(unmet, "category").map(str::to_owned),
                current: whole(&unmet["current"]),
                target: whole(&unmet["target"]),
            })
            .collect(),
    }
}

/// The residents the JS drew this month, given to each house in the order it drew them.
struct Arrivals(BTreeMap<String, VecDeque<Citizen>>);

impl Arrivals {
    fn of(step: &Value) -> Self {
        let mut queues: BTreeMap<String, VecDeque<Citizen>> = BTreeMap::new();
        for value in list(&step["arrivals"]) {
            queues.entry(text(value, "house").to_owned()).or_default().push_back(citizen_of(value));
        }
        Self(queues)
    }

    fn give(&mut self, house: &str) -> Result<Citizen, PriceError> {
        Ok(self.0.get_mut(house).and_then(VecDeque::pop_front).expect("drawn by the JS too"))
    }
}

/// Cities at every level of prestige: the same groups come, wait and fill the houses.
#[test]
#[ignore = "needs the generated scenario and the catalogs"]
fn every_level_of_prestige_brings_the_same_groups() {
    let scenario = read(&format!("{ROOT}/tests/parity/reference/town.json"));
    let catalog = PriceCatalog::from_export(&recorded_catalogs()).expect("a complete catalog");
    for (index, city) in list(&scenario["cities"]).iter().enumerate() {
        let mut world = World { buildings: buildings_of(&city["rows"]) };
        let mut citizens = residents_of(&city["citizens"]);
        let somebody = citizens.values().flatten().next().expect("an inhabitant").clone();
        let mut arrive = |_: &str| Ok(somebody.clone());
        welcome_groups(&catalog, &mut world, &mut citizens, whole(&city["turn"]), 1, whole(&city["partners"]), false, None, &mut arrive).unwrap_or_else(|error| panic!("city {index}: {error}"));
        for (id, theirs) in &buildings_of(&city["expected"]) {
            let mine = &world.buildings[id];
            assert_eq!(
                (mine.inhabitants, &mine.booking, &mine.applicants, &mine.moved_in, mine.lived_in_since, mine.wealthy),
                (theirs.inhabitants, &theirs.booking, &theirs.applicants, &theirs.moved_in, theirs.lived_in_since, theirs.wealthy),
                "city {index}: {id}"
            );
        }
    }
}

#[test]
#[ignore = "needs the generated scenario and the catalogs"]
fn the_town_does_what_the_js_does() {
    let scenario = read(&format!("{ROOT}/tests/parity/reference/town.json"));
    let catalog = PriceCatalog::from_export(&recorded_catalogs()).expect("a complete catalog");
    let mut world = World { buildings: buildings_of(&scenario["start"]) };
    let mut citizens = residents_of(&scenario["citizens"]);
    let founder_plan = staffing_plan(&scenario["founderPlan"]).expect("the founders' plan");

    for step in list(&scenario["steps"]) {
        let month_key = whole(&step["monthKey"]);
        let month_number = whole(&step["monthNumber"]);
        let at = format!("month {month_key}");
        for patch in list(&step["patches"]) {
            let building = world.buildings.get_mut(text(patch, "id")).expect("a building");
            if let Some(roads) = patch["roadCount"].as_i64() {
                building.road_count = roads;
            }
            building.wealthy |= patch["wealthy"] == true;
            building.level = patch["level"].as_i64().unwrap_or(building.level);
            if patch["wildReserve"].is_object() {
                building.wild_reserve = Some(map_of(&patch["wildReserve"], |batches| list(batches).iter().map(whole).collect()));
            }
            if patch["explorerBag"].is_object() {
                let mut row = patch.clone();
                for (field, value) in [("type", Value::from("patch")), ("x", 0.into()), ("y", 0.into()), ("roadCount", 0.into())] {
                    row[field] = value;
                }
                row["stocks"] = Value::Object(Default::default());
                building.explorer_bag = building_of(&row).1.explorer_bag;
            }
            if patch["servedFlags"].is_object() {
                // The records of its needs, read as any row's.
                let mut row = patch.clone();
                for (field, value) in [("type", Value::from("patch")), ("x", 0.into()), ("y", 0.into()), ("roadCount", 0.into())] {
                    row[field] = value;
                }
                row["stocks"] = Value::Object(Default::default());
                let (_, read) = building_of(&row);
                building.meal_table = read.meal_table;
                if patch["repopulationBans"].is_object() {
                    building.repopulation_bans = read.repopulation_bans;
                }
                building.served_flags = read.served_flags;
                building.outcomes = read.outcomes;
            }
        }
        let expected = &step["expected"];
        let mut arrivals = Arrivals::of(step);
        let mut arrive = |house: &str| arrivals.give(house);
        let run = |result: Result<(), PriceError>| result.unwrap_or_else(|error| panic!("{at}: {error}"));

        let mut draws: VecDeque<f64> = list(&step["draws"]).iter().map(exact).collect();
        let plague = run_outbreaks(&catalog, &mut world, &mut citizens, month_key, 5, true, &CastleDay::default(), "spring", &mut || draws.pop_front().expect("drawn too"));
        assert_eq!(serde_json::json!(plague.expect("a day of the illnesses")), expected["plague"], "{at}: the dead of the water and of the cold");
        let pace = Pace {
            days_per_month: 5,
            patience: whole(&step["pace"]["patience"]),
            benefit_percent: whole(&step["pace"]["benefitPercent"]),
            gathering_paid: whole(&step["pace"]["gatheringAid"]) > 0,
        };
        let impatient = run_daily_departures(&catalog, &mut world, &mut citizens, month_key, &pace, &mut arrive);
        assert_eq!(impatient, Ok(leavers_of(&expected["impatient"])), "{at}: those who lost patience");
        run(welcome_groups(&catalog, &mut world, &mut citizens, month_key, month_number, whole(&step["partners"]), false, None, &mut arrive).map(|_| ()));
        let explorers = ExplorersDay { plan: &founder_plan, turn: month_key, days_per_month: 5, cash: whole(&step["treasury"]) };
        let journeys = send_explorers(&catalog, &mut world, &citizens, &explorers).unwrap_or_else(|error| panic!("{at}: {error}"));
        let by_js: Vec<Journey> =
            list(&expected["journeys"]).iter().map(|one| Journey { house_id: text(one, "houseId").to_owned(), city_id: text(one, "cityId").to_owned() }).collect();
        assert_eq!(journeys, by_js, "{at}: the explorers who leave");

        let evolution = Evolution { month_number, levels_unlocked: false, held_at: None };
        let changes = evolve_houses(&catalog, &mut world, &mut citizens, &evolution, &mut arrive);
        assert_eq!(changes, Ok(list(&expected["changes"]).iter().map(change_of).collect()), "{at}: tiers");

        let month = Month { turn: month_key, month_key, period: month_number, deaths_enabled: true };
        let judged = evolve_health(&catalog, &mut world, &mut citizens, &month, &mut || Ok(draws.pop_front().expect("drawn too")))
            .unwrap_or_else(|error| panic!("{at}: {error}"));
        let by_js = &expected["judged"];
        assert_eq!(
            (judged.judged, judged.deaths, judged.suicides),
            (whole(&by_js["judged"]), whole(&by_js["deaths"]), whole(&by_js["suicides"])),
            "{at}: health"
        );
        run(if draws.is_empty() { Ok(()) } else { panic!("{at}: draws left") });

        let plan = staffing_plan(&step["staffing"]).expect("a staffing plan");
        let free = free_time_plan(&step["freeTime"]).expect("the free activities");
        let demands: Vec<SiteDemand> = list(&step["sites"])
            .iter()
            .map(|site| SiteDemand {
                skills: list(&site["skills"]).iter().map(|skill| skill.as_str().expect("a skill").to_owned()).collect(),
                max_builders: whole(&site["maxBuilders"]),
            })
            .collect();
        let distribution =
            distribute_workers(&catalog, &mut world, &mut citizens, &plan, &founder_plan, &free, &demands, text(step, "month"), step["monthOpens"] == true, month_key).unwrap_or_else(|error| panic!("{at}: {error}"));
        assert_eq!(distribution.available_workers, whole(&expected["available"]), "{at}: available");
        let market: Vec<SkillMarket> = list(&expected["labourMarket"])
            .iter()
            .map(|row| SkillMarket {
                skill: text(row, "skill").to_owned(),
                level: whole(&row["level"]),
                jobs: whole(&row["jobs"]),
                filled: whole(&row["filled"]),
                vacancies: whole(&row["vacancies"]),
                idle: whole(&row["idle"]),
            })
            .collect();
        assert_eq!(distribution.labour_market, market, "{at}: labour market");

        let fortunes = map_of(&step["fortunes"], whole);
        let disappointed = watch_wealthy(&catalog, &mut world, &citizens, month_key, |id| fortunes[id]).unwrap_or_else(|error| panic!("{at}: {error}"));
        let signals = BTreeMap::from([("disappointed".to_owned(), disappointed), ("rentUnpaid".to_owned(), map_of(&step["signals"], whole)), ("mortgageUnpaid".to_owned(), map_of(&step["mortgages"], whole))]);
        let paid = list(&step["paid"]).iter().map(|id| id.as_str().expect("a house").to_owned()).collect();
        let departed = run_monthly_departures(&catalog, &mut world, &mut citizens, month_key, month_key, &signals, &paid, &mut arrive);
        assert_eq!(departed, Ok(leavers_of(&expected["departed"])), "{at}: departures");
        if !list(&expected["departed"]).is_empty() {
            distribute_workers(&catalog, &mut world, &mut citizens, &plan, &founder_plan, &free, &demands, text(step, "month"), step["monthOpens"] == true, month_key).unwrap_or_else(|error| panic!("{at}: {error}"));
        }

        let rows = buildings_of(&expected["rows"]);
        for (id, building) in &rows {
            assert_eq!(&world.buildings[id], building, "{at}: {id}");
        }
        let residents = residents_of(&expected["citizens"]);
        let mine: Citizens = citizens.iter().filter(|(_, people)| !people.is_empty()).map(|(k, v)| (k.clone(), v.clone())).collect();
        assert_eq!(mine, residents, "{at}: citizens");
    }
}
