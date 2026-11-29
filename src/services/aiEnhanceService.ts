import { sanitizeNoteThemeHtml } from '../utils/noteHelpers';

export type AiEnhanceMode = 'story' | 'calculation' | 'mixed' | 'general';

export interface AiEnhanceResult {
  detectedType: AiEnhanceMode;
  suggestedTitle: string;
  summary: string;
  formattedHtml: string;
}

function apiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  return `${base}${path}`;
}

interface ExtractedNotePayload {
  plainText: string;
  preservedImages: string[];
}

function serializeTableElement(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length === 0) return '';
  return rows
    .map((tr) => {
      const cells = Array.from(tr.children).map((cell) =>
        (cell.textContent || '').replace(/\s+/g, ' ').trim()
      );
      return cells.join(' | ');
    })
    .filter((line) => line.replace(/\|/g, '').trim().length > 0)
    .join('\n');
}

export function extractEnhancePayload(rawHtml: string): ExtractedNotePayload {
  if (!rawHtml || typeof document === 'undefined') {
    return { plainText: rawHtml.replace(/<[^>]*>/g, ' ').trim(), preservedImages: [] };
  }

  const container = document.createElement('div');
  container.innerHTML = rawHtml;

  // Strip UI-only helper chrome
  container.querySelectorAll('.note-image-controls, .note-code-header').forEach((el) => el.remove());

  const preservedImages: string[] = [];
  container.querySelectorAll('.note-image-block').forEach((block) => {
    const imgHtml = block.outerHTML;
    const idx = preservedImages.length;
    preservedImages.push(imgHtml);
    const marker = document.createElement('p');
    marker.textContent = `[IMAGE_${idx}]`;
    block.parentNode?.replaceChild(marker, block);
  });

  // Replace checklist items with readable markers
  container.querySelectorAll('.note-check-item').forEach((item) => {
    const checked = item.getAttribute('data-checked') === 'true';
    const text = (item.querySelector('.note-check-text')?.textContent || item.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
    const p = document.createElement('p');
    p.textContent = `${checked ? '[x]' : '[ ]'} ${text}`;
    item.parentNode?.replaceChild(p, item);
  });

  // Replace tables with pipe-separated lines so numbers/columns remain intact
  container.querySelectorAll('table').forEach((table) => {
    const tableText = serializeTableElement(table);
    const pre = document.createElement('p');
    pre.textContent = tableText;
    const wrap = table.closest('.note-table-wrap');
    if (wrap && wrap.parentNode) {
      wrap.parentNode.replaceChild(pre, wrap);
    } else if (table.parentNode) {
      table.parentNode.replaceChild(pre, table);
    }
  });

  const lines: string[] = [];
  const walkBlock = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent || '';
      if (txt.trim()) lines.push(txt.trim());
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;

    if (tag === 'BR') {
      lines.push('');
      return;
    }

    if (tag === 'UL' || tag === 'OL') {
      const items = Array.from(el.children).filter((c) => c.tagName === 'LI');
      items.forEach((li, idx) => {
        const text = (li.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) {
          lines.push(tag === 'OL' ? `${idx + 1}. ${text}` : `- ${text}`);
        }
      });
      return;
    }

    if (
      tag === 'P' ||
      tag === 'DIV' ||
      tag === 'H1' ||
      tag === 'H2' ||
      tag === 'H3' ||
      tag === 'BLOCKQUOTE' ||
      tag === 'PRE' ||
      tag === 'LI'
    ) {
      const hasChildBlocks = Array.from(el.children).some((c) =>
        ['P', 'DIV', 'H1', 'H2', 'H3', 'UL', 'OL', 'BLOCKQUOTE', 'PRE'].includes(c.tagName)
      );
      if (hasChildBlocks) {
        Array.from(el.childNodes).forEach(walkBlock);
        return;
      }
      // Preserve explicit <br> inside paragraphs
      const clone = el.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      const text = (clone.textContent || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .join('\n');
      if (text) lines.push(text);
      return;
    }

    Array.from(el.childNodes).forEach(walkBlock);
  };

  Array.from(container.childNodes).forEach(walkBlock);

  const plainText = lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { plainText, preservedImages };
}

const ALLOWED_TAGS = new Set([
  'H2',
  'H3',
  'P',
  'BR',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'HR',
  'DIV',
  'TABLE',
  'THEAD',
  'TBODY',
  'TR',
  'TH',
  'TD',
  'SPAN',
]);

function sanitizeNodeInto(source: Node, targetParent: Node, doc: Document): void {
  if (source.nodeType === Node.TEXT_NODE) {
    targetParent.appendChild(doc.createTextNode(source.textContent || ''));
    return;
  }

  if (source.nodeType !== Node.ELEMENT_NODE) return;

  const el = source as HTMLElement;
  const tag = el.tagName.toUpperCase();

  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
    return;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    Array.from(el.childNodes).forEach((child) => sanitizeNodeInto(child, targetParent, doc));
    return;
  }

  const outTag = tag === 'H3' ? 'h2' : tag.toLowerCase();
  const cleanEl = doc.createElement(outTag);

  if (tag === 'DIV') {
    if (el.classList.contains('note-table-wrap')) {
      cleanEl.className = 'note-table-wrap';
    }
  } else if (tag === 'TABLE') {
    cleanEl.className = 'note-table';
  }

  Array.from(el.childNodes).forEach((child) => sanitizeNodeInto(child, cleanEl, doc));

  if (tag === 'TABLE') {
    const alreadyWrapped =
      targetParent instanceof HTMLElement &&
      targetParent.tagName === 'DIV' &&
      targetParent.classList.contains('note-table-wrap');
    if (alreadyWrapped) {
      targetParent.appendChild(cleanEl);
    } else {
      const wrap = doc.createElement('div');
      wrap.className = 'note-table-wrap';
      wrap.appendChild(cleanEl);
      targetParent.appendChild(wrap);
    }
    return;
  }

  targetParent.appendChild(cleanEl);
}

export function sanitizeEnhancedHtml(rawHtml: string, preservedImages: string[]): string {
  if (typeof document === 'undefined') return rawHtml;

  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${rawHtml || ''}</div>`, 'text/html');
  const sourceRoot = parsed.body.firstElementChild;

  const outContainer = document.createElement('div');
  if (sourceRoot) {
    Array.from(sourceRoot.childNodes).forEach((child) =>
      sanitizeNodeInto(child, outContainer, document)
    );
  }

  const usedImageIndices = new Set<number>();

  // Replace [IMAGE_n] markers with the user's original image blocks
  const restoreMarkers = () => {
    const paragraphs = Array.from(outContainer.querySelectorAll('p, div, li'));
    for (const el of paragraphs) {
      if (el.classList.contains('note-table-wrap')) continue;
      const text = (el.textContent || '').trim();
      const exactMatch = /^\[IMAGE_(\d+)\]$/.exec(text);
      if (exactMatch) {
        const idx = Number(exactMatch[1]);
        const originalHtml = preservedImages[idx];
        if (originalHtml) {
          usedImageIndices.add(idx);
          const tpl = document.createElement('template');
          tpl.innerHTML = originalHtml;
          const restored = tpl.content.firstElementChild;
          if (restored) {
            el.parentNode?.replaceChild(restored, el);
          }
        } else {
          el.remove();
        }
      }
    }

    // Handle any inline text markers that weren't sole paragraph contents
    const walker = document.createTreeWalker(outContainer, NodeFilter.SHOW_TEXT, null);
    const textNodes: Text[] = [];
    let current = walker.nextNode();
    while (current) {
      if (/\[IMAGE_\d+\]/.test(current.textContent || '')) {
        textNodes.push(current as Text);
      }
      current = walker.nextNode();
    }
    for (const tNode of textNodes) {
      tNode.textContent = (tNode.textContent || '').replace(/\[IMAGE_(\d+)\]/g, '').trim();
    }
  };

  restoreMarkers();

  // Guarantee zero user images/sketches are ever lost
  preservedImages.forEach((imgHtml, idx) => {
    if (usedImageIndices.has(idx)) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = imgHtml;
    const restored = tpl.content.firstElementChild;
    if (restored) {
      outContainer.appendChild(restored);
    }
  });

  // Ensure an editable paragraph at the end if trailing block is a table or image
  const lastEl = outContainer.lastElementChild;
  if (
    lastEl &&
    (lastEl.classList.contains('note-table-wrap') ||
      lastEl.classList.contains('note-image-block') ||
      lastEl.tagName === 'HR')
  ) {
    const trailingP = document.createElement('p');
    trailingP.innerHTML = '<br>';
    outContainer.appendChild(trailingP);
  }

  return sanitizeNoteThemeHtml(outContainer.innerHTML);
}

export async function enhanceNoteWithAi(params: {
  title: string;
  contentHtml: string;
}): Promise<AiEnhanceResult> {
  const { plainText, preservedImages } = extractEnhancePayload(params.contentHtml);
  const cleanPlain = plainText.replace(/\[IMAGE_\d+\]/g, '').trim();

  if (!cleanPlain) {
    throw new Error('Write some text in your note first to enhance it.');
  }

  const res = await fetch(apiUrl('/api/ai/enhance'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: params.title.trim(),
      contentText: plainText,
      imageCount: preservedImages.length,
    }),
  });

  let data: {
    detectedType?: string;
    suggestedTitle?: string;
    summary?: string;
    formattedHtml?: string;
    error?: string;
  } = {};
  const rawBody = await res.text();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  try {
    if (!contentType.includes('application/json') && rawBody.trim().startsWith('<')) {
      throw new Error('HTML_FALLBACK');
    }
    data = (rawBody ? JSON.parse(rawBody) : {}) as typeof data;
  } catch (parseErr) {
    if (parseErr instanceof Error && parseErr.message === 'HTML_FALLBACK') {
      throw new Error(
        'AI backend endpoint could not be reached here. Please refresh the preview or check VITE_API_BASE_URL if running on mobile.'
      );
    }
    throw new Error(
      res.ok
        ? 'AI service returned an unexpected response. Please try again.'
        : 'Could not reach AI Enhance service.'
    );
  }

  if (!res.ok) {
    throw new Error(data.error || 'Could not enhance note right now.');
  }

  const formattedHtml = sanitizeEnhancedHtml(data.formattedHtml || '', preservedImages);
  if (!formattedHtml.trim()) {
    throw new Error('AI returned an empty response. Please try again.');
  }

  const detectedType: AiEnhanceMode =
    data.detectedType === 'story' ||
    data.detectedType === 'calculation' ||
    data.detectedType === 'mixed' ||
    data.detectedType === 'general'
      ? data.detectedType
      : 'general';

  return {
    detectedType,
    suggestedTitle: (data.suggestedTitle || '').trim(),
    summary: (data.summary || '').trim(),
    formattedHtml,
  };
}
