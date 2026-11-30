import logo from "../assets/one_step_ahead_logo.webp";
import logoDark from "../assets/one_step_ahead_logo_dark.webp";
import emblem from "../assets/one_step_ahead_emblem.webp";
import emblemDark from "../assets/one_step_ahead_emblem_dark.webp";
import { useAppearance } from "../theme/Appearance.jsx";

/** Light-ink artwork for dark surfaces (dark theme, or a navy panel). */
function useOnDark(surface) {
  const mode = useAppearance()?.mode;
  return surface === "dark" || (surface !== "light" && mode === "dark");
}

/** The school logo (transparent), switching artwork for dark surfaces. */
export function SchoolBrand({ surface, className = "" }) {
  const onDark = useOnDark(surface);
  return (
    <span className={("school-brand " + className).trim()}>
      <img
        src={onDark ? logoDark : logo}
        alt="One Step Ahead"
        width="800"
        height="497"
        decoding="async"
      />
    </span>
  );
}

/** The climbing-figure emblem on its own, decorative (used by loaders). */
export function SchoolEmblem({ surface }) {
  const onDark = useOnDark(surface);
  return (
    <img
      src={onDark ? emblemDark : emblem}
      alt=""
      aria-hidden="true"
      width="256"
      height="341"
    />
  );
}
