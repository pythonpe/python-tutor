import React, { useMemo, useState } from "react";
import { Icon } from "./Icon.jsx";
import { highlightPython, PythonTokens } from "./PythonTokens.jsx";

export function LessonCode({ code, language, className }) {
  const [status, setStatus] = useState("");
  const isPython = ["python", "py", "python3"].includes(language?.toLowerCase());
  const label = isPython ? "Python" : language || "Código";
  const content = useMemo(
    () => isPython ? <PythonTokens tokens={highlightPython(code)} /> : code,
    [code, isPython],
  );

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("Código copiado");
    } catch {
      setStatus("Selecciona el código para copiarlo manualmente.");
    }
  }

  return (
    <div className="lesson-code">
      <div className="lesson-code-toolbar">
        <span className="lesson-code-language"><Icon name="code" /> {label}</span>
        <div className="lesson-code-actions">
          <span role="status">{status}</span>
          <button type="button" onClick={copyCode}><Icon name="copy" /> Copiar</button>
        </div>
      </div>
      <pre tabIndex={0} aria-label={isPython ? "Ejemplo de Python" : label}><code className={className}>{content}</code></pre>
    </div>
  );
}
