import { choices, useAppearance } from "../theme/Appearance.jsx";
import { ChoiceField } from "../components/Controls.jsx";

export function Profile({ notify }) {
  const { preference, apply } = useAppearance();
  function change(value) {
    const previous = preference;
    const stored = apply(value);
    notify({
      message: stored
        ? "Appearance saved on this device."
        : "Appearance changed for this visit. Browser storage is unavailable.",
      undo: () => {
        const saved = apply(previous);
        notify({
          message: saved
            ? "Previous appearance restored."
            : "Previous appearance restored for this visit.",
        });
      },
    });
  }
  return (
    <section className="panel settings-panel">
      <h2>Display preferences</h2>
      <ChoiceField
        label="Appearance"
        value={preference}
        onChange={change}
        options={choices.map((value) => ({
          value,
          label:
            value === "system"
              ? "Use system setting"
              : value === "light"
                ? "Light"
                : "Dark",
        }))}
        helper="System follows your device’s light or dark appearance."
        fullWidth
      />
    </section>
  );
}
