import { useDispatch, useSelector } from "react-redux";
import { Users } from "lucide-react";
import { selectChild } from "../app/store.js";
import { ChoiceField } from "./Controls.jsx";

export const classLabel = (c) => "Grade " + c.grade + " · Section " + c.section;

/** The verified child currently selected by a parent (first child by default). */
export function useSelectedChild(kids = []) {
  const selectedId = useSelector((state) => state.dashboard.selectedChildId);
  return kids.find((c) => c.id === selectedId) || kids[0] || null;
}

export function ChildSwitcher({ kids }) {
  const dispatch = useDispatch();
  const child = useSelectedChild(kids);
  if (!child) return null;
  return (
    <section className="panel child-switcher" aria-label="Selected child">
      <Users aria-hidden="true" />
      {kids.length > 1 ? (
        <ChoiceField
          label="Showing schoolwork for"
          value={child.id}
          onChange={(id) => dispatch(selectChild(id))}
          options={kids.map((c) => ({
            value: c.id,
            label: c.name + " — " + classLabel(c.schoolClass),
          }))}
          fullWidth
        />
      ) : (
        <p>
          Showing schoolwork for <strong>{child.name}</strong>
        </p>
      )}
    </section>
  );
}
