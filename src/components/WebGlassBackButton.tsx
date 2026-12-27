import React from 'react';
import { ChevronLeft } from 'lucide-react';

interface WebGlassBackButtonProps {
  onClick: () => void;
}

export function WebGlassBackButton({ onClick }: WebGlassBackButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Go back"
      className="fixed top-[calc(0.75rem+env(safe-area-inset-top))] left-3 lg:left-[calc(16rem+1rem)] z-40 flex h-9 w-9 items-center justify-center rounded-full cursor-pointer select-none bg-[var(--bg-card)]/90 backdrop-blur-md border border-[var(--divider)] text-[var(--text-primary)] shadow-sm hover:bg-[var(--bg-subtle)] active:scale-95 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]/40"
    >
      <ChevronLeft className="h-5 w-5 -ml-0.5" strokeWidth={1.85} />
    </button>
  );
}
