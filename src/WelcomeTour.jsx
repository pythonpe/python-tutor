import React, { useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon.jsx";
import { learnerList } from "./learnerStore.js";
import rutas from "./assets/welcome-tour/rutas.jpg";
import leccion from "./assets/welcome-tour/leccion.jpg";
import ejercicio from "./assets/welcome-tour/ejercicio.jpg";
import "./welcome-tour.css";

const welcomeSeenKey = "python-tutor:welcome:v1";

const steps = [
  {
    label: "Cursos y rutas",
    title: "Elige por dónde empezar",
    description: "Empieza por Python Básico o explora Python Avanzado si ya tienes experiencia. Puedes abrir los temas a tu ritmo.",
    image: rutas,
    alt: "Catálogo del tutor con las rutas Python Básico y Python Avanzado.",
    height: 655,
  },
  {
    label: "Lecciones",
    title: "Aprende con ejemplos",
    description: "Lee explicaciones breves y sigue ejemplos de código que muestran qué hace Python paso a paso.",
    image: leccion,
    alt: "Lección sobre variables y asignación con un ejemplo interactivo.",
    height: 655,
  },
  {
    label: "Ejercicios",
    title: "Escribe y ejecuta Python",
    description: "Resuelve ejercicios en el editor del navegador, revisa la salida de tu programa y pide una pista cuando la necesites.",
    image: ejercicio,
    alt: "Ejercicio resuelto en el editor del tutor. La consola muestra el resultado 18.",
    height: 735,
  },
];

function welcomeStatus() {
  try {
    if (localStorage.getItem(welcomeSeenKey) === "seen") return "seen";
    return learnerList().length > 0 ? "returning" : "new";
  } catch {
    return "unavailable";
  }
}

function rememberWelcome() {
  try {
    localStorage.setItem(welcomeSeenKey, "seen");
  } catch {
    // The current visit can continue when storage is full or restricted.
  }
}

export default function WelcomeTour({ catalogTitle }) {
  const [status, setStatus] = useState(welcomeStatus);
  const [index, setIndex] = useState(0);
  const dialog = useRef(null);

  useLayoutEffect(() => {
    if (status === "returning") {
      rememberWelcome();
      return;
    }
    if (status !== "new") return;

    dialog.current.showModal();
    function onStorage(event) {
      if (event.storageArea !== window.localStorage || event.key !== welcomeSeenKey || event.newValue !== "seen") return;
      dialog.current.close();
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [status]);

  if (status !== "new") return null;

  function finish() {
    rememberWelcome();
    setStatus("seen");
    catalogTitle.current?.focus();
  }

  const close = () => dialog.current.close();
  const step = steps[index];
  const lastStep = index === steps.length - 1;

  return (
    <dialog
      className="welcome-tour"
      ref={dialog}
      aria-labelledby="welcome-tour-title"
      onClose={finish}
    >
      <header className="welcome-tour-header">
        <h2 id="welcome-tour-title">Bienvenido a Python Tutor</h2>
        <button type="button" className="text-button" onClick={close}>Saltar recorrido</button>
      </header>
      <img className="welcome-tour-capture" src={step.image} alt={step.alt} width="1150" height={step.height} />
      <div className="welcome-tour-copy" aria-live="polite" aria-atomic="true">
        <div className="welcome-tour-step">Paso {index + 1} de {steps.length} · {step.label}</div>
        <h3>{step.title}</h3>
        <p>{step.description}</p>
      </div>
      <footer className="welcome-tour-footer">
        <button type="button" className="secondary" onClick={() => setIndex(index - 1)} disabled={index === 0}>
          Anterior
        </button>
        <button type="button" className="primary" onClick={lastStep ? close : () => setIndex(index + 1)}>
          {lastStep ? "Explorar cursos y rutas" : "Siguiente"} <Icon name="arrow" />
        </button>
      </footer>
    </dialog>
  );
}
