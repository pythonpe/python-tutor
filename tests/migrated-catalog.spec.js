import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {test,expect,enterCourse,sourceBase} from './fixtures/catalog.js';

const root=process.env.PYTHON_TUTOR_CONTENT;
test('catálogo migrado desde fuentes reales conserva progreso, historial y recorridos', async ({page,context}) => {
 test.skip(!root, 'Set PYTHON_TUTOR_CONTENT to the validated publisher checkout');
 const requests=[];
 await context.unrouteAll({behavior:'wait'});
 await context.route(`${sourceBase}**`,async route=>{
  const file=route.request().url().slice(sourceBase.length); requests.push(file);
  try {const directory=file==='catalog.json'||file.startsWith('icons/')?'public':'content'; const body=await readFile(resolve(root,directory,file)); await route.fulfill({body});} catch {await route.fulfill({status:404});}
 });
 const old=[{id:'historica',courseId:'python-fundamentos',topicId:'valores-variables',message:'Pregunta histórica',capture:{course:{id:'python-fundamentos',title:'Python Fundamentos'},topic:{id:'valores-variables',title:'Valores y variables'},lesson:{id:'antigua',title:'Lección antigua',markdown:'# Lección antigua\n\nContenido histórico.'}},attempts:[{id:'respuesta',text:'Respuesta anterior',status:'complete'}]}];
 await page.addInitScript(old=>{localStorage.setItem('python-tutor:course-progress:v1:python-fundamentos',JSON.stringify({topicId:'valores-variables',completed:['saludo'],assessmentResult:null}));localStorage.setItem('python-tutor:course-conversations:v1:python-fundamentos',JSON.stringify(old));},old);
 await page.goto('/'); await expect(page.getByRole('button',{name:'Explorar Primeros pasos con Python'})).toBeVisible();
 expect(requests.some(f=>f.endsWith('.md'))).toBe(false);
 await enterCourse(page); await expect(page.getByText(/1 \/ 18 ejercicios/).first()).toBeVisible();
 await expect(page.getByText('Un valor es un dato:',{exact:false})).toBeVisible();
 await page.getByRole('tab',{name:/Ejercicios/}).click(); await expect(page.getByText('Tu primera variable').first()).toBeVisible(); await page.getByRole('tab',{name:/Lección/}).click();
 await page.getByRole('button',{name:'Tutor IA'}).click(); await expect(page.getByText('Pregunta histórica')).toBeVisible(); await page.getByText('Ver captura').click();await expect(page.getByText('Contenido histórico.')).toBeVisible(); await page.getByRole('button',{name:'Cerrar Tutor'}).click();
 await page.getByRole('button',{name:/Condicionales/}).click();await expect(page.getByRole('region',{name:'Recorrido interactivo'})).toBeVisible();
 await page.getByRole('button',{name:/Bucles/}).click();await expect(page.getByRole('region',{name:'Recorrido interactivo'})).toContainText('Iniciar el bucle');
 await page.getByRole('button',{name:/Listas y diccionarios/}).click();await expect(page.getByRole('region',{name:'Recorrido interactivo'})).toContainText('Lista');
 await page.goto('/'); await expect(page.getByRole('button',{name:'Explorar Camino a la automatización'})).toBeVisible();
 await page.getByRole('button',{name:'Explorar Primeros pasos con Python'}).click();
 await expect(page.getByRole('button',{name:'Ver temas de Python Práctica'})).toBeVisible();
 await page.getByRole('button',{name:'Ver temas de Curso de prueba de lecciones'}).click();
 await page.getByRole('button',{name:/^(Comenzar|Continuar|Repasar) curso$/}).click();
 await expect(page.getByText('Una primera lección',{exact:true})).toBeVisible();
 expect(requests).toContain('walkthroughs/condicionales-svg.json');expect(requests).toContain('walkthroughs/bucles.json');expect(requests).toContain('walkthroughs/listas-diccionarios.json');expect(requests.some(f=>f.startsWith('walkthroughs/graphics/'))).toBe(true);
});
