import { devices } from "@playwright/test";
import { test, expect, enterCourse } from "./fixtures/catalog.js";

async function openCourseExercise(page) {
  await page.goto("/");
  await enterCourse(page);
  await page.getByRole("tab", { name: /Ejercicios/ }).click();
}

test("editable Python highlights code, completes a builtin and keeps Tab indentation", async ({ page }) => {
  await openCourseExercise(page);
  const editor = page.getByLabel("Código Python");
  await editor.fill("");
  await editor.pressSequentially("pri");
  await expect(page.getByRole("option", { name: "print", exact: true })).toBeVisible();
  await editor.press("Tab");
  await expect(editor).toHaveValue("print");

  await editor.fill("");
  await editor.pressSequentially("ra");
  await editor.press("ArrowDown");
  await expect(page.getByRole("option", { name: "range", exact: true })).toHaveAttribute("aria-selected", "true");
  await editor.press("Enter");
  await expect(editor).toHaveValue("range");

  await editor.fill('if True:\n    print("Hola")');
  await expect(page.locator(".code-area .hljs-keyword")).toHaveText("if");
  await expect(page.locator(".code-area .hljs-string")).toHaveText('"Hola"');
  await editor.press("End");
  await editor.press("Tab");
  await expect(editor).toHaveValue('if True:\n    print("Hola")    ');
  await editor.fill("# ");
  await editor.pressSequentially("pri");
  await expect(page.getByRole("listbox")).toBeHidden();
});

test("browsers without stack switching can prefill input without leaking answers between runs", async ({ page }) => {
  await page.route("**/python-worker.js", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: "delete WebAssembly.Suspending; delete WebAssembly.promising;\n" + await response.text() });
  });
  await openCourseExercise(page);
  const code = page.getByLabel("Código Python");
  const run = page.getByRole("button", { name: "Ejecutar", exact: true });
  const consoleInput = page.locator("summary").filter({ hasText: "Entrada del programa" });
  const input = page.getByRole("textbox", { name: "Entrada del programa" });
  const output = page.getByLabel("Salida del programa");
  await expect(input).toBeHidden();
  await consoleInput.click();
  await input.fill(" Áda \n\nLima\nsobrante");
  await code.fill('print(repr([input("Nombre: "), input(), input()]))');
  await run.click();
  await expect(output).toHaveText("Nombre: [' Áda ', '', 'Lima']");

  await input.fill("previa");
  await code.fill("import sys\nprint(sys.stdin.read(1))");
  await run.click();
  await expect(output).toHaveText("p");

  await input.fill("nuevo");
  await code.fill("print(input())");
  await run.click();
  await expect(output).toHaveText("nuevo");

  await input.fill("");
  await run.click();
  await expect(page.getByLabel("Errores del programa")).toContainText("EOFError");

  await input.fill("Ada");
  await code.fill('nombre = input()\nprint("Hola, " + nombre)');
  await run.click();
  await expect(page.getByRole("status")).toContainText("¡Correcto!");
});

test("input dialogs wait for each answer without replaying Python", async ({ page }) => {
  await page.clock.install();
  await openCourseExercise(page);
  const code = page.getByLabel("Código Python");
  const run = page.getByRole("button", { name: "Ejecutar", exact: true });
  const dialog = page.getByRole("dialog", { name: "Entrada del programa" });
  await code.fill([
    "from pathlib import Path",
    'archivo = Path("/tmp/intentos.txt")',
    'with archivo.open("a") as registro: registro.write("x")',
    'def preguntar(): return input("¿Cómo te llamas?"), input("¿Ciudad?")',
    "print(repr(preguntar()), archivo.read_text())",
  ].join("\n"));
  await expect(dialog).toBeHidden();
  await run.click();
  await expect(dialog.getByRole("textbox", { name: "¿Cómo te llamas?" })).toBeFocused();
  await page.clock.fastForward(11_000);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("textbox").fill(" Áda ");
  await dialog.getByRole("textbox").press("Enter");
  const city = dialog.getByRole("textbox", { name: "¿Ciudad?" });
  await expect(city).toHaveValue("");
  await city.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel("Salida del programa")).toHaveText("¿Cómo te llamas?¿Ciudad?(' Áda ', '') x");
});

test("practice can stop an input dialog and run the exercise again", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Práctica", exact: true }).click();
  await page.getByLabel("Código Python").fill('print("Escribe un número")\nprint(int(input()) + 1)');
  const run = page.getByRole("button", { name: "Ejecutar", exact: true });
  const dialog = page.getByRole("dialog", { name: "Entrada del programa" });
  await run.click();
  await expect(dialog.getByText("Escribe un número")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Ejecución detenida");

  await run.click();
  const response = dialog.getByRole("textbox", { name: "Respuesta" });
  await expect(response).toBeFocused();
  await response.fill("41");
  await dialog.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByLabel("Salida del programa")).toHaveText("Escribe un número\n42");
});

test.describe("iPhone", () => {
  test.use({
    userAgent: devices["iPhone 15"].userAgent,
    viewport: devices["iPhone 15"].viewport,
    hasTouch: true,
  });

  test("the program resumes after submitting an input answer", async ({ page }) => {
    await openCourseExercise(page);
    await page.getByLabel("Código Python").fill('nombre = input("Nombre: ")\nprint("Hola,", nombre)');
    await page.getByRole("button", { name: "Ejecutar", exact: true }).tap();
    const dialog = page.getByRole("dialog", { name: "Entrada del programa" });
    await dialog.getByRole("textbox", { name: "Nombre:" }).fill("Ada");
    await dialog.getByRole("button", { name: "Continuar" }).tap();
    await expect(dialog).toBeHidden();
    await expect(page.getByLabel("Salida del programa")).toHaveText("Nombre: Hola, Ada");
  });
});
