import { useEffect, useId, useRef, useState } from "react";
import { useTheme } from "@mui/material";
import { formatDay } from "../../utils/schoolDates.js";

// Series colours validated with the dataviz palette checker against each
// theme's paper surface (light #ffffff, dark #19283a): lightness band, chroma
// floor and ≥3:1 contrast all pass.
const seriesColor = { light: "#1459ae", dark: "#4f97f2" };
const height = 240;
const pad = { top: 16, right: 16, bottom: 36, left: 40 };
const ticks = [0, 25, 50, 75, 100];

const shortDate = (key) => formatDay(key, { day: "numeric", month: "short" });

/**
 * One series over time: each published assessment's percentage, in date order.
 * Single series, so no legend box; the panel heading names it. Values are also
 * listed in the subject tables (the table view).
 */
export function TrendChart({ points, passPercent }) {
  const theme = useTheme();
  const mode = theme.palette.mode === "dark" ? "dark" : "light";
  const box = useRef(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState(null);
  const descId = useId();

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) =>
      setWidth(Math.max(280, Math.round(entry.contentRect.width))),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const x = (i) =>
    pad.left +
    (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (p) => pad.top + innerH - (p / 100) * innerH;
  const path = points
    .map(
      (p, i) =>
        (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p.percentage).toFixed(1),
    )
    .join(" ");
  const every = Math.max(1, Math.ceil(points.length / Math.floor(innerW / 64)));
  const surface = theme.palette.background.paper;
  const ink = theme.palette.text.secondary;
  const grid = theme.palette.divider;
  const color = seriesColor[mode];
  const latest = points.at(-1);

  function nearest(clientX) {
    const rect = box.current.getBoundingClientRect();
    const px = clientX - rect.left;
    let best = 0;
    points.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
    });
    return best;
  }
  function onKey(e) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const last = points.length - 1;
    setActive((cur) => {
      const at = cur ?? (e.key === "ArrowLeft" ? last + 1 : -1);
      if (e.key === "Home") return 0;
      if (e.key === "End") return last;
      return Math.min(
        last,
        Math.max(0, at + (e.key === "ArrowRight" ? 1 : -1)),
      );
    });
  }

  const point = active === null ? null : points[active];
  const tipLeft = point ? Math.min(Math.max(x(active), 90), width - 90) : 0;

  return (
    <div className="trend-chart" ref={box}>
      <p id={descId} className="visually-hidden">
        {points.length} published{" "}
        {points.length === 1 ? "assessment" : "assessments"} from{" "}
        {shortDate(points[0].date)} to {shortDate(latest.date)}. Latest:{" "}
        {latest.name}, {latest.percentage}%. Pass mark {passPercent}%. Use the
        left and right arrow keys to read each result.
      </p>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label="Results over time"
        aria-describedby={descId}
        tabIndex={0}
        onKeyDown={onKey}
        onPointerMove={(e) => setActive(nearest(e.clientX))}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={y(t)}
              y2={y(t)}
              stroke={grid}
              strokeWidth="1"
            />
            <text
              x={pad.left - 8}
              y={y(t) + 4}
              textAnchor="end"
              fill={ink}
              fontSize="12"
            >
              {t}%
            </text>
          </g>
        ))}
        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={y(passPercent)}
          y2={y(passPercent)}
          stroke={ink}
          strokeWidth="1"
        />
        <text
          x={width - pad.right}
          y={y(passPercent) - 6}
          textAnchor="end"
          fill={ink}
          fontSize="12"
        >
          Pass mark {passPercent}%
        </text>
        {points.map(
          (p, i) =>
            i % every === 0 && (
              <text
                key={p.id}
                x={x(i)}
                y={height - 12}
                textAnchor="middle"
                fill={ink}
                fontSize="12"
              >
                {shortDate(p.date)}
              </text>
            ),
        )}
        {point && (
          <line
            x1={x(active)}
            x2={x(active)}
            y1={pad.top}
            y2={pad.top + innerH}
            stroke={ink}
            strokeWidth="1"
          />
        )}
        {points.length > 1 && (
          <path
            d={path}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}
        {points.map((p, i) => (
          <circle
            key={p.id}
            cx={x(i)}
            cy={y(p.percentage)}
            r={active === i ? 6 : 4}
            fill={color}
            stroke={surface}
            strokeWidth="2"
          />
        ))}
      </svg>
      {point && (
        <div
          className="chart-tooltip"
          style={{ left: tipLeft }}
          aria-hidden="true"
        >
          <strong>{point.percentage}%</strong>
          <span>{point.name}</span>
          <span>
            {point.subjectCode} · {shortDate(point.date)}
          </span>
        </div>
      )}
      {point && (
        <p className="visually-hidden" aria-live="polite">
          {point.name}, {point.subjectCode}, {shortDate(point.date)}:{" "}
          {point.percentage}%
        </p>
      )}
    </div>
  );
}
