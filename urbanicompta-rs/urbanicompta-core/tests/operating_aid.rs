//! Parity of the monthly aid to the companies (`tests/parity/operatingAid.test.js`): over the same months, the same aids must be paid, and the same left unpaid.
//! The scenario is generated (`OPERATING_AID_OUT=$PWD/tests/parity/reference/operating-aid.json pnpm test tests/parity/operatingAid`).

mod common;

use std::collections::BTreeMap;

use urbanicompta_core::aid::Company;
use urbanicompta_core::journal::{Journal, Line};
use urbanicompta_core::ledger::{Chart, Date};
use urbanicompta_core::operating_aid::{Coverage, OperatingAid, settle_operating_aid};
use common::*;
use serde_json::Value;

fn expected_line(value: &Value) -> Line {
    let mut line = value.clone();
    line["hamletId"] = Value::from("h1");
    line_of(&line)
}

#[test]
#[ignore = "needs the generated scenario and the catalogs"]
fn the_same_aids_are_paid() {
    let scenario = read(&format!("{ROOT}/tests/parity/reference/operating-aid.json"));
    let catalogs = catalogs();
    let chart = Chart::from_json(&catalogs).expect("a chart");
    let coverage = Coverage::from_json(&catalogs).expect("how what is missing is read");
    let companies: Vec<Company> =
        list(&scenario["companies"]).iter().map(|one| Company { id: text(one, "buildingId").to_owned(), name: text(one, "name").to_owned() }).collect();
    let aids: BTreeMap<String, OperatingAid> = scenario["aids"]
        .as_object()
        .expect("the aids")
        .iter()
        .map(|(id, aid)| (id.clone(), OperatingAid { percent: whole(&aid["percent"]), monthly_cap: whole(&aid["monthlyCap"]) }))
        .collect();
    let lines = list(&scenario["lines"]);
    let mut journal = Journal::default();
    for month in list(&scenario["months"]) {
        let (from, paid_to, to) = (whole(&month["from"]) as usize, whole(&month["paidTo"]) as usize, whole(&month["to"]) as usize);
        let date = Date { turn: count(&month["time"]), year: count(&month["year"]), month_index: count(&month["monthIndex"]) as u8 };
        let unpaid = settle_operating_aid(&mut journal, &chart, &coverage, "h1", date, text(month, "month"), whole(&scenario["days"]), &companies, &aids).expect("the aids");
        assert_eq!(unpaid, centimes(&month["unpaid"]), "what stayed unpaid at turn {}", date.turn);
        assert_eq!(journal.lines().len(), paid_to, "the aids of turn {}", date.turn);
        for (line, expected) in journal.lines()[from..].iter().zip(&lines[from..paid_to]) {
            assert_eq!(line, &expected_line(expected), "an aid of turn {}", date.turn);
        }
        for line in &lines[paid_to..to] {
            assert!(journal.record(expected_line(line)), "a line of the month");
        }
    }
}
