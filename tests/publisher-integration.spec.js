import { test, expect, enterCourse, sourceBase } from './fixtures/catalog.js';
import { mkdtemp, cp, mkdir, readFile, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

// Run with CONTENT_REPO=/path/to/python-tutor-content after npm ci in both repos.
test('publisher-generated mixed topic loads on demand and recovers from a download error', async ({page, context}) => {
  test.skip(!process.env.CONTENT_REPO, 'Set CONTENT_REPO to an installed publisher checkout');
  const publisher = resolve(process.env.CONTENT_REPO);
  const root = await mkdtemp(join(tmpdir(), 'publisher-integration-'));
  try {
    await cp(join(publisher, 'content'), join(root, 'content'), {recursive:true});
    await cp(join(publisher, 'scripts'), join(root, 'scripts'), {recursive:true});
    await cp(join(publisher, 'package.json'), join(root, 'package.json'));
    await symlink(join(publisher, 'node_modules'), join(root, 'node_modules'), 'dir');
    const index = JSON.parse(await readFile(join(root, 'content/direct-index.json'), 'utf8'));
    const path = index.learningPaths[0];
    const course = index.courses.find(item => item.id === path.courseIds[0]);
    const topic = course.topics[0];
    await mkdir(join(root, 'content/walkthroughs/graphics'), {recursive:true});
    await writeFile(join(root, 'content/walkthroughs/graphics/integration.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" data-part="box"/></svg>');
    const graphics={scene:'walkthroughs/graphics/integration.svg'};
    const visual={type:'svg',graphics,scenarios:[{id:'a',label:'A',graphic:'scene',steps:[{explanation:'Escena visual'}]}]};
    const code={type:'svg',code:true,graphics,scenarios:[{id:'a',label:'A',graphic:'scene',steps:[{line:1,explanation:'Inicio'},{line:2,explanation:'Final'}]}]};
    await writeFile(join(root, 'content/walkthroughs/integration-visual.json'), JSON.stringify(visual));
    await writeFile(join(root, 'content/walkthroughs/integration-code.json'), JSON.stringify(code));
    await writeFile(join(root, 'content', topic.file), '# Lección integrada\n\n```python\nprint("estático")\n```\n\n[Visual](../walkthroughs/integration-visual.json)\n\n```python\nx = 2\nprint(x)\n```\n\n[Uno](../walkthroughs/integration-code.json)\n\n```python\nx = 3\nprint(x)\n```\n\n[Dos](../walkthroughs/integration-code.json)\n');
    execFileSync(process.execPath, ['scripts/build.mjs'], {cwd:root, stdio:'pipe'});
    execFileSync(process.execPath, ['scripts/check.mjs'], {cwd:root, stdio:'pipe'});
    let topicOnline = true;
    const requested = new Set();
    await context.unrouteAll({behavior:'wait'});
    await context.route(`${sourceBase}**`, async route => {
      const file = route.request().url().slice(sourceBase.length);
      requested.add(file);
      if (!topicOnline && file === topic.file) return route.fulfill({status:503});
      try { await route.fulfill({body:await readFile(join(root, 'public', file))}); }
      catch { await route.fulfill({status:404}); }
    });
    await page.goto('/');
    await expect(page.getByRole('button', {name: `Explorar ${path.title}`, exact:true})).toBeVisible();
    expect(requested.has(topic.file)).toBe(false);
    await enterCourse(page, {path:path.title, course:course.title});
    const players=page.getByRole('region',{name:'Recorrido interactivo'});
    await expect(players).toHaveCount(3);
    await expect(page.locator('pre').filter({hasText:'estático'})).toBeVisible();
    await expect(players.nth(0).getByText('Escena visual')).toBeVisible();
    await expect(players.nth(1).getByLabel('Código del recorrido')).toContainText('x = 2');
    await expect(players.nth(2).getByLabel('Código del recorrido')).toContainText('x = 3');
    await players.nth(1).getByRole('button',{name:'Siguiente',exact:true}).click();
    await expect(players.nth(1).getByLabel('Paso del recorrido')).toHaveText('2 / 2');
    await expect(players.nth(2).getByLabel('Paso del recorrido')).toHaveText('1 / 2');
    topicOnline = false;
    await page.reload();
    await enterCourse(page, {path:path.title, course:course.title});
    await expect(page.getByRole('alert')).toContainText('No se pudo cargar el tema');
    await expect(players).toHaveCount(0);
    topicOnline = true;
    await page.getByRole('button', {name:'Reintentar', exact:true}).click();
    await expect(page.getByRole('region',{name:'Recorrido interactivo'})).toHaveCount(3);
    await expect(page.getByLabel('Código del recorrido').nth(1)).toContainText('x = 3');
  } finally { await rm(root, {recursive:true,force:true}); }
});
