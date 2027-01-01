import { dateText, dollars, stateName } from "../flow/words";
import type { PayRecord, Place } from "../model/pay";
import "../styles/dates.css";
import { type DatesForm, readDates } from "./readDates";

type Props = {
  record: PayRecord;
  /** `from` finds the button again, so focus can go back to it. */
  onOpen: (form: DatesForm, from: string) => void;
};
type Row = { name: string; value: string; from: string; form: DatesForm };

const placeName = (p: Place) =>
  p.livesInNewYorkCity?.value ? "New York City" : stateName(p.state.value);
const moveRows = (record: PayRecord): Row[] =>
  readDates(record).moves.map((move, i) => ({
    name: "Move",
    value: `${placeName(move)}${move.start ? `, ${dateText(move.start.value)}` : ""}`,
    from: `move-${i}`,
    form: { kind: "move", move },
  }));

/** `back` is where focus goes afterwards, when the row itself won't be there. */
function Rows({ rows, onOpen, back }: { rows: Row[]; onOpen: Props["onOpen"]; back?: string }) {
  return rows.map(({ name, value, from, form }) => (
    <li key={from}>
      <button
        type="button"
        data-dates={from}
        onClick={() => onOpen(form, back ?? `[data-dates="${from}"]`)}
      >
        <span>{name}</span> <b>{value}</b>
      </button>
    </li>
  ));
}

/** What they've said, as rows for the list of answers. */
export const DatesRows = ({ record, onOpen }: Props) => (
  <Rows rows={datesRows(record)} onOpen={onOpen} />
);
export function datesRows(record: PayRecord): Row[] {
  const { start, earlier } = readDates(record);
  return [
    ...(start
      ? [
          {
            name: "Start date",
            value: dateText(start),
            from: "start",
            form: { kind: "start" },
          } as const,
        ]
      : []),
    ...moveRows(record),
    ...(earlier
      ? [
          {
            name: "Earlier job",
            value: `${dollars(earlier.amount)} in ${earlier.taxYear}`,
            from: "earlier",
            form: { kind: "earlier" },
          } as const,
        ]
      : []),
  ];
}

/** What they haven't said, for the list behind "More". Most people don't need any of it. */
export function offers(record: PayRecord): { name: string; form: DatesForm }[] {
  const { start, moves, earlier } = readDates(record);
  return [
    ...(start ? [] : [{ name: "Start date", form: { kind: "start" } } as const]),
    {
      name: moves.length ? "Another move" : "A move to another state",
      form: { kind: "move", move: null },
    },
    ...(earlier ? [] : [{ name: "Pay from an earlier job", form: { kind: "earlier" } } as const]),
  ];
}

/** Any moves after the first state, and ways to add one or a home somewhere else, below the question about that state. */
export function MovesAfter(
  props: Props & { /** Null once they've said. */ onHome: (() => void) | null },
) {
  const { record, onOpen, onHome } = props;
  const rows = moveRows(record);
  const back = '[data-part="state"]';
  return (
    <>
      {rows.length > 0 && (
        <section className="answers moves-after">
          <ul>
            <Rows rows={rows} onOpen={onOpen} back={back} />
          </ul>
        </section>
      )}
      <div className="add-pay">
        <div>
          {onHome && (
            <button type="button" onClick={onHome}>
              A home in another state
            </button>
          )}
          <button type="button" onClick={() => onOpen({ kind: "move", move: null }, back)}>
            {rows.length ? "Another move" : "A move to another state"}
          </button>
        </div>
      </div>
    </>
  );
}
