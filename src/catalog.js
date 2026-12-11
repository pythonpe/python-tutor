import { lessonOccurrences } from './lesson-walkthroughs.js';
import { validateWalkthrough } from "./walkthrough.js";
import { validateSvgIcon } from "./svgIcon.js";
// Production uses the Python Perú content origin; Docker preview can opt into the local mount.
export const catalogBaseUrl = import.meta.env.VITE_LOCAL_CATALOG === "true"
  ? new URL("/preview-content/", window.location.origin).href
  : "https://contenido-tutor.python.pe/";

function requireValue(condition, reason) {
  if (!condition) throw new Error(`Catálogo inválido: ${reason}.`);
}
function object(value, at) {
  requireValue(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${at} debe ser un objeto`,
  );
}
function text(value, at) {
  requireValue(
    typeof value === "string" && value.trim().length > 0,
    `${at} debe ser texto no vacío`,
  );
}
function list(value, at, nonempty = true) {
  requireValue(
    Array.isArray(value) && (!nonempty || value.length > 0),
    `${at} debe ser una lista${nonempty ? " no vacía" : ""}`,
  );
}
function slug(value, at) {
  requireValue(
    typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value),
    `${at} debe ser un slug ASCII`,
  );
}
function unique(values, at) {
  requireValue(
    new Set(values).size === values.length,
    `${at} contiene IDs duplicados`,
  );
}
function fields(value, names, at) {
  names.forEach((name) => text(value[name], `${at}.${name}`));
}
function absent(value, names, at) {
  names.forEach((name) =>
    requireValue(!Object.hasOwn(value, name), `${at}.${name} no es válido aquí`),
  );
}
function version(value, at) {
  object(value, at);
  requireValue(value.schemaVersion === 1, `${at}: schemaVersion desconocida`);
}

export function courseFileUrl(file) {
  text(file, "course.file");
  // Percent encoding, backslashes, fragments, queries and empty/dot segments are
  // intentionally disallowed rather than normalized into a different reference.
  requireValue(
    !/[:\\%?#]/.test(file) &&
      !file.startsWith("/") &&
      file.split("/").every((part) => part && part !== "." && part !== ".."),
    "course.file debe ser relativo y permanecer en el directorio base",
  );
  const url = new URL(file, catalogBaseUrl);
  requireValue(
    url.origin === new URL(catalogBaseUrl).origin &&
      url.href.startsWith(catalogBaseUrl),
    "course.file fuera de la fuente",
  );
  return url.href;
}
function validateIcon(icon) {
  if (icon === undefined) return;
  object(icon, "icon");
  courseFileUrl(icon.file);
  requireValue(icon.file.endsWith(".svg"), "icon.file debe terminar en .svg");
  requireValue(typeof icon.sha256 === "string" && /^[a-f0-9]{64}$/.test(icon.sha256), "icon.sha256 incorrecto");
}
export function publicationIcons(catalog, courses) {
  const icons = [...catalog.learningPaths, ...Object.values(courses).flatMap(course => [course, ...course.topics])].flatMap(item => item.icon ? [item.icon] : []);
  const files = new Map();
  for (const icon of icons) {
    validateIcon(icon);
    requireValue(!files.has(icon.file) || files.get(icon.file).sha256 === icon.sha256, "huellas de icono contradictorias");
    files.set(icon.file, icon);
  }
  return [...files.values()];
}
export async function verifyIconSource(icon, source) {
  validateSvgIcon(source);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  const actual = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  requireValue(actual === icon.sha256, `huella SVG incorrecta para ${icon.file}`);
}
export function validateCatalog(catalog) {
  version(catalog, "catalog");
  text(catalog.revision, "catalog.revision");
  list(catalog.courses, "catalog.courses");
  list(catalog.learningPaths, "catalog.learningPaths");
  for (const record of catalog.courses) {
    object(record, "course record");
    slug(record.id, "course.id");
    courseFileUrl(record.file);
    requireValue(
      typeof record.sha256 === "string" && /^[a-f0-9]{64}$/.test(record.sha256),
      "course.sha256 debe ser una huella SHA-256 hexadecimal",
    );
  }
  unique(
    catalog.courses.map((course) => course.id),
    "catalog.courses",
  );
  unique(
    catalog.courses.map((course) => course.file),
    "catalog.courses.file",
  );
  const ids = new Set(catalog.courses.map((course) => course.id));
  const included = new Set();
  for (const path of catalog.learningPaths) {
    object(path, "learningPath");
    slug(path.id, "learningPath.id");
    validateIcon(path.icon);
    fields(path, ["title", "description"], "learningPath");
    list(path.courseIds, "learningPath.courseIds");
    unique(path.courseIds, "learningPath.courseIds");
    for (const id of path.courseIds) {
      slug(id, "learningPath.courseIds");
      requireValue(ids.has(id), `referencia de curso inexistente ${id}`);
      included.add(id);
    }
  }
  unique(
    catalog.learningPaths.map((path) => path.id),
    "catalog.learningPaths",
  );
  requireValue(
    [...ids].every((id) => included.has(id)),
    "todo curso debe pertenecer a una ruta",
  );
  return catalog;
}
export function validateCourse(course, expectedId) {
  version(course, "course");
  slug(course.id, "course.id");
  validateIcon(course.icon);
  requireValue(
    course.id === expectedId,
    "ID del documento de curso no coincide con el registro",
  );
  fields(course, ["title", "description"], "course");
  list(course.topics, "course.topics");
  const exercises = [];
  for (const topic of course.topics) {
    object(topic, "topic");
    slug(topic.id, "topic.id");
    validateIcon(topic.icon);
    fields(topic, ["title", "summary"], "topic");
    if (topic.duration !== undefined) text(topic.duration, "topic.duration");
    if (topic.lessons !== undefined) {
      absent(topic, ["explanation", "example", "takeaway", "walkthrough"], "topic");
      list(topic.lessons, "topic.lessons");
      for (const lesson of topic.lessons) {
        object(lesson, "lesson");
        slug(lesson.id, "lesson.id");
        requireValue(Object.keys(lesson).every(key => ["id", "title", "markdown", "walkthroughs"].includes(key)), "campos de lección inválidos");
        fields(lesson, ["title", "markdown"], "lesson");
          const occurrences = lessonOccurrences(lesson.markdown);
          const walkthroughs = lesson.walkthroughs ?? [];
          requireValue(Array.isArray(walkthroughs) && walkthroughs.length === occurrences.length, "asociaciones de recorrido inválidas");
          for (let i = 0; i < occurrences.length; i++) {
            const item = walkthroughs[i], occurrence = occurrences[i];
            requireValue(item && typeof item === "object" && Object.keys(item).every(key => ["code", "walkthrough"].includes(key)) && item.walkthrough?.type === "svg", "asociación de recorrido inválida");
            requireValue(item.walkthrough.code === true ? occurrence.code !== null && item.code === occurrence.code : item.code === null, "código de recorrido inválido");
            validateWalkthrough(item.walkthrough, item.code || "");
          }
      }
      unique(topic.lessons.map(lesson => lesson.id), "topic.lessons");
    } else {
      fields(topic, ["example", "takeaway"], "topic");
      list(topic.explanation, "topic.explanation");
      topic.explanation.forEach((paragraph) => text(paragraph, "topic.explanation"));
      if (topic.walkthrough !== undefined) validateWalkthrough(topic.walkthrough, topic.example);
    }
    list(topic.exercises, "topic.exercises");
    for (const exercise of topic.exercises) {
      object(exercise, "exercise");
      slug(exercise.id, "exercise.id");
      fields(exercise, ["title", "prompt", "retry"], "exercise");
      list(exercise.hints, "exercise.hints", false);
      exercise.hints.forEach((hint) => text(hint, "exercise.hints"));
      const type = exercise.type === undefined ? "code" : exercise.type;
      requireValue(
        type === "code" || type === "choice",
        "exercise.type desconocido",
      );
      if (type === "code") {
        absent(
          exercise,
          ["code", "options", "answerId", "explanation"],
          "exercise",
        );
        fields(exercise, ["check", "success"], "exercise");
        requireValue(
          typeof exercise.starter === "string",
          "exercise.starter debe ser texto",
        );
      } else {
        absent(exercise, ["starter", "check", "success"], "exercise");
        list(exercise.options, "exercise.options");
        requireValue(
          exercise.options.length >= 2,
          "exercise.options necesita al menos dos opciones",
        );
        for (const option of exercise.options) {
          object(option, "exercise.option");
          slug(option.id, "exercise.option.id");
          text(option.text, "exercise.option.text");
          if (Object.hasOwn(option, "retry"))
            text(option.retry, "exercise.option.retry");
        }
        unique(
          exercise.options.map((option) => option.id),
          "exercise.options",
        );
        slug(exercise.answerId, "exercise.answerId");
        requireValue(
          exercise.options.some((option) => option.id === exercise.answerId),
          "exercise.answerId no existe en las opciones",
        );
        const correct = exercise.options.find(
          (option) => option.id === exercise.answerId,
        );
        requireValue(
          !Object.hasOwn(correct, "retry"),
          "exercise.option.correcta no puede tener retry",
        );
        fields(exercise, ["explanation"], "exercise");
        if (Object.hasOwn(exercise, "code")) text(exercise.code, "exercise.code");
      }
      exercises.push(exercise.id);
    }
  }
  unique(
    course.topics.map((topic) => topic.id),
    "course.topics",
  );
  unique(exercises, "course.exercises");
  if (course.assessment !== undefined) {
    object(course.assessment, "assessment");
    list(course.assessment.questions, "assessment.questions");
    for (const question of course.assessment.questions) {
      object(question, "question");
      slug(question.id, "question.id");
      fields(question, ["prompt", "explanation"], "question");
      if (question.code !== undefined) text(question.code, "question.code");
      list(question.options, "question.options");
      requireValue(
        question.options.length >= 2,
        "question.options necesita al menos dos opciones",
      );
      for (const option of question.options) {
        object(option, "option");
        slug(option.id, "option.id");
        text(option.text, "option.text");
      }
      unique(
        question.options.map((option) => option.id),
        "question.options",
      );
      slug(question.answerId, "question.answerId");
      requireValue(
        question.options.some((option) => option.id === question.answerId),
        "question.answerId no existe en las opciones",
      );
    }
    unique(
      course.assessment.questions.map((question) => question.id),
      "assessment.questions",
    );
  }
  return course;
}
export function validatePublication(publication) {
  object(publication, "publication");
  validateCatalog(publication.catalog);
  object(publication.courses, "publication.courses");
  for (const record of publication.catalog.courses)
    validateCourse(publication.courses[record.id], record.id);
  return publication;
}
async function download(url, signal) {
  const response = await fetch(url, {
    signal,
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok)
    throw new Error(`Error de descarga HTTP ${response.status}: ${url}`);
  return response;
}
function parse(text, at) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`JSON inválido: ${at}.`);
  }
}
export async function loadCatalog({ signal } = {}) {
  const raw = parse(await (await download(new URL("catalog.json", catalogBaseUrl), signal)).text(), "catalog");
  if (raw.schemaVersion === 2) {
    text(raw.revision, "catalog.revision");
    list(raw.courses, "catalog.courses");
    list(raw.learningPaths, "catalog.learningPaths");
    const records = raw.courses;
    unique(records.map(course => course.id), "catalog.courses");
    for (const course of records) {
      object(course, "course"); slug(course.id, "course.id"); fields(course, ["title", "description"], "course");
      validateIcon(course.icon);
      if (course.assessmentFile !== undefined) { courseFileUrl(course.assessmentFile); requireValue(course.assessmentFile.endsWith(".json"), "course.assessmentFile debe terminar en .json"); }
      list(course.topics, "course.topics");
      unique(course.topics.map(topic => topic.id), "course.topics");
      for (const topic of course.topics) {
        object(topic, "topic"); slug(topic.id, "topic.id"); fields(topic, ["title", "summary"], "topic");
        validateIcon(topic.icon);
        if (topic.duration !== undefined) text(topic.duration, "topic.duration");
        if (topic.exercisesFile !== undefined) { courseFileUrl(topic.exercisesFile); requireValue(topic.exercisesFile.endsWith(".json"), "topic.exercisesFile debe terminar en .json"); }
        courseFileUrl(topic.file);
        requireValue(topic.file.endsWith(".md"), "topic.file debe terminar en .md");
      }
    }
    unique(raw.learningPaths.map(path => path.id), "catalog.learningPaths");
    const included = new Set();
    for (const path of raw.learningPaths) {
      object(path, "learningPath"); slug(path.id, "learningPath.id"); fields(path, ["title", "description"], "learningPath");
      validateIcon(path.icon);
      list(path.courseIds, "learningPath.courseIds"); unique(path.courseIds, "learningPath.courseIds");
      for (const id of path.courseIds) { requireValue(records.some(course => course.id === id), "curso inexistente"); included.add(id); }
    }
    requireValue(records.every(course => included.has(course.id)), "todo curso debe pertenecer a una ruta");
    const courses = Object.fromEntries(await Promise.all(records.map(async course => {
      const dummy = {id:"placeholder", title:"placeholder", prompt:"placeholder", hints:[], starter:"", check:"True", success:"placeholder", retry:"placeholder"};
      const validate = (topics, assessment) => validateCourse({...course, schemaVersion:1, topics:topics.map((topic, i) => ({...topic, explanation:['placeholder'], example:'placeholder', takeaway:'placeholder', exercises:topic.exercises.length ? topic.exercises : [{...dummy,id:`placeholder-${i}`}]})), ...(assessment ? {assessment} : {})}, course.id);
      const topics = await Promise.all(course.topics.map(async topic => {
        if (!topic.exercisesFile) return {...topic, exercises:[]};
        try {
          const exercises = parse(await (await download(courseFileUrl(topic.exercisesFile), signal)).text(), topic.exercisesFile);
          requireValue(Array.isArray(exercises) && exercises.length > 0 && exercises.every(item => ["code", "choice"].includes(item.type)), "ejercicios inválidos");
          validate([{...topic, exercises}]);
          return {...topic, exercises};
        } catch (error) {
          if (signal?.aborted) throw error;
          return {...topic, exercises:[], exercisesError:true};
        }
      }));
      let assessment, assessmentError = false;
      if (course.assessmentFile) try {
        assessment = parse(await (await download(courseFileUrl(course.assessmentFile), signal)).text(), course.assessmentFile);
        requireValue(assessment && typeof assessment === "object" && !Array.isArray(assessment), "assessment inválida");
        validate([{...topics[0], exercises:[]}], assessment);
      } catch (error) { if (signal?.aborted) throw error; assessment = undefined; assessmentError = true; }
      // Cross-topic IDs remain a course-wide constraint.
      const seen = new Set();
      for (const topic of topics) {
        if (topic.exercises.some(exercise => seen.has(exercise.id))) {
          topic.exercisesError = true;
          topic.exercises = [];
        } else {
          for (const exercise of topic.exercises) seen.add(exercise.id);
        }
      }
      return [course.id, {...course, topics, ...(assessment ? {assessment} : {}), ...(assessmentError ? {assessmentError} : {})}];
    })));
    const iconFiles = Object.fromEntries(await Promise.all(publicationIcons(raw, courses).map(async icon => {
      const bytes = await (await download(courseFileUrl(icon.file), signal)).arrayBuffer();
      const source = new TextDecoder("utf-8", {fatal:true, ignoreBOM:true}).decode(bytes);
      await verifyIconSource(icon, source);
      return [icon.file, source];
    })));
    return { directTopics: true, catalog: raw, courses, iconFiles };
  }
  const catalog = validateCatalog(raw);
  const courseFiles = {};
  const courses = await Promise.all(
    catalog.courses.map(async (record) => {
      const bytes = await (
        await download(courseFileUrl(record.file), signal)
      ).arrayBuffer();
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      const actual = [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
      requireValue(
        actual === record.sha256,
        `huella SHA-256 incorrecta para ${record.id}`,
      );
      const source = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(bytes);
      const course = validateCourse(parse(source, record.id), record.id);
      courseFiles[record.id] = source;
      return [record.id, course];
    }),
  );
  const courseMap = Object.fromEntries(courses);
  const iconFiles = Object.fromEntries(await Promise.all(publicationIcons(catalog, courseMap).map(async icon => {
    const bytes = await (await download(courseFileUrl(icon.file), signal)).arrayBuffer();
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    await verifyIconSource(icon, source);
    return [icon.file, source];
  })));
  return { catalog, courses: courseMap, courseFiles, iconFiles };
}

export async function loadTopic(file, signal) {
  const source = await (await download(courseFileUrl(file), signal)).text();
  text(source, "topic.markdown");
  const occurrences = lessonOccurrences(source);
  const walkthroughs = await Promise.all(occurrences.map(async ({url, code}) => {
    requireValue(!/[:\\%?#]/.test(url) && !url.startsWith('/'), 'referencia de recorrido inválida');
    const resolved = new URL(url, courseFileUrl(file));
    requireValue(resolved.href.startsWith(catalogBaseUrl), 'recorrido fuera de la fuente');
    const relative = resolved.href.slice(catalogBaseUrl.length);
    courseFileUrl(relative);
    const walkthrough = parse(await (await download(resolved.href, signal)).text(), relative);
    requireValue(['svg','sequence','collection','decision'].includes(walkthrough?.type), 'recorrido inválido');
    if (walkthrough.type === 'svg') {
    requireValue(walkthrough.graphics && typeof walkthrough.graphics === 'object' && !Array.isArray(walkthrough.graphics), 'recorrido SVG inválido');
    const graphics = await Promise.all(Object.entries(walkthrough.graphics).map(async ([id, path]) => {
      requireValue(typeof path === 'string' && /^walkthroughs\/graphics\/[a-z0-9]+(?:-[a-z0-9]+)*\.svg$/.test(path), 'gráfico inválido');
      return [id, await (await download(courseFileUrl(path), signal)).text()];
    }));
    walkthrough.graphics = Object.fromEntries(graphics);
    }
    const needsCode = walkthrough.type !== 'svg' || walkthrough.code;
    requireValue(!needsCode || code !== null, 'el recorrido requiere código Python adyacente');
    validateWalkthrough(walkthrough, code || '');
    return {code: needsCode ? code : null, walkthrough};
  }));
  return {markdown: source, walkthroughs};
}
