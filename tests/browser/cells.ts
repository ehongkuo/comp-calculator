import type { Page } from "@playwright/test";

// On phones, each place money goes is a cell that starts closed. These reach what's inside one, and do nothing extra on
// wider screens, where everything already shows.

const TAXES = ["federal", "state", "city", "payroll"];
const CELL: Record<string, string> = {
  ...Object.fromEntries(TAXES.map((id) => [id, "taxes"])),
  matchSaved: "k401",
  afterTax401k: "k401",
};
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 600;

/** Opens the cell a part is in, if it's closed. */
export async function openCell(page: Page, id: string) {
  const cell = page.locator(`.flow-cells [data-part="${CELL[id] ?? id}"][aria-expanded="false"]`);
  if (isPhone(page) && (await cell.count())) await cell.click();
}

/** Chooses a part, to change it or read about it. */
export async function choose(page: Page, id: string) {
  const cell = page.locator(`[data-part="${CELL[id] ?? id}"]`);
  await cell.waitFor();
  const isCell = isPhone(page) && (await cell.getAttribute("aria-expanded")) != null;
  await openCell(page, id);
  if (isCell && !TAXES.includes(id))
    await page.locator(`[data-change="${CELL[id] ?? id}"]`).click();
  else await page.locator(`[data-part="${id}"]`).click();
}
