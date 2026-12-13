// CodeMirror 6 Fountain editor (no history extension — global graph undo owns Mod-z).
import { defaultKeymap } from "@codemirror/commands";
import { EditorState, StateEffect } from "@codemirror/state";
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  type ViewUpdate,
} from "@codemirror/view";
import { useEffect, useRef } from "react";
import { fountainSceneHighlighting } from "./fountainHighlight";

const externalSync = StateEffect.define<boolean>();

type Props = {
  value: string;
  onChange: (text: string) => void;
  onBlur: () => void;
  className?: string;
};

export default function FountainEditor({ value, onChange, onBlur, className }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const cbRef = useRef({ onChange, onBlur });
  cbRef.current = { onChange, onBlur };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value,
        extensions: [
          keymap.of(defaultKeymap),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ spellcheck: "false" }),
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          fountainSceneHighlighting,
          EditorView.updateListener.of((update: ViewUpdate) => {
            if (
              !update.docChanged ||
              update.transactions.some((tr) => tr.effects.some((e) => e.is(externalSync)))
            )
              return;
            cbRef.current.onChange(update.state.doc.toString());
          }),
          EditorView.domEventHandlers({
            blur: () => {
              cbRef.current.onBlur();
              return false;
            },
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    const current = view?.state.doc.toString();
    if (!view || current === undefined || current === value) return;
    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
      effects: externalSync.of(true),
    });
  }, [value]);

  return <div ref={hostRef} className={className} />;
}
