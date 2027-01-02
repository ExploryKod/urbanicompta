//! What a day changed, in the shapes the game stores it in: the journal's lines, the fields of the buildings' rows, the inhabitants.
//! A building is told by the fields that moved, so that what the core does not hold (a name, a player's setting) stays as the game has it.

use std::collections::BTreeMap;

use urbanicompta_core::journal::{Body, Line};
use urbanicompta_core::people::{Citizen, Citizens};
use urbanicompta_core::rules::{Signal, WageMove};
use urbanicompta_core::employment::SkillMarket;
use urbanicompta_core::world::{Building, Outcome, ShortfallMonth, World};
use serde_json::{Map, Value, json};

/// A journal line as `db.journal` holds it; the journal code follows from the type, the game adds it.
pub fn line_json(line: &Line) -> Value {
    let (hamlet, account, year) = match &line.body {
        Body::Informative { hamlet_id, account_key, year } => (hamlet_id.as_str(), account_key.as_deref(), *year),
        Body::Posted(entry) | Body::Closed(entry, _) => (entry.hamlet_id(), entry.account_key(), entry.year()),
    };
    let mut row = json!({
        "type": line.kind, "turn": line.turn, "month": line.month, "year": year, "hamletId": hamlet,
        "amount": line.amount as f64 / 100.0, "description": line.description,
    });
    if let Some(account) = account {
        match account.split_once('/') {
            Some((building, kind)) => {
                row["accountBuildingId"] = building.into();
                row["accountKind"] = kind.into();
            }
            None => row["accountBuildingId"] = account.into(),
        }
    }
    let optional = [
        ("buildingInstanceId", &line.building_instance_id),
        ("businessKey", &line.business_key),
        ("counterpartyBuildingId", &line.counterparty),
        ("transactionId", &line.transaction_id),
        ("resource", &line.resource),
        ("loanId", &line.loan_id),
    ];
    for (field, value) in optional {
        if let Some(value) = value {
            row[field] = value.as_str().into();
        }
    }
    if let Some(shares) = line.shares {
        row["shares"] = (shares as f64 / 1_000_000.0).into();
    }
    if let Some(days) = line.days {
        row["days"] = days.into();
    }
    if let Some(loan) = line.loan {
        row["loan"] = json!({ "interestRate": loan.interest_rate, "interestStartsAfterMonths": loan.interest_starts_after_months });
    }
    if let Some(payslip) = &line.payslip {
        let people: Vec<Value> = payslip
            .people
            .iter()
            .map(|person| {
                json!({
                    "citizenId": person.citizen_id, "skill": person.skill, "wage": person.wage, "absent": person.absent,
                    "gross": person.gross, "contribution": person.contribution, "tax": person.tax,
                })
            })
            .collect();
        row["payslip"] = json!({ "late": payslip.late, "employeeRate": payslip.employee_rate, "employerRate": payslip.employer_rate, "people": people });
    }
    if let Some(entry) = line.entry() {
        row["legs"] = entry.legs().iter().map(|leg| json!({ "account": leg.account, "debit": leg.debit, "credit": leg.credit })).collect();
    }
    row
}

fn shortfall_month(month: &ShortfallMonth) -> Value {
    let by_need: Map<String, Value> = month
        .by_need
        .iter()
        .map(|(need, missed)| {
            let row = json!({ "unpaid": missed.unpaid, "shortage": missed.shortage, "turn": missed.turn, "dayUnpaid": missed.day_unpaid, "dayShortage": missed.day_shortage });
            (need.clone(), row)
        })
        .collect();
    json!({ "year": month.year, "monthIndex": month.month_index, "byNeed": by_need })
}

fn outcome(outcome: &Outcome) -> Value {
    let mut row = json!({
        "month": outcome.month, "demand": outcome.demand, "taken": outcome.taken, "totalUnfed": outcome.total_unfed,
        "categoriesTaken": outcome.categories_taken, "takenByCategory": outcome.taken_by_category,
        "takenByCircuit": outcome.taken_by_circuit,
    });
    if let Some(ahead) = outcome.ahead {
        row["ahead"] = json!(ahead);
    }
    row
}

fn map<T>(entries: &BTreeMap<String, T>, row: impl Fn(&T) -> Value) -> Value {
    Value::Object(entries.iter().map(|(key, value)| (key.clone(), row(value))).collect())
}

/// The fields of a building's row a day may move (`city_row.rs` reads them back). The workers count the sick, as the row does.
fn fields(building: &Building, is_house: bool) -> Map<String, Value> {
    let dated = |(year, month): (i64, i64)| json!({ "year": year, "monthIndex": month });
    let marks = &building.marks;
    let mut row = Map::new();
    let mut put = |field: &str, value: Value| {
        row.insert(field.to_owned(), value);
    };
    put("type", json!(building.kind));
    put("stocks", json!(building.stocks));
    for (field, period) in &building.locks {
        put(field, json!(period));
    }
    put("servedFlags", json!(building.served_flags));
    put("firstHarvestYear", json!(building.first_harvest_year));
    put("harvestWork", building.harvest_work.map_or(Value::Null, |work| json!({ "year": work.year, "days": work.days, "gave": work.gave })));
    put("cycleState", map(&building.cycle_state, |state| json!({ "index": state.index, "value": state.value, "opened": state.opened })));
    put("activityShortfall", json!(building.shortfall));
    put("activityInputs", map(&building.inputs_taken, |taken| json!({ "year": taken.year, "monthIndex": taken.month_index, "takenByCategory": taken.by_category })));
    put("lots", json!(building.lots));
    put("clientDemand", map(&building.client_demand, |clients| {
        map(clients, |demand| json!({ "turn": demand.turn, "wanted": demand.wanted, "served": demand.served, "streak": demand.streak }))
    }));
    put("stockAges", map(&building.stock_ages, |batches| batches.iter().map(|(turn, units)| json!([turn, units])).collect()));
    put("losses", building.losses.iter().map(|loss| json!({ "good": loss.good, "month": loss.month, "units": loss.units, "cause": loss.cause, "unsold": loss.unsold })).collect());
    put("unsold", json!(building.unsold));
    put("unpaidByHub", json!(building.unpaid_by_hub));
    for (field, value) in &building.outcomes {
        put(field, outcome(value));
    }
    put("supplyShortfall", building.shortfall_of_supply.as_ref().map_or(Value::Null, |kept| {
        json!({ "current": shortfall_month(&kept.current), "previous": kept.previous.as_ref().map(shortfall_month) })
    }));
    put("serviceCutOff", building.cut_off.as_ref().map_or(Value::Null, |cut| json!({ "year": cut.year, "monthIndex": cut.month_index, "categories": cut.categories })));
    put("servedBy", json!(building.served_by));
    for (field, hub) in &building.links {
        put(field, json!(hub));
    }
    put("linkedDistributors", building.linked.iter().map(|link| json!({ "distributorId": link.distributor_id, "x": link.x, "y": link.y, "allocatedStocks": link.allocated })).collect());
    put("isCollecting", json!(marks.is_collecting));
    put("collectedByHub", json!(marks.collected_by_hub));
    put("waitsForCapital", json!(building.waits_for_capital));
    put("distributorTooFar", json!(marks.distributor_too_far));
    put("noSourcesNearby", json!(marks.no_sources_nearby));
    put("saleWindowOpen", json!(marks.sale_window_open));
    put("unmetDemand", json!(marks.unmet_demand));
    put("lastTransaction", marks.last_transaction.map_or(Value::Null, dated));
    put("lastOutflow", marks.last_outflow.map_or(Value::Null, |(year, month, units)| json!({ "year": year, "monthIndex": month, "units": units })));
    put("transferRefusal", marks.transfer_refusal.as_ref().map_or(Value::Null, |(reason, category, turn)| json!({ "reason": reason, "category": category, "turn": turn })));
    put("collectionRefusals", marks.collection_refusals.as_ref().map_or(Value::Null, |said| {
        let goods = map(&said.goods, |(waiting, limits, turn)| json!({ "waiting": waiting, "limits": limits, "turn": turn }));
        json!({ "hubReason": said.hub_reason, "goods": goods })
    }));
    put("hubEmptying", json!(marks.hub_emptying));
    put("hubTransfers", building.hub_transfers.iter().map(|sent| json!({ "good": sent.good, "toId": sent.to_id, "units": sent.units, "state": sent.state })).collect());
    put("activityCollected", map(&marks.activity_collected, |(amount, turn)| json!({ "amount": amount, "turn": turn })));
    put("lastFailedSale", marks.failed_sale.as_ref().map_or(Value::Null, |failed| {
        json!({ "year": failed.year, "monthIndex": failed.month_index, "units": failed.units, "cause": failed.cause })
    }));
    put("carryOver", marks.carry_over.as_ref().map_or(Value::Null, |kept| json!({ "year": kept.year, "stocks": kept.stocks, "harvested": kept.harvested })));
    put("lastCollection", marks.last_collection.as_ref().map_or(Value::Null, |last| json!(last)));
    for (field, sales, buyer) in [("salesToHub", &marks.sales_to_hub, "hubId"), ("salesToDistributor", &marks.sales_to_distributor, "distributorId")] {
        put(field, sales.iter().map(|sale| json!({ "year": sale.year, "productType": sale.category, "quantity": sale.quantity, "count": sale.count, buyer: sale.buyer_id })).collect());
    }
    put("salesToHouses", marks.sales_to_houses.iter().map(|sale| json!({ "year": sale.year, "productType": sale.category, "quantity": sale.quantity, "count": sale.count })).collect());
    if let Some(solidity) = building.solidity {
        put("solidity", json!(solidity));
    }
    put("blaze", building.blaze.as_ref().map_or(Value::Null, |fire| {
        json!({ "strength": fire.strength, "since": fire.since, "firefighters": fire.firefighters, "neighbours": fire.neighbours, "water": fire.water, "power": fire.power })
    }));
    put("fireRisk", building.fire_risk.as_ref().map_or(Value::Null, |risk| json!({ "monthly": risk.monthly, "causes": risk.causes })));
    // A tent is a house of level 0.
    if is_house {
        put("equipment", json!(building.equipment));
        put("equipmentOrders", json!(building.equipment_orders));
        put("equipped", building.equipped.as_ref().map_or(Value::Null, |equipped| {
            json!({ "working": equipped.working, "hearth": equipped.hearth, "mindPoints": equipped.mind_points, "contagionPercent": equipped.contagion_percent })
        }));
        put("atFire", json!(building.at_fire));
        put("level", json!(building.level));
        put("sickCount", json!(building.sick_count));
        put("invalidCount", json!(building.invalid_count));
        put("departures", map(&building.departures, |crisis| json!({ "of": crisis.of, "left": crisis.left, "count": crisis.count, "settledAt": crisis.settled_at, "extra": crisis.extra, "remaining": crisis.remaining })));
        put("repopulationBans", map(&building.repopulation_bans, |ban| json!({ "until": ban.until, "remaining": ban.remaining })));
        put("booking", building.booking.as_ref().map_or(Value::Null, |group| {
            json!({ "due": group.due, "count": group.count, "by": group.by, "cityId": group.city_id, "since": group.since })
        }));
        put("expedition", building.expedition.as_ref().map_or(Value::Null, |trip| {
            json!({ "citizenId": trip.citizen_id, "cityId": trip.city_id, "left": trip.left, "reaches": trip.reaches, "back": trip.back, "groups": trip.groups, "visited": trip.visited, "found": trip.found, "placeId": trip.place_id })
        }));
        put("explorerBack", building.explorer_back.as_ref().map_or(Value::Null, |home| {
            json!({ "turn": home.turn, "citizenId": home.citizen_id, "cityId": home.city_id, "groups": home.groups, "found": home.found, "placeId": home.place_id })
        }));
        put("expeditionWait", json!(building.expedition_wait));
        put("explorerBag", building.explorer_bag.as_ref().map_or(Value::Null, |bag| {
            json!({ "meals": bag.meals, "groups": bag.groups, "ordered": bag.ordered, "readyOn": bag.ready_on })
        }));
        put("applicants", json!(building.applicants));
        put("livedInSince", json!(building.lived_in_since));
        put("wealthy", json!(building.wealthy));
        put("awaiting", building.awaiting.as_ref().map_or(Value::Null, |wait| json!({ "stage": wait.stage, "since": wait.since })));
        put("joblessSince", json!(building.jobless_since));
        put("incomeOn", json!(building.income_on));
        put("outbreak", building.outbreak.as_ref().map_or(Value::Null, |outbreak| {
            json!({ "illness": outbreak.illness, "workPercent": outbreak.work_percent, "since": outbreak.since, "until": outbreak.until, "sick": outbreak.sick })
        }));
        for (field, moved) in [("movedIn", &building.moved_in), ("movedOut", &building.moved_out)] {
            if let Some(moved) = moved {
                put(field, match &moved.cause {
                    Some(cause) => json!({ "turn": moved.turn, "count": moved.count, "cause": cause, "causes": moved.causes }),
                    None => json!({ "turn": moved.turn, "count": moved.count }),
                });
            }
        }
        if let Some(dead) = &building.last_deaths {
            put("lastDeaths", json!({ "turn": dead.turn, "causes": dead.causes }));
        }
        if let Some(doing) = &building.free_time {
            put("freeTime", json!(doing));
        }
    }
    if let Some(table) = &building.meal_table {
        let mut eaten = json!({
            "fresh": table.fresh, "lastEaten": table.last_eaten, "reserve": table.reserve, "onTheWay": table.on_the_way, "brought": table.brought, "eaten": table.eaten,
            "missed": table.missed, "hunger": table.hunger,
            "drank": { "clean": table.drank.clean, "boiled": table.drank.boiled, "raw": table.drank.raw, "juice": table.drank.juice }, "thirst": table.thirst, "tap": table.tap,
            "fire": {
                "hearth": table.fire.hearth, "onTheWay": table.fire.on_the_way, "brought": table.fire.brought, "asked": table.fire.asked, "burnt": table.fire.burnt, "cold": table.fire.cold,
            },
        });
        if table.from_castle > 0 {
            eaten["fromCastle"] = json!(table.from_castle);
        }
        put("mealTable", eaten);
    }
    if let Some(held) = &building.wild_reserve {
        put("wildReserve", json!(held));
    }
    if let Some(workers) = building.workers {
        let absent: i64 = building.absent_sources.values().sum();
        let mut employees = json!({
            "worker": workers + absent + building.weakened, "weakened": building.weakened, "workerSources": building.worker_sources, "absentSources": building.absent_sources, "appointedFrom": building.appointed_from, "worker_need": building.worker_need,
        });
        if let Some(staff) = &building.depot {
            employees["crews"] = staff.crews.iter().map(|crew| json!({ "role": crew.role(), "skill": crew.skill, "posts": crew.posts, "sources": crew.sources, "absent": crew.absent, "weakened": crew.weakened, "founders": crew.founders })).collect();
            employees["crewFloor"] = json!(staff.floor);
            employees["crewLevel"] = json!(staff.level);
        }
        put("employees", employees);
    }
    row
}

/// The fields that moved, building by building; `null` empties a field. `employees` is laid over the row's own.
pub fn buildings_changed(before: &World, after: &World, houses: &[String]) -> Map<String, Value> {
    let mut changed = Map::new();
    for (id, building) in &after.buildings {
        let is_house = houses.contains(id);
        let old = before.buildings.get(id).map(|building| fields(building, is_house)).unwrap_or_default();
        let new = fields(building, is_house);
        let mut patch: Map<String, Value> = new.iter().filter(|(field, value)| old.get(*field) != Some(*value)).map(|(field, value)| (field.clone(), value.clone())).collect();
        // A field that is gone (a link undone, a service no longer paid for) is emptied.
        patch.extend(old.keys().filter(|field| !new.contains_key(*field)).map(|field| (field.clone(), Value::Null)));
        if !patch.is_empty() {
            changed.insert(id.clone(), Value::Object(patch));
        }
    }
    changed
}

fn citizen(citizen: &Citizen) -> Value {
    json!({
        "id": citizen.id, "arrivalTurn": citizen.arrival_turn, "workplaceId": citizen.workplace_id, "trade": citizen.trade,
        "constitution": { "convergence": citizen.convergence, "sensitivity": citizen.sensitivity },
        "health": citizen.health, "mentalHealth": citizen.mental_health, "severeMonths": citizen.severe_months, "invalid": citizen.invalid,
    })
}

/// Every resident of each house where something changed (an emptied house has none).
pub fn citizens_changed(before: &Citizens, after: &Citizens) -> Map<String, Value> {
    let none = Vec::new();
    before
        .keys()
        .chain(after.keys())
        .filter(|house| before.get(*house).unwrap_or(&none) != after.get(*house).unwrap_or(&none))
        .map(|house| (house.clone(), after.get(house).unwrap_or(&none).iter().map(citizen).collect()))
        .collect()
}

/// The wages a month moved, with the market each one answers (`DexieWageRateRepository`).
pub fn wages(moves: &[WageMove], market: &[SkillMarket]) -> Vec<Value> {
    moves
        .iter()
        .map(|moved| {
            let seen = market.iter().find(|one| one.skill == moved.skill && one.level == moved.level);
            let signal = match moved.signal {
                Signal::Shortage => "shortage",
                Signal::Slack => "slack",
                Signal::Balanced => "balanced",
            };
            json!({
                "skill": moved.skill, "level": moved.level, "amount": moved.amount as f64 / 100.0, "signal": signal,
                "jobs": seen.map(|one| one.jobs), "vacancies": seen.map(|one| one.vacancies), "idle": seen.map(|one| one.idle),
            })
        })
        .collect()
}
