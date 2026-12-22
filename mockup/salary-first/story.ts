import { amounts, type Year } from "../../src/flow/flow";
import { dollars, stateName } from "../../src/flow/words";
import { needsRate, read } from "../../src/homepage/answers";
import type { PayRecord } from "../../src/model/pay";
import {
  type Changed,
  kept,
  nextThousand,
  type Story,
  type Told,
  tell,
  withState,
  yearsOf,
} from "../first-result/story";

// What the page says when a state is optional. Until there's one, every headline starts with "Before state tax".

/**
 * The math needs a state, so until they choose one it uses a state with no tax on pay and no payroll tax of its own.
 * That leaves federal income tax, Social Security and Medicare. The page never names it.
 */
export const withoutState = (record: PayRecord) => withState(record, "TX", null, null);

export type SalaryFirst = Omit<Told, "changed"> & { changed: Changed | "state" };

export function tellStateless(told: Told): Story {
  const { record, at, change, changed } = told;
  const story = tell(told);
  const isBasics = !change && (changed === "basics" || (changed === "signOn" && at > 0));
  if (isBasics) {
    const { flow } = yearsOf(record)[at] as Year;
    const isSalaryOnly = flow.parts.cashPay === flow.parts.salary;
    const home = isSalaryOnly
      ? `${dollars(amounts(flow, "month").cash)} a month`
      : `${dollars(amounts(flow, "year").cash)} a year`;
    return {
      title: `Before state tax, you take home about ${home}`,
      text: `You’d keep ${dollars(nextThousand(record, at))} of your next $1,000. Most states take more from both.`,
    };
  }
  return {
    title: `Before state tax, ${story.title[0]?.toLowerCase()}${story.title.slice(1)}`,
    text: story.text.replace("hold back less tax", "hold back less federal tax"),
  };
}

/** What choosing a state changed, compared with no state tax at all. */
export function tellState({ record, at }: Pick<Told, "record" | "at">): Story {
  const a = read(record);
  const code = a.state ?? "";
  const name = stateName(code);
  const year = yearsOf(record)[at] as Year;
  const [now, was] = [year, yearsOf(withoutState(record))[at] as Year].map((y) =>
    amounts(y.flow, "year"),
  ) as [ReturnType<typeof amounts>, ReturnType<typeof amounts>];
  const payroll = now.payroll - was.payroll;
  const parts = [
    now.state > 0 && `${dollars(now.state)} in income tax`,
    now.city > 0 && `${dollars(now.city)} in New York City tax`,
    payroll > 0 && `${dollars(payroll)} in payroll tax`,
  ].filter((p) => p !== false);
  const total = now.state + now.city + Math.max(0, payroll);
  const federal = was.federal - now.federal;
  const list = new Intl.ListFormat("en-US").format(parts);
  const isGuess =
    needsRate(code) && record.jobs[0]?.places[0]?.taxRatePercent?.source === "assumed";
  const taken = !total
    ? ["AK", "WA"].includes(code)
      ? `${name} has no income tax on pay, so nothing changes. Its small payroll contribution isn’t included.`
      : `${name} doesn’t tax pay, so nothing changes.`
    : isGuess
      ? `${name} takes about ${dollars(total)} a year, using our guess of ${a.rate}%.`
      : parts.length > 1
        ? `${name} takes ${dollars(total)} a year: ${list}.`
        : `${name} takes ${list} a year.`;
  const text =
    federal >= 100 ? `${taken} Your federal tax drops ${dollars(federal)} because of it.` : taken;
  const title = now.vesting
    ? `After state tax, you keep ${dollars(Math.round(kept(year.flow) / 100) * 100)} of your ${dollars(now.total)} a year`
    : tell({ changed: "basics", before: record, record, at, change: 0 }).title;
  return { title, text };
}
