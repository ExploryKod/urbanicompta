//! The abandoned castle the player has taken down: the stages the builders reach, what each feeds, whom its water makes ill, and the walls it leaves to the rest of the city.

mod common;

use std::collections::{BTreeMap, BTreeSet};

use common::{catalogs, whole};
use serde_json::{Value, json};
use urbanicompta_core::castle::{CastleDay, castle_facts, is_kept};
use urbanicompta_core::employment::StaffingRule;
use urbanicompta_core::immigration::prestige_of;
use urbanicompta_core::journal::{Body, Journal, Line};
use urbanicompta_core::ledger::Date;
use urbanicompta_core::meals::{MealsDay, feed_houses};
use urbanicompta_core::outbreaks::run_outbreaks;
use urbanicompta_core::people::{Citizen, Citizens};
use urbanicompta_core::price::{PriceCatalog, PriceError};
use urbanicompta_core::serving::Market;
use urbanicompta_core::sites::{Site, SiteDay, work_sites};
use urbanicompta_core::world::{Building, Outcome, World};

const DAYS_PER_MONTH: i64 = 5;
const DECIDED_ON: i64 = 7;

const DOWN: &str = "info_castle_dismantled";
const KEPT: &str = "info_castle_kept";
const STAGE: &str = "info_castle_stage";

/// What the journal says of the castle: the kind of each line, its day, and the days a stage feeds the city.
fn told(lines: &[(&str, i64, Option<i64>)]) -> Journal {
    let mut journal = Journal::default();
    for (kind, turn, days) in lines {
        tell(&mut journal, kind, *turn, *days);
    }
    journal
}

fn tell(journal: &mut Journal, kind: &str, turn: i64, days: Option<i64>) {
    assert!(journal.record(Line {
        kind: kind.to_owned(),
        turn: turn as u32,
        month: Some(2),
        amount: 0,
        description: String::new(),
        building_instance_id: None,
        business_key: None,
        counterparty: None,
        transaction_id: None,
        loan: None,
        resource: None,
        shares: None,
        days,
        loan_id: None,
        payslip: None,
        body: Body::Informative { hamlet_id: "h1".to_owned(), account_key: None, year: 0 },
    }));
}

fn camp_of(catalog: &Value) -> (String, usize) {
    let camps = catalog["buildings"]["buildingCatalog"].as_object().expect("the buildings");
    let (kind, camp) = camps.iter().find(|(_, one)| one["foundingCamp"].is_object()).expect("a founding camp");
    (kind.clone(), whole(&camp["foundingCamp"]["founders"]) as usize)
}

fn citizen(at: usize) -> Citizen {
    Citizen {
        id: format!("founder-{at}"),
        arrival_turn: 0,
        convergence: 0.5,
        sensitivity: 1.0,
        workplace_id: None,
        trade: None,
        health: 90.0,
        mental_health: 90.0,
        severe_months: 0,
        invalid: false,
    }
}

/// The founders in their camp, all of them in good health.
fn founders(catalog: &Value) -> (World, Citizens) {
    let (kind, count) = camp_of(catalog);
    let camp = Building { kind, inhabitants: count as i64, ..Building::default() };
    (World { buildings: [("camp".to_owned(), camp)].into() }, [("camp".to_owned(), (0..count).map(citizen).collect())].into())
}

/// A month of stores at each stage, and a stage a month: nobody has to gather nor to find water, in any house; twice the bad water makes two people ill in each house that drinks it, never the same founders. Then it is over.
#[test]
#[ignore = "needs the catalogs"]
fn the_castle_feeds_the_whole_city_for_six_months_and_its_water_makes_people_ill_in_every_house_that_drinks_it() {
    let exported = catalogs();
    let catalog = PriceCatalog::from_export(&exported).expect("a complete catalog");
    let castle = &exported["castle"];
    let stages = whole(&castle["CASTLE_STAGES"]["count"]);
    let last = DECIDED_ON + stages * DAYS_PER_MONTH;
    let waves: BTreeMap<i64, i64> =
        castle["CASTLE_ILLNESSES"].as_array().expect("its illnesses").iter().map(|wave| (DECIDED_ON + whole(&wave["afterMonths"]) * DAYS_PER_MONTH, whole(&wave["people"]))).collect();
    let (mut world, mut citizens) = founders(&exported);
    settle(&mut world, &mut citizens, "tent", BTreeMap::new());
    settle(&mut world, &mut citizens, "served", [(filtered_water(&exported), 999)].into());
    let journal = told(&(0..stages).map(|stage| (STAGE, DECIDED_ON + stage * DAYS_PER_MONTH, Some(DAYS_PER_MONTH))).collect::<Vec<_>>());
    assert_eq!(CastleDay::of(&catalog, &Journal::default(), 8, DAYS_PER_MONTH).expect("a day"), CastleDay::default());

    // Nobody gathers anything: every founder builds.
    let posts = exported["founderPosts"]["FOUNDER_POSTS"].as_object().expect("the posts");
    let builder = exported["founderPosts"]["BUILDER_POST"].as_str().expect("a name");
    let plan: Vec<StaffingRule> = posts.keys().map(|post| StaffingRule { kind: post.clone(), priority: 1, limit: (post != builder).then_some(0) }).collect();
    let mut ill = BTreeSet::new();
    for turn in DECIDED_ON + 1..=last + 3 {
        let day = CastleDay::of(&catalog, &journal, turn, DAYS_PER_MONTH).expect("a day");
        let meal = MealsDay {
            plan: &plan,
            forager_portions: 0,
            season: "spring",
            month_number: turn / DAYS_PER_MONTH,
            turn,
            days_per_month: DAYS_PER_MONTH,
            can_die: true,
            raw_water: false,
            castle_grain: day.grain,
        };
        feed_houses(&catalog, &mut world, &citizens, &meal).expect("the meals");
        // Every chance draw says "ill": only the castle's own days may make somebody so while it gives to drink.
        run_outbreaks(&catalog, &mut world, &mut citizens, turn, DAYS_PER_MONTH, true, &day, "spring", &mut || 0.0).expect("the illnesses");
        let camp = &world.buildings["camp"];
        let table = camp.meal_table.as_ref().expect("a table");
        let hungry = table.hunger.values().filter(|days| **days > 0).count();
        if turn > last {
            assert!(hungry > 0, "nothing is left on day {turn}");
            continue;
        }
        for home in ["camp", "tent", "served"] {
            let table = world.buildings[home].meal_table.as_ref().expect("a table");
            assert_eq!((table.hunger.values().filter(|days| **days > 0).count(), table.thirst), (0, 0), "{home}, day {turn}");
            let fell = world.buildings[home].outbreak.as_ref().filter(|outbreak| outbreak.since == turn).map(|outbreak| outbreak.sick.len() as i64);
            assert_eq!(fell, waves.get(&turn).copied().filter(|_| home != "served"), "{home}, day {turn}");
        }
        assert!(table.from_castle > 0, "day {turn}");
        let caught = camp.outbreak.as_ref().filter(|outbreak| outbreak.since == turn);
        for sick in caught.into_iter().flat_map(|outbreak| &outbreak.sick) {
            assert!(ill.insert(sick.clone()), "{sick} falls ill a second time");
        }
    }
    assert_eq!((ill.len() as i64, citizens["camp"].len()), (waves.values().sum(), camp_of(&exported).1));
}

/// A tent of six people who do nothing of their own.
fn settle(world: &mut World, citizens: &mut Citizens, home: &str, stocks: BTreeMap<String, i64>) {
    let people: Vec<Citizen> = citizens["camp"].iter().map(|one| Citizen { id: format!("{home}-{}", one.id), ..one.clone() }).collect();
    world.buildings.insert(home.to_owned(), Building { kind: "House-Red".to_owned(), inhabitants: people.len() as i64, stocks, ..Building::default() });
    citizens.insert(home.to_owned(), people);
}

fn filtered_water(exported: &Value) -> String {
    let roles = exported["buildings"]["buildingCatalog"]["House-Red"]["resourceRoles"].as_array().expect("its needs");
    let need = roles.iter().find(|role| role["drunkDaily"] == true).expect("its water");
    need["categories"][0].as_str().expect("a good").to_owned()
}

/// Three assets among all those of a level are enough, and the minimums are always asked for. A poor village (nobody has a job nor a house) is known by its castle, until the player has it taken down.
#[test]
#[ignore = "needs the catalogs"]
fn three_assets_and_the_minimums_make_a_level_and_the_castle_is_one_of_them() {
    let exported = catalogs();
    let catalog = PriceCatalog::from_export(&exported).expect("a complete catalog");
    let castle = exported["castle"]["CASTLE_SITE_TYPE"].as_str().expect("its type");
    let first = &exported["immigration"]["PRESTIGE_LEVELS"][0];
    assert_eq!(whole(&first["enough"]), 3);
    let homes = (whole(&first["floors"]["inhabitants"]) + 5) / 6;
    let fed = Outcome { month: 1, demand: 6.0, taken: 6, total_unfed: 0, ahead: None, categories_taken: Vec::new(), taken_by_category: BTreeMap::new(), taken_by_circuit: BTreeMap::new() };
    // Well fed and in good health: two assets.
    let village = |homes: i64, others: &[&str], journal: &Journal| {
        let (mut world, mut citizens) = (World { buildings: BTreeMap::new() }, founders(&exported).1);
        for home in 0..homes {
            settle(&mut world, &mut citizens, &format!("home-{home}"), BTreeMap::new());
        }
        for house in world.buildings.values_mut() {
            house.outcomes.insert("lastConsumption".to_owned(), fed.clone());
        }
        for (at, kind) in others.iter().enumerate() {
            world.buildings.insert(format!("other-{at}"), Building { kind: (*kind).to_owned(), ..Building::default() });
        }
        let kept = is_kept(&catalog, journal, &world).expect("the castle");
        let prestige = prestige_of(&catalog, &world, &citizens, 0, kept).expect("a prestige");
        (prestige.level, prestige.measures["feats"])
    };
    let points = |kind: &str| exported["feats"]["FEATS"].as_array().expect("the feats").iter().find(|feat| feat["type"] == kind).map(|feat| whole(&feat["points"])).expect("a feat");
    let nothing = Journal::default();
    assert_eq!(village(homes, &[], &nothing), (0, 0));
    assert_eq!(village(homes, &[castle, castle], &nothing), (1, points(castle)));
    assert_eq!(village(homes, &[castle], &told(&[(DOWN, DECIDED_ON, None)])), (0, 0), "the decision ends its fame, before the first wall falls");
    assert_eq!(village(homes - 1, &[castle], &nothing).0, 0, "too few people");
    assert_eq!(village(homes, &["Theatre", "Theatre", "Library"], &nothing), (1, points("Theatre") + points("Library")), "each feat counts once");
}

/// The last word of the player holds, and the decision alone gives nothing; a stage reached before the stores of the last one are eaten adds to them, and a gap between two stages feeds nobody.
#[test]
#[ignore = "needs the catalogs"]
fn nothing_is_given_before_the_first_stage_and_the_stores_of_the_stages_add_up() {
    let exported = catalogs();
    let catalog = PriceCatalog::from_export(&exported).expect("a complete catalog");
    let castle = Building { kind: exported["castle"]["CASTLE_SITE_TYPE"].as_str().expect("its type").to_owned(), ..Building::default() };
    let world = World { buildings: [("wall".to_owned(), castle)].into() };
    let day = |journal: &Journal, turn: i64| CastleDay::of(&catalog, journal, turn, DAYS_PER_MONTH).expect("a day");
    let feeds = |journal: &Journal, turns: std::ops::RangeInclusive<i64>| turns.filter(|turn| day(journal, *turn).grain.is_some()).collect::<Vec<_>>();
    let kept = |journal: &Journal| is_kept(&catalog, journal, &world).expect("the castle");

    let down = told(&[(DOWN, 1, None)]);
    assert_eq!((feeds(&down, 1..=20), kept(&down)), (vec![], false));
    assert!(kept(&told(&[(DOWN, 1, None), (KEPT, 1, None)])));
    assert!(!kept(&told(&[(KEPT, 1, None), (DOWN, 9, None)])));

    let stages = told(&[(DOWN, 1, None), (STAGE, 3, Some(4)), (STAGE, 5, Some(3)), (STAGE, 12, Some(2))]);
    assert_eq!(feeds(&stages, 1..=20), vec![4, 5, 6, 7, 8, 9, 10, 13, 14]);
    // The month of drinking ends on the fifth day the well gave, the eighth of the game.
    assert_eq!((1..=20).filter(|turn| day(&stages, *turn).sickness.is_some()).collect::<Vec<_>>(), vec![8]);
    let facts = castle_facts(&told(&[(STAGE, 3, Some(4)), (STAGE, 5, Some(3))]), 5, &CastleDay::default()).expect("the facts");
    assert_eq!(facts, json!({ "stage": 2, "daysLeft": 5, "given": 3, "illness": null }));
}

struct Unpriced;

impl Market for Unpriced {
    fn lot_price(&self, _: &World, _: &str, _: &str, _: i64) -> Result<Option<f64>, PriceError> {
        Ok(None)
    }
    fn external_clients(&self, _: &str) -> Vec<String> {
        Vec::new()
    }
}

fn site(id: &str, kind: &str, priority: i64) -> Site {
    Site::from_json(&json!({
        "id": id, "hamletId": "h1", "type": kind, "x": 0, "y": 0, "width": 2, "height": 2, "rotationStep": 0, "price": 0, "replaces": null, "payer": null, "subsidyPercent": 0, "quote": 0,
        "withCompany": false, "amateurs": true, "priority": priority, "orderedTurn": 0, "workedTurn": 0, "goods": {}, "workDone": 0, "effort": 0, "companyWork": 0, "builders": 0, "crews": {}, "trips": [],
        "waiting": null, "stageGain": 0,
    }))
    .expect("a site")
}

/// Two builders take a month for each stage and get a month of stores from it; six are three times as fast and get more of everything; one alone does nothing, and who builds does not come. The other sites take what the
/// walls leave, however far, before the trees and the rocks.
#[test]
#[ignore = "needs the catalogs"]
fn more_builders_take_it_down_sooner_and_get_more_of_it_and_its_walls_build_the_rest_of_the_city() {
    let exported = catalogs();
    let catalog = PriceCatalog::from_export(&exported).expect("a complete catalog");
    let castle = &exported["castle"];
    let falls = castle["CASTLE_SITE_TYPE"].as_str().expect("its type");
    let leaves = castle["CASTLE_PIECE_LEAVES"].as_str().expect("what it leaves");
    let stages = &castle["CASTLE_STAGES"];
    let (count, fewest) = (whole(&stages["count"]), whole(&stages["builders"]));
    let kind = &exported["constructionSites"]["SITE_KINDS"][castle["CASTLE_SITE_KIND"].as_str().expect("its kind of site")];
    let (pieces, work) = (whole(&kind["bringsDown"]["pieces"]), whole(&kind["work"]));

    let holding = |kind: &str, x: i64, rock: i64, wood: i64| Building {
        kind: kind.to_owned(),
        x,
        y: x,
        stocks: [("rock".to_owned(), rock), ("wood".to_owned(), wood)].into(),
        ..Building::default()
    };
    let begin = || {
        let (mut world, _) = founders(&exported);
        for at in 0..pieces {
            world.buildings.insert(format!("wall-{at:02}"), holding(falls, 100 + at, 30, 30));
        }
        world.buildings.insert("rock".to_owned(), holding("Boulder-001", 1, 50, 0));
        world.buildings.insert("tree".to_owned(), holding("Tree-Chene", 1, 0, 100));
        world
    };
    let post = |name: &str| catalog.figure("founderPosts", name).expect("the post").as_str().expect("a name").to_owned();
    let (digger, builder) = (post("DIGGER_POST"), post("BUILDER_POST"));
    // The days of stores the day gives.
    let play = |world: &mut World, sites: &mut Vec<Site>, turn: i64, diggers: i64, builders: i64| {
        let plan = [(&digger, diggers), (&builder, builders)].map(|(kind, count)| StaffingRule { kind: kind.clone(), priority: 1, limit: Some(count) });
        let lines = work_sites(&catalog, world, sites, &SiteDay {
            market: &Unpriced,
            price: &|_: &World, _: &str, _: &str| Ok(0),
            founder_plan: &plan,
            date: Date { turn: turn as u32, year: 0, month_index: 0 },
            days_per_month: DAYS_PER_MONTH,
            gift: true,
            cash: 0,
            loans: &BTreeMap::new(),
            lenders: &BTreeMap::new(),
            payer_cash: &|_: &str, _: &str| 0,
            company_cash: &|_: &str| 0,
        })
        .expect("a day on the sites");
        assert!(lines.iter().all(|line| line.kind == STAGE), "nobody bills it");
        lines.iter().filter_map(|line| line.days).sum::<i64>()
    };
    let standing = |world: &World| world.buildings.values().filter(|piece| piece.kind == falls).count() as i64;
    // The day it is down, the days of stores it gave, and the city as it is then.
    let taken_down = |diggers: i64| {
        let (mut world, mut sites) = (begin(), vec![site("castle", falls, 5)]);
        let (mut turn, mut days) = (0, 0);
        while sites[0].work_done < work {
            turn += 1;
            assert!(turn < 100, "the castle never comes down");
            let given = play(&mut world, &mut sites, turn, diggers, 0);
            days += given;
            let reached = sites[0].work_done / (work / count);
            assert_eq!((given > 0, standing(&world)), (turn * diggers / (fewest * DAYS_PER_MONTH) > (turn - 1) * diggers / (fewest * DAYS_PER_MONTH), pieces - pieces * reached / count), "day {turn}");
        }
        (turn, days, world)
    };

    let (turns, days, _) = taken_down(fewest);
    assert_eq!((turns, days), (count * DAYS_PER_MONTH, count * DAYS_PER_MONTH));
    let (turn, more_days, mut world) = taken_down(3 * fewest);
    let percent = 100 + whole(&stages["morePercent"]) * 2 * fewest;
    assert_eq!((turn, more_days), (turns / 3, days * percent / 100));
    assert_eq!(world.buildings["wall-00"].kind, leaves);
    assert_eq!(world.buildings["wall-00"].stocks["rock"], 30 * percent / 100);

    // One digger alone is not enough, and those who build work on the next site.
    let (mut lonely, mut sites) = (begin(), vec![site("castle", falls, 1), site("tank", "WaterTank", 3)]);
    assert_eq!(play(&mut lonely, &mut sites, 1, fewest - 1, 3), 0);
    assert_eq!((sites[0].work_done, sites[0].waiting.as_deref(), sites[1].builders), (0, Some("builders"), 3));

    // A tank, a hundred tiles away.
    let mut sites = vec![site("tank", "WaterTank", 3)];
    for later in turn + 1..turn + 30 {
        play(&mut world, &mut sites, later, 0, 3 * fewest);
    }
    assert!(sites[0].goods.values().sum::<i64>() > 0, "{sites:?}");
    assert_eq!((world.buildings["rock"].stocks["rock"], world.buildings["tree"].stocks["wood"]), (50, 100), "the nature is spared");
    assert!(world.buildings.values().filter(|piece| piece.kind == leaves).map(|piece| piece.stocks.values().sum::<i64>()).sum::<i64>() < pieces * 60 * percent / 100);
}
