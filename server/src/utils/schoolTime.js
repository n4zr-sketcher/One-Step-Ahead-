// School-timezone helpers. Dates are "YYYY-MM-DD" local date keys and times are
// "HH:mm" local wall-clock times; instants are stored as UTC Dates.
const formatters = new Map();
function formatter(zone) {
  if (!formatters.has(zone))
    formatters.set(
      zone,
      new Intl.DateTimeFormat("en-CA", {
        timeZone: zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }),
    );
  return formatters.get(zone);
}

/** Local date key and time of an instant in the school timezone. */
export function zoneParts(instant, zone) {
  const parts = Object.fromEntries(
    formatter(zone)
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: parts.year + "-" + parts.month + "-" + parts.day,
    time: parts.hour + ":" + parts.minute,
  };
}

function offsetAt(ms, zone) {
  const { date, time } = zoneParts(new Date(ms), zone);
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm) - Math.floor(ms / 60000) * 60000;
}

/**
 * UTC instant for a local date and time in the zone, or null when that local
 * time does not exist (for example inside a daylight-saving gap).
 */
export function zonedInstant(date, time, zone) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let ms = wall - offsetAt(wall, zone);
  ms = wall - offsetAt(ms, zone);
  const back = zoneParts(new Date(ms), zone);
  return back.date === date && back.time === time ? new Date(ms) : null;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isDateKey(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toISOString().slice(0, 10) === value;
}

export function addDays(dateKey, days) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
  const ms = (key) => Date.parse(key + "T00:00:00Z");
  return Math.round((ms(to) - ms(from)) / 86400000);
}

export const overlaps = (aStart, aEnd, bStart, bEnd) =>
  aStart < bEnd && aEnd > bStart;

/** Display status: stored scheduled/cancelled plus clock-derived ongoing/completed. */
export function sessionStatus(session, now = new Date()) {
  if (session.status === "cancelled") return "cancelled";
  if (now >= session.endsAt) return "completed";
  if (now >= session.startsAt) return "ongoing";
  return "scheduled";
}
