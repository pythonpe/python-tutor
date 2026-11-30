// Analysis has its own interpreter so stopping/running an exercise cannot block it.
importScripts("./runtime/pyodide.js");
const ready = (async () => {
  const python = await loadPyodide({
    indexURL: new URL("./runtime/", self.location.href).href,
  });
  await python.loadPackage("jedi");
  python.runPython(`
import json
import jedi
from jedi.api.environment import InterpreterEnvironment
_completion_environment = InterpreterEnvironment()
def _complete_python(code, line, column):
    script = jedi.Script(code, environment=_completion_environment)
    return json.dumps([
        {"label": item.name, "detail": item.description, "type": item.type}
        for item in script.complete(line=line, column=column)
    ])
`);
  return python.globals.get("_complete_python");
})();
// Requests carry their own identity; initialization failure is reported per request.
ready.catch(() => {});
self.onmessage = async ({ data: { id, code, line, column } }) => {
  try {
    const complete = await ready;
    postMessage({ id, options: JSON.parse(complete(code, line, column)) });
  } catch (error) {
    postMessage({ id, error: String(error) });
  }
};
