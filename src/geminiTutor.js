import { EventSourceParserStream } from "eventsource-parser/stream";
import { AccessError } from "./openRouterAccess.js";

const api = "https://generativelanguage.googleapis.com/v1beta";
const pilotModels = new Map([
  ["models/gemini-3.5-flash-lite", "minimal"],
  ["models/gemini-3.8-flash", "low"],
  ["models/gemini-4-hydrogen", "low"],
]);

async function geminiRequest(path, key, signal, body) {
  return fetch(`${api}/${path}`, {
    method: body ? "POST" : "GET",
    credentials: "omit",
    headers: {
      "x-goog-api-key": key,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal,
  });
}

function failureKind(error, httpStatus) {
  const status = httpStatus ?? error?.code;
  const reason = error?.details?.find?.((detail) => detail?.reason)?.reason;
  const message = error?.message || "";
  if (status === 401 || reason === "API_KEY_INVALID" || reason === "API_KEY_EXPIRED")
    return "key";
  if (status === 403 && (reason === "API_KEY_SERVICE_BLOCKED" || reason === "API_KEY_HTTP_REFERRER_BLOCKED"))
    return "key";
  if (status === 404) return "model";
  if (status === 429 || error?.status === "RESOURCE_EXHAUSTED") return "rate";
  if (status === 400 && /input token|context (length|window)|too many tokens/i.test(message))
    return "context";
  if (status === 408 || status === 504) return "timeout";
  if (status >= 500) return "service";
  return "rejected";
}

export async function checkGeminiAccess(key, signal) {
  const models = [];
  const seenTokens = new Set();
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
  let pageToken;
  do {
    const params = new URLSearchParams({ pageSize: "100" });
    if (pageToken) params.set("pageToken", pageToken);
    let response;
    try {
      response = await geminiRequest(`models?${params}`, key, deadline);
    } catch (error) {
      if (signal.aborted) throw error;
      throw new AccessError("network", "No se pudo conectar con Google AI Studio. Reintenta la comprobación.");
    }
    const result = await response.json().catch(() => null);
    signal.throwIfAborted();
    if (response.status === 403 || failureKind(result?.error, response.status) === "key")
      throw new AccessError("credentials", "Google rechazó la clave o sus permisos. Revisa tu clave de Google AI Studio.");
    if (response.status === 429)
      throw new AccessError("service", "Google limitó las solicitudes del proyecto. Espera y vuelve a validar.");
    if (!response.ok || !Array.isArray(result?.models))
      throw new AccessError("service", "No se pudo leer el catálogo de Gemini. Reintenta la comprobación.");

    for (const model of result.models) {
      if (!pilotModels.has(model?.name) || !model.supportedGenerationMethods?.includes("generateContent"))
        continue;
      models.push({
        id: model.name,
        name: model.displayName || model.name,
        architecture: { input_modalities: ["text"], output_modalities: ["text"] },
        context_length: model.inputTokenLimit,
        input_token_limit: model.inputTokenLimit,
        supported_parameters: Number.isSafeInteger(model.outputTokenLimit) && model.outputTokenLimit > 0 ? ["max_tokens"] : [],
        top_provider: { max_completion_tokens: model.outputTokenLimit },
      });
    }
    pageToken = result.nextPageToken;
    if (pageToken && (typeof pageToken !== "string" || seenTokens.has(pageToken)))
      throw new AccessError("service", "El catálogo de Gemini devolvió una página no válida.");
    seenTokens.add(pageToken);
  } while (pageToken);
  return models;
}

export async function streamGeminiTutor({ config, messages, maxTokens, signal, onText }) {
  const [system, ...turns] = messages;
  const body = {
    systemInstruction: { parts: [{ text: system.content }] },
    contents: turns.map(({ role, content }) => ({
      role: role === "assistant" ? "model" : "user",
      parts: [{ text: content }],
    })),
    generationConfig: {
      maxOutputTokens: maxTokens,
      thinkingConfig: { thinkingLevel: pilotModels.get(config.model.id) },
    },
  };
  const transport = new AbortController();
  const deadline = AbortSignal.any([signal, transport.signal, AbortSignal.timeout(60000)]);
  try {
    const response = await geminiRequest(`${config.model.id}:streamGenerateContent?alt=sse`, config.key, deadline, body);
    if (!response.ok) {
      const envelope = await response.json().catch(() => null);
      throw new AccessError(failureKind(envelope?.error, response.status), "Gemini rechazó la solicitud.");
    }
    if (!response.body || !response.headers.get("Content-Type")?.includes("text/event-stream"))
      throw new AccessError("service", "Gemini devolvió una respuesta inesperada.");

    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(new EventSourceParserStream())
      .getReader();
    let finishReason = null;
    let receivedText = false;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        deadline.throwIfAborted();
        const chunk = JSON.parse(value.data);
        if (chunk.error)
          throw new AccessError(failureKind(chunk.error), "Gemini interrumpió la respuesta.");
        if (chunk.promptFeedback?.blockReason)
          throw new AccessError("safety", "Gemini bloqueó la solicitud.");
        const candidate = chunk.candidates?.[0];
        for (const part of candidate?.content?.parts ?? []) {
          if (part.thought || typeof part.text !== "string" || !part.text) continue;
          receivedText = true;
          onText(part.text);
        }
        if (candidate?.finishReason) finishReason = candidate.finishReason;
      }
    } finally {
      reader.releaseLock();
    }
    if (["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"].includes(finishReason))
      throw new AccessError("safety", "Gemini bloqueó parte de la respuesta.");
    return {
      finishReason: finishReason === "STOP" && receivedText ? "stop"
        : finishReason === "MAX_TOKENS" || finishReason === "CONTINUATION" ? "length" : null,
    };
  } catch (error) {
    if (error instanceof AccessError) throw error;
    const kind = signal.aborted ? "cancelled"
      : deadline.reason?.name === "TimeoutError" ? "timeout"
        : error instanceof TypeError ? "network" : "service";
    throw new AccessError(kind, "No se pudo completar la respuesta de Gemini.");
  } finally {
    transport.abort();
  }
}
