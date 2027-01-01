import { isEarlier } from "../flow/words";
import { homeElsewhere } from "../math/fromPay";
import type { IsoDate, Job, PayRecord } from "../model/pay";

/** The same day a year before. February 29 becomes the 28th. Dating a place this way puts them there on January 1. */
export const yearBefore = (date: IsoDate) =>
  `${Number(date.slice(0, 4)) - 1}${date.slice(4).replace("-02-29", "-02-28")}`;

/**
 * The job's places, with the earlier job's state written down. Until then it's the one this job starts in, so changing
 * that one has to do this first or the earlier job would move too. We don't ask where they lived then, so a home in another
 * state stays behind, and that they lived where they worked is a guess the page shows. They did say they don't live in New
 * York City, so its tax isn't added.
 */
export function placesWithEarlierJob({ person }: PayRecord, job: Job): Job["places"] {
  const [home] = job.places;
  if (!person.earnedElsewhere || !job.start || !home || job.places.some((p) => isEarlier(job, p)))
    return job.places;
  const start = { ...job.start, value: yearBefore(job.start.value) };
  const isElsewhere = home.state.value === "NY" && homeElsewhere(home);
  const city = isElsewhere ? { value: false, source: "typed" as const } : home.livesInNewYorkCity;
  return [...job.places, { ...home, home: null, livesInNewYorkCity: city, start }];
}
