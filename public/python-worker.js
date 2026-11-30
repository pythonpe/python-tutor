/* The interpreter lives off the UI thread. All runtime assets ship with the site. */
let output = "";
let errors = "";
let running = false;
let pendingInput;
let inputId = 0;
const interactiveInput = typeof WebAssembly.Suspending === "function" &&
  typeof WebAssembly.promising === "function";
const workerUrl = new URL(self.location.href);
const useIOSRuntime = workerUrl.searchParams.get("runtime") === "ios";
const runtime = useIOSRuntime ? "runtime-ios" : "runtime";
const append = (current, text) => (current + text + "\n").slice(0, 20000);
const options = {
  indexURL: new URL(`./${runtime}/`, workerUrl).href,
  stdout: (text) => {
    output = append(output, text);
  },
  stderr: (text) => {
    errors = append(errors, text);
  },
  stdin: () => null,
};

async function loadRuntime() {
  if (useIOSRuntime) {
    const { loadPyodide } = await import("./runtime-ios/pyodide.mjs");
    return loadPyodide(options);
  }
  importScripts("./runtime/pyodide.js");
  return self.loadPyodide(options);
}

const ready = loadRuntime().then((python) => {
  if (interactiveInput) {
    python.registerJsModule("_tutor_console", {
      request_input: (prompt) => new Promise((resolve) => {
        const id = ++inputId;
        pendingInput = { id, resolve };
        postMessage({ type: "input-request", id, prompt, output: output.trimEnd() });
      }),
    });
    python.runPython(`
import builtins, sys
from pyodide.ffi import run_sync
from _tutor_console import request_input

_original_input = builtins.input

def _interactive_input(prompt="", /):
    if sys.stdin is not sys.__stdin__:
        return _original_input(prompt)
    prompt = str(prompt)
    sys.stdout.write(prompt)
    sys.stdout.flush()
    return run_sync(request_input(prompt))
`);
  }
  return python;
});
ready
  .then(() => postMessage({ type: "ready", interactiveInput }))
  .catch((error) => postMessage({ type: "load-error", error: String(error) }));
function flushStreams(python) {
  // Pyodide's batched handlers emit partial lines only when the fd is synced.
  python.runPython(
    "import sys, os; sys.stdout.flush(); sys.stderr.flush(); os.fsync(1); os.fsync(2)",
  );
}

self.onmessage = async ({ data }) => {
  if (data.type === "input-answer") {
    if (pendingInput && data.id === pendingInput.id && typeof data.answer === "string") {
      const { resolve } = pendingInput;
      pendingInput = null;
      resolve(data.answer);
    }
    return;
  }
  if (running || data.type !== "run") return;
  running = true;
  const { code, check, input = "" } = data;
  let namespace;
  try {
    const python = await ready;
    // Discard any pending runtime initialization output before this attempt.
    flushStreams(python);
    output = "";
    errors = "";
    namespace = python.globals.get("dict")();
    if (interactiveInput) {
      python.runPython("sys.stdin = sys.__stdin__; builtins.input = _interactive_input");
    } else {
      const lines = input.match(/[^\n]*\n|[^\n]+$/g) || [];
      let nextLine = 0;
      // Supply one line at a time so Python cannot buffer later answers.
      python.setStdin({ stdin: () => lines[nextLine++] ?? null });
      // Discard the previous text stream's buffer without closing fd 0.
      python.runPython("import sys, os; sys.stdin = os.fdopen(0, encoding='utf-8', closefd=False)");
    }
    try {
      const result = await python.runPythonAsync(code, { globals: namespace });
      result?.destroy?.();
    } finally {
      if (interactiveInput) python.runPython("builtins.input = _original_input");
      // Capture partial output before checking work or reporting a Python error.
      flushStreams(python);
    }
    namespace.set("_output", output.trimEnd());
    let passed = false;
    // A missing variable is incorrect work, not a program execution error.
    try {
      passed = Boolean(
        python.runPython(`bool(${check})`, { globals: namespace }),
      );
    } catch {
      passed = false;
    }
    postMessage({
      type: "result",
      output: output.trimEnd(),
      error: errors.trimEnd(),
      passed: passed && !errors,
    });
  } catch (error) {
    postMessage({
      type: "result",
      output: output.trimEnd(),
      error: String(error),
      passed: false,
    });
  } finally {
    pendingInput = null;
    running = false;
    namespace?.destroy();
  }
};
