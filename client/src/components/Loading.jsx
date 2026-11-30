import { LinearProgress, Skeleton } from "@mui/material";

// Loading placeholders. Each one is a single polite status region whose text
// (visually hidden) names what is loading; the skeleton shapes are decorative.
// Skeletons fade in after a short delay so fast responses don't flash.

function Lines({ rows }) {
  return Array.from({ length: rows }, (_, i) => (
    <div key={i} className="skeleton-row">
      <Skeleton variant="text" width={i % 2 ? "52%" : "68%"} />
      <Skeleton variant="text" width={i % 2 ? "34%" : "42%"} />
    </div>
  ));
}
function Cards({ rows }) {
  return (
    <div className="skeleton-cards">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} variant="rounded" height={96} />
      ))}
    </div>
  );
}
function Table({ rows }) {
  return (
    <>
      <Skeleton variant="rounded" height={36} />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} variant="text" height={36} />
      ))}
    </>
  );
}
const shapes = {
  list: Lines,
  cards: Cards,
  table: Table,
  line: () => <Skeleton variant="text" width="40%" />,
};

/** Skeleton placeholder for a section, list, table or dialog body. */
export function LoadingBlock({
  label,
  variant = "list",
  rows = 3,
  panel = false,
}) {
  const Shape = shapes[variant] ?? Lines;
  return (
    <div
      role="status"
      className={"loading-block" + (panel ? " panel" : "")}
      data-variant={variant}
    >
      <span className="visually-hidden">{label}</span>
      <div aria-hidden="true" className="loading-shape">
        <Shape rows={rows} />
      </div>
    </div>
  );
}

/** Full-page placeholder while a route chunk or the session loads. */
export function PageLoader({ label = "Loading…" }) {
  return (
    <main className="page-content page-loader" role="status">
      <LinearProgress className="page-progress" aria-hidden="true" />
      <span className="visually-hidden">{label}</span>
      <div aria-hidden="true" className="loading-shape">
        <Skeleton variant="text" width="38%" height={56} />
        <div className="skeleton-cards">
          <Skeleton variant="rounded" height={112} />
          <Skeleton variant="rounded" height={112} />
          <Skeleton variant="rounded" height={112} />
        </div>
      </div>
    </main>
  );
}

/** "Thinking" indicator with animated dots (static when motion is reduced). */
export function ThinkingDots({ label = "Thinking…" }) {
  return (
    <p role="status" className="thinking">
      <span>{label}</span>
      <span className="thinking-dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
    </p>
  );
}
