import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import type { PartId } from "../flow/flow";
import { MoneyFlow } from "../flow/MoneyFlow";
import { sampleJob, samplePerson } from "../flow/sample";
import { fromPay } from "../math/fromPay";
import { type Clearing, SavedData, SaveProblem } from "../SavedData";
import { usePay } from "../storage/usePay";
import "../styles/home.css";
import { AddPay } from "./AddPay";
import { type Form, has, PIECES, type StateAnswers } from "./answers";
import { DatesAndMoves, DatesRows, MovesAfter } from "./DatesAndMoves";
import { DatesEditor } from "./DatesEditor";
import { type DatesForm, formFor, isNew } from "./dates";
import { type About, Editor, finishTyping } from "./Editor";
import { Questions } from "./Fields";
import { useAnswers } from "./useAnswers";
import { answerText, BEHIND, NAMES, PART_OF } from "./words";

/** Wide enough for the questions beside the flow. The same width is in home.css. */
const wide = matchMedia("(min-width: 65em)");
const useIsWide = () =>
  useSyncExternalStore(
    (changed) => {
      wide.addEventListener("change", changed);
      return () => wide.removeEventListener("change", changed);
    },
    () => wide.matches,
  );

/** What's being changed, and where they came from, so focus can go back there. */
type Open = {
  form: Form | null;
  /** Set instead of `form` for dates and moves, which have their own questions. */
  dates?: DatesForm;
  part: PartId | null;
  isAdding: boolean;
  from: string;
};

const LISTED: Form[] = [
  "bonus",
  "stock",
  "prices",
  "sales",
  "signOn",
  "k401",
  "hsa",
  "spending",
  "filing",
  "age",
];

export function Home() {
  const { record } = usePay();
  const [job] = record.jobs;
  const [byState, setByState] = useState<StateAnswers>({});
  const asking = useAnswers(byState, setByState);
  const answers = asking.saved;
  const isWide = useIsWide();
  /** The sample stays until both are answered. */
  const isOwn = answers.salary != null && answers.state != null;
  const isReady = useMemo(
    () => isOwn && job != null && fromPay(record.person, job).ok,
    [isOwn, job, record],
  );

  const [open, setOpen] = useState<Open | null>(null);
  /** The first two questions stay put until they move on to something else. */
  const [movedOn, setMovedOn] = useState(isOwn);
  const [wasSample, setWasSample] = useState(!isOwn);
  const [clearing, setClearing] = useState<Clearing>("idle");
  const [about, setAbout] = useState<About | null>(null);
  const [hadJob, setHadJob] = useState(job != null);
  /** A new number starts the first questions over, with nothing left in them. */
  const [visit, setVisit] = useState(0);
  if (hadJob !== (job != null)) {
    setHadJob(job != null);
    if (!job) {
      // Cleared, here or in another tab. Nothing they typed stays behind, saved or not.
      setByState({});
      setVisit(visit + 1);
    }
  }
  if (!isOwn && (open || movedOn || !wasSample)) {
    setOpen(null);
    setMovedOn(false);
    setWasSample(true);
  }

  const editor = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const last = useRef<Open | null>(null);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = open;
    if (open && open !== before) {
      const field = editor.current?.querySelector<HTMLInputElement>(
        "[data-first], input[type=text]",
      );
      // On phones, only bring up the keyboard when there's something new to type.
      const first = open.isAdding || wide.matches ? field : null;
      (first ?? heading.current)?.focus({ preventScroll: true });
      first?.select?.();
    } else if (!open && before) {
      const places = [before.from, `[data-edit="${before.form}"]`, "[data-edit]", ".basics input"];
      for (const place of places) {
        const element = document.querySelector<HTMLElement>(place);
        if (!element) continue;
        element.focus({ preventScroll: true });
        break;
      }
    }
  }, [open]);

  // On phones the questions cover the bottom of the screen. Keep what they change above them, and scroll anything
  // Tab reaches out from behind them. The panel grows when its explanation, a hint or an error appears.
  useLayoutEffect(() => {
    const panel = editor.current?.querySelector(".editor");
    if (!open || isWide || !panel) return;
    const uncover = (reached: Element) => {
      const { top, bottom } = reached.getBoundingClientRect();
      const room = panel.getBoundingClientRect().top - FOCUS_OUTLINE;
      if (bottom > room) scrollBy({ top: bottom - room, behavior: "instant" });
      else if (top < 0) scrollBy({ top: top - FOCUS_OUTLINE, behavior: "instant" });
    };
    /** What Tab reached outside the questions, if it has left them. */
    const outside = () => {
      const at = document.activeElement;
      return at && at !== document.body && !panel.contains(at) ? at : null;
    };
    // A tap also focuses what it lands on. Moving that before the finger lifts would lose the tap.
    const isTabbed = (reached: Element) => reached.matches(":focus-visible");
    const observer = new ResizeObserver(() => {
      const reached = outside();
      if (reached) isTabbed(reached) && uncover(reached);
      else keepInView(panel.getBoundingClientRect().height, !open.isAdding);
    });
    observer.observe(panel, { box: "border-box" });
    const onFocus = () => {
      const reached = outside();
      if (reached && isTabbed(reached)) uncover(reached);
    };
    document.addEventListener("focusin", onFocus);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", onFocus);
    };
  }, [open, isWide]);

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      flushSync(finishTyping);
      setOpen(null);
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);

  const show = (next: Open) => {
    setMovedOn(true);
    setClearing("idle");
    setOpen(next);
  };
  const edit = (form: Form, from: string) => {
    const isAdding = PIECES.some((p) => p === form) && !has(form, answers);
    show({ form, part: PART_OF[form], isAdding, from });
  };
  const openDates = (dates: DatesForm, from: string, part: PartId | null = null) =>
    show({ form: null, dates, part, isAdding: isNew(record, dates), from });
  const add = (form: Form) => edit(form, `[data-add="${form}"]`);

  const asksBasics = !movedOn || !isReady;
  const basics = asksBasics && !open && (
    <form
      key={`basics ${visit}`}
      className="basics"
      noValidate
      onSubmit={(e) => e.preventDefault()}
    >
      <Questions form="basics" asking={asking} />
    </form>
  );
  const listed = !asksBasics && (
    <section key="answers" className="answers">
      <h2>Your pay</h2>
      <ul>
        {(["salary", "state", ...LISTED.filter((f) => has(f, answers))] as Form[]).map((form) => (
          <li key={form}>
            <button
              type="button"
              data-edit={form}
              onClick={() => edit(form, `.answers [data-edit="${form}"]`)}
            >
              <span>{NAMES[form].name}</span> <b>{answerText(form, answers)}</b>
            </button>
          </li>
        ))}
        <DatesRows record={record} onOpen={openDates} />
      </ul>
    </section>
  );
  const dates = isReady && <DatesAndMoves key="dates" record={record} onOpen={openDates} />;
  const adds = isReady && <AddPay key="adds" answers={answers} onAdd={add} />;
  const foot = (
    <footer key="foot" className="home-foot">
      <p>These are estimates, not advice.</p>
      <SavedData step={clearing} setStep={setClearing} />
    </footer>
  );
  const panel = open && (
    <div key="editor" ref={editor}>
      {open.dates ? (
        <DatesEditor
          key={open.from}
          form={open.dates}
          about={open.part && about}
          heading={heading}
          onClose={() => setOpen(null)}
        />
      ) : (
        <Editor
          key={`${open.form} ${open.part}`}
          form={open.form}
          isAdding={open.isAdding}
          about={about}
          heading={heading}
          byState={byState}
          setByState={setByState}
          onAdd={(form) => edit(form, "[data-add]")}
          after={open.form === "state" && <MovesAfter record={record} onOpen={openDates} />}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );

  return (
    <main className="home" data-own={isOwn || undefined} data-editing={!!open || undefined}>
      <header>
        <h1>See where your pay goes</h1>
        <p className="home-quiet home-intro">
          Follow every dollar of a job you have or one you’re considering.
        </p>
        <SaveProblem />
      </header>
      <div className="home-layout">
        {/* The reading order matches what's on screen at each size, and the flow never moves in the page. */}
        <div className="home-side">
          {isWide ? (panel ?? [basics, listed, adds, foot]) : [basics, adds, panel]}
        </div>
        <div className="home-result" data-arrived={(isOwn && wasSample) || undefined}>
          {isOwn && job ? (
            <MoneyFlow
              person={record.person}
              job={job}
              edit={{
                part: open?.part ?? null,
                onPart: (part) =>
                  part === "earlierJob"
                    ? openDates({ kind: "earlier" }, `[data-part="${part}"]`, part)
                    : part
                      ? show({
                          form: BEHIND[part],
                          part,
                          isAdding: false,
                          from: `[data-part="${part}"]`,
                        })
                      : setOpen(null),
                onTopic: (topic) => {
                  const from = `[data-topic="${topic}"]`;
                  if (topic === "move" || topic === "earlier")
                    openDates(formFor(topic, record), from);
                  else edit(topic, from);
                },
                onAbout: setAbout,
              }}
            />
          ) : (
            <MoneyFlow person={samplePerson} job={sampleJob} />
          )}
          {isWide && dates}
        </div>
        {!isWide && (
          <div className="home-after">
            {listed}
            {dates}
            {foot}
          </div>
        )}
      </div>
      <p className="visually-hidden" role="status">
        {isReady && wasSample && "The sample is gone. These are your numbers."}
      </p>
    </main>
  );
}

const FOCUS_OUTLINE = 8;

/** On phones the questions cover the bottom of the screen, so move what they change above them. */
function keepInView(covered: number, isPart: boolean) {
  const part = isPart && document.querySelector('[data-part][aria-pressed="true"]');
  const shown = part || document.querySelector(".money-flow-picture");
  if (!shown) return;
  const { top, height } = shown.getBoundingClientRect();
  const room = innerHeight - covered;
  const by = part ? Math.max(top + Math.min(height, 80) + 16 - room, Math.min(0, top - 16)) : top;
  const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (Math.abs(by) > 1) scrollBy({ top: by, behavior: isCalm ? "auto" : "smooth" });
}
