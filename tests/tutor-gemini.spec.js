import { test, expect, enterCourse } from "./fixtures/catalog.js";
import { model as openRouterModel } from "./fixtures/tutor.js";

const api = "https://generativelanguage.googleapis.com/v1beta";
const geminiModel = {
  name: "models/gemini-3.5-flash-lite",
  displayName: "Gemini Flash-Lite",
  inputTokenLimit: 1048576,
  outputTokenLimit: 1024,
  supportedGenerationMethods: ["generateContent"],
};
const frame = (chunk) => `data: ${JSON.stringify(chunk)}\n\n`;
const candidate = (parts, finishReason) =>
  frame({ candidates: [{ content: { parts }, finishReason }] });

test.use({ actionTimeout: 8000 });

test("persists and restores a validated Gemini key and lets the user remove it", async ({ page }) => {
  const calls = [];
  const catalogKeys = [];
  const geminiKey = "gemini-test-key";
  const original = { key: "sk-or-previous", model: openRouterModel };
  await page.addInitScript((saved) => {
    if (!localStorage.getItem("python-tutor-access-v1"))
      localStorage.setItem("python-tutor-access-v1", JSON.stringify(saved));
  }, original);
  await page.route("https://openrouter.ai/api/v1/**", async (route) => {
    expect(route.request().headers().authorization).toBe("Bearer sk-or-previous");
    await route.fulfill({ json: { data: route.request().url().endsWith("/key") ? {} : [openRouterModel] } });
  });
  await page.route(`${api}/**`, async (route) => {
    const request = route.request();
    const key = request.headers()["x-goog-api-key"];
    const url = new URL(request.url());
    expect(url.searchParams.has("key")).toBe(false);
    if (url.pathname === "/v1beta/models") {
      expect(request.method()).toBe("GET");
      catalogKeys.push(key);
      if (key !== geminiKey) {
        await route.fulfill({
          status: 400,
          json: { error: { code: 400, details: [{ reason: "API_KEY_INVALID" }] } },
        });
        return;
      }
      await route.fulfill({
        json: url.searchParams.has("pageToken") ? { models: [geminiModel] } : {
          models: [{
            ...geminiModel,
            name: "models/gemini-embedding",
            displayName: "Gemini Embeddings",
            supportedGenerationMethods: ["embedContent"],
          }],
          nextPageToken: "next",
        },
      });
      return;
    }
    expect(url.pathname).toBe(`/v1beta/${geminiModel.name}:streamGenerateContent`);
    expect(url.searchParams.get("alt")).toBe("sse");
    expect(key).toBe(geminiKey);
    calls.push(request.postDataJSON());
    await route.fulfill({
      contentType: "text/event-stream",
      body: calls.length === 1
        ? candidate([{ text: "Razonamiento interno", thought: true }, { text: "Usa una variable." }]) +
          candidate([], "STOP")
        : candidate([{ text: "Primera parte." }]) + candidate([], "MAX_TOKENS"),
    });
  });

  await page.goto("/");
  await enterCourse(page);
  await page.getByRole("tab", { name: /Ejercicios/ }).click();
  await page.getByRole("button", { name: "Tutor IA" }).click();
  const configure = page.getByRole("button", { name: "Configuración del tutor", exact: true });
  await configure.click();
  const settings = page.getByRole("dialog", { name: "Configuración del tutor" });
  await expect(settings.getByLabel("Clave de OpenRouter")).toHaveValue(original.key);
  await settings.getByRole("button", { name: "Gemini", exact: true }).click();
  await expect(settings.getByRole("link", { name: "Obtener clave de Google AI Studio" }))
    .toHaveAttribute("href", "https://aistudio.google.com/api-keys");
  const key = settings.getByLabel("Clave de Google AI Studio");
  const validate = settings.getByRole("button", { name: "Validar clave" });
  await expect(key).toHaveValue("");
  await key.fill("invalid-gemini-key");
  await validate.click();
  await expect(settings.getByRole("alert")).toContainText("Google rechazó la clave");
  await key.fill(geminiKey);
  await validate.click();
  await settings.getByRole("button", { name: /Gemini Flash-Lite/ }).click();
  await expect(settings.getByRole("button", { name: /Gemini Embeddings/ })).toHaveCount(0);
  await settings.getByRole("button", { name: "Guardar y volver al tutor" }).click();
  await expect(settings).toHaveCount(0);
  await expect(page.getByText(/Acceso listo · Gemini Flash-Lite/)).toBeVisible();
  expect(catalogKeys).toEqual(["invalid-gemini-key", ...Array(4).fill(geminiKey)]);
  expect(calls).toHaveLength(0);

  const message = page.getByLabel("Mensaje al tutor");
  await message.fill("¿Cómo guardo el nombre?");
  await message.press("Enter");
  await expect(page.getByText("Usa una variable.", { exact: true })).toBeVisible();
  await expect(page.getByText("Respuesta completa", { exact: true })).toHaveCount(1);
  await expect(page.getByText("Razonamiento interno")).toHaveCount(0);

  await message.fill("¿Puedes explicarlo?");
  await message.press("Enter");
  await expect(page.getByText("Primera parte.", { exact: true })).toBeVisible();
  await expect(page.getByText(/se alcanzó el límite de salida/)).toBeVisible();
  expect(calls).toHaveLength(2);
  expect(calls[0].systemInstruction.parts[0].text).toContain("Eres el tutor de Python");
  expect(JSON.parse(calls[0].contents[0].parts[0].text).message).toBe("¿Cómo guardo el nombre?");
  expect(calls[1].contents).toContainEqual({ role: "model", parts: [{ text: "Usa una variable." }] });
  expect(calls[1].generationConfig).toEqual({ maxOutputTokens: 1024, thinkingConfig: { thinkingLevel: "minimal" } });
  expect(calls[1].tools).toBeUndefined();
  const storedAccess = () => page.evaluate(() => JSON.parse(localStorage.getItem("python-tutor-access-v1")));
  expect(await storedAccess()).toMatchObject({
    key: geminiKey,
    provider: "gemini",
    model: { id: geminiModel.name },
  });

  await page.reload();
  await enterCourse(page);
  await page.getByRole("button", { name: "Tutor IA" }).click();
  await expect(page.getByText(/Acceso listo · Gemini Flash-Lite/)).toBeVisible();
  await expect(page.getByText("Primera parte.", { exact: true })).toBeVisible();
  expect(catalogKeys).toEqual(["invalid-gemini-key", ...Array(6).fill(geminiKey)]);
  expect(calls).toHaveLength(2);

  await configure.click();
  await expect(settings.getByLabel("Clave de Google AI Studio")).toHaveValue(geminiKey);
  page.once("dialog", (dialog) => dialog.accept());
  await settings.getByRole("button", { name: "Eliminar clave", exact: true }).click();
  await expect(page.getByLabel("Mensaje al tutor")).toBeDisabled();
  expect(await storedAccess()).toMatchObject({
    key: "",
    provider: "gemini",
    model: { id: geminiModel.name },
  });
  await page.reload();
  await enterCourse(page);
  await page.getByRole("button", { name: "Tutor IA" }).click();
  await expect(page.getByLabel("Mensaje al tutor")).toBeDisabled();
  await expect(page.getByText("Primera parte.", { exact: true })).toBeVisible();
  expect(catalogKeys).toHaveLength(7);
});
