import { createHash } from 'node:crypto';
import { test, expect, enterCourse, sourceBase } from './fixtures/catalog.js';

test('abre cada tema directamente, vuelve a descargarlo y permite reintentar', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const requests = [];
  const example = '# Saludo\nif 7:\n    print("Hola")\n';
  let version = 'Primera versión';
  let fails = false;
  const catalog = { schemaVersion: 2, revision: 'test', learningPaths: [{ id:'ruta', title:'Ruta', description:'Ruta de prueba', courseIds:['curso'] }], courses: [{ id:'curso', title:'Curso', description:'Curso de prueba', topics:[{ id:'uno', title:'Uno', summary:'Primer tema', file:'topics/uno.md' }, { id:'dos', title:'Dos', summary:'Segundo tema', file:'topics/dos.md' }] }] };
  await context.unrouteAll({ behavior:'wait' });
  await context.route(`${sourceBase}**`, async route => {
    const file = route.request().url().slice(sourceBase.length);
    requests.push(file);
    if (file === 'catalog.json') return route.fulfill({json:catalog});
    if (file === 'topics/uno.md') return route.fulfill({status:fails ? 503 : 200, body:`# Uno\n\n${version}\n\n> [!TIP]\n> Consejo útil.\n\nUsa \`print\`.\n\n\`\`\`python\n${example}\`\`\`\n\n\`\`\`text\nHola\n\`\`\``});
    if (file === 'topics/dos.md') return route.fulfill({body:'# Dos\n\nSegundo contenido'});
    return route.fulfill({status:404});
  });
  await page.goto('/');
  await expect(page.getByRole('button',{name:'Explorar Ruta'})).toBeVisible();
  expect(requests).toEqual(['catalog.json']);
  await enterCourse(page,{path:'Ruta',course:'Curso'});
  await expect(page.getByText('Primera versión')).toBeVisible();
  await expect(page.getByRole('button',{name:'Ir a ejercicios'})).toHaveCount(0);
  await expect(page.getByText('Consejo Consejo útil.',{exact:true})).toBeVisible();
  const python = page.getByLabel('Ejemplo de Python', {exact:true});
  await expect(python.locator('.hljs-keyword')).toHaveText('if');
  await expect(python.locator('code')).toHaveClass('language-python');
  expect(await python.textContent()).toBe(example);
  await expect(page.locator('pre[aria-label="text"] code')).toHaveText('Hola');
  const inlineCode = page.locator('p > code');
  await expect(inlineCode).toHaveText('print');
  await expect(inlineCode).toHaveCSS('background-color', 'rgb(238, 242, 247)');
  await expect(python.locator('code')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.locator('.lesson-code').filter({has:python}).getByRole('button',{name:'Copiar'}).click();
  await expect(page.getByText('Código copiado')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(example);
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

test('el tema directo permite practicar sus ejercicios', async ({ page, context }) => {
  const exercise = {id:'asignacion',type:'choice',title:'Asignación',prompt:'¿Qué hace?',hints:[],options:[{id:'si',text:'Asigna'},{id:'no',text:'Compara'}],answerId:'si',retry:'Intenta otra vez',explanation:'Asigna un valor'};
  const catalog = {schemaVersion:2,revision:'test',learningPaths:[{id:'ruta',title:'Ruta',description:'Ruta',courseIds:['curso']}],courses:[{id:'curso',title:'Curso',description:'Curso',topics:[{id:'uno',title:'Uno',summary:'Tema',file:'topics/uno.md',exercisesFile:'exercises/uno.json'}]}]};
  await context.unrouteAll({behavior:'wait'});
  await context.route(`${sourceBase}**`, route => {
    const file = route.request().url().slice(sourceBase.length);
    if (file === 'catalog.json') return route.fulfill({json:catalog});
    if (file === 'topics/uno.md') return route.fulfill({body:'# Uno\n\nContenido'});
    if (file === 'exercises/uno.json') return route.fulfill({json:[exercise]});
    return route.fulfill({status:404});
  });
  await page.goto('/');
  await enterCourse(page,{path:'Ruta',course:'Curso'});
  await page.getByRole('button',{name:'Ir a ejercicios'}).click();
  await expect(page.getByText('¿Qué hace?')).toBeVisible();
  const stepper = page.getByRole('navigation',{name:'Navegación entre ejercicios'});
  await expect(stepper).toContainText('Ejercicio 1 de 1');
  await expect(stepper.getByRole('button',{name:'Anterior'})).toBeDisabled();
  await expect(stepper.getByRole('button',{name:'Siguiente'})).toBeDisabled();
  await page.getByRole('tab',{name:'Lección'}).click();
  await expect(page.getByText('Contenido')).toBeVisible();
});

test('recupera progreso y evaluación creados antes de la migración', async ({page, context}) => {
  const {publication} = await import('./fixtures/catalog.js');
  const old = publication('old-revision');
  const record = old.catalog.courses[0];
  const course = JSON.parse(old.files[record.file]);
  const direct = {schemaVersion:2,revision:'direct-new',learningPaths:[{id:'primeros-pasos',title:'Primeros pasos con Python',description:'Ruta',courseIds:[course.id]}],courses:[{id:course.id,title:course.title,description:course.description,assessmentFile:'assessment.json',topics:course.topics.map((t,i)=>({id:t.id,title:t.title,summary:t.summary,file:`topics/${i}.md`,exercisesFile:`exercises/${i}.json`}))}]};
  const files = Object.fromEntries(course.topics.flatMap((t,i)=>[[`topics/${i}.md`,`# ${t.title}\n\nContenido`],[`exercises/${i}.json`,JSON.stringify(t.exercises.map(exercise => ({...exercise, type:exercise.type || 'code'})))]]));
  files['assessment.json'] = JSON.stringify(course.assessment);
  const backup = {catalog:old.catalog,courseFiles:Object.fromEntries(old.catalog.courses.map(r=>[r.id,old.files[r.file]]))};
  await page.addInitScript(({backup, course}) => {
    localStorage.setItem('python-tutor:catalog:v1',JSON.stringify(backup));
    localStorage.setItem('python-tutor:course-progress:v1:python-fundamentos',JSON.stringify({topicId:course.topics[0].id,completed:[course.topics[0].exercises[0].id],assessmentResult:{answers:Object.fromEntries(course.assessment.questions.map(q=>[q.id,q.answerId]))}}));
  },{backup,course});
  await context.unrouteAll({behavior:'wait'});
  await context.route(`${sourceBase}**`,route=>{const file=route.request().url().slice(sourceBase.length); return file==='catalog.json'?route.fulfill({json:direct}):files[file]?route.fulfill({body:files[file]}):route.fulfill({status:404});});
  await page.goto('/');
  await enterCourse(page);
  await expect(page.getByText(/1 \/ 12 ejercicios/).first()).toBeVisible();
  await page.getByRole('button',{name:'Ver evaluación final'}).click();
  await expect(page.getByRole('heading',{name:'Tu resultado: 6 de 6'})).toBeVisible();
});

for (const mode of ['matching', 'matching-changed', 'none', 'different', 'damaged-source', 'missing-source', 'invalid-index', 'damaged-icon']) test(`conserva una ronda anterior: ${mode}`,  async ({page, context}) => {
  const {publication, serveCatalog} = await import('./fixtures/catalog.js');
  const old = publication('old-revision');
  const firstRecord = old.catalog.courses[0];
  const firstCourse = JSON.parse(old.files[firstRecord.file]);
  firstCourse.description = 'Aprende Python a tu ritmo. 🐍';
  old.files[firstRecord.file] = JSON.stringify(firstCourse, null, 2) + '\n';
  firstRecord.sha256 = createHash('sha256').update(old.files[firstRecord.file]).digest('hex');
  const courses = old.catalog.courses.map(record => JSON.parse(old.files[record.file]));
  const backup = {catalog:structuredClone(old.catalog), courseFiles:Object.fromEntries(old.catalog.courses.map(r=>[r.id,old.files[r.file]]))};
  if (mode === 'different') backup.catalog.revision = 'other-revision';
  if (mode === 'damaged-source') backup.courseFiles[firstRecord.id] += ' ';
  if (mode === 'missing-source') delete backup.courseFiles[firstRecord.id];
  if (mode === 'invalid-index') backup.catalog.schemaVersion = 100;
  if (mode === 'matching' || mode === 'damaged-icon') {
    const file = 'icons/migration.svg';
    const source = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';
    backup.catalog.learningPaths[0].icon = { file, sha256: createHash('sha256').update(source).digest('hex') };
    backup.iconFiles = { [file]: mode === 'damaged-icon' ? source.replace('width="10"', 'width="9"') : source };
  }
  if (mode !== 'none') await page.addInitScript(backup => localStorage.setItem('python-tutor:catalog:v1', JSON.stringify(backup)), backup);
  await serveCatalog(context,old);
  await page.goto('/');
  await page.getByRole('button',{name:'Práctica',exact:true}).click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('python-tutor:learner-store:v1') || '{}').records?.['python-tutor:practice:v2'])).not.toBeNull();
  const before = await page.evaluate(() => JSON.parse(JSON.parse(localStorage.getItem('python-tutor:learner-store:v1') || '{}').records?.['python-tutor:practice:v2']));
  if (mode === 'matching-changed') {
    before.entries[0].snapshot.topic.explanation = []; before.entries[0].snapshot.topic.example = ''; before.entries[0].snapshot.topic.lessons = [{id:'old',markdown:'# Antigua'}];
    await page.evaluate(value => window.__learnerTest.setItem('python-tutor:practice:v2', JSON.stringify(value)), before);
    const selected=before.entries[0]; const exercise=courses.find(c=>c.id===(selected.courseId.startsWith('[')?JSON.parse(selected.courseId)[1]:selected.courseId)).topics.find(t=>t.id===selected.topicId).exercises.find(e=>e.id===selected.id);
    if (exercise.type === 'choice') exercise.answerId=exercise.options.find(option=>option.id!==exercise.answerId).id; else exercise.check='False';
  }
  const direct = {schemaVersion:2,revision:'direct-new',learningPaths:old.catalog.learningPaths,courses:courses.map(course=>({id:course.id,title:course.title,description:course.description,topics:course.topics.map((topic,i)=>({id:topic.id,title:topic.title,summary:topic.summary,file:`topics/${course.id}-${i}.md`,exercisesFile:`exercises/${course.id}-${i}.json`}))}))};
  const files = Object.fromEntries(courses.flatMap(course=>course.topics.flatMap((topic,i)=>[[`topics/${course.id}-${i}.md`,`# ${topic.title}`],[`exercises/${course.id}-${i}.json`,JSON.stringify(topic.exercises.map(exercise => ({...exercise, type:exercise.type || 'code'})))]])));
  await context.unrouteAll({behavior:'wait'});
  await context.route(`${sourceBase}**`,route=>{const file=route.request().url().slice(sourceBase.length);return file==='catalog.json'?route.fulfill({json:direct}):files[file]?route.fulfill({body:files[file]}):route.fulfill({status:404});});
  await page.reload();
  await page.getByRole('button',{name:'Práctica',exact:true}).click();
  if (mode === 'matching') await expect.poll(async () => (await page.evaluate(() => JSON.parse(JSON.parse(localStorage.getItem('python-tutor:learner-store:v1') || '{}').records?.['python-tutor:practice:v2']))).revision).toBe('direct-new');
  else await expect(page.getByText(/no podemos comprobar que sus ejercicios sean equivalentes/)).toBeVisible();
  const after = await page.evaluate(() => JSON.parse(JSON.parse(localStorage.getItem('python-tutor:learner-store:v1') || '{}').records?.['python-tutor:practice:v2']));
  expect(after.id).toBe(before.id);
  expect(after.currentId).toBe(before.currentId);
  if (mode !== 'matching') expect(after).toEqual(before);
});

test('el contenido publicado sirve ejercicios al abrir el tema', async ({page, context}) => {
  test.skip(!process.env.CONTENT_REPO, 'Set CONTENT_REPO to the built publisher checkout');
  const {readFile} = await import('node:fs/promises');
  const {join} = await import('node:path');
  const publicDir = join(process.env.CONTENT_REPO, 'public');
  const catalog = JSON.parse(await readFile(join(publicDir, 'catalog.json'), 'utf8'));
  const path = catalog.learningPaths[0];
  const course = catalog.courses.find(item => item.id === path.courseIds[0]);
  const exercises = JSON.parse(await readFile(join(publicDir, course.topics[0].exercisesFile), 'utf8'));
  await context.unrouteAll({behavior:'wait'});
  await context.route(`${sourceBase}**`, async route => {
    try { await route.fulfill({body:await readFile(join(publicDir,route.request().url().slice(sourceBase.length)))}); }
    catch { await route.fulfill({status:404}); }
  });
  await page.goto('/');
  await enterCourse(page,{path:path.title,course:course.title});
  await page.getByRole('button',{name:'Ir a ejercicios'}).click();
  await expect(page.getByRole('heading',{name:exercises[0].title,exact:true})).toBeVisible();
  await page.getByRole('navigation',{name:'Navegación entre ejercicios'}).getByRole('button',{name:'Siguiente'}).click();
  await expect(page.getByRole('heading',{name:exercises[1].title,exact:true})).toBeVisible();
});

test('carga recorridos por tema, mantiene cada aparición independiente y permite reintentar', async ({page, context}) => {
  const catalog = {schemaVersion:2,revision:'walk',learningPaths:[{id:'ruta',title:'Ruta',description:'Ruta',courseIds:['curso']}],courses:[{id:'curso',title:'Curso',description:'Curso',topics:[{id:'uno',title:'Uno',summary:'Uno',file:'topics/uno.md'},{id:'dos',title:'Dos',summary:'Dos',file:'topics/dos.md'}]}]};
  let graphic = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" data-part="box"/></svg>';
  const walkthrough = {type:'svg',graphics:{scene:'walkthroughs/graphics/box.svg'},scenarios:[{id:'a',label:'A',graphic:'scene',steps:[{explanation:'Primero'},{explanation:'Segundo'}]}]};
  let fail = false;
  await context.unrouteAll({behavior:'wait'});
  await context.route(`${sourceBase}**`, route => {
    const file = route.request().url().slice(sourceBase.length);
    if (file === 'catalog.json') return route.fulfill({json:catalog});
    if (file === 'topics/uno.md') return route.fulfill({body:'# Uno\n\n[Uno](../walkthroughs/demo.json)\n\n[Dos](../walkthroughs/demo.json)'});
    if (file === 'topics/dos.md') return route.fulfill({body:'# Dos\n\nOtro tema'});
    if (file === 'walkthroughs/demo.json') return route.fulfill({json:walkthrough});
    if (file === 'walkthroughs/graphics/box.svg') return route.fulfill({status:fail ? 503 : 200,body:graphic});
    return route.fulfill({status:404});
  });
  await page.goto('/');
  await enterCourse(page,{path:'Ruta',course:'Curso'});
  const players = page.getByRole('region',{name:'Recorrido interactivo'});
  await expect(players).toHaveCount(2);
  await players.nth(0).getByRole('button',{name:'Siguiente'}).click();
  await expect(players.nth(0)).toContainText('Segundo');
  await expect(players.nth(1)).toContainText('Primero');
  await page.getByRole('button',{name:/Dos/}).click();
  await page.getByRole('button',{name:/Uno/}).click();
  await expect(players.nth(0)).toContainText('Segundo');
  await expect(players.nth(1)).toContainText('Primero');
  fail = true;
  await page.getByRole('button',{name:/Dos/}).click();
  await page.getByRole('button',{name:/Uno/}).click();
  await expect(page.getByRole('alert')).toContainText('No se pudo cargar el tema');
  await page.getByRole('button',{name:/Dos/}).click();
  await expect(page.getByText('Otro tema')).toBeVisible();
  await page.getByRole('button',{name:/Uno/}).click();
  await expect(page.getByRole('alert')).toBeVisible();
  fail = false;
  await page.getByRole('button',{name:'Reintentar'}).click();
  await expect(players).toHaveCount(2);
  graphic = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script/></svg>';
  await page.getByRole('button',{name:/Dos/}).click();
  await page.getByRole('button',{name:/Uno/}).click();
  await expect(page.getByRole('alert')).toContainText('No se pudo cargar el tema');
});

test('un archivo de ejercicios inaccesible no impide abrir otro tema', async ({page, context}) => {
  const exercise = {id:'prueba',type:'choice',title:'Pregunta',prompt:'¿Sí?',hints:[],options:[{id:'si',text:'Sí'},{id:'no',text:'No'}],answerId:'si',retry:'Intenta',explanation:'Sí'};
  const catalog = {schemaVersion:2,revision:'test',learningPaths:[{id:'ruta',title:'Ruta',description:'Ruta',courseIds:['curso']}],courses:[{id:'curso',title:'Curso',description:'Curso',topics:[{id:'uno',title:'Uno',summary:'Uno',file:'topics/uno.md',exercisesFile:'exercises/uno.json'},{id:'dos',title:'Dos',summary:'Dos',file:'topics/dos.md',exercisesFile:'exercises/dos.json'}]}]};
  await context.unrouteAll({behavior:'wait'});
  await context.route(`${sourceBase}**`, route => {const file=route.request().url().slice(sourceBase.length); if(file==='catalog.json') return route.fulfill({json:catalog}); if(file==='exercises/uno.json') return route.fulfill({status:503}); if(file==='exercises/dos.json') return route.fulfill({json:[exercise]}); if(file.endsWith('.md')) return route.fulfill({body:'# Tema\n\nContenido'}); return route.fulfill({status:404});});
  await page.goto('/'); await enterCourse(page,{path:'Ruta',course:'Curso'});
  await expect(page.getByRole('alert')).toContainText('ejercicios');
  await page.getByRole('button',{name:/Dos/}).click();
  await page.getByRole('tab',{name:/Ejercicios/}).click();
  await expect(page.getByText('¿Sí?')).toBeVisible();
});

test('reproduce recorridos de secuencia y colección en temas directos', async ({page, context}) => {
 const catalog={schemaVersion:2,revision:'legacy-walkthroughs',learningPaths:[{id:'ruta',title:'Ruta',description:'Ruta',courseIds:['curso']}],courses:[{id:'curso',title:'Curso',description:'Curso',topics:[{id:'uno',title:'Uno',summary:'Uno',file:'topics/uno.md'},{id:'dos',title:'Dos',summary:'Dos',file:'topics/dos.md'}]}]};
 const sequence={type:'sequence',elements:[{id:'a',label:'Inicio'},{id:'b',label:'Final'}],steps:[{line:1,element:'a',explanation:'Inicio'},{line:1,element:'b',explanation:'Final',output:'Listo'}]};
 const collection={type:'collection',groups:[{id:'lista',label:'Lista',elements:[{id:'rojo',key:'0',value:'rojo'}]}],steps:[{line:1,element:'rojo',explanation:'Lee rojo',output:'rojo'}]};
 await context.unrouteAll({behavior:'wait'});await context.route(`${sourceBase}**`,route=>{const f=route.request().url().slice(sourceBase.length);if(f==='catalog.json')return route.fulfill({json:catalog});if(f==='topics/uno.md')return route.fulfill({body:'# Uno\n\n```python\nprint(1)\n```\n\n[Recorrido](../walkthroughs/uno.json)'});if(f==='topics/dos.md')return route.fulfill({body:'# Dos\n\n```python\nprint("rojo")\n```\n\n[Recorrido](../walkthroughs/dos.json)'});if(f==='walkthroughs/uno.json')return route.fulfill({json:sequence});if(f==='walkthroughs/dos.json')return route.fulfill({json:collection});return route.fulfill({status:404});});
 await page.goto('/');await enterCourse(page,{path:'Ruta',course:'Curso'});await expect(page.getByRole('region',{name:'Recorrido interactivo'})).toBeVisible();await page.getByRole('region',{name:'Recorrido interactivo'}).getByRole('button',{name:'Siguiente'}).click();await expect(page.getByLabel('Salida del recorrido')).toHaveText('Listo');await page.getByRole('button',{name:/Dos/}).click();await expect(page.getByLabel('Salida del recorrido')).toHaveText('rojo');
});

test('un tema duplicado no contamina los IDs del tema siguiente', async ({page,context})=>{
 const exercise=id=>({id,type:'choice',title:`Ejercicio ${id}`,prompt:`Pregunta ${id}`,hints:[],options:[{id:'si',text:'Sí'},{id:'no',text:'No'}],answerId:'si',retry:'Intenta',explanation:'Sí'});
 const index={schemaVersion:2,revision:'dup',learningPaths:[{id:'ruta',title:'Ruta',description:'Ruta',courseIds:['curso']}],courses:[{id:'curso',title:'Curso',description:'Curso',topics:['uno','dos','tres'].map(id=>({id,title:id,summary:id,file:`topics/${id}.md`,exercisesFile:`exercises/${id}.json`}))}]};
 await context.unrouteAll({behavior:'wait'});await context.route(`${sourceBase}**`,route=>{const file=route.request().url().slice(sourceBase.length);if(file==='catalog.json')return route.fulfill({json:index});if(file==='exercises/uno.json')return route.fulfill({json:[exercise('a')]});if(file==='exercises/dos.json')return route.fulfill({json:[exercise('b'),exercise('a')]});if(file==='exercises/tres.json')return route.fulfill({json:[exercise('b')]});return route.fulfill({body:'# Tema'});});
 await page.goto('/');await enterCourse(page,{path:'Ruta',course:'Curso'});await page.getByRole('button',{name:/dos/}).click();await expect(page.getByRole('alert')).toContainText('ejercicios');await page.getByRole('button',{name:/tres/}).click();await page.getByRole('tab',{name:/Ejercicios/}).click();await expect(page.getByText('Pregunta b')).toBeVisible();
});

test('conserva el recorrido al cambiar de pestaña y volver al tema con ejercicios', async ({page,context})=>{
 const exercise={id:'a',type:'choice',title:'Pregunta',prompt:'¿Sí?',hints:[],options:[{id:'si',text:'Sí'},{id:'no',text:'No'}],answerId:'si',retry:'Intenta',explanation:'Sí'};
 const index={schemaVersion:2,revision:'session',learningPaths:[{id:'ruta',title:'Ruta',description:'Ruta',courseIds:['curso']}],courses:[{id:'curso',title:'Curso',description:'Curso',topics:[{id:'uno',title:'Uno',summary:'Uno',file:'topics/uno.md',exercisesFile:'exercises/uno.json'},{id:'dos',title:'Dos',summary:'Dos',file:'topics/dos.md'}]}]};
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" data-part="box"/></svg>';const walk={type:'svg',graphics:{scene:'walkthroughs/graphics/box.svg'},scenarios:[{id:'a',label:'A',graphic:'scene',steps:[{explanation:'Primero'},{explanation:'Segundo'}]}]};
 await context.unrouteAll({behavior:'wait'});await context.route(`${sourceBase}**`,route=>{const f=route.request().url().slice(sourceBase.length);if(f==='catalog.json')return route.fulfill({json:index});if(f==='exercises/uno.json')return route.fulfill({json:[exercise]});if(f==='topics/uno.md')return route.fulfill({body:'# Uno\n\n[Visual](../walkthroughs/a.json)'});if(f==='topics/dos.md')return route.fulfill({body:'# Dos'});if(f==='walkthroughs/a.json')return route.fulfill({json:walk});return route.fulfill({body:svg});});
 await page.goto('/');await enterCourse(page,{path:'Ruta',course:'Curso'});const player=page.getByRole('region',{name:'Recorrido interactivo'});await player.getByRole('button',{name:'Siguiente'}).click();await page.getByRole('tab',{name:/Ejercicios/}).click();await page.getByRole('tab',{name:'Lección'}).click();await expect(player).toContainText('Segundo');await page.getByRole('button',{name:/Dos/}).click();await page.getByRole('button',{name:/Uno/}).click();await expect(player).toContainText('Segundo');
});
