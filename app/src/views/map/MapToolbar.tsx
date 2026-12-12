import { useState } from "react";
import { ADDABLE, CHIPS, type Chip, type Filters } from "./mapLayout";

type AddableType = (typeof ADDABLE)[number];

type MapToolbarProps = {
  filters: Filters;
  onReset: () => void;
  onToggleFilter: (chip: Chip) => void;
  onAddNodeType: (type: AddableType) => void;
};

export default function MapToolbar({
  filters,
  onReset,
  onToggleFilter,
  onAddNodeType,
}: MapToolbarProps) {
  const [addOpen, setAddOpen] = useState(false);

  return (
    <div className="tln-chips">
      {CHIPS.map((c) => (
        <button
          key={c}
          aria-pressed={filters[c]}
          className={`tln-chip${filters[c] ? "" : " tln-chip--off"}`}
          onClick={() => onToggleFilter(c)}
        >
          <span className="map-dot" style={{ backgroundColor: `var(--${c})` }} />
          {c.charAt(0).toUpperCase() + c.slice(1)}
        </button>
      ))}
      {CHIPS.some((chip) => !filters[chip]) && (
        <button className="tln-chip" onClick={onReset}>
          Show all
        </button>
      )}
      <div
        className="tln-addmenu"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setAddOpen(false);
            e.currentTarget.querySelector("button")?.focus();
          }
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setAddOpen(false);
        }}
      >
        <button
          className="tln-chip tln-addmenu__btn"
          title="Add entity"
          aria-expanded={addOpen}
          onClick={() => setAddOpen((o) => !o)}
        >
          + Add
        </button>
        {addOpen ? (
          <div className="tln-addmenu__list">
            {ADDABLE.map((t) => (
              <button
                key={t}
                className="tln-addmenu__opt"
                onClick={() => {
                  onAddNodeType(t);
                  setAddOpen(false);
                }}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
