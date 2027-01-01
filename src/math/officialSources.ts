import type { Bill, LineKind } from "./bill";

// The official page behind each rate, for people who want to check it. README.md has every rule's source, and a test
// checks that each address here is there too.

export type Source = { name: string; url: string };
/** 2027's rules also stand in for later years, until those are published. */
type ByYear = { 2026: Source; 2027: Source };
const both = (name: string, url: string): ByYear => ({ 2026: { name, url }, 2027: { name, url } });

const FEDERAL: ByYear = {
  2026: {
    name: "IRS: 2026 tax brackets (Rev. Proc. 2025-32)",
    url: "https://www.irs.gov/irb/2025-45_IRB",
  },
  2027: {
    name: "IRS: 2027 tax brackets (Rev. Proc. 2026-35)",
    url: "https://www.irs.gov/irb/2026-48_irb",
  },
};
const STATE_TAX_DEDUCTION: ByYear = {
  2026: {
    name: "IRS: deducting state and local tax",
    url: "https://www.irs.gov/publications/p505",
  },
  2027: {
    name: "US law: deducting state and local tax (section 70120)",
    url: "https://www.govinfo.gov/content/pkg/PLAW-119publ21/html/PLAW-119publ21.htm",
  },
};

const STATES: Record<"CA" | "NY" | "MA", ByYear> = {
  CA: both(
    "California Franchise Tax Board: 2026 tax rates",
    "https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html",
  ),
  NY: {
    2026: {
      name: "New York tax department: 2026 tax rates",
      url: "https://www.tax.ny.gov/pdf/2026/inc/it2105i_2026.pdf",
    },
    2027: {
      name: "New York law: tax rates",
      url: "https://www.nysenate.gov/legislation/laws/TAX/601",
    },
  },
  MA: both("Massachusetts: tax rates", "https://www.mass.gov/info-details/tax-rates"),
};
const DEDUCTIONS: Partial<Record<keyof typeof STATES, ByYear>> = {
  NY: both("New York law: standard deduction", "https://www.nysenate.gov/legislation/laws/TAX/614"),
  MA: both(
    "Massachusetts: exemptions",
    "https://www.mass.gov/info-details/personal-income-tax-exemptions",
  ),
};
const PART_YEAR: typeof STATES = {
  CA: both(
    "California: tax for part-year residents and people living elsewhere",
    "https://www.ftb.ca.gov/forms/2025/2025-540nr-booklet.html",
  ),
  NY: both(
    "New York: tax for part-year residents and people living elsewhere",
    "https://www.tax.ny.gov/pdf/current_forms/it/it203i.pdf",
  ),
  MA: both(
    "Massachusetts: tax for part-year residents and people living elsewhere",
    "https://www.mass.gov/info-details/massachusetts-personal-income-tax-guide-for-part-year-and-nonresidents",
  ),
};
const OTHER_STATE_CREDIT: typeof STATES = {
  CA: both(
    "California: credit for another state’s tax",
    "https://www.ftb.ca.gov/forms/2025/2025-540-s-instructions.html",
  ),
  NY: both(
    "New York: credit for another state’s tax",
    "https://www.tax.ny.gov/pdf/current_forms/it/it112ri.pdf",
  ),
  MA: both(
    "Massachusetts: credit for another state’s tax",
    "https://www.mass.gov/info-details/surtax-examples-and-ojc-instructions-with-worksheets",
  ),
};
const SURTAX: ByYear = {
  2026: {
    name: "Massachusetts: 4% surtax",
    url: "https://www.mass.gov/info-details/massachusetts-4-surtax-on-taxable-income",
  },
  2027: {
    name: "Massachusetts: 4% surtax, 2027 draft",
    url: "https://www.mass.gov/doc/draft-massachusetts-circular-m-income-tax-withholding-tables-at-50-effective-january-1-2027/download",
  },
};
const CITY = both(
  "New York law: New York City tax rates",
  "https://www.nysenate.gov/legislation/laws/TAX/1304",
);

/** Rates with a page of their own. The other kinds are on their bill's main page. */
const LINES: Partial<Record<LineKind, ByYear>> = {
  investmentTax: both("IRS: net investment income tax", "https://www.irs.gov/taxtopics/tc559"),
  schoolCredit: both(
    "New York law: school tax credit",
    "https://www.nysenate.gov/legislation/laws/TAX/606",
  ),
  socialSecurity: {
    2026: {
      name: "Social Security Administration: yearly limit",
      url: "https://www.ssa.gov/oact/cola/cbb.html",
    },
    2027: {
      name: "Social Security Administration: 2027 limit",
      url: "https://www.federalregister.gov/documents/full_text/text/2026/10/26/2026-21796.txt",
    },
  },
  medicare: both("IRS: Social Security and Medicare rates", "https://www.irs.gov/taxtopics/tc751"),
  extraMedicare: both("IRS: Additional Medicare Tax", "https://www.irs.gov/taxtopics/tc560"),
  californiaDisability: both(
    "California EDD: disability insurance rate",
    "https://edd.ca.gov/en/payroll_taxes/rates_and_withholding/",
  ),
  newYorkLeave: {
    2026: {
      name: "New York: 2026 Paid Family Leave",
      url: "https://paidfamilyleave.ny.gov/2026",
    },
    2027: {
      name: "New York: 2027 Paid Family Leave",
      url: "https://paidfamilyleave.ny.gov/2027",
    },
  },
  newYorkDisability: both(
    "New York law: disability insurance",
    "https://www.nysenate.gov/legislation/laws/WKC/209",
  ),
  massachusettsLeave: both(
    "Massachusetts: family and medical leave rates",
    "https://www.mass.gov/info-details/paid-family-and-medical-leave-employer-contribution-rates-and-calculator",
  ),
};

/** The official pages for the rates in one bill. None for a rate someone typed. */
export function sourcesFor(bill: Bill, taxYear: number): Source[] {
  const has = (kind: LineKind) => bill.lines.some((l) => l.kind === kind);
  const list: (ByYear | undefined)[] = [];
  if (bill.id === "federal") list.push(FEDERAL, bill.isItemized ? STATE_TAX_DEDUCTION : undefined);
  if (bill.id === "city") list.push(CITY);
  const { state } = bill;
  if (state === "CA" || state === "NY" || state === "MA")
    list.push(
      STATES[state],
      DEDUCTIONS[state],
      state === "MA" && has("highIncome") ? SURTAX : undefined,
      has("part") ? PART_YEAR[state] : undefined,
      has("otherStateCredit") ? OTHER_STATE_CREDIT[state] : undefined,
    );
  list.push(...bill.lines.map((l) => LINES[l.kind]));
  return list.flatMap((s) => (s ? [s[taxYear >= 2027 ? 2027 : 2026]] : []));
}
/** Every address, for the test. */
export const ALL_SOURCES: Source[] = [
  FEDERAL,
  STATE_TAX_DEDUCTION,
  SURTAX,
  CITY,
  ...[STATES, DEDUCTIONS, PART_YEAR, OTHER_STATE_CREDIT, LINES].flatMap((all) =>
    Object.values(all),
  ),
].flatMap((s) => [s[2026], s[2027]]);
