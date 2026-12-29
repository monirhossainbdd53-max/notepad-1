import React, { useMemo } from 'react';
import { HomeAdBannerConfig } from '../types/notes';

interface HomeBannerAdCardProps {
  config: HomeAdBannerConfig;
}

const HEIGHT_CLASS_MAP: Record<number, string> = {
  60: 'min-h-[60px] h-[60px]',
  72: 'min-h-[72px] h-[72px]',
  90: 'min-h-[90px] h-[90px]',
  120: 'min-h-[120px] h-[120px]',
};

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

export function HomeBannerAdCard({ config }: HomeBannerAdCardProps) {
  const heightKey = config.heightPx in HEIGHT_CLASS_MAP ? config.heightPx : 72;
  const trimmedCode = (config.embedCode || '').trim();
  const shouldRenderIframe = Boolean(trimmedCode) && config.network !== 'admob';

  const srcDoc = useMemo(
    () => (shouldRenderIframe ? buildSandboxedAdSrcDoc(trimmedCode) : ''),
    [shouldRenderIframe, trimmedCode]
  );

  if (!config.enabled) {
    return null;
  }

  const cardShellClass =
    'relative w-full overflow-hidden rounded-2xl border-2 bg-[var(--bg-card)] border-[var(--accent-primary)]/45 shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-none';

  if (shouldRenderIframe) {
    return (
      <div className={cardShellClass} aria-label="Sponsored banner">
        <iframe
          title="Banner advertisement"
          srcDoc={srcDoc}
          sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
          referrerPolicy="no-referrer"
          className={`block w-full border-0 ${HEIGHT_CLASS_MAP[heightKey]}`}
        />
      </div>
    );
  }

  // Empty card matching exact Home NoteCard dimensions, border, background, and shadow with nothing inside.
  return (
    <div
      data-admob-unit-id={config.network === 'admob' ? config.adUnitId || undefined : undefined}
      aria-label="Ad space"
      className={`${cardShellClass} p-3 sm:p-3.5`}
    >
      <div aria-hidden="true" className="invisible select-none pointer-events-none">
        <div className="text-[15px] sm:text-base font-semibold leading-snug">&nbsp;</div>
        <div className="mt-1 text-[13.5px] sm:text-sm leading-snug">&nbsp;</div>
        <div className="mt-2 text-xs">&nbsp;</div>
      </div>
    </div>
  );
}
