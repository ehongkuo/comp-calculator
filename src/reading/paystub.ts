import { dollars } from "../flow/words";
import type { Answers } from "../homepage/answers";
import { fromPay, TAX_YEAR } from "../math/fromPay";
import { baselineFrom } from "../math/paystub";
import { emptyRecord } from "../model/start";
import { STATES } from "../model/states";
import { excerpt, type Finding, type Id, type Reading, settle } from "./found";
import { cellsOf, type Line } from "./lines";
import { CODE } from "./places";
import { type Row, rowsOf } from "./table";

const PAYSTUB = [
  /pay ?period|period (?:begin|start|end)/i,
  /\bytd\b|year[- ]to[- ]date/i,
  /\bnet pay\b|\btake[- ]home pay\b/i,
  /\bgross (?:pay|earnings)\b/i,
  /earnings statement|pay ?(?:stub|slip|check)|pay statement|(?:check|pay|advice) date/i,
  /\b(?:fica|medicare|withholding)\b/i,
];
export const isPaystub = (lines: Line[]) =>
  PAYSTUB.filter((p) => lines.some((l) => p.test(l.text))).length >= 2;

const DATE =
  /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b|\b(\d{4})-(\d{2})-(\d{2})\b|\b([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}),? (\d{4})\b/g;
const MONTHS = "JanFebMarAprMayJunJulAugSepOctNovDec";
function datesIn(text: string): Date[] {
  return [...text.matchAll(DATE)].flatMap(([, m, d, y, y2, m2, d2, name, d3, y3]) => {
    const named = name ? MONTHS.indexOf(name) / 3 + 1 : 0;
    const [year, month, day] = [
      Number(y ?? y2 ?? y3),
      Number(m ?? m2 ?? named),
      Number(d ?? d2 ?? d3),
    ];
    const date = new Date(Date.UTC(year < 100 ? 2000 + year : year, month - 1, day));
    // Nothing such as February 30.
    return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? [date] : [];
  });
}

type Dates = { start?: Date; end?: Date; paid?: Date };
const DATE_LABEL =
  /period (?:begin\w*|start\w*|from)|period (?:end\w*|to)|(?:pay|check|payment|advice) ?date|pay ?period/gi;
/** Labels and dates pair up in order, in one line or with the dates in the line below. */
function datesOf(lines: Line[]): Dates[] {
  return lines.flatMap(({ text }, i) => {
    const labels = [...text.matchAll(DATE_LABEL)].flatMap(([label]): (keyof Dates)[] =>
      /date/i.test(label)
        ? ["paid"]
        : /begin|start|from/i.test(label)
          ? ["start"]
          : /end|to$/i.test(label)
            ? ["end"]
            : ["start", "end"],
    );
    if (!labels.length) return [];
    const here = datesIn(text);
    const dates = here.length ? here : datesIn(lines[i + 1]?.text ?? "");
    if (dates.length !== labels.length) return [];
    return [Object.fromEntries(labels.map((label, n) => [label, dates[n]]))];
  });
}

const DAY = 86_400_000;
/** Paychecks a year, from the days one covers. */
function paychecksFrom(start: Date, end: Date): number | null {
  const days = Math.round((end.getTime() - start.getTime()) / DAY) + 1;
  if (days === 7) return 52;
  if (days === 14) return 26;
  const isMonthEnd = new Date(end.getTime() + DAY).getUTCDate() === 1;
  const isOneMonth = start.getUTCMonth() === end.getUTCMonth() && days <= 31;
  if (!isOneMonth) return null;
  if (start.getUTCDate() === 1 && isMonthEnd) return 12;
  const isHalf =
    start.getUTCDate() === 1 ? end.getUTCDate() === 15 : start.getUTCDate() === 16 && isMonthEnd;
  return isHalf ? 24 : null;
}
const HOW_OFTEN: [RegExp, number][] = [
  [/\bsemi-?\s?monthly\b|\btwice a month\b/i, 24],
  [/\bbi-?\s?weekly\b|\bevery (?:two|2|other) weeks?\b/i, 26],
  [/(?<!bi-?\s?)\bweekly\b/i, 52],
  [/(?<!semi-?\s?)\bmonthly\b/i, 12],
];
/** Null when it doesn't say, or says two different things. */
function paychecksAYear(lines: Line[], dates: Dates[]): number | null {
  const said = lines
    .filter((l) =>
      /frequency|schedule|cycle|pay ?(?:group|period|type|basis)|\bpaid\b/i.test(l.text),
    )
    .flatMap((l) => HOW_OFTEN.filter(([p]) => p.test(l.text)).map(([, n]) => n));
  const all: Dates = Object.assign({}, ...dates);
  const counted = all.start && all.end ? paychecksFrom(all.start, all.end) : null;
  const answers = new Set(counted ? [...said, counted] : said);
  return answers.size === 1 ? ([...answers][0] ?? null) : null;
}

const K401 = /401 ?\(?k\)?/i;
const AFTER_TAX = /after[- ]?tax|\bat\b|mega/i;
/** In this paycheck, as far as we can tell. An empty place means it's only in the year so far. */
const isPaid = (r: Row) => !r.isSure || !!r.amounts.current;
const isRegular = (r: Row) =>
  /^(?:\w+ )?(?:regular|salary|base)\b/i.test(r.label) &&
  !/overtime|bonus|retro|total|annual|rate|year/i.test(r.label);
const isLeave = (r: Row) =>
  /\b(?:holiday|vacation|pto|paid time off|sick|personal)\b/i.test(r.label) &&
  !/balance|accru|available|total/i.test(r.label);
const cents = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const join = (rows: Row[]) => excerpt(rows.map((r) => r.words).join("; "));
const sum = (rows: Row[], column: "current" | "ytd" | "hours") =>
  rows.reduce((n, r) => n + (r.amounts[column] ?? 0), 0);

/** The hours in a full pay period, by paychecks a year. */
const FULL_HOURS: Record<number, [number, number]> = {
  52: [39, 41],
  26: [79, 81],
  24: [72, 97],
  12: [144, 185],
};
const UNSURE_COLUMN = "We can’t tell this paycheck’s amount from the year so far.";
const HOW_OFTEN_UNKNOWN = "It doesn’t clearly say how often you’re paid.";
const NO_SALARY = "It depends on your salary, which we couldn’t work out.";

export function readPaystub(lines: Line[]): Reading {
  const rows = rowsOf(lines);
  const dates = datesOf(lines);
  const paychecks = paychecksAYear(lines, dates);
  const findings: Finding[] = [];
  const doubt = (id: Id, why: string) => findings.push({ id, why });

  // Salary, as printed or from one paycheck.
  const printed = lines.flatMap((line) => {
    const at = line.text.search(
      /\b(?:annual(?:ized)?|yearly) (?:base )?(?:salary|pay|rate)\b|\bsalary \(annual\)/i,
    );
    const amount =
      at < 0 ? null : cellsOf({ text: line.text.slice(at) }).find((c) => c.amount != null);
    return amount?.amount
      ? [{ yearly: amount.amount, words: excerpt(line.text.replaceAll("\t", " "), at) }]
      : [];
  });
  const regular = rows.filter((r) => !r.isEmployer && isRegular(r) && isPaid(r));
  const base = [
    ...regular,
    ...rows.filter((r) => isLeave(r) && r.table === regular[0]?.table && isPaid(r)),
  ];
  const isBaseSure = base.length > 0 && base.every((r) => r.isSure);
  const perPaycheck = isBaseSure ? sum(base, "current") : 0;
  const hours = sum(base, "hours");
  const [fewest, most] = FULL_HOURS[paychecks ?? 0] ?? [0, 0];
  const isWholePeriod = !hours || (hours >= fewest && hours <= most);
  // Cents on a paycheck are rounded, so a year of them can be a few cents out.
  const worked =
    paychecks && perPaycheck && regular.length === 1 && isWholePeriod
      ? Math.round(perPaycheck * paychecks)
      : null;
  const saysTwo = printed.some((p) => worked && Math.abs(worked - p.yearly) > p.yearly * 0.01);
  for (const p of printed)
    findings.push({
      id: "salary",
      value: dollars(p.yearly),
      answers: { salary: p.yearly },
      words: p.words,
    });
  if (saysTwo) doubt("salary", "The yearly salary and this paycheck don’t agree.");
  else if (!printed.length && base.length) {
    if (worked)
      findings.push({
        id: "salary",
        value: dollars(worked),
        answers: { salary: worked },
        words: join(base),
        how: `${cents(perPaycheck)} × ${paychecks} paychecks a year`,
      });
    else if (!isBaseSure) doubt("salary", UNSURE_COLUMN);
    else if (regular.length > 1) doubt("salary", "It shows more than one line of regular pay.");
    else if (!paychecks) doubt("salary", HOW_OFTEN_UNKNOWN);
    else doubt("salary", "The hours don’t add up to a full pay period.");
  }

  // State, from a line that says so or from state tax.
  const taxed = new Map<string, string>();
  for (const { text } of lines) {
    const code = text.match(new RegExp(`\\b(?:work|tax) state\\s*:?\\s*(${CODE})\\b`, "i"))?.[1];
    if (code) taxed.set(code.toUpperCase(), excerpt(text.replaceAll("\t", " ")));
  }
  if (!taxed.size)
    for (const r of rows) {
      const state = r.isEmployer || !isPaid(r) ? null : stateTaxed(r.label);
      if (state && !taxed.has(state)) taxed.set(state, r.words);
    }
  if (taxed.size > 1) doubt("state", "It shows more than one state.");
  else
    for (const [state, words] of taxed)
      findings.push({ id: "state", value: STATES[state] ?? state, answers: { state }, words });

  // Savings, using the app's own paystub math for what the person chose.
  const mine = rows.filter((r) => !r.isEmployer && !/loan|total|limit|balance/i.test(r.label));
  const in401k = mine.filter((r) => K401.test(r.label));
  const mega = in401k.filter((r) => AFTER_TAX.test(r.label));
  const roth = in401k.filter((r) => !mega.includes(r) && /roth/i.test(r.label));
  const traditional = in401k.filter((r) => !mega.includes(r) && !roth.includes(r));
  const hsa = mine.filter((r) => /\bhsa\b|health savings/i.test(r.label));
  const all: Dates = Object.assign({}, ...dates);
  const elections = chosen({
    date: (all.paid ?? all.end)?.toISOString().slice(0, 10) ?? `${TAX_YEAR}-01-01`,
    salary: isBaseSure ? perPaycheck : 0,
    lines: { traditional, roth, mega, hsa },
  });

  const paid = (some: Row[]) => some.filter(isPaid);
  const [paidRoth, paidTraditional] = [paid(roth), paid(traditional)];
  const both = [...paidTraditional, ...paidRoth];
  if (paidRoth.length && paidTraditional.length)
    doubt("k401", "It shows both traditional and Roth, and this page holds one type.");
  else if (both.length) {
    const type: NonNullable<Answers["k401Type"]> = paidRoth.length ? "roth" : "traditional";
    const said = both.map((r) => r.percent).find((p) => p != null);
    const elected = elections[type];
    const share = elected?.mode === "percent" ? Math.round(elected.value * 10_000) / 100 : null;
    const hasBonus = mine.some((r) => /bonus|commission/i.test(r.label) && isPaid(r));
    const percent = said ?? share;
    if (both.some((r) => !r.isSure) && said == null) doubt("k401", UNSURE_COLUMN);
    else if (said == null && hasBonus)
      doubt("k401", "This paycheck has a bonus, so the share of salary isn’t clear.");
    else if (said == null && !perPaycheck) doubt("k401", NO_SALARY);
    else if (percent == null)
      doubt(
        "k401",
        "The yearly limit may be reached, so this paycheck doesn’t show your usual amount.",
      );
    else if (said != null && share != null && !hasBonus && Math.abs(said - share) > 0.6)
      doubt("k401", "The percent and the amount don’t agree.");
    else
      findings.push({
        id: "k401",
        value: `${percent}%, ${type === "roth" ? "Roth" : "traditional"}`,
        answers: { k401: percent, k401Type: type },
        words: join(both),
        ...(said == null && {
          how: `${cents(sum(both, "current"))} of ${cents(perPaycheck)} salary`,
        }),
      });
  }
  const yearly = (id: "afterTax" | "hsa", some: Row[], isKnown: boolean) => {
    const now = paid(some);
    if (!now.length) return;
    const amount = sum(now, "current");
    if (now.some((r) => !r.isSure)) doubt(id, UNSURE_COLUMN);
    else if (!paychecks) doubt(id, HOW_OFTEN_UNKNOWN);
    else if (!isKnown)
      doubt(
        id,
        "The yearly limit may be reached, so this paycheck doesn’t show your usual amount.",
      );
    else {
      const total = Math.round(amount * paychecks);
      findings.push({
        id,
        value: dollars(total),
        answers: { [id]: total },
        words: join(now),
        how: `${cents(amount)} × ${paychecks} paychecks, if each one is the same`,
      });
    }
  };
  yearly("afterTax", mega, !!elections.mega || !perPaycheck);
  yearly("hsa", hsa, elections.hsa?.mode === "fixed");

  for (const { text } of lines) {
    const at = text.search(
      /filing status|marital status|tax status|federal\s*:?\s*(?:single|married)/i,
    );
    if (at < 0) continue;
    const status = text
      .slice(at)
      .match(/single(?: or married.*)?|married[^\t;]*|head of household/i)?.[0];
    if (!status) continue;
    const isJoint = /^married,? (?:filing )?joint(?:ly)?\b/i.test(status);
    if (!isJoint && !/^single(?! or)/i.test(status))
      doubt(
        "filing",
        `It says “${excerpt(status.trim())}”, which could mean more than one thing here.`,
      );
    else
      findings.push({
        id: "filing",
        value: isJoint ? "Married, filing together" : "Single",
        answers: { filing: isJoint ? "marriedJointly" : "single" },
        words: excerpt(text.replaceAll("\t", " "), at),
      });
  }
  return settle(findings, ["salary", "state"]);
}

const TAX = /\b(?:state|income|withh\w*|w\/?h|tax|sit|pit|sdi|sui|vdi|pfl|fli|pfml|disability)\b/i;
const NAMED = Object.entries(STATES).map(([code, name]) => ({
  code,
  name: new RegExp(`^${name}\\b`, "i"),
  // Capitals only, since "in", "or" and "me" are words too.
  first: new RegExp(`^${code}\\b`),
  last: new RegExp(`[-: (]${code}\\)?$`),
}));
/** The state a tax line is for, such as "CA State Income Tax", "Oregon Withholding" or "State Tax - NJ". */
const stateTaxed = (label: string) =>
  TAX.test(label)
    ? (NAMED.find((s) => s.name.test(label) || s.first.test(label) || s.last.test(label))?.code ??
      null)
    : null;

/** What the savings on one paycheck say the person chose, from src/math/paystub.ts. */
function chosen(stub: {
  date: string;
  salary: number;
  lines: Record<"traditional" | "roth" | "mega" | "hsa", Row[]>;
}) {
  const { person } = emptyRecord();
  // Only the tax rules and limits are used, so any job will do.
  const job = fromPay(person, {
    id: "paystub",
    type: { value: "current", source: "assumed" },
    start: null,
    sharePrice: null,
    places: [
      {
        state: { value: "WA", source: "assumed" },
        taxRatePercent: null,
        livesInNewYorkCity: null,
        start: null,
      },
    ],
    pay: [
      { kind: "salary", id: "salary", yearly: { value: 100_000, source: "assumed" }, start: null },
    ],
  });
  if (!job.ok) return {};
  const amounts = (column: "current" | "ytd") =>
    Object.fromEntries(Object.entries(stub.lines).map(([key, rows]) => [key, sum(rows, column)]));
  const current = { ...amounts("current"), salary: stub.salary };
  return baselineFrom(
    [{ date: stub.date, kind: "regular", current, ytd: amounts("ytd"), netPay: 0 }],
    {
      ...job.input,
      payroll: { ...job.input.payroll, elections: {} },
    },
  ).elections;
}
