import { expect, test } from "vitest";
import { parseConfig, parseGradeScale } from "../src/config/env.js";
import {
  assessmentResult,
  gradeFor,
  weightedTotal,
} from "../src/utils/results.js";

const scale = parseGradeScale("A:80,B:60,C:40,D:0");
const policy = { gradeScale: scale, passPercent: 40, absent: "exclude" };

test("grade scale parsing", () => {
  expect(scale.map((b) => b.label)).toEqual(["A", "B", "C", "D"]);
  expect(parseGradeScale("A:80,B:60")).toBeNull(); // needs a 0 band
  expect(parseGradeScale("A:80,B:80,C:0")).toBeNull(); // duplicate minimum
  expect(parseGradeScale("A:120,B:0")).toBeNull();
  expect(parseGradeScale("A:x,B:0")).toBeNull();
  const base = {
    JWT_ACCESS_SECRET: "a".repeat(40),
    JWT_REFRESH_SECRET: "b".repeat(40),
    MONGODB_URI: "mongodb://127.0.0.1:1/x",
    CLIENT_ORIGIN: "http://a.b",
    APP_BASE_URL: "http://a.b",
  };
  const config = parseConfig(base);
  expect(config.GRADE_SCALE[0]).toEqual({ label: "A1", min: 91 });
  expect(config.RESULT_PASS_PERCENT).toBe(33);
  expect(config.RESULT_ABSENT_POLICY).toBe("exclude");
  expect(parseConfig({ ...base, GRADE_SCALE: "" }).GRADE_SCALE).toHaveLength(8);
  expect(() => parseConfig({ ...base, GRADE_SCALE: "A:50" })).toThrow(
    /GRADE_SCALE/,
  );
});

test("grades use the first band at or below the percentage", () => {
  expect(gradeFor(80, scale)).toBe("A");
  expect(gradeFor(79.9, scale)).toBe("B");
  expect(gradeFor(0, scale)).toBe("D");
  expect(gradeFor(null, scale)).toBeNull();
});

test("absent, not entered and zero are different", () => {
  const base = { maxMarks: 20, passMarks: 8 };
  expect(
    assessmentResult({ ...base, score: 0, absent: false }, policy),
  ).toEqual({
    status: "scored",
    score: 0,
    percentage: 0,
    grade: "D",
    passed: false,
  });
  expect(
    assessmentResult({ ...base, score: null, absent: true }, policy).status,
  ).toBe("absent");
  expect(
    assessmentResult({ ...base, score: null, absent: false }, policy),
  ).toEqual({
    status: "not_entered",
    score: null,
    percentage: null,
    grade: null,
    passed: null,
  });
  expect(
    assessmentResult({ ...base, score: 8, absent: false }, policy).passed,
  ).toBe(true);
});

test("totals are weighted by maximum marks", () => {
  // 18/20 and 30/80: simple average of percentages would be 63.75%,
  // but the weighted total is 48/100 = 48%.
  const rows = [
    { score: 18, absent: false, maxMarks: 20 },
    { score: 30, absent: false, maxMarks: 80 },
    { score: null, absent: true, maxMarks: 50 },
    { score: null, absent: false, maxMarks: 50 },
  ];
  expect(weightedTotal(rows, policy)).toEqual({
    earned: 48,
    maximum: 100,
    counted: 2,
    percentage: 48,
    grade: "C",
    passed: true,
  });
  // Absent counted as zero adds its maximum: 48 / 150 = 32%.
  const zero = weightedTotal(rows, { ...policy, absent: "zero" });
  expect(zero.maximum).toBe(150);
  expect(zero.percentage).toBe(32);
  expect(zero.passed).toBe(false);
  expect(weightedTotal([], policy).percentage).toBeNull();
  expect(
    weightedTotal([{ score: 12.5, absent: false, maxMarks: 25 }], policy)
      .percentage,
  ).toBe(50);
});
