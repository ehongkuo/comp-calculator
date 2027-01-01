# Design principles

Read this before any change people will see. **Every numbered rule is pass or fail.** To break one, name it and
explain why in the pull request, and the owner decides. Sources and reasoning are in
[docs/design-research.md](docs/design-research.md).

## Five principles

1. **The flow is the product.** Everything else feeds the money flow diagram or explains it. On phones, bars take
   its place.
2. **Drill down.** Open with a quick, useful picture. Make it easy and obvious to add information and see more
   detail, one step at a time. Never show all the detail at once.
3. **Earn your place.** Finish "Without this, the user can't ___", or leave it out.
4. **Trust is the feature.** Exact math, visible assumptions and no tricks.
5. **Calm, firm, smooth.** This is people's pay. It should feel reliable, not exciting.

## Rules

### First look
1. The first screen shows what the page does and a sample: the money flow on desktop, bars on a 375px phone.
2. Nothing comes before the first result: no sign-up, pop-up or tour.
3. The sample is labeled as a sample, and its numbers never mix with the person's own.

### Input
4. At most four questions are visible at once.
5. A full picture of one job takes 10 interactions or fewer. Filling in or choosing one answer counts as one.
6. Questions run in one column, each with a visible label above it.
7. "Not sure" works wherever a common default exists.
8. Changing one answer never erases another.
9. Errors sit beside the field, say how to fix it, and wait until typing is finished.

### The money flow
10. Every dollar in is a dollar out, and the amounts on screen add up to their totals.
11. On desktop, pay enters on the left, and every endpoint on the right is somewhere money really ends up. On phones,
    bars show where it goes, then what comes in.
12. Order and colors stay the same across years, share prices and offers.
13. When the share price falls, the scale holds still, so stock and its taxes visibly shrink.
14. Selecting a part of the flow traces it from start to finish. On phones, each category opens to show what it's made of.
15. The same numbers are available as text.

### Trust
16. A total that depends on a guess is marked "estimate". That one mark covers the parts under it, and each assumption
    stays one tap away.
17. Assumptions, the tax year and the date tax rules were last checked are one tap away.
18. Amounts are rounded, with no cents.
19. Stock value always shows the share price it assumes.
20. No invented reviews, user counts, logos, badges or urgency.
21. A value read from a document that isn't plainly stated is marked "Check this", with the reason and the line that
    caused it.

### Access and speed
22. Controls are at least 44 by 44px. Input text is at least 16px, and other text at least 14px.
23. Text contrast is at least 4.5 to 1. Color is never the only signal.
24. Everything works by keyboard, with a visible focus outline.
25. Nothing is cut off or scrolls sideways at 375px wide or 200% zoom.
26. Results update within 0.1 seconds, with no Calculate button.
27. Main content loads within 2.5 seconds, and the page doesn't jump while loading.
28. Motion shows what changed, and turns off with the device's reduced-motion setting.

### Words
29. Plain words first, technical term second. Sentence case everywhere.
30. Buttons say what happens: "Add stock", not "Submit" or "Get started".
31. Explanations are two sentences at most. No sales words such as "unlock", "seamless" or "powerful".

## The look

Chosen by the owner. Agents don't change it. Use shared tokens, never one-off values.

| Element | Value |
|---|---|
| Typefaces | Newsreader for headlines and amounts, Libre Franklin for the rest, with equal-width digits |
| Weights | 400, 500 and 600 |
| Text sizes | 14, 16, 22, 25, 28 and 34px |
| Amounts at the top | 36 and 76px on phones, 46 and 96px on desktop. Long ones shrink to fit |
| Spacing | 4, 8, 16, 24, 32, 48 and 64px |
| Corners | 10px on controls, 16px on panels |

Light or dark follows the device's setting.

| Color | Light | Dark |
|---|---|---|
| Page, surface, lines | `#f6f5f3`, `#ffffff`, `#edebe8` | `#191919`, `#222222`, `#343432` |
| Text, quieter text | `#22201d`, `#686562` | `#f4f4f1`, `#abaaa4` |
| Links and selected answers | `#1b7a50` | `#3dd68c` |
| Main button, with white text | `#1b7a50` | `#218358` |
| Selected tab | `#ebe8e5` | `#45443f` |
| Cash: bar, flow | `#30a46c`, `#b3dfc5` | `#30a46c`, `#1f5a3f` |
| Taxes: bar, flow | `#ce2c31`, `#fbdcda` | `#ff9592`, `#704847` |
| Stock: bar, flow | `#1f86d6`, `#b5d9f5` | `#3e9be8`, `#1b3f63` |
| Savings: bar, flow | `#f0b429`, `#fbe5ac` | `#ffc53d`, `#57430f` |
| Take-home and tax amounts | `#218358`, `#ce2c31` | `#3dd68c`, `#ff9592` |

**Never:** gradients, glass, glows or floating shadows. Rows of matching icon cards, or cards inside cards. Small
all-caps labels above headings. Emoji as icons. Badges that show no real status. Sections added only because
landing pages usually have them.

**Reference:** these pictures set the look and the main view.

![The app on desktop, with made-up numbers](docs/images/look-desktop-light.png)

![The same in dark](docs/images/look-desktop-dark.png)

<img src="docs/images/look-phone-light.png" alt="The app on a phone, with made-up numbers" width="320"> <img src="docs/images/look-phone-dark.png" alt="The same in dark" width="320">

## Before a change is done

1. Enter a job from scratch at phone size, and count the interactions.
2. Try the hard cases: no bonus, no stock, a $2,000,000 grant, no salary, and a state we don't support.
3. Name the weakest part of the screenshots and fix it.
4. Remove one thing, or say why nothing can go.
5. Put before and after screenshots, phone and desktop, in the pull request.
