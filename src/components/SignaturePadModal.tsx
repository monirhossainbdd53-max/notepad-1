import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, X } from 'lucide-react';

interface SignaturePadModalProps {
  open: boolean;
  onSave: (dataUrl: string) => void;
  onClose: () => void;
}

export function SignaturePadModal({ open, onSave, onClose }: SignaturePadModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = 560;
    const height = 200;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.6;
    }
    setHasInk(false);
  }, [open]);

  if (!open) return null;

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = 560 / rect.width;
    const scaleY = 200 / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getPoint(e);
    lastPointRef.current = pt;
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.3, 0, Math.PI * 2);
      ctx.fillStyle = '#0F172A';
      ctx.fill();
      setHasInk(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !lastPointRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, 560, 200);
    setHasInk(false);
  };

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasInk) return;
    onSave(canvas.toDataURL('image/png'));
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Draw Signature"
    >
      <div
        className="w-full max-w-lg rounded-3xl bg-[var(--bg-card)] border border-[var(--divider)] p-4 sm:p-5 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--text-primary)]">Draw Signature</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close signature pad"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-[var(--divider)] bg-white">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerUp}
            className="block w-full h-[180px] touch-none cursor-crosshair"
          />
          <div className="pointer-events-none absolute inset-x-8 bottom-7 border-b border-slate-300" />
          {!hasInk && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium text-slate-400">
              Sign here with finger or mouse
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--divider)] px-3.5 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Eraser className="h-4 w-4" />
            Clear
          </button>

          <button
            type="button"
            disabled={!hasInk}
            onClick={handleSave}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] disabled:opacity-45 cursor-pointer"
          >
            <Check className="h-4 w-4" />
            Use Signature
          </button>
        </div>
      </div>
    </div>
  );
}
