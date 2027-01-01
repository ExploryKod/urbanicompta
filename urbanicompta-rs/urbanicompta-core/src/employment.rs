//! The distribution of the workers (`DistributeCityWorkers.js`): the appointed posts first, then the others under the player's staffing
//! plan (`StaffingPlanPolicy.js`, `WorkerAllocationPolicy.js`), and then who works where (`WorkforceAssignmentPolicy.js`).

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use serde_json::Value;

use crate::depots::{Crew, CrewFacts, DepotStaff, SiteDemand, depot_plans, skills_asked_by};
use crate::founders::{Seats, Sharing, founders_away, founders_can_work, is_camp, post_of, share_founders};
use crate::housing::TENT_LEVEL;
use crate::links::road_met;
use crate::meals::{HungerFigures, hands_lost, work_percent};
use crate::payslips::{CrewNames, People, Residents};
use crate::posts::posts_now;
use crate::people::{Citizen, Citizens, hireable, is_invalid, skill_level, would_work_as};
use crate::price::{PriceCatalog, PriceError};
use crate::world::{Building, World};

/// The labour market a pass leaves for one skill at one level.
#[derive(Debug, Clone, PartialEq)]
pub struct SkillMarket {
    pub skill: String,
    pub level: i64,
    pub jobs: i64,
    pub filled: i64,
    pub vacancies: i64,
    /// The qualified residents still without a job.
    pub idle: i64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Distribution {
    pub available_workers: i64,
    pub labour_market: Vec<SkillMarket>,
}

/// How the player staffs one type of workplace: its priority box (1 is served first) and how many posts of the whole type are open (none
/// given: all of them).
#[derive(Debug, Clone, PartialEq)]
pub struct StaffingRule {
    pub kind: String,
    pub priority: i64,
    pub limit: Option<i64>,
}

/// How the player sets what the people of a social category do of their free time (`FreeTimePolicy.js`): a rule of the same boxes, for no post and no wage.
#[derive(Debug, Clone, PartialEq)]
pub struct FreeRule {
    pub activity: String,
    pub group: String,
    pub rule: StaffingRule,
}

/// The free activities as the game sends them, in the catalog's order.
pub fn free_time_plan(value: &Value) -> Result<Vec<FreeRule>, String> {
    let rows = value.as_array().ok_or("the hamlet's choices give no free activities")?;
    let word = |row: &Value, name: &str| row[name].as_str().map(str::to_owned).ok_or_else(|| format!("a free activity gives no {name}"));
    staffing_plan(value)?.into_iter().zip(rows).map(|(rule, row)| Ok(FreeRule { activity: word(row, "activity")?, group: word(row, "group")?, rule })).collect()
}

/// The staffing plan as the game sends it, in the catalog's order.
pub fn staffing_plan(value: &Value) -> Result<Vec<StaffingRule>, String> {
    let rules = value.as_array().ok_or("the month's conditions give no staffing")?;
    rules
        .iter()
        .map(|rule| {
            let kind = rule["type"].as_str().ok_or("a staffing rule names no type")?.to_owned();
            let priority = rule["priority"].as_i64().ok_or_else(|| format!("the staffing rule of {kind} gives no priority"))?;
            let limit = match &rule["limit"] {
                Value::Null if rule.get("limit").is_some() => None,
                given => Some(given.as_i64().ok_or_else(|| format!("the staffing rule of {kind} gives no limit"))?),
            };
            Ok(StaffingRule { kind, priority, limit })
        })
        .collect()
}

/// A type hiring in its box: its open posts (their place among the crews, how many are left), one building after the other, and the houses that can fill them, by trade,
/// the lowest first.
struct Hiring {
    posts: VecDeque<(usize, i64)>,
    houses: BTreeMap<String, VecDeque<usize>>,
}

/// What hires in a box: a type of workplace, or a free activity (its place among them, the places left, who can do it), which takes one person of each house in turn.
enum Hires {
    Posts(Hiring),
    Free { at: usize, left: Option<i64>, houses: VecDeque<usize> },
}

/// The posts of one trade in one workplace. A construction company has several, the organisers' first; any other workplace has one.
struct Workplace {
    id: String,
    kind: String,
    need: i64,
    skill: Option<String>,
    level: i64,
    organiser: bool,
}

type Shares = BTreeMap<String, i64>;

fn error(message: String) -> PriceError {
    PriceError::new(message)
}

/// An explorer on his journey is paid by the city: he holds no post, as the invalid.
fn is_away(house: &Building, citizen: &Citizen) -> bool {
    house.expedition.as_ref().is_some_and(|trip| trip.citizen_id == citizen.id)
}

fn is_sick(house: &Building, citizen: &Citizen, sick_below: f64) -> bool {
    citizen.health < sick_below || citizen.mental_health < sick_below || house.bedridden().contains(&citizen.id)
}

/// The residents of a house in the order they are hired (`hiringOrderOf`): the fit first, then the sick, the healthiest first; the invalid are left out.
fn hiring_order(category: &Value, house: &Building, residents: &[Citizen], sick_below: f64, invalid_after: f64) -> Vec<usize> {
    let mut order: Vec<usize> =
        (0..residents.len()).filter(|&index| !is_away(house, &residents[index]) && !is_invalid(category, &residents[index], invalid_after)).collect();
    order.sort_by(|&a, &b| {
        let (first, second) = (&residents[a], &residents[b]);
        is_sick(house, first, sick_below)
            .cmp(&is_sick(house, second, sick_below))
            .then_with(|| second.health.min(second.mental_health).total_cmp(&first.health.min(first.mental_health)))
            .then(a.cmp(&b))
    });
    order
}

/// Who the counts of the buildings are, read as the last distribution named them (`namedPeople.js`).
pub fn named_people(catalog: &PriceCatalog, world: &World, citizens: &Citizens) -> Result<People, PriceError> {
    let sick_below = catalog.health_figure("HEALTH_SICK_BELOW")?;
    let invalid_after = catalog.health_figure("INVALIDITY_MONTHS")?;
    let mut people = People::default();
    let mut hired: BTreeMap<&str, Vec<&Citizen>> = BTreeMap::new();
    for (id, house) in &world.buildings {
        let Some(category) = catalog.category_of(&house.kind)? else { continue };
        let citizens = citizens.get(id).map_or(&[][..], Vec::as_slice);
        hired.insert(id, hiring_order(category, house, citizens, sick_below, invalid_after).into_iter().map(|index| &citizens[index]).collect());
        let ids = |keep: &dyn Fn(&Citizen) -> bool| -> Vec<String> {
            citizens.iter().filter(|citizen| keep(citizen)).map(|citizen| citizen.id.clone()).collect()
        };
        let invalid = |citizen: &Citizen| is_invalid(category, citizen, invalid_after);
        let residents = if category["seeksWork"] == false {
            Residents { founders: ids(&|_| true), ..Residents::default() }
        } else {
            // The fit first: they are the ones who gather, whether or not the city pays them for it.
            let unemployed = |sick: bool| ids(&|citizen| citizen.workplace_id.is_none() && !invalid(citizen) && is_sick(house, citizen, sick_below) == sick);
            Residents { unemployed: [unemployed(false), unemployed(true)].concat(), invalid: ids(&invalid), founders: Vec::new() }
        };
        people.residents.insert(id.clone(), residents);
    }
    for (id, building) in &world.buildings {
        if building.worker_sources.is_empty() {
            continue;
        }
        // A house's residents were hired crew after crew.
        let mut served: BTreeMap<&str, usize> = BTreeMap::new();
        let crews: Vec<&Shares> = match &building.depot {
            Some(staff) => staff.crews.iter().map(|crew| &crew.sources).collect(),
            None => vec![&building.worker_sources],
        };
        let mut names = Vec::new();
        for sources in crews {
            let mut by_house = CrewNames::new();
            for (house, &workers) in sources {
                let from = served.entry(house).or_default();
                let at_work = hired.get(house.as_str()).into_iter().flatten().filter(|citizen| citizen.workplace_id.as_ref() == Some(id));
                by_house.insert(house.clone(), at_work.skip(*from).take(workers as usize).map(|citizen| citizen.id.clone()).collect());
                *from += workers as usize;
            }
            names.push(by_house);
        }
        people.staff.insert(id.clone(), names);
    }
    Ok(people)
}

/// Shares the workers out over the workplaces, under the player's staffing plan; the founders then take the posts nobody was hired for, where `founder_plan` puts them: named, never hired.
#[allow(clippy::too_many_arguments)]
pub fn distribute_workers(
    catalog: &PriceCatalog,
    world: &mut World,
    citizens: &mut Citizens,
    plan: &[StaffingRule],
    founder_plan: &[StaffingRule],
    free: &[FreeRule],
    sites: &[SiteDemand],
    month: &str,
    month_opens: bool,
    turn: i64,
) -> Result<Distribution, PriceError> {
    let sick_below = catalog.health_figure("HEALTH_SICK_BELOW")?;
    let invalid_after = catalog.health_figure("INVALIDITY_MONTHS")?;
    // Every house; a house no road reaches can only gather and build of its free time.
    let mut sources: Vec<(String, &Building)> = Vec::new();
    let mut connected = Vec::new();
    let mut market: Vec<Workplace> = Vec::new();
    let mut appointed: Vec<Workplace> = Vec::new();
    let mut reset = Vec::new();
    let mut depots: BTreeMap<&str, &Building> = BTreeMap::new();
    // The construction companies no road reaches: nobody is left there.
    let mut deserted = Vec::new();
    // The posts of the day are the row's.
    let mut opened = Vec::new();
    let inhabitants = world.buildings.values().map(|building| building.inhabitants).sum();
    // What the buildings of the city cost to keep up in a month, in euros: the construction companies hire for it.
    let upkeeps = catalog.figure("derived", "maintenanceByType")?;
    let mut upkeep = 0.0;
    for (id, building) in &world.buildings {
        let definition = catalog.definition(&building.kind)?;
        let house = catalog.category_of(&building.kind)?.is_some();
        // A tent has no walls to keep up.
        if !house || building.level != TENT_LEVEL {
            upkeep += upkeeps[&building.kind].as_f64().ok_or_else(|| error(format!("the catalog gives no upkeep for \"{}\"", building.kind)))?;
        }
        if house {
            sources.push((id.clone(), building));
            connected.push(road_met(catalog, building)?);
            continue;
        }
        let need = building.worker_need.unwrap_or(0);
        if definition["isRoad"] == true || need <= 0 {
            continue;
        }
        reset.push(id.clone());
        let depot = CrewFacts::of(catalog, &building.kind)?;
        if !road_met(catalog, building)? {
            deserted.extend(depot.map(|facts| (id.clone(), facts.nobody())));
            continue;
        }
        let need = if depot.is_some() {
            depots.insert(id, building);
            need
        } else {
            let posts = posts_now(catalog, &building.kind, month, inhabitants)?;
            opened.push((id.clone(), posts));
            posts
        };
        let employment = &definition["employment"];
        let workplace = Workplace {
            id: id.clone(),
            kind: building.kind.clone(),
            need,
            skill: employment["requiredSkill"].as_str().map(str::to_owned),
            organiser: false,
            level: employment["requiredSkillLevel"].as_i64().unwrap_or(1),
        };
        if employment["appointed"] == true { appointed.push(workplace) } else { market.push(workplace) }
    }

    // What each house can still give: everyone who looks for a job, but the invalid.
    let mut pool = Vec::new();
    let mut appointable = Vec::new();
    for (id, house) in &sources {
        let category = catalog.category_of(&house.kind)?.expect("a house");
        let invalid = citizens.get(id).map_or(0, |residents| {
            residents.iter().filter(|citizen| is_away(house, citizen) || is_invalid(category, citizen, invalid_after)).count() as i64
        });
        pool.push((hireable(catalog, category, house)? - invalid).max(0));
        // Whoever is on an explorer's journey is named to nothing.
        appointable.push(house.inhabitants - i64::from(house.expedition.is_some()));
    }
    let available_workers = pool.iter().zip(&connected).filter(|(_, connected)| **connected).map(|(count, _)| count).sum();

    let qualifying = |skill: &str, level: i64| -> Result<Vec<usize>, PriceError> {
        let mut found = Vec::new();
        for (index, (_, house)) in sources.iter().enumerate() {
            if connected[index] && skill_level(catalog, house, skill)? >= level.max(1) && would_work_as(catalog, house, skill)? {
                found.push(index);
            }
        }
        Ok(found)
    };
    let held = |skill: &str| Ok(qualifying(skill, 1)?.into_iter().any(|index| sources[index].1.inhabitants > 0));
    let plans = depot_plans(catalog, &depots, sites, upkeep, held, month_opens)?;
    let market: Vec<Workplace> = market
        .into_iter()
        .flat_map(|workplace| match plans.get(&workplace.id) {
            None => vec![workplace],
            Some(depot) => depot
                .posts
                .iter()
                .map(|post| Workplace {
                    id: workplace.id.clone(),
                    kind: workplace.kind.clone(),
                    need: post.need,
                    skill: Some(post.skill.clone()),
                    level: workplace.level,
                    organiser: post.organiser,
                })
                .collect(),
        })
        .collect();
    let mut workers: BTreeMap<String, i64> = BTreeMap::new();
    // By crew: its place in `market`.
    let mut drawn: Vec<Shares> = vec![Shares::new(); market.len()];
    let mut idling: Vec<Shares> = vec![Shares::new(); free.len()];
    let mut named: BTreeMap<String, Shares> = BTreeMap::new();

    for workplace in &appointed {
        let Some(skill) = &workplace.skill else { return Err(error(format!("the appointed post {} asks no skill", workplace.id))) };
        let mut missing = workplace.need;
        let mut from = Shares::new();
        for index in qualifying(skill, workplace.level)? {
            if missing <= 0 {
                break;
            }
            let take = appointable[index].min(missing);
            if take <= 0 {
                continue;
            }
            appointable[index] -= take;
            from.insert(sources[index].0.clone(), take);
            missing -= take;
        }
        workers.insert(workplace.id.clone(), from.values().sum());
        named.insert(workplace.id.clone(), from);
    }

    // The open posts: a type's limit fills its buildings one after the other. The others are closed by the player, no vacancies.
    let mut left: BTreeMap<&str, Option<i64>> = plan.iter().map(|rule| (rule.kind.as_str(), rule.limit)).collect();
    let mut open: Vec<i64> = Vec::new();
    for workplace in &market {
        let Some(limit) = left.get_mut(workplace.kind.as_str()) else {
            return Err(error(format!("{} ({}) has no rule in the staffing plan", workplace.id, workplace.kind)));
        };
        let need = if world.buildings[&workplace.id].waits_for_capital { 0 } else { workplace.need };
        let posts = limit.map_or(need, |left| need.min(left));
        if let Some(left) = limit {
            *left -= posts;
        }
        open.push(posts);
    }

    // Box after box; in a box each type hires one worker in turn, from the lowest house that can fill the post: the residents of a higher
    // one stay free for the posts only they can fill.
    let boxes: BTreeSet<i64> = plan.iter().chain(free.iter().map(|free| &free.rule)).map(|rule| rule.priority).collect();
    // Among houses of the same level, the one that gave the fewest workers gives the next: a paid job keeps a household, and the others gather its food.
    let mut given = vec![0i64; sources.len()];
    for priority in boxes {
        let mut hiring = Vec::new();
        for rule in plan.iter().filter(|rule| rule.priority == priority) {
            let mut posts = VecDeque::new();
            let mut houses = BTreeMap::new();
            for (crew, workplace) in market.iter().enumerate().filter(|(_, workplace)| workplace.kind == rule.kind) {
                let Some(skill) = &workplace.skill else { return Err(error(format!("{} asks no skill", workplace.id))) };
                if !houses.contains_key(skill) {
                    let mut able = qualifying(skill, workplace.level)?;
                    able.sort_by_key(|&index| sources[index].1.level);
                    houses.insert(skill.clone(), VecDeque::from(able));
                }
                posts.push_back((crew, open[crew]));
            }
            hiring.push(Hires::Posts(Hiring { posts, houses }));
        }
        for (at, FreeRule { group, rule, activity }) in free.iter().enumerate().filter(|(_, free)| free.rule.priority == priority) {
            let mut able = Vec::new();
            // Those on a journey already count among the explorers the player asked for.
            let mut away = 0;
            for (index, (_, house)) in sources.iter().enumerate() {
                if catalog.definition(&house.kind)?["residentialGroup"] == group.as_str() {
                    // The rich neither gather nor build.
                    if !house.wealthy {
                        able.push(index);
                    }
                    away += i64::from(activity == "explore" && house.expedition.is_some());
                }
            }
            able.sort_by_key(|&index| sources[index].1.level);
            hiring.push(Hires::Free { at, left: rule.limit.map(|limit| (limit - away).max(0)), houses: able.into() });
        }
        while !hiring.is_empty() {
            hiring.retain_mut(|hires| {
                let kind = match hires {
                    Hires::Posts(kind) => kind,
                    Hires::Free { at, left, houses } => {
                        while houses.front().is_some_and(|&index| pool[index] <= 0) {
                            houses.pop_front();
                        }
                        if *left == Some(0) {
                            return false;
                        }
                        let Some(index) = houses.pop_front() else { return false };
                        houses.push_back(index);
                        *left = left.map(|left| left - 1);
                        pool[index] -= 1;
                        *idling[*at].entry(sources[index].0.clone()).or_default() += 1;
                        return true;
                    }
                };
                while let Some((crew, left)) = kind.posts.front_mut() {
                    let workplace = &market[*crew];
                    let houses = workplace.skill.as_ref().and_then(|skill| kind.houses.get_mut(skill)).expect("read with the posts");
                    while houses.front().is_some_and(|&index| pool[index] <= 0) {
                        houses.pop_front();
                    }
                    let lowest = houses.front().map(|&index| sources[index].1.level);
                    let next = houses.iter().copied().take_while(|&index| Some(sources[index].1.level) == lowest).filter(|&index| pool[index] > 0).min_by_key(|&index| given[index]);
                    if let (true, Some(index)) = (*left > 0, next) {
                        *left -= 1;
                        pool[index] -= 1;
                        given[index] += 1;
                        *workers.entry(workplace.id.clone()).or_default() += 1;
                        *drawn[*crew].entry(sources[index].0.clone()).or_default() += 1;
                        return true;
                    }
                    // Filled, or nobody is left who has the trade.
                    kind.posts.pop_front();
                }
                false
            });
        }
    }

    // The founders take the posts left, those the player closed to the residents included: he opens theirs apart. Like everybody, they need a road.
    let mut founders_lost: Vec<(usize, i64)> = Vec::new();
    let mut founders_in: Vec<i64> = vec![0; market.len()];
    let mut camp = None;
    let (mut founders, mut can_be_named) = (0, Vec::new());
    for (index, (id, house)) in sources.iter().enumerate() {
        if is_camp(catalog, house)? {
            founders += house.inhabitants - house.bedridden().len() as i64;
            if connected[index] && camp.is_none() {
                // Each holds the posts of his trade only, and is there to hold them.
                let there = citizens.get(id).into_iter().flatten().filter(|citizen| !is_away(house, citizen) && !house.bedridden().contains(&citizen.id));
                let trades: BTreeSet<String> = there.filter_map(|citizen| citizen.trade.clone()).collect();
                camp = Some((id.clone(), 100 - work_percent(catalog, Some(house))?, trades));
            }
        }
    }
    founders -= named.values().flat_map(BTreeMap::values).sum::<i64>();
    if let Some((camp, too_weak, trades)) = &camp {
        let work = post_of(catalog, "FOUNDER_WORK_PREFIX")?;
        let mut seats: BTreeMap<String, Seats> = BTreeMap::new();
        for (crew, workplace) in market.iter().enumerate() {
            let post = format!("{work}{}", workplace.kind);
            let trade = &catalog.definition(&workplace.kind)?["employment"]["requiredSkill"];
            if let Some(trade) = trade.as_str()
                && workplace.skill.as_deref() == Some(trade)
                && founder_plan.iter().any(|rule| rule.kind == post)
            {
                let free = workplace.need - drawn[crew].values().sum::<i64>();
                seats.entry(post.clone()).or_insert_with(|| Seats { free: 0, trade: trade.to_owned() }).free += free;
                can_be_named.push((crew, post, free));
            }
        }
        let mut at = share_founders(&Sharing {
            founders: founders.max(0),
            plan: founder_plan,
            explorer: post_of(catalog, "EXPLORER_POST")?,
            forager: post_of(catalog, "FORAGER_POST")?,
            work,
            away: founders_away(catalog, world)?,
            can_work: founders_can_work(catalog, world)?,
            seats: &seats,
            trades,
        });
        for (crew, post, free) in can_be_named {
            let waiting = at.get_mut(post.as_str()).expect("a post of the plan");
            let taken = free.min(*waiting);
            *waiting -= taken;
            if taken > 0 {
                founders_in[crew] = taken;
                founders_lost.push((crew, taken * too_weak));
                *workers.entry(market[crew].id.clone()).or_default() += taken;
                *named.entry(market[crew].id.clone()).or_default().entry(camp.clone()).or_default() += taken;
            }
        }
    }

    // Whoever gathers or builds of his free time is out of work all the same.
    for doing in &idling {
        for (index, (id, _)) in sources.iter().enumerate() {
            pool[index] += doing.get(id).copied().unwrap_or(0);
        }
    }

    // The skills in the catalog's order, as the plan has the types.
    let mut skills: Vec<String> = Vec::new();
    for rule in plan {
        let asked = skills_asked_by(catalog, &rule.kind)?;
        if asked.is_empty() {
            return Err(error(format!("{} is in the staffing plan and asks no skill", rule.kind)));
        }
        for skill in asked {
            if !skills.contains(&skill) {
                skills.push(skill);
            }
        }
    }
    let mut labour_market = Vec::new();
    for skill in skills {
        let mut levels = Vec::new();
        for workplace in market.iter().filter(|workplace| workplace.skill.as_ref() == Some(&skill)) {
            if !levels.contains(&workplace.level) {
                levels.push(workplace.level);
            }
        }
        for level in levels {
            let at_level = || market.iter().enumerate().filter(|(_, crew)| crew.skill.as_ref() == Some(&skill) && crew.level == level).map(|(at, _)| at);
            let jobs: i64 = at_level().map(|crew| open[crew]).sum();
            // Every post of the skill is closed: there is no market to read.
            if jobs == 0 {
                continue;
            }
            let filled: i64 = at_level().map(|crew| drawn[crew].values().sum::<i64>()).sum();
            let idle = qualifying(&skill, level)?.iter().map(|&index| pool[index]).sum();
            labour_market.push(SkillMarket { skill: skill.clone(), level, jobs, filled, vacancies: jobs - filled, idle });
        }
    }

    // Who the workers are: in each house the fit first, then the sick, the healthiest first; the invalid hold no post.
    let mut absent: Vec<Shares> = vec![Shares::new(); market.len()];
    // Of those at work, what hunger and thirst take of their strength, in percents added up by crew.
    let hunger = HungerFigures::of(catalog)?;
    let mut lost: Vec<i64> = vec![0; market.len()];
    for (crew, percents) in founders_lost {
        lost[crew] += percents;
    }
    // The free activities each house does, the sick at home.
    let mut doing: BTreeMap<String, BTreeMap<String, i64>> = sources
        .iter()
        .map(|(id, _)| (id.clone(), free.iter().map(|free| (free.activity.clone(), 0)).collect()))
        .collect();
    for (free, by_house) in free.iter().zip(&idling) {
        for (house, count) in by_house {
            *doing.get_mut(house).expect("a house").get_mut(&free.activity).expect("an activity") += count;
        }
    }
    for (house_id, residents) in citizens.iter_mut() {
        let house = sources.iter().find(|(id, _)| id == house_id);
        let Some((_, house)) = house else {
            residents.iter_mut().for_each(|citizen| citizen.workplace_id = None);
            continue;
        };
        let category = catalog.category_of(&house.kind)?.expect("a house");
        let sick = |citizen: &Citizen| is_sick(house, citizen, sick_below);
        let order = hiring_order(category, house, residents, sick_below, invalid_after);
        let shares: Vec<(usize, i64)> = drawn.iter().enumerate().filter_map(|(crew, from)| Some((crew, *from.get(house_id)?))).collect();
        let idle_shares: Vec<(usize, i64)> = idling.iter().enumerate().filter_map(|(at, from)| Some((at, *from.get(house_id)?))).collect();
        let wanted: i64 = shares.iter().chain(&idle_shares).map(|(_, count)| count).sum();
        if wanted > order.len() as i64 {
            return Err(error(format!("{wanted} residents are to be hired from {house_id}, which has only {} who can work", order.len())));
        }
        residents.iter_mut().for_each(|citizen| citizen.workplace_id = None);
        let mut next = order.into_iter();
        for (crew, count) in shares {
            for index in next.by_ref().take(count as usize) {
                if sick(&residents[index]) {
                    *absent[crew].entry(house_id.clone()).or_default() += 1;
                } else {
                    lost[crew] += 100 - hunger.strength(house, &residents[index].id)?;
                }
                residents[index].workplace_id = Some(market[crew].id.clone());
            }
        }
        for (at, count) in idle_shares {
            let away = next.by_ref().take(count as usize).filter(|&index| sick(&residents[index])).count() as i64;
            *doing.get_mut(house_id).expect("a house").get_mut(&free[at].activity).expect("an activity") -= away;
        }
    }

    let mut staffs: BTreeMap<String, DepotStaff> = BTreeMap::new();
    let mut hired: BTreeMap<String, (Shares, Shares, i64)> = BTreeMap::new();
    // Each crew at its own pace, so that the whole city does not stop on the same day.
    let weakened = lost.iter().enumerate().map(|(rank, lost)| hands_lost(*lost, turn + rank as i64));
    for ((((workplace, from), away), weak), founders) in market.iter().zip(drawn).zip(absent).zip(weakened).zip(founders_in) {
        let (all, sick, missing) = hired.entry(workplace.id.clone()).or_default();
        *missing += weak;
        for (total, part) in [(all, &from), (sick, &away)] {
            for (house, count) in part {
                *total.entry(house.clone()).or_default() += count;
            }
        }
        if let Some(depot) = plans.get(&workplace.id) {
            let staff = staffs
                .entry(workplace.id.clone())
                .or_insert_with(|| DepotStaff { crews: Vec::new(), floor: depot.floor.clone(), level: depot.level });
            let skill = workplace.skill.clone().unwrap_or_default();
            staff.crews.push(Crew { organiser: workplace.organiser, skill, posts: workplace.need, sources: from, absent: away, weakened: weak, founders });
        }
    }
    for (id, (staff, posts)) in deserted {
        let building = world.buildings.get_mut(&id).expect("a workplace");
        (building.depot, building.worker_need) = (Some(staff), Some(posts));
    }
    for (id, activities) in doing {
        world.buildings.get_mut(&id).expect("a house").free_time = Some(activities);
    }
    for (id, posts) in opened {
        world.buildings.get_mut(&id).expect("a workplace").worker_need = Some(posts);
    }
    for id in reset {
        let building = world.buildings.get_mut(&id).expect("a workplace");
        let count = workers.get(&id).copied().unwrap_or(0);
        building.workers = Some(count);
        (building.worker_sources, building.absent_sources, building.weakened) = hired.remove(&id).unwrap_or_default();
        if let Some(staff) = staffs.remove(&id) {
            building.worker_need = Some(staff.crews.iter().map(|crew| crew.posts).sum());
            building.depot = Some(staff);
        }
        building.appointed_from = named.remove(&id).unwrap_or_default();
    }
    Ok(Distribution { available_workers, labour_market })
}
