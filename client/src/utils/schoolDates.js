import { dateText, schoolDay } from "../components/Calendar.jsx";

// Date keys are "YYYY-MM-DD" strings in the school timezone.
export const keyDate = (key) => new Date(key + "T00:00:00Z");
const toKey = (date) => date.toISOString().slice(0, 10);

export const todayKey = (now = new Date()) => toKey(schoolDay(now));

export function addDays(key, days) {
  const d = keyDate(key);
  d.setUTCDate(d.getUTCDate() + days);
  return toKey(d);
}

/** Monday of the week containing the key. */
export const weekStart = (key) =>
  addDays(key, -((keyDate(key).getUTCDay() + 6) % 7));

export const monthStart = (key) => key.slice(0, 8) + "01";

export function addMonths(key, months) {
  const d = keyDate(monthStart(key));
  return toKey(
    new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months)),
  );
}

export const monthEnd = (key) => addDays(addMonths(key, 1), -1);

export const formatDay = (key, options) => dateText(keyDate(key), options);

export const longDay = (key) =>
  formatDay(key, { weekday: "long", day: "numeric", month: "long" });

export function daysFrom(from, to) {
  const out = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
}
