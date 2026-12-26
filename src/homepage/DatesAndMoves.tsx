import { dateText, dollars, stateName } from "../flow/words";
import type { PayRecord, Place } from "../model/pay";
import "../styles/dates.css";
import { type DatesForm, readDates } from "./dates";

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
export function DatesRows({ record, onOpen }: Props) {
  const { start, earlier } = readDates(record);
  const rows: Row[] = [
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
  return <Rows rows={rows} onOpen={onOpen} />;
}

/** Offers what they haven't added. It sits below the picture, since most people don't need it. */
export function DatesAndMoves({ record, onOpen }: Props) {
  const { start, moves, earlier } = readDates(record);
  const offers: [string, DatesForm][] = [
    ...(start ? [] : [["Start date", { kind: "start" }] as [string, DatesForm]]),
    [moves.length ? "Another move" : "A move to another state", { kind: "move", move: null }],
    ...(earlier ? [] : [["Pay from an earlier job", { kind: "earlier" }] as [string, DatesForm]]),
  ];
  return (
    <section className="add-pay dates-and-moves">
      <h2>Starting or moving partway through a year?</h2>
      <div>
        {offers.map(([name, form]) => (
          <button
            key={form.kind}
            type="button"
            data-dates-add={form.kind}
            onClick={() => onOpen(form, `[data-dates-add="${form.kind}"]`)}
          >
            {name}
          </button>
        ))}
      </div>
    </section>
  );
}

/** Any moves after the first state, and a way to add one, below the question about that state. */
export function MovesAfter({ record, onOpen }: Props) {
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
          <button type="button" onClick={() => onOpen({ kind: "move", move: null }, back)}>
            {rows.length ? "Another move" : "A move to another state"}
          </button>
        </div>
      </div>
    </>
  );
}
