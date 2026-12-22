import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { PartId } from "../flow/flow";
import { MoneyFlow } from "../flow/MoneyFlow";
import { sampleJob, samplePerson } from "../flow/sample";
import { fromPay } from "../math/fromPay";
import { SavedData, SaveProblem } from "../SavedData";
import { payStore, usePay } from "../storage/usePay";
import "../styles/home.css";
import { AddPay } from "./AddPay";
import { type Answers, chooseState, type Form, has, type Rates, read, write } from "./answers";
import { type About, Editor } from "./Editor";
import { Questions } from "./Fields";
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
type Open = { form: Form | null; part: PartId | null; isAdding: boolean; from: string };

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
  const answers = useMemo(() => read(record), [record]);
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
  const [about, setAbout] = useState<About | null>(null);
  const [rates, setRates] = useState<Rates>({});
  if (!isOwn && (open || movedOn || !wasSample)) {
    // Cleared here or in another tab.
    setOpen(null);
    setMovedOn(false);
    setWasSample(true);
    setRates({});
  }

  const editor = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const last = useRef<Open | null>(null);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = open;
    if (open && open !== before) {
      const field = editor.current?.querySelector<HTMLInputElement>("input[type=text]");
      // On phones, only bring up the keyboard when there's something new to type.
      const first = open.isAdding || wide.matches ? field : null;
      (first ?? heading.current)?.focus({ preventScroll: true });
      first?.select();
      if (!wide.matches) keepInView(editor.current, !open.isAdding);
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

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);

  const show = (next: Open) => {
    setMovedOn(true);
    setOpen(next);
  };
  const edit = (form: Form, from: string) => {
    const isAdding = isPiece(form) && !has(form, answers);
    show({ form, part: PART_OF[form], isAdding, from });
  };
  const add = (form: Form) => edit(form, `[data-add="${form}"]`);

  const withChanges = (before: Answers, changes: Partial<Answers>): Answers => {
    if (!changes.state) return { ...before, ...changes };
    const [after, known] = chooseState(before, changes.state, rates);
    setRates(known);
    return after;
  };
  /** The first questions save straight away. */
  const change = (changes: Partial<Answers>) => {
    const next = withChanges(answers, changes);
    const form = "salary" in changes ? "salary" : "state";
    payStore.update((latest) => write(latest, form, next));
  };

  const asksBasics = !movedOn || !isReady;
  const basics = asksBasics && !open && (
    <form key="basics" className="basics" noValidate onSubmit={(e) => e.preventDefault()}>
      <Questions form="basics" answers={answers} onChange={change} />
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
      </ul>
    </section>
  );
  const adds = isReady && <AddPay key="adds" answers={answers} onAdd={add} />;
  const foot = (
    <footer key="foot" className="home-foot">
      <p>These are estimates, not advice.</p>
      <SavedData />
    </footer>
  );
  const panel = open && (
    <div key="editor" ref={editor}>
      <Editor
        key={`${open.form} ${open.part}`}
        form={open.form}
        isAdding={open.isAdding}
        about={about}
        heading={heading}
        withChanges={withChanges}
        onAdd={(form) => edit(form, "[data-add]")}
        onClose={() => setOpen(null)}
      />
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
                  part
                    ? show({
                        form: part === "fromSavings" && !answers.spending ? "k401" : BEHIND[part],
                        part,
                        isAdding: false,
                        from: `[data-part="${part}"]`,
                      })
                    : setOpen(null),
                onTopic: (topic) => edit(topic, `[data-topic="${topic}"]`),
                onAbout: setAbout,
              }}
            />
          ) : (
            <MoneyFlow person={samplePerson} job={sampleJob} />
          )}
        </div>
        {!isWide && (
          <div className="home-after">
            {listed}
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

const isPiece = (form: Form) =>
  form === "bonus" || form === "stock" || form === "signOn" || form === "k401" || form === "hsa";

/** On phones the questions cover the bottom of the screen, so move what they change above them. */
function keepInView(editor: HTMLElement | null, isPart: boolean) {
  const panel = editor?.querySelector(".editor");
  if (!panel) return;
  const part = isPart && document.querySelector('[data-part][aria-pressed="true"]');
  const shown = part || document.querySelector(".money-flow-picture");
  if (!shown) return;
  const { top, height } = shown.getBoundingClientRect();
  const room = innerHeight - panel.getBoundingClientRect().height;
  const by = part ? Math.max(top + Math.min(height, 80) + 16 - room, Math.min(0, top - 16)) : top;
  const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (Math.abs(by) > 1) scrollBy({ top: by, behavior: isCalm ? "auto" : "smooth" });
}
