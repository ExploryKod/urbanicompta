//! The abandoned castle of the story (`CastleCatalog.js`). The day the player has it taken down, the whole city opens its old granary and drinks from its well: for some months nobody
//! needs to gather nor to find water, and the bad water makes some people of every house ill, twice. As long as it is kept, it is a feat of the
//! city (`FeatCatalog.js`). The walls themselves come down as a construction site advances, and leave their stones and their beams on the ground.
//!
//! The decision is an informative line of the journal, and is stored nowhere else. Reasons: `docs/gameplay/FIRST_STAGES.md`.

use serde_json::Value;

use crate::journal::Journal;
use crate::price::{PriceCatalog, PriceError};
use crate::world::World;

const DISMANTLED: &str = "info_castle_dismantled";

fn wrong(what: impl std::fmt::Display) -> PriceError {
    PriceError::new(format!("[castle] {what}"))
}

/// What the castle gives the city on a day; nothing as long as the player has not had it taken down.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct CastleDay<'c> {
    /// The food left in its granary, while there is some: its well gives water as long.
    pub grain: Option<&'c str>,
    /// Those its water makes ill today, in each house that drinks it.
    pub sickness: Option<Sickness<'c>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Sickness<'c> {
    pub illness: &'c str,
    pub people: usize,
    /// How many it made ill the times before: it is the turn of others.
    pub spared: usize,
}

impl<'c> CastleDay<'c> {
    /// The days are counted from the decision: the day after is the first one the stores feed.
    pub fn of(catalog: &'c PriceCatalog, journal: &Journal, turn: i64, days_per_month: i64) -> Result<Self, PriceError> {
        let Some(line) = journal.lines().iter().find(|line| line.kind == DISMANTLED) else { return Ok(Self::default()) };
        let days = turn - i64::from(line.turn);
        let whole = |value: &Value, what: &str| value.as_i64().ok_or_else(|| wrong(format!("{what} is no whole number")));
        let months = whole(catalog.figure("castle", "CASTLE_SUPPLY_MONTHS")?, "how many months its stores last")?;
        let grain = catalog.figure("castle", "CASTLE_GRAIN")?.as_str().ok_or_else(|| wrong("what its granary holds has no name"))?;
        let mut sickness = None;
        let mut spared = 0;
        for wave in catalog.figure("castle", "CASTLE_ILLNESSES")?.as_array().ok_or_else(|| wrong("its illnesses are no list"))? {
            let people = whole(&wave["people"], "how many fall ill")? as usize;
            if days == whole(&wave["afterMonths"], "when they fall ill")? * days_per_month {
                sickness = Some(Sickness { illness: wave["illness"].as_str().ok_or_else(|| wrong("an illness has no name"))?, people, spared });
            }
            spared += people;
        }
        Ok(Self { grain: (1..=months * days_per_month).contains(&days).then_some(grain), sickness })
    }
}

/// Whether the castle stands and nobody has decided to take it down: it counts among the city's feats. The decision alone ends it, or the player would have both its stores and its fame.
pub fn is_kept(catalog: &PriceCatalog, journal: &Journal, world: &World) -> Result<bool, PriceError> {
    if journal.lines().iter().any(|line| line.kind == DISMANTLED) {
        return Ok(false);
    }
    let castle = catalog.figure("castle", "CASTLE_SITE_TYPE")?;
    Ok(world.buildings.values().any(|piece| castle == piece.kind.as_str()))
}

/// The pieces still standing come down with the work, those of the front first: each keeps what it holds, and its new type lets the builders take it.
pub(crate) fn bring_down(world: &mut World, falls: &str, leaves: &str, standing: usize) {
    let mut pieces: Vec<(i64, i64, String)> =
        world.buildings.iter().filter(|(_, piece)| piece.kind == falls).map(|(id, piece)| (piece.x + piece.y, piece.y, id.clone())).collect();
    pieces.sort();
    for (.., id) in pieces.iter().take(pieces.len().saturating_sub(standing)) {
        world.buildings.get_mut(id).expect("a piece of the castle").kind = leaves.to_owned();
    }
}
