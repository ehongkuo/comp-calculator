import { addMonths, isoDate, utcDate } from "../math/util";
import type { IsoDate, Job } from "../model/pay";
import type { Year } from "./flow";
import { movesIn } from "./moves";
import { dateText } from "./words";

const dayBefore = (date: IsoDate) => {
  const day = utcDate(date);
  day.setUTCDate(day.getUTCDate() - 1);
  return isoDate(day);
};

type Props = {
  job: Job;
  year: Year;
  number: number;
  /** The last year with stock from their grant, when the years go on without it. */
  grantEnds: number | null;
};

/** The real dates a year covers and any move in it, once there's a start date, and when the stock grant ends. */
export function YearDates({ job, year, number, grantEnds }: Props) {
  const says = [
    ...datesIn(job, year, number),
    ...(grantEnds ? [`Your stock grant ends after year ${grantEnds}.`] : []),
  ];
  return says.length > 0 && <p className="money-flow-quiet year-dates">{says.join(" ")}</p>;
}

function datesIn(job: Job, year: Year, number: number): string[] {
  const start = job.start?.value;
  if (!start) return [];
  const [from, to] = year.isCalendar
    ? [start, `${year.taxYear}-12-31`]
    : [addMonths(start, 12 * (number - 1)), dayBefore(addMonths(start, 12 * number))];
  const moves = movesIn(job)
    .filter(({ date }) => date >= from && date <= to)
    .map(({ name, date }) => `${name} on ${dateText(date)}`);
  const covers = year.isCalendar
    ? `January to December ${year.taxYear}: your earlier job, then this one from ${dateText(from)}.`
    : `${dateText(from)} to ${dateText(to)}.`;
  return moves.length
    ? [covers, `You move to ${new Intl.ListFormat("en-US").format(moves)}.`]
    : [covers];
}
