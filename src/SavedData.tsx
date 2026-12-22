import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import type { Problem } from "./storage/payStore";
import { payStore, usePay } from "./storage/usePay";
import "./styles/saved-data.css";

const PROBLEMS: Record<Problem, string> = {
  unavailable:
    "This browser isn’t letting us save. Anything you enter will be gone when you close or refresh this page.",
  full: "This browser is out of space, so your latest changes aren’t saved.",
  damaged:
    "We couldn’t read the data saved in this browser, so we left it as it was. New changes won’t be saved until you clear it.",
  newer:
    "Your saved data needs a newer version of this page. Refresh to load it. Changes you make before then won’t be saved.",
};

/** Says so when saving isn't working. It goes near the top, where they'll see it before typing much. */
export function SaveProblem() {
  const { problem } = usePay();
  return (
    problem && (
      <p className="save-problem" role="alert">
        {PROBLEMS[problem]}
      </p>
    )
  );
}

/** How far they are in clearing their data. */
export type Clearing = "idle" | "asking" | "cleared";

/** Says where their data is, and lets them clear it. The page keeps the step, since this moves as the screen turns. */
export function SavedData(props: { step: Clearing; setStep: (step: Clearing) => void }) {
  const { step, setStep } = props;
  const { hasData, problem } = usePay();
  const clearButton = useRef<HTMLButtonElement>(null);
  const question = useRef<HTMLParagraphElement>(null);
  const done = useRef<HTMLParagraphElement>(null);

  // The button they pressed is gone, so move keyboard and screen reader focus to what replaced it.
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    if (step === "asking") question.current?.focus();
    if (step === "cleared") done.current?.focus();
  }, [step]);

  // Another tab cleared it while we were asking.
  useEffect(() => {
    if (!hasData && step === "asking") setStep("idle");
  }, [hasData, step, setStep]);

  return (
    <section className="saved-data" aria-label="Your saved data">
      {!hasData && !problem && step !== "cleared" && <p>Your numbers stay in this browser.</p>}
      {hasData && !problem && (
        <p>Saved only in this browser, which may delete it if you don’t visit for a while.</p>
      )}
      {hasData && step !== "asking" && (
        <button
          type="button"
          className="home-link"
          ref={clearButton}
          onClick={() => setStep("asking")}
        >
          Clear my data
        </button>
      )}
      {hasData && step === "asking" && (
        <>
          <p ref={question} tabIndex={-1}>
            Clear everything you entered? This can’t be undone.
          </p>
          <div className="saved-data-choices">
            <button
              type="button"
              onClick={() => {
                payStore.clear();
                setStep("cleared");
              }}
            >
              Yes, clear it
            </button>
            <button
              type="button"
              onClick={() => {
                flushSync(() => setStep("idle"));
                clearButton.current?.focus();
              }}
            >
              Keep it
            </button>
          </div>
        </>
      )}
      {!hasData && step === "cleared" && (
        <p ref={done} tabIndex={-1}>
          Your data is cleared.
        </p>
      )}
    </section>
  );
}
