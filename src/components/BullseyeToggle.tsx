"use client";

import React from "react";

interface BullseyeToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}

export function BullseyeToggle({
  label,
  checked,
  onChange,
  hint,
}: BullseyeToggleProps) {
  return (
    <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer select-none">
      <div>
        <div className="text-sm font-medium text-slate-800">{label}</div>
        {hint && <div className="text-xs text-slate-500">{hint}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-all duration-300 ${
          checked
            ? "bg-black border-black shadow-md"
            : "bg-zinc-200 border-zinc-300"
        }`}
      >
        <span
          className={`relative inline-flex h-4.5 w-4.5 items-center justify-center rounded-full bg-white shadow transition-transform duration-300 ${
            checked ? "translate-x-5.5" : "translate-x-0.5"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              checked ? "bg-black" : "bg-zinc-500"
            }`}
          />
        </span>
      </button>
    </label>
  );
}
