import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { originalLocalId } from "./identity.js";
import { courseProgress } from "./progress.js";

const measurementId = import.meta.env.VITE_GA_MEASUREMENT_ID;
const consentKey = "python-tutor:analytics-consent:v1";
const layerName = "pythonTutorAnalyticsLayer";
const disableKey = `ga-disable-${measurementId}`;
let tagStarted = false;
let allowedCourseId = null;

export const analyticsConfigured = /^G-[A-Z0-9]+$/.test(measurementId);

function readConsent() {
  try {
    const value = localStorage.getItem(consentKey);
    return value === "accepted" || value === "rejected" ? value : null;
  } catch {
    return null;
  }
}

function gtag() {
  window[layerName].push(arguments);
}

function startTag() {
  if (tagStarted) return;
  tagStarted = true;
  window[layerName] = [];
  gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  gtag("js", new Date());
  gtag("config", measurementId, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_location: `${window.location.origin}/`,
    page_referrer: "",
    page_title: "Python Tutor",
    cookie_domain: window.location.hostname,
  });
  const script = document.createElement("script");
  script.async = true;
  script.referrerPolicy = "no-referrer";
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}&l=${layerName}`;
  script.addEventListener("error", () => {
    tagStarted = false;
    script.remove();
  }, { once: true });
  document.head.append(script);
}

function publicCourseId(course) {
  return course && !course.retiredOriginal ? originalLocalId(course.id) : null;
}

function track(name, courseId, params) {
  if (!courseId || courseId !== allowedCourseId || window[disableKey] !== false) return;
  startTag();
  gtag("event", name, { course_id: courseId, ...params });
}

export function useCourseAnalytics(course, screen) {
  const [consent, setConsent] = useState(() => analyticsConfigured ? readConsent() : null);
  const courseId = ["topics", "learn", "assessment"].includes(screen) ? publicCourseId(course) : null;
  const activeCourseId = consent === "accepted" ? courseId : null;
  const lastCourse = useRef(null);

  useEffect(() => {
    if (!analyticsConfigured) return;
    function syncConsent(event) {
      if (event.key !== consentKey && event.key !== null) return;
      const value = readConsent();
      if (value !== "accepted") window[disableKey] = true;
      setConsent(value);
    }
    window.addEventListener("storage", syncConsent);
    return () => window.removeEventListener("storage", syncConsent);
  }, []);

  useLayoutEffect(() => {
    if (!analyticsConfigured) return;
    allowedCourseId = activeCourseId;
    window[disableKey] = !activeCourseId;
    if (activeCourseId && activeCourseId !== lastCourse.current)
      track("course_opened", activeCourseId);
    lastCourse.current = activeCourseId;
    return () => {
      allowedCourseId = null;
      window[disableKey] = true;
    };
  }, [activeCourseId]);

  function chooseConsent(value) {
    if (value !== "accepted") window[disableKey] = true;
    try { localStorage.setItem(consentKey, value); } catch {
      // La preferencia sigue activa en esta pestaña.
    }
    setConsent(value);
  }

  return { consent, chooseConsent, activeCourseId };
}

export function useLessonAnalytics(courseId, topicId, lessonId) {
  const lastLesson = useRef(null);
  useEffect(() => {
    if (!courseId) lastLesson.current = null;
    if (!courseId || !lessonId || lastLesson.current === lessonId) return;
    track("lesson_viewed", courseId, { topic_id: topicId, lesson_id: lessonId });
    lastLesson.current = lessonId;
  }, [courseId, topicId, lessonId]);
}

export function trackExerciseProgress(course, previous, current) {
  const courseId = publicCourseId(course);
  if (!courseId || window[disableKey] !== false) return;
  const newIds = new Set(current.completed.filter(id => !previous.completed.includes(id)));
  for (const topic of course.topics) {
    for (const exercise of topic.exercises) {
      if (newIds.has(exercise.id))
        track("exercise_passed", courseId, { topic_id: topic.id, exercise_id: exercise.id });
    }
  }
  const after = courseProgress(course, current);
  if (!course.topics.some(topic => topic.exercisesError) && after.total > 0 &&
      after.approved === after.total && courseProgress(course, previous).approved < after.total)
    track("course_completed", courseId);
}
