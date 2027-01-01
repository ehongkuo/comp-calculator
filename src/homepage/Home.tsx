import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { PARTS, type PartId } from "../flow/flow";
import { MoneyFlow, type View } from "../flow/MoneyFlow";
import type { Last } from "../flow/story";
import { dollars } from "../flow/words";
import { ReadPay } from "../reading/ReadPay";
import { type Clearing, SavedData, SaveProblem } from "../SavedData";
import { SiteNotes } from "../SiteNotes";
import { payStore, usePay } from "../storage/usePay";
import "../styles/home.css";
import {
  type Answers,
  asksHomeRate,
  asksRate,
  type Form,
  has,
  PIECES,
  remove,
  type StateAnswers,
} from "./answers";
import { aboutState, basicsIn } from "./basics";
import { DatesRows, datesRows, MovesAfter, offers } from "./DatesAndMoves";
import type { About } from "./Editor";
import { finishTyping, Questions } from "./Fields";
import { NextQuestion } from "./NextQuestion";
import { backToGrant, type Next } from "./next";
import { Opening } from "./Opening";
import { hasOnlyBegun } from "./onlyBegun";
import { type DatesForm, formFor, isNew } from "./readDates";
import { StartOver } from "./StartOver";
import { useAnswers } from "./useAnswers";
import { useEditors } from "./useEditors";
import { typeInto, useTypedEarly } from "./useTypedEarly";
import { Waiting } from "./Waiting";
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
  /** Where to go when `from` is gone: the cell a part is in, on phones. */
  near?: string;
};

const LISTED: Form[] = [
  "home",
  "bonus",
  "stock",
  "stockDates",
  "prices",
  "sales",
  "signOn",
  "k401",
  "match",
  "stockPlan",
  "hsa",
  "spending",
  "filing",
  "age",
];

/** With more answers than this, only the salary and state are listed. The rest are parts of the flow, or one tap away. */
const MOST_LISTED = 6;

/** How far "Try 30% lower" moves the share price. */
const DROP = -30;

export function Home() {
  const { record, undo } = usePay();
  const { person } = record;
  const [job] = record.jobs;
  const [byState, setByState] = useState<StateAnswers>({});
  const [price, setPrice] = useState(0);
  const [tried, setTried] = useState<ReadonlySet<Next>>(new Set());
  const didTry = (id: Next) => setTried((all) => new Set(all).add(id));
  /** What their latest answer was about. */
  const [changed, setChanged] = useState<Form | null>(null);
  /** Their two typed prices make a difference worth showing. */
  const [hasPriceGap, setPriceGap] = useState(false);
  /** The headline is about whichever came last: an answer, or a price they tried. */
  const [isPriceLatest, setPriceLatest] = useState(false);
  const movePrice = (change: number) => {
    setPriceLatest(true);
    setPrice(change);
  };
  const isTryingPrice = isPriceLatest && price !== 0;
  const onChange = (form: Form, typed: (keyof Answers)[]) => {
    setPriceLatest(false);
    // A price they typed replaces one they tried. Other answers leave it where it is.
    const isPrice = typed.includes("price") || typed.includes("grantPrice");
    if (isPrice) {
      setPrice(0);
      // Going back to the grant price is a new question for new prices.
      setTried((all) => new Set([...all].filter((id) => id !== "grantPrice")));
    }
    // A state's tax changes what the price cost them, so that stays the answer. It isn't a new subject.
    const isStillPrice = form === "state" && changed === "prices" && hasPriceGap && !isTryingPrice;
    setChanged(isPrice || isStillPrice ? "prices" : form);
  };
  const asking = useAnswers(byState, setByState, onChange);
  const answers = asking.saved;
  const isWide = useIsWide();
  /** Both opening questions are answered, so there is a picture to show. */
  const isOwn = answers.salary != null && answers.state != null;
  // The price they tried was for the stock they removed. Any they add next starts at its own.
  if (price && !has("stock", answers)) setPrice(0);
  const isEntered = job != null || LISTED.some((form) => has(form, answers));
  /** State tax is in the numbers. */
  const hasState =
    answers.state != null &&
    !(asksRate(answers) && answers.rate == null) &&
    !(asksHomeRate(answers) && answers.homeRate == null);
  const last = useMemo((): Last | null => {
    const added = changed && (ABOUT_STOCK.includes(changed) ? "stock" : changed);
    if (!job || !added || !has(added, answers)) return null;
    if (added === "state") return { added, person, job: { ...job, places: [] } };
    if (!isPiece(added)) return null;
    const without = remove(record, added);
    const [other] = without.jobs;
    return other ? { added, person: without.person, job: other } : null;
  }, [record, person, job, changed, answers]);

  const [open, setOpen] = useState<Open | null>(null);
  const { editors, hasFailed, load } = useEditors(open != null);
  /** The first two questions stay put until they move on to something else. */
  const [movedOn, setMovedOn] = useState(isOwn && hasState);
  const [hadBoth, setHadBoth] = useState(isOwn);
  /** They answered the opening questions on this visit, so the picture is new to them. */
  const [hasArrived, setHasArrived] = useState(false);
  /** They went back to change the salary before giving a state. */
  const [isBack, setIsBack] = useState(false);
  const [clearing, setClearing] = useState<Clearing>("idle");
  const [about, setAbout] = useState<About | null>(null);
  const [hadJob, setHadJob] = useState(job != null);
  /** A new number starts the first questions over, with nothing left in them. */
  const [visit, setVisit] = useState(0);
  /** Nothing was entered when this visit began, or since they cleared it. */
  const [beganEmpty, setBeganEmpty] = useState(!isEntered);
  /** How they were looking at the flow, kept only so undo can bring it back. */
  const view = useRef<View | null>(null);
  const [startView, setStartView] = useState<View | null>(null);
  const [showsAll, setShowsAll] = useState(false);
  if (hadJob !== (job != null)) {
    setHadJob(job != null);
    if (!job) {
      // Cleared, here or in another tab. Nothing they typed stays behind, saved or not.
      setByState({});
      setChanged(null);
      setPrice(0);
      setTried(new Set());
      setBeganEmpty(true);
      setStartView(null);
      setShowsAll(false);
      setVisit(visit + 1);
    }
  }
  if (hadBoth !== isOwn) {
    setHadBoth(isOwn);
    setHasArrived(isOwn);
    setIsBack(false);
    setOpen(null);
    // Some states have one more question. It waits beside the picture, with the first two.
    setMovedOn(isOwn && !aboutState(answers.state).length);
  }

  const onView = useCallback((seen: View) => {
    view.current = seen;
  }, []);

  const editor = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const lastOpen = useRef<Open | null>(null);
  const lastEditors = useRef(editors);
  const takeTyped = useTypedEarly(open, open != null && !editors && !hasFailed, heading);
  useLayoutEffect(() => {
    const before = lastOpen.current;
    const isNewlyLoaded = editors !== lastEditors.current;
    lastOpen.current = open;
    lastEditors.current = editors;
    const early = takeTyped();
    // Focus on what stood in for the questions went with it. Anywhere else, they've moved on, so it stays there.
    const hasMovedOn = open === before && document.activeElement !== document.body;
    if (open && (open !== before || (isNewlyLoaded && !hasMovedOn))) {
      // The answers may have been scrolled.
      editor.current?.closest(".home-side")?.scrollTo(0, 0);
      const field = editor.current?.querySelector<HTMLInputElement>(
        "[data-first], input[type=text]:not([data-inline])",
      );
      // On phones, only bring up the keyboard when there's something new to type.
      const first = open.isAdding || wide.matches ? field : null;
      const text = open === before ? early : "";
      // Part of a date is no use, so if they've begun one they start it again. If what they typed was dropped, they may
      // still be typing, and the rest mustn't land in the field either.
      const canType = text === "" || (text != null && first?.type === "text");
      ((canType && first) || heading.current)?.focus({ preventScroll: true });
      if (canType) first?.select?.();
      if (first && canType && text) typeInto(first, text);
    } else if (!open && before) {
      const row = before.dates
        ? `[data-dates^="${before.dates.kind}"]`
        : `[data-edit="${before.form}"]`;
      const more = before.dates ? ["[data-more]"] : [];
      const places = [
        before.from,
        ...(before.near ? [before.near] : []),
        row,
        "[data-all-answers]",
        ...more,
        "[data-edit]",
        ".basics input",
      ];
      for (const place of places) {
        const element = document.querySelector<HTMLElement>(place);
        if (!element) continue;
        element.focus({ preventScroll: true });
        if (element.closest(".home-side") && wide.matches)
          element.scrollIntoView({ block: "nearest" });
        break;
      }
    }
  }, [open, editors, takeTyped]);

  // On phones the questions cover the bottom of the screen. Keep what they change above them, and scroll anything
  // Tab reaches out from behind them. The panel grows when its explanation, a hint or an error appears.
  // biome-ignore lint/correctness/useExhaustiveDependencies: Once the questions load, theirs is another panel.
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
  }, [open, isWide, editors]);

  const show = (next: Open) => {
    setHasArrived(false);
    setMovedOn(true);
    setClearing("idle");
    setOpen(next);
  };
  const edit = (form: Form, from: string) => {
    const isAdding = isPiece(form) && !has(form, answers);
    show({ form, part: PART_OF[form], isAdding, from });
  };
  const openDates = (dates: DatesForm, from: string, part: PartId | null = null) =>
    show({ form: null, dates, part, isAdding: isNew(record, dates), from });
  const add = (form: Form) => edit(form, `[data-add="${form}"]`);

  /** Where the answer is, at the top of the picture. */
  const result = useRef<HTMLDivElement>(null);
  const showResult = () => {
    const { top } = result.current?.getBoundingClientRect() ?? { top: 0 };
    // The page's own scroll padding keeps it clear of the title that stays at the top.
    if (top < 0 || top > innerHeight / 2) result.current?.scrollIntoView({ behavior: calm() });
  };
  const close = () => {
    setOpen(null);
    // On phones the next question and the share price sit below the picture, so what they changed is out of sight above.
    const isBelow = open?.isAdding || (open?.form === "prices" && changed === "prices");
    if (isBelow && !isWide) requestAnimationFrame(showResult);
  };
  // Every time, so it closes with their latest answer in mind.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      flushSync(finishTyping);
      close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const putBackPage = useRef(() => {});
  const startOver = () => {
    const seen = view.current;
    // What the page knows that isn't in the record.
    putBackPage.current = () => {
      setHadBoth(true);
      setByState(byState);
      setChanged(changed);
      setPrice(price);
      setPriceLatest(isPriceLatest);
      setTried(tried);
      setMovedOn(movedOn);
      setBeganEmpty(beganEmpty);
      setStartView(seen);
      setShowsAll(showsAll);
      setOpen(open);
      // Anything half typed since then goes.
      setVisit((visit) => visit + 1);
    };
    flushSync(() => {
      payStore.clear(hasOnlyBegun);
      setClearing("idle");
      setBeganEmpty(true);
    });
    scrollTo({ top: 0, behavior: "instant" });
    focusOn(".opening input");
  };

  const undoStartOver = () => {
    flushSync(() => {
      undo?.();
      putBackPage.current();
    });
    // Questions that were open take the focus themselves.
    if (!document.querySelector(".editor")) focusOn(".start-over button");
  };

  const showAll = () => {
    flushSync(() => setShowsAll(true));
    // The button they pressed is gone, so focus moves to the first answer it showed.
    focusOn(".answers li:nth-child(3) button");
  };

  const step = answers.salary == null || isBack ? "salary" : "state";
  const answer = (given: Partial<Answers>) => {
    flushSync(() => {
      setClearing("idle");
      setIsBack(false);
      asking.change(given);
      // The headline is about all of it, not what the last answer changed.
      setChanged(null);
    });
    if (!document.querySelector("[data-own]")) return;
    scrollTo({ top: 0, behavior: "instant" });
    focusOn("#money-flow-title");
  };
  const asksBasics = !movedOn || !hasState;
  const basics = isOwn && asksBasics && !open && (
    <form
      key={`basics ${visit}`}
      className="basics"
      noValidate
      onSubmit={(e) => e.preventDefault()}
    >
      <Questions form="basics" ask={basicsIn} asking={asking} />
    </form>
  );
  const given = LISTED.filter((form) => has(form, answers));
  const count = 2 + given.length + datesRows(record).length;
  // On phones they're at the end of the page, where there's room.
  const isFull = isWide && count > MOST_LISTED;
  const isShort = isFull && !showsAll;
  /** Every answer is listed beside the flow, and there are as many as that holds. */
  const isLongList = isWide && count >= MOST_LISTED && !isShort;
  const listed = isOwn && !asksBasics && (
    <section key="answers" className="answers">
      <h2 className="visually-hidden">Your pay</h2>
      <ul>
        {(["salary", "state", ...(isShort ? [] : given)] as Form[]).map((form) => (
          <li key={form}>
            <button
              type="button"
              data-edit={form}
              onClick={() => edit(form, `.answers [data-edit="${form}"]`)}
            >
              <span>{NAMES[form]}</span> <b>{answerText(form, answers)}</b>
            </button>
          </li>
        ))}
        {isShort ? (
          <li>
            <button type="button" data-all-answers aria-expanded={false} onClick={showAll}>
              <b>Show {count - 2} more</b>
            </button>
          </li>
        ) : (
          <DatesRows record={record} onOpen={openDates} />
        )}
      </ul>
    </section>
  );
  /** Not beside the first two answers and their result, which can't hold any more (first-visit.spec.ts). */
  const hasOnlyBasics = beganEmpty && !LISTED.some((form) => has(form, answers));
  const isFirstResult = hasOnlyBasics && !movedOn;
  const canStartOver = isEntered && !(hasOnlyBasics && (hasArrived || !movedOn));
  const over = (canStartOver || undo) && (
    <StartOver key="over" onStartOver={startOver} onUndo={undo && undoStartOver} />
  );
  const asks = isOwn && !open && (
    <NextQuestion
      key="next"
      answers={answers}
      tried={tried}
      // With the slider elsewhere, going back could be a rise or a fall.
      canGoBack={hasPriceGap && !price}
      isBrief={isFull}
      room={isFirstResult ? 0 : isLongList ? 1 : 2}
      onAdd={add}
      dates={hasState ? offers(record) : []}
      onDates={openDates}
      onTryPrice={(to) => {
        // Either one shows what moving the price does.
        didTry("price");
        didTry(to);
        setMovedOn(true);
        movePrice(to === "price" ? DROP : (backToGrant(answers) ?? 0));
        showResult();
      }}
    />
  );
  const panel = open && (
    <div key="editor" ref={editor} data-kind={open.part ? PARTS[open.part].kind : undefined}>
      {!editors ? (
        <Waiting hasFailed={hasFailed} heading={heading} onRetry={load} onClose={close} />
      ) : open.dates ? (
        <editors.DatesEditor
          key={open.from}
          form={open.dates}
          about={open.part && about}
          heading={heading}
          onClose={close}
          onChange={() => {
            // The headline goes back to their pay as a whole. A price they tried stays.
            setPriceLatest(false);
            setChanged(null);
          }}
        />
      ) : (
        <editors.Editor
          key={`${open.form} ${open.part}`}
          form={open.form}
          isAdding={open.isAdding}
          about={about}
          heading={heading}
          byState={byState}
          setByState={setByState}
          onAdd={(form) => edit(form, "[data-add]")}
          after={
            open.form === "state" && (
              <MovesAfter
                record={record}
                onOpen={openDates}
                onHome={answers.home ? null : () => edit("home", '[data-part="state"]')}
              />
            )
          }
          onClose={close}
          onChange={onChange}
          onNone={() => {
            didTry("stock");
            setOpen(null);
          }}
        />
      )}
    </div>
  );

  return (
    <main
      className="home"
      data-own={isOwn || undefined}
      data-opening={!isOwn || undefined}
      data-editing={!!open || undefined}
    >
      <header>
        <h1>See where your pay goes</h1>
        {/* On phones the answers are listed at the end of the page, too far to go. */}
        {isOwn && !isWide && !undo && over}
        {!isOwn && undo && over}
        {!isOwn && step === "state" && (
          <button
            type="button"
            className="home-link"
            aria-label={`${dollars(answers.salary ?? 0)} a year. Change your salary`}
            onClick={() => setIsBack(true)}
          >
            {dollars(answers.salary ?? 0)}
          </button>
        )}
      </header>
      <SaveProblem />
      {!isOwn && (
        <Opening
          key={`opening ${visit}`}
          step={step}
          salary={answers.salary}
          onSalary={(salary) => answer({ salary })}
          onState={(state) => answer({ state })}
          takesFocus={clearing !== "cleared"}
        />
      )}
      <div className="home-layout">
        {/* The reading order matches what's on screen at each size, and the flow never moves in the page. */}
        {isOwn && (
          <div className="home-side">
            {isWide ? (panel ?? [basics, listed, over, asks]) : [basics, undo && over, panel]}
          </div>
        )}
        <div className="home-result" ref={result} data-arrived={hasArrived || undefined}>
          {isOwn && job && (
            <MoneyFlow
              key={visit}
              person={person}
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
                          // On phones, a cell holds a button that opens its questions.
                          from: `[data-parts~="${part}"] [data-change], [data-part="${part}"]:not([aria-expanded])`,
                          near: `[data-parts~="${part}"] > button`,
                        })
                      : setOpen(null),
                onTopic: (topic) => {
                  const from = `[data-topic="${topic}"]`;
                  if (topic === "start" || topic === "move" || topic === "earlier")
                    openDates(formFor(topic, record), from);
                  else edit(topic, from);
                },
                onAbout: setAbout,
                onTypePrice: () => edit("prices", "[data-type-price]"),
                price,
                isPriceLatest,
                isTypedPriceLatest: changed === "prices",
                onPriceGap: setPriceGap,
                onPrice: (change) => {
                  didTry("price");
                  movePrice(change);
                },
                last,
                next: !isWide && asks,
                startView,
                onView,
              }}
            />
          )}
          <ReadPay
            onAdded={() => {
              // Several answers at once, so the headline is about all their pay, at the price it has now.
              setPrice(0);
              setChanged(null);
            }}
          />
        </div>
        {isOwn && !isWide && <div className="home-after">{listed}</div>}
      </div>
      <footer className="home-foot">
        <SavedData step={clearing} setStep={setClearing} />
        <SiteNotes />
      </footer>
      <p className="visually-hidden" role="status">
        {!isOwn && undo && "Your numbers are cleared."}
      </p>
    </main>
  );
}

/** What they pressed is gone or has moved, so focus goes to what came of it. */
const focusOn = (place: string) =>
  document.querySelector<HTMLElement>(place)?.focus({ preventScroll: true });
const FOCUS_OUTLINE = 8;
const ABOUT_STOCK: Form[] = ["prices", "sales"];
const isPiece = (form: Form): form is (typeof PIECES)[number] => PIECES.some((p) => p === form);
const calm = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches ? ("auto" as const) : ("smooth" as const);

/** On phones the questions cover the bottom of the screen, so move what they change above them. */
function keepInView(covered: number, isPart: boolean) {
  const find = (selector: string) => document.querySelector(selector);
  const part =
    isPart && (find('[data-part][aria-pressed="true"]') ?? find("[data-selected] [data-part]"));
  const shown = part || document.querySelector(".money-flow-picture");
  if (!shown) return;
  const { top, height } = shown.getBoundingClientRect();
  const room = innerHeight - covered;
  const by = part ? Math.max(top + Math.min(height, 80) + 16 - room, Math.min(0, top - 16)) : top;
  if (Math.abs(by) > 1) scrollBy({ top: by, behavior: calm() });
}
