const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';
const ASCII_DIGITS = '0123456789';

function bengaliToAsciiDigits(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    const idx = BENGALI_DIGITS.indexOf(ch);
    out += idx >= 0 ? ASCII_DIGITS[idx] : ch;
  }
  return out;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isSafeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^www\./i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed, 'https://example.invalid');
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'mailto:' ||
      parsed.protocol === 'tel:'
    ) {
      if (
        parsed.origin === 'https://example.invalid' &&
        !/^(https?:|mailto:|tel:)/i.test(trimmed)
      ) {
        return null;
      }
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

function isSafeImgSrc(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}

function createCodeBlockHtml(codeText: string, langLabel = 'Code'): string {
  const escapedCode = escapeHtml(codeText.replace(/\n$/, ''));
  const safeLang = escapeHtml(langLabel.trim() || 'Code');
  return (
    `<div class="note-code-block" data-code-block="true">` +
    `<div class="note-code-header" contenteditable="false">` +
    `<span class="note-code-lang">${safeLang}</span>` +
    `<button type="button" class="note-code-copy" data-action="copy-code">Copy</button>` +
    `</div>` +
    `<pre><code>${escapedCode || '<br>'}</code></pre>` +
    `</div>`
  );
}

/**
 * Formats inline WhatsApp / Markdown tokens inside plain text while protecting:
 * - inline code `...`
 * - URLs (https://..., http://..., www....)
 * - dotted leaders (......), dashes (----), repeated symbols (****)
 * - Bengali Unicode text (does NOT rely on ASCII \b boundaries)
 */
function formatInlinePlainText(raw: string): string {
  if (!raw) return '';

  const tokens: string[] = [];
  const stash = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `\uE000${idx}\uE001`;
  };

  let text = raw;

  // 1. Protect inline code `code`
  text = text.replace(/`([^`\n]+?)`/g, (_m, inner: string) => {
    return stash(`<code class="note-inline-code">${escapeHtml(inner)}</code>`);
  });

  // 2. Protect and linkify URLs so underscores/asterisks inside URLs aren't altered
  text = text.replace(
    /((?:https?:\/\/|www\.)[^\s<>"'\uE000-\uE001]+)/gi,
    (match: string) => {
      let url = match;
      let trailing = '';
      while (url.length > 0 && /[.,;:!?)\]}'"]$/.test(url)) {
        const last = url[url.length - 1];
        if (last === ')' && (url.match(/\(/g)?.length || 0) >= (url.match(/\)/g)?.length || 0)) {
          break;
        }
        trailing = last + trailing;
        url = url.slice(0, -1);
      }
      const safe = isSafeHref(url);
      if (!safe) return match;
      const anchor = `<a href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`;
      return `${stash(anchor)}${trailing}`;
    }
  );

  // Escape remaining plain HTML characters before injecting formatting tags
  text = escapeHtml(text);

  // Boundary rule compatible with Bengali, Latin, emojis, punctuation, and HTML-escaped quotes/brackets
  const BOUNDARY_START = `(^|[\\s([{"'“‘—–\\-/:;,.!?।|])`;
  const BOUNDARY_END = `(?=$|[\\s)\\]}"'”’—–\\-/:;,.!?।|]|&quot;|&gt;|&lt;)`;

  // 3. Bold + Italic: ***text***
  text = text.replace(
    new RegExp(`${BOUNDARY_START}\\*{3}(?=[^\\s*])([^\\n*]*?[^\\s*])\\*{3}${BOUNDARY_END}`, 'g'),
    '$1<strong><em>$2</em></strong>'
  );

  // 4. Markdown Bold: **text**
  text = text.replace(
    new RegExp(`${BOUNDARY_START}\\*{2}(?=[^\\s*])((?:(?!\\*{2})[^\\n])+?[^\\s*]|[^\\s*])\\*{2}${BOUNDARY_END}`, 'g'),
    '$1<strong>$2</strong>'
  );

  // 5. WhatsApp Bold: *text* (avoid matching standalone **** or math like 2*3*4)
  text = text.replace(
    new RegExp(`${BOUNDARY_START}\\*(?=[^\\s*])([^\\n*]*?[^\\s*]|[^\\s*])\\*${BOUNDARY_END}`, 'g'),
    (_m, prefix: string, inner: string) => {
      // Keep pure numeric expressions like 2*3*4 untouched if bordered weirdly
      if (!inner.trim()) return _m;
      return `${prefix}<strong>${inner}</strong>`;
    }
  );

  // 6. Double Strikethrough: ~~text~~
  text = text.replace(
    new RegExp(`${BOUNDARY_START}~~(?=[^\\s~])([^\\n~]*?[^\\s~]|[^\\s~])~~${BOUNDARY_END}`, 'g'),
    '$1<s>$2</s>'
  );

  // 7. WhatsApp Strikethrough: ~text~
  text = text.replace(
    new RegExp(`${BOUNDARY_START}~(?=[^\\s~])([^\\n~]*?[^\\s~]|[^\\s~])~${BOUNDARY_END}`, 'g'),
    '$1<s>$2</s>'
  );

  // 8. Italic: _text_ (avoid matching snake_case identifiers)
  text = text.replace(
    new RegExp(`${BOUNDARY_START}_(?=[^\\s_])([^\\n_]*?[^\\s_]|[^\\s_])_${BOUNDARY_END}`, 'g'),
    '$1<em>$2</em>'
  );

  // 9. Preserve repeated leading spaces / indentation (2+ spaces) as non-breaking spaces
  text = text.replace(/^( {2,})/g, (spaces) => '&nbsp;'.repeat(spaces.length));
  text = text.replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;');

  // Restore stashed inline code and URLs
  text = text.replace(/\uE000(\d+)\uE001/g, (_m, idxStr: string) => tokens[Number(idxStr)] ?? '');

  return text;
}

const BULLET_LINE_RE = /^([ \t]*)([•●○◦▪▫▸▹‣⁃·\-–—*])\s+(\S.*)$/;
const ORDERED_LINE_RE = /^([ \t]*)([0-9০-৯]+)[.)]\s+(\S.*)$/;
const BLOCKQUOTE_LINE_RE = /^[ \t]*>\s?(.*)$/;
const CODE_FENCE_RE = /^[ \t]*```([a-zA-Z0-9_+#.-]*)[ \t]*$/;
const HEADING_RE = /^[ \t]*(#{1,4})\s+(\S.*)$/;

interface ParsedBulletMatch {
  kind: 'ul';
  indent: number;
  text: string;
}

interface ParsedOrderedMatch {
  kind: 'ol';
  indent: number;
  number: number;
  isBengali: boolean;
  text: string;
}

type ListMatch = ParsedBulletMatch | ParsedOrderedMatch;

function matchListLine(line: string): ListMatch | null {
  // Never treat pure dot/dash/star divider lines like "-----", "****", "••••" as list items
  const trimmed = line.trim();
  if (!trimmed) return null;
  if (/^[•●○◦▪▫▸▹‣⁃·\-–—*._=]+$/.test(trimmed)) return null;

  const bullet = line.match(BULLET_LINE_RE);
  if (bullet) {
    const [, indentStr, marker, content] = bullet;
    // Skip markdown bold start like "*word* ..." where marker is '*' and content doesn't have space before word
    // Note: BULLET_LINE_RE already requires whitespace after marker, so "* item" matches while "*bold*" does not.
    // Guard against "* * * *" decorative rows
    if (/^[•●○◦▪▫▸▹‣⁃·\-–—*._=\s]+$/.test(content)) return null;
    if (marker === '·' && /^\s*·/.test(content)) return null;
    const indent = indentStr.replace(/\t/g, '  ').length;
    return { kind: 'ul', indent, text: content };
  }

  const ordered = line.match(ORDERED_LINE_RE);
  if (ordered) {
    const [, indentStr, numStr, content] = ordered;
    const isBengali = /[০-৯]/.test(numStr);
    const num = parseInt(bengaliToAsciiDigits(numStr), 10);
    if (!Number.isFinite(num) || num < 0 || num > 9999) return null;
    const indent = indentStr.replace(/\t/g, '  ').length;
    return { kind: 'ol', indent, number: num, isBengali, text: content };
  }

  return null;
}

function isSimplePlainListMarkerOnly(line: string): boolean {
  return /^(?:[•●○◦▪▫▸▹‣⁃·\-–—*]|[0-9০-৯]+[.)])\s*$/.test(line.trim());
}

/**
 * Converts plain text (from WhatsApp, Facebook, YouTube, SMS, Notepad, etc.)
 * into clean semantic HTML preserving lists, numbering (including Bengali ১, ২, ৩),
 * bold/italic/strikethrough, code blocks, quotes, links, dot leaders, and line breaks.
 */
export function convertPlainTextToRichHtml(rawText: string): string {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');

  // Quick check: if single line with no markdown/url/list, return escaped text directly
  // so pasting a word inline inside a paragraph stays inline without wrapping in <p>.
  if (lines.length === 1) {
    const single = lines[0];
    const listMatch = matchListLine(single);
    if (!listMatch && !BLOCKQUOTE_LINE_RE.test(single) && !HEADING_RE.test(single)) {
      return formatInlinePlainText(single);
    }
  }

  const output: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 1. Fenced code block ```
    const fenceMatch = line.match(CODE_FENCE_RE);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'Code';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !CODE_FENCE_RE.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      output.push(createCodeBlockHtml(codeLines.join('\n'), lang));
      continue;
    }

    // 2. Consecutive empty lines -> keep exact visual spacing
    if (line.trim() === '') {
      output.push('<p><br></p>');
      i += 1;
      continue;
    }

    // 3. Lists (bullet or ordered, including Bengali numbering ১., ২., ৩.)
    const listStart = matchListLine(line);
    if (listStart) {
      const listKind = listStart.kind;
      const isBengaliList = listStart.kind === 'ol' && listStart.isBengali;
      const items: string[] = [];
      const startNumber = listStart.kind === 'ol' ? listStart.number : 1;

      while (i < lines.length) {
        const cur = lines[i];
        const m = matchListLine(cur);
        if (!m || m.kind !== listKind) break;
        if (listKind === 'ol' && m.kind === 'ol' && m.isBengali !== isBengaliList) break;

        // Collect continuation lines if they're indented or belong to a lone bullet marker
        const itemParts: string[] = [formatInlinePlainText(m.text)];
        i += 1;
        while (i < lines.length) {
          const next = lines[i];
          if (next.trim() === '') break;
          if (matchListLine(next)) break;
          if (BLOCKQUOTE_LINE_RE.test(next) || CODE_FENCE_RE.test(next) || HEADING_RE.test(next)) break;
          if (/^(?:[ \t]{2,})/.test(next)) {
            itemParts.push(formatInlinePlainText(next.trim()));
            i += 1;
          } else {
            break;
          }
        }
        items.push(`<li>${itemParts.join('<br>')}</li>`);
      }

      if (listKind === 'ul') {
        output.push(`<ul>${items.join('')}</ul>`);
      } else {
        const attrs: string[] = [];
        if (isBengaliList) attrs.push('class="note-ol-bengali"');
        if (startNumber > 1) attrs.push(`start="${startNumber}"`);
        const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
        output.push(`<ol${attrStr}>${items.join('')}</ol>`);
      }
      continue;
    }

    // 4. Blockquote (> text)
    if (BLOCKQUOTE_LINE_RE.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qm = lines[i].match(BLOCKQUOTE_LINE_RE);
        if (!qm) break;
        quoteLines.push(formatInlinePlainText(qm[1]));
        i += 1;
      }
      output.push(`<blockquote>${quoteLines.join('<br>')}</blockquote>`);
      continue;
    }

    // 5. Markdown Headings (# Heading)
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const tag = level <= 2 ? 'h2' : 'h3';
      output.push(`<${tag}>${formatInlinePlainText(headingMatch[2])}</${tag}>`);
      i += 1;
      continue;
    }

    // 6. Regular line (preserve consecutive dot lines, standalone markers, emojis, Unicode bold)
    if (isSimplePlainListMarkerOnly(line)) {
      output.push(`<p>${escapeHtml(line)}</p>`);
      i += 1;
      continue;
    }

    output.push(`<p>${formatInlinePlainText(line)}</p>`);
    i += 1;
  }

  return output.join('');
}

const UNSAFE_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'META',
  'LINK',
  'TITLE',
  'HEAD',
  'IFRAME',
  'FRAME',
  'FRAMESET',
  'OBJECT',
  'EMBED',
  'APPLET',
  'BASE',
  'FORM',
  'INPUT',
  'BUTTON',
  'SELECT',
  'TEXTAREA',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'MATH',
  'AUDIO',
  'VIDEO',
  'SOURCE',
  'TRACK',
]);

function isBoldWeight(weight: string): boolean {
  const w = weight.trim().toLowerCase();
  if (w === 'bold' || w === 'bolder') return true;
  const num = parseInt(w, 10);
  return Number.isFinite(num) && num >= 600;
}

function isNormalWeight(weight: string): boolean {
  const w = weight.trim().toLowerCase();
  if (w === 'normal' || w === 'lighter') return true;
  const num = parseInt(w, 10);
  return Number.isFinite(num) && num > 0 && num < 500;
}

function getSemanticWrappersFromStyle(el: HTMLElement): string[] {
  const wrappers: string[] = [];
  const style = el.style;
  if (!style) return wrappers;

  const fw = style.fontWeight || '';
  if (isBoldWeight(fw)) {
    wrappers.push('STRONG');
  }
  const fs = (style.fontStyle || '').trim().toLowerCase();
  if (fs === 'italic' || fs === 'oblique') {
    wrappers.push('EM');
  }
  const td = `${style.textDecoration || ''} ${style.textDecorationLine || ''}`.toLowerCase();
  if (td.includes('underline')) {
    wrappers.push('U');
  }
  if (td.includes('line-through')) {
    wrappers.push('S');
  }
  const va = (style.verticalAlign || '').trim().toLowerCase();
  if (va === 'super') {
    wrappers.push('SUP');
  } else if (va === 'sub') {
    wrappers.push('SUB');
  }
  return wrappers;
}

function sanitizeAndNormalizeNode(
  node: Node,
  outDoc: Document,
  inPreOrCode: boolean,
  inLink: boolean
): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = node.nodeValue || '';
    if (!raw) return null;
    if (inPreOrCode || inLink) {
      return outDoc.createTextNode(raw);
    }
    // Check if text node contains WhatsApp/Markdown formatting or bare URLs
    if (/[*_~`]|https?:\/\/|www\./i.test(raw)) {
      const html = formatInlinePlainText(raw);
      const tmp = outDoc.createElement('span');
      tmp.innerHTML = html;
      const frag = outDoc.createDocumentFragment();
      while (tmp.firstChild) {
        frag.appendChild(tmp.firstChild);
      }
      return frag;
    }
    return outDoc.createTextNode(raw);
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();

  if (UNSAFE_TAGS.has(tag)) {
    return null;
  }

  // Handle existing app code blocks cleanly
  if (el.classList.contains('note-code-block')) {
    const codeText =
      el.querySelector('pre code')?.textContent ||
      el.querySelector('pre')?.textContent ||
      '';
    const lang = el.querySelector('.note-code-lang')?.textContent || 'Code';
    const tmp = outDoc.createElement('div');
    tmp.innerHTML = createCodeBlockHtml(codeText, lang);
    return tmp.firstChild;
  }

  // Handle Google Docs quirk: <b style="font-weight:normal"> wraps the entire copied block
  const explicitNormalBold =
    (tag === 'B' || tag === 'STRONG') && isNormalWeight(el.style?.fontWeight || '');

  // Determine target semantic tag
  let targetTag: string | null = null;
  switch (tag) {
    case 'P':
      targetTag = 'P';
      break;
    case 'DIV':
    case 'SECTION':
    case 'ARTICLE':
    case 'HEADER':
    case 'FOOTER':
    case 'MAIN':
      targetTag = 'DIV';
      break;
    case 'BR':
      return outDoc.createElement('br');
    case 'HR':
      return outDoc.createElement('hr');
    case 'H1':
    case 'H2':
      targetTag = 'H2';
      break;
    case 'H3':
    case 'H4':
    case 'H5':
    case 'H6':
      targetTag = 'H3';
      break;
    case 'STRONG':
    case 'B':
      targetTag = explicitNormalBold ? null : 'STRONG';
      break;
    case 'EM':
    case 'I':
      targetTag = 'EM';
      break;
    case 'U':
      targetTag = 'U';
      break;
    case 'S':
    case 'STRIKE':
    case 'DEL':
      targetTag = 'S';
      break;
    case 'SUP':
      targetTag = 'SUP';
      break;
    case 'SUB':
      targetTag = 'SUB';
      break;
    case 'MARK':
      targetTag = 'MARK';
      break;
    case 'BLOCKQUOTE':
      targetTag = 'BLOCKQUOTE';
      break;
    case 'UL':
      targetTag = 'UL';
      break;
    case 'OL':
      targetTag = 'OL';
      break;
    case 'LI':
      targetTag = 'LI';
      break;
    case 'PRE':
      targetTag = 'PRE';
      break;
    case 'CODE':
      targetTag = 'CODE';
      break;
    case 'A':
      targetTag = 'A';
      break;
    case 'IMG': {
      const safeSrc = isSafeImgSrc(el.getAttribute('src') || '');
      if (!safeSrc) return null;
      const attrW = parseInt(el.getAttribute('width') || '', 10);
      const attrH = parseInt(el.getAttribute('height') || '', 10);
      if ((Number.isFinite(attrW) && attrW <= 2) || (Number.isFinite(attrH) && attrH <= 2)) {
        return null;
      }
      const img = outDoc.createElement('img');
      img.src = safeSrc;
      const alt = el.getAttribute('alt');
      if (alt) img.alt = alt;
      img.setAttribute('referrerpolicy', 'no-referrer');
      return img;
    }
    case 'TABLE':
      targetTag = 'TABLE';
      break;
    case 'THEAD':
    case 'TBODY':
    case 'TFOOT':
    case 'TR':
    case 'TH':
    case 'TD':
    case 'COLGROUP':
    case 'COL':
      targetTag = tag;
      break;
    default:
      // Unwrap unknown inline/layout tags (SPAN, FONT, etc.) while keeping children & semantic inline styles
      targetTag = null;
      break;
  }

  const nextInPreOrCode = inPreOrCode || tag === 'PRE' || tag === 'CODE';
  const nextInLink = inLink || tag === 'A';

  const frag = outDoc.createDocumentFragment();
  Array.from(el.childNodes).forEach((child) => {
    const cleaned = sanitizeAndNormalizeNode(child, outDoc, nextInPreOrCode, nextInLink);
    if (cleaned) frag.appendChild(cleaned);
  });

  // Skip completely empty non-void tags unless block spacer with <br>
  const styleWrappers = getSemanticWrappersFromStyle(el).filter((w) => w !== targetTag);

  let resultNode: Node;
  if (targetTag === 'A') {
    const safeHref = isSafeHref(el.getAttribute('href') || '');
    if (safeHref) {
      const a = outDoc.createElement('a');
      a.href = safeHref;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.appendChild(frag);
      resultNode = a;
    } else {
      resultNode = frag;
    }
  } else if (targetTag === 'PRE') {
    const preText = el.textContent || '';
    const tmp = outDoc.createElement('div');
    tmp.innerHTML = createCodeBlockHtml(preText, 'Code');
    return tmp.firstChild;
  } else if (targetTag === 'CODE' && !inPreOrCode) {
    const code = outDoc.createElement('code');
    code.className = 'note-inline-code';
    code.appendChild(frag);
    resultNode = code;
  } else if (targetTag) {
    const outEl = outDoc.createElement(targetTag.toLowerCase());
    if (targetTag === 'OL') {
      const startAttr = el.getAttribute('start');
      if (startAttr && /^\d+$/.test(startAttr)) {
        outEl.setAttribute('start', startAttr);
      }
      const listType = (el.style?.listStyleType || '').toLowerCase();
      if (listType === 'bengali' || el.classList.contains('note-ol-bengali')) {
        outEl.classList.add('note-ol-bengali');
      }
    }
    if (targetTag === 'TD' || targetTag === 'TH') {
      const colspan = el.getAttribute('colspan');
      const rowspan = el.getAttribute('rowspan');
      if (colspan && /^\d+$/.test(colspan)) outEl.setAttribute('colspan', colspan);
      if (rowspan && /^\d+$/.test(rowspan)) outEl.setAttribute('rowspan', rowspan);
    }
    if (targetTag === 'MARK' || el.getAttribute('data-note-highlight') === 'true') {
      outEl.setAttribute('data-note-highlight', 'true');
      outEl.style.backgroundColor = '#FFF1B8';
      outEl.style.color = '#202124';
    }
    if (targetTag === 'TABLE') {
      outEl.classList.add('note-table');
    }
    outEl.appendChild(frag);
    resultNode = outEl;
  } else {
    resultNode = frag;
  }

  // Apply semantic wrappers derived from inline CSS (e.g., font-weight: 700 -> <strong>)
  if (!inPreOrCode && styleWrappers.length > 0 && resultNode.textContent) {
    const isBlockTarget =
      targetTag !== null &&
      ['P', 'DIV', 'H2', 'H3', 'BLOCKQUOTE', 'LI', 'TD', 'TH'].includes(targetTag);
    if (isBlockTarget && resultNode.nodeType === Node.ELEMENT_NODE) {
      const blockEl = resultNode as HTMLElement;
      let inner: Node = outDoc.createDocumentFragment();
      while (blockEl.firstChild) {
        (inner as DocumentFragment).appendChild(blockEl.firstChild);
      }
      for (const wTag of styleWrappers) {
        const w = outDoc.createElement(wTag.toLowerCase());
        w.appendChild(inner);
        inner = w;
      }
      blockEl.appendChild(inner);
    } else if (!isBlockTarget) {
      for (const wTag of styleWrappers) {
        const w = outDoc.createElement(wTag.toLowerCase());
        w.appendChild(resultNode);
        resultNode = w;
      }
    }
  }

  return resultNode;
}

/**
 * Post-processes top-level DIV/P blocks in sanitized HTML:
 * If consecutive blocks start with bullet or numbered markers (common when copying
 * from Facebook Web, WhatsApp Web, or YouTube Web), converts them into real <ul>/<ol>.
 */
function upgradePlainListBlocks(container: HTMLElement, doc: Document): void {
  const children = Array.from(container.childNodes);
  const newNodes: Node[] = [];
  let i = 0;

  const isBlockCandidate = (n: Node): n is HTMLElement => {
    if (n.nodeType !== Node.ELEMENT_NODE) return false;
    const tag = (n as HTMLElement).tagName;
    if (tag !== 'DIV' && tag !== 'P') return false;
    // Only convert single-line blocks without nested block elements
    const el = n as HTMLElement;
    if (el.querySelector('ul, ol, table, blockquote, div, p, pre, img, h2, h3')) return false;
    return true;
  };

  while (i < children.length) {
    const cur = children[i];
    if (isBlockCandidate(cur)) {
      const rawText = cur.textContent || '';
      const firstMatch = matchListLine(rawText);
      if (firstMatch) {
        const kind = firstMatch.kind;
        const isBengali = firstMatch.kind === 'ol' && firstMatch.isBengali;
        const startNum = firstMatch.kind === 'ol' ? firstMatch.number : 1;
        const listEl = doc.createElement(kind);
        if (kind === 'ol') {
          if (isBengali) listEl.classList.add('note-ol-bengali');
          if (startNum > 1) listEl.setAttribute('start', String(startNum));
        }

        while (i < children.length) {
          const itemNode = children[i];
          if (!isBlockCandidate(itemNode)) break;
          const m = matchListLine(itemNode.textContent || '');
          if (!m || m.kind !== kind) break;
          if (kind === 'ol' && m.kind === 'ol' && m.isBengali !== isBengali) break;

          // Strip the leading bullet/number marker from the first text node while keeping inner HTML formatting
          stripLeadingListMarker(itemNode, kind);
          const li = doc.createElement('li');
          while (itemNode.firstChild) {
            li.appendChild(itemNode.firstChild);
          }
          listEl.appendChild(li);
          i += 1;
        }
        newNodes.push(listEl);
        continue;
      }

      // Normalize <div> to <p> for clean consistent editor behavior
      if (cur.tagName === 'DIV') {
        const p = doc.createElement('p');
        while (cur.firstChild) p.appendChild(cur.firstChild);
        if (!p.innerHTML.trim()) p.innerHTML = '<br>';
        newNodes.push(p);
        i += 1;
        continue;
      }
    }

    newNodes.push(cur);
    i += 1;
  }

  container.innerHTML = '';
  newNodes.forEach((n) => container.appendChild(n));
}

function stripLeadingListMarker(el: HTMLElement, kind: 'ul' | 'ol'): void {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  let node = walker.nextNode() as Text | null;
  const re =
    kind === 'ul'
      ? /^[ \t]*[•●○◦▪▫▸▹‣⁃·\-–—*]\s+/
      : /^[ \t]*[0-9০-৯]+[.)]\s+/;

  while (node) {
    const val = node.nodeValue || '';
    if (val.trim().length > 0) {
      node.nodeValue = val.replace(re, '');
      return;
    }
    node = walker.nextNode() as Text | null;
  }
}

/**
 * Checks if clipboard HTML is just a trivial unstyled wrapper around plain text
 * (very common on WhatsApp Web / Android Chrome / Facebook Mobile).
 */
function hasMeaningfulHtmlStructure(doc: Document): boolean {
  const body = doc.body;
  if (!body) return false;
  if (
    body.querySelector(
      'strong, b, em, i, u, s, strike, del, ul, ol, li, h1, h2, h3, h4, h5, h6, blockquote, pre, code, table, hr, a[href], img[src], mark, sup, sub'
    )
  ) {
    return true;
  }
  const styledEls = body.querySelectorAll<HTMLElement>('[style]');
  for (const el of Array.from(styledEls)) {
    if (getSemanticWrappersFromStyle(el).length > 0) return true;
  }
  return false;
}

/**
 * Main entry point for RichTextEditor onPaste.
 * Safely preserves formatting from Facebook, WhatsApp, YouTube, websites, Docs, and plain text.
 */
export function formatClipboardForPaste(pastedHtml: string, pastedText: string): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return pastedText ? convertPlainTextToRichHtml(pastedText) : '';
  }

  const trimmedHtml = (pastedHtml || '').trim();
  const normalizedText = (pastedText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  if (trimmedHtml) {
    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(trimmedHtml, 'text/html');

    // If HTML has no real formatting tags/styles and plain text has newlines/formatting,
    // prefer our smart plain-text converter for cleaner lists, line breaks, and WhatsApp syntax.
    if (!hasMeaningfulHtmlStructure(parsedDoc) && normalizedText.trim()) {
      return convertPlainTextToRichHtml(normalizedText);
    }

    const outDoc = document.implementation.createHTMLDocument('');
    const outContainer = outDoc.body;

    Array.from(parsedDoc.body.childNodes).forEach((child) => {
      const cleaned = sanitizeAndNormalizeNode(child, outDoc, false, false);
      if (cleaned) outContainer.appendChild(cleaned);
    });

    upgradePlainListBlocks(outContainer, outDoc);

    // Ensure tables are wrapped in .note-table-wrap
    Array.from(outContainer.querySelectorAll('table')).forEach((table) => {
      if (!table.parentElement?.classList.contains('note-table-wrap')) {
        const wrap = outDoc.createElement('div');
        wrap.className = 'note-table-wrap';
        table.parentElement?.insertBefore(wrap, table);
        wrap.appendChild(table);
      }
    });

    const result = outContainer.innerHTML.trim();
    if (result) {
      return result;
    }
  }

  if (normalizedText) {
    return convertPlainTextToRichHtml(normalizedText);
  }

  return '';
}

export interface ActivePasteFormats {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikeThrough?: boolean;
  highlight?: boolean;
  textColor?: string | null;
  fontSize?: number | null;
}

const VALID_NOTE_COLORS = new Set(['red', 'orange', 'green', 'blue', 'purple', 'gray']);

function hasAncestorMatching(node: Node, stopRoot: Node, test: (el: HTMLElement) => boolean): boolean {
  let cur: Node | null = node.parentNode;
  while (cur && cur !== stopRoot) {
    if (cur.nodeType === Node.ELEMENT_NODE && test(cur as HTMLElement)) {
      return true;
    }
    cur = cur.parentNode;
  }
  return false;
}

/**
 * Applies active toolbar formatting tools (e.g., Bold, Italic, Underline, Strikethrough,
 * Highlight, Text Color, Font Size) onto pasted HTML text nodes so pasted text inherits
 * the user's currently active tool state instead of resetting to plain text.
 */
export function applyActiveFormatsToHtml(html: string, formats: ActivePasteFormats): string {
  if (!html) return html;
  const needsBold = Boolean(formats.bold);
  const needsItalic = Boolean(formats.italic);
  const needsUnderline = Boolean(formats.underline);
  const needsStrike = Boolean(formats.strikeThrough);
  const needsHighlight = Boolean(formats.highlight);
  const colorId =
    formats.textColor && VALID_NOTE_COLORS.has(formats.textColor) ? formats.textColor : null;
  const fontSizePx =
    typeof formats.fontSize === 'number' && Number.isFinite(formats.fontSize) && formats.fontSize > 0
      ? Math.round(formats.fontSize)
      : null;

  if (
    !needsBold &&
    !needsItalic &&
    !needsUnderline &&
    !needsStrike &&
    !needsHighlight &&
    !colorId &&
    !fontSizePx
  ) {
    return html;
  }

  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return html;
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.body;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  const textNodes: Text[] = [];
  let current: Node | null = walker.nextNode();
  while (current) {
    const parentEl = current.parentElement;
    if (
      current.nodeValue &&
      current.nodeValue.length > 0 &&
      !parentEl?.closest('.note-code-block, .note-image-controls, .note-code-header')
    ) {
      textNodes.push(current as Text);
    }
    current = walker.nextNode();
  }

  textNodes.forEach((textNode) => {
    const parent = textNode.parentNode;
    if (!parent) return;

    let wrapped: Node = textNode.cloneNode(true);

    if (
      needsBold &&
      !hasAncestorMatching(textNode, root, (el) => el.tagName === 'STRONG' || el.tagName === 'B')
    ) {
      const strong = doc.createElement('strong');
      strong.appendChild(wrapped);
      wrapped = strong;
    }

    if (
      needsItalic &&
      !hasAncestorMatching(textNode, root, (el) => el.tagName === 'EM' || el.tagName === 'I')
    ) {
      const em = doc.createElement('em');
      em.appendChild(wrapped);
      wrapped = em;
    }

    if (
      needsUnderline &&
      !hasAncestorMatching(textNode, root, (el) => el.tagName === 'U')
    ) {
      const u = doc.createElement('u');
      u.appendChild(wrapped);
      wrapped = u;
    }

    if (
      needsStrike &&
      !hasAncestorMatching(
        textNode,
        root,
        (el) => el.tagName === 'S' || el.tagName === 'STRIKE' || el.tagName === 'DEL'
      )
    ) {
      const s = doc.createElement('s');
      s.appendChild(wrapped);
      wrapped = s;
    }

    if (
      needsHighlight &&
      !hasAncestorMatching(
        textNode,
        root,
        (el) => el.getAttribute('data-note-highlight') === 'true'
      )
    ) {
      const mark = doc.createElement('mark');
      mark.setAttribute('data-note-highlight', 'true');
      mark.style.backgroundColor = '#FFF1B8';
      mark.style.color = '#202124';
      mark.appendChild(wrapped);
      wrapped = mark;
    }

    if (
      colorId &&
      !hasAncestorMatching(textNode, root, (el) => Boolean(el.getAttribute('data-note-color')))
    ) {
      const span = doc.createElement('span');
      span.setAttribute('data-note-color', colorId);
      span.appendChild(wrapped);
      wrapped = span;
    }

    if (
      fontSizePx &&
      !hasAncestorMatching(textNode, root, (el) => Boolean(el.style?.fontSize))
    ) {
      const span = doc.createElement('span');
      span.style.fontSize = `${fontSizePx}px`;
      span.appendChild(wrapped);
      wrapped = span;
    }

    parent.replaceChild(wrapped, textNode);
  });

  return root.innerHTML;
}
