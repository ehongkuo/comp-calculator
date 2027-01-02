import { expect, type Page } from "@playwright/test";

// The two opening questions, one at a time, before there's any picture.

export const SALARY = "What’s your yearly base salary?";
export const STATE = "What state do you work in?";

export const salaryQuestion = (page: Page) => page.getByRole("textbox", { name: SALARY });
export const stateQuestion = (page: Page) => page.getByRole("combobox", { name: STATE });

/** Answers both by keyboard, as someone does on a first visit, and waits for the picture. */
export async function begin(page: Page, salary = "150000", state = "CA") {
  await salaryQuestion(page).fill(salary);
  await page.keyboard.press("Enter");
  await stateQuestion(page).fill(state);
  await page.keyboard.press("Enter");
  await expect(page.locator(".flow-totals")).toBeVisible();
}
