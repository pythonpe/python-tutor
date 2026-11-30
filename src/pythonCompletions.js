import { syntaxTree } from "@codemirror/language";

// A small adapter: Jedi does all Python analysis; CodeMirror owns the menu.
export function pythonCompletions(onStatus) {
  let worker;
  let sequence = 0;
  let failed = false;
  const pending = new Map();
  const destroy = () => {
    worker?.terminate();
    worker = null;
    for (const { resolve, timer } of pending.values()) {
      clearTimeout(timer);
      resolve(null);
    }
    pending.clear();
  };
  const fail = () => {
    failed = true;
    destroy();
    onStatus("error");
  };
  const request = (data) => {
    if (failed) return Promise.resolve(null);
    if (!worker) {
      onStatus("loading");
      try {
        worker = new Worker(new URL("python-completion-worker.js", document.baseURI));
        worker.onerror = fail;
        worker.onmessage = ({ data }) => {
          if (data.error) { fail(); return; }
          const entry = pending.get(data.id);
          if (!entry) return;
          clearTimeout(entry.timer);
          pending.delete(data.id);
          onStatus("ready");
          entry.resolve(data.options);
        };
      } catch { fail(); return Promise.resolve(null); }
    }
    return new Promise((resolve) => {
      const id = ++sequence;
      pending.set(id, { resolve, timer: setTimeout(fail, 45000) });
      worker.postMessage({ id, ...data });
    });
  };
  return {
    destroy,
    retry() { failed = false; onStatus("idle"); },
    async source(context) {
      const node = syntaxTree(context.state).resolveInner(context.pos, -1);
      if (/String|Comment/.test(node.name)) return null;
      const word = context.matchBefore(/[\p{L}\p{N}_]+/u);
      if (!context.explicit && !word && context.state.sliceDoc(context.pos - 1, context.pos) !== ".") return null;
      const line = context.state.doc.lineAt(context.pos);
      const options = await request({
        code: context.state.doc.toString(),
        line: line.number,
        // Jedi uses Unicode code points, CodeMirror uses UTF-16 offsets.
        column: Array.from(line.text.slice(0, context.pos - line.from)).length,
      });
      if (context.aborted || !options) return null;
      const types = { function: "function", class: "class", module: "namespace", instance: "variable", param: "variable", statement: "variable", keyword: "keyword" };
      return {
        from: word?.from ?? context.pos,
        options: options.map((option) => ({ ...option, type: types[option.type] ?? "variable" })),
        validFor: /^[\p{L}\p{N}_]*$/u,
      };
    },
  };
}
