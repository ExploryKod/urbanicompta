//! When a neighbouring city starts to trade with ours (`TradeOpeningPolicy.js`): merchants live here, a trade warehouse stands, and there is a surplus it buys or a need it can meet.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::links::{entries, goods};
use crate::price::{PriceCatalog, PriceError};
use crate::world::World;

/// The level of a tent (`houseLevel.js`).
const TENT_LEVEL: i64 = 0;

type Units = BTreeMap<String, i64>;

struct Need<'c> {
    goods: Vec<&'c str>,
    amount: f64,
    people: i64,
}

/// What the city holds, collected and needs: the ground every partner's opening is judged on.
pub struct Grounds<'c> {
    /// The inhabited homes of each social group.
    lived: BTreeMap<&'c str, i64>,
    standing: BTreeSet<String>,
    stored: Units,
    collected: Units,
    /// What the workplaces that stand draw from a store: the good and the least one of them asks at once.
    inputs: BTreeMap<&'c str, i64>,
    needs: Vec<Need<'c>>,
}

/// The goods that could be exchanged now with a partner, and whether it starts to trade.
#[derive(Debug, PartialEq, Eq)]
pub struct Opening {
    pub sells: Vec<String>,
    pub buys: Vec<String>,
    pub open: bool,
}

fn units(of: &Units, good: &str) -> i64 {
    of.get(good).copied().unwrap_or(0)
}

fn sum(of: &Units, goods: &[&str]) -> i64 {
    goods.iter().map(|good| units(of, good)).sum()
}

fn whole(value: &Value, what: &str) -> Result<i64, PriceError> {
    value.as_i64().ok_or_else(|| PriceError::new(format!("the catalog gives no {what}")))
}

fn text<'v>(value: &'v Value, what: &str) -> Result<&'v str, PriceError> {
    value.as_str().ok_or_else(|| PriceError::new(format!("the catalog gives no {what}")))
}

/// What the city's producers sold of each good, to its stores, its markets and its houses, over the last closed months, the current one left out.
pub fn collected_over(deliveries: &[Value], month_key: i64, months: i64) -> Result<Units, PriceError> {
    let mut received = Units::new();
    for row in deliveries {
        let wrong = || PriceError::new(format!("a delivery is missing a figure: {row}"));
        // What a market bought from a hub was counted when the hub collected it: only what came straight from its producer is a producer's sale.
        let units = match row["transactionType"].as_str() {
            Some("source_to_hub") => row["quantity"].as_i64().ok_or_else(wrong)?,
            Some("source_to_distributor") => row["circuits"]["direct"].as_i64().unwrap_or(0),
            // Brought to the houses by who made it.
            Some("distributor_to_consumer") if row["madeBySeller"] == true => row["quantity"].as_i64().ok_or_else(wrong)?,
            _ => 0,
        };
        if units == 0 {
            continue;
        }
        let month = row["year"].as_i64().ok_or_else(wrong)? * 12 + row["month"].as_i64().ok_or_else(wrong)?;
        if month >= month_key || month < month_key - months {
            continue;
        }
        *received.entry(row["foodType"].as_str().ok_or_else(wrong)?.to_owned()).or_default() += units;
    }
    Ok(received)
}

impl<'c> Grounds<'c> {
    pub fn of(catalog: &'c PriceCatalog, world: &World, collected: Units) -> Result<Self, PriceError> {
        let mut grounds = Self { lived: BTreeMap::new(), standing: BTreeSet::new(), stored: Units::new(), collected, inputs: BTreeMap::new(), needs: Vec::new() };
        for building in world.buildings.values() {
            grounds.standing.insert(building.kind.clone());
            // The names are the catalog's, so they outlive the world.
            let kind = catalog.building_types().find(|kind| *kind == building.kind).ok_or_else(|| PriceError::new(format!("\"{}\" is not in the catalog", building.kind)))?;
            let house = catalog.category_of(kind)?.is_some();
            for entry in catalog.roles(kind)? {
                if entry["role"] == "hub" {
                    for good in goods(entry).into_iter().collect::<BTreeSet<_>>() {
                        *grounds.stored.entry(good.to_owned()).or_default() += building.stocks.get(good).copied().unwrap_or(0);
                    }
                }
                if house {
                    continue;
                }
                for input in entry["inputs"].as_array().into_iter().flatten().filter(|input| input["from"]["role"] == "hub") {
                    let amount = whole(&input["amount"], "amount of an input")?;
                    let least = grounds.inputs.entry(text(&input["category"], "good of an input")?).or_insert(amount);
                    *least = amount.min(*least);
                }
            }
            if !house || building.inhabitants == 0 {
                continue;
            }
            *grounds.lived.entry(text(&catalog.definition(kind)?["residentialGroup"], "social group of a house")?).or_default() += 1;
            // The comfort of a house (what it wears out, its light) is no need of those who live under a tent.
            for entry in entries(catalog, kind, "consumer")? {
                if !(entry["consumption"].is_null() || entry["consumption"] == "quantity") || (entry["needsWalls"] == true && building.level == TENT_LEVEL) {
                    continue;
                }
                let wanted = goods(entry);
                let at = match grounds.needs.iter().position(|need| need.goods.first() == wanted.first()) {
                    Some(at) => at,
                    None => {
                        let amount = entry["amount"].as_f64().ok_or_else(|| PriceError::new(format!("a need of \"{kind}\" has no amount")))?;
                        grounds.needs.push(Need { goods: wanted, amount, people: 0 });
                        grounds.needs.len() - 1
                    }
                };
                grounds.needs[at].people += building.inhabitants;
            }
        }
        Ok(grounds)
    }

    /// The units of a good left once the inhabitants have had theirs for some months.
    fn left(&self, good: &str, of: &Units, months: i64) -> f64 {
        self.needs
            .iter()
            .filter(|need| need.goods.contains(&good))
            .map(|need| sum(of, &need.goods) as f64 - need.people as f64 * need.amount * months as f64)
            .fold(units(of, good) as f64, f64::min)
    }

    /// Whether the city lacks a good now: its people have less than they use up in some months, or a workplace that stands does not find what it draws.
    fn lacks(&self, good: &str, months: i64) -> bool {
        self.needs
            .iter()
            .any(|need| need.goods.contains(&good) && (sum(&self.stored, &need.goods) as f64) < need.people as f64 * need.amount * months as f64)
            || self.inputs.get(good).is_some_and(|amount| units(&self.stored, good) < *amount)
    }

    /// Where the opening of a partner of the catalog stands.
    pub fn opening_of(&self, entry: &Value) -> Result<Opening, PriceError> {
        let asked = &entry["openingRequirements"];
        let exchange = &asked["exchange"];
        let (lot, reserve) = (whole(&exchange["lot"], "lot worth an exchange")?, whole(&exchange["reserveMonths"], "months kept in reserve")?);
        let (collected, missing) = (whole(&exchange["collectedMonths"], "months of collection")?, whole(&exchange["missingMonths"], "months of a lack")?);
        let dealt = |list: &str| -> Result<Vec<&str>, PriceError> {
            let lines = entry[list].as_array().ok_or_else(|| PriceError::new(format!("a partner has no {list}")))?;
            lines.iter().filter(|line| !line["merchantGood"].is_null()).map(|line| text(&line["good"], "good of a partner")).collect()
        };
        let mut sells = dealt("wants")?;
        sells.retain(|good| self.left(good, &self.stored, reserve) >= lot as f64 || self.left(good, &self.collected, collected) >= lot as f64);
        let mut buys = dealt("offers")?;
        buys.retain(|good| self.lacks(good, missing));
        let lived = self.lived.get(text(&asked["homes"]["group"], "group of merchants")?).copied().unwrap_or(0);
        let open = lived >= whole(&asked["homes"]["count"], "count of merchants' homes")?
            && self.standing.contains(text(&asked["building"], "building a trade needs")?)
            && !(sells.is_empty() && buys.is_empty());
        let owned = |goods: Vec<&str>| goods.into_iter().map(str::to_owned).collect();
        Ok(Opening { sells: owned(sells), buys: owned(buys), open })
    }
}
