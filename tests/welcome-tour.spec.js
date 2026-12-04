import { expect, test } from "./fixtures/catalog.js";

test.use({ welcomeSeen: false });

test("introduces the tutor on a first visit and remembers completion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 660 });
  await page.goto("/");
  const tour = page.getByRole("dialog", { name: "Bienvenido a Python Tutor" });
  const next = tour.getByRole("button", { name: "Siguiente" });
  const previous = tour.getByRole("button", { name: "Anterior" });

  await expect(tour.getByText("Paso 1 de 3 · Cursos y rutas")).toBeVisible();
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(tour.getByRole("heading", { name: "Aprende con ejemplos" })).toBeVisible();
  await previous.click();
  await expect(tour.getByText("Paso 1 de 3 · Cursos y rutas")).toBeVisible();
  await next.click();
  await next.click();
  await expect(tour.getByRole("img", { name: /resultado 18/ })).toBeVisible();
  await tour.getByRole("button", { name: "Explorar cursos y rutas" }).click();

  const catalog = page.getByRole("heading", { name: "Cursos y rutas de aprendizaje" });
  await expect(catalog).toBeFocused();
  await page.reload();
  await expect(catalog).toBeVisible();
  await expect(tour).toHaveCount(0);
});

test("skipping dismisses the tour across open tabs and later visits", async ({ context, page }) => {
  const other = await context.newPage();
  const tour = (tab) => tab.getByRole("dialog", { name: "Bienvenido a Python Tutor" });
  await Promise.all([page.goto("/"), other.goto("/")]);
  await expect(tour(page)).toBeVisible();
  await expect(tour(other)).toBeVisible();

  await tour(page).getByRole("button", { name: "Saltar recorrido" }).click();
  await expect(tour(page)).toHaveCount(0);
  await expect(tour(other)).toHaveCount(0);
  await other.reload();
  await expect(other.getByRole("heading", { name: "Cursos y rutas de aprendizaje" })).toBeVisible();
  await expect(tour(other)).toHaveCount(0);
});

test("respects existing learning records and remembers the visit after a reset", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "true");
    localStorage.setItem("python-tutor:course-progress:v1:python-fundamentos", JSON.stringify({
      topicId: "valores-variables",
      completed: [],
      assessmentResult: null,
    }));
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Cursos y rutas de aprendizaje" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Bienvenido a Python Tutor" })).toHaveCount(0);
  await page.getByRole("button", { name: "Reiniciar todo el aprendizaje" }).click();
  await page.getByRole("button", { name: "Sí, reiniciar" }).click();
  await expect(page.getByRole("group", { name: "Confirmar reinicio" })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Cursos y rutas de aprendizaje" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Bienvenido a Python Tutor" })).toHaveCount(0);
});
