import React from 'react';
import { Heart, Settings, StickyNote } from 'lucide-react';
import { ScreenName } from '../types/notes';

export interface FloatingNavTab {
  id: ScreenName;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const FLOATING_TABS: FloatingNavTab[] = [
  { id: 'home', label: 'Notes', icon: StickyNote },
  { id: 'favorites', label: 'Favorites', icon: Heart },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface FloatingBottomNavProps {
  activeTabId: ScreenName | null;
  onSelect: (tabId: ScreenName) => void;
}

export function FloatingBottomNav({ activeTabId, onSelect }: FloatingBottomNavProps) {
  const activeIndex = FLOATING_TABS.findIndex((tab) => tab.id === activeTabId);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 lg:hidden">
      <nav
        aria-label="Bottom navigation"
        className="pointer-events-auto max-w-full rounded-full border border-black/[0.06] dark:border-white/[0.08] bg-white/95 dark:bg-[var(--bg-card)]/95 p-1.5 backdrop-blur-md shadow-[0_4px_20px_-2px_rgba(0,0,0,0.07),0_1px_4px_rgba(0,0,0,0.04)] dark:shadow-[0_6px_22px_-2px_rgba(0,0,0,0.45)]"
      >
        <div className="relative grid grid-cols-3 items-center">
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 left-0 w-1/3 rounded-full bg-[#EFEFF1] dark:bg-white/[0.12] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
              activeIndex >= 0 ? 'opacity-100' : 'opacity-0'
            }`}
            style={{
              transform: `translate3d(${Math.max(activeIndex, 0) * 100}%, 0, 0)`,
            }}
          />

          {FLOATING_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.id === activeTabId;

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelect(tab.id)}
                aria-label={tab.label}
                aria-current={active ? 'page' : undefined}
                title={tab.label}
                className={`relative z-10 flex h-[50px] w-[78px] sm:w-[88px] flex-col items-center justify-center gap-0.5 rounded-full cursor-pointer select-none transition-colors duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1C1E]/25 dark:focus-visible:ring-white/30 ${
                  active
                    ? 'text-[#1C1C1E] dark:text-[#F4F4F2]'
                    : 'text-[#6B7280] hover:text-[#374151] dark:text-[#9CA3AF] dark:hover:text-[#D4D4D8]'
                }`}
              >
                <Icon className="h-[19px] w-[19px] shrink-0" strokeWidth={active ? 2 : 1.8} />
                <span className={`text-[10.5px] leading-none tracking-[-0.01em] ${active ? 'font-semibold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
