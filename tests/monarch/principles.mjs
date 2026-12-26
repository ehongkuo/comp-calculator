// What makes Monarch Money's cash flow page easy to use, as marks our app meets or misses. `monarch` is what was seen on
// that page on December 25, 2026, on the web in a 1512 by 805 window. The principles are our reading of it, not
// Monarch's own rules. Nothing from anyone's account is kept.
//
// A mark has to be a count that code can take the same way every time. Left out because they can't be:
// whether words are plain, whether the chosen option is obvious, and whether people understand the page.

const all = ({ got, of }) => of > 0 && got === of;
const outOf = ({ got, of }) => `${got} of ${of}`;

export const MARKS = [
  {
    id: "answer-first",
    principle: "Answer first, detail second",
    mark: "Total pay, taxes and take-home are all above the flow, without scrolling",
    monarch: "4 of 4 totals",
    ours: (m) => outOf(m.totalsFirst),
    isMet: (m) => all(m.totalsFirst),
  },
  {
    id: "numbers-lead",
    principle: "Numbers lead, labels support",
    mark: "Every amount in the flow is larger than its name, and at least as bold",
    monarch: "all",
    ours: (m) => outOf(m.amountsLead),
    isMet: (m) => all(m.amountsLead),
  },
  {
    id: "context",
    principle: "Every number has context",
    mark: "Every amount in the flow has its percent beside it",
    monarch: "all",
    ours: (m) => outOf(m.percents),
    isMet: (m) => all(m.percents),
  },
  {
    id: "one-click-deeper",
    principle: "One click goes deeper",
    mark: "One click on any part of the flow explains it",
    monarch: "spending yes, savings no",
    ours: (m) => outOf(m.partsOpen),
    isMet: (m) => all(m.partsOpen),
  },
  {
    id: "change-period",
    principle: "Same data, your choice of view",
    mark: "One click changes the time period",
    monarch: "1 click",
    ours: (m) => (m.periodClicks ? `${m.periodClicks} click` : "can't"),
    isMet: (m) => m.periodClicks === 1,
  },
  {
    id: "change-chart",
    principle: "Same data, your choice of view",
    mark: "Two clicks or fewer switch the flow to bars",
    monarch: "2 clicks",
    ours: (m) => (m.chartClicks ? `${m.chartClicks} clicks` : "can't"),
    isMet: (m) => m.chartClicks != null && m.chartClicks <= 2,
  },
  {
    id: "stay-oriented",
    principle: "You always know where you are",
    mark: "The page's title and the time period are still on screen after scrolling to the end",
    monarch: "2 of 2",
    ours: (m) => outOf(m.staysOnScreen),
    isMet: (m) => all(m.staysOnScreen),
  },
  {
    id: "color-means-something",
    principle: "Color means something",
    mark: "Each kind of money has one color, shared with no other kind, in every year",
    monarch: "yes in its bars, no in its flow",
    ours: (m) =>
      `${m.colors.kinds} kinds, ${m.colors.colors} colors${m.colors.isMixed ? ", mixed" : ""}`,
    isMet: (m) => m.colors.kinds > 1 && m.colors.kinds === m.colors.colors && !m.colors.isMixed,
  },
  {
    id: "few-words",
    principle: "Calm",
    mark: "At most 110 words on the first screen of a result",
    monarch: "90 to 109",
    ours: (m) => String(m.words),
    isMet: (m) => m.words <= 110,
  },
  {
    id: "few-controls",
    principle: "Calm",
    mark: "At most 29 controls on that screen",
    monarch: "26 to 29",
    ours: (m) => String(m.controls),
    isMet: (m) => m.controls <= 29,
  },
];

const EVERY = ["first-job", "offer", "full-pay", "typed-rate", "huge-grant"];
/**
 * Marks the app misses today, and for which stories. Anything not listed here can't be missed, and one that's met again
 * has to come off. Adding one moves the app away from Monarch, so the owner decides.
 */
export const MISSED_TODAY = {
  "answer-first": EVERY,
  "numbers-lead": EVERY,
  context: EVERY,
  "change-chart": EVERY,
  "stay-oriented": EVERY,
  "few-words": ["offer", "full-pay", "huge-grant"],
};
export const isMissedToday = (mark, story) => MISSED_TODAY[mark]?.includes(story) ?? false;
