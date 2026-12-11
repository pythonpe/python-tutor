import { test, expect, seedLegacyCatalogBackup, sourceBase } from './fixtures/catalog.js';

const backupKey = 'python-tutor:catalog:v1';
const routeButton = (page, title) => page.getByRole('button', { name: `Explorar ${title}`, exact: true });

function directIndex(revision, title) {
  return {
    schemaVersion: 2,
    revision,
    learningPaths: [{ id: 'ruta', title, description: 'Ruta de prueba', courseIds: ['curso'] }],
    courses: [{
      id: 'curso',
      title: 'Curso de prueba',
      description: 'Aprende Python.',
      topics: [{ id: 'tema', title: 'Tema', summary: 'Un primer tema.', file: 'topics/tema.md' }],
    }],
  };
}

test('a reload waits for the new index and leaves the historical backup intact', async ({ page, context }) => {
  const index = directIndex('first', 'Ruta inicial');
  await context.route(`${sourceBase}catalog.json`, route => route.fulfill({ json: index }));
  await page.goto('/');
  await expect(routeButton(page, 'Ruta inicial')).toBeVisible();
  const backup = await seedLegacyCatalogBackup(page);

  const next = directIndex('second', 'Ruta actualizada');
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await context.route(`${sourceBase}catalog.json`, async route => {
    await pending;
    await route.fulfill({ json: next });
  });
  try {
    await page.reload();
    await expect(page.getByRole('status')).toHaveText('Cargando catálogo…');
    await expect(page.getByRole('button', { name: /Explorar/ })).toHaveCount(0);
  } finally {
    release();
  }
  await expect(routeButton(page, 'Ruta actualizada')).toBeVisible();
  await expect(routeButton(page, 'Ruta inicial')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), backupKey)).toBe(backup);
});

test('an offline reload reports the download error and retry uses the live index', async ({ page, context }) => {
  let online = true;
  let index = directIndex('before', 'Ruta inicial');
  await context.route(`${sourceBase}catalog.json`, route =>
    online ? route.fulfill({ json: index }) : route.abort('internetdisconnected'));
  await page.goto('/');
  await expect(routeButton(page, 'Ruta inicial')).toBeVisible();
  const backup = await seedLegacyCatalogBackup(page);

  online = false;
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('No se pudo cargar el catálogo');
  await expect(page.getByRole('button', { name: /Explorar/ })).toHaveCount(0);

  online = true;
  index = directIndex('after', 'Ruta recuperada');
  await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
  await expect(routeButton(page, 'Ruta recuperada')).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), backupKey)).toBe(backup);
});
