//! The monthly aid of the city to the companies the player chose (`SettleOperatingAid.js`, `CompanyCoveragePolicy.js`): a share of what their sales leave unpaid of their
//! running costs over the last months settled, up to a monthly cap, paid before the month's charges. A Treasury that cannot pay it pays nothing.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use crate::aid::Company;
use crate::journal::{Body, Journal, Line};
use crate::ledger::{Chart, Date, LedgerError, Outcome, Request, must_record, record};
use crate::money::round_quotient;

/// What the player set for one company.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OperatingAid {
    pub percent: i64,
    /// In euros.
    pub monthly_cap: i64,
}

/// How what a company misses is read.
pub struct Coverage {
    months: i64,
    goods_accounts: Vec<String>,
}

impl Coverage {
    pub fn from_json(catalogs: &Value) -> Result<Self, String> {
        let aid = &catalogs["companyAid"];
        Ok(Self {
            months: aid["COVERAGE_MONTHS"].as_i64().ok_or("the catalogs give no companyAid.COVERAGE_MONTHS")?,
            goods_accounts: aid["COVERAGE_GOODS_ACCOUNTS"]
                .as_array()
                .ok_or("the catalogs give no companyAid.COVERAGE_GOODS_ACCOUNTS")?
                .iter()
                .map(|account| account.as_str().map(str::to_owned).ok_or("an account of COVERAGE_GOODS_ACCOUNTS is no text"))
                .collect::<Result<_, _>>()?,
        })
    }

    /// What is missing over the months that end with `turn`, the city's other subsidies counted, in centimes; `None` while no wage was booked in one of them.
    fn missing(&self, lines: &[Line], company: &str, turn: i64, days: i64) -> Option<i64> {
        let mut months_paid = BTreeSet::new();
        let (mut costs, mut margin, mut subsidies) = (0, 0, 0);
        for line in lines {
            let Body::Posted(entry) = &line.body else { continue };
            let at = i64::from(line.turn);
            if at > turn || at <= turn - self.months * days || line.account_key() != Some(company) {
                continue;
            }
            for leg in entry.legs() {
                let account = leg.account.as_str();
                let charged = leg.debit - leg.credit;
                if account.starts_with("70") {
                    margin -= charged;
                } else if self.goods_accounts.iter().any(|goods| goods == account) {
                    margin -= charged;
                } else if account.starts_with('6') && !account.starts_with("67") && !account.starts_with("69") {
                    costs += charged;
                } else if account.starts_with("74") && line.kind != "operating_aid_received" {
                    subsidies -= charged;
                }
                if account.starts_with("641") && leg.debit > 0 {
                    months_paid.insert((turn - at) / days);
                }
            }
        }
        (months_paid.len() as i64 >= self.months).then(|| costs.min((costs - margin - subsidies).max(0)))
    }
}

/// Returns what the Treasury could not pay, in centimes. `days`: the turns of a month.
#[allow(clippy::too_many_arguments)]
pub fn settle_operating_aid(
    journal: &mut Journal,
    chart: &Chart,
    coverage: &Coverage,
    hamlet_id: &str,
    date: Date,
    month_name: &str,
    days: i64,
    companies: &[Company],
    aids: &BTreeMap<String, OperatingAid>,
) -> Result<i64, LedgerError> {
    let mut unpaid = 0;
    for company in companies {
        let id = &company.id;
        let Some(aid) = aids.get(id).filter(|aid| aid.percent > 0) else { continue };
        let Some(missing) = coverage.missing(journal.lines(), id, i64::from(date.turn) - 1, days) else { continue };
        let amount = (aid.monthly_cap * 100).min(round_quotient(i128::from(missing) * i128::from(aid.percent), 100 * i128::from(coverage.months)));
        if amount <= 0 {
            continue;
        }
        let line = |kind: &str, label: &str, of_company: bool| Request {
            kind: kind.to_owned(),
            amount,
            description: format!("{label} {} - {month_name} {}", company.name, date.year),
            business_key: Some(format!("{kind}:{hamlet_id}:{id}:{}:{}", date.year, date.month_index)),
            building_instance_id: Some(id.clone()),
            account_building_id: of_company.then(|| id.clone()),
            counterparty: (!of_company).then(|| id.clone()),
            transaction_id: Some(format!("operating_aid:{id}:{}:{}", date.year, date.month_index)),
            ..Request::default()
        };
        // The State's line first: what it cannot pay reaches nobody.
        if record(journal, chart, hamlet_id, date, line("operating_aid", "Aide mensuelle versée à", false))? == Outcome::TreasuryInsufficient {
            unpaid += amount;
            continue;
        }
        must_record(journal, chart, hamlet_id, date, line("operating_aid_received", "Aide mensuelle de la ville reçue par", true))?;
    }
    Ok(unpaid)
}
