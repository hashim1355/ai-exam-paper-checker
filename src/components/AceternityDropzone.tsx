"use client";

import React, { useRef, useState } from "react";
import { Upload, X, FileText } from "lucide-react";

interface AceternityDropzoneProps {
  label?: string;
  sublabel?: string;
  files: File[];
  onFilesChange: (files: File[]) => void;
}

export function AceternityDropzone({
  label = "Upload file",
  sublabel = "Drag or drop your PDFs / images here or click to upload",
  files,
  onFilesChange,
}: AceternityDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleSelect = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    onFilesChange([...files, ...incoming]);
  };

  return (
    <div className="w-full">
      <div
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleSelect(e.dataTransfer.files);
        }}
        className={`aceternity-dropzone cursor-pointer flex flex-col items-center justify-center text-center px-6 py-9 min-h-[185px] ${
          dragging ? "dragging" : ""
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          className="hidden"
          onChange={(e) => {
            handleSelect(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 shadow-sm flex items-center justify-center mb-3">
          <Upload className="w-5 h-5 text-slate-900" />
        </div>
        <div className="text-lg font-bold text-slate-800 tracking-tight">
          {label}
        </div>
        <div className="text-sm text-slate-500 mt-1">{sublabel}</div>
      </div>

      {files.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {files.map((f, i) => (
            <div
              key={`${f.name}-${i}`}
              className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-sm shadow-xs"
            >
              <FileText className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="max-w-[220px] truncate font-medium text-slate-700">
                {f.name}
              </span>
              <span className="text-xs text-slate-400">
                {(f.size / 1024).toFixed(0)} KB
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFilesChange(files.filter((_, idx) => idx !== i));
                }}
                className="text-slate-400 hover:text-red-600 transition"
                aria-label="Remove file"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
