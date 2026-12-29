//! Who a pay is for (`PayslipPolicy.js`): a household's pay is one line per payer, and the line says which citizens it pays and how much each,
//! to the centime. Sums are centimes.

use std::collections::BTreeMap;

use crate::journal::{Line, PaidCitizen, Payslip};
use crate::ledger::holder_of;
use crate::money::{rate_of, round_half_up};
use crate::pay::{Bands, Withheld, income_tax};

const PAYSLIP_KINDS: [&str; 5] = ["household_wage", "public_wage", "household_benefit", "household_gathering_aid", "household_sickness_benefit"];

/// One of those a pay is shared between.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Payee {
    pub citizen_id: String,
    /// `None` for a pay that is no wage.
    pub skill: Option<String>,
    /// A full month of the trade; `None`: the share itself.
    pub wage: Option<i64>,
    /// Off sick, so not paid by the employer.
    pub absent: bool,
    pub weight: i128,
}

/// The residents of a house the city pays.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Residents {
    /// The fit first: they are the ones who gather.
    pub unemployed: Vec<String>,
    pub invalid: Vec<String>,
    pub founders: Vec<String>,
}

/// The names of a crew by house, those off sick last.
pub type CrewNames = BTreeMap<String, Vec<String>>;

/// Who the counts of the buildings are.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct People {
    /// By workplace; one crew, but in a construction company.
    pub staff: BTreeMap<String, Vec<CrewNames>>,
    pub residents: BTreeMap<String, Residents>,
}

/// A whole sum shared by weights: the shares add up to it, and none is above its weight as long as the sum is not above theirs.
pub fn share_out(total: i64, weights: &[i128]) -> Result<Vec<i64>, String> {
    let sum: i128 = weights.iter().sum();
    if sum <= 0 {
        return if total == 0 { Ok(vec![0; weights.len()]) } else { Err(format!("{total} centimes to share out and nobody to receive them")) };
    }
    let (mut reached, mut given) = (0, 0);
    Ok(weights
        .iter()
        .map(|weight| {
            reached += weight;
            let up_to = i128::from(total) * reached / sum;
            let share = up_to - given;
            given = up_to;
            share as i64
        })
        .collect())
}

/// The rates a payslip shows, the employee's then the employer's.
pub type ShownRates = (f64, f64);

/// The payslip of one line: its gross shared by the payees' weights, what it withholds by what each is paid.
pub fn payslip_of(payees: Vec<Payee>, gross: i64, withheld: Withheld, rates: ShownRates, late: bool) -> Result<Payslip, String> {
    let wide = |values: &[i64]| values.iter().map(|value| i128::from(*value)).collect::<Vec<_>>();
    let grosses = share_out(gross, &payees.iter().map(|payee| payee.weight).collect::<Vec<_>>())?;
    let contributions = share_out(withheld.contribution, &wide(&grosses))?;
    let bases: Vec<i64> = grosses.iter().zip(&contributions).map(|(gross, contribution)| gross - contribution).collect();
    let taxes = share_out(withheld.tax, &wide(&bases))?;
    let people = payees
        .into_iter()
        .enumerate()
        .map(|(index, payee)| PaidCitizen {
            citizen_id: payee.citizen_id,
            skill: payee.skill,
            wage: payee.wage.unwrap_or(grosses[index]),
            absent: payee.absent,
            gross: grosses[index],
            contribution: contributions[index],
            tax: taxes[index],
        })
        .collect();
    Ok(Payslip { late, employee_rate: rates.0, employer_rate: rates.1, people })
}

/// One crew of a workplace, as one house gives it: its trade, its wage, who works and who is off sick.
pub struct CrewShare<'c> {
    pub skill: &'c str,
    pub wage: i64,
    pub working: u32,
    pub absent: u32,
}

/// The citizens of a house a workplace pays, trade by trade: those at work for a full wage, the sick for nothing.
pub fn wage_payees(people: &People, workplace: &str, house: &str, crews: &[CrewShare<'_>]) -> Result<Vec<Payee>, String> {
    let staff = people.staff.get(workplace);
    let mut payees = Vec::new();
    for (index, crew) in crews.iter().enumerate() {
        let names = staff.and_then(|staff| staff.get(index)).and_then(|crew| crew.get(house)).map_or(&[][..], Vec::as_slice);
        if names.len() as u32 != crew.working + crew.absent {
            return Err(format!(
                "{workplace} employs {} + {} (off sick) people of the house {house} at \"{}\", and {} are named",
                crew.working, crew.absent, crew.skill, names.len()
            ));
        }
        payees.extend(names.iter().enumerate().map(|(position, citizen)| {
            let works = (position as u32) < crew.working;
            let weight = if works { i128::from(crew.wage) } else { 0 };
            Payee { citizen_id: citizen.clone(), skill: Some(crew.skill.to_owned()), wage: Some(crew.wage), absent: !works, weight }
        }));
    }
    Ok(payees)
}

/// Those who share a pay of the city equally.
pub fn equal_payees(citizens: &[String]) -> Vec<Payee> {
    citizens.iter().map(|citizen| Payee { citizen_id: citizen.clone(), skill: None, wage: None, absent: false, weight: 1 }).collect()
}

/// The figures the sickness allowance is counted with (`SicknessCoverCatalog.js`).
#[derive(Debug, Clone, Copy)]
pub struct Allowance {
    pub indemnity: f64,
    pub waiting: f64,
    pub pension: f64,
}

/// Those the sickness allowance of a house is for: the sick workers on the wage they miss, the invalid on the base of the benefits.
pub fn allowance_payees(sick: Vec<Payee>, invalid: &[String], benefit_base: i64, figures: Allowance) -> Vec<Payee> {
    let points = |rate: f64| i128::from(round_half_up(rate * 10_000.0));
    let sick = sick.into_iter().map(|payee| {
        let weight = i128::from(payee.wage.unwrap_or(0)) * points(figures.indemnity) * points(1.0 - figures.waiting);
        Payee { weight, ..payee }
    });
    let pension = i128::from(benefit_base) * points(figures.pension) * points(1.0);
    let invalid = invalid.iter().map(|citizen| Payee { citizen_id: citizen.clone(), skill: None, wage: Some(benefit_base), absent: false, weight: pension });
    sick.chain(invalid).collect()
}

/// What a company still owes each citizen of a house, from the payslips of the wages it could not pay and of the late ones it paid since.
fn wage_payees_owed(lines: &[Line], debtor: &str, account_kind: Option<&str>, creditor: &str) -> Result<Vec<Payee>, String> {
    let mut owed: BTreeMap<(String, Option<String>), i128> = BTreeMap::new();
    for line in lines {
        let Some((holder, kind)) = holder_of(line) else { continue };
        let is_owed = line.kind == "od_payable_wage" && holder == debtor && kind == account_kind && line.counterparty.as_deref() == Some(creditor);
        let late = line.payslip.as_ref().is_some_and(|payslip| payslip.late);
        let is_paid = line.kind == "household_wage" && late && holder == creditor && line.counterparty.as_deref() == Some(debtor);
        if !is_owed && !is_paid {
            continue;
        }
        let payslip = line.payslip.as_ref().ok_or_else(|| format!("the {} line \"{}\" does not say who it is for", line.kind, line.description))?;
        for person in &payslip.people {
            let gross = i128::from(person.gross);
            *owed.entry((person.citizen_id.clone(), person.skill.clone())).or_default() += if is_owed { gross } else { -gross };
        }
    }
    Ok(owed
        .into_iter()
        .filter(|(_, weight)| *weight > 0)
        .map(|((citizen_id, skill), weight)| Payee { citizen_id, skill, wage: None, absent: false, weight })
        .collect())
}

/// What a household was paid in a month (1 to 12), net of the contribution (`PayslipReadingPolicy.js`).
pub fn received_in_month(lines: &[Line], house: &str, year: u32, month: u8) -> i64 {
    lines
        .iter()
        .filter(|line| PAYSLIP_KINDS.contains(&line.kind.as_str()) && line.year() == year && line.month == Some(month))
        .filter(|line| holder_of(line).is_some_and(|(holder, _)| holder == house))
        .map(|line| {
            let legs = line.entry().map_or(&[][..], |entry| entry.legs());
            line.amount - legs.iter().filter(|leg| leg.account == "431").map(|leg| leg.debit - leg.credit).sum::<i64>()
        })
        .sum()
}

/// A wage of an earlier month that is paid now.
pub struct LateWage<'w> {
    pub debtor: &'w str,
    pub account_kind: Option<&'w str>,
    pub house: &'w str,
    pub gross: i64,
    /// What the household is paid in the month besides, net of the contribution: the tax is on top of it.
    pub received: i64,
}

/// What a late wage withholds, and who it is for.
pub fn late_wage(lines: &[Line], wage: &LateWage<'_>, employee_rate: f64, bands: Bands) -> Result<(Withheld, Payslip), String> {
    let contribution = rate_of(wage.gross, employee_rate, 1, 1);
    let net = wage.gross - contribution;
    let tax = net.min(income_tax(wage.received + net, bands) - income_tax(wage.received, bands));
    let withheld = Withheld { contribution, tax };
    let payees = wage_payees_owed(lines, wage.debtor, wage.account_kind, wage.house)?;
    // The employer's contribution was booked with the month the wage was earned in.
    Ok((withheld, payslip_of(payees, wage.gross, withheld, (employee_rate, 0.0), true)?))
}
