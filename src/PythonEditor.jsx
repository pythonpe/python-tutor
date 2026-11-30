import React, { useEffect, useRef, useState } from "react";
import { basicSetup } from "codemirror";
import { Annotation, Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { python, pythonLanguage } from "@codemirror/lang-python";
import { startCompletion } from "@codemirror/autocomplete";
import { pythonCompletions } from "./pythonCompletions.js";

const externalChange = Annotation.define();

export function PythonEditor({ value, onChange, disabled = false, readOnly = false }) {
  const container = useRef(null);
  const editor = useRef(null);
  const current = useRef({ value, onChange });
  current.current = { value, onChange };
  const access = useRef(new Compartment());
  const completion = useRef(null);
  const [status, setStatus] = useState("idle");
  useEffect(() => {
    const adapter = pythonCompletions(setStatus);
    completion.current = adapter;
    const view = new EditorView({
      parent: container.current,
      state: EditorState.create({
        doc: current.current.value,
        extensions: [
          basicSetup,
          python(),
          indentUnit.of("    "),
          keymap.of([indentWithTab]),
          pythonLanguage.data.of({ autocomplete: adapter.source }),
          access.current.of([]),
          EditorView.contentAttributes.of({
            "aria-label": "Código Python",
            "aria-multiline": "true",
            "data-python-draft": "",
            spellcheck: "false",
          }),
          EditorView.updateListener.of((update) => {
            if (update.transactions.some((transaction) => transaction.docChanged && !transaction.annotation(externalChange))) {
              current.current.onChange?.(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    editor.current = view;
    return () => { adapter.destroy(); view.destroy(); editor.current = null; };
  }, []);
  useEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== value) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: value },
        annotations: externalChange.of(true),
      });
    }
  }, [value]);
  useEffect(() => {
    editor.current?.dispatch({ effects: access.current.reconfigure([
      EditorState.readOnly.of(disabled || readOnly),
      EditorView.editable.of(!disabled && !readOnly),
      EditorView.contentAttributes.of({ tabindex: disabled ? "-1" : "0" }),
      EditorView.contentAttributes.of({ "aria-disabled": String(disabled), "aria-readonly": String(readOnly || disabled) }),
    ]) });
  }, [disabled, readOnly]);
  return (
    <div className="python-code-editor">
      <div className="code-area" ref={container} />
      {!readOnly && (status === "loading" || status === "error") && (
        <div className="completion-status" aria-live="polite">
          {status === "loading" ? "Preparando autocompletado…" : "Autocompletado por tipos no disponible."}
          {status === "error" && <button className="secondary" disabled={disabled} onClick={() => {
            completion.current.retry();
            editor.current.focus();
            startCompletion(editor.current);
          }}>Reintentar</button>}
        </div>
      )}
    </div>
  );
}
