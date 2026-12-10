import React from "react";

export function MarkdownTable({ children }) {
  return (
    <div className="markdown-table" role="region" aria-label="Tabla desplazable" tabIndex={0}>
      <table>{children}</table>
    </div>
  );
}
