import { homeElsewhere } from "../math/fromPay";
import type { IsoDate, Job, Place } from "../model/pay";
import { stateName } from "./words";

const isInCity = (p: Place) => p.state.value === "NY" && (p.livesInNewYorkCity?.value ?? true);

/** Every move after the job starts, in order. One to where they already are isn't a move. */
export function movesIn({ places, start }: Job): { place: Place; name: string; date: IsoDate }[] {
  const [home, ...others] = places;
  if (!home) return [];
  let at = home;
  return others
    .flatMap((place) => (place.start ? [{ place, date: place.start.value }] : []))
    .filter(({ date }) => !start || date > start.value)
    .sort((a, b) => a.date.localeCompare(b.date))
    .flatMap(({ place, date }) => {
      const before = at;
      at = place;
      const isSameState =
        place.state.value === before.state.value &&
        homeElsewhere(place)?.state.value === homeElsewhere(before)?.state.value;
      if (!isSameState || place.taxRatePercent?.value !== before.taxRatePercent?.value)
        return [{ place, name: stateName(place.state.value), date }];
      if (isInCity(place) === isInCity(before)) return [];
      const name = isInCity(place) ? "New York City" : "New York outside the city";
      return [{ place, name, date }];
    });
}
