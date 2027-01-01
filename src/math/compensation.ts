import { equityYear, paydays, type YearOptions } from "./equity";
import { sellLot } from "./espp";
import { catchUp, matchOn, mostHsa, planRoom as roomInPlan } from "./mostSaved";
import { applyWithholding, buildCalendar, sum as centSum, type Paycheck } from "./payrollCalendar";
import {
  ALL_YEAR,
  addShares,
  byHome,
  byState,
  byTaxer,
  byWork,
  isSameState,
  monthsInto,
  monthsThrough,
  only,
  paidTwice,
  paymentShares,
  payShares,
  placeAt,
  placesIn,
  salaryByPlace,
  salaryTwice,
  statesAmong,
  type Twice,
  taxersIn,
  taxesPayEarnedThere,
  vestedAt,
  vestShares,
} from "./places";
import {
  calculateTax,
  caSdiRate,
  federalWithholding,
  funding,
  type Income,
  limits,
  type StatePart,
  taxDefaults,
} from "./taxEngine";
import { attributeTaxes, type SourceId } from "./taxSources";
import type { Field, PayInput, WorkPlace } from "./types";
import { addMonths, clamp, type DeepPartial, merge, monthOf, positive, yearOf } from "./util";

const sum = <K extends string>(rows: Record<K, number>[], key: K) =>
  rows.reduce((n, r) => n + r[key], 0);

/** Adds up several parts of the year's income. */
const addUp = (parts: StatePart["income"][]) =>
  parts.reduce((all: Record<string, number>, part) => {
    for (const [key, value] of Object.entries(part))
      if (typeof value === "number") all[key] = (all[key] ?? 0) + value;
    return all;
  }, {}) as StatePart["income"];

/** No pay, no savings, single, no state tax. These fill in anything the caller leaves out. */
export function payDefaults(): PayInput {
  return {
    taxYear: 2026,
    age: 30,
    salary: 0,
    salaryGrowth: 0,
    bonusPercent: 0,
    bonusMonth: 3,
    earnedElsewhere: 0,
    frequency: "biweekly",
    firstPayday: "2026-01-02",
    stockGrowth: 0,
    sharePrice: 0,
    grants: [],
    tax: taxDefaults(),
    retirement: {
      traditional: 0,
      roth: 0,
      max401k: false,
      mega: 0,
      megaEnabled: false,
      maxMega: false,
      employerAnnual: 0,
      matchRate: 1,
      matchPercent: 0,
      nextMatchRate: 0,
      nextMatchPercent: 0,
      bonusEligible: true,
      rsuEligible: false,
      contributionGrowth: 0.025,
      priorDeferrals: 0,
      priorEmployer: 0,
      priorAfterTax: 0,
      ira: 0,
      maxIra: false,
      iraMode: "roth",
      iraPretaxBalance: 0,
      iraBasis: 0,
      conversionDelayMonths: 0,
      priorYearWages: 0,
    },
    hsa: {
      eligible: true,
      coverage: "single",
      employee: 0,
      maxContribution: false,
      employer: 0,
      payroll: true,
      eligibleMonths: 12,
      prior: 0,
    },
    benefits: { health: 0, dental: 0, vision: 0, fsa: 0, otherPretax: 0, otherPosttax: 0 },
    espp: {
      enabled: false,
      qualifiedPlan: true,
      rate: 0,
      bonusEligible: false,
      discount: 0.15,
      lookback: true,
      offerPrice: 100,
      purchasePrice: 100,
      salePrice: 100,
      periodMonths: 6,
      start: "2026-01-01",
      holdMonths: 0,
      holdShares: false,
      shareCap: 0,
      annualFmvLimit: 25000,
      fractional: false,
      fee: 0,
    },
    payroll: { useYtd: true, elections: {}, records: [] },
  };
}

// With a share price set, every future vest, purchase and sale uses it. Grant and offering prices are past.
function priced(c: PayInput): PayInput {
  const price = positive(c.sharePrice);
  if (!price) return c;
  return {
    ...c,
    grants: c.grants.map((g) => ({ ...g, vestPrice: price })),
    espp: { ...c.espp, purchasePrice: price, salePrice: price },
  };
}

export type CalculateOptions = YearOptions & {
  salary?: number | undefined;
  bonusPercent?: number | undefined;
  otherIncome?: number | undefined;
  spouseIncome?: number | undefined;
  /** Wages from another employer in the same year. */
  extraWages?: number | undefined;
  capitalLossCarry?: number | undefined;
  iraPretaxBalance?: number | undefined;
};

export type PayYear = ReturnType<typeof calculatePay>;

/** One calendar year of pay: every paycheck, vest, contribution and tax. */
export function calculatePay(
  input: DeepPartial<PayInput>,
  year = input.taxYear ?? 2026,
  options: CalculateOptions = {},
) {
  const c = priced(merge(payDefaults(), input));
  if (!Number.isInteger(year) || year < 2026 || year > 2200)
    throw new Error("Tax year must be between 2026 and 2200.");
  const warnings: string[] = [];
  const l = limits(year, c.tax);
  const r = c.retirement;
  const h = c.hsa;
  const b = c.benefits;
  const offset = year - c.taxYear;
  const age = c.age + offset;
  const first = offset === 0;
  const grow = (1 + r.contributionGrowth) ** Math.max(0, offset);
  c.grants.forEach((g, i) => {
    if ((g.cliff ?? 0) > g.months)
      warnings.push(
        `Grant ${i + 1}: the wait before the first vest is longer than the grant, so everything vests at the end.`,
      );
  });

  const employed = options.employed !== false;
  const startSalary = employed
    ? positive(options.salary ?? c.salary * (1 + c.salaryGrowth) ** offset)
    : 0;
  const startBonus = c.cashPayments
    ? c.cashPayments.reduce((n, p) => n + (yearOf(p.date) === year ? p.amount : 0), 0)
    : startSalary * positive(options.bonusPercent ?? c.bonusPercent);
  const planned = equityYear(c, year, startSalary, startBonus, options);
  const rsuGross = sum(planned.months, "rsu");
  const rsuCash = sum(planned.months, "rsuCash");
  const esppSpread = sum(planned.months, "esppSpread");
  const targets = plannedContributions();
  const calendar = buildCalendar(c, year, {
    dates: paydays(c, year),
    salary: startSalary,
    bonus: startBonus,
    limits: l,
    employed,
    targets: { ...targets, esppByDate: planned.esppByDate },
  });
  const {
    salary,
    bonus,
    traditional,
    roth,
    mega,
    hsa,
    employer,
    hsaEmployer,
    health: benefits,
    post: postBenefits,
  } = calendar.totals;

  // Run stock again now that the paychecks, and so the purchase plan deductions, are known.
  const eq = equityYear(c, year, salary, bonus, options, calendar.rows);
  for (const row of calendar.rows)
    if (row.source === "forecast") row.espp = eq.esppByDate[row.date] ?? 0;
  eq.months.forEach((month, m) => {
    const funded = centSum(
      calendar.rows.filter((x) => monthOf(x.date) === m + 1),
      "espp",
    );
    const unmatched = funded - month.esppContrib;
    if (Math.abs(unmatched) <= 0.01) return;
    eq.stockAssets += unmatched;
    month.esppContrib = funded;
    warnings.push(
      "Some recorded stock plan deductions fall outside the offering dates and stay as waiting cash. Review enrollment.",
    );
  });
  calendar.totals.espp = centSum(calendar.rows, "espp");
  applyWithholding(calendar, c, year, eq.rsuVests);
  warnings.push(...calendar.warnings);

  /** Yearly contributions as asked for, cut to the yearly limits. */
  function plannedContributions() {
    const cap = (name: string, value: number, limit: number) => {
      const asked = positive(value);
      const allowed = Math.max(0, limit);
      if (asked > allowed + 0.01)
        warnings.push(`${name} capped at ${Math.round(allowed).toLocaleString("en-US")}.`);
      return Math.min(asked, allowed);
    };
    const eligible = Math.min(
      l.compensation,
      startSalary +
        (r.bonusEligible ? startBonus : 0) +
        (r.rsuEligible ? rsuGross + esppSpread : 0),
    );
    const prior = first
      ? { deferrals: r.priorDeferrals, plan: r.priorEmployer + r.priorAfterTax, hsa: h.prior }
      : { deferrals: 0, plan: 0, hsa: 0 };
    const room = Math.min(eligible, l.deferral + catchUp(l, age) - prior.deferrals);
    let pretax = cap(
      "Traditional 401(k)",
      r.max401k ? room - Math.min(room, positive(r.roth)) : r.traditional * grow,
      room,
    );
    let rothPart = cap("Roth 401(k)", r.max401k ? r.roth : r.roth * grow, room - pretax);
    const lastYearWages = r.priorYearWages || (r.max401k ? startSalary / (1 + c.salaryGrowth) : 0);
    if (catchUp(l, age) && lastYearWages > l.rothCatchupThreshold && pretax > l.deferral) {
      rothPart += pretax - l.deferral;
      pretax = l.deferral;
      warnings.push("Catch-up contributions moved to Roth based on prior-year wages.");
    }
    // Employee, employer and after-tax money share one plan limit. Catch-up sits on top of it.
    const deferrals = pretax + rothPart;
    const planRoom = roomInPlan(l, eligible, deferrals + prior.deferrals) - prior.plan;
    const fromEmployer = cap(
      "Employer contribution",
      r.employerAnnual * grow +
        matchOn(deferrals, [
          { rate: r.matchRate, upTo: eligible * r.matchPercent },
          { rate: r.nextMatchRate, upTo: eligible * r.nextMatchPercent },
        ]),
      planRoom,
    );
    const megaRoom = planRoom - fromEmployer;
    const megaAsked = r.maxMega ? Math.max(0, megaRoom) : r.mega * grow;
    const afterTax = cap(
      "After-tax 401(k)",
      r.megaEnabled ? megaAsked : 0,
      Math.min(r.megaAnnualCap == null ? Infinity : positive(r.megaAnnualCap), megaRoom),
    );
    const fullHsa = mostHsa(l, age, h.coverage === "family");
    const hsaLimit = h.eligible ? (fullHsa * clamp(h.eligibleMonths, 0, 12)) / 12 : 0;
    const hsaRoom = hsaLimit - prior.hsa;
    const hsaFromEmployer = cap("Employer HSA", startSalary ? h.employer * grow : 0, hsaRoom);
    const ownHsaRoom = hsaRoom - hsaFromEmployer;
    const ownHsa = h.maxContribution ? Math.max(0, ownHsaRoom) : h.employee * grow;
    const monthlyPretax =
      positive(b.health) +
      positive(b.dental) +
      positive(b.vision) +
      positive(b.fsa) +
      positive(b.otherPretax);
    return {
      traditional: pretax,
      roth: rothPart,
      mega: afterTax,
      employer: fromEmployer,
      hsaEmployer: hsaFromEmployer,
      hsa: cap("Employee HSA", startSalary ? ownHsa : 0, ownHsaRoom),
      health: startSalary ? monthlyPretax * 12 : 0,
      post: startSalary ? positive(b.otherPosttax) * 12 : 0,
    };
  }

  const paidBenefits = calendar.rows.flatMap((row) =>
    row.benefitDetails.map((x) => ({ ...x, date: row.date })),
  );
  const paidFor = (category: string) =>
    paidBenefits.filter((x) => x.category === category).reduce((n, x) => n + x.value, 0);
  if ((b.fsa > 0 || paidFor("fsa") > 0) && hsa > 0)
    warnings.push("HSA eligibility requires a compatible limited-purpose FSA; confirm your plan.");

  const otherIncome = Number(options.otherIncome ?? c.tax.otherIncome) || 0;
  const spouse = positive(options.spouseIncome ?? c.tax.spouseIncome);
  const earnedElsewhere = first ? positive(c.earnedElsewhere) : 0;
  /** Months into the year when the job starts. */
  const jobStart = c.startDate && yearOf(c.startDate) === year ? monthsInto(c.startDate, year) : 0;
  const conversionEarnings =
    mega * ((1 + Math.max(0, c.stockGrowth)) ** (r.conversionDelayMonths / 12) - 1);
  const income: Income = {
    wages:
      salary +
      bonus +
      rsuGross +
      esppSpread +
      calendar.totals.imputed +
      calendar.totals.taxableAllowance +
      earnedElsewhere +
      positive(options.extraWages),
    spouse,
    ordinary: otherIncome + sum(eq.months, "ordinary") + conversionEarnings,
    federalOnly: 0,
    shortGain:
      sum(eq.months, "shortGain") -
      positive(options.capitalLossCarry ?? (first ? c.tax.capitalLossCarry : 0)),
    longGain: sum(eq.months, "longGain"),
    pretax: traditional,
    payrollDeduction: benefits,
    hsa,
    hsaPayroll: h.payroll ? hsa : 0,
    employerHsa: hsaEmployer,
    // California still excludes only $5,000 of dependent care.
    stateBenefitAddback: c.tax.state === "CA" ? Math.max(0, paidFor("dependentCare") - 5000) : 0,
    stateItemized: 0,
    mortgageInterest: 0,
    propertyTaxes: 0,
    earnedElsewhere,
    jobMonths: 12 - jobStart,
  };
  const { ira, iraTaxableConversion } = iraYear();
  income.ordinary += iraTaxableConversion;

  function iraYear() {
    const married = c.tax.filing === "married";
    const magi =
      income.wages +
      spouse +
      income.ordinary -
      traditional -
      benefits -
      hsa +
      income.shortGain +
      income.longGain;
    // Direct Roth contributions shrink to nothing over this income range.
    const width = married ? 10000 : 15000;
    const phaseStart = l.rothIraPhaseoutStart[married ? "married" : "single"];
    const most = Math.min(salary + bonus + spouse, l.ira + (age >= 50 ? l.iraCatchup : 0));
    const share = clamp((phaseStart + width - magi) / width, 0, 1);
    // Rounded up to $10, and never below $200 until it reaches zero (Publication 590-A).
    const reduced = share > 0 ? Math.max(200, Math.ceil((most * share) / 10) * 10) : 0;
    const room = r.iraMode === "roth" ? Math.min(most, reduced) : most;
    const asked = positive(r.maxIra ? room : r.ira * grow);
    if (asked > room + 0.01)
      warnings.push(`IRA contribution capped at ${Math.round(room).toLocaleString("en-US")}.`);
    const ira = Math.min(asked, room);
    if (r.iraMode !== "backdoor" || !ira) return { ira, iraTaxableConversion: 0 };
    // Converting a mix of taxed and untaxed IRA money is taxed in proportion.
    const basis = positive(r.iraBasis) + ira;
    const pretaxBalance = positive(options.iraPretaxBalance ?? r.iraPretaxBalance);
    const taxable = ira * Math.max(0, 1 - Math.min(1, basis / Math.max(1, pretaxBalance + basis)));
    if (taxable > 0)
      warnings.push(
        "Backdoor IRA conversion includes taxable income under the pro-rata calculation.",
      );
    return { ira, iraTaxableConversion: taxable };
  }

  const espp = {
    contributions: sum(eq.months, "esppContrib"),
    proceeds: sum(eq.months, "esppProceeds"),
    refunds: sum(eq.months, "esppRefund"),
    ordinary: sum(eq.months, "ordinary"),
    shortGain: sum(eq.months, "shortGain"),
    longGain: sum(eq.months, "longGain"),
    lots: eq.lots,
  };
  const split = splitBetweenStates();
  if (split) {
    income.states = split.states;
    income.city = split.city;
  }
  const taxes = calculateTax(income, year, c.tax);

  /** What each state taxes, in a year with more than one. Can leave out this year's stock plan sales. */
  function splitBetweenStates(withSales = true) {
    const places = placesIn(c, year);
    if (!places) return null;
    const taxers = taxersIn(places);
    const salaryAt = salaryByPlace(places, c.salaries ?? ALL_YEAR);
    /** The part each state taxes. Where they live and work in two states, both can tax the same part. */
    const ofSalary = byState(taxers, byTaxer(places, salaryAt));
    /** The part for work done in each state. */
    const ofWork = byState(taxers, byWork(places, salaryAt));
    /** The part of the year they live in each state. */
    const steady = byState(taxers, byHome(places, salaryByPlace(places, ALL_YEAR)));
    const at = (date: string) => monthsInto(date, year);
    const vests = eq.rsuVests.map((v) => ({
      amount: v.value,
      shares: vestShares(places, v, year),
      paidAt: vestedAt(v, year),
    }));
    const payments = calendar.cash.map(({ payment }) => ({
      amount: payment.amount,
      shares: paymentShares(places, payment, year),
      paidAt: payment.paidAt ?? at(payment.date),
    }));
    const sales = withSales ? eq.lots.filter((x) => !x.held && yearOf(x.saleDate) === year) : [];
    // The discount is pay for the months of the offering. Any gain after that is taxed where they live.
    const discounts = sales.map((x) => ({
      amount: x.ordinary,
      paidAt: at(x.saleDate),
      shares: payShares(places, at(x.saleDate), [
        // Someone who joins partway through an offering earns it from their first day.
        Math.max(at(x.grantDate), c.espp.employmentStart ? at(c.espp.employmentStart) : -Infinity),
        monthsThrough(x.purchaseDate, year),
      ]),
    }));
    const gains = (key: "shortGain" | "longGain") =>
      addShares(
        places,
        sales.map((x) => ({
          amount: x[key],
          shares: byHome(places, only(places, placeAt(places, at(x.saleDate)))),
        })),
      );
    type Paid = { amount: number; shares: number[]; paidAt: number };
    /** What each state taxes. Where they live, that can be all of it, even a part an earlier state taxes too. */
    const taxed = (rows: Paid[]) =>
      addShares(
        places,
        rows.map(({ amount, shares, paidAt }) => {
          const here = placeAt(places, paidAt);
          const home = places[here];
          return {
            amount,
            shares:
              home && !home.home && taxesPayEarnedThere(home)
                ? shares.map((v, i) => (i === here ? 1 : v))
                : shares,
          };
        }),
      );
    const isInCity = (place: WorkPlace | undefined) => !!(place?.home ?? place)?.newYorkCity;
    /** What was received while living in New York City. */
    const inCity = (rows: { amount: number; paidAt: number }[]) =>
      rows.reduce((n, x) => n + (isInCity(places[placeAt(places, x.paidAt)]) ? x.amount : 0), 0);
    const sale = {
      ordinary: addShares(places, discounts),
      shortGain: gains("shortGain"),
      longGain: gains("longGain"),
    };
    const rsu = addShares(places, vests);
    const bonuses = addShares(places, payments);
    // A stock payment owes payroll tax where they work on the day.
    const onTheDay = addShares(
      places,
      [...vests, ...payments].map((x) => ({
        amount: x.amount,
        shares: byWork(places, only(places, placeAt(places, x.paidAt))),
      })),
    );
    const restOfWages = income.wages - rsuGross - bonus - earnedElsewhere;
    const states = statesAmong(taxers);
    /** Pay from another job came first, so it goes where they were as the year began. */
    const first = only(places, placeAt(places, 0));
    const ofElsewhere = byState(taxers, byTaxer(places, first));
    const workElsewhere = byState(taxers, byWork(places, first));
    const stateOf = (taxer: number) => {
      const p = taxers[taxer];
      return p ? states.findIndex((s) => isSameState(s, p)) : -1;
    };
    /** Everything that two states tax: part of a payment after a move, or all pay when home is in another state. */
    const twice = (list: Twice[], income: (share: number) => StatePart["income"]) =>
      list.map(({ from, by, share }) => ({
        from: stateOf(from),
        by: stateOf(by),
        income: income(share),
      }));
    const taxedTwice = [
      ...[...vests, ...payments].flatMap((x) =>
        twice(paidTwice(places, x.paidAt, x.shares), (share) => ({ wages: x.amount * share })),
      ),
      ...discounts.flatMap((x) =>
        twice(paidTwice(places, x.paidAt, x.shares), (share) => ({ ordinary: x.amount * share })),
      ),
      ...places.flatMap((_, i) =>
        twice(salaryTwice(places, i), () => {
          const own = salaryAt[i] ?? 0;
          return {
            wages: restOfWages * own + earnedElsewhere * (first[i] ?? 0),
            pretax: traditional * own,
            payrollDeduction: benefits * own,
            hsa: hsa * own,
            employerHsa: hsaEmployer * own,
            stateBenefitAddback: income.stateBenefitAddback * own,
          };
        }),
      ),
    ];
    const taxedRsu = taxed(vests);
    const taxedBonuses = taxed(payments);
    const taxedDiscounts = taxed(discounts);
    /** How long they live in the state they lived in as the year began. */
    const monthsAtFirst =
      12 * byState(taxers, byHome(places, first)).reduce((n, v, i) => n + v * (steady[i] ?? 0), 0);
    const jobMonths = byState(
      taxers,
      byWork(places, salaryByPlace(places, [{ yearly: 1, from: jobStart, to: 12 }])),
    ).map((v) => v * (12 - jobStart));
    const parts = states.map((place, i): StatePart => {
      const own = ofSalary[i] ?? 0;
      const even = steady[i] ?? 0;
      const worked = ofWork[i] ?? 0;
      const elsewhere = earnedElsewhere * (workElsewhere[i] ?? 0);
      const cash = restOfWages * own + earnedElsewhere * (ofElsewhere[i] ?? 0);
      return {
        ...place,
        income: {
          wages: cash + (taxedRsu[i] ?? 0) + (taxedBonuses[i] ?? 0),
          spouse: spouse * even,
          ordinary: (income.ordinary - espp.ordinary) * even + (taxedDiscounts[i] ?? 0),
          shortGain: (income.shortGain - espp.shortGain) * even + (sale.shortGain[i] ?? 0),
          longGain: (income.longGain - espp.longGain) * even + (sale.longGain[i] ?? 0),
          pretax: traditional * own,
          payrollDeduction: benefits * own,
          hsa: hsa * own,
          employerHsa: hsaEmployer * own,
          stateBenefitAddback: income.stateBenefitAddback * own,
        },
        payrollWages:
          Math.max(0, restOfWages * worked + elsewhere + (onTheDay[i] ?? 0) - benefits * worked) +
          spouse * even +
          hsaEmployer * worked,
        months: 12 * even,
        work: {
          job: restOfWages * worked + (onTheDay[i] ?? 0),
          jobMonths: jobMonths[i] ?? 0,
          otherJob: elsewhere,
          otherJobMonths: elsewhere > 0 ? Math.min(monthsAtFirst, jobStart || 12) : 0,
          spouse: spouse * even,
          spouseMonths: 12 * even,
        },
        taxedTwice: states.flatMap((_, by) => {
          const both = taxedTwice.filter((x) => x.from === i && x.by === by && i !== by);
          return both.length ? [{ by, income: addUp(both.map((x) => x.income)) }] : [];
        }),
      };
    });
    const portion = (amounts: number[], i: number, total: number) =>
      total ? (amounts[i] ?? 0) / total : 0;
    const ofSales = sales.map((x) => x.ordinary + x.shortGain + x.longGain);
    return {
      states: parts,
      city: cityIncome(),
      /** The part of each kind of pay that each state taxes, in the same order. */
      shares: states.map(
        (_, i): Partial<Record<SourceId, number>> => ({
          salary: ofSalary[i] ?? 0,
          imputed: ofSalary[i] ?? 0,
          "espp-spread": ofSalary[i] ?? 0,
          bonus: portion(bonuses, i, bonus),
          rsu: portion(rsu, i, rsuGross),
          espp: portion(
            sale.ordinary.map((v, j) => v + (sale.shortGain[j] ?? 0) + (sale.longGain[j] ?? 0)),
            i,
            ofSales.reduce((n, v) => n + v, 0),
          ),
          "other-wages": ofElsewhere[i] ?? 0,
          spouse: steady[i] ?? 0,
          conversion: steady[i] ?? 0,
          other: steady[i] ?? 0,
          gains: steady[i] ?? 0,
        }),
      ),
    };

    function cityIncome(): Income["city"] {
      if (!places?.some(isInCity)) return undefined;
      const part = (shares: number[]) =>
        shares.reduce((n, v, i) => n + (isInCity(places[i]) ? v : 0), 0);
      const own = part(salaryAt);
      const even = part(salaryByPlace(places, ALL_YEAR));
      const gain = (key: "shortGain" | "longGain") =>
        (income[key] - espp[key]) * even +
        inCity(sales.map((x) => ({ amount: x[key], paidAt: at(x.saleDate) })));
      return {
        months: 12 * even,
        income: {
          wages:
            restOfWages * own + earnedElsewhere * part(first) + inCity(vests) + inCity(payments),
          spouse: spouse * even,
          ordinary: (income.ordinary - espp.ordinary) * even + inCity(discounts),
          shortGain: gain("shortGain"),
          longGain: gain("longGain"),
          pretax: traditional * own,
          payrollDeduction: benefits * own,
          hsa: hsa * own,
        },
      };
    }
  }
  const totalEmployee = traditional + roth + mega + hsa + ira;

  const spouseMonth = spouse / 12;
  const spouseFederal =
    c.tax.withholdingMethod !== "w4"
      ? 0
      : (c.tax.spouseFederalWithholding == null
          ? federalWithholding(spouse, year, {
              ...c.tax,
              w4Credits: 0,
              w4OtherIncome: 0,
              w4Deductions: 0,
            })
          : positive(c.tax.spouseFederalWithholding)) / 12;
  // Pay from another job came before this one started.
  const monthsElsewhere =
    c.startDate && yearOf(c.startDate) === year ? monthOf(c.startDate) - 1 || 1 : 12;
  const elsewhere: Paycheck[] = earnedElsewhere > 0 ? checksElsewhere() : [];
  /** One check a month from the other job. That employer withheld as if the pay lasted all year. */
  function checksElsewhere(): Paycheck[] {
    const places = placesIn(c, year);
    const first = places?.[placeAt(places, 0)];
    const { from: _, ...home } = first ?? { from: 0 };
    return calculatePay({
      taxYear: year,
      salary: (earnedElsewhere * 12) / monthsElsewhere,
      frequency: "monthly",
      places: first?.home ? [{ ...first, from: 0 }] : undefined,
      tax: { ...c.tax, ...home },
    }).paychecks.slice(0, monthsElsewhere);
  }
  const inCalifornia = split
    ? split.shares.reduce(
        (n, s, i) => n + (split.states[i]?.state === "CA" ? (s.spouse ?? 0) : 0),
        0,
      )
    : c.tax.state === "CA"
      ? 1
      : 0;
  const months = eq.months.map((q, m) => {
    const checks = calendar.rows.filter((x) => monthOf(x.date) === m + 1);
    const vestTaxes = calendar.equityTaxes.filter((x) => monthOf(x.date) === m + 1);
    const paid = (key: Field | "netPay") => centSum(checks, key);
    const vest = (key: "federal" | "state" | "city" | "ss" | "medicare" | "sdi") =>
      sum(vestTaxes, key);
    const other = elsewhere.slice(m, m + 1);
    const withheld = (key: "federal" | "state" | "local" | "ss" | "medicare" | "sdi") =>
      paid(key) + centSum(other, key);
    const spouseBefore = spouseMonth * m;
    const spouseAfter = spouseBefore + spouseMonth;
    const spouseFica =
      0.062 * (Math.min(l.ssBase, spouseAfter) - Math.min(l.ssBase, spouseBefore)) +
      0.0145 * spouseMonth +
      0.009 * (Math.max(0, spouseAfter - 200000) - Math.max(0, spouseBefore - 200000));

    const retirement = paid("traditional") + paid("roth") + paid("mega");
    const allowance = paid("allowance") + paid("taxableAllowance");
    const benefitCost = paid("health") + paid("post");
    const contributions = retirement + paid("hsa") + ira / 12;
    const federal = withheld("federal") + vest("federal") + spouseFederal;
    const city = withheld("local") + vest("city");
    const state = withheld("state") + city + vest("state");
    const fica = withheld("ss") + withheld("medicare") + vest("ss") + vest("medicare") + spouseFica;
    const sdi =
      withheld("sdi") +
      vest("sdi") +
      spouseMonth * inCalifornia * caSdiRate(c.tax, year) +
      taxes.audit.spouseContributions / 12;
    const withholding = federal + state + fica + sdi;
    const rsuPayrollTax = vest("ss") + vest("medicare") + vest("sdi");
    const rsuWithholding = vest("federal") + vest("state") + vest("city") + rsuPayrollTax;
    const coverNeeded =
      c.tax.rsuCoverRate == null
        ? (rsuWithholding * q.rsuCoverEligible) / Math.max(1e-20, q.rsu + q.esppSpread)
        : q.rsuCoverEligible * c.tax.rsuCoverRate;
    const rsuSellToCover = Math.min(q.rsuCoverEligible, Math.max(0, coverNeeded));
    const received =
      paid("salary") +
      paid("bonus") +
      allowance +
      q.rsuCash +
      q.esppProceeds +
      q.esppRefund +
      spouseMonth +
      (m < monthsElsewhere ? earnedElsewhere / monthsElsewhere : 0) +
      otherIncome / 12;
    return {
      month: m + 1,
      checks: checks.length,
      salary: paid("salary"),
      bonus: paid("bonus"),
      allowance,
      imputed: paid("imputed"),
      spouseIncome: spouseMonth,
      otherIncome: otherIncome / 12,
      earnedElsewhere: m < monthsElsewhere ? earnedElsewhere / monthsElsewhere : 0,
      rsu: q.rsu,
      rsuCash: q.rsuCash,
      rsuWithholding,
      rsuPayrollTax,
      rsuSellToCover,
      esppSpread: q.esppSpread,
      esppContributions: q.esppContrib,
      esppSaleProceeds: q.esppProceeds,
      esppRefund: q.esppRefund,
      contributions,
      k401: paid("traditional") + paid("roth"),
      afterTax401k: paid("mega"),
      hsa: paid("hsa"),
      employer: paid("employer"),
      hsaEmployer: paid("hsaEmployer"),
      benefits: benefitCost,
      federal,
      state,
      /** The part of `state` that's New York City's. */
      city,
      fica,
      sdi,
      withholding,
      /** Money that reaches the bank account. */
      bankCash:
        received - contributions - benefitCost - q.esppContrib - withholding + rsuSellToCover,
      regularCash: paid("netPay"),
    };
  });

  const rsuSellToCover = sum(months, "rsuSellToCover");
  // Shares sold for tax in this and earlier years are no longer owned.
  let stockAssets = eq.stockAssets - rsuSellToCover;
  if (!first && c.grants.some((g) => (g.saleMode ?? "cover") === "cover"))
    for (let past = c.taxYear; past < year; past++) {
      const known = options.history?.[past];
      const sold =
        known?.rsuSellToCover ??
        calculatePay(c, past, {
          ...options,
          salary: known?.salary,
          bonusPercent: known?.bonusPercent,
          employed: known?.employed,
        }).rsuSellToCover;
      stockAssets -= sold * (1 + c.stockGrowth) ** (year - past);
    }

  const withholding = sum(months, "withholding");
  const bankCash = sum(months, "bankCash");
  const beforeSales = split && splitBetweenStates(false);
  const taxWith = (sign: 1 | -1, sale: { ordinary: number; shortGain: number; longGain: number }) =>
    calculateTax(
      {
        ...income,
        ordinary: income.ordinary + sign * sale.ordinary,
        shortGain: income.shortGain + sign * sale.shortGain,
        longGain: income.longGain + sign * sale.longGain,
        ...(beforeSales && sign < 0 ? { states: beforeSales.states, city: beforeSales.city } : {}),
      },
      year,
      c.tax,
    ).total;
  // Tax that would be due on plan shares bought this year and kept, if sold later at the sale price.
  let futureTaxReserve = 0;
  if (c.espp.reserveFutureTax && c.espp.qualifiedPlan) {
    const sales = espp.lots
      .filter((x) => x.held && yearOf(x.purchaseDate) === year)
      .map((x) =>
        sellLot(
          x,
          addMonths(x.purchaseDate, positive(c.espp.reserveSaleMonths)),
          positive(c.espp.salePrice),
          c.espp.fee,
        ),
      );
    const later = {
      ordinary: sum(sales, "ordinary"),
      shortGain: sum(sales, "shortGain"),
      longGain: sum(sales, "longGain"),
    };
    futureTaxReserve = Math.max(0, taxWith(1, later) - taxes.total);
  }

  if (totalEmployee + benefits + postBenefits + espp.contributions > salary + bonus)
    warnings.push("Contributions and deductions exceed cash wages; review paycheck funding.");
  if (months.some((m) => m.bankCash < 0))
    warnings.push("Some months need cash from savings. Review the monthly schedule.");
  if (taxes.lossCarryforward) warnings.push("Unused capital losses carry into later years.");

  // Traditional 401(k) comes out of the bonus in proportion, when the plan counts bonuses.
  const pretaxFromBonus = r.bonusEligible
    ? calendar.rows.reduce(
        (n, x) => n + (x.traditional * x.bonus) / Math.max(1, x.salary + x.bonus),
        0,
      )
    : 0;
  const deductionSources: Record<string, number> = {
    salary: traditional - pretaxFromBonus + benefits + hsa,
    bonus: pretaxFromBonus,
  };
  return {
    year,
    limits: l,
    paychecks: calendar.rows,
    months,
    salary,
    bonus,
    cashAllowance: calendar.totals.allowance + calendar.totals.taxableAllowance,
    imputedIncome: calendar.totals.imputed,
    rsuGross,
    rsuCash,
    rsuSellToCover,
    rsuVests: eq.rsuVests,
    esppSpread,
    gross: salary + bonus + rsuGross + esppSpread,
    otherIncome,
    earnedElsewhere,
    /** The part of each kind of pay that each state taxes, in a year with more than one. */
    stateShares: split?.shares ?? null,
    income,
    taxes,
    taxFunding: {
      ...funding(taxes, { withholding, rsuSellToCover }, c.tax.estimatedPayments),
      /** Tax caused by selling purchase plan shares. */
      esppSaleTax: taxes.total - taxWith(-1, espp),
    },
    futureTaxReserve,
    withholding,
    cashWithholding: withholding - rsuSellToCover,
    /** Tax still due when filing, or a refund when negative. */
    taxBalance: taxes.total - withholding,
    bankCash,
    afterTaxCash: bankCash - (taxes.total - withholding),
    regularMonthly: sum(months, "regularCash") / 12,
    contributions: {
      traditional,
      roth,
      mega,
      employer,
      hsa,
      hsaEmployer,
      ira,
      totalEmployee,
      iraTaxableConversion,
      conversionEarnings,
    },
    deductionSources,
    benefits: benefits + postBenefits,
    benefitDetails: paidBenefits,
    espp,
    /** Company stock still owned at the end of the year, before any owned earlier. */
    stockAssets,
    warnings: [...new Set(warnings)],
  };
}

/** The year's cash in and out, using the tax actually owed instead of the tax withheld. */
export function cashFlow(pay: PayYear, options: { expenses?: number | undefined } = {}) {
  const expenses = options.expenses ?? 0;
  const { taxes, taxFunding } = pay;
  const cashIn =
    pay.salary +
    pay.cashAllowance +
    pay.bonus +
    pay.rsuCash +
    pay.income.spouse +
    pay.otherIncome +
    pay.earnedElsewhere +
    pay.espp.proceeds +
    pay.espp.refunds;
  const cashOut =
    taxes.total -
    pay.rsuSellToCover +
    pay.contributions.totalEmployee +
    pay.benefits +
    pay.espp.contributions +
    expenses;
  const months = pay.months.map((month) => {
    const bankCash = month.bankCash - taxFunding.estimatedPayments / 12;
    const taxAdjustment = taxFunding.remainingLiability / 12;
    return {
      ...month,
      bankCash,
      livingExpenses: expenses / 12,
      taxAdjustment,
      netCashFlow: bankCash - expenses / 12 - taxAdjustment,
    };
  });
  return {
    cashIn,
    cashOut,
    expenses,
    afterTaxCash: cashIn - cashOut + expenses,
    netCashFlow: cashIn - cashOut,
    taxAttribution: attributeTaxes(taxes, pay, taxFunding.estimatedPayments),
    months,
  };
}
