import { useEffect, useRef, useState } from "react";

export function usePython(onResult, enabled = true) {
  const worker = useRef(null);
  const timer = useRef(null);
  const attempt = useRef(null);
  const receive = useRef(onResult);
  receive.current = onResult;
  const [status, setStatus] = useState("loading");
  const [generation, setGeneration] = useState(0);
  const [interactiveInput, setInteractiveInput] = useState(null);
  const [inputRequest, setInputRequest] = useState(null);

  function finish(message, failed = false) {
    clearTimeout(timer.current);
    attempt.current = null;
    setInputRequest(null);
    setStatus(failed ? "error" : "ready");
    receive.current(message);
  }

  function fail(error) {
    worker.current?.terminate();
    worker.current = null;
    finish({ passed: false, output: "", error }, true);
  }

  function startRunTimer(active) {
    active.startedAt = performance.now();
    timer.current = setTimeout(() => fail(
      "La ejecución superó 10 segundos. Revisa si hay un bucle infinito y reinicia Python.",
    ), active.remaining);
  }

  useEffect(() => {
    if (!enabled) return;
    setStatus("loading");
    setInteractiveInput(null);
    setInputRequest(null);
    const workerUrl = new URL("python-worker.js", document.baseURI);
    // The version that fixes interactive input on iOS runs in module workers.
    const useIOSRuntime = /iPhone|iPad|iPod/.test(navigator.userAgent) &&
      typeof WebAssembly.Suspending === "function" &&
      typeof WebAssembly.promising === "function";
    if (useIOSRuntime) workerUrl.searchParams.set("runtime", "ios");
    const instance = new Worker(workerUrl, { type: useIOSRuntime ? "module" : "classic" });
    worker.current = instance;
    timer.current = setTimeout(
      () => fail("No se pudo cargar Python. Comprueba la conexión y vuelve a intentarlo."),
      45000,
    );
    instance.onmessage = ({ data }) => {
      if (worker.current !== instance) return;
      const active = attempt.current;
      if (data.type === "load-error") {
        fail("No se pudo cargar Python. Vuelve a intentarlo.");
      } else if (data.type === "ready") {
        clearTimeout(timer.current);
        setInteractiveInput(data.interactiveInput ?? null);
        setStatus("ready");
      } else if (data.type === "input-request" && active && !active.input) {
        clearTimeout(timer.current);
        active.remaining = Math.max(0, active.remaining - (performance.now() - active.startedAt));
        active.input = data;
        setInputRequest(data);
      } else if (data.type !== "input-request" && active) {
        finish(data);
      }
    };
    instance.onerror = () => {
      if (worker.current === instance) fail("No se pudo iniciar Python. Vuelve a intentarlo.");
    };
    return () => {
      if (worker.current === instance) {
        worker.current = null;
        clearTimeout(timer.current);
        attempt.current = null;
      }
      instance.terminate();
    };
  }, [generation, enabled]);

  function run(code, check, input) {
    if (status !== "ready" || !worker.current || attempt.current) return;
    const active = { remaining: 10000 };
    attempt.current = active;
    setStatus("running");
    worker.current.postMessage({ type: "run", code, check, input });
    startRunTimer(active);
  }

  function answerInput(answer) {
    const active = attempt.current;
    if (!active?.input || !worker.current) return;
    worker.current.postMessage({ type: "input-answer", id: active.input.id, answer });
    active.input = null;
    setInputRequest(null);
    startRunTimer(active);
  }

  function restart() {
    clearTimeout(timer.current);
    attempt.current = null;
    worker.current?.terminate();
    worker.current = null;
    setInputRequest(null);
    setStatus("loading");
    setGeneration((value) => value + 1);
  }

  function stop() {
    restart();
    receive.current({
      passed: false,
      output: "",
      error: "Ejecución detenida. Puedes corregir tu código y volver a intentarlo.",
    });
  }
  return { status, run, restart, stop, interactiveInput, inputRequest, answerInput };
}
