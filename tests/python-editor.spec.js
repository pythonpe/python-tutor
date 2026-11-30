import { test, expect, enterCourse, fillPython } from "./fixtures/catalog.js";

test("Jedi resolves types and imports in a browser Worker using local assets", async ({ page }) => {
  await page.goto("/");
  const results = await page.evaluate(async () => {
    const worker = new Worker("/python-completion-worker.js");
    try {
      const results = [];
      for (const [code, expected] of [
        ['name = "Ada"\nname.up', "upper"],
        ["import math\nmath.sq", "sqrt"],
        ["names: list[str] = []\nnames.ap", "append"],
        ["names: list[str] = []\nnames[0].up", "upper"],
      ]) {
        const lines = code.split("\n");
        const result = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("Completion timed out")), 45000);
          worker.onmessage = ({ data }) => { clearTimeout(timer); resolve(data); };
          worker.onerror = (error) => { clearTimeout(timer); reject(new Error(error.message)); };
          worker.postMessage({ id: results.length, code, line: lines.length, column: lines.at(-1).length });
        });
        results.push({ expected, found: result.options?.some(({ label }) => label === expected) ?? false, error: result.error ?? null });
      }
      return results;
    } finally { worker.terminate(); }
  });
  for (const result of results) {
    expect(result.error).toBeNull();
    expect(result.found, result.expected).toBe(true);
  }
});

test("editor highlights Python, accepts semantic completions, undoes, indents and resets", async ({ page }) => {
  await page.goto("/");
  await enterCourse(page);
  await page.getByRole("tab", { name: /Ejercicios/ }).click();
  const editor = page.getByLabel("Código Python");
  const starter = await editor.innerText();
  await fillPython(editor, 'name: str = "Ada"\nname.up');
  await expect(editor.locator("span").filter({ hasText: '"Ada"' })).toBeVisible();
  await editor.press("Control+Space");
  await page.getByRole("option", { name: /upper/ }).click();
  await expect(editor).toHaveText('name: str = "Ada"\nname.upper', { useInnerText: true });
  await editor.press("ControlOrMeta+z");
  await expect(editor).toHaveText('name: str = "Ada"\nname.up', { useInnerText: true });
  await fillPython(editor, "import math\nmath.sq");
  await editor.press("Control+Space");
  await page.getByRole("option", { name: /sqrt/ }).click();
  await expect(editor).toHaveText("import math\nmath.sqrt", { useInnerText: true });
  await fillPython(editor, "if True:");
  await editor.press("End");
  await editor.press("Enter");
  await editor.press("Tab");
  await editor.press("Escape");
  await editor.pressSequentially("pass");
  await expect.poll(() => editor.innerText()).toBe("if True:\n        pass");
  await page.getByRole("button", { name: "Restablecer código" }).click();
  await expect(editor).toHaveText(starter, { useInnerText: true });
});

test("completion failure leaves editing and execution working and can retry", async ({ page, context }) => {
  await context.route("**/runtime/*jedi*.whl", route => route.abort());
  await page.goto("/");
  await enterCourse(page);
  await page.getByRole("tab", { name: /Ejercicios/ }).click();
  const editor = page.getByLabel("Código Python");
  await fillPython(editor, 'name = "Ada"\nname.up');
  await editor.press("Control+Space");
  await expect(page.getByText("Autocompletado por tipos no disponible.")).toBeVisible({ timeout: 15000 });
  await context.unroute("**/runtime/*jedi*.whl");
  await page.getByRole("button", { name: "Reintentar", exact: true }).click();
  await expect(page.getByRole("option", { name: /upper/ })).toBeVisible({ timeout: 15000 });
  await editor.press("Escape");
  await fillPython(editor, 'nombre = "Ada"\nprint("Hola, " + nombre)');
  await expect(page.getByRole("button", { name: "Ejecutar", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Ejecutar", exact: true }).click();
  await expect(page.getByLabel("Salida del programa")).toHaveText("Hola, Ada");
});

test("automatic completion fits a narrow screen and typing keeps focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await enterCourse(page);
  await page.getByRole("tab", { name: /Ejercicios/ }).click();
  const editor = page.getByLabel("Código Python");
  await fillPython(editor, 'nombre = "Ada"\nnombre');
  await editor.press("End");
  await editor.pressSequentially(".up");
  await expect(page.getByRole("option", { name: /upper/ })).toBeVisible({ timeout: 15000 });
  await page.getByRole("option", { name: /upper/ }).click();
  await expect(editor).toBeFocused();
  await expect(editor).toHaveText('nombre = "Ada"\nnombre.upper', { useInnerText: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
