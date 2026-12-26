/**
 * Clears everything at once, with a way back instead of a warning. It sits just below their answers, or beside the title
 * on phones.
 */
export function StartOver(props: { onStartOver: () => void; undo: (() => void) | null }) {
  const { onStartOver, undo } = props;
  return (
    <div className="start-over">
      {undo && <p tabIndex={-1}>Your numbers are cleared.</p>}
      <button
        type="button"
        className="home-link"
        // Leaving a half-typed salary would save it, and end the undo before the press counts.
        onMouseDown={(e) => undo && e.preventDefault()}
        onClick={undo ?? onStartOver}
      >
        {undo ? "Undo" : "Start over"}
      </button>
    </div>
  );
}
