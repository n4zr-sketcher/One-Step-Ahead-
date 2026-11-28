import { expect, test } from "vitest";
import {
  addDays,
  daysBetween,
  isDateKey,
  overlaps,
  sessionStatus,
  zoneParts,
  zonedInstant,
} from "../src/utils/schoolTime.js";

test("converts school-local times to UTC instants", () => {
  expect(
    zonedInstant("2026-12-01", "09:00", "Asia/Kolkata").toISOString(),
  ).toBe("2026-12-01T03:30:00.000Z");
  // Crossing midnight UTC backwards: 01:00 IST is the previous UTC day.
  expect(
    zonedInstant("2026-12-01", "01:00", "Asia/Kolkata").toISOString(),
  ).toBe("2026-11-30T19:30:00.000Z");
  expect(zoneParts(new Date("2026-11-30T19:30:00Z"), "Asia/Kolkata")).toEqual({
    date: "2026-12-01",
    time: "01:00",
  });
});

test("handles daylight-saving zones and rejects non-existent times", () => {
  expect(
    zonedInstant("2026-07-01", "09:00", "America/New_York").toISOString(),
  ).toBe("2026-07-01T13:00:00.000Z");
  expect(
    zonedInstant("2026-01-15", "09:00", "America/New_York").toISOString(),
  ).toBe("2026-01-15T14:00:00.000Z");
  // 02:30 on 8 March 2026 is skipped in New York.
  expect(zonedInstant("2026-03-08", "02:30", "America/New_York")).toBeNull();
});

test("validates date keys and date arithmetic", () => {
  expect(isDateKey("2026-02-28")).toBe(true);
  expect(isDateKey("2026-02-29")).toBe(false);
  expect(isDateKey("2028-02-29")).toBe(true);
  expect(isDateKey("2026-2-1")).toBe(false);
  expect(addDays("2026-12-29", 7)).toBe("2027-01-05");
  expect(daysBetween("2026-12-01", "2027-01-31")).toBe(61);
});

test("overlap treats touching slots as free", () => {
  const t = (h) => new Date(Date.UTC(2026, 11, 1, h));
  expect(overlaps(t(9), t(10), t(10), t(11))).toBe(false);
  expect(overlaps(t(9), t(10), t(9), t(10))).toBe(true);
  expect(overlaps(t(9), t(11), t(10), new Date(t(10).getTime() + 1))).toBe(
    true,
  );
});

test("derives display status from the clock", () => {
  const s = {
    status: "scheduled",
    startsAt: new Date("2026-12-01T03:30:00Z"),
    endsAt: new Date("2026-12-01T04:15:00Z"),
  };
  expect(sessionStatus(s, new Date("2026-12-01T03:00:00Z"))).toBe("scheduled");
  expect(sessionStatus(s, new Date("2026-12-01T03:30:00Z"))).toBe("ongoing");
  expect(sessionStatus(s, new Date("2026-12-01T04:15:00Z"))).toBe("completed");
  expect(sessionStatus({ ...s, status: "cancelled" })).toBe("cancelled");
});
