import { useState } from "react";
import { IconButton } from "@mui/material";
import { ChevronLeft, ChevronRight } from "lucide-react";

const zone = import.meta.env.VITE_SCHOOL_TIMEZONE || "Asia/Kolkata";
export function schoolDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const number = (key) => Number(parts.find((part) => part.type === key).value);
  return new Date(Date.UTC(number("year"), number("month") - 1, number("day")));
}
export const dateText = (date, options) =>
  date.toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
export function DayStamp({ date }) {
  return (
    <time className="day-stamp" dateTime={date.toISOString().slice(0, 10)}>
      <span className="stamp-month">
        {dateText(date, { month: "long", year: "numeric" })}
      </span>
      <strong>{date.getUTCDate()}</strong>
      <span>{dateText(date, { weekday: "long" })}</span>
    </time>
  );
}
export function Calendar({ today }) {
  const [offset, setOffset] = useState(0);
  const year = today.getUTCFullYear(),
    month = today.getUTCMonth() + offset;
  const first = new Date(Date.UTC(year, month, 1));
  const start = (first.getUTCDay() + 6) % 7;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const title = dateText(first, { month: "long", year: "numeric" });
  const weeks = Math.ceil((start + last) / 7);
  return (
    <section className="calendar panel" aria-label="School calendar">
      <div className="section-line">
        <h2 aria-live="polite">{title}</h2>
        <div className="calendar-controls">
          <IconButton
            aria-label="Previous month"
            onClick={() => setOffset(offset - 1)}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            aria-label="Next month"
            onClick={() => setOffset(offset + 1)}
          >
            <ChevronRight />
          </IconButton>
        </div>
      </div>
      <table aria-label={title}>
        <thead>
          <tr>
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <th key={d} scope="col">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: weeks }, (_, w) => (
            <tr key={w}>
              {Array.from({ length: 7 }, (_, i) => {
                const d = w * 7 + i - start + 1;
                const current = offset === 0 && d === today.getUTCDate();
                return (
                  <td key={i}>
                    {d >= 1 && d <= last && (
                      <span
                        className={current ? "today" : undefined}
                        aria-current={current ? "date" : undefined}
                      >
                        {d}
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
