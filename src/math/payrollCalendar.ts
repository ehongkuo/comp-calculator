import { allPaydays } from "./equity";
import {
  FAMILY_MEDICAL_LEAVE_RATE,
  massachusettsBonusWithholding,
  massachusettsNetPay,
  massachusettsWithholding,
} from "./massachusetts";
import {
  DISABILITY,
  NEW_YORK_CITY_BONUS_RATE,
  newYorkCityWithholding,
  newYorkWithholding,
  paidFamilyLeave,
} from "./newYork";
import { type Baseline, baselineFrom, benefitField, benefitPlans } from "./paystub";
import {
  monthsInto,
  paymentShares,
  placeAt,
  placesIn,
  taxersIn,
  vestedAt,
  vestShares,
} from "./places";
import {
  calculateTax,
  californiaWithholding,
  caSdiRate,
  federalWithholding,
  type Limits,
  limits,
  supplementalStateRate,
  taxes401k,
  taxesHsa,
} from "./taxEngine";
import {
  type Amounts,
  type BenefitAmount,
  type CashPayment,
  type Elections,
  type Field,
  fields,
  type PayInput,
  type Paystub,
  type PaystubAmounts,
  type PaystubKind,
  type RsuVest,
  type TaxSettings,
  type WorkPlace,
} from "./types";
import { monthOf, positive, yearOf } from "./util";

// Spreads a year of pay over its paychecks, then works out the tax withheld from each one.

export type Paycheck = Amounts & {
  date: string;
  kind: PaystubKind;
  /** forecast: ours. uploaded: from a paystub. history-estimate: fills the gap before one. */
  source: "forecast" | "uploaded" | "history-estimate";
  /** What a yearly limit cut from this check. */
  capEvents: string[];
  benefitDetails: BenefitAmount[];
  withholdingBaseline?: Baseline["withholding"];
  taxablePayroll?: number | undefined;
  taxableFederal?: number | undefined;
  taxableMedicare?: number | undefined;
  grossCash: number;
  withholding: number;
  netPay: number;
};

export type EquityTax = {
  date: string;
  value: number;
  federal: number;
  state: number;
  /** New York City's. Not in `state`. */
  city: number;
  ss: number;
  medicare: number;
  sdi: number;
};

/** Yearly amounts to spread over the paychecks. */
export type Targets = {
  traditional: number;
  roth: number;
  mega: number;
  hsa: number;
  employer: number;
  hsaEmployer: number;
  health: number;
  post: number;
  esppByDate: Record<string, number>;
};

// Paychecks are exact to the cent, so amounts are added and split as whole cents.
const cents = (v: unknown) => Math.round((Number(v) || 0) * 100);
const amount = (v: number) => v / 100;
const toCents = (v: number) => amount(cents(v));

export const sum = <K extends string>(rows: { [P in K]?: number | undefined }[], key: K): number =>
  amount(rows.reduce((n, p) => n + cents(p[key]), 0));

export function splitCents(total: number, count: number): number[] {
  if (!count) return [];
  const base = Math.trunc(total / count);
  const extra = total - base * count;
  return Array.from(
    { length: count },
    (_, i) => base + (i < Math.abs(extra) ? Math.sign(extra) : 0),
  );
}

type Key = Field | "taxablePayroll" | "taxableFederal" | "taxableMedicare";
function distribute(rows: Paycheck[], key: Key, total: number) {
  const parts = splitCents(cents(total), rows.length);
  rows.forEach((row, i) => {
    row[key] = amount(parts[i] ?? 0);
  });
}

const zeros = () => Object.fromEntries(fields.map((k) => [k, 0])) as Amounts;
const emptyCheck = (date: string, kind: PaystubKind): Paycheck => ({
  date,
  kind,
  source: "forecast",
  capEvents: [],
  benefitDetails: [],
  ...zeros(),
  grossCash: 0,
  withholding: 0,
  netPay: 0,
});

const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b));

function validDate(s: string): boolean {
  const time = Date.parse(s);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(time) &&
    new Date(time).toISOString().slice(0, 10) === s
  );
}

export function buildCalendar(
  c: PayInput,
  year: number,
  plan: {
    dates: string[];
    salary: number;
    bonus: number;
    limits: Limits;
    targets: Targets;
    employed: boolean;
  },
) {
  const { limits: l, targets, employed } = plan;
  const p = c.payroll;
  const r = c.retirement;
  const h = c.hsa;
  const baseline: Baseline =
    p.uploadBaseline === false
      ? { elections: {}, withholding: {}, warnings: [] }
      : baselineFrom(
          p.records.filter((x) => yearOf(x.date) <= year),
          c,
        );
  const plans = p.benefitPlans ?? benefitPlans(p.records);
  const warnings = [...baseline.warnings];
  const rows = plan.dates.map((date) => emptyCheck(date, "regular"));
  distribute(rows, "salary", plan.salary);

  // A paystub that already paid the bonus in its month replaces the forecast one.
  const bonusPaidIn = (month: number) =>
    p.records.some(
      (x) => yearOf(x.date) === year && monthOf(x.date) === month && (x.current.bonus ?? 0) > 0,
    );
  /** One-time cash and bonuses, beside the check each is paid on. */
  const cash: { row: Paycheck; payment: CashPayment }[] = [];
  if (c.cashPayments)
    for (const payment of c.cashPayments) {
      if (!payment.amount || yearOf(payment.date) !== year || bonusPaidIn(monthOf(payment.date)))
        continue;
      const row = rows.find((x) => x.date >= payment.date) ?? rows.at(-1);
      if (!row) continue;
      row.bonus += payment.amount;
      cash.push({ row, payment });
    }
  else if (plan.bonus && !bonusPaidIn(c.bonusMonth)) {
    const row =
      rows.find((x) => x.date === p.bonusDate) ??
      rows.find((x) => monthOf(x.date) === c.bonusMonth);
    if (row) row.bonus = plan.bonus;
  }
  for (const key of [
    "traditional",
    "roth",
    "mega",
    "hsa",
    "employer",
    "hsaEmployer",
    "health",
    "post",
  ] as const)
    distribute(rows, key, targets[key]);

  for (const row of rows) {
    applyBaseline(row);
    if (!r.megaEnabled) row.mega = 0;
    if (!h.eligible) {
      row.hsa = 0;
      row.hsaEmployer = 0;
    }
  }

  function applyBaseline(row: Paycheck) {
    const record = baseline.record && row.date > baseline.record.date ? baseline.record : null;
    const elections: Elections = { ...p.elections, ...(record ? baseline.elections : {}) };
    if (record) {
      const now = record.current;
      if (employed && !p.manualFields?.includes("salary") && now.salary != null)
        row.salary = toCents(
          now.salary * (1 + c.salaryGrowth) ** Math.max(0, year - yearOf(record.date)),
        );
      for (const key of fields) {
        const own = p.elections[key];
        if (!own) continue;
        const sameSource = own.sourceDate && own.sourceDate === baseline.elections[key]?.sourceDate;
        if (own.manual || sameSource) elections[key] = own;
      }
      row.withholdingBaseline = baseline.withholding;
      if (employed && now.employer != null && !p.manualFields?.includes("employer"))
        row.employer = toCents(now.employer);
      if (employed && now.hsaEmployer != null) row.hsaEmployer = toCents(now.hsaEmployer);
    }
    for (const key of p.annualSettingKeys ?? []) delete elections[key];
    row.espp = targets.esppByDate[row.date] ?? 0;
    for (const key of fields) {
      const e = elections[key];
      if (!e || key === "employer" || key === "hsaEmployer") continue;
      if (key === "espp" && targets.esppByDate[row.date] == null) continue;
      const countsBonus =
        key === "espp"
          ? c.espp.bonusEligible
          : (key === "traditional" || key === "roth" || key === "mega") && r.bonusEligible;
      const eligible = row.salary + (countsBonus ? row.bonus : 0);
      const value = e.mode === "percent" ? eligible * positive(e.value) : positive(e.value);
      row[key] = employed ? toCents(value) : 0;
    }
    if (employed && record) applyBenefits(row);
  }

  function applyBenefits(row: Paycheck) {
    const managed = new Set<Field>();
    for (const b of plans) {
      const key = benefitField[b.category];
      if (key && !p.annualSettingKeys?.includes(key) && !p.elections[key]?.manual) managed.add(key);
    }
    for (const key of managed) row[key] = 0;
    const isFirst = rows.find((x) => x.date.slice(0, 7) === row.date.slice(0, 7)) === row;
    for (const b of plans) {
      const key = benefitField[b.category];
      if (!key || !managed.has(key)) continue;
      // Quarterly and yearly payments land in the months the paystubs showed, on the first paycheck.
      const sinceAnchor = monthOf(row.date) - (b.anchorMonth ?? 1);
      const due =
        b.schedule === "paycheck" ||
        (isFirst &&
          (b.schedule === "monthly" ||
            (b.schedule === "quarterly" && (sinceAnchor + 12) % 3 === 0) ||
            (b.schedule === "annual" && sinceAnchor === 0)));
      const value = due ? positive(b.current) : 0;
      row[key] += value;
      row.benefitDetails.push({ ...b, value });
    }
  }

  const records = p.records
    .filter((x) => validDate(x.date) && yearOf(x.date) === year)
    .sort(byDate);
  placeRecords(rows, records);
  const last = records.at(-1);
  if (last && p.useYtd) {
    const history = reconcileYtd(rows, records, last, targets, warnings);
    for (const key of ["employer", "hsaEmployer"] as const) {
      const fromPaystub =
        baseline.record?.current[key] != null &&
        (key === "hsaEmployer" || !p.manualFields?.includes("employer"));
      if (fromPaystub) continue;
      const future = rows.filter((x) => x.date > last.date && x.source === "forecast");
      distribute(future, key, Math.max(0, targets[key] - sum(history, key)));
    }
  }
  capBenefits(rows, records, c, l, plan.salary + plan.bonus);
  capContributions(rows, c, year, l, warnings);
  const totals = Object.fromEntries(fields.map((k) => [k, sum(rows, k)])) as Amounts;
  return { rows, totals, warnings, cash, equityTaxes: [] as EquityTax[] };
}
export type Calendar = ReturnType<typeof buildCalendar>;

/** Swaps forecast checks for the real ones. RSU checks stay out: the grant schedule covers those. */
function placeRecords(rows: Paycheck[], records: Paystub[]) {
  for (const record of records) {
    if (record.kind === "equity") continue;
    const open = rows.filter((x) => x.kind === record.kind && x.source !== "uploaded");
    let row = open.find((x) => x.date === record.date);
    const { periodStart, periodEnd } = record;
    if (!row && periodStart && periodEnd)
      row = open
        .filter((x) => x.date >= periodStart && x.date <= periodEnd)
        .sort((a, b) => daysApart(a.date, record.date) - daysApart(b.date, record.date))[0];
    if (!row) {
      row = emptyCheck(record.date, record.kind);
      rows.push(row);
    }
    row.date = record.date;
    for (const key of fields) row[key] = Number(record.current[key]) || 0;
    row.benefitDetails = (record.benefits ?? []).map((b) => ({ ...b, value: b.current ?? 0 }));
    row.source = "uploaded";
    row.taxableMedicare = record.current.taxableMedicare;
    row.taxableFederal = record.current.taxableFederal;
    row.taxablePayroll = record.current.taxablePayroll;
  }
  rows.sort(byDate);
}

/** Fills the checks before the latest paystub so the year adds up to its year-to-date totals. */
function reconcileYtd(
  rows: Paycheck[],
  records: Paystub[],
  last: Paystub,
  targets: Targets,
  warnings: string[],
): Paycheck[] {
  const lastRegular = records.filter((x) => x.kind === "regular").at(-1);
  // A bonus or RSU paystub can already count regular checks paid after the last regular one we have.
  let cutoff = last.date;
  const unitSalary = cents(lastRegular?.current.salary);
  if (
    lastRegular &&
    last !== lastRegular &&
    unitSalary > 0 &&
    last.ytd.salary != null &&
    lastRegular.ytd.salary != null
  ) {
    const extra =
      cents(last.ytd.salary) - cents(lastRegular.ytd.salary) - cents(last.current.salary);
    const k = Math.round(extra / unitSalary);
    if (k >= 1 && Math.abs(extra - k * unitSalary) <= k) {
      const next = rows
        .filter((x) => x.kind === "regular" && x.date > lastRegular.date && x.source !== "uploaded")
        .slice(0, k);
      const end = next.at(-1);
      if (next.length === k && end && end.date > cutoff) cutoff = end.date;
    }
  }
  const coveredBy = (record: Paystub) => (record === last ? cutoff : record.date);
  const history = rows.filter((x) => x.date <= cutoff);
  const missing = history.filter((x) => x.source !== "uploaded");
  const equityChecks = records.filter((x) => x.kind === "equity");

  // When what's left is a whole number of the latest amount, it was paid on that many checks and started
  // then. Salary shows when the job started, which limits everything else.
  const wholeChecks = (key: Key, residual: number, candidates: Paycheck[]) => {
    const unit = cents(lastRegular?.current[key]);
    if (!(unit > 0) || !(residual > 0)) return null;
    const k = Math.round(residual / unit);
    const regular = candidates.filter((x) => x.kind === "regular");
    if (k < 1 || k >= regular.length || Math.abs(residual - k * unit) > k) return null;
    return regular.slice(-k);
  };
  let paidFrom = "";
  for (const key of [...fields, "taxablePayroll", "taxableFederal", "taxableMedicare"] as const) {
    const snapshot = records.filter((x) => x.ytd[key] != null).at(-1);
    if (!snapshot) continue;
    const uploaded = history.filter(
      (x) => x.date <= coveredBy(snapshot) && x.source === "uploaded",
    );
    // Tax withheld on RSU checks isn't spread over salary checks. Their taxable wages do count, since
    // those totals track the yearly wage limits.
    const equity: PaystubAmounts[] = key.startsWith("taxable")
      ? []
      : equityChecks.filter((x) => x.date <= snapshot.date).map((x) => x.current);
    const residual = cents(snapshot.ytd[key]) - cents(sum(uploaded, key)) - cents(sum(equity, key));
    if (residual < 0) {
      warnings.push(`Uploaded ${key} exceeds the latest YTD snapshot; review the documents.`);
      continue;
    }
    if (!missing.length && residual) {
      warnings.push(`No dated history available for ${key} YTD remainder.`);
      continue;
    }
    const eligible = missing.filter(
      (x) =>
        x.date <= coveredBy(snapshot) &&
        x.date >= paidFrom &&
        (key !== "espp" || targets.esppByDate[x.date] != null),
    );
    for (const x of missing) if (x.date < paidFrom) x[key] = 0;
    const started = wholeChecks(key, residual, eligible);
    if (started) {
      for (const x of eligible) x[key] = 0;
      distribute(started, key, amount(residual));
      if (key === "salary") paidFrom = started[0]?.date ?? "";
    } else if (eligible.length) distribute(eligible, key, amount(residual));
    else if (residual)
      warnings.push(`Unable to date ${key} YTD funding with the current enrollment schedule.`);
  }
  for (const x of missing) x.source = "history-estimate";
  if (missing.length)
    warnings.push(
      "Earlier paycheck dates and amounts are estimates reconciled to the latest available YTD fields, not uploaded actuals.",
    );
  return history;
}

/** Yearly and monthly limits on FSAs, transit and parking. Amounts from real paystubs are left alone. */
function capBenefits(rows: Paycheck[], records: Paystub[], c: PayInput, l: Limits, earned: number) {
  // Year to date from the latest paystub that shows it, plus anything paid since.
  const paidSoFar = (id: string, needsYtd: boolean) => {
    const seen = records.flatMap((x) =>
      (x.benefits ?? []).filter((b) => b.id === id).map((b) => ({ ...b, date: x.date })),
    );
    const latest = seen.filter((b) => b.ytd != null).at(-1);
    if (!latest && needsYtd) return 0;
    return seen
      .filter((b) => !latest || b.date > latest.date)
      .reduce((n, b) => n + (b.current ?? 0), latest?.ytd ?? 0);
  };
  const byPlan = new Map<string, number>();
  const byCategory = new Map<string, number>();
  const byMonth = new Map<string, number>();
  const add = (map: Map<string, number>, key: string, value: number) =>
    map.set(key, (map.get(key) ?? 0) + value);
  const room = (limit: number, map: Map<string, number>, key: string) =>
    Math.max(0, limit - (map.get(key) ?? 0));

  const ids = new Map(
    records.flatMap((x) => (x.benefits ?? []).map((b) => [b.id, b.category] as const)),
  );
  for (const [id, category] of ids) {
    byPlan.set(id, paidSoFar(id, false));
    if (category === "fsa" || category === "dependentCare")
      add(byCategory, category, paidSoFar(id, true));
  }
  const dependentCare = Math.min(
    l.dependentCare,
    earned,
    c.tax.filing === "married" ? positive(c.tax.spouseIncome) : Infinity,
  );
  for (const row of rows)
    for (const b of row.benefitDetails) {
      const key = benefitField[b.category];
      const month = row.date.slice(0, 7) + b.category;
      const yearly =
        b.category === "fsa"
          ? l.healthFsa
          : b.category === "dependentCare"
            ? dependentCare
            : Infinity;
      const monthly =
        b.category === "commuter" || b.category === "parking" ? l.commuterMonthly : Infinity;
      if (row.source === "forecast") {
        const value = Math.min(
          b.value,
          room(b.annualCap ?? Infinity, byPlan, b.id),
          room(yearly, byCategory, b.category),
          room(monthly, byMonth, month),
        );
        if (value < b.value) {
          if (key) row[key] -= b.value - value;
          row.capEvents.push(`${b.label}: limited to ${value.toFixed(2)}`);
        }
        b.value = value;
        add(byPlan, b.id, value);
        add(byCategory, b.category, value);
      }
      add(byMonth, month, b.value);
    }
}

/** The yearly limits on 401(k), HSA and stock plan contributions, used up check by check. */
function capContributions(
  rows: Paycheck[],
  c: PayInput,
  year: number,
  l: Limits,
  warnings: string[],
) {
  const r = c.retirement;
  const h = c.hsa;
  const age = c.age + year - c.taxYear;
  const catchup = age >= 60 && age <= 63 ? l.superCatchup : age >= 50 ? l.catchup : 0;
  const first = year === c.taxYear;
  const priorDeferrals = first ? positive(r.priorDeferrals) : 0;
  const cash = sum(rows, "salary") + sum(rows, "bonus");
  const deferralRoom = Math.max(0, Math.min(cash, l.deferral + catchup) - priorDeferrals);
  const deferrals = Math.min(deferralRoom, sum(rows, "traditional") + sum(rows, "roth"));
  const megaRoom = Math.max(
    0,
    Math.min(cash, l.total401k) -
      Math.min(l.deferral, deferrals + priorDeferrals) -
      sum(rows, "employer") -
      (first ? positive(r.priorEmployer) + positive(r.priorAfterTax) : 0),
  );
  const fullHsa =
    (h.coverage === "family" ? l.hsaFamily : l.hsaSingle) + (age >= 55 ? l.hsaCatchup : 0);
  const hsaLimit = h.eligible ? (fullHsa * Math.min(12, positive(h.eligibleMonths))) / 12 : 0;
  const caps = {
    deferral: deferralRoom,
    mega: Math.min(megaRoom, r.megaAnnualCap == null ? Infinity : positive(r.megaAnnualCap)),
    hsa: Math.max(0, hsaLimit - sum(rows, "hsaEmployer") - (first ? positive(h.prior) : 0)),
    espp: positive(c.espp.annualPayrollCap) || Infinity,
  };
  const used = { deferral: 0, mega: 0, hsa: 0, espp: 0 };
  let traditionalUsed = priorDeferrals;
  for (const row of rows) {
    for (const key of ["traditional", "roth", "mega", "hsa", "espp"] as const) {
      const bucket = key === "traditional" || key === "roth" ? "deferral" : key;
      const desired = cents(row[key]);
      const remaining = Math.max(0, cents(caps[bucket]) - used[bucket]);
      if (row.source === "forecast") {
        row[key] = amount(Math.min(desired, remaining));
        if (desired > remaining)
          row.capEvents.push(`${key}: ${amount(remaining).toFixed(2)} remaining before the cap`);
      } else if (desired > remaining)
        warnings.push(
          `Recorded ${key} exceeds the available cap on ${row.date}; actuals were preserved.`,
        );
      used[bucket] += cents(row[key]);
    }
    if (
      row.source === "forecast" &&
      catchup &&
      positive(r.priorYearWages) > l.rothCatchupThreshold
    ) {
      const move = Math.max(0, row.traditional - Math.max(0, l.deferral - traditionalUsed));
      row.traditional -= move;
      row.roth += move;
      if (move) row.capEvents.push("Catch-up routed to Roth based on prior-year wages");
    }
    traditionalUsed += row.traditional;
  }
}

const livesInCity = (at: TaxSettings) => at.state === "NY" && at.newYorkCity;

/** Fills in the tax withheld from each paycheck and each RSU vest, in date order. */
export function applyWithholding(
  schedule: Calendar,
  c: PayInput,
  year: number,
  rsuVests: RsuVest[],
) {
  const l = limits(year, c.tax);
  const t = c.tax;
  const places = placesIn(c, year);
  const taxers = places && taxersIn(places);
  const settingsIn = (place: Omit<WorkPlace, "from">): TaxSettings => ({
    ...t,
    ...place,
    newYorkCity: !!place.newYorkCity,
    customTaxes: place.customTaxes ?? null,
  });
  /**
   * Whose tax is withheld at a time. With a home in another state, that's the state they work in, and then as much more
   * as the state they live in would take (EDD DE 231D, Massachusetts Directive 91-4). `payroll` is where the work is
   * done, which decides disability insurance and family leave.
   */
  const settingsAt = (
    month: number,
  ): { home: TaxSettings; payroll: TaxSettings; all: TaxSettings[] } => {
    const place = places?.[placeAt(places, month)];
    if (!place) return { home: t, payroll: t, all: [t] };
    const work = settingsIn(place);
    if (!place.home) return { home: work, payroll: work, all: [work] };
    const home = settingsIn(place.home);
    return {
      home,
      payroll: place.home.worksAtHome ? home : work,
      all: place.home.taxesAlone ? [home] : [work, home],
    };
  };
  const settingsOn = (date: string) => settingsAt(monthsInto(date, year));
  /** The same when a bonus is paid. In a year of the job, its date is only the month, and `paidAt` is the day. */
  const settingsFor = (p: CashPayment) =>
    p.paidAt == null ? settingsOn(p.date) : settingsAt(p.paidAt);
  const filing = t.filing === "married" ? "married" : "single";
  /** Massachusetts withholds more once the year's pay passes its surtax threshold. */
  const massachusetts = { regular: 0, bonuses: 0 };
  const stateBonusTax = (value: number, at: TaxSettings, chosen: number | null) => {
    if (at.state !== "MA" || chosen != null) return value * supplementalStateRate(at, chosen);
    const before = massachusetts.regular + massachusetts.bonuses;
    massachusetts.bonuses += value;
    return massachusettsBonusWithholding(value, before, year, t.bracketGrowth);
  };
  /** Withheld from a bonus or stock, by every state that taxes some of it and by New York City. */
  const onBonusOrStock = (
    value: number,
    at: TaxSettings,
    shares: number[] | null,
    chosen: number | null,
  ) => {
    const city = chosen == null && livesInCity(at) ? value * NEW_YORK_CITY_BONUS_RATE : 0;
    if (!places || !taxers || !shares) return { state: stateBonusTax(value, t, chosen), city };
    const taken = (from: number, to: number) =>
      taxers.slice(from, to).reduce((n, p, i) => {
        const part = shares[from + i] ?? 0;
        return part ? n + stateBonusTax(value * part, settingsIn(p), chosen) : n;
      }, 0);
    // A state that's only their home adds what the others leave of its own tax.
    return {
      state: Math.max(taken(0, places.length), taken(places.length, taxers.length)),
      city,
    };
  };
  /** What New York and Massachusetts take for family leave and disability insurance, up to their yearly limits. */
  const taken = { newYorkLeave: 0, massachusettsPay: 0 };
  const contributions = (pay: number, { state }: TaxSettings, isPaycheck: boolean) => {
    if (state === "NY") {
      const { rate, most } = paidFamilyLeave(year);
      const leave = Math.min(pay * rate, most - taken.newYorkLeave);
      taken.newYorkLeave += leave;
      const disability = Math.min(pay * DISABILITY.rate, DISABILITY.mostPerYear / count);
      return leave + (isPaycheck ? disability : 0);
    }
    if (state === "MA") {
      const counted = Math.min(pay, Math.max(0, l.ssBase - taken.massachusettsPay));
      taken.massachusettsPay += counted;
      return counted * FAMILY_MEDICAL_LEAVE_RATE;
    }
    return 0;
  };
  const sdiRate = caSdiRate(t, year);
  const localRate = positive(t.localRate);
  // Paychecks are taxed as if every one of the year were like them, even when the job starts partway through it.
  const count =
    c.startDate && yearOf(c.startDate) === year
      ? allPaydays(c, year).length
      : schedule.rows.filter((x) => x.kind === "regular").length || 1;
  let ssWages = 0;
  let medicareWages = 0;
  let supplemental = 0;

  // Through these dates, year-to-date totals already include RSU wages.
  const snapshots = (c.payroll.useYtd ? c.payroll.records : [])
    .filter((x) => yearOf(x.date) === year)
    .sort(byDate);
  const ssThrough = snapshots.findLast((x) => x.ytd.taxablePayroll != null)?.date ?? "";
  const medicareThrough =
    snapshots.findLast((x) => x.ytd.taxableMedicare != null || x.ytd.taxablePayroll != null)
      ?.date ?? "";

  // Social Security stops at the yearly wage limit. The extra Medicare tax starts at $200,000 at one
  // employer, whatever the filing status.
  const ssOn = (value: number) =>
    0.062 * (Math.min(l.ssBase, ssWages + value) - Math.min(l.ssBase, ssWages));
  const medicareOn = (value: number) =>
    0.0145 * value +
    0.009 * (Math.max(0, medicareWages + value - 200000) - Math.max(0, medicareWages - 200000));
  // Bonuses and stock have a flat rate, then 37% past $1 million in a year.
  const supplementalTax = (value: number, rate: number) => {
    const excess =
      Math.max(0, supplemental + value - 1000000) - Math.max(0, supplemental - 1000000);
    supplemental += value;
    return (value - excess) * rate + excess * 0.37;
  };

  const events = [
    ...schedule.rows.map((row) => ({ date: row.date, row, vest: null })),
    ...rsuVests.map((vest) => ({ date: vest.date, row: null, vest })),
  ].sort(byDate);
  for (const { date, row, vest } of events) {
    if (vest) {
      const { value } = vest;
      const here = settingsAt(vestedAt(vest, year));
      const onVest = onBonusOrStock(
        value,
        here.home,
        places && vestShares(places, vest, year),
        t.rsuStateRate,
      );
      schedule.equityTaxes.push({
        date,
        value,
        federal: supplementalTax(value, t.rsuFederalRate),
        state: onVest.state + value * localRate,
        city: onVest.city,
        ss: ssOn(value),
        medicare: medicareOn(value),
        sdi:
          here.payroll.state === "CA" ? value * sdiRate : contributions(value, here.payroll, false),
      });
      if (date > ssThrough) ssWages += value;
      if (date > medicareThrough) medicareWages += value;
      continue;
    }
    const payrollHsa = c.hsa.payroll ? row.hsa : 0;
    const beforeBenefits = row.salary + row.bonus + row.taxableAllowance + row.imputed;
    const payrollBase = Math.max(0, beforeBenefits - row.health - payrollHsa);
    if (row.source === "forecast") {
      const federalBase = Math.max(0, payrollBase - row.traditional);
      row.taxablePayroll = payrollBase;
      row.taxableFederal = federalBase;
      row.ss = toCents(ssOn(payrollBase));
      row.medicare = toCents(medicareOn(payrollBase));
      // A bonus on this check can be paid on the other side of a move, which decides whose payroll tax it has.
      const paid = places ? schedule.cash.filter((x) => x.row === row).map((x) => x.payment) : [];
      const rest = beforeBenefits - paid.reduce((n, p) => n + p.amount, 0);
      const at = settingsOn(date).payroll;
      row.sdi = toCents(
        paid.reduce(
          (n, p) => {
            const there = settingsFor(p).payroll;
            return (
              n +
              (there.state === "CA" ? p.amount * sdiRate : contributions(p.amount, there, false))
            );
          },
          at.state === "CA"
            ? Math.max(0, rest - row.health + row.hsaEmployer) * sdiRate
            : contributions(rest, at, row.kind === "regular"),
        ),
      );
      row.local = 0;
      withholdIncomeTax(row, federalBase, payrollHsa);
    } else supplemental += row.bonus;
    ssWages += row.taxablePayroll ?? payrollBase;
    medicareWages += row.taxableMedicare ?? row.taxablePayroll ?? payrollBase;
    row.grossCash = row.salary + row.bonus + row.allowance + row.taxableAllowance;
    row.withholding = toCents(
      row.federal + row.state + row.local + row.ss + row.medicare + row.sdi,
    );
    row.netPay = toCents(
      row.grossCash -
        row.traditional -
        row.roth -
        row.mega -
        payrollHsa -
        row.health -
        row.post -
        row.espp -
        row.withholding,
    );
  }

  function withholdIncomeTax(row: Paycheck, federalBase: number, payrollHsa: number) {
    const { home, all } = settingsOn(row.date);
    const regularPay = row.salary + row.taxableAllowance + row.imputed;
    const bonusShare = c.retirement.bonusEligible ? row.bonus : 0;
    const regularFederal = Math.max(
      0,
      regularPay -
        row.health -
        payrollHsa -
        row.traditional * (row.salary / Math.max(1, row.salary + bonusShare)),
    );
    const onRegular =
      t.salaryFederalRate == null
        ? federalWithholding(regularFederal * count, year, t) / count
        : regularFederal * t.salaryFederalRate;
    const onBonus = supplementalTax(Math.max(0, federalBase - regularFederal), t.bonusFederalRate);
    row.federal = toCents(onRegular + onBonus + t.federalExtra);

    const onBonusState = { state: 0, city: 0 };
    const addBonus = (value: number, home: TaxSettings, shares: number[] | null) => {
      const tax = onBonusOrStock(value, home, shares, t.bonusStateRate);
      onBonusState.state += tax.state;
      onBonusState.city += tax.city;
    };
    const yearlyNet = Math.max(0, regularPay - row.traditional - row.health - row.hsa) * count;
    const massachusettsNet = massachusettsNetPay(
      yearlyNet,
      0.0765 * regularPay * count,
      filing,
      t.spouseIncome > 0,
    );
    if (all.some((at) => at.state === "MA") && row.kind === "regular")
      massachusetts.regular = massachusettsNet;
    if (places)
      for (const x of schedule.cash)
        if (x.row === row)
          addBonus(
            x.payment.amount,
            settingsFor(x.payment).home,
            paymentShares(places, x.payment, year),
          );
    if (!places) addBonus(row.bonus, home, null);
    if (!places && t.state === "none" && !t.localRate) row.state = 0;
    else {
      const onSalary = Math.max(...all.map(onSalaryIn));
      row.state = toCents(onSalary + onBonusState.state + row.bonus * localRate + t.stateExtra);
      const cityOnSalary =
        livesInCity(home) && t.salaryStateRate == null
          ? newYorkCityWithholding(yearlyNet, filing) / count
          : 0;
      row.local = toCents(cityOnSalary + onBonusState.city);
    }
    /** One state's tax on the salary in this paycheck. */
    function onSalaryIn(at: TaxSettings): number {
      const isCa = at.state === "CA";
      const stateBase = Math.max(
        0,
        row.salary -
          (taxes401k(at) ? 0 : row.traditional) -
          row.health -
          (taxesHsa(at) ? 0 : row.hsa),
      );
      return t.salaryStateRate != null
        ? stateBase * (t.salaryStateRate + localRate)
        : isCa && year >= 2027
          ? californiaWithholding(
              Math.max(0, regularPay - row.traditional - row.health + row.hsaEmployer) * count,
              year,
              at,
            ) /
              count +
            regularPay * localRate
          : at.state === "NY" && year >= 2027
            ? newYorkWithholding(yearlyNet, filing) / count
            : at.state === "MA"
              ? massachusettsWithholding(massachusettsNet, year, t.bracketGrowth) / count
              : calculateTax(
                  {
                    wages: regularPay * count,
                    pretax: row.traditional * count,
                    payrollDeduction: row.health * count,
                    hsa: row.hsa * count,
                    hsaPayroll: payrollHsa * count,
                    employerHsa: row.hsaEmployer * count,
                  },
                  year,
                  { ...at, newYorkCity: false },
                ).state / count;
    }
    // A real paystub shows the rates actually used.
    const observed = row.withholdingBaseline;
    if (observed?.federal != null) row.federal = toCents(federalBase * observed.federal);
    if (observed?.state != null) {
      row.state = toCents((row.salary + row.bonus) * observed.state);
      row.local = 0;
    }
  }
}
