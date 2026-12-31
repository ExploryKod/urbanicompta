//! The common reserve of wild food of a hamlet, kept at its granary (`WildReservePolicy.js`): one for the whole hamlet, on the row of one of its granaries. It takes food in while somebody works at one
//! and the goods leave it places; what is in can be eaten when nobody does.

use serde_json::Value;

use crate::links::entries;
use crate::price::{PriceCatalog, PriceError};
use crate::world::{Fresh, World, amount_of};

pub struct WildReserve {
    /// The granary that holds it.
    pub id: String,
    pub fresh: Fresh,
    /// How many times longer than in a house the food keeps there.
    pub shelf_factor: usize,
}

fn keeper<'c>(catalog: &'c PriceCatalog, kind: &str) -> Result<Option<&'c Value>, PriceError> {
    Ok(entries(catalog, kind, "hub")?.into_iter().find(|hub| hub["keepsWildFood"] == true))
}

/// None without a granary. The one that holds some is the reserve's, the first by its id when none does.
pub fn wild_reserve_of(catalog: &PriceCatalog, world: &World) -> Result<Option<WildReserve>, PriceError> {
    let mut found: Option<WildReserve> = None;
    for (id, building) in &world.buildings {
        let Some(hub) = keeper(catalog, &building.kind)? else { continue };
        if found.is_some() && building.wild_reserve.is_none() {
            continue;
        }
        let shelf_factor = hub["shelfLifeFactor"].as_u64().ok_or_else(|| PriceError::new(format!("\"{}\" does not say how long the food keeps there", building.kind)))? as usize;
        found = Some(WildReserve { id: id.clone(), fresh: building.wild_reserve.clone().unwrap_or_default(), shelf_factor });
        if building.wild_reserve.is_some() {
            break;
        }
    }
    Ok(found)
}

/// The portions it may hold today: the places the goods leave free where somebody works, and never more than `WILD_RESERVE_DAYS` days of meals. A basket holds the meals of a month's days.
pub fn wild_reserve_capacity(catalog: &PriceCatalog, world: &World, people: i64, meals_per_basket: i64) -> Result<i64, PriceError> {
    let figure = |name: &str| catalog.figure("meals", name)?.as_i64().ok_or_else(|| PriceError::new(format!("meals.{name} is no whole number")));
    let mut places = 0;
    for (id, building) in &world.buildings {
        let Some(hub) = keeper(catalog, &building.kind)? else { continue };
        let total_key = hub["totalKey"].as_str().ok_or_else(|| PriceError::new(format!("\"{}\" names no totalKey", building.kind)))?;
        let room = building.room().ok_or_else(|| PriceError::new(format!("the granary {id} does not say how much it holds")))?;
        places += (room - amount_of(&building.stocks, total_key)).max(0);
    }
    Ok((places * meals_per_basket).min(figure("WILD_RESERVE_DAYS")? * people) * figure("PORTIONS_PER_MEAL")?)
}
