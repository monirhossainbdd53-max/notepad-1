import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AUTO_SCROLL_INTERVAL_MS,
  getEffectiveHomeAdCards,
} from '../services/appControlsService';
import { HomeAdBannerConfig, HomeAdCard } from '../types/notes';

interface HomeBannerAdCardProps {
  config: HomeAdBannerConfig;
}

function buildSandboxedAdSrcDoc(embedCode: string): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background: transparent;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      img, iframe {
        max-width: 100%;
        max-height: 100%;
        border: 0;
      }
    </style>
  </head>
  <body>${embedCode}</body>
</html>`;
}

function SingleAdSlot({
  card,
  className,
  slotHeightPx,
}: {
  card: HomeAdCard;
  className: string;
  slotHeightPx?: number;
}) {
  const trimmedCode = (card.embedCode || '').trim();
  const shouldRenderIframe = Boolean(trimmedCode) && card.network !== 'admob';
  const heightPx = Math.max(50, Math.min(250, Math.round(slotHeightPx || card.heightPx || 72)));

  const srcDoc = useMemo(
    () => (shouldRenderIframe ? buildSandboxedAdSrcDoc(trimmedCode) : ''),
    [shouldRenderIframe, trimmedCode]
  );

  const cardShellClass =
    'relative overflow-hidden rounded-2xl border-2 bg-[var(--bg-card)] border-[var(--accent-primary)]/45 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none';

  if (shouldRenderIframe) {
    return (
      <div className={`${cardShellClass} ${className}`} aria-label="Sponsored banner">
        <iframe
          title="Banner advertisement"
          srcDoc={srcDoc}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          style={{ height: `${heightPx}px` }}
          className="block w-full border-0"
        />
      </div>
    );
  }

  // Empty card matching exact Home NoteCard dimensions, border, background, and shadow.
  return (
    <div
      data-admob-unit-id={card.network === 'admob' ? card.adUnitId || undefined : undefined}
      aria-label="Ad space"
      style={slotHeightPx ? { minHeight: `${heightPx}px` } : undefined}
      className={`${cardShellClass} p-3 sm:p-3.5 ${className}`}
    >
      <div aria-hidden="true" className="invisible select-none pointer-events-none">
        <div className="text-[15px] sm:text-base font-semibold leading-snug">&nbsp;</div>
        <div className="mt-1 text-[13.5px] sm:text-sm leading-snug">&nbsp;</div>
        <div className="mt-2 text-xs">&nbsp;</div>
      </div>
    </div>
  );
}

export function HomeBannerAdCard({ config }: HomeBannerAdCardProps) {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const trackRef = useRef<HTMLDivElement>(null);
  const activeIndexRef = useRef(0);
  const pausedRef = useRef(false);
  const resumeTimerRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const cards = useMemo(() => getEffectiveHomeAdCards(config), [config]);
  const isCarousel = cards.length > 1;
  const maxHeightPx = useMemo(() => {
    if (cards.length === 0) return undefined;
    return cards.reduce((max, c) => Math.max(max, c.heightPx || 72), 72);
  }, [cards]);

  useEffect(() => {
    if (!config.enabled || !isOnline || !isCarousel) return;

    const pauseTemporarily = (delayMs = 4500) => {
      pausedRef.current = true;
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
      resumeTimerRef.current = window.setTimeout(() => {
        pausedRef.current = false;
        resumeTimerRef.current = null;
      }, delayMs);
    };

    const track = trackRef.current;
    const handleInteractStart = () => {
      pausedRef.current = true;
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
    };
    const handleInteractEnd = () => pauseTemporarily(3500);
    const handleScroll = () => {
      if (!track || scrollRafRef.current !== null) return;
      scrollRafRef.current = window.requestAnimationFrame(() => {
        scrollRafRef.current = null;
        const children = Array.from(track.children) as HTMLElement[];
        if (children.length === 0) return;
        let closestIdx = 0;
        let closestDist = Infinity;
        for (let i = 0; i < children.length; i += 1) {
          const dist = Math.abs(children[i].offsetLeft - track.scrollLeft);
          if (dist < closestDist) {
            closestDist = dist;
            closestIdx = i;
          }
        }
        activeIndexRef.current = closestIdx;
      });
    };

    if (track) {
      track.addEventListener('pointerdown', handleInteractStart, { passive: true });
      track.addEventListener('pointerup', handleInteractEnd, { passive: true });
      track.addEventListener('pointercancel', handleInteractEnd, { passive: true });
      track.addEventListener('mouseenter', handleInteractStart, { passive: true });
      track.addEventListener('mouseleave', handleInteractEnd, { passive: true });
      track.addEventListener('scroll', handleScroll, { passive: true });
    }

    const intervalId = window.setInterval(() => {
      if (pausedRef.current || !trackRef.current) return;
      const children = Array.from(trackRef.current.children) as HTMLElement[];
      if (children.length <= 1) return;
      const nextIdx = (activeIndexRef.current + 1) % children.length;
      activeIndexRef.current = nextIdx;
      const target = children[nextIdx];
      trackRef.current.scrollTo({
        left: nextIdx === 0 ? 0 : target.offsetLeft,
        behavior: 'smooth',
      });
    }, AUTO_SCROLL_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
        resumeTimerRef.current = null;
      }
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
      if (track) {
        track.removeEventListener('pointerdown', handleInteractStart);
        track.removeEventListener('pointerup', handleInteractEnd);
        track.removeEventListener('pointercancel', handleInteractEnd);
        track.removeEventListener('mouseenter', handleInteractStart);
        track.removeEventListener('mouseleave', handleInteractEnd);
        track.removeEventListener('scroll', handleScroll);
      }
    };
  }, [config.enabled, isOnline, isCarousel, cards.length]);

  if (!config.enabled || !isOnline) {
    return null;
  }

  // Empty placeholder shell when no ad cards have been added yet
  if (cards.length === 0) {
    return (
      <div
        aria-label="Ad space"
        className="relative w-full overflow-hidden rounded-2xl border-2 bg-[var(--bg-card)] border-[var(--accent-primary)]/45 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none p-3 sm:p-3.5"
      >
        <div aria-hidden="true" className="invisible select-none pointer-events-none">
          <div className="text-[15px] sm:text-base font-semibold leading-snug">&nbsp;</div>
          <div className="mt-1 text-[13.5px] sm:text-sm leading-snug">&nbsp;</div>
          <div className="mt-2 text-xs">&nbsp;</div>
        </div>
      </div>
    );
  }

  if (cards.length === 1) {
    return <SingleAdSlot card={cards[0]} className="w-full" />;
  }

  return (
    <div
      ref={trackRef}
      role="region"
      aria-label="Sponsored banner carousel"
      className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory no-scrollbar scroll-smooth"
    >
      {cards.map((card) => (
        <SingleAdSlot
          key={card.id}
          card={card}
          slotHeightPx={maxHeightPx}
          className="w-[88%] shrink-0 snap-start"
        />
      ))}
    </div>
  );
}
