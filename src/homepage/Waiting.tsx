import type { RefObject } from "react";

/** Stands in for a group of questions that hasn't loaded yet, or couldn't. */
export function Waiting(props: {
  hasFailed: boolean;
  heading: RefObject<HTMLHeadingElement | null>;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { hasFailed, heading } = props;
  return (
    <section className="editor editor-waiting" aria-labelledby="editor-title">
      <h2 id="editor-title" ref={heading} tabIndex={-1}>
        {hasFailed ? "That didn’t load" : "One moment…"}
      </h2>
      <p className="home-quiet" role="status">
        {hasFailed && "Check your connection and try again."}
      </p>
      <div className="editor-actions">
        {hasFailed && (
          <button
            type="button"
            className="home-main"
            onClick={() => {
              // This button goes while it tries, so focus waits on the heading, which stays.
              heading.current?.focus({ preventScroll: true });
              props.onRetry();
            }}
          >
            Try again
          </button>
        )}
        <button type="button" className="home-link" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </section>
  );
}
