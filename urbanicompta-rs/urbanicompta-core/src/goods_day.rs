//! What the city made, needed and used up of each good on a day, written once as a row of the day's trace (`goods_day`): the screens add these rows up, and compute none of it. Each figure is in what
//! the player counts it in: meals for the food, cubic metres for the water, logs for the fire, its own unit for any other good.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use crate::links::{entries, goods};
use crate::meals::{DAY_OF_DRINK, LOG_SHARES, drink_per_unit};
use crate::price::{PriceCatalog, PriceError};
use crate::turn::Event;
use crate::world::World;

type Amounts = BTreeMap<String, f64>;

fn add(amounts: &mut Amounts, name: &str, amount: f64) {
    if amount > 0.0 {
        *amounts.entry(name.to_owned()).or_default() += amount;
    }
}

/// The day's row. `made`: by good, the wild food and the wood gathered by hand included; `asked`: of the food, the water and the fire, by the field where a house keeps what it got of that need;
/// `used`: by good, the water apart (`drunk`), by what it was; `byHand`: of what was made, the wood the houses gathered themselves.
pub fn goods_of_day(catalog: &PriceCatalog, world: &World, events: &[Event], days_per_month: i64, year: i64, month: i64) -> Result<Value, PriceError> {
    let portions_per_meal = catalog
        .figure("meals", "PORTIONS_PER_MEAL")?
        .as_i64()
        .ok_or_else(|| PriceError::new("meals.PORTIONS_PER_MEAL is no whole number".to_owned()))? as f64;
    let (mut made, mut asked, mut used, mut drunk, mut by_hand) = (Amounts::new(), Amounts::new(), Amounts::new(), Amounts::new(), Amounts::new());

    let mut foods = BTreeSet::new();
    for kind in catalog.building_types() {
        for need in entries(catalog, kind, "consumer")?.into_iter().filter(|need| need["mealByMeal"] == true) {
            foods.extend(goods(need));
        }
    }
    for event in events {
        let Event::Made { category, quantity } = event else { continue };
        // A basket of food is a month of meals.
        let counted_in = if foods.contains(category.as_str()) { days_per_month } else { 1 };
        add(&mut made, category, (quantity * counted_in) as f64);
    }

    for house in world.buildings.values() {
        let Some(table) = &house.meal_table else { continue };
        let people = table.hunger.len() as f64;
        for (kind, portions) in &table.brought {
            add(&mut made, kind, *portions as f64 / portions_per_meal);
        }
        for (kind, portions) in &table.eaten {
            add(&mut used, kind, *portions as f64 / portions_per_meal);
        }
        for need in entries(catalog, &house.kind, "consumer")? {
            let field = || need["outcomeField"].as_str().ok_or_else(|| PriceError::new(format!("a need of a \"{}\" names no outcomeField", house.kind)));
            if need["mealByMeal"] == true {
                add(&mut asked, field()?, people);
            } else if need["drunkDaily"] == true {
                let per_unit = drink_per_unit(need, days_per_month)? as f64;
                add(&mut asked, field()?, people * DAY_OF_DRINK as f64 / per_unit);
                let drank = &table.drank;
                for (drink, amount) in [("clean", drank.clean), ("boiled", drank.boiled), ("raw", drank.raw), ("juice", drank.juice)] {
                    add(&mut drunk, drink, amount as f64 / per_unit);
                }
            } else if need["burntDaily"] == true {
                let per_log = (LOG_SHARES * days_per_month) as f64;
                let log = goods(need).first().copied().ok_or_else(|| PriceError::new("the fire of a house names no good".to_owned()))?;
                add(&mut asked, field()?, table.fire.asked as f64 / per_log);
                add(&mut used, log, table.fire.burnt as f64 / per_log);
                add(&mut made, log, table.fire.brought as f64 / per_log);
                add(&mut by_hand, log, table.fire.brought as f64 / per_log);
            }
        }
    }
    Ok(json!({
        "transactionType": "game_event", "event": "goods_day", "fromId": Value::Null, "quantity": 0,
        "details": { "made": made, "asked": asked, "used": used, "drunk": drunk, "byHand": by_hand }, "year": year, "month": month,
    }))
}
