"use client";

import React, { useMemo } from "react";
import katex from "katex";

export function MathFormula({
  tex,
  block = false,
}: {
  tex: string;
  block?: boolean;
}) {
  const rendered = useMemo(() => {
    const cleaned = (tex || "")
      .trim()
      .replace(/^\$\$/, "")
      .replace(/\$\$$/, "")
      .replace(/^\$/, "")
      .replace(/\$$/, "")
      .trim();
    if (!cleaned) return "";
    try {
      return katex.renderToString(cleaned, {
        displayMode: block,
        throwOnError: false,
        strict: false,
      });
    } catch {
      return "";
    }
  }, [tex, block]);

  if (!rendered) {
    return (
      <code className="text-xs bg-slate-100 px-1.5 py-0.5 rounded font-mono text-slate-800">
        {tex}
      </code>
    );
  }

  return (
    <span
      className={block ? "block my-1.5 overflow-x-auto" : "inline-block"}
      dangerouslySetInnerHTML={{ __html: rendered }}
    />
  );
}
