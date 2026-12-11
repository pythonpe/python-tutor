import { createHash } from "node:crypto";
import { test as base, expect } from "@playwright/test";
import { initialCourse } from "./content/initialCourse.js";

export const sourceBase = "https://contenido-tutor.python.pe/";
export function publication(revision = "fixture-1") {
  const shared = structuredClone(initialCourse);
  const other = {
    ...structuredClone(shared),
    id: "python-practica",
    title: "Python Práctica",
    description: "Otro curso con identidades locales compartidas.",
  };
  delete other.assessment;
  const documents = [shared, other];
  const files = Object.fromEntries(
    documents.map((course) => [
      `courses/${course.id}.${revision}.json`,
      JSON.stringify(course),
    ]),
  );
  return {
    catalog: {
      schemaVersion: 1,
      revision,
      learningPaths: [
        {
          id: "primeros-pasos",
          title: "Primeros pasos con Python",
          description: "Aprende las bases.",
          courseIds: [shared.id, other.id],
        },
        {
          id: "automatizacion",
          title: "Camino a la automatización",
          description: "Cursos compartidos.",
          courseIds: [shared.id],
        },
      ],
      courses: documents.map((course) => {
        const file = `courses/${course.id}.${revision}.json`;
        return {
          id: course.id,
          file,
          sha256: createHash("sha256").update(files[file]).digest("hex"),
        };
      }),
    },
    files,
  };
}
export function updateCourse(value, id, change) {
  const record = value.catalog.courses.find((course) => course.id === id);
  const course = JSON.parse(value.files[record.file]);
  change(course);
  value.files[record.file] = JSON.stringify(course);
  record.sha256 = createHash("sha256")
    .update(value.files[record.file])
    .digest("hex");
}

export async function seedLegacyCatalogBackup(page) {
  const { catalog, files } = publication("legacy-backup");
  const courseFiles = Object.fromEntries(catalog.courses.map(({ id, file }) => [id, files[file]]));
  const backup = JSON.stringify({ catalog, courseFiles });
  await page.evaluate(value => localStorage.setItem("python-tutor:catalog:v1", value), backup);
  return backup;
}

export async function serveCatalog(context, value = publication()) {
  await context.route(`${sourceBase}**`, async (route) => {
    const file = route.request().url().slice(sourceBase.length);
    if (file === "catalog.json") await route.fulfill({ json: value.catalog });
    else if (Object.hasOwn(value.files, file))
      await route.fulfill({
        contentType: "application/json",
        body: value.files[file],
      });
    else await route.fulfill({ status: 404 });
  });
}
// Paste through CodeMirror so multiline replacements preserve the exact document.
export async function fillPython(editor, text) {
  await editor.press("ControlOrMeta+a");
  if (text === "") {
    await editor.press("Backspace");
    return;
  }
  await editor.evaluate((element, code) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", code);
    element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
  }, text);
}

export async function enterCourse(
  page,
  {
    path = "Primeros pasos con Python",
    course = "Python Fundamentos",
    topic,
  } = {},
) {
  await page
    .getByRole("button", { name: `Explorar ${path}`, exact: true })
    .click();
  await page
    .getByRole("button", { name: `Ver temas de ${course}`, exact: true })
    .click();
  if (topic)
    await page.getByRole("button", { name: topic, exact: true }).click();
  else
    await page
      .getByRole("button", { name: /^(Comenzar|Continuar|Repasar) curso$/ })
      .click();
}
export const test = base.extend({
  welcomeSeen: [true, { option: true }],
  storageState: async ({ baseURL, welcomeSeen }, use) => {
    await use({
      cookies: [],
      origins: welcomeSeen ? [{
        origin: new URL(baseURL).origin,
        localStorage: [{ name: "python-tutor:welcome:v1", value: "seen" }],
      }] : [],
    });
  },
  context: async ({ context }, use) => {
    await context.addInitScript(() => {
      const storeKey = "python-tutor:learner-store:v1";
      const learnerKey = (key) => key.startsWith("python-tutor:course-progress:") || key.startsWith("python-tutor:course-conversations:") || key.startsWith("python-tutor:recovery:") || key.startsWith("python-tutor:practice:");
      const store = () => { try { return JSON.parse(localStorage.getItem(storeKey)); } catch { return null; } };
      window.__learnerTest = {
        getItem(key) { const current = store(); return learnerKey(key) && current ? current.records[key] ?? null : localStorage.getItem(key); },
        setItem(key, value) { const current = store(); if (learnerKey(key) && current) { current.records[key] = String(value); localStorage.setItem(storeKey, JSON.stringify(current)); } else localStorage.setItem(key, value); },
        removeItem(key) { const current = store(); if (learnerKey(key) && current) { delete current.records[key]; localStorage.setItem(storeKey, JSON.stringify(current)); } else localStorage.removeItem(key); },
        keys() { const current = store(); return current ? [...Object.keys(localStorage).filter((key) => key !== storeKey && !learnerKey(key)), ...Object.keys(current.records)] : Object.keys(localStorage); },
        entries() { return this.keys().map((key) => [key, this.getItem(key)]); },
      };
    });
    await serveCatalog(context);
    await use(context);
  },
});
export { expect };
