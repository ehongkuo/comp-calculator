import { useEffect, useRef, useState } from "react";
import "./styles/site-notes.css";

/** Opens the form in .github/ISSUE_TEMPLATE. Never add anything someone entered to this address. */
const FEEDBACK = "https://github.com/ehongkuo/comp-calculator/issues/new?template=feedback.yml";

/** Keep these true. If the app starts to send, load or save anything new, change the privacy note with it. */
const NOTES = {
  Privacy:
    "What you enter is saved only in this browser and never sent to us, and we don’t use cookies or analytics. GitHub hosts this page and logs visitors’ IP addresses for security.",
  "Not advice":
    "These numbers are estimates, based on tax rules, your answers and some assumptions. They aren’t financial, tax or legal advice, and your real pay and taxes may differ.",
};
type Note = keyof typeof NOTES;

/** The small print at the end of the page. */
export function SiteNotes() {
  const [open, setOpen] = useState<Note | null>(null);
  const text = useRef<HTMLParagraphElement>(null);

  // It opens at the very end of the page, where it could be out of sight.
  useEffect(() => {
    if (open) text.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  return (
    <footer className="site-notes">
      <div>
        {(Object.keys(NOTES) as Note[]).map((note) => (
          <button
            key={note}
            type="button"
            aria-expanded={open === note}
            aria-controls="site-note"
            onClick={() => setOpen(open === note ? null : note)}
          >
            {note}
          </button>
        ))}
        <a href={FEEDBACK} target="_blank" rel="noreferrer" aria-describedby="feedback-warning">
          Send feedback
        </a>
      </div>
      <p id="site-note" ref={text} role="status">
        {open && NOTES[open]}
      </p>
      <p id="feedback-warning">Feedback is public on GitHub, so leave out your real pay.</p>
    </footer>
  );
}
