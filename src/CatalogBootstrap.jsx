import React, { useEffect, useRef, useState } from "react";
import App from "./App.jsx";
import { composePersonalPublication, personalRoutesEnabled } from "./personalCatalog.js";
import { originalPublication } from "./identity.js";
import { loadCatalog } from "./catalog.js";
import { readCatalogBackup } from "./catalogCache.js";

export default function CatalogBootstrap() {
  const [publication, setPublication] = useState(null);
  const active = useRef(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    (async () => {
      try {
        const remote = await loadCatalog({ signal: controller.signal });
        if (remote.directTopics) remote.migrationBackup = await readCatalogBackup();
        active.current = remote;
        const original = originalPublication(remote);
        const value = personalRoutesEnabled ? await composePersonalPublication(original, { refresh: true }) : original;
        if (!controller.signal.aborted) setPublication(value);
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason.message || "Error de red al descargar el catálogo.");
      }
    })();
    return () => controller.abort();
  }, [attempt]);
  if (!publication) return <main className="courses"><h1>Python Tutor</h1>
    {error ? <><p role="alert">No se pudo cargar el catálogo. {error}</p><button className="primary" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></> : <p role="status">Cargando catálogo…</p>}
  </main>;
  return <>
    {publication.personalWarning && <aside role="alert">{publication.personalWarning}</aside>}
    <App publication={publication} onPersonalIncorporated={async () => setPublication(await composePersonalPublication(originalPublication(active.current)))} />
  </>;
}
