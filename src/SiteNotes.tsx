import { useEffect, useRef, useState } from "react";
import "./styles/site-notes.css";

/** Opens the form in .github/ISSUE_TEMPLATE. Never add anything someone entered to this address. */
const FEEDBACK = "https://github.com/ehongkuo/comp-calculator/issues/new?template=feedback.yml";

/**
 * Keep these true. If the app starts to send, load or save anything new, change the privacy note with it. Where their
 * answers are saved is said just above, in SavedData.
 *
 * What Cloudflare collects is from https://www.cloudflare.com/privacypolicy/, under "End Users" and "Network Data".
 * Browsers report loading errors to it: https://developers.cloudflare.com/network-error-logging/.
 * Both checked December 26, 2026.
 */
const NOTES = {
  Privacy:
    "What you enter is never sent to us or anyone else, and this page has no cookies or analytics. Cloudflare hosts it and collects technical details, such as visitors’ IP addresses and loading errors, to run, secure and improve its service.",
  "Estimates, not advice":
    "These numbers are based on tax rules, your answers and some assumptions. They aren’t financial, tax or legal advice, and your real pay and taxes may differ.",
};
type Note = keyof typeof NOTES;

if (import.meta.env.MODE === "device")
  NOTES.Privacy =
    "Your pay stays on this device, and Cloudflare processes connection details and uses a cookie if you pair this browser. For stock lookups, Cloudflare sends only the search or ticker and exchange to Twelve Data and can cache closing prices for up to 24 hours.";
else if (import.meta.env.PRICE_LOOKUP && import.meta.env.PROD)
  NOTES.Privacy =
    "Your pay stays on this device, and Cloudflare uses sign-in cookies and processes your email and connection details to protect this site. When you look up a company, Cloudflare sends your search or the chosen ticker and exchange to Twelve Data.";
else if (import.meta.env.PRICE_LOOKUP)
  NOTES.Privacy = NOTES.Privacy.replace(
    "anyone else",
    "anyone else, except a company you look up, which goes to Twelve Data",
  );

/** The small print at the end of the page, after where their answers are saved. */
export function SiteNotes() {
  const [open, setOpen] = useState<Note | null>(null);
  const text = useRef<HTMLParagraphElement>(null);

  // It opens at the very end of the page, where it could be out of sight.
  useEffect(() => {
    if (open) text.current?.scrollIntoView({ block: "nearest" });
  }, [open]);

  return (
    <section className="site-notes" aria-label="About this page">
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
    </section>
  );
}
