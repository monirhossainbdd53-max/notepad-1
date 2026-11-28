import React, { useCallback, useRef } from 'react';
import { ChevronLeft, Leaf, MoonStar, Sparkles, SunMoon } from 'lucide-react';
import { NavigationShell } from '../components/NavigationShell';
import { useNotes } from '../context/NotesContext';
import { NOTE_FONT_SIZE_MAX, NOTE_FONT_SIZE_MIN } from '../types/notes';

const FONT_SIZE_STEPS = Array.from(
  { length: NOTE_FONT_SIZE_MAX - NOTE_FONT_SIZE_MIN + 1 },
  (_, index) => NOTE_FONT_SIZE_MIN + index
);

export function AppearanceScreen() {
  const {
    theme,
    setTheme,
    palette,
    setPalette,
    noteFontSize,
    setNoteFontSize,
    goBack,
  } = useNotes();

  const trackRef = useRef<HTMLDivElement | null>(null);
  const isSystemActive = theme === 'system';
  const isClassicWarmActive = !isSystemActive && palette === 'classic-warm';
  const isMidnightLuxuryActive = !isSystemActive && palette === 'midnight-luxury';
  const isBotanicalSageActive = !isSystemActive && palette === 'botanical-sage';

  const clampedSize = Math.min(
    NOTE_FONT_SIZE_MAX,
    Math.max(NOTE_FONT_SIZE_MIN, Math.round(noteFontSize))
  );
  const progressRatio =
    (clampedSize - NOTE_FONT_SIZE_MIN) / (NOTE_FONT_SIZE_MAX - NOTE_FONT_SIZE_MIN);
  const progressPercent = progressRatio * 100;

  const updateFontSizeFromClientX = useCallback(
    (clientX: number) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const nextValue = Math.round(
        NOTE_FONT_SIZE_MIN + ratio * (NOTE_FONT_SIZE_MAX - NOTE_FONT_SIZE_MIN)
      );
      setNoteFontSize(nextValue);
    },
    [setNoteFontSize]
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFontSizeFromClientX(e.clientX);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateFontSizeFromClientX(e.clientX);
  };

  const handleTrackKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      setNoteFontSize(Math.min(NOTE_FONT_SIZE_MAX, clampedSize + 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      setNoteFontSize(Math.max(NOTE_FONT_SIZE_MIN, clampedSize - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setNoteFontSize(NOTE_FONT_SIZE_MIN);
    } else if (e.key === 'End') {
      e.preventDefault();
      setNoteFontSize(NOTE_FONT_SIZE_MAX);
    }
  };

  return (
    <NavigationShell showMobileTabs={false}>
      <header className="sticky top-0 z-20 bg-[var(--bg-canvas)]/95 backdrop-blur-md px-4 sm:px-8 pt-5 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goBack}
            aria-label="Back"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2} />
          </button>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Appearance
          </h1>
        </div>
      </header>

      <section className="px-5 sm:px-8 pt-3 pb-12 space-y-6">
        {/* Theme Mode: System button only */}
        <div>
          <h2 className="px-1 mb-2.5 text-xs font-semibold text-[var(--text-secondary)]">
            Theme Mode
          </h2>
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setTheme('system')}
              aria-pressed={isSystemActive}
              className={`relative flex min-h-[90px] sm:min-h-[96px] flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3.5 text-center transition-all cursor-pointer ${
                isSystemActive
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] shadow-sm'
                  : 'bg-[var(--bg-card)] border-[var(--card-border)] hover:border-[var(--accent-primary)]/70 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
              }`}
            >
              <SunMoon
                className={`h-6 w-6 shrink-0 ${
                  isSystemActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                }`}
                strokeWidth={isSystemActive ? 2.1 : 1.85}
              />
              <span
                className={`text-xs leading-tight tracking-tight ${
                  isSystemActive
                    ? 'font-semibold text-[var(--accent-primary)]'
                    : 'font-medium text-[var(--text-primary)]'
                }`}
              >
                System
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPalette('classic-warm')}
              aria-pressed={isClassicWarmActive}
              className={`relative flex min-h-[90px] sm:min-h-[96px] flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3.5 text-center transition-all cursor-pointer ${
                isClassicWarmActive
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] shadow-sm'
                  : 'bg-[var(--bg-card)] border-[var(--card-border)] hover:border-[var(--accent-primary)]/70 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
              }`}
            >
              <Sparkles
                className={`h-6 w-6 shrink-0 ${
                  isClassicWarmActive ? 'text-[var(--accent-primary)]' : 'text-[#D6AD3A]'
                }`}
                strokeWidth={isClassicWarmActive ? 2.1 : 1.85}
              />
              <span
                className={`text-xs leading-tight tracking-tight ${
                  isClassicWarmActive
                    ? 'font-semibold text-[var(--accent-primary)]'
                    : 'font-medium text-[var(--text-primary)]'
                }`}
              >
                Classic Warm
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPalette('midnight-luxury')}
              aria-pressed={isMidnightLuxuryActive}
              className={`relative flex min-h-[90px] sm:min-h-[96px] flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3.5 text-center transition-all cursor-pointer ${
                isMidnightLuxuryActive
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] shadow-sm'
                  : 'bg-[var(--bg-card)] border-[var(--card-border)] hover:border-[var(--accent-primary)]/70 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
              }`}
            >
              <MoonStar
                className={`h-6 w-6 shrink-0 ${
                  isMidnightLuxuryActive ? 'text-[var(--accent-primary)]' : 'text-[#D9B65B]'
                }`}
                strokeWidth={isMidnightLuxuryActive ? 2.1 : 1.85}
              />
              <span
                className={`text-xs leading-tight tracking-tight ${
                  isMidnightLuxuryActive
                    ? 'font-semibold text-[var(--accent-primary)]'
                    : 'font-medium text-[var(--text-primary)]'
                }`}
              >
                Midnight Luxury
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPalette('botanical-sage')}
              aria-pressed={isBotanicalSageActive}
              className={`relative flex min-h-[90px] sm:min-h-[96px] flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3.5 text-center transition-all cursor-pointer ${
                isBotanicalSageActive
                  ? 'bg-[var(--accent-soft)] border-[var(--accent-primary)] shadow-sm'
                  : 'bg-[var(--bg-card)] border-[var(--card-border)] hover:border-[var(--accent-primary)]/70 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
              }`}
            >
              <Leaf
                className={`h-6 w-6 shrink-0 ${
                  isBotanicalSageActive ? 'text-[var(--accent-primary)]' : 'text-[#73977B]'
                }`}
                strokeWidth={isBotanicalSageActive ? 2.1 : 1.85}
              />
              <span
                className={`text-xs leading-tight tracking-tight ${
                  isBotanicalSageActive
                    ? 'font-semibold text-[var(--accent-primary)]'
                    : 'font-medium text-[var(--text-primary)]'
                }`}
              >
                Botanical Sage
              </span>
            </button>
          </div>
        </div>

        {/* Dotted Draggable Note Text Size Progress Slider */}
        <div>
          <div className="flex items-center justify-between px-1 mb-2">
            <h2 className="text-xs font-semibold text-[var(--text-secondary)]">
              Note Text Size
            </h2>
            <span className="text-xs font-semibold tabular-nums text-[var(--accent-primary)]">
              {clampedSize}px
            </span>
          </div>

          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] px-4 py-4">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                aria-label="Decrease note text size"
                onClick={() =>
                  setNoteFontSize(Math.max(NOTE_FONT_SIZE_MIN, clampedSize - 1))
                }
                disabled={clampedSize <= NOTE_FONT_SIZE_MIN}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-35 cursor-pointer"
              >
                A
              </button>

              <div
                ref={trackRef}
                role="slider"
                tabIndex={0}
                aria-label="Note Text Size"
                aria-valuemin={NOTE_FONT_SIZE_MIN}
                aria-valuemax={NOTE_FONT_SIZE_MAX}
                aria-valuenow={clampedSize}
                onPointerDown={handleTrackPointerDown}
                onPointerMove={handleTrackPointerMove}
                onKeyDown={handleTrackKeyDown}
                className="relative mx-2.5 flex-1 h-10 flex items-center select-none touch-none cursor-pointer focus:outline-none"
              >
                {/* Background track */}
                <div className="relative h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent-primary)] transition-[width] duration-75"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>

                {/* Stepped dots along the progress bar */}
                {FONT_SIZE_STEPS.map((step) => {
                  const stepPercent =
                    ((step - NOTE_FONT_SIZE_MIN) /
                      (NOTE_FONT_SIZE_MAX - NOTE_FONT_SIZE_MIN)) *
                    100;
                  const isFilled = step <= clampedSize;
                  const isCurrent = step === clampedSize;
                  return (
                    <span
                      key={step}
                      style={{ left: `${stepPercent}%` }}
                      className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 block h-1.5 w-1.5 rounded-full transition-colors ${
                        isCurrent
                          ? 'opacity-0'
                          : isFilled
                            ? 'bg-white/85 dark:bg-[#171717]/80'
                            : 'bg-[var(--text-secondary)]/35'
                      }`}
                    />
                  );
                })}

                {/* Draggable thumb */}
                <div
                  className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-5 w-5 rounded-full bg-[var(--bg-card)] border-[2.5px] border-[var(--accent-primary)] shadow-md transition-[left] duration-75"
                  style={{ left: `${progressPercent}%` }}
                />
              </div>

              <button
                type="button"
                aria-label="Increase note text size"
                onClick={() =>
                  setNoteFontSize(Math.min(NOTE_FONT_SIZE_MAX, clampedSize + 1))
                }
                disabled={clampedSize >= NOTE_FONT_SIZE_MAX}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg font-bold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-35 cursor-pointer"
              >
                A
              </button>
            </div>
          </div>

          {/* Live Note Text Size & Theme Preview Directly Below */}
          <div className="mt-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] p-5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Preview</p>
            <h3 className="mt-2 text-base font-semibold text-[var(--text-primary)]">
              Morning reading notes
            </h3>
            <p
              className="mt-1.5 leading-relaxed text-[var(--text-secondary)]"
              style={{ fontSize: `${clampedSize}px` }}
            >
              Warm surfaces and high-contrast typography adapt seamlessly across every screen.
            </p>
          </div>
        </div>
      </section>
    </NavigationShell>
  );
}
