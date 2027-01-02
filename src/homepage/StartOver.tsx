/**
 * Clears everything at once, with a way back instead of a warning. It sits just below their answers, or beside the title
 * on phones.
 */
export function StartOver(props: { onStartOver: () => void; onUndo: (() => void) | undefined }) {
  const { onStartOver, onUndo } = props;
  return (
    <div className="start-over">
      {onUndo && <p>Your numbers are cleared.</p>}
      <button type="button" className="home-link" onClick={onUndo ?? onStartOver}>
        {onUndo ? "Undo" : "Start over"}
      </button>
    </div>
  );
}
