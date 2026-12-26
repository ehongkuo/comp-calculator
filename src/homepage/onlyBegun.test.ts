import { expect, test } from "vitest";
import type { PayRecord } from "../model/pay";
import { emptyRecord } from "../model/start";
import { type Answers, read, write } from "./answers";
import { hasOnlyBegun } from "./onlyBegun";

const enter = (form: Parameters<typeof write>[1], answers: Partial<Answers>, to = emptyRecord()) =>
  write(to, form, { ...read(to), ...answers });
const state = (code = "CA") => enter("state", { state: code });

test.each<[string, PayRecord]>([
  ["nothing", emptyRecord()],
  ["a state", state()],
  ["half a salary", enter("salary", { salary: 12 })],
  ["half a salary and a state", enter("salary", { salary: 12 }, state())],
  ["where in New York they live", enter("state", { city: "yes" }, state("NY"))],
])("they've only begun with %s", (_, record) => {
  expect(hasOnlyBegun(record)).toBe(true);
});

test.each<[string, PayRecord]>([
  ["a whole salary", enter("salary", { salary: 90_000 })],
  ["a tax rate", enter("state", { rate: 5 }, state("OH"))],
  ["a filing status", enter("filing", { filing: "single" })],
  ["a bonus", enter("bonus", { bonus: 10 }, enter("salary", { salary: 12 }))],
  ["an age", enter("age", { age: 40 })],
])("they've gone further with %s", (_, record) => {
  expect(hasOnlyBegun(record)).toBe(false);
});
