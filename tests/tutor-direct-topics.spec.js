import { test, expect, enterCourse, sourceBase } from './fixtures/catalog.js';
import { model, frame } from './fixtures/tutor.js';
test.use({ actionTimeout: 3000 });


const catalog = { schemaVersion: 2, revision: 'tutor', learningPaths: [{ id: 'ruta', title: 'Ruta', description: 'Ruta', courseIds: ['curso'] }], courses: [{ id: 'curso', title: 'Curso', description: 'Curso', topics: [{ id: 'uno', title: 'Uno', summary: 'Primer tema', file: 'topics/uno.md' }, { id: 'dos', title: 'Dos', summary: 'Segundo tema', file: 'topics/dos.md' }] }] };

async function serve(context) {
  await context.unrouteAll({ behavior: 'wait' });
  await context.route(`${sourceBase}**`, route => {
    const file = route.request().url().slice(sourceBase.length);
    if (file === 'catalog.json') return route.fulfill({ json: catalog });
    if (file === 'topics/uno.md') return route.fulfill({ body: '# Uno\n\nContenido de uno' });
    if (file === 'topics/dos.md') return route.fulfill({ body: '# Dos\n\nContenido de dos' });
    return route.fulfill({ status: 404 });
  });
}

test('las consultas siguen el contenido del tema abierto al navegar', async ({ page, context }) => {
  await serve(context);
  const requests = [];
  await page.route('https://openrouter.ai/api/v1/**', route => {
    if (route.request().url().endsWith('/chat/completions')) {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ contentType: 'text/event-stream', body: frame('Una pista') + frame('', 'stop') + 'data: [DONE]\n\n' });
    }
    return route.fulfill({ json: { data: route.request().url().endsWith('/key') ? {} : [model] } });
  });
  await page.goto('/');
  await enterCourse(page, { path: 'Ruta', course: 'Curso' });
  await expect(page.getByText('Contenido de uno')).toBeVisible();
  await page.getByRole('button', { name: 'Tutor IA' }).click();
  await page.getByRole('button', { name: 'Configuración del tutor' }).click();
  await page.getByLabel('Clave de OpenRouter').fill('sk-or-fictitious');
  await page.getByRole('button', { name: 'Validar clave' }).click();
  await page.getByRole('button', { name: /Tutor de prueba/ }).click();
  await page.getByRole('button', { name: 'Guardar y volver al tutor' }).click();
  await page.getByLabel('Mensaje al tutor').fill('Pregunta uno');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText('Respuesta completa')).toBeVisible();
  await page.getByRole('button', { name: /02 Dos/ }).click();
  await expect(page.getByText('Contenido de dos')).toBeVisible();
  await page.getByLabel('Mensaje al tutor').fill('Pregunta dos');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText('Respuesta completa')).toBeVisible();
  expect(JSON.parse(requests[0].messages.at(-1).content).capture.topic).toMatchObject({ id: 'uno', markdown: '# Uno\n\nContenido de uno' });
  expect(JSON.parse(requests[1].messages.at(-1).content).capture.topic).toMatchObject({ id: 'dos', markdown: '# Dos\n\nContenido de dos' });
  await page.reload();
  await enterCourse(page, { path: 'Ruta', course: 'Curso' });
  await page.getByRole('button', { name: 'Tutor IA' }).click();
  await expect(page.getByText('Pregunta dos')).toBeVisible();
  await page.getByText('Ver captura').click();
  await expect(page.getByText('Contenido de dos', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: /01 Uno/ }).click();
  await expect(page.getByText('Pregunta uno')).toBeVisible();
});

test('se pueden releer conversaciones y capturas de lecciones anteriores', async ({ page, context }) => {
  await serve(context);
  const old = [{ id: 'historica', courseId: 'curso', topicId: 'uno', message: 'Pregunta guardada', capture: { course: { id: 'curso', title: 'Curso' }, topic: { id: 'uno', title: 'Uno' }, lesson: { id: 'leccion-antigua', title: 'Lección anterior', markdown: '# Lección anterior\n\nContenido guardado antes de migrar.' } }, attempts: [{ id: 'respuesta', text: 'Respuesta guardada', status: 'complete' }] }];
  await page.addInitScript(value => localStorage.setItem('python-tutor:course-conversations:v1:curso', JSON.stringify(value)), old);
  await page.goto('/');
  await enterCourse(page, { path: 'Ruta', course: 'Curso' });
  await page.getByRole('button', { name: 'Tutor IA' }).click();
  await expect(page.getByText('Pregunta guardada')).toBeVisible();
  await expect(page.getByText('Respuesta guardada')).toBeVisible();
  await page.getByText('Ver captura').click();
  await expect(page.getByText('Contenido guardado antes de migrar.')).toBeVisible();
});

test('impide nuevas consultas mientras el tema con ejercicios carga o falla', async ({page,context}) => {
 const exercise={id:'prueba',type:'choice',title:'Pregunta',prompt:'¿Sí?',hints:[],options:[{id:'si',text:'Sí'},{id:'no',text:'No'}],answerId:'si',retry:'Intenta',explanation:'Sí'};
 const direct=structuredClone(catalog); direct.courses[0].topics.forEach(t=>{t.exercisesFile=`exercises/${t.id}.json`;});
 let release; const delayed=new Promise(resolve=>{release=resolve}); let mode='fail';
 await context.unrouteAll({behavior:'wait'});
 await context.route(`${sourceBase}**`,async route=>{const file=route.request().url().slice(sourceBase.length);if(file==='catalog.json')return route.fulfill({json:direct});if(file.startsWith('exercises/'))return route.fulfill({json:[{...exercise,id:file.includes('dos')?'prueba-dos':'prueba-uno'}]});if(file==='topics/uno.md')return route.fulfill({body:'# Uno\n\nContenido de uno'});if(file==='topics/dos.md'){if(mode==='fail')return route.fulfill({status:503});await delayed;return route.fulfill({body:'# Dos\n\nContenido de dos'});}return route.fulfill({status:404});});
 await page.route('https://openrouter.ai/api/v1/**',route=>route.fulfill({json:{data:route.request().url().endsWith('/key')?{}:[model]}}));
 await page.goto('/');await enterCourse(page,{path:'Ruta',course:'Curso'});await expect(page.getByText('Contenido de uno')).toBeVisible();
 await page.getByRole('button',{name:'Tutor IA'}).click();await page.getByRole('button',{name:'Configuración del tutor'}).click();await page.getByLabel('Clave de OpenRouter').fill('sk-or-fictitious');await page.getByRole('button',{name:'Validar clave'}).click();await page.getByRole('button',{name:/Tutor de prueba/}).click();await page.getByRole('button',{name:'Guardar y volver al tutor'}).click();
 await page.getByRole('button',{name:/02 Dos/}).click();await expect(page.getByRole('alert').filter({hasText:'No se pudo cargar el tema'})).toBeVisible();
 await page.getByLabel('Mensaje al tutor').fill('Pregunta');await expect(page.getByRole('button',{name:'Enviar',exact:true})).toBeDisabled();
 mode='delay';await page.getByRole('button',{name:'Cerrar Tutor'}).click();await page.getByRole('button',{name:'Reintentar',exact:true}).click();await page.getByRole('button',{name:'Tutor IA'}).click();await expect(page.getByText('Espera a que cargue el tema para enviar una consulta.')).toBeVisible();await expect(page.getByRole('button',{name:'Enviar',exact:true})).toBeDisabled();
 release();await expect(page.getByText('Contenido de dos')).toBeVisible();await expect(page.getByRole('button',{name:'Enviar',exact:true})).toBeEnabled();
});
