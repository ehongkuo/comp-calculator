import { addMonths, isoDate, utcDate } from "../math/util";
import type { IsoDate, Job } from "../model/pay";
import type { Year } from "./flow";
import { dateText, stateName } from "./words";

const dayBefore = (date: IsoDate) => {
  const day = utcDate(date);
  day.setUTCDate(day.getUTCDate() - 1);
  return isoDate(day);
};

/** The real dates a year covers, and any move in it. Nothing until they've entered a start date. */
export function YearDates({ job, year, number }: { job: Job; year: Year; number: number }) {
  const start = job.start?.value;
  if (!start) return null;
  const [from, to] = year.isCalendar
    ? [start, `${year.taxYear}-12-31`]
    : [addMonths(start, 12 * (number - 1)), dayBefore(addMonths(start, 12 * number))];
  const moves = job.places.flatMap((p) =>
    p.start && p.start.value > start && p.start.value >= from && p.start.value <= to
      ? [`${stateName(p.state.value)} on ${dateText(p.start.value)}`]
      : [],
  );
  const covers = year.isCalendar
    ? `January to December ${year.taxYear}: your earlier job, then this one from ${dateText(from)}.`
    : `${dateText(from)} to ${dateText(to)}.`;
  return (
    <p className="money-flow-quiet year-dates">
      {covers}
      {moves.length > 0 && ` You move to ${new Intl.ListFormat("en-US").format(moves)}.`}
    </p>
  );
}
