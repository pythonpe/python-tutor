import React, { useId, useMemo, useRef, useState } from "react";
import { highlightPython, PythonTokens } from "./PythonTokens.jsx";

const completions = [
  "False", "None", "True", "abs", "all", "and", "any", "as", "assert", "async",
  "await", "bool", "break", "case", "class", "continue", "def", "del", "dict", "elif",
  "else", "enumerate", "except", "filter", "finally", "float", "for", "from",
  "global", "if", "import", "in", "input", "int", "is", "isinstance", "lambda",
  "len", "list", "map", "match", "max", "min", "nonlocal", "not", "open", "or", "pass",
  "print", "raise", "range", "repr", "return", "round", "set", "sorted", "str",
  "sum", "try", "tuple", "type", "while", "with", "yield", "zip",
];

function isCodeAt(tokens, position) {
  let offset = 0;
  function visit(nodes, isCode) {
    for (const node of nodes) {
      if (node.type === "text") {
        offset += node.value.length;
        if (position < offset) return isCode;
      } else {
        const classes = node.properties.className;
        const nestedCode = isCode && !classes.includes("hljs-comment") && !classes.includes("hljs-string");
        const found = visit(node.children, nestedCode);
        if (found !== undefined) return found;
      }
    }
  }
  return visit(tokens, true);
}

export function PythonEditor({ value, onChange, disabled }) {
  const area = useRef(null);
  const textarea = useRef(null);
  const listId = useId();
  const [word, setWord] = useState(null);
  const [selected, setSelected] = useState(0);
  const tokens = useMemo(() => highlightPython(value), [value]);
  const suggestions = !disabled && word && word.value === value &&
    !completions.includes(word.prefix) && isCodeAt(tokens, word.start)
    ? completions.filter((option) => option.startsWith(word.prefix)).slice(0, 6)
    : [];
  const active = suggestions.length > 0;

  function edit(event) {
    const input = event.currentTarget;
    const { value, selectionStart: caret, selectionEnd } = input;
    const prefix = value.slice(0, caret).match(/(?<![\p{ID_Continue}.])[A-Za-z_]\w{1,}$/u)?.[0];
    setWord(prefix && caret === selectionEnd && !event.nativeEvent.isComposing &&
      !/^\p{ID_Continue}/u.test(value.slice(caret))
      ? { value, prefix, start: caret - prefix.length, end: caret }
      : null);
    setSelected(0);
    onChange(value);
  }

  function replace(start, end, text) {
    const input = textarea.current;
    setWord(null);
    onChange(value.slice(0, start) + text + value.slice(end));
    requestAnimationFrame(() => {
      input.setSelectionRange(start + text.length, start + text.length);
    });
  }

  function handleKey(event) {
    if (event.nativeEvent.isComposing) return;
    if (active && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const direction = event.key === "ArrowUp" ? -1 : 1;
      setSelected((index) => (index + direction + suggestions.length) % suggestions.length);
    } else if (active && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setWord(null);
    } else if (active && !event.shiftKey && (event.key === "Enter" || event.key === "Tab")) {
      event.preventDefault();
      replace(word.start, word.end, suggestions[selected]);
    } else if (event.key === "Tab" && !event.shiftKey) {
      event.preventDefault();
      replace(event.currentTarget.selectionStart, event.currentTarget.selectionEnd, "    ");
    }
  }

  function syncScroll(event) {
    const { scrollLeft, scrollTop } = event.currentTarget;
    area.current.style.setProperty("--code-scroll-x", `-${scrollLeft}px`);
    area.current.style.setProperty("--code-scroll-y", `-${scrollTop}px`);
  }

  const lines = value.split("\n");
  return (
    <div className="code-area" ref={area}>
      <div className="line-numbers" aria-hidden="true" style={{ "--line-digits": String(lines.length).length }}>
        <div>{lines.map((_, index) => <div key={index}>{index + 1}</div>)}</div>
      </div>
      <div className="code-input">
        <pre className="code-highlight" aria-hidden="true"><code><PythonTokens tokens={tokens} />{"\n"}</code></pre>
        <textarea
          ref={textarea}
          aria-label="Código Python"
          aria-autocomplete="list"
          aria-controls={active ? listId : undefined}
          aria-activedescendant={active ? `${listId}-${selected}` : undefined}
          autoCapitalize="off"
          spellCheck={false}
          wrap="off"
          value={value}
          onChange={edit}
          onKeyDown={handleKey}
          onScroll={syncScroll}
          onBlur={() => setWord(null)}
          onSelect={(event) => {
            const { selectionStart, selectionEnd } = event.currentTarget;
            if (word && (selectionStart !== word.end || selectionEnd !== word.end)) setWord(null);
          }}
          disabled={disabled}
        />
        {active && (
          <ul id={listId} role="listbox" aria-label="Sugerencias de Python" className="code-suggestions">
            {suggestions.map((option, index) => (
              <li
                key={option}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === selected}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => replace(word.start, word.end, option)}
              >{option}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
