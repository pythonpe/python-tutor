import React from "react";
import python from "highlight.js/lib/languages/python";
import { createLowlight } from "lowlight";

const lowlight = createLowlight({ python });

export function highlightPython(code) {
  return lowlight.highlight("python", code).children;
}

export function PythonTokens({ tokens }) {
  return tokens.map((token, index) =>
    token.type === "text" ? token.value : (
      <span key={index} className={token.properties.className.join(" ")}>
        <PythonTokens tokens={token.children} />
      </span>
    ),
  );
}
