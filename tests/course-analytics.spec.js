import { test, expect, enterCourse, sourceBase, publication } from "./fixtures/catalog.js";

const measurementId = process.env.VITE_GA_MEASUREMENT_ID;
test.skip(measurementId !== "G-TESTTUTOR", "Run with VITE_GA_MEASUREMENT_ID=G-TESTTUTOR");

const exercise = {
  id: "asignacion", type: "choice", title: "Asignación", prompt: "¿Qué hace?", hints: [],
  options: [{ id: "si", text: "Asigna" }, { id: "no", text: "Compara" }],
  answerId: "si", retry: "Intenta otra vez", explanation: "Asigna un valor",
};
const catalog = {
  schemaVersion: 2, revision: "analytics",
  learningPaths: [{ id: "ruta", title: "Ruta", description: "Ruta de prueba", courseIds: ["curso"] }],
  courses: [{
    id: "curso", title: "Curso", description: "Curso de prueba",
    topics: [{ id: "uno", title: "Uno", summary: "Primer tema", file: "uno.md", exercisesFile: "uno.json" }],
  }],
};

test("mide solo después de aceptar y deja de medir al revocar el permiso", async ({ page, context }) => {
  await context.unrouteAll({ behavior: "wait" });
  await context.route(`${sourceBase}**`, route => {
    const file = route.request().url().slice(sourceBase.length);
    if (file === "catalog.json") return route.fulfill({ json: catalog });
    if (file === "uno.json") return route.fulfill({ json: [exercise] });
    return route.fulfill({ body: "# Uno\n\nContenido público" });
  });
  let tagRequests = 0;
  await context.route("https://www.googletagmanager.com/gtag/js?**", route => {
    tagRequests++;
    return route.fulfill({ contentType: "application/javascript", body: "" });
  });
  const events = () => page.evaluate(() => (window.pythonTutorAnalyticsLayer || [])
    .filter(([command]) => command === "event")
    .map(([, name, params]) => [name, params]));
  const openCourse = () => enterCourse(page, { path: "Ruta", course: "Curso" });

  await page.goto("/?code=private");
  await openCourse();
  await expect(page.getByText("Contenido público")).toBeVisible();
  expect(tagRequests).toBe(0);
  await page.getByRole("button", { name: "Rechazar" }).click();
  await page.reload();
  await openCourse();
  await expect(page.getByText("Contenido público")).toBeVisible();
  expect(tagRequests).toBe(0);

  await page.getByRole("button", { name: "Privacidad" }).click();
  await page.getByRole("button", { name: "Aceptar" }).click();
  const opened = ["course_opened", { course_id: "curso" }];
  const lesson = ["lesson_viewed", { course_id: "curso", topic_id: "uno", lesson_id: "uno" }];
  await expect.poll(events).toEqual([opened, lesson]);
  await expect.poll(() => tagRequests).toBe(1);
  expect(await page.evaluate(() => {
    const [, , config] = window.pythonTutorAnalyticsLayer.find(([command]) => command === "config");
    return { page: config.page_location, automaticViews: config.send_page_view };
  })).toEqual({ page: new URL("/", page.url()).href, automaticViews: false });

  await page.getByRole("button", { name: "Ir a ejercicios" }).click();
  await page.getByRole("tab", { name: "Lección" }).click();
  await page.getByRole("tab", { name: /Ejercicios/ }).click();
  await page.getByText("Asigna", { exact: true }).click();
  await page.getByRole("button", { name: "Comprobar" }).click();
  const passed = ["exercise_passed", { course_id: "curso", topic_id: "uno", exercise_id: "asignacion" }];
  const completed = ["course_completed", { course_id: "curso" }];
  const expected = [opened, lesson, passed, completed];
  await expect.poll(events).toEqual(expected);
  await page.getByRole("button", { name: "Comprobar" }).click();
  expect(await events()).toEqual(expected);

  await page.getByRole("button", { name: "Privacidad" }).click();
  await page.getByRole("button", { name: "Rechazar" }).click();
  await page.getByRole("button", { name: "Cursos y rutas", exact: true }).click();
  await openCourse();
  await expect(page.getByText("Contenido público")).toBeVisible();
  expect(await events()).toEqual(expected);
  expect(await page.evaluate(() => window["ga-disable-G-TESTTUTOR"])).toBe(true);
});

test("excluye rutas personales aunque contengan cursos del catálogo", async ({ page, context }) => {
  const { catalog, files } = publication();
  const course = catalog.courses[0];
  await page.addInitScript(({ id, sha256, source }) => {
    localStorage.setItem("python-tutor:analytics-consent:v1", "accepted");
    localStorage.setItem("python-tutor:learner-store:v1", JSON.stringify({
      version: 1,
      records: {
        "python-tutor:personal-paths:v1": JSON.stringify([{
          id: "personal", title: "Mi ruta", description: "Una ruta personal",
          copies: [{ id, sha256, source }],
        }]),
      },
    }));
  }, { id: course.id, sha256: course.sha256, source: files[course.file] });
  let tagRequests = 0;
  await context.route("https://www.googletagmanager.com/gtag/js?**", route => {
    tagRequests++;
    return route.fulfill({ contentType: "application/javascript", body: "" });
  });
  await page.goto("/");
  await enterCourse(page, { path: "Mi ruta" });
  await expect(page.getByRole("heading", { name: "Valores y variables", exact: true })).toBeVisible();
  expect(tagRequests).toBe(0);
  await page.getByRole("button", { name: "Cursos y rutas", exact: true }).click();
  await enterCourse(page);
  await expect.poll(() => tagRequests).toBe(1);
});
