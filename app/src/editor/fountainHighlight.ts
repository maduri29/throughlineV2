// CodeMirror 6 live decorations driven by data/fountain.ts line rules.
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view";
import { classifySceneLines, findNoteRanges, type LineKind } from "../data/fountain";

const LINE_CLASS: Partial<Record<LineKind, string>> = {
  scene_heading: "tln-cm-heading",
  character: "tln-cm-cue",
  parenthetical: "tln-cm-paren",
  dialogue: "tln-cm-dlg",
  transition: "tln-cm-trans",
  centered: "tln-cm-center",
  lyric: "tln-cm-lyric",
  section: "tln-cm-section",
  synopsis: "tln-cm-synopsis",
  page_break: "tln-cm-break",
  boneyard: "tln-cm-boneyard",
};

const NOTE_MARK = Decoration.mark({ class: "tln-cm-note" });

function buildDecorations(view: EditorView): DecorationSet {
  const text = view.state.doc.toString();
  const ranges = [
    ...classifySceneLines(text).flatMap((line) => {
      const cls = LINE_CLASS[line.kind];
      return cls ? [Decoration.line({ class: cls }).range(line.from)] : [];
    }),
    ...findNoteRanges(text).flatMap((note) =>
      note.to > note.from ? [NOTE_MARK.range(note.from, note.to)] : [],
    ),
  ];
  return Decoration.set(ranges, true);
}

export const fountainSceneHighlighting = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }
    update(update: ViewUpdate): void {
      if (update.docChanged) this.decorations = buildDecorations(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);
