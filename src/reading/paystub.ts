import { dollars } from "../flow/words";
import type { Answers } from "../homepage/answers";
import { fromPay, TAX_YEAR } from "../math/fromPay";
import { baselineFrom } from "../math/paystub";
import { emptyRecord } from "../model/start";
import { STATES } from "../model/states";
import { excerpt, type Finding, type Id, isFound, type Reading, settle, unusable } from "./found";
import { cellsOf, type Line } from "./lines";
import { hasOtherMoney, NOT_US } from "./money";
import { isOnly } from "./only";
import { CODE, statesIn } from "./places";
import { isForeignStub } from "./standing";
import { type Row, rowsOf } from "./table";
import { hasOddYear } from "./year";

const PAYSTUB = [
  /pay(?:roll)? ?period|period (?:begin|start|end)/i,
  /\by-?t-?d\b|year[- ]to[- ]date/i,
  /\bnet pay\b|\btake[- ]home pay\b/i,
  /\bgross (?:pay|earnings)\b/i,
  /earnings statement|pay ?(?:stub|slip|check)|pay statement|(?:check|pay|advice) date/i,
  /\b(?:fica|medicare|withholding)\b/i,
];
export const isPaystub = (lines: Line[]) =>
  // A letter can mention a pay period and a pay date too.
  !(lines.some((l) => /^dear\b/i.test(l.text)) && lines.some((l) => /\boffer\b/i.test(l.text))) &&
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
  /(?:pay(?:roll)? )?period (?:begin\w*|start\w*|end\w*)|(?:period|pay) (?:begin\w*|start\w*)|period from|(?:period|pay) end\w*|period to|(?:pay|check|payment|advice) ?date|pay(?:roll)? ?period|\bperiod(?=:? \d)/gi;
/** Labels and dates pair up in order, in one line or with the dates in the line below. */
function datesOf(lines: Line[]): Dates[] {
  return lines.flatMap(({ text }, i) => {
    const labels = [...text.matchAll(DATE_LABEL)].flatMap(([label]): (keyof Dates)[] =>
      /date/i.test(label)
        ? ["paid"]
        : /begin|start|from/i.test(label)
          ? ["start"]
          : /\bend|to$/i.test(label)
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
  const isMonthEnd = new Date(end.getTime() + DAY).getUTCDate() === 1;
  // The second half of a February can be 14 days too, so those don't say which.
  if (days === 14) return isMonthEnd && start.getUTCMonth() === end.getUTCMonth() ? null : 26;
  const isOneMonth = start.getUTCMonth() === end.getUTCMonth() && days <= 31;
  if (!isOneMonth) return null;
  if (start.getUTCDate() === 1 && isMonthEnd) return 12;
  const isHalf =
    start.getUTCDate() === 1 ? end.getUTCDate() === 15 : start.getUTCDate() === 16 && isMonthEnd;
  return isHalf ? 24 : null;
}
const HOW_OFTEN: [RegExp, number][] = [
  [/\bsemi-?\s?monthly\b|\btwice a month\b/i, 24],
  [/\bbi-?\s?weekly\b|\bevery\s+(?:two|2|other) weeks?\b/i, 26],
  [/(?<!bi-?\s?)\bweekly\b/i, 52],
  [/(?<!semi-?\s?)\bmonthly\b|\bonce a month\b/i, 12],
];
/** Null when it doesn't say, or says two different things. */
function paychecksAYear(lines: Line[], dates: Dates[]): number | null {
  const said = lines
    .filter((l) =>
      /frequency|schedule|cycle|pay ?(?:group|period|type|basis)|\bpaid\b|\b(?:weekly|monthly) payroll\b/i.test(
        l.text,
      ),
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
/** Every word has to be one we know, so "Base draw" and "Holiday premium" aren't taken for salary. */
const isRegular = (r: Row) =>
  /^(?=.*\b(?:regular|reg|salar(?:y|ied)|base|straight time)\b)(?:\W|\b(?:straight time|time|regular|reg|salar(?:y|ied)|base|pay|earnings|wages|hours|hrs|exempt|full|period|weekly|bi-?weekly|semi-?monthly|monthly|month|\d+)\b)+$/i.test(
    r.label,
  );
const isLeave = (r: Row) =>
  /^(?=.*\b(?:holiday|vacation|pto|paid time off|sick|personal|jury|bereavement)\b)(?:\W|\b(?:jury|duty|bereavement|floating|holiday|vacation|pto|paid|time|off|sick|personal|leave|day|pay|hours|hrs|taken|used|regular|\d+)\b)+$/i.test(
    r.label,
  );
/** The same for savings, so a correction, a catch-up or a one-time amount isn't taken for the usual one. */
const isUsual = (r: Row) =>
  /^(?:\W|\b(?:401|k|401k|hsa|health|savings|account|roth|traditional|trad|pre|pretax|before|after|aftertax|post|tax|at|mega|employee|ee|er|elective|deferrals?|contributions?|plan|retirement|deduction|of|pay|your|regular)\b)+$/i.test(
    r.label,
  );
const cents = (n: number) =>
  `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const join = (rows: Row[]) => excerpt(rows.map((r) => r.words).join("; "));
const sum = (rows: Row[], column: "current" | "ytd" | "hours") =>
  rows.reduce((n, r) => n + (r.amounts[column] ?? 0), 0);

/** Pay we know is part of salary or isn't earnings at all. Anything else might count toward a 401(k) too. */
const NOT_EARNED =
  /\b(?:tax(?:es|able)?|withh\w*|fica|oasdi|medicare|social security|sdi|sui|pfl|pfml|fli|vdi|disability|hsa|fsa|401|medical|dental|vision|health|insurance|loan|garnish\w*|union|parking|commut\w+|transit|charity|deductions?|contributions?|gross|net|total|direct deposit|checking|savings|espp|purchase plan)\b|401 ?\(?k/i;

/** Pay on top of salary. Anything we don't know could be in place of some of it, such as pay while on leave. */
const isExtra = (r: Row) =>
  /\b(?:overtime|o\/?t|bonus|commissions?|tips?|on[- ]?call|shift|differential|premium|retro\w*|spot|award|rsus?|stock|imputed|gtl|group term|stipend|allowance|reimburs\w*|incentive|referral|sign[- ]?on)\b/i.test(
    r.label,
  );

/** Whether the hours are exactly a full pay period's. */
function isFullPeriod(hours: number, paychecks: number, { start, end }: Dates): boolean {
  const usual = { 52: [40], 26: [80], 24: [86.67], 12: [173.33] }[paychecks] ?? [];
  if (start && end && paychecks < 26) {
    let days = 0;
    for (let at = start.getTime(); at <= end.getTime(); at += DAY)
      if (new Date(at).getUTCDay() % 6) days++;
    usual.push(days * 8);
  }
  return usual.some((n) => Math.abs(n - hours) < 0.02);
}
const UNSURE_COLUMN = "We can’t tell this paycheck’s amount from the year so far.";
const HOW_OFTEN_UNKNOWN = "It doesn’t clearly say how often you’re paid.";
const NOT_SURE_WHOSE = "We can’t tell whether it’s your money or your employer’s.";
const UNUSUAL = "It may not be your usual amount.";
/** Whether a year so far is several paychecks just like this one. */
const isRepeating = (times: number) => times > 1.97 && Math.abs(times - Math.round(times)) < 0.03;
const PRINTED =
  /(?<!\bmax(?:imum)? )\b(?:annual(?:ized)?|yearly) (?:base )?(?:salary|pay|rate)\b|\bsalary \(annual\)|\bannual base(?=\s*:)/i;
/** "Base salary: 124,800.00 per year" and "Compensation: $104,000/year". */
const SAID_YEARLY =
  /(?:^|\t)(?:(?:base|pay|regular|salary) )?(?:salary|compensation|rate)\s*:?\s*\$? ?(\d{2,3},\d{3}(?:\.\d\d)?) ?(?:per year|a year|\/ ?(?:yr|year)|annual(?:ly)?)(?=\t|$)/i;
const BEFORE_AMOUNT = /\W+|(?:base|salary|pay|rate|amount|is|of|usd|current|regular)\b/iy;
/** The paystub's own word that it covers a whole pay period, such as "Salary, full period" or "10 of 10 days". */
const FULL =
  /(?:\b(?:salary|pay|covers?|statement)\b[^.\n]{0,40}|, ?)\b(?:full|complete) (?:pay ?)?(?:period|month)\b(?!s)|\b(\d{1,2}) of \1 (?:working |work |scheduled )?days\b/i;
const NOT_FULL =
  /\bnot\b|n't|\b(?:less|notice|until|if|after|when|once|than|before|next|first|without)\b/i;
const saysFull = (lines: Line[]) =>
  lines.some(({ text }) => FULL.test(text) && !NOT_FULL.test(text));
const saysNotFull = (lines: Line[]) =>
  lines.some(({ text }) => /\b(?:full|whole|complete)\b/i.test(text) && NOT_FULL.test(text));
const IN_PLACE =
  /\b(?:parental|maternity|paternity|family|medical|jury|bereave\w*|sick|leave|disab\w*|military|absence|strike|lay-?off|standby)\b/i;
/** A paycheck that hasn't happened yet: "Pay preview - estimated, not yet processed". */
const NOT_PAID_YET =
  /\b(?:pay(?:check|stub)?|statement|check) (?:preview|estimate|simulation|projection)\b|\b(?:estimated|projected|preview|pro forma) (?:pay(?:check|stub)?|statement|check|earnings)\b|\bnot (?:yet )?(?:been )?(?:processed|final(?:ized)?|paid)\b/i;
/** A sentence or a list of choices about the year, not a deduction. */
const YEARLY_CHOICE = /\b(?:elections|for the (?:plan )?year|per (?:calendar |plan )?year)\b/i;
const NO_SALARY = "It depends on your salary, which we couldn’t work out.";

export function readPaystub(lines: Line[]): Reading {
  // One that was cancelled or replaced says nothing about what they're paid.
  if (
    lines.some((l) =>
      /(?<!\b(?:becomes?|is|are) )\bvoid(?:ed)?\b(?! (?:after|if|unless))|\breversal\b|\bcorrected\b/i.test(
        l.text,
      ),
    )
  )
    return unusable("It looks cancelled or corrected.");
  const rows = rowsOf(lines);
  const dates = datesOf(lines);
  const paychecks = paychecksAYear(lines, dates);
  const findings: Finding[] = [];
  const doubt = (id: Id, why: string) => findings.push({ id, why });
  /** The value may still be right, so it's offered with the reason. */
  const check = (id: Id, why: string, line?: string) =>
    findings.push({ id, check: why, ...(line && { line: excerpt(line) }) });

  // Salary, as printed or from one paycheck.
  const printed = lines.flatMap(({ text }) => {
    const label = PRINTED.exec(text);
    if (!label) return [];
    const rest = text.slice(label.index + label[0].length);
    const cell = cellsOf({ text: rest }).find((c) => c.amount != null);
    // "Annual pay limit for 401(k)" is a limit. Only words we know can come between.
    if (!cell?.amount || !isOnly(rest.slice(0, cell.left), BEFORE_AMOUNT)) return [];
    return [{ yearly: cell.amount, words: excerpt(text.replaceAll("\t", " "), label.index) }];
  });
  for (const { text } of lines) {
    const said = text.match(SAID_YEARLY);
    if (said?.[1] && !printed.length)
      printed.push({
        yearly: Number(said[1].replaceAll(",", "")),
        words: excerpt(text.replaceAll("\t", " "), said.index),
      });
  }
  const regular = rows.filter((r) => r.from === "person" && isRegular(r) && isPaid(r));
  const base = [
    ...regular,
    ...rows.filter((r) => isLeave(r) && r.table === regular[0]?.table && isPaid(r)),
  ];
  const isBaseSure = base.length > 0 && base.every((r) => r.isSure);
  const perPaycheck = isBaseSure ? sum(base, "current") : 0;
  const hours = sum(base, "hours");
  const all: Dates = Object.assign({}, ...dates);
  const whole = lines.map((l) => l.text).join("\n");
  // One paycheck stands for the year only when it's shown to be a full one: by its hours, or by the year so far being
  // several just like it. A first, last or short paycheck fits neither.
  const soFar = perPaycheck ? sum(base, "ytd") / perPaycheck : 0;
  const isRepeated = isRepeating(soFar);
  const isShort =
    /unpaid|without pay|\blwop\b|partial|pro-?rat|final (?:pay|check)|terminat|first (?:pay|check)|severance|separation|furlough|leave of absence|sabbatical|on leave|\b(?:rate|salary)\b[^\t\n]{0,30}\b(?:ends?|until|through|effective)\b|\braise\b|\bmerit\b|(?:rate|pay|salary) (?:change|increase)|new (?:rate|salary|pay)\b/i.test(
      whole,
    );
  const isWhole =
    !!paychecks &&
    !isShort &&
    (hours ? isFullPeriod(hours, paychecks, all) : isRepeated || saysFull(lines));
  // Paid by the hour, with nothing to show the hours are always the same.
  const isHourly =
    regular.some((r) => r.amounts.rate != null && r.amounts.rate < 500) &&
    (!isRepeated ||
      rows.some(
        (r) => isPaid(r) && /\b(?:overtime|o\/?t|shift|differential|double ?time)\b/i.test(r.label),
      ));
  const isPartSchedule =
    /\bfte\b(?<!\b1\.0+ fte)(?!\W+1\.0+\b)|full[- ]time[- ]equivalent|part[- ]time/i.test(whole);
  // Full hours leave no room for pay in place of salary. Without them, every other line has to be one we know.
  const isKnownPay = (r: Row) =>
    r.table !== regular[0]?.table ||
    !isPaid(r) ||
    base.includes(r) ||
    isExtra(r) ||
    // Disability is a small deduction, or pay in place of salary.
    (NOT_EARNED.test(r.label) &&
      !(/\bdisab|\b[sl]td\b/i.test(r.label) && (r.amounts.current ?? 0) > perPaycheck * 0.05)) ||
    !!stateTaxed(r.label);
  const isAllKnown =
    hours > 0 ||
    // Nothing but salary makes up the whole of this paycheck.
    rows.some(
      (r) =>
        /^(?:total )?gross(?: (?:pay|earnings|wages))?\W*$|^total (?:earnings|pay)\W*$/i.test(
          r.label,
        ) &&
        r.isSure &&
        Math.abs((r.amounts.current ?? 0) - perPaycheck) < 0.01,
    ) ||
    rows.every(isKnownPay);
  // Cents on a paycheck are rounded, so a year of them can be a few cents out.
  const aYear =
    paychecks && perPaycheck && regular.length === 1 && !hasOddYear(whole)
      ? Math.round(perPaycheck * paychecks)
      : null;
  // With no hours and no year so far, nothing says it's a short one either.
  const mayBeWhole =
    isWhole || (!isShort && !saysNotFull(lines) && !hours && !soFar && !!all.start && !!all.end);
  const worked = mayBeWhole ? aYear : null;
  // Beside a printed salary, any paycheck that doesn't come to it is a reason to ask, even a short one.
  const paidYearly =
    perPaycheck && !hasOddYear(whole)
      ? (paychecks ? [paychecks] : [12, 24, 26, 52]).map((n) => perPaycheck * n)
      : [];
  const saysTwo =
    paidYearly.length > 0 &&
    printed.some((p) => paidYearly.every((n) => Math.abs(n - p.yearly) > p.yearly * 0.01));
  for (const p of printed)
    findings.push({
      id: "salary",
      value: dollars(p.yearly),
      answers: { salary: p.yearly },
      words: p.words,
    });
  if (printed.length && isPartSchedule)
    doubt("salary", "It may be for a full-time schedule, not what you’re paid.");
  if (saysTwo) doubt("salary", "The yearly salary and this paycheck don’t agree.");
  else if (!printed.length && base.length) {
    if (worked && isHourly)
      doubt("salary", "It’s paid by the hour, and we don’t know how many hours.");
    else if (worked) {
      const other = isAllKnown ? undefined : rows.find((r) => !isKnownPay(r));
      // More regular pay under another name.
      if (other && /\b(?:regular|salary|base)\b/i.test(other.label))
        doubt("salary", "It shows more than one line of regular pay.");
      // Pay in place of salary means this paycheck's salary isn't a whole one.
      else if (
        !isAllKnown &&
        (!isWhole || rows.some((r) => !isKnownPay(r) && IN_PLACE.test(r.label)))
      )
        doubt("salary", "It shows a kind of pay we don’t know.");
      if (!isAllKnown) check("salary", "It shows a kind of pay we don’t know.", other?.words);
      else if (!isWhole)
        check("salary", "We can’t tell that this paycheck covers a full pay period.");
      findings.push({
        id: "salary",
        value: dollars(worked),
        answers: { salary: worked },
        words: join(base),
        how: `${cents(perPaycheck)} × ${paychecks} paychecks a year`,
      });
    } else if (!isBaseSure) doubt("salary", UNSURE_COLUMN);
    else if (regular.length > 1) doubt("salary", "It shows more than one line of regular pay.");
    else if (!paychecks) doubt("salary", HOW_OFTEN_UNKNOWN);
    else doubt("salary", "We can’t tell that this paycheck covers a full pay period.");
  }

  // State, from a line that says so or from state tax.
  const taxed = new Map<string, string>();
  for (const { text } of lines) {
    const code = text.match(new RegExp(`\\b(?:work|tax) state\\s*:?\\s*(${CODE})\\b`, "i"))?.[1];
    if (code) taxed.set(code.toUpperCase(), excerpt(text.replaceAll("\t", " ")));
  }
  const codes = taxed.size;
  // Where they work, when it says. A tax line that names another state is a reason to ask.
  for (const { text } of lines) {
    const place = text.match(
      /(?:^|\t)\s*(?:(?:work|job|primary) (?:location|site)|location|taxable state|works in)\s*(?::|\t|\.{3,})\s*(.+)/i,
    )?.[1];
    for (const state of place ? statesIn(`, ${place}`) : [])
      if (!taxed.has(state)) taxed.set(state, excerpt(text.replaceAll("\t", " ")));
  }
  if (!codes)
    for (const r of rows) {
      const state = r.from === "employer" || !isPaid(r) ? null : stateTaxed(r.label);
      if (state && !taxed.has(state)) taxed.set(state, r.words);
    }
  if (taxed.size > 1) doubt("state", "It shows more than one state.");
  else
    for (const [state, words] of taxed)
      findings.push({ id: "state", value: STATES[state] ?? state, answers: { state }, words });

  // Savings, using the app's own paystub math for what the person chose.
  const mine = rows.filter(
    (r) =>
      r.from !== "employer" &&
      !YEARLY_CHOICE.test(r.words) &&
      // A sentence about it, not a deduction.
      !/\b(?:are|is|will)\b.*\.$/i.test(r.words) &&
      !/loan|total|limit|balance|vested|\belection\b|\byou (?:chose|elected|will|can|may)\b/i.test(
        r.label,
      ),
  );
  const in401k = mine.filter((r) => K401.test(r.label));
  const mega = in401k.filter((r) => AFTER_TAX.test(r.label));
  const roth = in401k.filter((r) => !mega.includes(r) && /roth/i.test(r.label));
  const traditional = in401k.filter((r) => !mega.includes(r) && !roth.includes(r));
  const hsa = mine.filter((r) => /\bhsa\b|health savings/i.test(r.label));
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
    // A share of pay is certain only when all the pay is salary. Overtime, tips and back pay often count too.
    const hasOther = rows.some(
      (r) =>
        isPaid(r) &&
        r.from !== "employer" &&
        !base.includes(r) &&
        !NOT_EARNED.test(r.label) &&
        !stateTaxed(r.label),
    );
    const percent = said ?? share;
    if (both.some((r) => !r.from)) doubt("k401", NOT_SURE_WHOSE);
    else if (!both.every(isUsual)) doubt("k401", UNUSUAL);
    else if (both.length > 1) doubt("k401", "It shows more than one 401(k) line.");
    else if (both.some((r) => !r.isSure) && said == null) doubt("k401", UNSURE_COLUMN);
    else if (said == null && hasOther)
      doubt("k401", "This paycheck has pay besides salary, so the share isn’t clear.");
    else if (said == null && !perPaycheck) doubt("k401", NO_SALARY);
    else if (percent == null)
      doubt(
        "k401",
        "The yearly limit may be reached, so this paycheck doesn’t show your usual amount.",
      );
    else if (said != null && share != null && !hasOther && Math.abs(said - share) > 0.6)
      doubt("k401", "The percent and the amount don’t agree.");
    else {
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
  }
  const saidForHsa = lines
    .filter(({ text }) => YEARLY_CHOICE.test(text) && /\bhsa\b|health savings/i.test(text))
    .flatMap(({ text }) => [...text.matchAll(/\$ ?(\d[\d,]*(?:\.\d\d)?)/g)])
    .map(([, n = ""]) => Number(n.replaceAll(",", "")));
  const yearly = (id: "afterTax" | "hsa", some: Row[], isKnown: boolean) => {
    const now = paid(some);
    if (!now.length) return;
    const amount = sum(now, "current");
    if (now.some((r) => !r.isSure)) doubt(id, UNSURE_COLUMN);
    else if (now.some((r) => !r.from)) doubt(id, NOT_SURE_WHOSE);
    else if (!now.every(isUsual)) doubt(id, UNUSUAL);
    else if (now.length > 1) doubt(id, "It shows more than one line for this.");
    else if (hasOddYear(whole)) doubt(id, HOW_OFTEN_UNKNOWN);
    else if (!paychecks) doubt(id, HOW_OFTEN_UNKNOWN);
    else if (!isKnown)
      doubt(
        id,
        "The yearly limit may be reached, so this paycheck doesn’t show your usual amount.",
      );
    else {
      const total = Math.round(amount * paychecks);
      // What they chose for the year, when it says, has to come to the same.
      if (id === "hsa" && saidForHsa.some((n) => Math.abs(n - total) > 1)) {
        doubt(id, "It gives a different amount for the year.");
        return;
      }
      // And as many as there have been of salary, when we know. One that began later may not be settled yet.
      const times = sum(now, "ytd") / amount;
      // More than once, but not the same each time. One paycheck so far is the year's first, or the only one.
      if (times > 1.03 && !isRepeating(times)) {
        doubt(id, UNUSUAL);
        return;
      }
      if (!isRepeating(times) || (isRepeated && Math.abs(times - soFar) > 0.1))
        check(id, "The year so far doesn’t show the same amount each paycheck.");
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
    // A state has its own status, which can differ.
    if (at < 0 || /\b(?:state|local|city)\s*$/i.test(text.slice(0, at))) continue;
    const status = statusIn(text.slice(at));
    if (status === null) {
      doubt("filing", "It lists more than one, and we can’t tell which is marked.");
      continue;
    }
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
  if (hasOtherMoney(whole))
    for (const id of ["salary", "afterTax", "hsa"] as const)
      if (findings.some((f) => f.id === id)) doubt(id, NOT_US);
  if (isForeignStub(lines.map((l) => l.text)))
    for (const id of ["salary", "k401", "afterTax", "hsa"] as const)
      if (id === "salary" || findings.some((f) => f.id === id)) doubt(id, NOT_US);
  const preview = lines.find((l) => NOT_PAID_YET.test(l.text));
  if (preview)
    for (const id of new Set(findings.filter(isFound).map((f) => f.id)))
      check(id, "This paycheck may not be final.", preview.text.replaceAll("\t", " "));
  return settle(findings, ["salary", "state"]);
}

const STATUS = /single(?: or married.*)?|married[^\t;[\]()☐☑☒]*|head of household/i;
const BOX = /\[ ?[x✓✔]? ?\]|\( ?[x✓✔]? ?\)|[☐☑☒]/gi;
/** The one status given, or the one marked in a list. Null when there are several and no one is clearly marked. */
function statusIn(text: string): string | null | undefined {
  const boxes = [...text.matchAll(BOX)];
  const first = text.match(STATUS);
  if (!boxes.length) {
    const others = text.replace(first?.[0] ?? "", "");
    return first && STATUS.test(others) ? null : first?.[0];
  }
  // A box can come before its words or after them. Only before is clear.
  if (!first || (boxes[0]?.index ?? 0) > (first.index ?? 0)) return null;
  const marked = boxes.flatMap((box, i) =>
    /[x✓✔☑☒]/i.test(box[0])
      ? [text.slice(box.index + box[0].length, boxes[i + 1]?.index).match(STATUS)?.[0]]
      : [],
  );
  return marked.length === 1 ? (marked[0] ?? null) : null;
}

const TAX = /\b(?:state|income|withh\w*|w\/?h|tax|sit|pit|sdi|sui|vdi|pfl|fli|pfml|disability)\b/i;
const NAMED = Object.entries(STATES).map(([code, name]) => ({
  code,
  name: new RegExp(`^${name}\\b`, "i"),
  // Capitals only, since "in", "or" and "me" are words too.
  first: new RegExp(`^${code}\\b`),
  last: new RegExp(`[-: (]${code}\\)?$|^state (?:income )?tax\\W+${name}$`),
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
        home: null,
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
