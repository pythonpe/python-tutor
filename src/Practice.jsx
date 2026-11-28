import React from "react";
import { ArchivedPracticeExercise } from "./ArchivedPracticeExercise.jsx";
import { PracticeWorkspace } from "./PracticeWorkspace.jsx";
import { ExerciseWorkspace } from "./ExerciseWorkspace.jsx";

export function Practice({
  round,
  saved,
  notice,
  storageAvailable = true,
  pendingChanges,
  reviewingChanges,
  onReviewChanges,
  onDiscardChanges,
  onApplyChanges,
  onChange,
  onNewRound,
  onCourses,
  renderTutor,
  personalExecutionFor,
}) {
  const resolved = round.entries.filter(
    (entry) => entry.status === "resolved",
  ).length;
  const complete =
    round.entries.length > 0 && resolved === round.entries.length;
  const current = round.entries.find((entry) => entry.key === round.currentId);
  function updateEntry(id, patch) {
    onChange((previous) => ({
      ...previous,
      entries: previous.entries.map((entry) =>
        entry.key === id ? { ...entry, ...patch(entry) } : entry,
      ),
    }));
  }
  return (
    <main className="practice-page">
      <header className="practice-heading">
        <div>
          <span className="eyebrow">APRENDE HACIENDO</span>
          <h1>Práctica</h1>
          <p>Una ronda a tu ritmo. Tu progreso de curso es independiente.</p>
          <span className="muted">
            Revisión del catálogo: {round.revision} ·{" "}
            {saved ? "Ronda guardada" : "Ronda en esta sesión"}
          </span>
        </div>
        {current && (
          <button className="secondary" onClick={onNewRound}>
            Nueva ronda
          </button>
        )}
      </header>
      {notice && (
        <p className="practice-warning" role="alert">
          {notice}
        </p>
      )}
      {pendingChanges && (
        <div className="practice-warning" role="status">
          {reviewingChanges ? (
            <>
              <p>Estás revisando cambios de esta sesión que aún no están guardados.</p>
              <button className="secondary" onClick={onApplyChanges}>Aplicar cambios revisados</button>
              <button className="secondary" onClick={onDiscardChanges}>Volver a la ronda guardada</button>
            </>
          ) : (
            <button className="secondary" onClick={onReviewChanges}>Revisar cambios de esta sesión</button>
          )}
        </div>
      )}
      {!storageAvailable && (
        <p className="practice-warning" role="alert">
          No se puede guardar la ronda. Puedes seguir practicando en esta
          sesión, pero tu progreso no sobrevivirá a una recarga.
        </p>
      )}
      {round.archived && (
        <p className="practice-warning">
          {complete ? "Esta ronda completada pertenece a una revisión anterior. Puedes consultar tus respuestas en modo de solo lectura." : "Esta ronda pertenece a una revisión anterior y no podemos comprobar que sus ejercicios sean equivalentes. Puedes consultar tus respuestas en modo de solo lectura."}
        </p>
      )}
      {!current ? (
        <section className="practice-state panel">
          <h2>Aún no hay ejercicios para practicar</h2>
          <p>Explora los cursos disponibles para seguir aprendiendo.</p>
          <button className="primary" onClick={onCourses}>
            Ir a Cursos
          </button>
        </section>
      ) : (
        <>
          <div className="round-progress">
            <strong>
              {resolved} de {round.entries.length} resueltos
            </strong>
            <progress
              aria-label="Progreso de la ronda"
              value={resolved}
              max={round.entries.length}
            />
          </div>
          {complete && !round.reviewing ? (
            <section className="practice-state panel">
              <span className="eyebrow">¡BUEN TRABAJO!</span>
              <h2>Ronda completada</h2>
              <p>Tu ronda permanece disponible para revisar tus respuestas.</p>
              <button
                className="primary"
                onClick={() =>
                  onChange((previous) => ({ ...previous, reviewing: true }))
                }
              >
                Revisar ejercicios
              </button>
            </section>
          ) : (
            <div className="practice-grid">
              <nav
                className="practice-rail"
                aria-label="Ejercicios de la ronda"
              >
                <h2>Tu ronda</h2>
                {round.entries.map((entry, index) => (
                  <button
                    key={entry.key}
                    className={`round-exercise ${entry.key === current.key ? "selected" : ""} ${entry.status === "resolved" ? "resolved" : ""}`}
                    aria-current={entry.key === current.key ? "step" : undefined}
                    onClick={() =>
                      onChange((previous) => ({
                        ...previous,
                        currentId: entry.key,
                      }))
                    }
                  >
                    <span className="round-step">
                      {entry.status === "resolved" ? "✓" : index + 1}
                    </span>
                    <span>
                      <strong>{entry.exercise.title}</strong>
                      <small>
                        {entry.exercise.type === "choice"
                          ? "Selección"
                          : "Código"}{" "}
                        · {entry.topic.title}
                      </small>
                      <small>
                        {entry.status === "resolved"
                          ? "Resuelto"
                          : entry.status === "in-progress"
                            ? "En progreso"
                            : "Pendiente"}
                      </small>
                    </span>
                  </button>
                ))}
              </nav>
              <PracticeWorkspace entry={current} renderTutor={renderTutor}>
                {round.archived ? (
                  <ArchivedPracticeExercise entry={current} />
                ) : (
                  <ExerciseWorkspace
                    key={`${round.id}:${current.key}`}
                    exercise={current.exercise}
                    personalExecution={personalExecutionFor?.(current)}
                    state={current.work}
                    approved={current.status === "resolved"}
                    lockWhenApproved
                    label={
                      current.exercise.type === "choice"
                        ? "EJERCICIO DE SELECCIÓN"
                        : "EJERCICIO DE CÓDIGO"
                    }
                    onStateChange={(work) =>
                      updateEntry(current.key, (entry) => ({
                        work,
                        status:
                          entry.status === "resolved"
                            ? "resolved"
                            : "in-progress",
                      }))
                    }
                    onComplete={() =>
                      updateEntry(current.key, () => ({ status: "resolved" }))
                    }
                  />
                )}
              </PracticeWorkspace>
            </div>
          )}
        </>
      )}
    </main>
  );
}
