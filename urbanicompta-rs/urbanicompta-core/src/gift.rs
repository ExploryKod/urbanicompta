//! From gifts to money. While the founders are alone everything is free: nothing is sold, nobody is paid, no company has a capital, and only who comes from
//! outside costs the Treasury something. The day the first inhabitant takes a post (or lives in a real house), the newcomers ask to be paid and the founders
//! to sell and to tax: it is an event, nobody chooses it. Money starts on the first of the next month, for the whole city at once.
//!
//! Where the city stands is read from two informative lines of its journal, and stored nowhere else. Reasons: `docs/gameplay/GIFT_TO_MONEY.md`.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::founding::{Need, founded_accounts};
use crate::housing::TENT_LEVEL;
use crate::journal::Journal;
use crate::ledger::{Chart, Date, LedgerError, Outcome, Request, must_record, record};
use crate::month_closing::{Nature as StockNature, StockAccount, StockWorth};
use crate::employment::StaffingRule;
use crate::people::somebody_earns_a_wage;
use crate::price::{PriceCatalog, PriceError};
use crate::producer::{Building, Nature};
use crate::producer_inputs::Workplace;
use crate::rates::MONTHS_PER_YEAR;
use crate::world::World;

const AGREED: &str = "info_money_agreed";
const STARTED: &str = "info_money_started";

/// The month money started in (counted from the start of the game); none while the city lives on gifts.
pub fn money_since(journal: &Journal) -> Option<i64> {
    let line = journal.lines().iter().find(|line| line.kind == STARTED)?;
    let month = line.month.expect("an informative line has its month");
    Some(i64::from(line.year()) * MONTHS_PER_YEAR + i64::from(month) - 1)
}

/// Whether the newcomers and the founders have agreed: money starts when the next month opens.
pub fn is_agreed(journal: &Journal) -> bool {
    journal.lines().iter().any(|line| line.kind == AGREED)
}

/// Whether somebody but the founders works at a post or lives in a real house.
pub fn newcomers_take_part(catalog: &PriceCatalog, world: &World) -> Result<bool, PriceError> {
    if somebody_earns_a_wage(world) {
        return Ok(true);
    }
    for building in world.buildings.values().filter(|building| building.inhabitants > 0 && building.level > TENT_LEVEL) {
        if catalog.category_of(&building.kind)?.is_some_and(|category| category["seeksWork"] != false) {
            return Ok(true);
        }
    }
    Ok(false)
}

fn say(journal: &mut Journal, chart: &Chart, hamlet_id: &str, date: Date, kind: &str, description: &str) -> Result<(), LedgerError> {
    let request = Request { kind: kind.to_owned(), description: description.to_owned(), business_key: Some(format!("{kind}:{hamlet_id}")), ..Request::default() };
    must_record(journal, chart, hamlet_id, date, request)
}

pub fn agree(journal: &mut Journal, chart: &Chart, hamlet_id: &str, date: Date) -> Result<(), LedgerError> {
    say(journal, chart, hamlet_id, date, AGREED, "[Informatif] Les habitants demandent à être payés, les fondateurs à vendre et à percevoir l’impôt")
}

/// Money starts: what each company holds, made and given for nothing, is its first capital.
pub fn start_money(journal: &mut Journal, chart: &Chart, hamlet_id: &str, date: Date, stocks: &[StockAccount]) -> Result<(), LedgerError> {
    say(journal, chart, hamlet_id, date, STARTED, "[Informatif] La ville passe du don à la monnaie")?;
    for stock in stocks {
        let goods = match stock.nature {
            StockNature::Merchandise => "od_stock_given_merchandise",
            StockNature::Production => "od_stock_given_production",
            StockNature::Material => "od_stock_given_material",
        };
        for (kind, amount) in [(goods, stock.live.goods), ("od_stock_given_material", stock.live.materials)] {
            if amount <= 0 {
                continue;
            }
            let account = stock.account_kind.as_ref().map_or_else(|| stock.building_id.clone(), |kind| format!("{}/{kind}", stock.building_id));
            let request = Request {
                kind: kind.to_owned(),
                amount,
                description: "[OD] Stock produit du temps du don, apporté à l’entreprise".to_owned(),
                business_key: Some(format!("{kind}:{hamlet_id}:{account}")),
                building_instance_id: Some(stock.building_id.clone()),
                account_building_id: Some(stock.building_id.clone()),
                account_kind: stock.account_kind.clone(),
                ..Request::default()
            };
            must_record(journal, chart, hamlet_id, date, request)?;
        }
    }
    Ok(())
}

/// What a type needs to start, by month of the year (`derived.founding`); none for a building the city does not fund.
fn founding_of<'c>(catalog: &'c PriceCatalog, kind: &str) -> Result<Option<&'c Value>, PriceError> {
    let facts = &catalog.figure("derived", "founding")?[kind];
    Ok((!facts.is_null()).then_some(facts))
}

/// The companies, and the businesses of the real houses, that have not received their capital, with the kind of their account.
pub fn not_founded(catalog: &PriceCatalog, world: &World, journal: &Journal) -> Result<BTreeMap<String, Option<String>>, PriceError> {
    let founded: BTreeSet<String> = founded_accounts(journal.lines());
    let mut missing = BTreeMap::new();
    for (id, building) in &world.buildings {
        let Some(facts) = founding_of(catalog, &building.kind)? else { continue };
        let account_kind = facts["accountKind"].as_str();
        if account_kind.is_some() && building.level == TENT_LEVEL {
            continue;
        }
        let account = account_kind.map_or_else(|| id.clone(), |kind| format!("{id}/{kind}"));
        if !founded.contains(&account) {
            missing.insert(id.clone(), account_kind.map(str::to_owned));
        }
    }
    Ok(missing)
}

/// What each of them needs, in the order the player ranks the workplaces, the businesses of the houses last. What a stock already holds is not to be financed.
pub fn founding_needs(
    catalog: &PriceCatalog,
    missing: &BTreeMap<String, Option<String>>,
    world: &World,
    workplaces: &[Workplace],
    staffing: &[StaffingRule],
    month_index: i64,
    worth: impl Fn(&str) -> Result<StockWorth, String>,
) -> Result<Vec<Need>, String> {
    let mut needs = Vec::new();
    for (id, account_kind) in missing {
        let kind = &world.buildings[id].kind;
        let facts = founding_of(catalog, kind).map_err(|error| format!("{error:?}"))?.ok_or_else(|| format!("\"{kind}\" has no founding figures"))?;
        // A building the player has just had demolished or built is in both lists or in none.
        let workplace = workplaces.iter().find(|workplace| workplace.id == *id).ok_or_else(|| format!("{id} is no workplace"))?;
        let monthly_need = match facts["monthlyNeed"].as_f64() {
            Some(rent) => rent,
            None => workplace.monthly_need.ok_or_else(|| format!("what a month of {id} ({kind}) costs is not known"))?,
        };
        let months = facts["months"][month_index as usize].as_f64().ok_or_else(|| format!("\"{kind}\" does not say how many months it must hold"))?;
        let full = facts["stockValue"].as_f64().ok_or_else(|| format!("\"{kind}\" does not say what its stock is worth"))?;
        let held = if full > 0.0 { worth(id)? } else { StockWorth { goods: 0, materials: 0 } };
        let rank = staffing.iter().find(|rule| rule.kind == *kind).map_or(i64::MAX, |rule| rule.priority);
        let need = Need {
            building_id: id.clone(),
            account_kind: account_kind.clone(),
            monthly_need,
            months,
            stock_value: (full - (held.goods + held.materials) as f64 / 100.0).max(0.0),
            name: workplace.name.clone(),
        };
        needs.push((account_kind.is_some(), rank, need));
    }
    needs.sort_by_key(|(house, rank, _)| (*house, *rank));
    Ok(needs.into_iter().map(|(.., need)| need).collect())
}

/// What the upkeep of a month of gifts left unpaid.
pub struct GiftUpkeep {
    pub neglected: Vec<String>,
    /// In centimes.
    pub unpaid: i64,
}

/// The upkeep of a month of gifts: who holds the construction yards does it for nothing, as much as they can; a craftsman from outside does the rest, and the
/// Treasury pays him. Then nothing is left of the month to settle between the buildings: they keep their people, and lose what money would ask of them.
pub fn keep_up(
    journal: &mut Journal,
    chart: &Chart,
    hamlet_id: &str,
    date: Date,
    label: &str,
    yard_upkeep: i64,
    buildings: &mut [Building],
) -> Result<GiftUpkeep, LedgerError> {
    let hands: i64 = buildings
        .iter()
        .map(|building| building.volunteers + building.crews.iter().flat_map(|crew| &crew.assigned).map(|(_, workers)| i64::from(*workers)).sum::<i64>())
        .sum();
    let mut done_for_nothing = hands * yard_upkeep;
    let mut kept = GiftUpkeep { neglected: Vec::new(), unpaid: 0 };
    // The roads come last: nothing falls down when they wait.
    let (roads, walls): (Vec<&mut Building>, Vec<&mut Building>) = buildings.iter_mut().partition(|building| building.nature == Nature::Road);
    for building in walls.into_iter().chain(roads) {
        let free = done_for_nothing.min(building.maintenance);
        done_for_nothing -= free;
        let paid = building.maintenance - free;
        if paid > 0 {
            let request = Request {
                kind: "maintenance".to_owned(),
                amount: paid,
                description: format!("Entretien par un artisan de l’extérieur : {} - {label}", building.name),
                business_key: Some(format!("maintenance:{hamlet_id}:{}:{}:{}:gift", building.id, date.year, date.month_index)),
                building_instance_id: Some(building.id.clone()),
                ..Request::default()
            };
            if record(journal, chart, hamlet_id, date, request)? == Outcome::TreasuryInsufficient {
                kept.unpaid += paid;
                kept.neglected.push(building.id.clone());
            }
        }
        building.maintenance = 0;
        building.premium_rate = None;
        building.crews.clear();
        if building.nature == Nature::Company {
            building.nature = Nature::Other;
        }
    }
    Ok(kept)
}
