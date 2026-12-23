"use client";

import React, { useRef, useState } from "react";
import { Camera, X, Check } from "lucide-react";

export function CameraCapture({
  label = "Take Photo with Camera",
  onCapture,
}: {
  label?: string;
  onCapture: (file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camError, setCamError] = useState<string | null>(null);

  const startWebcam = async () => {
    setCamError(null);
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      setStream(media);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = media;
        }
      }, 80);
    } catch {
      setCamError("Camera permission blocked or no webcam detected — use mobile snap or file upload.");
    }
  };

  const stopWebcam = () => {
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
  };

  const snapPhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera_snap_${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        onCapture(file);
        stopWebcam();
      },
      "image/jpeg",
      0.88
    );
  };

  return (
    <div className="space-y-3">
      {!stream ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center mx-auto">
            <Camera className="w-5 h-5 text-blue-900" />
          </div>
          <div className="text-sm font-bold text-slate-800">{label}</div>
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={startWebcam}
              className="px-4 py-2 rounded-xl bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800 transition"
            >
              📷 Open Live Webcam
            </button>
            <button
              type="button"
              onClick={() => mobileInputRef.current?.click()}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 transition"
            >
              📱 Mobile Camera Snap
            </button>
            <input
              ref={mobileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onCapture(f);
                e.target.value = "";
              }}
            />
          </div>
          {camError && (
            <div className="text-xs text-red-600 font-medium">{camError}</div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-black overflow-hidden relative">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            className="w-full max-h-[360px] object-contain mx-auto"
          />
          <div className="p-3 bg-slate-900 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={snapPhoto}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
            >
              <Check className="w-4 h-4" />
              Capture Photo
            </button>
            <button
              type="button"
              onClick={stopWebcam}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-700 text-white text-xs font-bold hover:bg-slate-600"
            >
              <X className="w-4 h-4" />
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
