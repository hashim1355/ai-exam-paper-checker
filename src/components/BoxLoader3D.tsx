"use client";

import React from "react";

export function BoxLoader3D({
  caption = "Checking paper and calculating marks...",
  subcaption = "Deciphering handwriting, checking math steps, inspecting diagrams & listing mistakes...",
}: {
  caption?: string;
  subcaption?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-7 px-4 my-4 bg-slate-50 border border-slate-200 rounded-2xl shadow-xs">
      <div className="boxes-3d my-3 mb-7">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className={`b-box box-${n}`}>
            <div className="face face-front" />
            <div className="face face-right" />
            <div className="face face-top" />
            <div className="face face-back" />
          </div>
        ))}
      </div>
      <div className="text-sm font-semibold text-slate-900 text-center">
        {caption}
      </div>
      <div className="text-xs text-slate-500 text-center mt-1">{subcaption}</div>
    </div>
  );
}
