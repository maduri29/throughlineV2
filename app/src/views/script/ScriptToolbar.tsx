import { useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Search,
  Upload,
  X,
} from "lucide-react";
import ScriptDownloads from "../ScriptDownloads";
import { useGraphStore } from "../../store";
import ScriptTypographyMenu from "./ScriptTypographyMenu";
import type { ScriptTypographyState } from "./scriptTypography";
import type { GraphNode } from "../../types";
import {
  applyPrefixToSlug,
  applyTodToSlug,
  getInitialSlugDraft,
  parseSceneHeading,
} from "./scriptHeading";
import { slugFor } from "../../data/fountain";
import { bem, btn, groupSequence, useOutsideClose, type SequenceItem } from "./scriptWorkspace";

type Props = {
  slug: string;
  scene?: GraphNode;
  onPatchScene?: (patch: Partial<GraphNode>, locationName?: string) => void;
  typography: ScriptTypographyState;
  onTypographyChange: (next: ScriptTypographyState) => void;
  onInsertCueSnippet?: () => void;
  sequence: SequenceItem[];
  effectiveSceneId: string | null;
  onSelectScene: (id: string) => void;
  locationBySceneId: Map<string, string>;
};

const PRESETS = [
  [
    "Prefix:",
    ["INT.", "EXT.", "INT./EXT."],
    (c: string, v: string) => applyPrefixToSlug(c, v as "INT." | "EXT." | "INT./EXT."),
  ],
  ["Time:", ["DAY", "NIGHT", "DAWN", "DUSK", "CONTINUOUS"], applyTodToSlug],
] as const;

export default function ScriptToolbar(props: Props) {
  const { slug, scene, onPatchScene, sequence, onSelectScene } = props;
  const [importNote, setImportNote] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ title: string; slug: string } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const fileInput = useRef<HTMLInputElement | null>(null);
  const editRef = useRef<HTMLDivElement | null>(null);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const closePicker = () => setPickerOpen(false);
  const stopEdit = () => setDraft(null);
  const togglePicker = () => setPickerOpen((p) => !p);
  const pick = (id: string) => {
    onSelectScene(id);
    closePicker();
  };
  useOutsideClose(pickerOpen, pickerRef, closePicker);
  useOutsideClose(Boolean(draft), editRef, stopEdit, false, "pointerdown");

  const idx = sequence.findIndex((item) => item.scene.id === props.effectiveSceneId);
  const total = sequence.length;
  const container = idx >= 0 ? sequence[idx]?.container : undefined;
  const prev = idx > 0 ? sequence[idx - 1]?.scene : undefined;
  const next = idx >= 0 && idx < total - 1 ? sequence[idx + 1]?.scene : undefined;
  const onFile = async () => {
    const f = fileInput.current?.files?.[0];
    fileInput.current!.value = "";
    if (!f) return;
    const n = useGraphStore.getState().importFountain(await f.text());
    setImportNote(n > 0 ? `Imported ${n} scene${n === 1 ? "" : "s"}` : "No scenes found");
    setTimeout(() => setImportNote(null), 4000);
  };
  const startEdit = () => {
    if (scene && onPatchScene)
      setDraft({ title: scene.title || "", slug: getInitialSlugDraft(slug, scene) });
  };
  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scene || !onPatchScene || !draft) return setDraft(null);
    const { intExt, tod, location } = parseSceneHeading(draft.slug, scene);
    const st = scene.storyTime;
    const storyTime =
      tod !== undefined
        ? { ...st, storyDay: st?.storyDay ?? null, eraLabel: st?.eraLabel ?? null, tod }
        : undefined;
    setDraft(null);
    onPatchScene(
      {
        title: draft.title.trim() || scene.title || "Untitled Scene",
        ...(intExt && { intExt }),
        ...(storyTime && { storyTime }),
      },
      location?.trim() || undefined,
    );
  };
  const onEditKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setDraft(null);
    }
  };
  const groupedPicker = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return groupSequence(sequence, "Ungrouped", ({ scene: s }, index, _ep, _id, title) => {
      const loc =
        props.locationBySceneId.get(s.id) ??
        (s.title && !s.title.toLowerCase().startsWith("new scene") ? s.title : null);
      const slugText = slugFor(s, loc);
      return q && ![s.title, title, slugText].some((v) => v.toLowerCase().includes(q))
        ? null
        : { scene: s, index, slugText };
    });
  }, [sequence, pickerQuery, props.locationBySceneId]);

  const navBtn = (s: GraphNode | undefined, dir: -1 | 1) => {
    const Icon = dir < 0 ? ChevronLeft : ChevronRight;
    const lbl = dir < 0 ? "Previous" : "Next";
    const tip = s
      ? `${lbl}: #${idx + (dir < 0 ? 0 : 2)} ${s.title}`
      : dir < 0
        ? "First scene"
        : "Last scene";
    return (
      <button
        {...btn("tln-icon-btn", () => s && onSelectScene(s.id), tip, !s)}
        aria-label={`${lbl} scene`}
      >
        <Icon size={16} aria-hidden="true" />
      </button>
    );
  };
  const field = (isSlug?: boolean) => {
    const id = isSlug ? "tln-slug-heading-input" : "tln-slug-title-input";
    const k = isSlug ? "slug" : "title";
    return (
      <div className="tln-slug-edit__field">
        <label className="tln-slug-edit__field-label" htmlFor={id}>
          {isSlug ? "Screenplay Heading (Slugline)" : "Scene Title (Outline)"}
        </label>
        <input
          id={id}
          autoFocus={!isSlug}
          className={bem("tln-slug-edit__input", isSlug, "--slug")}
          aria-label={isSlug ? "Scene Heading" : "Scene Title"}
          placeholder={isSlug ? "e.g. INT. COFFEE SHOP - DAY" : "Scene name (e.g. The Coffee Shop)"}
          value={draft![k]}
          onChange={(e) => setDraft((d) => d && { ...d, [k]: e.target.value })}
          onKeyDown={onEditKey}
        />
      </div>
    );
  };

  const keepFocus = (e: React.PointerEvent) => e.preventDefault();
  const applyChip = (fn: (c: string, v: string) => string, v: string) =>
    setDraft((d) => d && { ...d, slug: fn(d.slug, v) });
  const picker = pickerOpen && (
    <div className="tln-script__scene-picker-popover" role="dialog" aria-label="Jump to scene">
      <div className="tln-script__picker-search">
        <Search size={13} aria-hidden="true" />
        <input
          autoFocus
          placeholder="Jump to scene or episode..."
          aria-label="Search scene to jump to"
          value={pickerQuery}
          onChange={(e) => setPickerQuery(e.target.value)}
        />
      </div>
      <div className="tln-script__picker-scroll">
        {groupedPicker.length === 0 ? (
          <div className="tln-script__picker-empty">No matching scenes</div>
        ) : (
          groupedPicker.map((grp) => (
            <div key={grp.id} className="tln-script__picker-group">
              <div className="tln-script__picker-group-title">{grp.title}</div>
              {grp.items.map((it) => (
                <button
                  key={it.scene.id}
                  {...btn(bem("tln-script__picker-row", it.scene.id === scene?.id), () =>
                    pick(it.scene.id),
                  )}
                >
                  <span className="tln-script__picker-num">#{it.index + 1}</span>
                  <span className="tln-script__picker-name">{it.scene.title || "Untitled"}</span>
                  <span className="tln-script__picker-slug">{it.slugText}</span>
                </button>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );

  const editTip = "Edit scene title and heading";
  const bannerTip = onPatchScene ? "Click to rename scene title and heading" : "Scene heading";
  const headingSlot = draft ? (
    <form className="tln-slug-edit-form" onSubmit={saveEdit}>
      <div className="tln-slug-edit__header">
        <span className="tln-slug-edit__title">Edit Scene Title & Heading</span>
        <div className="tln-slug-edit__actions">
          <button
            {...btn(
              "tln-slug-edit__btn tln-slug-edit__btn--cancel",
              stopEdit,
              "Cancel editing (Escape)",
            )}
            aria-label="Cancel editing"
          >
            <X size={14} aria-hidden="true" />
            <span>Cancel</span>
          </button>
          <button
            type="submit"
            className="tln-slug-edit__btn tln-slug-edit__btn--save"
            title="Save changes (Enter)"
            aria-label="Save changes"
          >
            <Check size={14} aria-hidden="true" />
            <span>Save</span>
          </button>
        </div>
      </div>
      <div className="tln-slug-edit__inputs-grid">
        {field()}
        {field(true)}
      </div>
      <div className="tln-slug-edit__presets" role="group" aria-label="Heading quick presets">
        {PRESETS.map(([label, items, apply]) => (
          <div key={label} className="tln-slug-edit__presets-group">
            <span className="tln-slug-edit__presets-label">{label}</span>
            {items.map((val) => (
              <button
                key={val}
                {...btn("tln-slug-chip", () => applyChip(apply, val))}
                onPointerDown={keepFocus}
              >
                {val}
              </button>
            ))}
          </div>
        ))}
      </div>
    </form>
  ) : (
    <div className="tln-slug-banner">
      <button {...btn("tln-slug-banner__content", startEdit)} title={bannerTip}>
        <span className="tln-slug-banner__badge">{idx >= 0 ? `#${idx + 1}` : "SCENE"}</span>
        <span className="tln-slug-banner__title">{scene?.title || "Untitled Scene"}</span>
        <span className="tln-slug-banner__sep" aria-hidden="true">
          {"·"}
        </span>
        <span className="tln-slug-banner__slug">{slug || "INT. UNTITLED - DAY"}</span>
      </button>
      {onPatchScene && (
        <button {...btn("tln-slug-banner__edit-btn", startEdit, editTip)}>
          <Pencil size={13} aria-hidden="true" />
          <span>Edit</span>
        </button>
      )}
    </div>
  );

  const pickerAria = `Current scene: ${idx >= 0 ? idx + 1 : 1} of ${total}. Click to jump`;
  const pickerNum = idx >= 0 ? `#${idx + 1}/${total}` : "Scene";
  return (
    <div className="tln-script__toolbar">
      <div className="tln-script__toolbar-bar">
        <div className="tln-script__scene-nav">
          {navBtn(prev, -1)}
          <div className="tln-script__scene-picker-wrap" ref={pickerRef}>
            <button
              {...btn("tln-script__scene-picker-btn", togglePicker, "Jump to scene or episode")}
              aria-expanded={pickerOpen}
              aria-label={pickerAria}
            >
              <span className="tln-script__scene-picker-num">{pickerNum}</span>
              {container && <span className="tln-script__scene-picker-ep">{container.title}</span>}
              <ChevronDown
                size={12}
                className="tln-script__scene-picker-caret"
                aria-hidden="true"
              />
            </button>
            {picker}
          </div>
          {navBtn(next, 1)}
        </div>
        <div className="tln-script__tool-actions">
          <ScriptTypographyMenu
            typography={props.typography}
            onChange={props.onTypographyChange}
            onInsertCueSnippet={props.onInsertCueSnippet}
            compact
          />
          <button
            type="button"
            className="tln-icon-btn"
            onClick={() => fileInput.current?.click()}
            title="Import screenplay (.fountain, .txt)"
            aria-label="Import screenplay"
          >
            <Upload size={15} aria-hidden="true" />
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".fountain,.txt,text/plain"
            hidden
            onChange={onFile}
          />
          <ScriptDownloads typography={props.typography} iconOnly />
          {importNote && <span className="tln-script__note">{importNote}</span>}
        </div>
      </div>
      <div className="tln-script__heading-slot" ref={editRef}>
        {headingSlot}
      </div>
    </div>
  );
}
