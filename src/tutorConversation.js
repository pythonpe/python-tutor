import { buildRequest } from "./tutorContext.js";
import {
  loadHistory,
  saveHistory,
  removeHistory,
  requestHistory,
  historyConflict,
} from "./tutorHistory.js";
import { providerName, streamTutor } from "./tutorProviders.js";

const sameExchange = (item, scope) =>
  item.id === scope.id &&
  item.courseId === scope.courseId &&
  item.topicId === scope.topicId;

const recovery = (name) => ({
  key: `${name} rechazó la clave. Corrígela en Configuración del tutor.`,
  balance:
    `${name} indica saldo insuficiente. Revisa tu saldo y facturación en ${name} antes de reintentar.`,
  model:
    "El modelo ya no está disponible o no es compatible. Selecciona otro modelo explícitamente en Configuración del tutor.",
  context:
    `${name} rechazó la capacidad de contexto pese a la estimación. No se recortó ni reenvió nada. Reduce el mensaje o borrador en un mensaje nuevo, o selecciona un modelo con mayor ventana.`,
  rate: `${name} alcanzó el límite de solicitudes. Espera y reintenta explícitamente.`,
  safety: "Gemini detuvo la respuesta por sus filtros de seguridad.",
  timeout:
    "Se alcanzó el límite temporal de la respuesta. Puedes reintentar explícitamente.",
  service:
    `El servicio de ${name} no está disponible. Puedes reintentar explícitamente en unos momentos.`,
  network:
    "Se perdió la conexión de red. Revisa tu conexión y reintenta explícitamente.",
  rejected:
    "El servicio rechazó la solicitud. Revisa el acceso y el modelo en Configuración del tutor antes de reintentar.",
});

export function createConversationService() {
  let state = { ...loadHistory(), active: null, notice: "", recoveredExchanges: [] };
  let controller = null;
  const listeners = new Set();
  let deletionWarning = "";
  let persistenceEpoch = 0;
  const publish = (next, persist) => {
    const previous = state;
    const recoveryScope = next.active || previous.active;
    state = next;
    listeners.forEach((listener) => listener());
    if (next.exchanges === previous.exchanges) return;
    const changedCourses = new Set(
      [...previous.exchanges, ...next.exchanges]
        .filter((item) => !previous.exchanges.includes(item) || !next.exchanges.includes(item))
        .map((item) => item.courseId),
    );
    const epoch = persistenceEpoch;
    if (!navigator.locks) {
      state = { ...state, storageWarning: "No se puede proteger la conversación entre pestañas. Los cambios solo están disponibles en esta sesión." };
      listeners.forEach((listener) => listener());
      return;
    }
    return navigator.locks.request("python-tutor:learner", () => {
      if (epoch !== persistenceEpoch) return;
      const warning = persist
        ? persist(next.exchanges)
        : [...changedCourses].map((courseId) => saveHistory(next.exchanges, courseId)).find(Boolean) || "";
      if (warning === historyConflict) {
        persistenceEpoch++;
        const activeExchange = recoveryScope && (state.exchanges.find((exchange) => sameExchange(exchange, recoveryScope)) || next.exchanges.find((exchange) => sameExchange(exchange, recoveryScope)));
        const recovered = activeExchange && {
          ...activeExchange,
          attempts: activeExchange.attempts.map((attempt) =>
            attempt.status === "generating"
              ? { ...attempt, status: "incomplete", error: "Respuesta interrumpida por un conflicto. El texto está disponible solo en esta sesión y no se ha guardado." }
              : attempt,
          ),
        };
        controller?.abort();
        state = {
          ...state,
          ...loadHistory(),
          active: null,
          recoveredExchanges: recovered
            ? [...state.recoveredExchanges.filter((exchange) => exchange.id !== recovered.id), recovered]
            : state.recoveredExchanges,
          storageWarning: historyConflict,
        };
      } else {
        if (!warning) deletionWarning = "";
        state = { ...state, storageWarning: warning ? deletionWarning || warning : "" };
      }
      listeners.forEach((listener) => listener());
    }).catch(() => {
      state = { ...state, storageWarning: "No se puede proteger la conversación entre pestañas. Los cambios solo están disponibles en esta sesión." };
      listeners.forEach((listener) => listener());
    });
  };
  function update(scope, change) {
    publish({
      ...state,
      exchanges: state.exchanges.map((exchange) =>
        sameExchange(exchange, scope)
          ? {
              ...exchange,
              attempts: exchange.attempts.map((attempt, index) =>
                index === exchange.attempts.length - 1
                  ? { ...attempt, ...change }
                  : attempt,
              ),
            }
          : exchange,
      ),
    });
  }
  function cancel() {
    if (!state.active) return;
    const scope = state.active;
    controller?.abort();
    update(scope, {
      status: "incomplete",
      error:
        "Respuesta interrumpida. El parcial está incompleto. Cancelar el transporte no garantiza detener la facturación del proveedor.",
      errorKind: "interrupted",
    });
    publish({ ...state, active: null });
  }
  async function send({
    scope: topicScope,
    message,
    capture,
    config,
    exchangeId,
    onAccessIssue,
  }) {
    if (state.active || !message.trim()) return false;
    const { courseId, topicId } = topicScope;
    const captured = structuredClone(capture);
    const antecedents = requestHistory(state.exchanges, topicScope, exchangeId);
    let request;
    try {
      request = buildRequest({
        capture: captured,
        message,
        model: config.model,
        history: antecedents.history,
      });
    } catch (error) {
      publish({ ...state, notice: error.message });
      return false;
    }
    const id = exchangeId || crypto.randomUUID();
    const scope = { id, courseId, topicId };
    const attempt = {
      id: crypto.randomUUID(),
      text: "",
      status: "generating",
      error: "",
    };
    const exchange = {
      id,
      courseId,
      topicId,
      message,
      capture: captured,
      attempts: [attempt],
    };
    const current = new AbortController();
    controller = current;
    const topicExchanges = state.exchanges.filter(
      (item) => item.courseId === courseId && item.topicId === topicId,
    );
    const removedId =
      !exchangeId && topicExchanges.length >= 50 ? topicExchanges[0].id : null;
    const notices = [];
    if (removedId)
      notices.push(
        "Se eliminó el intercambio más antiguo de este tema: el historial local conserva hasta 50 intercambios, incluidos los incompletos.",
      );
    if (antecedents.omitted)
      notices.push(
        "Se omitieron antecedentes antiguos del envío: se incluyen como máximo los diez intercambios completos más recientes.",
      );
    if (request.omitted)
      notices.push(
        "Se omitieron antecedentes antiguos por capacidad del modelo, sin resumir ni recortar su contenido.",
      );
    await publish({
      ...state,
      exchanges: exchangeId
        ? state.exchanges.map((item) =>
            sameExchange(item, scope)
              ? { ...item, attempts: [...item.attempts, attempt] }
              : item,
          )
        : [
            ...state.exchanges.filter(
              (item) =>
                !(
                  item.courseId === courseId &&
                  item.topicId === topicId &&
                  item.id === removedId
                ),
            ),
            exchange,
          ],
      active: scope,
      notice: notices.join(" "),
    });
    if (current.signal.aborted || state.active !== scope) return false;
    const valid = () =>
      !current.signal.aborted &&
      controller === current &&
      state.active === scope;
    try {
      const { finishReason } = await streamTutor({
        config,
        ...request,
        signal: current.signal,
        onText(text) {
          if (valid()) {
            const entry = state.exchanges.find((item) =>
              sameExchange(item, scope),
            );
            update(scope, { text: entry.attempts.at(-1).text + text });
          }
        },
      });
      if (valid())
        update(scope, {
          status: finishReason === "stop" ? "complete" : "incomplete",
          errorKind:
            finishReason === "stop"
              ? ""
              : finishReason === "length"
                ? "output"
                : "unconfirmed",
          error:
            finishReason === "stop"
              ? ""
              : finishReason === "length"
                ? "Respuesta incompleta: se alcanzó el límite de salida. Puedes reintentar con la captura original; no se continúa automáticamente."
                : "Respuesta incompleta: no se confirmó una terminación normal.",
        });
    } catch (error) {
      if (valid()) {
        const messages = recovery(providerName(config.provider));
        const explanation = messages[error.kind] || messages.service;
        update(scope, {
          status: "incomplete",
          error: `Respuesta incompleta: ${explanation}`,
          errorKind: error.kind,
        });
        if (["key", "model"].includes(error.kind))
          onAccessIssue?.({ kind: error.kind, message: explanation });
      }
    } finally {
      current.abort();
      if (controller === current && state.active === scope)
        publish({ ...state, active: null });
    }
    return true;
  }
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send,
    reload({ clearRecovered } = {}) {
      persistenceEpoch++;
      const recoveredExchanges = clearRecovered === true
        ? []
        : clearRecovered
          ? state.recoveredExchanges.filter((item) => item.courseId !== clearRecovered)
          : state.recoveredExchanges;
      state = { ...state, ...loadHistory(), active: null, recoveredExchanges };
      listeners.forEach((listener) => listener());
    },
    retry({ scope, exchangeId, config, onAccessIssue }) {
      const exchange = state.exchanges.find((item) =>
        sameExchange(item, { id: exchangeId, ...scope }),
      );
      if (!exchange || exchange.attempts.at(-1).status !== "incomplete")
        return false;
      return send({ ...exchange, scope, exchangeId, config, onAccessIssue });
    },
    cancel,
    reset(courseId) {
      const active = state.active;
      if (courseId === undefined || active?.courseId === courseId) cancel();
      deletionWarning =
        "Se borraron todas las conversaciones en esta sesión, pero no se pudo borrar el historial guardado: podría reaparecer al recargar. La Configuración del tutor se conserva. Puedes seguir aprendiendo; permite el almacenamiento o borra los datos del sitio en tu navegador.";
      publish(
        {
          ...state,
          exchanges: state.exchanges.filter(
            (item) => courseId !== undefined && item.courseId !== courseId,
          ),
          notice: "",
        },
        () => removeHistory(courseId),
      );
      return state.storageWarning;
    },
    deleteTopic({ courseId, topicId }) {
      const active = state.active;
      if (active?.courseId === courseId && active.topicId === topicId) cancel();
      const exchanges = state.exchanges.filter(
        (item) => item.courseId !== courseId || item.topicId !== topicId,
      );
      deletionWarning =
        "Se borró la conversación de este tema en esta sesión, pero no se pudo guardar el borrado: el historial borrado podría reaparecer al recargar. Los demás temas, el progreso y la Configuración del tutor se conservan. Puedes seguir aprendiendo; permite el almacenamiento o borra los datos del sitio en tu navegador.";
      publish({
        ...state,
        exchanges,
        recoveredExchanges: state.recoveredExchanges.filter((item) => item.courseId !== courseId || item.topicId !== topicId),
        notice: "",
      }, () =>
        exchanges.some((item) => item.courseId === courseId)
          ? saveHistory(exchanges, courseId)
          : removeHistory(courseId),
      );
    },
  };
}
