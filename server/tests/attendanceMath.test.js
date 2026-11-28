import { expect, test } from "vitest";
import { isLow, tally } from "../src/utils/attendanceMath.js";

const base = {
  lateCountsAsPresent: true,
  leave: "exclude",
  lowThreshold: 75,
  lowMinDays: 5,
};
const week = ["present", "present", "late", "absent", "leave"];

test("default policy: late attends, leave is excluded", () => {
  expect(tally(week, base)).toEqual({
    present: 2,
    late: 1,
    absent: 1,
    leave: 1,
    marked: 5,
    attended: 3,
    counted: 4,
    percentage: 75,
  });
});

test("late not attended and leave counted as absent", () => {
  const t = tally(week, {
    ...base,
    lateCountsAsPresent: false,
    leave: "absent",
  });
  expect(t.attended).toBe(2);
  expect(t.counted).toBe(5);
  expect(t.percentage).toBe(40);
});

test("no counted days gives no percentage", () => {
  expect(tally([], base).percentage).toBeNull();
  expect(tally(["leave", "leave"], base).percentage).toBeNull();
  expect(tally(["leave"], { ...base, leave: "absent" }).percentage).toBe(0);
});

test("rounds to one decimal", () => {
  expect(tally(["present", "present", "absent"], base).percentage).toBe(66.7);
});

test("low attendance needs enough counted days", () => {
  const few = tally(["absent", "absent"], base);
  expect(isLow(few, base)).toBe(false);
  const many = tally(
    ["present", "present", "present", "absent", "absent"],
    base,
  );
  expect(many.percentage).toBe(60);
  expect(isLow(many, base)).toBe(true);
  const ok = tally(["present", "present", "present", "absent"], base);
  expect(isLow(ok, { ...base, lowMinDays: 4 })).toBe(false);
});
