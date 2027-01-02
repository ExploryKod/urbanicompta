//! The abandoned castle of the story (`CastleCatalog.js`). Taken down, it comes down stage by stage (`sites.rs`): each stage gives the whole city days of food and water from its old granary and its
//! well, so that nobody needs to gather nor to find water, and leaves stones and beams for the other sites. The more builders, the sooner it is down and the more each stage gives. The bad water makes
//! some people of every house ill, twice. As long as it is kept, it is a feat of the city (`FeatCatalog.js`).
//!
//! Each decision and each stage is an informative line of the journal, and is stored nowhere else: the last decision holds. Nothing is given before the first stage, and the player may keep the castle
//! until then. Reasons: `docs/gameplay/FIRST_STAGES.md`.

use serde_json::{Value, json};

use crate::journal::Journal;
use crate::ledger::Request;
use crate::price::{PriceCatalog, PriceError};
use crate::world::World;

const DISMANTLED: &str = "info_castle_dismantled";
const KEPT: &str = "info_castle_kept";
const STAGE: &str = "info_castle_stage";

fn wrong(what: impl std::fmt::Display) -> PriceError {
    PriceError::new(format!("[castle] {what}"))
}

/// The days the stores feed the city, first and last, one span for each stage reached: a stage reached while the one before still feeds comes after it.
fn spans(journal: &Journal) -> Result<Vec<(i64, i64)>, PriceError> {
    let mut spans: Vec<(i64, i64)> = Vec::new();
    for line in journal.lines().iter().filter(|line| line.kind == STAGE) {
        let days = line.days.ok_or_else(|| wrong("a stage does not say how many days it feeds the city"))?;
        let first = spans.last().map_or(0, |(_, last)| *last).max(i64::from(line.turn)) + 1;
        spans.push((first, first + days - 1));
    }
    Ok(spans)
}

/// What the line of a stage says. `days`: how long it feeds the city.
pub(crate) fn stage_line(stage: i64, count: i64, days: i64) -> Request {
    Request {
        kind: STAGE.to_owned(),
        description: format!("[Informatif] Château : palier {stage} sur {count}, {days} jours de vivres"),
        business_key: Some(format!("{STAGE}:{stage}")),
        days: Some(days),
        ..Request::default()
    }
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
    /// The illnesses come after so many days of drinking from the well, whatever the days it gave nothing in between.
    pub fn of(catalog: &'c PriceCatalog, journal: &Journal, turn: i64, days_per_month: i64) -> Result<Self, PriceError> {
        let spans = spans(journal)?;
        if !spans.iter().any(|(first, last)| (*first..=*last).contains(&turn)) {
            return Ok(Self::default());
        }
        let drunk: i64 = spans.iter().map(|(first, last)| (turn.min(*last) - first + 1).max(0)).sum();
        let whole = |value: &Value, what: &str| value.as_i64().ok_or_else(|| wrong(format!("{what} is no whole number")));
        let grain = catalog.figure("castle", "CASTLE_GRAIN")?.as_str().ok_or_else(|| wrong("what its granary holds has no name"))?;
        let mut sickness = None;
        let mut spared = 0;
        for wave in catalog.figure("castle", "CASTLE_ILLNESSES")?.as_array().ok_or_else(|| wrong("its illnesses are no list"))? {
            let people = whole(&wave["people"], "how many fall ill")? as usize;
            if drunk == whole(&wave["afterMonths"], "when they fall ill")? * days_per_month {
                sickness = Some(Sickness { illness: wave["illness"].as_str().ok_or_else(|| wrong("an illness has no name"))?, people, spared });
            }
            spared += people;
        }
        Ok(Self { grain: Some(grain), sickness })
    }
}

/// What the screens read of it at the end of a day: `stage`, how many were reached; `daysLeft`, how long its stores still feed the city; `given`, the days of them gained today; `illness`, the one
/// its water gave today (`today`).
pub fn castle_facts(journal: &Journal, turn: i64, today: &CastleDay) -> Result<Value, PriceError> {
    let spans = spans(journal)?;
    let given: i64 = journal.lines().iter().filter(|line| line.kind == STAGE && i64::from(line.turn) == turn).filter_map(|line| line.days).sum();
    Ok(json!({
        "stage": spans.len(),
        "daysLeft": spans.last().map_or(0, |(_, last)| (last - turn).max(0)),
        "given": given,
        "illness": today.sickness.map(|sickness| sickness.illness),
    }))
}

/// Whether the castle stands and is not to be taken down: it counts among the city's feats. The decision alone ends it, before the first wall falls.
pub fn is_kept(catalog: &PriceCatalog, journal: &Journal, world: &World) -> Result<bool, PriceError> {
    let decision = journal.lines().iter().rev().find(|line| line.kind == DISMANTLED || line.kind == KEPT);
    if decision.is_some_and(|line| line.kind == DISMANTLED) {
        return Ok(false);
    }
    let castle = catalog.figure("castle", "CASTLE_SITE_TYPE")?;
    Ok(world.buildings.values().any(|piece| castle == piece.kind.as_str()))
}

/// Pieces come down until so many are left standing, those of the front first. Each keeps what it holds, times `percent`, and its new type lets the builders take it.
pub(crate) fn bring_down(world: &mut World, falls: &str, leaves: &str, standing: i64, percent: i64) {
    let mut pieces: Vec<(i64, i64, String)> =
        world.buildings.iter().filter(|(_, piece)| piece.kind == falls).map(|(id, piece)| (piece.x + piece.y, piece.y, id.clone())).collect();
    pieces.sort();
    for (.., id) in pieces.iter().take(pieces.len().saturating_sub(standing as usize)) {
        let piece = world.buildings.get_mut(id).expect("a piece of the castle");
        piece.kind = leaves.to_owned();
        for units in piece.stocks.values_mut() {
            *units = (*units * percent + 50) / 100;
        }
    }
}
