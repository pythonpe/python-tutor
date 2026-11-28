import { createHash } from 'node:crypto';
import { test, expect, enterCourse, sourceBase } from './fixtures/catalog.js';

test('abre cada tema directamente, vuelve a descargarlo y permite reintentar', async ({ page, context }) => {
  const requests = [];
  let version = 'Primera versión';
  let fails = false;
  const catalog = { schemaVersion: 2, revision: 'test', learningPaths: [{ id:'ruta', title:'Ruta', description:'Ruta de prueba', courseIds:['curso'] }], courses: [{ id:'curso', title:'Curso', description:'Curso de prueba', topics:[{ id:'uno', title:'Uno', summary:'Primer tema', file:'topics/uno.md' }, { id:'dos', title:'Dos', summary:'Segundo tema', file:'topics/dos.md' }] }] };
  await context.unrouteAll({ behavior:'wait' });
  await context.route(`${sourceBase}**`, async route => {
    const file = route.request().url().slice(sourceBase.length);
    requests.push(file);
    if (file === 'catalog.json') return route.fulfill({json:catalog});
    if (file === 'topics/uno.md') return route.fulfill({status:fails ? 503 : 200, body:`# Uno\n\n${version}\n\n> [!TIP]\n> Consejo útil.\n\n\`\`\`python\nprint(1)\n\`\`\``});
    if (file === 'topics/dos.md') return route.fulfill({body:'# Dos\n\nSegundo contenido'});
    return route.fulfill({status:404});
  });
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Explorar Ruta'})).toBeVisible();
  expect(requests).toEqual(['catalog.json']);
  await enterCourse(page,{path:'Ruta',course:'Curso'});
  await expect(page.getByText('Primera versión')).toBeVisible();
  await expect(page.getByText('Consejo Consejo útil.',{exact:true})).toBeVisible();
  await expect(page.locator('pre')).toContainText('print(1)');
  await expect(page.getByRole('navigation',{name:'Lecciones'})).toHaveCount(0);
  version = 'Versión actualizada';
  await page.getByRole('button',{name:/Dos/}).click();
  await expect(page.getByText('Segundo contenido')).toBeVisible();
  await page.getByRole('button',{name:/Uno/}).click();
  await expect(page.getByText('Versión actualizada')).toBeVisible();
  fails = true;
  await page.getByRole('button',{name:/Dos/}).click();
  await page.getByRole('button',{name:/Uno/}).click();
  await expect(page.getByRole('alert')).toContainText('No se pudo cargar el tema');
  fails = false;
  await page.getByRole('button',{name:'Reintentar'}).click();
  await expect(page.getByText('Versión actualizada')).toBeVisible();
});


test('el índice directo verifica iconos antes de activarse y permite reintentar', async ({page, context}) => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';
  const hash = createHash('sha256').update(svg).digest('hex');
  const catalog = {schemaVersion:2,revision:'icons',learningPaths:[{id:'ruta',title:'Ruta',description:'Ruta',courseIds:['curso'],icon:{file:'icons/path.svg',sha256:hash}}],courses:[{id:'curso',title:'Curso',description:'Curso',topics:[{id:'uno',title:'Uno',summary:'Tema',file:'topics/uno.md'}]}]};
  let icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script/></svg>';
  await context.unrouteAll({behavior:'wait'});
  await context.route(`${sourceBase}**`, route => route.request().url().endsWith('catalog.json') ? route.fulfill({json:catalog}) : route.fulfill({body:icon}));
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('No se pudo cargar el catálogo');
  icon = svg.replace('width="10"','width="9"');
  await page.getByRole('button',{name:'Reintentar'}).click();
  await expect(page.getByRole('alert')).toContainText('huella SVG incorrecta');
  icon = svg;
  await page.getByRole('button',{name:'Reintentar'}).click();
  await expect(page.getByRole('button',{name:'Explorar Ruta'})).toBeVisible();
  await expect(page.locator('.resource-art img').first()).toHaveAttribute('src', /^data:image\/svg\+xml/);
});
