import { brackets } from "./brackets";

// Yearly state tax for the places whose full rules we don't have: brackets, deductions and credits for someone paid a
// salary, with no children. It's an estimate, and a rate the person types replaces it.
// What it leaves out, and by how much that can be wrong, is in README.md.

type Filing = "single" | "married";
type ByFiling<T> = { [F in Filing]: T };
type Facts = {
  /** What the state counts as income, after 401(k), health and HSA money. */
  income: number;
  /** 1, or 2 for a married couple. */
  people: 1 | 2;
  /** Federal income tax for the year. A function, because only Alabama and Oregon need it. */
  federalTax: () => number;
};
/** The same for everyone who files that way, or worked out from their income. */
type Amount = ByFiling<number> | ((facts: Facts) => number);

export type StateEstimate = {
  /** The tax year of the rates, or of the oldest figure when they're mixed. Every year uses the same ones. */
  year: number;
  sure: "high" | "medium";
  source: string;
  /** Percents. */
  rates: number[];
  /** Where each rate but the last one ends, in taxable income. */
  ends: ByFiling<number[]>;
  deduction?: Amount;
  exemption?: Amount;
  /** Taken off the tax. A function also gets the tax from the brackets, and a negative credit adds tax. */
  credit?: ByFiling<number> | ((facts: Facts, tax: number) => number);
  /** A typical county's rate, as a percent of the same taxable income. Every county here charges one. */
  county?: number;
  /** The main city with its own tax on pay, which isn't included. */
  city?: string;
  /** Money put into a 401(k) is still taxed. */
  taxes401k?: true;
  /** Employee payroll taxes, as percents of pay. `upTo` is the most pay that counts: Social Security's limit if left out. */
  payroll?: { source: string; taxes: { rate: number; upTo?: number }[] };
};

const by = <T>(single: T, married: T): ByFiling<T> => ({ single, married });
/** One amount for each person. */
const each = (amount: number) => by(amount, 2 * amount);
const same = (...ends: number[]) => by(ends, ends);
const doubled = (...ends: number[]) =>
  by(
    ends,
    ends.map((v) => 2 * v),
  );
const flat = same();
/** The federal standard deduction for 2027, which some states use as their own. */
const FEDERAL = each(16600);

/** What's left of an amount that shrinks by `rate` for each dollar of income past `start`. */
const shrinking = (amount: number, income: number, start: number, rate: number) =>
  Math.max(0, amount - rate * Math.max(0, income - start));
/** How many steps of `size` the income has started past `start`. */
const steps = (income: number, start: number, size: number) =>
  Math.max(0, Math.ceil((income - start) / size));

/** Connecticut takes back its lower rates: `add` for each step past `start`, up to `most`. */
const connecticutAdds = {
  1: [
    { start: 56500, size: 5000, add: 25, most: 250 },
    { start: 105000, size: 5000, add: 25, most: 250 },
    { start: 200000, size: 5000, add: 90, most: 2700 },
    { start: 500000, size: 5000, add: 50, most: 450 },
  ],
  2: [
    { start: 100500, size: 5000, add: 50, most: 500 },
    { start: 210000, size: 10000, add: 50, most: 500 },
    { start: 400000, size: 10000, add: 180, most: 5400 },
    { start: 1000000, size: 10000, add: 100, most: 900 },
  ],
};

export const STATE_ESTIMATES: Record<string, StateEstimate> = {
  AL: {
    year: 2026,
    sure: "medium",
    source: "https://www.revenue.alabama.gov/wp-content/uploads/2026/01/25stddeduction40nr.pdf",
    rates: [2, 4, 5],
    ends: doubled(500, 3000),
    // All of the federal tax comes off. The deduction is the one for incomes past about $35,500.
    deduction: ({ people, federalTax }) => 2500 * people + federalTax(),
    exemption: each(1500),
    city: "Birmingham",
  },
  AZ: {
    year: 2026,
    sure: "medium",
    source: "https://www.azleg.gov/legtext/57leg/2R/laws/0140.pdf",
    rates: [2.5],
    ends: flat,
    deduction: each(15750),
  },
  AR: {
    year: 2026,
    sure: "medium",
    source: "https://help.nfc.usda.gov/bulletins/2026/1781190112.htm",
    // The 13.7% band is how the state takes back $287.26 of its lower rates.
    rates: [0, 2, 3, 3.4, 3.7, 13.7, 3.7],
    ends: same(5600, 11200, 16000, 26400, 94700, 97572.6),
    deduction: each(2470),
    credit: each(29),
  },
  CO: {
    year: 2027,
    sure: "medium",
    source: "https://tax.colorado.gov/sites/default/files/2026-11/DR_1098_2027.pdf",
    rates: [3.7, 4.2, 4.4, 7.4, 7.9, 8.4],
    ends: same(25000, 100000, 500000, 750000, 1000000),
    deduction: FEDERAL,
    payroll: {
      source:
        "https://famli.colorado.gov/individuals-and-families/how-famli-works/premium-and-benefits-calculator",
      taxes: [{ rate: 0.43 }],
    },
  },
  CT: {
    year: 2027,
    sure: "high",
    source: "https://portal.ct.gov/-/media/drs/forms/2026/wth/tpg-211_1226.pdf",
    rates: [2, 4.5, 5.5, 6, 6.5, 6.9, 6.99],
    ends: doubled(10000, 50000, 100000, 200000, 250000, 500000),
    exemption: ({ income, people }) =>
      people === 2
        ? Math.max(0, 24000 - 1000 * steps(income, 48000, 1000))
        : Math.max(0, 15000 - 1000 * steps(income, 30000, 1000)),
    credit: ({ income, people }, tax) => {
      const added = connecticutAdds[people].reduce(
        (n, s) => n + Math.min(s.most, s.add * steps(income, s.start, s.size)),
        0,
      );
      // 10% of the tax, less 1 point for each $500 past the start.
      const points = Math.max(0, 10 - steps(income, people === 2 ? 96000 : 60000, 500));
      return (tax + added) * (points / 100) - added;
    },
    payroll: {
      source: "https://www.ctpaidleave.org/how-ct-paid-leave-works/contributions",
      taxes: [{ rate: 0.5 }],
    },
  },
  DE: {
    year: 2026,
    sure: "high",
    source: "https://revenue.delaware.gov/software-developer/tax-rate-changes/",
    rates: [0, 2.2, 3.9, 4.8, 5.2, 5.55, 6.6],
    ends: same(2000, 5000, 10000, 20000, 25000, 60000),
    deduction: each(3250),
    credit: each(110),
    city: "Wilmington",
    payroll: {
      source: "https://labor.delaware.gov/delaware-paid-leave/",
      taxes: [{ rate: 0.4 }],
    },
  },
  DC: {
    year: 2026,
    sure: "high",
    source: "https://otr.cfo.dc.gov/page/dc-individual-and-fiduciary-income-tax-rates",
    rates: [4, 6, 6.5, 8.5, 9.25, 9.75, 10.75],
    ends: same(10000, 40000, 60000, 250000, 500000, 1000000),
    deduction: each(15000),
  },
  GA: {
    year: 2026,
    sure: "high",
    source:
      "https://dor.georgia.gov/document/document/2026-employers-tax-guide-updated-september-2026/download",
    rates: [4.99],
    ends: flat,
    deduction: each(15000),
  },
  HI: {
    year: 2027,
    sure: "high",
    source: "https://files.hawaii.gov/tax/news/announce/ann26-06.pdf",
    rates: [1.4, 2.5, 5, 6.4, 6.8, 7.2, 7.6, 7.9, 8.25, 9, 10, 11, 13],
    ends: doubled(
      ...[14400, 19200, 24000, 36000, 48000, 125000],
      ...[175000, 225000, 275000, 325000, 400000, 500000],
    ),
    deduction: each(8000),
    exemption: each(1144),
    payroll: {
      source:
        "https://labor.hawaii.gov/dcd/files/2026/12/2027-Maximum-Weekly-Wage-Base-Weekly-Benefit-Amount.pdf",
      // Up to $1,564.18 of pay a week.
      taxes: [{ rate: 0.5, upTo: 52 * 1564.18 }],
    },
  },
  ID: {
    year: 2026,
    sure: "medium",
    source: "https://tax.idaho.gov/wp-content/uploads/pubs/EPB00745/EPB00745_07-23-2026.pdf",
    rates: [0, 5.3],
    ends: doubled(4811),
    deduction: FEDERAL,
  },
  IL: {
    year: 2027,
    sure: "high",
    source:
      "https://tax.illinois.gov/forms/withholding/currentyear/il-700-t-withholding-guide-tables.html",
    rates: [4.95],
    ends: flat,
    exemption: each(3025),
  },
  IN: {
    year: 2027,
    sure: "high",
    source: "https://www.in.gov/dA/92797e5a5f/dn01.pdf",
    rates: [2.9],
    ends: flat,
    exemption: each(1000),
    // The middle county. They run from 0.5% to 3%.
    county: 1.95,
  },
  IA: {
    year: 2027,
    sure: "high",
    source: "https://revenue.iowa.gov/media/61/download",
    rates: [3.8],
    ends: flat,
    deduction: FEDERAL,
    credit: each(40),
  },
  KS: {
    year: 2026,
    sure: "high",
    source: "https://www.ksrevenue.gov/pdf/ip26.pdf",
    rates: [5.2, 5.58],
    ends: doubled(23000),
    deduction: by(3605, 8240),
    exemption: each(9160),
  },
  KY: {
    year: 2027,
    sure: "high",
    source: "https://revenue.ky.gov/News/Pages/Kentucky-DOR-Announces-2027-Standard-Deduction.aspx",
    rates: [3.5],
    ends: flat,
    // One for each return.
    deduction: by(3470, 3470),
    city: "Louisville",
  },
  LA: {
    year: 2026,
    sure: "medium",
    source: "https://dam.ldr.la.gov/taxforms/1306-1-26.pdf",
    rates: [3],
    ends: flat,
    deduction: each(12875),
  },
  ME: {
    year: 2026,
    sure: "medium",
    source: "https://legislature.maine.gov/statutes/36/title36sec5124-C.html",
    rates: [5.8, 6.75, 7.15],
    ends: by([27400, 64850], [54850, 129750]),
    // Gone $75,000 past the start, or $150,000 for a couple.
    deduction: ({ income, people }) =>
      shrinking(16600 * people, income, people === 2 ? 210850 : 105400, 16600 / 75000),
    exemption: each(5300),
    payroll: {
      source: "https://www.maine.gov/paidleave/docs/2026/employers/faq/employerFAQenglish.pdf",
      taxes: [{ rate: 0.5 }],
    },
  },
  MD: {
    year: 2026,
    sure: "medium",
    source: "https://www.marylandcomptroller.gov/content/dam/mdcomp/tax/forms/2027/mw507.pdf",
    rates: [2, 3, 4, 4.75, 5, 5.25, 5.5, 5.75, 6.25, 6.5],
    ends: by(
      [1000, 2000, 3000, 100000, 125000, 150000, 250000, 500000, 1000000],
      [1000, 2000, 3000, 150000, 175000, 225000, 300000, 600000, 1200000],
    ),
    deduction: each(3500),
    exemption: ({ income, people }) => {
      const past = income - (people === 2 ? 150000 : 100000);
      return people * (past <= 0 ? 3200 : past <= 25000 ? 1600 : past <= 50000 ? 800 : 0);
    },
    // Most charge 3% to 3.2%, and all of them 2.25% to 3.3%.
    county: 3.2,
    payroll: {
      source: "https://paidleave.maryland.gov/employers/make-contributions/",
      taxes: [{ rate: 0.45 }],
    },
  },
  MI: {
    year: 2027,
    sure: "high",
    source:
      "https://www.michigan.gov/taxes/business-taxes/withholding/calendar-year-tax-information",
    rates: [4.25],
    ends: flat,
    exemption: each(6100),
    city: "Detroit",
  },
  MN: {
    year: 2027,
    sure: "high",
    source:
      "https://www.revenue.state.mn.us/sites/default/files/2026-12/inflation-adjusted-amounts-2027.pdf",
    rates: [5.35, 6.8, 7.85, 9.85],
    ends: by([34390, 112980, 209740], [50280, 199750, 348890]),
    deduction: each(15800),
    payroll: {
      source: "https://pl.mn.gov/news/paid-leave-premium-rate-unchanged-2027",
      taxes: [{ rate: 0.44 }],
    },
  },
  MS: {
    year: 2026,
    sure: "medium",
    source: "https://www.dor.ms.gov/node/14",
    rates: [0, 3.75],
    ends: same(10000),
    deduction: each(2300),
    exemption: each(6000),
  },
  MO: {
    year: 2027,
    sure: "high",
    source: "https://dor.mo.gov/forms/4282_2027.pdf",
    rates: [0, 2, 2.5, 3, 3.5, 4, 4.5, 4.7],
    ends: same(1392, 2784, 4176, 5568, 6960, 8352, 9744),
    deduction: FEDERAL,
    city: "Kansas City",
  },
  MT: {
    year: 2027,
    sure: "high",
    source: "https://revenue.mt.gov/news/recent-news/HB-337",
    rates: [4.7, 5.4],
    ends: doubled(65000),
    deduction: FEDERAL,
  },
  NE: {
    year: 2027,
    sure: "high",
    source: "https://revenue.nebraska.gov/sites/default/files/doc/tax-forms/drafts/f_1040n-es.pdf",
    rates: [2.46, 3.51, 3.99],
    ends: by([4270, 25570], [8520, 51150]),
    deduction: each(9100),
    credit: each(181),
  },
  NJ: {
    year: 2026,
    sure: "high",
    source: "https://www.nj.gov/treasury/taxation/pdf/current/njtaxratesch.pdf",
    // Only couples have the 2.45% band.
    rates: [1.4, 1.75, 2.45, 3.5, 5.525, 6.37, 8.97, 10.75],
    ends: by(
      [20000, 35000, 35000, 40000, 75000, 500000, 1000000],
      [20000, 50000, 70000, 80000, 150000, 500000, 1000000],
    ),
    exemption: each(1000),
    payroll: {
      source: "https://www.nj.gov/labor/ea/employer-services/rate-info/index.shtml?open=voluntary",
      // Unemployment and workforce, then disability and family leave.
      taxes: [
        { rate: 0.425, upTo: 46400 },
        { rate: 0.48, upTo: 177100 },
      ],
    },
  },
  NM: {
    year: 2026,
    sure: "medium",
    source: "https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/",
    rates: [1.5, 3.2, 4.3, 4.7, 4.9, 5.9],
    ends: by([5500, 16500, 33500, 66500, 210000], [8000, 25000, 50000, 100000, 315000]),
    deduction: FEDERAL,
  },
  NC: {
    year: 2027,
    sure: "high",
    source: "https://www.ncdor.gov/income-tax-withholding-tables-and-instructions-employers/open",
    rates: [3.49],
    ends: flat,
    deduction: each(12750),
  },
  ND: {
    year: 2026,
    sure: "high",
    source:
      "https://www.tax.nd.gov/sites/www/files/documents/forms/individual/2025-iit/28709-form-nd-1es-2026.pdf",
    rates: [0, 1.95, 2.5],
    ends: by([49575, 250400], [82800, 304850]),
    deduction: FEDERAL,
  },
  OH: {
    year: 2026,
    sure: "high",
    source: "https://codes.ohio.gov/ohio-revised-code/section-5747.02",
    rates: [0, 2.75],
    ends: same(26050),
    exemption: each(1900),
    // Anyone past the untaxed part owes $332 more.
    credit: (_, tax) => (tax > 0 ? -332 : 0),
    city: "Columbus",
  },
  OK: {
    year: 2027,
    sure: "high",
    source:
      "https://oklahoma.gov/content/dam/ok/en/tax/documents/resources/publications/businesses/withholding-tables/WHTables-2027.pdf",
    rates: [0, 2.5, 3.5, 4.5],
    // These already include the $6,350 deduction.
    ends: doubled(10100, 11250, 13550),
    exemption: each(1000),
  },
  OR: {
    year: 2026,
    sure: "medium",
    source: "https://www.oregon.gov/dor/forms/FormsPubs/withholding-tax-formulas_206-436_2026.pdf",
    rates: [4.75, 6.75, 8.75, 9.9],
    ends: doubled(4550, 11400, 125000),
    // Federal tax comes off, up to $8,750. The most drops in five steps, to nothing.
    deduction: ({ income, people, federalTax }) => {
      const drops = Math.floor((income - 125000 * people) / (5000 * people)) + 1;
      const most = Math.max(0, 8750 - 1750 * Math.max(0, drops));
      return 2910 * people + (most > 0 ? Math.min(most, federalTax()) : 0);
    },
    credit: ({ income, people }) => (income <= 100000 * people ? 256 * people : 0),
    city: "Portland",
    payroll: {
      source:
        "https://www.oregon.gov/employ/NewsAndMedia/Documents/2026-11-16-Press-Release-UI-tax-rates-decreasing-in-2027.pdf",
      // Paid leave, then the transit tax.
      taxes: [{ rate: 0.6 }, { rate: 0.1, upTo: Infinity }],
    },
  },
  PA: {
    year: 2026,
    sure: "high",
    source: "https://www.pa.gov/en/agencies/revenue/resources/tax-rates.html",
    rates: [3.07],
    ends: flat,
    taxes401k: true,
    city: "Philadelphia",
  },
  RI: {
    year: 2027,
    sure: "high",
    source:
      "https://tax.ri.gov/sites/g/files/xkgbur541/files/2026-11/ADV_2026_24_Inflation_Adjustments.pdf",
    rates: [3.75, 4.75, 5.99],
    ends: same(84700, 192550),
    // The deduction and the $5,400 exemption both lose a fifth for each step.
    deduction: ({ income, people }) =>
      ((people === 2 ? 23150 : 11550) + 5400 * people) *
      Math.max(0, 1 - 0.2 * steps(income, 269550, 7700)),
    payroll: {
      source:
        "https://dlt.ri.gov/press-releases/2026-tax-rates-unemployment-insurance-and-temporary-disability-insurance",
      taxes: [{ rate: 1.1, upTo: 100000 }],
    },
  },
  SC: {
    year: 2026,
    sure: "high",
    source: "https://dor.sc.gov/sites/dor/files/policies/IL26-20.pdf",
    rates: [1.99, 5.21],
    ends: same(30000),
    deduction: ({ income, people }) =>
      shrinking(15000 * people, income, 40000 * people, 15000 / 55000),
  },
  UT: {
    year: 2026,
    sure: "medium",
    source: "https://le.utah.gov/xcode/Title59/Chapter10/C59-10-S1018_2026050620260506.pdf",
    rates: [4.45],
    ends: flat,
    // 6% of the federal deduction.
    credit: ({ income, people }) => shrinking(0.06 * 16600 * people, income, 18696 * people, 0.013),
  },
  VT: {
    year: 2026,
    sure: "medium",
    source: "https://help.nfc.usda.gov/bulletins/2026/1780320782.htm",
    rates: [3.35, 6.6, 7.6, 8.75],
    ends: by([50750, 122850, 256300], [84700, 204750, 312050]),
    deduction: each(7850),
    exemption: each(5400),
  },
  VA: {
    year: 2026,
    sure: "high",
    source:
      "https://www.tax.virginia.gov/sites/default/files/taxforms/individual-income-tax/2026/income-tax-table-2026.pdf",
    rates: [2, 3, 5, 5.75],
    ends: same(3000, 5000, 17000),
    deduction: each(9200),
    exemption: each(930),
  },
  WV: {
    year: 2026,
    sure: "high",
    source: "https://code.wvlegislature.gov/11-21-4J/",
    rates: [2.11, 2.81, 3.16, 4.22, 4.58],
    ends: same(10000, 25000, 40000, 60000),
    exemption: each(2000),
  },
  WI: {
    year: 2026,
    sure: "high",
    source: "https://www.revenue.wi.gov/Pages/FAQS/pcs-taxrates.aspx",
    rates: [3.5, 4.4, 5.3, 7.65],
    ends: by([15110, 51950, 332720], [20150, 69260, 443630]),
    deduction: ({ income, people }) =>
      people === 2
        ? shrinking(25840, income, 29040, 0.19778)
        : shrinking(13960, income, 20120, 0.12),
    exemption: each(700),
  },
};

/** A year's state income tax, with a typical county's where every county charges one. */
export function estimatedTax(
  place: StateEstimate,
  income: number,
  filing: Filing,
  federalTax: () => number,
  chosenDeduction = 0,
) {
  const facts: Facts = { income, people: filing === "married" ? 2 : 1, federalTax };
  const read = (amount: Amount | undefined) =>
    typeof amount === "function" ? amount(facts) : (amount?.[filing] ?? 0);
  const deduction = Math.max(read(place.deduction), chosenDeduction) + read(place.exemption);
  const taxable = Math.max(0, income - deduction);
  const fromBrackets = brackets(
    taxable,
    place.ends[filing],
    place.rates.map((r) => r / 100),
  );
  const { credit } = place;
  const off = typeof credit === "function" ? credit(facts, fromBrackets) : (credit?.[filing] ?? 0);
  const county = (taxable * (place.county ?? 0)) / 100;
  return { tax: Math.max(0, fromBrackets - off) + county, taxable, deduction };
}

/** Employee payroll taxes on a year's pay so far. `wageLimit` is Social Security's. */
export const estimatedPayrollTax = (
  place: StateEstimate | undefined,
  pay: number,
  wageLimit: number,
) =>
  (place?.payroll?.taxes ?? []).reduce(
    (n, { rate, upTo }) => n + (rate / 100) * Math.min(pay, upTo ?? wageLimit),
    0,
  );
