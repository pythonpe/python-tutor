import { test, expect, publication, serveCatalog, updateCourse, enterCourse } from './fixtures/catalog.js';

test('Cursos y rutas y Práctica comparten la navegación con etiquetas visibles', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Navegación principal' });
  const courses = nav.getByRole('button', { name: 'Cursos y rutas' });
  const practice = nav.getByRole('button', { name: 'Práctica' });
  const layout = () => nav.getByRole('button').evaluateAll(buttons => buttons.map(button => {
    const range = document.createRange();
    range.selectNodeContents(button);
    const bounds = button.getBoundingClientRect();
    return {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      fontSize: parseFloat(getComputedStyle(button).fontSize),
      contentFits: range.getBoundingClientRect().right <= bounds.right && bounds.right <= window.innerWidth,
    };
  }));

  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(courses).toHaveAttribute('aria-current', 'page');
    const catalogLayout = await layout();
    expect(catalogLayout).toHaveLength(3);
    for (const button of catalogLayout) {
      expect(button.fontSize).toBeGreaterThan(0);
      expect(button.contentFits).toBe(true);
    }
    await practice.click();
    await expect(practice).toHaveAttribute('aria-current', 'page');
    expect(await layout()).toEqual(catalogLayout);
    await courses.click();
  }

  await page.setViewportSize({ width: 320, height: 844 });
  await enterCourse(page);
  await expect(nav.getByRole('button', { name: 'Aprender' })).toBeInViewport();
  const lessonLayout = await layout();
  expect(lessonLayout).toHaveLength(4);
  expect(lessonLayout.every(button => button.contentFits)).toBe(true);
});

// The current registry is the set of active courses; no enrollment or active
// flag is added to the remote catalog contract for Práctica.
function currentPublication(revision, title) {
  const value = publication(revision);
  const record = value.catalog.courses[0];
  record.id = 'datos-abiertos';
  const course = JSON.parse(value.files[record.file]);
  course.id = record.id;
  value.files[record.file] = JSON.stringify(course);
  updateCourse(value, record.id, course => {
    course.title = title;
    course.topics = [course.topics[0]];
    course.topics[0].id = 'lectura-de-datos';
    course.topics[0].title = `Lectura ${revision}`;
    course.topics[0].exercises = [course.topics[0].exercises[0]];
    course.topics[0].exercises[0].id = 'primer-registro';
    course.topics[0].exercises[0].title = `Registro ${revision}`;
  });
  value.catalog.courses = [record];
  for (const path of value.catalog.learningPaths) path.courseIds = [record.id];
  return value;
}

test('opens canonical catalog identities and keeps shared learning when a new revision renames them', async ({ page, context }) => {
  await serveCatalog(context, currentPublication('datos-1', 'Datos abiertos'));
  await page.goto('/');
  await enterCourse(page, { course: 'Datos abiertos' });
  await expect(page.getByRole('heading', { name: 'Lectura datos-1', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: /Ejercicios/ }).click();
  await expect(page.getByRole('heading', { name: 'Registro datos-1', exact: true })).toBeVisible();
  await page.getByLabel('Código Python').fill('nombre = "Ada"\nprint("Hola, " + nombre)');
  await page.getByRole('button', { name: 'Ejecutar', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('¡Correcto!');

  await serveCatalog(context, currentPublication('datos-2', 'Datos públicos'));
  await page.reload();
  await page.getByRole('button', { name: 'Explorar Camino a la automatización', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Datos públicos', exact: true })).toBeVisible();
  await expect(page.getByText('100% · 1 / 1 ejercicios aprobados', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ver temas de Python Fundamentos', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Repasar Datos públicos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lectura datos-2', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: /Ejercicios/ }).click();
  await expect(page.getByRole('heading', { name: 'Registro datos-2', exact: true })).toBeVisible();
  await expect(page.getByText('1 / 1 ejercicios', { exact: true })).toBeVisible();
  // Course drafts retain their existing session-only behavior.
  await expect(page.getByLabel('Código Python')).toHaveText('# Guarda un nombre y úsalo en el saludo\nnombre = ""\nprint("Hola, " + nombre)', { useInnerText: true });
});
