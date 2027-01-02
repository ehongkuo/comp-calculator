import { moveRows, type Props, Rows } from "./DatesAndMoves";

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
