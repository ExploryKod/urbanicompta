//! The founders of the hamlet: who does what among them, derived from how many they are and from the player's plan (`FounderPostPolicy.js`), and what hunger (`meals.rs`)
//! leaves of their work.

use std::collections::{BTreeMap, BTreeSet};

use crate::employment::StaffingRule;
use crate::meals::{eats_and_drinks_enough, work_percent};
use crate::people::Citizen;
use crate::price::{PriceCatalog, PriceError};
use crate::world::{Building, World};

/// The founders' social category.
const FOUNDERS_GROUP: &str = "administrators";

/// What the founders of a hamlet are shared out by (`shareFounders`).
pub(crate) struct Sharing<'a> {
    pub founders: i64,
    pub plan: &'a [StaffingRule],
    /// The names of their explorers' and gatherers' posts, and what those of their posts in a workplace begin with.
    pub explorer: &'a str,
    pub forager: &'a str,
    pub work: &'a str,
    /// Those on a journey, who hold the explorers' post until they are back.
    pub away: i64,
    /// Whether they eat and drink enough to hold a post in a workplace.
    pub can_work: bool,
    /// The free posts of each type of workplace, by the name of the founders' post there.
    pub seats: &'a BTreeMap<String, Seats>,
    /// The trades of those who are there and well: each holds one post at most, the busiest of his workplaces in a box.
    pub trades: &'a BTreeSet<String>,
}

/// The free posts of a type of workplace, and the trade a founder must have to hold one.
pub(crate) struct Seats {
    pub free: i64,
    pub trade: String,
}

/// Box after box (1 first); in a box each post takes one founder in turn, up to its open posts. Those left without one gather.
pub(crate) fn share_founders<'a>(sharing: &Sharing<'a>) -> BTreeMap<&'a str, i64> {
    let Sharing { founders, plan, explorer, forager, work, away, can_work, seats, trades } = *sharing;
    let mut idle: BTreeSet<&str> = trades.iter().map(String::as_str).collect();
    let mut at: BTreeMap<&str, i64> = plan.iter().map(|rule| (rule.kind.as_str(), if rule.kind == explorer { away } else { 0 })).collect();
    let mut left = (founders - away).max(0);
    let boxes: BTreeSet<i64> = plan.iter().map(|rule| rule.priority).collect();
    for priority in boxes {
        let mut open: Vec<&StaffingRule> = plan.iter().filter(|rule| rule.priority == priority).collect();
        while left > 0 && !open.is_empty() {
            open.retain(|rule| {
                let here = at[rule.kind.as_str()];
                rule.limit.is_none_or(|limit| here < limit)
                    && (!rule.kind.starts_with(work) || (can_work && seats.get(&rule.kind).is_some_and(|seats| here < seats.free && idle.contains(seats.trade.as_str()))))
            });
            for rule in &open {
                if left == 0 {
                    break;
                }
                if rule.kind.starts_with(work) {
                    let here = &seats[&rule.kind];
                    let busier = open.iter().filter_map(|other| seats.get(&other.kind)).any(|other| other.trade == here.trade && other.free > here.free);
                    // His founder went to another of his workplaces, or is about to.
                    if busier || !idle.remove(here.trade.as_str()) {
                        continue;
                    }
                }
                *at.entry(rule.kind.as_str()).or_default() += 1;
                left -= 1;
            }
        }
    }
    if let Some(gathering) = at.get_mut(forager) {
        *gathering += left;
    }
    at
}

/// The name the catalog gives a post.
pub(crate) fn post_of<'c>(catalog: &'c PriceCatalog, name: &str) -> Result<&'c str, PriceError> {
    catalog.figure("founderPosts", name)?.as_str().ok_or_else(|| PriceError::new(format!("{name} is no name of a post")))
}

pub(crate) fn is_camp(catalog: &PriceCatalog, building: &Building) -> Result<bool, PriceError> {
    Ok(catalog.definition(&building.kind)?["residentialGroup"] == FOUNDERS_GROUP)
}

/// Whether the founders eat and drink enough to hold a post in a workplace.
pub(crate) fn founders_can_work(catalog: &PriceCatalog, world: &World) -> Result<bool, PriceError> {
    for building in world.buildings.values() {
        if is_camp(catalog, building)? && !eats_and_drinks_enough(catalog, building.meal_table.as_ref())? {
            return Ok(false);
        }
    }
    Ok(true)
}

/// How many founders are on an explorer's journey.
pub(crate) fn founders_away(catalog: &PriceCatalog, world: &World) -> Result<i64, PriceError> {
    let mut away = 0;
    for building in world.buildings.values().filter(|building| building.expedition.is_some()) {
        away += i64::from(catalog.definition(&building.kind)?["residentialGroup"] == FOUNDERS_GROUP);
    }
    Ok(away)
}

/// The founders at the post the catalog names: the residents of the founders' house are shared out, less those named to a post (the central bank's, a workplace's)
/// and those an illness keeps in bed, or who fight a fire.
fn founders_at(catalog: &PriceCatalog, world: &World, plan: &[StaffingRule], name: &str) -> Result<i64, PriceError> {
    let post = post_of(catalog, name)?;
    let mut founders = 0;
    for building in world.buildings.values() {
        if catalog.definition(&building.kind)?["residentialGroup"] == FOUNDERS_GROUP {
            founders += building.inhabitants - building.taken_up();
        }
        founders -= building.appointed_from.values().sum::<i64>();
    }
    // Those who hold a post in a workplace are named there: the others are shared out over the posts of their own.
    let (no_seat, no_trade) = (BTreeMap::new(), BTreeSet::new());
    let at = share_founders(&Sharing {
        founders: founders.max(0),
        plan,
        explorer: post_of(catalog, "EXPLORER_POST")?,
        forager: post_of(catalog, "FORAGER_POST")?,
        work: post_of(catalog, "FOUNDER_WORK_PREFIX")?,
        away: founders_away(catalog, world)?,
        can_work: founders_can_work(catalog, world)?,
        seats: &no_seat,
        trades: &no_trade,
    });
    at.get(post).copied().ok_or_else(|| PriceError::new(format!("the founders' plan has no rule for \"{post}\"")))
}

/// The founders' trades, in order of need (`FounderTradeCatalog.js`).
fn founder_trades(catalog: &PriceCatalog) -> Result<Vec<&str>, PriceError> {
    let trades = catalog.figure("founderTrades", "FOUNDER_TRADES")?.as_array().ok_or_else(|| PriceError::new("the founders' trades are no list".to_owned()))?;
    trades.iter().map(|trade| trade.as_str().ok_or_else(|| PriceError::new(format!("{trade} is no trade")))).collect()
}

/// The trades of the founders who hold a post in a workplace, as the last distribution named them.
pub(crate) fn trades_at_work(catalog: &PriceCatalog, world: &World) -> Result<BTreeSet<String>, PriceError> {
    let mut at_work = BTreeSet::new();
    for building in world.buildings.values().filter(|building| !building.appointed_from.is_empty()) {
        let employment = &catalog.definition(&building.kind)?["employment"];
        // Those of the central bank are named for no trade.
        if employment["appointed"] != true {
            at_work.insert(employment["requiredSkill"].as_str().ok_or_else(|| PriceError::new(format!("{} asks for no trade", building.kind)))?.to_owned());
        }
    }
    Ok(at_work)
}

/// Who leaves for a journey, among the people of a house who can (`travellerAmong`): whoever has no work first, then the one whose trade the city misses least.
pub(crate) fn traveller_among<'p>(catalog: &PriceCatalog, at_work: &BTreeSet<String>, people: impl Iterator<Item = &'p Citizen>) -> Result<Option<&'p Citizen>, PriceError> {
    let needed = founder_trades(catalog)?;
    Ok(people.min_by_key(|citizen| {
        let Some(trade) = &citizen.trade else { return (false, 1) };
        (at_work.contains(trade), -(needed.iter().position(|one| one == trade).map_or(-1, |at| at as i64)))
    }))
}

/// The founders who hold a public office, whom the hamlet pays: the tax collectors and those named to the central bank, never those who hold a post in a workplace.
pub fn founders_in_office(catalog: &PriceCatalog, world: &World, plan: &[StaffingRule]) -> Result<i64, PriceError> {
    let mut named = 0;
    for building in world.buildings.values().filter(|building| !building.appointed_from.is_empty()) {
        if catalog.definition(&building.kind)?["employment"]["appointed"] == true {
            named += building.appointed_from.values().sum::<i64>();
        }
    }
    Ok(named + founders_at(catalog, world, plan, "TAX_COLLECTOR_POST")?)
}

/// The founders at the foragers' post.
pub fn foragers_among_founders(catalog: &PriceCatalog, world: &World, plan: &[StaffingRule]) -> Result<i64, PriceError> {
    founders_at(catalog, world, plan, "FORAGER_POST")
}

/// The founders at the wood gatherers' post.
pub fn wood_gatherers_among_founders(catalog: &PriceCatalog, world: &World, plan: &[StaffingRule]) -> Result<i64, PriceError> {
    founders_at(catalog, world, plan, "WOOD_GATHERER_POST")
}

/// The founders ready to leave for an explorer's journey, those already away left out.
pub fn explorers_among_founders(catalog: &PriceCatalog, world: &World, plan: &[StaffingRule]) -> Result<i64, PriceError> {
    Ok(founders_at(catalog, world, plan, "EXPLORER_POST")? - founders_away(catalog, world)?)
}

/// The founders who take the abandoned castle down.
pub fn diggers_among_founders(catalog: &PriceCatalog, world: &World, plan: &[StaffingRule]) -> Result<i64, PriceError> {
    founders_at(catalog, world, plan, "DIGGER_POST")
}

/// What hunger leaves of the founders' work, on average and in percent.
pub fn founders_work_percent(catalog: &PriceCatalog, world: &World) -> Result<i64, PriceError> {
    for building in world.buildings.values() {
        if catalog.definition(&building.kind)?["residentialGroup"] == FOUNDERS_GROUP {
            return work_percent(catalog, Some(building));
        }
    }
    work_percent(catalog, None)
}

/// The people who build without being paid (`FreeTimePolicy.js`): the founders at that post and the citizens who do it of their free time, with what hunger leaves of their strength.
pub fn amateur_builders(catalog: &PriceCatalog, world: &World, plan: &[StaffingRule]) -> Result<(i64, i64), PriceError> {
    let mut builders = founders_at(catalog, world, plan, "BUILDER_POST")?;
    let mut strength = builders * founders_work_percent(catalog, world)?;
    for house in world.buildings.values() {
        let count = house.free_time.as_ref().and_then(|doing| doing.get("build")).copied().unwrap_or(0);
        if count > 0 {
            builders += count;
            strength += count * work_percent(catalog, Some(house))?;
        }
    }
    Ok((builders, if builders == 0 { 100 } else { strength / builders }))
}

/// The share of the taxes the founders levy, in percent: nothing without a collector, less when they are hungry.
pub fn taxes_levied(catalog: &PriceCatalog, world: &World, plan: &[StaffingRule]) -> Result<i64, PriceError> {
    if founders_at(catalog, world, plan, "TAX_COLLECTOR_POST")? < 1 {
        return Ok(0);
    }
    founders_work_percent(catalog, world)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_founders_fill_the_boxes_in_order_and_in_turn() {
        let rule = |kind: &str, priority, limit| StaffingRule { kind: kind.to_owned(), priority, limit };
        let all = |plan: &[StaffingRule], away, can_work| {
            let free = |post: &str, free, trade: &str| (post.to_owned(), Seats { free, trade: trade.to_owned() });
            let seats = BTreeMap::from([free("work:apples", 1, "farmer"), free("work:tank", 2, "water"), free("work:wheat", 3, "farmer")]);
            let trades = BTreeSet::from(["farmer".to_owned(), "water".to_owned()]);
            share_founders(&Sharing { founders: 6, plan, explorer: "c", forager: "a", work: "work:", away, can_work, seats: &seats, trades: &trades }).into_values().collect::<Vec<_>>()
        };
        let with_away = |plan: &[StaffingRule], away| all(plan, away, true);
        let shared = |plan: &[StaffingRule]| with_away(plan, 0);
        // The one on a journey holds the explorers' only post: nobody else is asked to leave.
        assert_eq!(with_away(&[rule("a", 1, None), rule("b", 3, None), rule("c", 1, Some(1))], 1), [5, 0, 1]);
        assert_eq!(shared(&[rule("a", 1, None), rule("b", 3, None), rule("c", 3, None)]), [6, 0, 0]);
        assert_eq!(shared(&[rule("a", 2, None), rule("b", 3, None), rule("c", 1, Some(1))]), [5, 0, 1]);
        assert_eq!(shared(&[rule("a", 1, None), rule("b", 1, None), rule("c", 1, Some(1))]), [3, 2, 1]);
        // Whoever has no post gathers, whatever the gatherers' limit.
        assert_eq!(shared(&[rule("a", 1, Some(1)), rule("b", 1, Some(0)), rule("c", 2, Some(1))]), [5, 0, 1]);
        // At a workplace, the one who has its trade, and at one only: the farmer's busiest field. Once they do not eat enough, none.
        let working = [rule("a", 2, Some(3)), rule("work:apples", 1, None), rule("work:tank", 1, None), rule("work:wheat", 1, None), rule("work:yard", 1, None)];
        assert_eq!([all(&working, 0, true), all(&working, 0, false)], [[4, 0, 1, 1, 0], [6, 0, 0, 0, 0]]);
    }
}
