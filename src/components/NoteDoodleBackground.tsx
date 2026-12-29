import React, { useId } from 'react';

interface NoteDoodleBackgroundProps {
  /** Subtle tint strength override if needed */
  className?: string;
}

/**
 * Pure-code repeating SVG line-art wallpaper tailored for a notes app.
 * Automatically adapts to Light, Sage Green, and Dark themes via currentColor.
 */
export function NoteDoodleBackground({ className = '' }: NoteDoodleBackgroundProps) {
  const rawId = useId();
  const patternId = `note-doodle-tile-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none absolute inset-0 overflow-hidden text-[var(--accent-primary)] ${className}`}
    >
      <svg
        className="h-full w-full opacity-[0.20] dark:opacity-[0.14] [mask-image:radial-gradient(ellipse_72%_52%_at_50%_46%,rgba(0,0,0,0.2)_0%,rgba(0,0,0,0.78)_62%,#000_100%)]"
        width="100%"
        height="100%"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id={patternId}
            width="320"
            height="320"
            patternUnits="userSpaceOnUse"
          >
            <g
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* Spiral Notebook (top-left) */}
              <g transform="translate(26 22) rotate(-12)">
                <rect x="0" y="0" width="34" height="44" rx="4" />
                <line x1="-3" y1="9" x2="4" y2="9" />
                <line x1="-3" y1="17" x2="4" y2="17" />
                <line x1="-3" y1="25" x2="4" y2="25" />
                <line x1="-3" y1="33" x2="4" y2="33" />
                <line x1="10" y1="13" x2="26" y2="13" />
                <line x1="10" y1="21" x2="26" y2="21" />
                <line x1="10" y1="29" x2="21" y2="29" />
              </g>

              {/* Lightbulb / Idea (top-center-left) */}
              <g transform="translate(108 18) rotate(10)">
                <path d="M16 7a11 11 0 0 0-7 19.5c1.6 1.4 2.5 3.1 2.7 5h8.6c.2-1.9 1.1-3.6 2.7-5A11 11 0 0 0 16 7Z" />
                <line x1="12" y1="35" x2="20" y2="35" />
                <line x1="13.5" y1="39" x2="18.5" y2="39" />
                <path d="M13 21c1.2 1.2 4.8 1.2 6 0" />
                <line x1="16" y1="0" x2="16" y2="3" />
                <line x1="2" y1="17" x2="5" y2="17" />
                <line x1="27" y1="17" x2="30" y2="17" />
                <line x1="5" y1="5" x2="7.5" y2="7.5" />
                <line x1="27" y1="5" x2="24.5" y2="7.5" />
              </g>

              {/* Magnifying Glass / Search (top-center-right) */}
              <g transform="translate(188 18) rotate(-8)">
                <circle cx="15" cy="15" r="12" />
                <path d="M10 11a7 7 0 0 1 6-3" />
                <path d="M24 24l12 12a2.5 2.5 0 0 1-3.5 3.5L20.5 27.5" />
              </g>

              {/* Paper Plane / Share & Sync (top-right) */}
              <g transform="translate(264 30) rotate(-14)">
                <path d="M0 14L38 0L26 32L16 19L0 14Z" />
                <line x1="16" y1="19" x2="38" y2="0" />
                <path d="M16 19v9l5-4" />
              </g>

              {/* Pencil (upper-left) */}
              <g transform="translate(14 108) rotate(32)">
                <path d="M0 4h32l8 4-8 4H0z" />
                <line x1="7" y1="4" x2="7" y2="12" />
                <line x1="32" y1="4" x2="32" y2="12" />
                <line x1="37" y1="6.5" x2="37" y2="9.5" />
              </g>

              {/* Sticky Note (upper-mid-left) */}
              <g transform="translate(76 92) rotate(-7)">
                <path d="M0 0h34v25l-9 9H0Z" />
                <path d="M25 34v-9h9" />
                <line x1="7" y1="10" x2="25" y2="10" />
                <line x1="7" y1="17" x2="23" y2="17" />
                <line x1="7" y1="24" x2="17" y2="24" />
              </g>

              {/* Open Journal / Book (center) */}
              <g transform="translate(140 86) rotate(8)">
                <path d="M24 6c-6-4-15-4-22-1v34c7-3 16-3 22 1 6-4 15-4 22-1V5c-7-3-16-3-22 1Z" />
                <line x1="24" y1="6" x2="24" y2="40" />
                <line x1="7" y1="13" x2="18" y2="13" />
                <line x1="7" y1="20" x2="18" y2="20" />
                <line x1="7" y1="27" x2="15" y2="27" />
                <line x1="30" y1="13" x2="41" y2="13" />
                <line x1="30" y1="20" x2="41" y2="20" />
                <line x1="30" y1="27" x2="38" y2="27" />
              </g>

              {/* Paperclip (upper-mid-right) */}
              <g transform="translate(226 88) rotate(36)">
                <path d="M8 28V9a6 6 0 0 1 12 0v23a8 8 0 0 1-16 0V12" />
              </g>

              {/* Padlock / Locked Note (upper-right) */}
              <g transform="translate(274 96) rotate(11)">
                <path d="M6 16v-5a8 8 0 0 1 16 0v5" />
                <rect x="0" y="16" width="28" height="22" rx="4" />
                <circle cx="14" cy="26" r="2.5" />
                <line x1="14" y1="28.5" x2="14" y2="33" />
              </g>

              {/* Folder (middle-left) */}
              <g transform="translate(18 168) rotate(-8)">
                <path d="M0 8a4 4 0 0 1 4-4h11l4 5h19a4 4 0 0 1 4 4v18a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4Z" />
                <line x1="0" y1="14" x2="42" y2="14" />
              </g>

              {/* Voice Microphone (middle-center-left) */}
              <g transform="translate(92 164) rotate(12)">
                <rect x="8" y="0" width="14" height="23" rx="7" />
                <path d="M2 16a13 13 0 0 0 26 0" />
                <line x1="15" y1="29" x2="15" y2="36" />
                <line x1="9" y1="36" x2="21" y2="36" />
              </g>

              {/* Checklist Pad (middle-center-right) */}
              <g transform="translate(170 162) rotate(-10)">
                <rect x="0" y="0" width="38" height="44" rx="5" />
                <path d="M8 13l2.5 2.5L15 11" />
                <line x1="19" y1="13" x2="31" y2="13" />
                <path d="M8 23l2.5 2.5L15 21" />
                <line x1="19" y1="23" x2="31" y2="23" />
                <rect x="8" y="31" width="6" height="6" rx="1.5" />
                <line x1="19" y1="34" x2="28" y2="34" />
              </g>

              {/* Fountain Pen Nib (middle-right) */}
              <g transform="translate(248 168) rotate(-32)">
                <path d="M12 0L24 22L17 34H7L0 22L12 0Z" />
                <line x1="12" y1="0" x2="12" y2="17" />
                <circle cx="12" cy="19.5" r="2.2" />
                <line x1="6" y1="38" x2="18" y2="38" />
              </g>

              {/* Bookmark Ribbon (bottom-left) */}
              <g transform="translate(30 248) rotate(11)">
                <path d="M0 3a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v35l-12-8-12 8Z" />
                <line x1="6" y1="8" x2="18" y2="8" />
              </g>

              {/* Push Pin (bottom-center-left) */}
              <g transform="translate(98 242) rotate(-24)">
                <path d="M8 0h12l-1 14 5 5H4l5-5L8 0Z" />
                <line x1="14" y1="19" x2="14" y2="36" />
              </g>

              {/* Highlighter Marker (bottom-center) */}
              <g transform="translate(152 252) rotate(18)">
                <rect x="6" y="0" width="14" height="30" rx="3" />
                <path d="M8 30l-1 8 10-4-1-4" />
                <line x1="6" y1="8" x2="20" y2="8" />
              </g>

              {/* Small Ruled Note Card (bottom-center-right) */}
              <g transform="translate(216 244) rotate(8)">
                <rect x="0" y="0" width="38" height="30" rx="4" />
                <line x1="7" y1="9" x2="24" y2="9" />
                <line x1="7" y1="16" x2="31" y2="16" />
                <line x1="7" y1="23" x2="21" y2="23" />
              </g>

              {/* Speech / Quick Note Bubble (bottom-right) */}
              <g transform="translate(274 248) rotate(-9)">
                <path d="M0 6a6 6 0 0 1 6-6h22a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6H14l-7 7v-7H6a6 6 0 0 1-6-6Z" />
                <line x1="8" y1="10" x2="26" y2="10" />
                <line x1="8" y1="16" x2="20" y2="16" />
              </g>

              {/* Small playful notebook filler accents */}
              <path d="M84 44h8M88 40v8" />
              <path d="M168 48h7M168 53h7" />
              <path d="M242 20c3-2 6 2 3 5-2 2-6 1-6-2" />
              <path d="M62 146h8M66 142v8" />
              <path d="M150 144c2.5-2.5 6.5 1 4 4.5-2 2.5-6.5 2-7-1" />
              <path d="M294 68l2.2 4.8 4.8 2.2-4.8 2.2L294 82l-2.2-4.8-4.8-2.2 4.8-2.2Z" />
              <path d="M138 220l2 4 4 2-4 2-2 4-2-4-4-2 4-2Z" />
              <path d="M296 154h6M296 159h6" />
              <path d="M14 226l5 5M19 226l-5 5" />
              <path d="M204 300h7M207.5 296.5v7" />
              <path d="M72 296c2.5 0 4.5 2 4.5 4.5s-2 4.5-4.5 4.5-4.5-2-4.5-4.5" />
              <path d="M262 298l5 5M267 298l-5 5" />
              <circle cx="154" cy="18" r="1.4" />
              <circle cx="232" cy="144" r="1.4" />
              <circle cx="128" cy="296" r="1.4" />
              <circle cx="18" cy="304" r="1.4" />
              <circle cx="298" cy="222" r="1.4" />
              <circle cx="64" cy="68" r="1.4" />
            </g>
          </pattern>
        </defs>

        <rect x="0" y="0" width="100%" height="100%" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
}
