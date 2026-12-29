import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bold,
  Camera,
  Check,
  CheckSquare,
  Code2,
  Copy,
  ExternalLink,
  GripHorizontal,
  GripVertical,
  Heading2,
  Highlighter,
  ImagePlus,
  Italic,
  Languages,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Minus,
  Palette,
  PenTool,
  Pencil,
  Plus,
  Quote,
  Redo2,
  RotateCcw,
  ScanText,
  Sparkles,
  SquarePen,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Unlink,
  X,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as NativeSpeechRecognition } from '@capacitor-community/speech-recognition';
import { useBackHandler, useNotes } from '../context/NotesContext';
import { AiEnhanceMode, AiEnhanceResult, enhanceNoteWithAi } from '../services/aiEnhanceService';
import { scanTextFromImageFile } from '../services/ocrService';
import { TEXT_TOOLS_CATALOG, TextToolMeta } from '../services/textToolsService';
import { EditorCursorTarget, TextToolId } from '../types/notes';
import {
  getCharOffsetInRootFromRange,
  placeCaretAtCharOffset,
  placeCaretAtEnd,
  readAndCompressImage,
  sanitizeNoteThemeElements,
  sanitizeNoteThemeHtml,
} from '../utils/noteHelpers';
import { TRANSLATE_LANGUAGES, translateText } from '../utils/translateHelper';
import {
  ActivePasteFormats,
  applyActiveFormatsToHtml,
  formatClipboardForPaste,
} from '../utils/pasteFormatter';
import { SketchModal } from './SketchModal';

const NOTE_TEXT_COLORS = [
  { id: 'default', label: 'Default', swatch: '' },
  { id: 'red', label: 'Red', swatch: '#C62828' },
  { id: 'orange', label: 'Orange', swatch: '#C2590A' },
  { id: 'green', label: 'Green', swatch: '#2E7D32' },
  { id: 'blue', label: 'Blue', swatch: '#1D4ED8' },
  { id: 'purple', label: 'Purple', swatch: '#7E22CE' },
  { id: 'gray', label: 'Gray', swatch: '#6B7280' },
] as const;

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

interface RichTextEditorProps {
  title: string;
  content: string;
  images: string[];
  onChangeTitle: (title: string) => void;
  onChangeContent: (html: string) => void;
  onChangeImages: (images: string[]) => void;
  autoFocusBody?: boolean;
  initialCursorTarget?: EditorCursorTarget | null;
  headerOverlay?: boolean;
  onPullUpNewNote?: () => void;
}

interface DragGhostState {
  src: string;
  x: number;
  y: number;
}

function createImageBlockElement(src: string): HTMLDivElement {
  const block = document.createElement('div');
  block.className = 'note-image-block';
  block.setAttribute('contenteditable', 'false');
  block.setAttribute('data-image-block', 'true');

  const img = document.createElement('img');
  img.src = src;
  img.alt = 'Note image';
  img.setAttribute('referrerpolicy', 'no-referrer');
  img.setAttribute('draggable', 'false');

  const controls = document.createElement('div');
  controls.className = 'note-image-controls';

  const dragBtn = document.createElement('button');
  dragBtn.type = 'button';
  dragBtn.className = 'note-img-drag';
  dragBtn.setAttribute('data-action', 'drag-image');
  dragBtn.setAttribute('aria-label', 'Drag to move image');
  dragBtn.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 9 2 12 5 15"></polyline><polyline points="9 5 12 2 15 5"></polyline><polyline points="15 19 12 22 9 19"></polyline><polyline points="19 9 22 12 19 15"></polyline><line x1="2" y1="12" x2="22" y2="12"></line><line x1="12" y1="2" x2="12" y2="22"></line></svg>';

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'note-img-remove';
  removeBtn.setAttribute('data-action', 'remove-image');
  removeBtn.setAttribute('aria-label', 'Remove image');
  removeBtn.innerHTML =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';

  controls.appendChild(dragBtn);
  controls.appendChild(removeBtn);
  block.appendChild(img);
  block.appendChild(controls);

  return block;
}

function getChildNodeRect(node: ChildNode): DOMRect | null {
  if (node.nodeType === Node.ELEMENT_NODE) {
    return (node as HTMLElement).getBoundingClientRect();
  }
  if (node.nodeType === Node.TEXT_NODE && node.textContent && node.textContent.trim().length > 0) {
    const range = document.createRange();
    range.selectNodeContents(node);
    const rect = range.getBoundingClientRect();
    if (rect.width > 0 || rect.height > 0) return rect;
  }
  return null;
}

interface TableRowHandleInfo {
  key: number;
  row: HTMLTableRowElement;
  table: HTMLTableElement;
  top: number;
  height: number;
}

interface TableRowHandleRail {
  key: number;
  top: number;
  left: number;
  height: number;
  canReorder: boolean;
  handles: TableRowHandleInfo[];
}

interface RowDropIndicatorState {
  top: number;
  left: number;
  width: number;
}

interface RowResizeIndicatorState {
  top: number;
  left: number;
  width: number;
  heightPx: number;
}

const MIN_TABLE_ROW_HEIGHT = 34;
const MAX_TABLE_ROW_HEIGHT = 600;
const ROW_WRAP_HEIGHT_THRESHOLD = 54;

function getDraggableTableRows(table: HTMLTableElement): {
  container: ParentNode;
  rows: HTMLTableRowElement[];
} | null {
  const tbodies = Array.from(table.querySelectorAll('tbody')).filter(
    (tb) => tb.closest('table') === table
  );
  if (tbodies.length > 0) {
    const primaryBody = tbodies[0];
    const rows = Array.from(primaryBody.children).filter(
      (el): el is HTMLTableRowElement => el.tagName === 'TR'
    );
    return { container: primaryBody, rows };
  }

  const directRows = Array.from(table.querySelectorAll('tr')).filter(
    (tr) => tr.closest('table') === table && !tr.closest('thead') && !tr.closest('tfoot')
  );
  if (directRows.length === 0) return null;

  const firstRow = directRows[0];
  const hasHeaderCells = Array.from(firstRow.children).some((c) => c.tagName === 'TH');
  const rows = hasHeaderCells ? directRows.slice(1) : directRows;
  const container = rows[0]?.parentNode;
  if (!container) return null;
  return { container, rows };
}

interface TableColHandleInfo {
  key: number;
  colIndex: number;
  cell: HTMLTableCellElement;
  left: number;
  width: number;
}

interface TableColHandleRail {
  key: number;
  table: HTMLTableElement;
  top: number;
  left: number;
  width: number;
  headerHeight: number;
  canReorder: boolean;
  handles: TableColHandleInfo[];
}

interface ColDropIndicatorState {
  top: number;
  left: number;
  height: number;
}

interface ColResizeIndicatorState {
  top: number;
  left: number;
  height: number;
  widthPx: number;
}

const MIN_TABLE_COL_WIDTH = 56;
const MAX_TABLE_COL_WIDTH = 1200;

function getDirectColElements(table: HTMLTableElement): {
  colgroup: HTMLElement;
  cols: HTMLTableColElement[];
} | null {
  const colgroup = Array.from(table.children).find(
    (el): el is HTMLElement => el.tagName === 'COLGROUP'
  );
  if (!colgroup) return null;
  const cols = Array.from(colgroup.children).filter(
    (el): el is HTMLTableColElement => el.tagName === 'COL'
  );
  return { colgroup, cols };
}

function updateTableWidthFromCols(table: HTMLTableElement): void {
  const cg = getDirectColElements(table);
  if (!cg || cg.cols.length === 0) return;
  let total = 0;
  for (const col of cg.cols) {
    const w = parseFloat(col.style.width || '');
    if (Number.isFinite(w) && w > 0) {
      total += w;
    } else {
      return;
    }
  }
  table.style.width = `${Math.round(total)}px`;
}

function ensureTableColgroup(table: HTMLTableElement): {
  colgroup: HTMLElement;
  cols: HTMLTableColElement[];
  widths: number[];
} | null {
  const headerCells = getTableHeaderCells(table);
  if (headerCells.length === 0) return null;

  let cgInfo = getDirectColElements(table);
  const existingCols = cgInfo?.cols || [];

  const widths = headerCells.map((cell, idx) => {
    const measured = Math.round(cell.getBoundingClientRect().width);
    if (measured > 0) {
      return Math.max(MIN_TABLE_COL_WIDTH, Math.min(MAX_TABLE_COL_WIDTH, measured));
    }
    const parsed = parseFloat(existingCols[idx]?.style.width || '');
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.max(MIN_TABLE_COL_WIDTH, Math.min(MAX_TABLE_COL_WIDTH, Math.round(parsed)));
    }
    return 120;
  });

  const colgroup = cgInfo?.colgroup || document.createElement('colgroup');
  if (!cgInfo) {
    table.insertBefore(colgroup, table.firstChild);
  }

  while (colgroup.children.length > headerCells.length) {
    colgroup.lastElementChild?.remove();
  }
  while (colgroup.children.length < headerCells.length) {
    colgroup.appendChild(document.createElement('col'));
  }

  const cols = Array.from(colgroup.children).filter(
    (el): el is HTMLTableColElement => el.tagName === 'COL'
  );
  cols.forEach((col, idx) => {
    col.style.width = `${widths[idx]}px`;
  });

  const totalWidth = widths.reduce((sum, w) => sum + w, 0);
  table.setAttribute('data-custom-widths', 'true');
  table.style.width = `${totalWidth}px`;

  return { colgroup, cols, widths };
}

function getTableHeaderCells(table: HTMLTableElement): HTMLTableCellElement[] {
  const theadRows = Array.from(table.querySelectorAll('thead tr')).filter(
    (tr) => tr.closest('table') === table
  );
  const targetRow =
    theadRows[0] ||
    Array.from(table.querySelectorAll('tr')).find((tr) => tr.closest('table') === table);
  if (!targetRow) return [];
  return Array.from(targetRow.children).filter(
    (el): el is HTMLTableCellElement => el.tagName === 'TH' || el.tagName === 'TD'
  );
}

function getAllDirectTableRows(table: HTMLTableElement): HTMLTableRowElement[] {
  return Array.from(table.querySelectorAll('tr')).filter((tr) => tr.closest('table') === table);
}

export function RichTextEditor({
  title,
  content,
  images,
  onChangeTitle,
  onChangeContent,
  onChangeImages,
  autoFocusBody = false,
  initialCursorTarget = null,
  headerOverlay = false,
  onPullUpNewNote,
}: RichTextEditorProps) {
  const {
    showToast,
    textToolsConfig,
    selectedTextTools,
  } = useNotes();
  const toolRules = textToolsConfig.tools;

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const editorWrapperRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const appliedCursorTargetRef = useRef<EditorCursorTarget | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const ocrGalleryInputRef = useRef<HTMLInputElement>(null);
  const ocrCameraInputRef = useRef<HTMLInputElement>(null);
  const insertMenuRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const blurTimeoutRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const historyRef = useRef<
    Array<{ html: string; cursorOffset: number | null; scrollTop: number }>
  >([{ html: content || '', cursorOffset: null, scrollTop: 0 }]);
  const historyIndexRef = useRef<number>(0);
  const isInternalChangeRef = useRef<boolean>(false);
  const savedRangeRef = useRef<Range | null>(null);

  const dragSessionRef = useRef<{
    blockEl: HTMLElement;
    imgSrc: string;
    startX: number;
    startY: number;
    active: boolean;
    insertBeforeNode: ChildNode | null;
  } | null>(null);

  const [dragGhost, setDragGhost] = useState<DragGhostState | null>(null);
  const [dropIndicatorTop, setDropIndicatorTop] = useState<number | null>(null);
  const [tableRowRails, setTableRowRails] = useState<TableRowHandleRail[]>([]);
  const [rowDropIndicator, setRowDropIndicator] = useState<RowDropIndicatorState | null>(null);
  const [rowResizeIndicator, setRowResizeIndicator] = useState<RowResizeIndicatorState | null>(
    null
  );
  const [draggingRowInfo, setDraggingRowInfo] = useState<{ key: number; offsetY: number } | null>(
    null
  );
  const [resizingRowKey, setResizingRowKey] = useState<number | null>(null);
  const rowIdMapRef = useRef<WeakMap<HTMLTableRowElement, number>>(new WeakMap());
  const nextRowIdRef = useRef(1);
  const rowHandlesRafRef = useRef<number | null>(null);
  const rowResizeSessionRef = useRef<{
    row: HTMLTableRowElement;
    rowKey: number;
    table: HTMLTableElement;
    wrapEl: HTMLElement;
    startY: number;
    lastClientY: number;
    startScrollTop: number;
    startHeight: number;
    currentHeight: number;
    active: boolean;
    autoScrollRafId: number | null;
  } | null>(null);
  const rowDragSessionRef = useRef<{
    row: HTMLTableRowElement;
    rowKey: number;
    table: HTMLTableElement;
    wrapEl: HTMLElement;
    container: ParentNode;
    siblingRows: HTMLTableRowElement[];
    originalIndex: number;
    startX: number;
    startY: number;
    lastClientY: number;
    minTranslateY: number;
    maxTranslateY: number;
    active: boolean;
    insertBeforeRow: HTMLTableRowElement | null;
    autoScrollRafId: number | null;
  } | null>(null);
  const [tableColRails, setTableColRails] = useState<TableColHandleRail[]>([]);
  const [colDropIndicator, setColDropIndicator] = useState<ColDropIndicatorState | null>(null);
  const [colResizeIndicator, setColResizeIndicator] = useState<ColResizeIndicatorState | null>(
    null
  );
  const [draggingColInfo, setDraggingColInfo] = useState<{
    key: number;
    tableKey: number;
    offsetX: number;
  } | null>(null);
  const [resizingColKey, setResizingColKey] = useState<{ key: number; tableKey: number } | null>(
    null
  );
  const colCellIdMapRef = useRef<WeakMap<HTMLTableCellElement, number>>(new WeakMap());
  const tableIdMapRef = useRef<WeakMap<HTMLTableElement, number>>(new WeakMap());
  const nextColIdRef = useRef(1);
  const nextTableIdRef = useRef(1);
  const colResizeSessionRef = useRef<{
    table: HTMLTableElement;
    tableKey: number;
    wrapEl: HTMLElement;
    colKey: number;
    colIndex: number;
    colEl: HTMLTableColElement;
    otherColsWidthSum: number;
    startX: number;
    lastClientX: number;
    startScrollLeft: number;
    startWidth: number;
    currentWidth: number;
    active: boolean;
    autoScrollRafId: number | null;
  } | null>(null);
  const colDragSessionRef = useRef<{
    table: HTMLTableElement;
    tableKey: number;
    wrapEl: HTMLElement;
    colKey: number;
    sourceIndex: number;
    allRows: HTMLTableRowElement[];
    colCells: HTMLTableCellElement[];
    siblingHeaders: { cell: HTMLTableCellElement; originalIndex: number }[];
    startX: number;
    startY: number;
    lastClientX: number;
    startScrollLeft: number;
    minTranslateX: number;
    maxTranslateX: number;
    active: boolean;
    insertBeforeTargetIndex: number | null;
    autoScrollRafId: number | null;
  } | null>(null);
  const [insertMenuOpen, setInsertMenuOpen] = useState(false);
  const [isBodyFocused, setIsBodyFocused] = useState(false);
  const [sketchOpen, setSketchOpen] = useState(false);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [tableColsInput, setTableColsInput] = useState('3');
  const [tableRowsInput, setTableRowsInput] = useState('3');
  const activeTableCellRef = useRef<HTMLTableCellElement | null>(null);
  const [activeTableContext, setActiveTableContext] = useState<{
    rowCount: number;
    colCount: number;
    isHeaderRow: boolean;
  } | null>(null);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [editingLink, setEditingLink] = useState(false);
  const activeLinkElRef = useRef<HTMLAnchorElement | null>(null);
  const [activeLinkInfo, setActiveLinkInfo] = useState<{ href: string; label: string } | null>(
    null
  );
  const [isListening, setIsListening] = useState(false);
  const [speechLang, setSpeechLang] = useState<'bn-BD' | 'en-US'>('bn-BD');
  const [interimTranscript, setInterimTranscript] = useState('');
  const manualStopRef = useRef(false);
  const [translateOpen, setTranslateOpen] = useState(false);
  const [translateSourceText, setTranslateSourceText] = useState('');
  const [translatingLang, setTranslatingLang] = useState<string | null>(null);
  const translateRangeRef = useRef<Range | null>(null);
  const [colorBarOpen, setColorBarOpen] = useState(false);
  const [activeTextColor, setActiveTextColor] = useState<string>('default');
  const colorRangeRef = useRef<Range | null>(null);
  const [ocrSheetOpen, setOcrSheetOpen] = useState(false);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [aiEnhanceOpen, setAiEnhanceOpen] = useState(false);
  const [aiEnhancing, setAiEnhancing] = useState(false);
  const [aiEnhanceError, setAiEnhanceError] = useState<string | null>(null);
  const [aiEnhanceResult, setAiEnhanceResult] = useState<AiEnhanceResult | null>(null);
  const [applySuggestedTitle, setApplySuggestedTitle] = useState(true);
  const aiPreviewRef = useRef<HTMLDivElement>(null);
  const aiRequestSeqRef = useRef(0);
  const [sizeSliderOpen, setSizeSliderOpen] = useState(false);
  const [activeFontSize, setActiveFontSize] = useState(18);
  const activeSizeGroupRef = useRef<string | null>(null);
  const sliderTrackRef = useRef<HTMLDivElement>(null);
  const isSlidingRef = useRef(false);

  const MIN_TEXT_SIZE = 10;
  const MAX_TEXT_SIZE = 42;

  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
    highlight: false,
    unorderedList: false,
    orderedList: false,
  });

  const stickyFormatsRef = useRef({
    bold: false,
    italic: false,
    underline: false,
    strikeThrough: false,
    highlight: false,
    textColor: 'default',
  });
  const hasExplicitFontSizeRef = useRef(false);

  const pullStretchRef = useRef<HTMLDivElement>(null);
  const [pullUpProgress, setPullUpProgress] = useState(0);
  const [pullUpPhase, setPullUpPhase] = useState<'idle' | 'pulling' | 'ready' | 'triggered'>(
    'idle'
  );
  const pullUpCallbackRef = useRef(onPullUpNewNote);
  pullUpCallbackRef.current = onPullUpNewNote;
  const hasContentForPullUpRef = useRef(false);
  hasContentForPullUpRef.current = Boolean(
    title.trim() ||
      content.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() ||
      images.length > 0 ||
      content.includes('<img')
  );
  const pullUpStateRef = useRef<{
    startedAtBottom: boolean;
    startY: number;
    progress: number;
    readyHapticFired: boolean;
    triggered: boolean;
    wheelAccum: number;
    wheelDecayTimer: number | null;
    wheelTriggerTimer: number | null;
  }>({
    startedAtBottom: false,
    startY: 0,
    progress: 0,
    readyHapticFired: false,
    triggered: false,
    wheelAccum: 0,
    wheelDecayTimer: null,
    wheelTriggerTimer: null,
  });

  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const syncActiveTableFromNode = useCallback((node: Node | null) => {
    const editor = editorRef.current;
    if (!editor || !node || !editor.contains(node)) {
      activeTableCellRef.current = null;
      setActiveTableContext((prev) => (prev ? null : prev));
      return;
    }

    const baseEl =
      node.nodeType === Node.TEXT_NODE
        ? node.parentElement
        : (node as HTMLElement | null);
    const cell = baseEl?.closest('td, th') as HTMLTableCellElement | null;
    const table = cell?.closest('table') as HTMLTableElement | null;
    const tr = cell?.closest('tr') as HTMLTableRowElement | null;

    if (!cell || !table || !tr || !editor.contains(table)) {
      activeTableCellRef.current = null;
      setActiveTableContext((prev) => (prev ? null : prev));
      return;
    }

    activeTableCellRef.current = cell;
    const nextCtx = {
      rowCount: table.querySelectorAll('tr').length,
      colCount: tr.children.length,
      isHeaderRow: Boolean(cell.closest('thead')),
    };

    setActiveTableContext((prev) => {
      if (
        prev &&
        prev.rowCount === nextCtx.rowCount &&
        prev.colCount === nextCtx.colCount &&
        prev.isHeaderRow === nextCtx.isHeaderRow
      ) {
        return prev;
      }
      return nextCtx;
    });
  }, []);

  const saveSelection = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
      syncActiveTableFromNode(range.commonAncestorContainer);
    }
  }, [syncActiveTableFromNode]);

  const syncTableRowHandles = useCallback(() => {
    const editor = editorRef.current;
    const wrapper = editorWrapperRef.current;
    const scroller = scrollContainerRef.current;
    if (
      !editor ||
      !wrapper ||
      !scroller ||
      rowDragSessionRef.current?.active ||
      rowResizeSessionRef.current?.active ||
      colDragSessionRef.current?.active ||
      colResizeSessionRef.current?.active
    ) {
      return;
    }

    const tables = Array.from(editor.querySelectorAll<HTMLTableElement>('table'));
    if (tables.length === 0) {
      setTableRowRails((prev) => (prev.length === 0 ? prev : []));
      setTableColRails((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const wrapperRect = wrapper.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    const visTop = scrollerRect.top - 120;
    const visBottom = scrollerRect.bottom + 120;
    const nextRowRails: TableRowHandleRail[] = [];
    const nextColRails: TableColHandleRail[] = [];

    for (const table of tables) {
      if (!editor.contains(table)) continue;
      const wrapEl = table.closest('.note-table-wrap') as HTMLElement | null;
      const wrapRect = (wrapEl || table).getBoundingClientRect();
      if (wrapRect.bottom < visTop || wrapRect.top > visBottom) continue;

      let tableKey = tableIdMapRef.current.get(table);
      if (!tableKey) {
        tableKey = nextTableIdRef.current++;
        tableIdMapRef.current.set(table, tableKey);
      }

      const theadEl = Array.from(table.children).find((el) => el.tagName === 'THEAD') as
        | HTMLElement
        | undefined;
      const theadRect = theadEl?.getBoundingClientRect();
      const stickyHeaderBottom = theadRect ? Math.max(wrapRect.top, theadRect.bottom) : wrapRect.top;

      const draggable = getDraggableTableRows(table);
      if (draggable && draggable.rows.length >= 1) {
        const rowHandles: TableRowHandleInfo[] = [];
        const rowVisTop = Math.max(visTop, stickyHeaderBottom - 2);
        const rowVisBottom = Math.min(visBottom, wrapRect.bottom + 2);

        for (const row of draggable.rows) {
          const rect = row.getBoundingClientRect();
          if (rect.height <= 0 || rect.bottom < rowVisTop || rect.top > rowVisBottom) continue;
          let rowKey = rowIdMapRef.current.get(row);
          if (!rowKey) {
            rowKey = nextRowIdRef.current++;
            rowIdMapRef.current.set(row, rowKey);
          }
          rowHandles.push({
            key: rowKey,
            row,
            table,
            top: rect.top - wrapRect.top,
            height: rect.height,
          });
        }

        if (rowHandles.length > 0) {
          nextRowRails.push({
            key: tableKey,
            top: wrapRect.top - wrapperRect.top,
            left: wrapRect.left - wrapperRect.left - 22,
            height: wrapRect.height,
            canReorder: draggable.rows.length >= 2,
            handles: rowHandles,
          });
        }
      }

      const headerCells = getTableHeaderCells(table);
      if (headerCells.length >= 1) {
        const colVisLeft = wrapRect.left - 80;
        const colVisRight = wrapRect.right + 80;
        const colHandles: TableColHandleInfo[] = [];
        let headerHeight = theadRect?.height || 0;

        headerCells.forEach((cell, colIndex) => {
          const cellRect = cell.getBoundingClientRect();
          if (!headerHeight && cellRect.height > 0) {
            headerHeight = cellRect.height;
          }
          if (cellRect.width <= 0 || cellRect.right < colVisLeft || cellRect.left > colVisRight) {
            return;
          }
          let colKey = colCellIdMapRef.current.get(cell);
          if (!colKey) {
            colKey = nextColIdRef.current++;
            colCellIdMapRef.current.set(cell, colKey);
          }
          colHandles.push({
            key: colKey,
            colIndex,
            cell,
            left: cellRect.left - wrapRect.left,
            width: cellRect.width,
          });
        });

        if (colHandles.length > 0) {
          nextColRails.push({
            key: tableKey,
            table,
            top: wrapRect.top - wrapperRect.top - 22,
            left: wrapRect.left - wrapperRect.left,
            width: wrapRect.width,
            headerHeight: Math.min(Math.max(headerHeight, 24), wrapRect.height),
            canReorder: headerCells.length >= 2,
            handles: colHandles,
          });
        }
      }
    }

    setTableRowRails((prev) => {
      if (prev.length !== nextRowRails.length) return nextRowRails;
      for (let i = 0; i < prev.length; i += 1) {
        const a = prev[i];
        const b = nextRowRails[i];
        if (
          a.key !== b.key ||
          Math.abs(a.top - b.top) > 0.5 ||
          Math.abs(a.left - b.left) > 0.5 ||
          Math.abs(a.height - b.height) > 0.5 ||
          a.handles.length !== b.handles.length
        ) {
          return nextRowRails;
        }
        for (let j = 0; j < a.handles.length; j += 1) {
          const ha = a.handles[j];
          const hb = b.handles[j];
          if (
            ha.key !== hb.key ||
            ha.row !== hb.row ||
            Math.abs(ha.top - hb.top) > 0.5 ||
            Math.abs(ha.height - hb.height) > 0.5
          ) {
            return nextRowRails;
          }
        }
      }
      return prev;
    });

    setTableColRails((prev) => {
      if (prev.length !== nextColRails.length) return nextColRails;
      for (let i = 0; i < prev.length; i += 1) {
        const a = prev[i];
        const b = nextColRails[i];
        if (
          a.key !== b.key ||
          a.table !== b.table ||
          a.canReorder !== b.canReorder ||
          Math.abs(a.top - b.top) > 0.5 ||
          Math.abs(a.left - b.left) > 0.5 ||
          Math.abs(a.width - b.width) > 0.5 ||
          Math.abs(a.headerHeight - b.headerHeight) > 0.5 ||
          a.handles.length !== b.handles.length
        ) {
          return nextColRails;
        }
        for (let j = 0; j < a.handles.length; j += 1) {
          const ha = a.handles[j];
          const hb = b.handles[j];
          if (
            ha.key !== hb.key ||
            ha.colIndex !== hb.colIndex ||
            Math.abs(ha.left - hb.left) > 0.5 ||
            Math.abs(ha.width - hb.width) > 0.5
          ) {
            return nextColRails;
          }
        }
      }
      return prev;
    });
  }, []);

  const scheduleSyncTableRowHandles = useCallback(() => {
    if (rowHandlesRafRef.current !== null) return;
    rowHandlesRafRef.current = window.requestAnimationFrame(() => {
      rowHandlesRafRef.current = null;
      syncTableRowHandles();
    });
  }, [syncTableRowHandles]);

  useEffect(() => {
    if (!editorRef.current) return;
    if (editorRef.current.innerHTML !== content && !isInternalChangeRef.current) {
      editorRef.current.innerHTML = sanitizeNoteThemeHtml(content || '');
      historyRef.current = [
        {
          html: editorRef.current.innerHTML,
          cursorOffset: null,
          scrollTop: scrollContainerRef.current?.scrollTop ?? 0,
        },
      ];
      historyIndexRef.current = 0;
      savedRangeRef.current = null;
      activeTableCellRef.current = null;
      setActiveTableContext(null);
      setCanUndo(false);
      setCanRedo(false);
    }
    scheduleSyncTableRowHandles();
  }, [content, scheduleSyncTableRowHandles]);

  useEffect(() => {
    const scroller = scrollContainerRef.current;
    const editor = editorRef.current;
    if (!scroller || !editor) return;

    const handleViewportUpdate = () => {
      scheduleSyncTableRowHandles();
    };

    scroller.addEventListener('scroll', handleViewportUpdate, { passive: true, capture: true });
    window.addEventListener('resize', handleViewportUpdate);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(handleViewportUpdate);
      observer.observe(editor);
      observer.observe(scroller);
    }

    scheduleSyncTableRowHandles();

    return () => {
      scroller.removeEventListener('scroll', handleViewportUpdate, { capture: true });
      window.removeEventListener('resize', handleViewportUpdate);
      observer?.disconnect();
      if (rowHandlesRafRef.current !== null) {
        window.cancelAnimationFrame(rowHandlesRafRef.current);
        rowHandlesRafRef.current = null;
      }
    };
  }, [scheduleSyncTableRowHandles]);

  useEffect(() => {
    if (autoFocusBody && editorRef.current) {
      editorRef.current.focus();
    }
  }, [autoFocusBody]);

  useEffect(() => {
    const handleSelectionChange = () => {
      const editor = editorRef.current;
      if (!editor) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (editor.contains(range.commonAncestorContainer)) {
        savedRangeRef.current = range.cloneRange();
        syncActiveTableFromNode(range.commonAncestorContainer);
      }
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [syncActiveTableFromNode]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (insertMenuRef.current && !insertMenuRef.current.contains(e.target as Node)) {
        setInsertMenuOpen(false);
      }
    };
    if (insertMenuOpen) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [insertMenuOpen]);

  useEffect(() => {
    return () => {
      if (blurTimeoutRef.current !== null) {
        window.clearTimeout(blurTimeoutRef.current);
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
      }
    };
  }, []);

  const updateToolbarState = useCallback(() => {
    try {
      const sel = window.getSelection();
      const editor = editorRef.current;
      let isHighlighted = false;
      let nextColor = 'default';
      if (sel && sel.rangeCount > 0 && editor && editor.contains(sel.anchorNode)) {
        const baseEl =
          sel.anchorNode?.nodeType === Node.TEXT_NODE
            ? sel.anchorNode.parentElement
            : (sel.anchorNode as HTMLElement | null);
        const colorEl = baseEl?.closest('[data-note-color]') as HTMLElement | null;
        nextColor = colorEl?.getAttribute('data-note-color') || 'default';
        const markEl = baseEl?.closest('[data-note-highlight="true"]');
        isHighlighted = Boolean(markEl);
      }
      if (!isHighlighted) {
        const bg = (document.queryCommandValue('hiliteColor') || '')
          .replace(/\s+/g, '')
          .toLowerCase();
        isHighlighted =
          bg === '#fff1b8' || bg === 'rgb(255,241,184)' || bg === 'rgba(255,241,184,1)';
      }

      const nextFormats = {
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
        strikeThrough: document.queryCommandState('strikeThrough'),
        highlight: isHighlighted,
        unorderedList: document.queryCommandState('insertUnorderedList'),
        orderedList: document.queryCommandState('insertOrderedList'),
      };
      setActiveFormats(nextFormats);
      setActiveTextColor(nextColor);
      stickyFormatsRef.current = {
        bold: nextFormats.bold,
        italic: nextFormats.italic,
        underline: nextFormats.underline,
        strikeThrough: nextFormats.strikeThrough,
        highlight: nextFormats.highlight,
        textColor: nextColor,
      };
    } catch {
      // Ignore selection errors
    }
  }, []);

  // ChatGPT-style deep pull-up gesture from bottom: elastic stretch + ring fill -> solid circle on 100% -> open on release
  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    const state = pullUpStateRef.current;
    const DEAD_ZONE = 18;
    const PULL_THRESHOLD = 210;
    const WHEEL_THRESHOLD = 460;

    const clearWheelTimers = () => {
      if (state.wheelDecayTimer !== null) {
        window.clearTimeout(state.wheelDecayTimer);
        state.wheelDecayTimer = null;
      }
      if (state.wheelTriggerTimer !== null) {
        window.clearTimeout(state.wheelTriggerTimer);
        state.wheelTriggerTimer = null;
      }
    };

    const setStretchTransform = (offsetPx: number, animate: boolean) => {
      const el = pullStretchRef.current;
      if (!el) return;
      el.style.transition = animate
        ? 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)'
        : 'none';
      el.style.transform = offsetPx > 0 ? `translate3d(0, -${offsetPx.toFixed(1)}px, 0)` : '';
    };

    const resetVisual = (animate = true) => {
      clearWheelTimers();
      state.progress = 0;
      state.wheelAccum = 0;
      state.readyHapticFired = false;
      setStretchTransform(0, animate);
      setPullUpProgress(0);
      setPullUpPhase('idle');
    };

    const fireNewNote = () => {
      if (state.triggered || !pullUpCallbackRef.current) return;
      clearWheelTimers();
      state.triggered = true;
      state.progress = 1;
      setPullUpProgress(1);
      setPullUpPhase('triggered');
      const cb = pullUpCallbackRef.current;
      cb();
      window.setTimeout(() => {
        state.triggered = false;
        resetVisual(false);
      }, 180);
    };

    const isNearBottom = () =>
      scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 12;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !pullUpCallbackRef.current || state.triggered) return;
      clearWheelTimers();
      state.startY = e.touches[0].clientY;
      state.startedAtBottom = isNearBottom();
      state.readyHapticFired = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (
        e.touches.length !== 1 ||
        !pullUpCallbackRef.current ||
        !hasContentForPullUpRef.current ||
        state.triggered ||
        dragSessionRef.current?.active ||
        rowDragSessionRef.current?.active ||
        rowResizeSessionRef.current?.active ||
        colDragSessionRef.current?.active ||
        colResizeSessionRef.current?.active ||
        isSlidingRef.current
      ) {
        return;
      }
      const currentY = e.touches[0].clientY;
      if (!state.startedAtBottom) {
        if (isNearBottom()) {
          state.startedAtBottom = true;
          state.startY = currentY;
        }
        return;
      }

      const deltaUp = state.startY - currentY;
      if (deltaUp <= DEAD_ZONE) {
        if (state.progress > 0) {
          resetVisual(true);
        }
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const rawPull = deltaUp - DEAD_ZONE;
      const nextProgress = Math.min(1, rawPull / PULL_THRESHOLD);
      const stretchPx =
        rawPull <= PULL_THRESHOLD
          ? rawPull * 0.62
          : PULL_THRESHOLD * 0.62 + (rawPull - PULL_THRESHOLD) * 0.2;

      state.progress = nextProgress;
      setStretchTransform(stretchPx, false);
      setPullUpProgress(nextProgress);

      if (nextProgress >= 1) {
        setPullUpPhase('ready');
        if (!state.readyHapticFired) {
          state.readyHapticFired = true;
          try {
            navigator.vibrate?.(16);
          } catch {
            // Ignore unsupported vibration API
          }
        }
      } else {
        if (state.readyHapticFired) {
          state.readyHapticFired = false;
        }
        setPullUpPhase('pulling');
      }
    };

    const onTouchEnd = () => {
      state.startedAtBottom = false;
      if (state.triggered) return;
      if (state.progress >= 1) {
        fireNewNote();
      } else if (state.progress > 0) {
        resetVisual(true);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (
        !pullUpCallbackRef.current ||
        !hasContentForPullUpRef.current ||
        state.triggered ||
        e.deltaY <= 0
      ) {
        return;
      }
      if (!isNearBottom()) {
        state.wheelAccum = 0;
        return;
      }
      state.wheelAccum = Math.min(WHEEL_THRESHOLD + 60, state.wheelAccum + e.deltaY);
      const nextProgress = Math.min(1, state.wheelAccum / WHEEL_THRESHOLD);
      const stretchPx = Math.min(150, nextProgress * 125);
      state.progress = nextProgress;
      setStretchTransform(stretchPx, false);
      setPullUpProgress(nextProgress);

      if (state.wheelDecayTimer !== null) {
        window.clearTimeout(state.wheelDecayTimer);
        state.wheelDecayTimer = null;
      }

      if (nextProgress >= 1) {
        setPullUpPhase('ready');
        if (!state.readyHapticFired) {
          state.readyHapticFired = true;
          try {
            navigator.vibrate?.(14);
          } catch {
            // Ignore unsupported vibration API
          }
        }
        if (state.wheelTriggerTimer === null) {
          state.wheelTriggerTimer = window.setTimeout(() => {
            state.wheelTriggerTimer = null;
            if (!state.triggered && state.progress >= 1) {
              fireNewNote();
            }
          }, 220);
        }
        return;
      }

      setPullUpPhase('pulling');
      state.wheelDecayTimer = window.setTimeout(() => {
        state.wheelDecayTimer = null;
        if (!state.triggered) {
          resetVisual(true);
        }
      }, 360);
    };

    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', onTouchEnd);
    scroller.addEventListener('touchcancel', onTouchEnd);
    scroller.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      clearWheelTimers();
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEnd);
      scroller.removeEventListener('touchcancel', onTouchEnd);
      scroller.removeEventListener('wheel', onWheel);
    };
  }, []);

  useEffect(() => {
    if (!initialCursorTarget || appliedCursorTargetRef.current === initialCursorTarget) {
      return;
    }
    appliedCursorTargetRef.current = initialCursorTarget;

    let rafId: number | null = null;
    let keyboardTimerId: number | null = null;

    if (initialCursorTarget.type === 'title') {
      const input = titleInputRef.current;
      if (!input) return;
      input.focus({ preventScroll: true });
      const clamped = Math.min(Math.max(0, initialCursorTarget.offset), input.value.length);
      input.setSelectionRange(clamped, clamped);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = 0;
      }
      return;
    }

    const editor = editorRef.current;
    if (!editor) return;

    const range =
      initialCursorTarget.type === 'body-offset'
        ? placeCaretAtCharOffset(editor, initialCursorTarget.offset)
        : placeCaretAtEnd(editor);

    editor.focus({ preventScroll: true });
    setIsBodyFocused(true);

    if (range) {
      savedRangeRef.current = range.cloneRange();
      syncActiveTableFromNode(range.startContainer);
    }
    updateToolbarState();

    const scrollCaretIntoPosition = (usePreferredY: boolean) => {
      const container = scrollContainerRef.current;
      if (!container) return;

      if (initialCursorTarget.type === 'body-end') {
        container.scrollTop = container.scrollHeight;
        return;
      }

      if (!range) return;
      const rects = range.getClientRects();
      let caretRect: DOMRect | null =
        rects.length > 0 && (rects[0].height > 0 || rects[0].top > 0) ? rects[0] : null;
      if (!caretRect) {
        const bounding = range.getBoundingClientRect();
        if (bounding.height > 0 || bounding.top > 0) {
          caretRect = bounding;
        } else {
          const fallbackEl =
            range.startContainer.nodeType === Node.TEXT_NODE
              ? range.startContainer.parentElement
              : (range.startContainer as HTMLElement | null);
          if (fallbackEl) {
            caretRect = fallbackEl.getBoundingClientRect();
          }
        }
      }
      if (!caretRect) return;

      const containerRect = container.getBoundingClientRect();
      if (usePreferredY) {
        const desiredTopInContainer =
          initialCursorTarget.preferredViewportY !== undefined
            ? Math.min(
                Math.max(initialCursorTarget.preferredViewportY - containerRect.top, 48),
                Math.max(48, containerRect.height - 72)
              )
            : containerRect.height * 0.38;
        const delta = caretRect.top - containerRect.top - desiredTopInContainer;
        container.scrollTop = Math.max(0, container.scrollTop + delta);
      } else if (document.activeElement === editor) {
        if (caretRect.bottom > containerRect.bottom - 20) {
          container.scrollTop += caretRect.bottom - (containerRect.bottom - 48);
        } else if (caretRect.top < containerRect.top + 16) {
          container.scrollTop = Math.max(
            0,
            container.scrollTop - (containerRect.top + 24 - caretRect.top)
          );
        }
      }
    };

    scrollCaretIntoPosition(true);
    rafId = window.requestAnimationFrame(() => scrollCaretIntoPosition(true));
    keyboardTimerId = window.setTimeout(() => scrollCaretIntoPosition(false), 260);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (keyboardTimerId !== null) window.clearTimeout(keyboardTimerId);
    };
  }, [initialCursorTarget, syncActiveTableFromNode, updateToolbarState]);

  const getActiveEditorCharOffset = useCallback((): number | null => {
    const editor = editorRef.current;
    if (!editor) return null;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const liveRange = sel.getRangeAt(0);
      if (editor.contains(liveRange.startContainer)) {
        return getCharOffsetInRootFromRange(editor, liveRange);
      }
    }
    if (savedRangeRef.current && editor.contains(savedRangeRef.current.startContainer)) {
      return getCharOffsetInRootFromRange(editor, savedRangeRef.current);
    }
    return null;
  }, []);

  const pushHistory = useCallback(
    (html: string) => {
      const stack = historyRef.current;
      const idx = historyIndexRef.current;
      if (stack[idx]?.html === html) return;
      const nextStack = stack.slice(0, idx + 1);
      nextStack.push({
        html,
        cursorOffset: getActiveEditorCharOffset(),
        scrollTop: scrollContainerRef.current?.scrollTop ?? 0,
      });
      if (nextStack.length > 60) nextStack.shift();
      historyRef.current = nextStack;
      historyIndexRef.current = nextStack.length - 1;
      setCanUndo(historyIndexRef.current > 0);
      setCanRedo(false);
    },
    [getActiveEditorCharOffset]
  );

  const emitChange = useCallback(() => {
    if (!editorRef.current) return;
    sanitizeNoteThemeElements(editorRef.current);
    const html = editorRef.current.innerHTML;
    isInternalChangeRef.current = true;
    pushHistory(html);
    onChangeContent(html);
    window.setTimeout(() => {
      isInternalChangeRef.current = false;
    }, 0);
    updateToolbarState();
    scheduleSyncTableRowHandles();
  }, [onChangeContent, pushHistory, scheduleSyncTableRowHandles, updateToolbarState]);

  const getTotalImageCount = useCallback(() => {
    const inlineCount = editorRef.current?.querySelectorAll('.note-image-block').length ?? 0;
    return inlineCount + images.length;
  }, [images.length]);

  const insertImageBlocksAtSavedRange = useCallback(
    (srcs: string[]) => {
      const editor = editorRef.current;
      if (!editor || srcs.length === 0) return;

      const blocks = srcs.map((src) => createImageBlockElement(src));
      const lastBlock = blocks[blocks.length - 1];

      editor.focus();

      let range = savedRangeRef.current;
      if (!range || !editor.contains(range.commonAncestorContainer)) {
        range = null;
      }

      if (range) {
        if (!range.collapsed) {
          range.deleteContents();
        }

        // Find direct child of editor containing the cursor
        let directChild: Node | null = range.startContainer;
        while (directChild && directChild.parentNode !== editor) {
          directChild = directChild.parentNode;
        }

        if (directChild && directChild.nodeType === Node.TEXT_NODE) {
          const textNode = directChild as Text;
          const afterText = textNode.splitText(range.startOffset);
          let refNode: Node = afterText;
          blocks.forEach((blk) => {
            editor.insertBefore(blk, refNode);
          });
          if (!afterText.textContent || afterText.textContent.length === 0) {
            afterText.remove();
          }
        } else if (directChild && directChild.nodeType === Node.ELEMENT_NODE) {
          const directEl = directChild as HTMLElement;

          if (directEl.classList.contains('note-image-block')) {
            let insertAfter: Node = directEl;
            blocks.forEach((blk) => {
              editor.insertBefore(blk, insertAfter.nextSibling);
              insertAfter = blk;
            });
          } else if (directEl.tagName === 'UL' || directEl.tagName === 'OL') {
            let insertAfter: Node = directEl;
            blocks.forEach((blk) => {
              editor.insertBefore(blk, insertAfter.nextSibling);
              insertAfter = blk;
            });
          } else {
            // Split block element at cursor so text before stays above and text after stays below
            const tailRange = document.createRange();
            tailRange.setStart(range.endContainer, range.endOffset);
            tailRange.setEnd(directEl, directEl.childNodes.length);
            const tailFragment = tailRange.extractContents();

            let insertAfter: Node = directEl;
            blocks.forEach((blk) => {
              editor.insertBefore(blk, insertAfter.nextSibling);
              insertAfter = blk;
            });

            const tailHasText = Boolean(tailFragment.textContent && tailFragment.textContent.trim().length > 0);
            const tailHasElements = tailFragment.querySelectorAll('br, img, span, b, i, u, strong, em').length > 0;
            if (tailHasText || tailHasElements) {
              const tag = directEl.tagName === 'H2' || directEl.tagName === 'BLOCKQUOTE' ? directEl.tagName.toLowerCase() : 'p';
              const afterBlock = document.createElement(tag);
              afterBlock.appendChild(tailFragment);
              if (!afterBlock.textContent?.trim() && !afterBlock.querySelector('br')) {
                afterBlock.innerHTML = '<br>';
              }
              editor.insertBefore(afterBlock, lastBlock.nextSibling);
            }

            if (
              !directEl.textContent?.trim() &&
              directEl.querySelectorAll('img, .note-image-block, .note-check-item').length === 0
            ) {
              // Keep blank line above if it's not the only element or remove empty placeholder cleanly
              if (directEl.innerHTML === '') {
                directEl.innerHTML = '<br>';
              }
            }
          }
        } else {
          blocks.forEach((blk) => editor.appendChild(blk));
        }
      } else {
        blocks.forEach((blk) => editor.appendChild(blk));
      }

      // Ensure there is an editable paragraph right after the inserted image if none exists
      let nextEditable = lastBlock.nextElementSibling as HTMLElement | null;
      if (!nextEditable || nextEditable.classList.contains('note-image-block')) {
        const trailingP = document.createElement('p');
        trailingP.innerHTML = '<br>';
        editor.insertBefore(trailingP, lastBlock.nextSibling);
        nextEditable = trailingP;
      }

      // Place caret inside the element following the inserted image
      try {
        const sel = window.getSelection();
        if (sel && nextEditable) {
          const nextRange = document.createRange();
          nextRange.setStart(nextEditable, 0);
          nextRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          savedRangeRef.current = nextRange.cloneRange();
        }
      } catch {
        // Ignore selection placement error
      }

      emitChange();
    },
    [emitChange]
  );

  // Window-level pointer listeners for vertical drag-and-drop image reordering
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      const editor = editorRef.current;
      const wrapper = editorWrapperRef.current;
      if (!session || !editor || !wrapper) return;

      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;

      if (!session.active) {
        if (Math.hypot(dx, dy) < 6) return;
        session.active = true;
        session.blockEl.classList.add('is-dragging');
      }

      e.preventDefault();
      setDragGhost({ src: session.imgSrc, x: e.clientX, y: e.clientY });

      // Smooth auto-scroll near viewport top/bottom while dragging
      if (e.clientY < 96) {
        window.scrollBy(0, -10);
      } else if (e.clientY > window.innerHeight - 96) {
        window.scrollBy(0, 10);
      }

      // Compute drop position among direct child nodes of editor
      const wrapperRect = wrapper.getBoundingClientRect();
      const children = Array.from(editor.childNodes).filter((node) => {
        if (node === session.blockEl) return false;
        return getChildNodeRect(node) !== null;
      });

      let insertBeforeNode: ChildNode | null = null;
      let indicatorY: number | null = null;

      for (const child of children) {
        const rect = getChildNodeRect(child);
        if (!rect) continue;
        const midY = rect.top + rect.height / 2;
        if (e.clientY < midY) {
          insertBeforeNode = child;
          indicatorY = rect.top - wrapperRect.top - 4;
          break;
        }
      }

      if (insertBeforeNode === null) {
        if (children.length > 0) {
          const lastRect = getChildNodeRect(children[children.length - 1]);
          if (lastRect) {
            indicatorY = lastRect.bottom - wrapperRect.top + 4;
          }
        } else {
          indicatorY = 8;
        }
      }

      session.insertBeforeNode = insertBeforeNode;
      setDropIndicatorTop(indicatorY);
    };

    const finishDrag = () => {
      const session = dragSessionRef.current;
      const editor = editorRef.current;
      if (!session) return;
      dragSessionRef.current = null;

      session.blockEl.classList.remove('is-dragging');
      setDragGhost(null);
      setDropIndicatorTop(null);

      if (session.active && editor) {
        const { blockEl, insertBeforeNode } = session;
        if (insertBeforeNode && insertBeforeNode !== blockEl && insertBeforeNode !== blockEl.nextSibling) {
          editor.insertBefore(blockEl, insertBeforeNode);
        } else if (insertBeforeNode === null && editor.lastChild !== blockEl) {
          editor.appendChild(blockEl);
        }

        // Ensure trailing editable paragraph if image ended up last
        if (editor.lastElementChild === blockEl) {
          const trailingP = document.createElement('p');
          trailingP.innerHTML = '<br>';
          editor.appendChild(trailingP);
        }

        emitChange();
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [emitChange]);

  // Window-level pointer listeners for table row drag-and-drop reordering
  useEffect(() => {
    const updateRowDropTarget = (clientY: number) => {
      const session = rowDragSessionRef.current;
      const wrapper = editorWrapperRef.current;
      if (!session || !wrapper) return;

      const wrapperRect = wrapper.getBoundingClientRect();
      const wrapRect = session.wrapEl.getBoundingClientRect();
      const siblings = session.siblingRows;

      let insertBeforeRow: HTMLTableRowElement | null = null;
      let indicatorTop = 0;

      for (const sibling of siblings) {
        const rect = sibling.getBoundingClientRect();
        if (rect.height <= 0) continue;
        const midY = rect.top + rect.height / 2;
        if (clientY < midY) {
          insertBeforeRow = sibling;
          indicatorTop = rect.top - wrapperRect.top;
          break;
        }
      }

      if (insertBeforeRow === null && siblings.length > 0) {
        const lastRect = siblings[siblings.length - 1].getBoundingClientRect();
        indicatorTop = lastRect.bottom - wrapperRect.top;
      }

      const clampedIndicatorTop = Math.max(
        wrapRect.top - wrapperRect.top,
        Math.min(wrapRect.bottom - wrapperRect.top, indicatorTop)
      );

      session.insertBeforeRow = insertBeforeRow;
      setRowDropIndicator({
        top: clampedIndicatorTop,
        left: wrapRect.left - wrapperRect.left,
        width: wrapRect.width,
      });

      const rawOffset = clientY - session.startY;
      const clampedOffset = Math.max(
        session.minTranslateY,
        Math.min(session.maxTranslateY, rawOffset)
      );
      session.row.style.transform = `translateY(${clampedOffset}px)`;
      setDraggingRowInfo({ key: session.rowKey, offsetY: clampedOffset });
    };

    const runAutoScroll = () => {
      const session = rowDragSessionRef.current;
      const scroller = scrollContainerRef.current;
      if (!session || !session.active || !scroller) {
        if (session) session.autoScrollRafId = null;
        return;
      }

      const wrapEl = session.wrapEl;
      let scrolledInsideTable = false;
      if (wrapEl.scrollHeight > wrapEl.clientHeight + 2) {
        const wrapRect = wrapEl.getBoundingClientRect();
        const theadEl = Array.from(session.table.children).find(
          (el) => el.tagName === 'THEAD'
        ) as HTMLElement | undefined;
        const topBound = theadEl
          ? Math.max(wrapRect.top, theadEl.getBoundingClientRect().bottom)
          : wrapRect.top;
        const edge = 40;
        let tableDelta = 0;

        if (session.lastClientY < topBound + edge) {
          const ratio = Math.min(1, (topBound + edge - session.lastClientY) / edge);
          tableDelta = -Math.ceil(3 + ratio * 9);
        } else if (session.lastClientY > wrapRect.bottom - edge) {
          const ratio = Math.min(1, (session.lastClientY - (wrapRect.bottom - edge)) / edge);
          tableDelta = Math.ceil(3 + ratio * 9);
        }

        if (tableDelta !== 0) {
          const prevWrapTop = wrapEl.scrollTop;
          wrapEl.scrollTop += tableDelta;
          const actualWrapDelta = wrapEl.scrollTop - prevWrapTop;
          if (actualWrapDelta !== 0) {
            scrolledInsideTable = true;
            session.startY -= actualWrapDelta;
            session.minTranslateY += actualWrapDelta;
            session.maxTranslateY += actualWrapDelta;
            updateRowDropTarget(session.lastClientY);
          }
        }
      }

      if (!scrolledInsideTable) {
        const scrollerRect = scroller.getBoundingClientRect();
        const edge = 56;
        let delta = 0;
        if (session.lastClientY < scrollerRect.top + edge) {
          const ratio = Math.min(1, (scrollerRect.top + edge - session.lastClientY) / edge);
          delta = -Math.ceil(4 + ratio * 10);
        } else if (session.lastClientY > scrollerRect.bottom - edge) {
          const ratio = Math.min(1, (session.lastClientY - (scrollerRect.bottom - edge)) / edge);
          delta = Math.ceil(4 + ratio * 10);
        }

        if (delta !== 0) {
          const prevTop = scroller.scrollTop;
          scroller.scrollTop += delta;
          const actualDelta = scroller.scrollTop - prevTop;
          if (actualDelta !== 0) {
            session.startY -= actualDelta;
            updateRowDropTarget(session.lastClientY);
          }
        }
      }

      session.autoScrollRafId = window.requestAnimationFrame(runAutoScroll);
    };

    const handleRowPointerMove = (e: PointerEvent) => {
      const session = rowDragSessionRef.current;
      const editor = editorRef.current;
      if (!session || !editor) return;

      session.lastClientY = e.clientY;
      const dy = e.clientY - session.startY;

      if (!session.active) {
        if (Math.abs(dy) < 3) return;
        session.active = true;
        editor.classList.add('is-dragging-row');
        session.row.classList.add('is-row-dragging');
        session.row.style.willChange = 'transform';
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          // Ignore selection clear errors
        }
        session.autoScrollRafId = window.requestAnimationFrame(runAutoScroll);
      }

      e.preventDefault();
      updateRowDropTarget(e.clientY);
    };

    const finishRowDrag = (e?: PointerEvent) => {
      const session = rowDragSessionRef.current;
      const editor = editorRef.current;
      if (!session) return;
      rowDragSessionRef.current = null;

      if (session.autoScrollRafId !== null) {
        window.cancelAnimationFrame(session.autoScrollRafId);
      }

      session.row.classList.remove('is-row-dragging');
      session.row.style.transform = '';
      session.row.style.willChange = '';
      editor?.classList.remove('is-dragging-row');
      setRowDropIndicator(null);
      setDraggingRowInfo(null);

      const isCancelled = e?.type === 'pointercancel';
      if (session.active && !isCancelled && editor?.contains(session.row)) {
        const { container, row, insertBeforeRow, siblingRows, originalIndex, table } = session;
        const targetIndex =
          insertBeforeRow === null ? siblingRows.length : siblingRows.indexOf(insertBeforeRow);

        if (targetIndex >= 0 && targetIndex !== originalIndex) {
          if (insertBeforeRow && insertBeforeRow.parentNode === container) {
            container.insertBefore(row, insertBeforeRow);
          } else {
            container.appendChild(row);
          }

          if (activeTableCellRef.current && table.contains(activeTableCellRef.current)) {
            syncActiveTableFromNode(activeTableCellRef.current);
          }
          emitChange();
        } else {
          scheduleSyncTableRowHandles();
        }
      } else {
        scheduleSyncTableRowHandles();
      }
    };

    window.addEventListener('pointermove', handleRowPointerMove, { passive: false });
    window.addEventListener('pointerup', finishRowDrag);
    window.addEventListener('pointercancel', finishRowDrag);
    return () => {
      window.removeEventListener('pointermove', handleRowPointerMove);
      window.removeEventListener('pointerup', finishRowDrag);
      window.removeEventListener('pointercancel', finishRowDrag);
      const pending = rowDragSessionRef.current;
      if (pending?.autoScrollRafId !== null && pending?.autoScrollRafId !== undefined) {
        window.cancelAnimationFrame(pending.autoScrollRafId);
      }
      editorRef.current?.classList.remove('is-dragging-row');
    };
  }, [emitChange, scheduleSyncTableRowHandles, syncActiveTableFromNode]);

  const handleRowDragPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    handle: TableRowHandleInfo
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const editor = editorRef.current;
    if (!editor || !editor.contains(handle.row) || !editor.contains(handle.table)) return;

    const draggable = getDraggableTableRows(handle.table);
    if (!draggable || draggable.rows.length < 2) return;

    const originalIndex = draggable.rows.indexOf(handle.row);
    if (originalIndex < 0) return;

    const wrapEl = (handle.table.closest('.note-table-wrap') as HTMLElement | null) || handle.table;
    const firstRect = draggable.rows[0].getBoundingClientRect();
    const lastRect = draggable.rows[draggable.rows.length - 1].getBoundingClientRect();
    const rowRect = handle.row.getBoundingClientRect();

    e.preventDefault();
    e.stopPropagation();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on browsers that disallow capture
    }

    rowDragSessionRef.current = {
      row: handle.row,
      rowKey: handle.key,
      table: handle.table,
      wrapEl,
      container: draggable.container,
      siblingRows: draggable.rows.filter((r) => r !== handle.row),
      originalIndex,
      startX: e.clientX,
      startY: e.clientY,
      lastClientY: e.clientY,
      minTranslateY: firstRect.top - rowRect.top - 8,
      maxTranslateY: lastRect.bottom - rowRect.bottom + 8,
      active: false,
      insertBeforeRow: null,
      autoScrollRafId: null,
    };
  };

  // Window-level pointer listeners for table column drag-and-drop reordering
  useEffect(() => {
    const updateColDropTarget = (clientX: number) => {
      const session = colDragSessionRef.current;
      const wrapper = editorWrapperRef.current;
      if (!session || !wrapper) return;

      const wrapperRect = wrapper.getBoundingClientRect();
      const wrapRect = session.wrapEl.getBoundingClientRect();
      const siblings = session.siblingHeaders;

      let insertBeforeTargetIndex: number | null = null;
      let indicatorLeft = wrapRect.left - wrapperRect.left;

      for (const sibling of siblings) {
        const rect = sibling.cell.getBoundingClientRect();
        if (rect.width <= 0) continue;
        const midX = rect.left + rect.width / 2;
        if (clientX < midX) {
          insertBeforeTargetIndex = sibling.originalIndex;
          indicatorLeft = rect.left - wrapperRect.left;
          break;
        }
      }

      if (insertBeforeTargetIndex === null && siblings.length > 0) {
        const lastRect = siblings[siblings.length - 1].cell.getBoundingClientRect();
        indicatorLeft = lastRect.right - wrapperRect.left;
      }

      const clampedIndicatorLeft = Math.max(
        wrapRect.left - wrapperRect.left,
        Math.min(wrapRect.right - wrapperRect.left, indicatorLeft)
      );

      session.insertBeforeTargetIndex = insertBeforeTargetIndex;
      setColDropIndicator({
        top: wrapRect.top - wrapperRect.top,
        left: clampedIndicatorLeft,
        height: wrapRect.height,
      });

      const scrollShift = session.wrapEl.scrollLeft - session.startScrollLeft;
      const rawOffset = clientX - session.startX + scrollShift;
      const clampedOffset = Math.max(
        session.minTranslateX,
        Math.min(session.maxTranslateX, rawOffset)
      );
      const transformVal = `translateX(${clampedOffset}px)`;
      for (const cell of session.colCells) {
        cell.style.transform = transformVal;
      }
      setDraggingColInfo({
        key: session.colKey,
        tableKey: session.tableKey,
        offsetX: clampedOffset - scrollShift,
      });
    };

    const runColAutoScroll = () => {
      const session = colDragSessionRef.current;
      if (!session || !session.active) {
        if (session) session.autoScrollRafId = null;
        return;
      }

      const wrapEl = session.wrapEl;
      const wrapRect = wrapEl.getBoundingClientRect();
      const edge = 48;
      let delta = 0;

      if (session.lastClientX < wrapRect.left + edge) {
        const ratio = Math.min(1, (wrapRect.left + edge - session.lastClientX) / edge);
        delta = -Math.ceil(4 + ratio * 10);
      } else if (session.lastClientX > wrapRect.right - edge) {
        const ratio = Math.min(1, (session.lastClientX - (wrapRect.right - edge)) / edge);
        delta = Math.ceil(4 + ratio * 10);
      }

      if (delta !== 0) {
        const prevLeft = wrapEl.scrollLeft;
        wrapEl.scrollLeft += delta;
        if (wrapEl.scrollLeft !== prevLeft) {
          updateColDropTarget(session.lastClientX);
        }
      }

      session.autoScrollRafId = window.requestAnimationFrame(runColAutoScroll);
    };

    const handleColPointerMove = (e: PointerEvent) => {
      const session = colDragSessionRef.current;
      const editor = editorRef.current;
      if (!session || !editor) return;

      session.lastClientX = e.clientX;
      const dx = e.clientX - session.startX;

      if (!session.active) {
        if (Math.abs(dx) < 3) return;
        session.active = true;
        editor.classList.add('is-dragging-col');
        for (const cell of session.colCells) {
          cell.classList.add('is-col-dragging');
          cell.style.willChange = 'transform';
        }
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          // Ignore selection clear errors
        }
        session.autoScrollRafId = window.requestAnimationFrame(runColAutoScroll);
      }

      e.preventDefault();
      updateColDropTarget(e.clientX);
    };

    const finishColDrag = (e?: PointerEvent) => {
      const session = colDragSessionRef.current;
      const editor = editorRef.current;
      if (!session) return;
      colDragSessionRef.current = null;

      if (session.autoScrollRafId !== null) {
        window.cancelAnimationFrame(session.autoScrollRafId);
      }

      for (const cell of session.colCells) {
        cell.classList.remove('is-col-dragging');
        cell.style.transform = '';
        cell.style.willChange = '';
      }
      editor?.classList.remove('is-dragging-col');
      setColDropIndicator(null);
      setDraggingColInfo(null);

      const isCancelled = e?.type === 'pointercancel';
      if (session.active && !isCancelled && editor?.contains(session.table)) {
        const { allRows, sourceIndex, insertBeforeTargetIndex, siblingHeaders, table } = session;
        const targetPos =
          insertBeforeTargetIndex === null
            ? siblingHeaders.length
            : siblingHeaders.findIndex((s) => s.originalIndex === insertBeforeTargetIndex);

        if (targetPos >= 0 && targetPos !== sourceIndex) {
          const cg = getDirectColElements(table);
          if (cg && cg.cols[sourceIndex]) {
            const movingCol = cg.cols[sourceIndex];
            const refCol =
              insertBeforeTargetIndex !== null ? cg.cols[insertBeforeTargetIndex] : undefined;
            if (refCol && refCol !== movingCol) {
              cg.colgroup.insertBefore(movingCol, refCol);
            } else if (insertBeforeTargetIndex === null) {
              cg.colgroup.appendChild(movingCol);
            }
          }

          for (const row of allRows) {
            const movingCell = row.children[sourceIndex] as HTMLElement | undefined;
            if (!movingCell) continue;
            const refCell =
              insertBeforeTargetIndex !== null
                ? (row.children[insertBeforeTargetIndex] as HTMLElement | undefined)
                : undefined;
            if (refCell && refCell !== movingCell) {
              row.insertBefore(movingCell, refCell);
            } else if (insertBeforeTargetIndex === null) {
              row.appendChild(movingCell);
            }
          }

          if (activeTableCellRef.current && table.contains(activeTableCellRef.current)) {
            syncActiveTableFromNode(activeTableCellRef.current);
          }
          emitChange();
        } else {
          scheduleSyncTableRowHandles();
        }
      } else {
        scheduleSyncTableRowHandles();
      }
    };

    window.addEventListener('pointermove', handleColPointerMove, { passive: false });
    window.addEventListener('pointerup', finishColDrag);
    window.addEventListener('pointercancel', finishColDrag);
    return () => {
      window.removeEventListener('pointermove', handleColPointerMove);
      window.removeEventListener('pointerup', finishColDrag);
      window.removeEventListener('pointercancel', finishColDrag);
      const pending = colDragSessionRef.current;
      if (pending?.autoScrollRafId !== null && pending?.autoScrollRafId !== undefined) {
        window.cancelAnimationFrame(pending.autoScrollRafId);
      }
      editorRef.current?.classList.remove('is-dragging-col');
    };
  }, [emitChange, scheduleSyncTableRowHandles, syncActiveTableFromNode]);

  const handleColDragPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    rail: TableColHandleRail,
    handle: TableColHandleInfo
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const editor = editorRef.current;
    if (!editor || !editor.contains(rail.table)) return;

    const headerCells = getTableHeaderCells(rail.table);
    if (headerCells.length < 2) return;

    const sourceIndex = handle.colIndex;
    const sourceCell = headerCells[sourceIndex];
    if (!sourceCell) return;

    const allRows = getAllDirectTableRows(rail.table);
    const colCells = allRows
      .map((row) => row.children[sourceIndex] as HTMLTableCellElement | undefined)
      .filter((el): el is HTMLTableCellElement => Boolean(el));
    if (colCells.length === 0) return;

    const siblingHeaders = headerCells
      .map((cell, originalIndex) => ({ cell, originalIndex }))
      .filter((entry) => entry.originalIndex !== sourceIndex);

    const wrapEl = (rail.table.closest('.note-table-wrap') as HTMLElement | null) || rail.table;
    const firstRect = headerCells[0].getBoundingClientRect();
    const lastRect = headerCells[headerCells.length - 1].getBoundingClientRect();
    const cellRect = sourceCell.getBoundingClientRect();

    e.preventDefault();
    e.stopPropagation();

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }

    colDragSessionRef.current = {
      table: rail.table,
      tableKey: rail.key,
      wrapEl,
      colKey: handle.key,
      sourceIndex,
      allRows,
      colCells,
      siblingHeaders,
      startX: e.clientX,
      startY: e.clientY,
      lastClientX: e.clientX,
      startScrollLeft: wrapEl.scrollLeft,
      minTranslateX: firstRect.left - cellRect.left - 8,
      maxTranslateX: lastRect.right - cellRect.right + 8,
      active: false,
      insertBeforeTargetIndex: null,
      autoScrollRafId: null,
    };
  };

  // Window-level pointer listeners for Excel-style column width resizing
  useEffect(() => {
    const applyResizeWidth = (clientX: number) => {
      const session = colResizeSessionRef.current;
      const wrapper = editorWrapperRef.current;
      if (!session || !wrapper) return;

      const scrollShift = session.wrapEl.scrollLeft - session.startScrollLeft;
      const rawWidth = session.startWidth + (clientX - session.startX) + scrollShift;
      const nextWidth = Math.max(
        MIN_TABLE_COL_WIDTH,
        Math.min(MAX_TABLE_COL_WIDTH, Math.round(rawWidth))
      );

      session.currentWidth = nextWidth;
      session.colEl.style.width = `${nextWidth}px`;
      session.table.style.width = `${session.otherColsWidthSum + nextWidth}px`;

      const headerCells = getTableHeaderCells(session.table);
      const resizedHeader = headerCells[session.colIndex];
      const wrapperRect = wrapper.getBoundingClientRect();
      const wrapRect = session.wrapEl.getBoundingClientRect();

      if (resizedHeader) {
        const hRect = resizedHeader.getBoundingClientRect();
        const guideLeft = Math.max(
          wrapRect.left - wrapperRect.left,
          Math.min(wrapRect.right - wrapperRect.left, hRect.right - wrapperRect.left)
        );
        setColResizeIndicator({
          top: wrapRect.top - wrapperRect.top,
          left: guideLeft,
          height: wrapRect.height,
          widthPx: nextWidth,
        });
      }
    };

    const runResizeAutoScroll = () => {
      const session = colResizeSessionRef.current;
      if (!session || !session.active) {
        if (session) session.autoScrollRafId = null;
        return;
      }

      const wrapEl = session.wrapEl;
      const wrapRect = wrapEl.getBoundingClientRect();
      const edge = 44;
      let delta = 0;

      if (session.lastClientX > wrapRect.right - edge) {
        const ratio = Math.min(1, (session.lastClientX - (wrapRect.right - edge)) / edge);
        delta = Math.ceil(4 + ratio * 10);
      } else if (session.lastClientX < wrapRect.left + edge) {
        const ratio = Math.min(1, (wrapRect.left + edge - session.lastClientX) / edge);
        delta = -Math.ceil(4 + ratio * 10);
      }

      if (delta !== 0) {
        const prevLeft = wrapEl.scrollLeft;
        wrapEl.scrollLeft += delta;
        if (wrapEl.scrollLeft !== prevLeft) {
          applyResizeWidth(session.lastClientX);
        }
      }

      session.autoScrollRafId = window.requestAnimationFrame(runResizeAutoScroll);
    };

    const handleResizePointerMove = (e: PointerEvent) => {
      const session = colResizeSessionRef.current;
      const editor = editorRef.current;
      if (!session || !editor) return;

      session.lastClientX = e.clientX;
      if (!session.active) {
        session.active = true;
        editor.classList.add('is-resizing-col');
        setResizingColKey({ key: session.colKey, tableKey: session.tableKey });
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          // Ignore selection clear errors
        }
        session.autoScrollRafId = window.requestAnimationFrame(runResizeAutoScroll);
      }

      e.preventDefault();
      applyResizeWidth(e.clientX);
    };

    const finishColResize = (e?: PointerEvent) => {
      const session = colResizeSessionRef.current;
      const editor = editorRef.current;
      if (!session) return;
      colResizeSessionRef.current = null;

      if (session.autoScrollRafId !== null) {
        window.cancelAnimationFrame(session.autoScrollRafId);
      }

      editor?.classList.remove('is-resizing-col');
      setColResizeIndicator(null);
      setResizingColKey(null);

      const isCancelled = e?.type === 'pointercancel';
      if (session.active && !isCancelled && session.currentWidth !== session.startWidth) {
        emitChange();
      } else {
        scheduleSyncTableRowHandles();
      }
    };

    window.addEventListener('pointermove', handleResizePointerMove, { passive: false });
    window.addEventListener('pointerup', finishColResize);
    window.addEventListener('pointercancel', finishColResize);
    return () => {
      window.removeEventListener('pointermove', handleResizePointerMove);
      window.removeEventListener('pointerup', finishColResize);
      window.removeEventListener('pointercancel', finishColResize);
      const pending = colResizeSessionRef.current;
      if (pending?.autoScrollRafId !== null && pending?.autoScrollRafId !== undefined) {
        window.cancelAnimationFrame(pending.autoScrollRafId);
      }
      editorRef.current?.classList.remove('is-resizing-col');
    };
  }, [emitChange, scheduleSyncTableRowHandles]);

  const handleColResizePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    rail: TableColHandleRail,
    handle: TableColHandleInfo
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const editor = editorRef.current;
    if (!editor || !editor.contains(rail.table)) return;

    e.preventDefault();
    e.stopPropagation();

    const cg = ensureTableColgroup(rail.table);
    if (!cg) return;

    const colEl = cg.cols[handle.colIndex];
    if (!colEl) return;

    const startWidth = cg.widths[handle.colIndex] || 120;
    const otherColsWidthSum = cg.widths.reduce(
      (sum, w, idx) => (idx === handle.colIndex ? sum : sum + w),
      0
    );
    const wrapEl = (rail.table.closest('.note-table-wrap') as HTMLElement | null) || rail.table;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }

    colResizeSessionRef.current = {
      table: rail.table,
      tableKey: rail.key,
      wrapEl,
      colKey: handle.key,
      colIndex: handle.colIndex,
      colEl,
      otherColsWidthSum,
      startX: e.clientX,
      lastClientX: e.clientX,
      startScrollLeft: wrapEl.scrollLeft,
      startWidth,
      currentWidth: startWidth,
      active: false,
      autoScrollRafId: null,
    };
  };

  // Window-level pointer listeners for Excel-style row height resizing (with auto multi-line wrap)
  useEffect(() => {
    const applyResizeHeight = (clientY: number) => {
      const session = rowResizeSessionRef.current;
      const wrapper = editorWrapperRef.current;
      if (!session || !wrapper) return;

      const scrollShift = session.wrapEl.scrollTop - session.startScrollTop;
      const rawHeight = session.startHeight + (clientY - session.startY) + scrollShift;
      const nextHeight = Math.max(
        MIN_TABLE_ROW_HEIGHT,
        Math.min(MAX_TABLE_ROW_HEIGHT, Math.round(rawHeight))
      );

      session.currentHeight = nextHeight;
      session.row.style.height = `${nextHeight}px`;
      if (nextHeight >= ROW_WRAP_HEIGHT_THRESHOLD) {
        session.row.setAttribute('data-row-wrap', 'true');
      } else {
        session.row.removeAttribute('data-row-wrap');
      }

      const wrapperRect = wrapper.getBoundingClientRect();
      const wrapRect = session.wrapEl.getBoundingClientRect();
      const rRect = session.row.getBoundingClientRect();
      const guideTop = Math.max(
        wrapRect.top - wrapperRect.top,
        Math.min(wrapRect.bottom - wrapperRect.top, rRect.bottom - wrapperRect.top)
      );

      setRowResizeIndicator({
        top: guideTop,
        left: wrapRect.left - wrapperRect.left,
        width: wrapRect.width,
        heightPx: nextHeight,
      });
    };

    const runRowResizeAutoScroll = () => {
      const session = rowResizeSessionRef.current;
      if (!session || !session.active) {
        if (session) session.autoScrollRafId = null;
        return;
      }

      const wrapEl = session.wrapEl;
      if (wrapEl.scrollHeight > wrapEl.clientHeight + 2) {
        const wrapRect = wrapEl.getBoundingClientRect();
        const edge = 36;
        let delta = 0;

        if (session.lastClientY > wrapRect.bottom - edge) {
          const ratio = Math.min(1, (session.lastClientY - (wrapRect.bottom - edge)) / edge);
          delta = Math.ceil(3 + ratio * 9);
        } else if (session.lastClientY < wrapRect.top + edge) {
          const ratio = Math.min(1, (wrapRect.top + edge - session.lastClientY) / edge);
          delta = -Math.ceil(3 + ratio * 9);
        }

        if (delta !== 0) {
          const prevTop = wrapEl.scrollTop;
          wrapEl.scrollTop += delta;
          if (wrapEl.scrollTop !== prevTop) {
            applyResizeHeight(session.lastClientY);
          }
        }
      }

      session.autoScrollRafId = window.requestAnimationFrame(runRowResizeAutoScroll);
    };

    const handleRowResizeMove = (e: PointerEvent) => {
      const session = rowResizeSessionRef.current;
      const editor = editorRef.current;
      if (!session || !editor) return;

      session.lastClientY = e.clientY;
      if (!session.active) {
        session.active = true;
        editor.classList.add('is-resizing-row');
        setResizingRowKey(session.rowKey);
        try {
          window.getSelection()?.removeAllRanges();
        } catch {
          // Ignore selection clear errors
        }
        session.autoScrollRafId = window.requestAnimationFrame(runRowResizeAutoScroll);
      }

      e.preventDefault();
      applyResizeHeight(e.clientY);
    };

    const finishRowResize = (e?: PointerEvent) => {
      const session = rowResizeSessionRef.current;
      const editor = editorRef.current;
      if (!session) return;
      rowResizeSessionRef.current = null;

      if (session.autoScrollRafId !== null) {
        window.cancelAnimationFrame(session.autoScrollRafId);
      }

      editor?.classList.remove('is-resizing-row');
      setRowResizeIndicator(null);
      setResizingRowKey(null);

      const isCancelled = e?.type === 'pointercancel';
      if (session.active && !isCancelled && session.currentHeight !== session.startHeight) {
        emitChange();
      } else {
        scheduleSyncTableRowHandles();
      }
    };

    window.addEventListener('pointermove', handleRowResizeMove, { passive: false });
    window.addEventListener('pointerup', finishRowResize);
    window.addEventListener('pointercancel', finishRowResize);
    return () => {
      window.removeEventListener('pointermove', handleRowResizeMove);
      window.removeEventListener('pointerup', finishRowResize);
      window.removeEventListener('pointercancel', finishRowResize);
      const pending = rowResizeSessionRef.current;
      if (pending?.autoScrollRafId !== null && pending?.autoScrollRafId !== undefined) {
        window.cancelAnimationFrame(pending.autoScrollRafId);
      }
      editorRef.current?.classList.remove('is-resizing-row');
    };
  }, [emitChange, scheduleSyncTableRowHandles]);

  const handleRowResizePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    handle: TableRowHandleInfo
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const editor = editorRef.current;
    if (!editor || !editor.contains(handle.row) || !editor.contains(handle.table)) return;

    e.preventDefault();
    e.stopPropagation();

    const wrapEl = (handle.table.closest('.note-table-wrap') as HTMLElement | null) || handle.table;
    const measured = Math.round(handle.row.getBoundingClientRect().height);
    const startHeight = Math.max(
      MIN_TABLE_ROW_HEIGHT,
      Math.min(MAX_TABLE_ROW_HEIGHT, measured || 38)
    );

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }

    rowResizeSessionRef.current = {
      row: handle.row,
      rowKey: handle.key,
      table: handle.table,
      wrapEl,
      startY: e.clientY,
      lastClientY: e.clientY,
      startScrollTop: wrapEl.scrollTop,
      startHeight,
      currentHeight: startHeight,
      active: false,
      autoScrollRafId: null,
    };
  };

  const handleEditorPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-action="remove-image"]')) {
      return;
    }

    const dragBtn = target.closest('[data-action="drag-image"]');
    const blockEl = target.closest('.note-image-block') as HTMLElement | null;
    if (!blockEl) return;

    const isMouseImgDrag =
      e.pointerType === 'mouse' && target.tagName === 'IMG' && blockEl.contains(target);

    if (!dragBtn && !isMouseImgDrag) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    const imgEl = blockEl.querySelector('img');
    if (!imgEl?.src) return;

    if (dragBtn) {
      e.preventDefault();
    }

    dragSessionRef.current = {
      blockEl,
      imgSrc: imgEl.src,
      startX: e.clientX,
      startY: e.clientY,
      active: Boolean(dragBtn),
      insertBeforeNode: null,
    };

    if (dragBtn) {
      blockEl.classList.add('is-dragging');
      setDragGhost({ src: imgEl.src, x: e.clientX, y: e.clientY });
    }
  };

  const handleFormat = (command: string, value?: string) => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, value);
    if (
      command === 'bold' ||
      command === 'italic' ||
      command === 'underline' ||
      command === 'strikeThrough'
    ) {
      const nextVal = document.queryCommandState(command);
      stickyFormatsRef.current = {
        ...stickyFormatsRef.current,
        [command]: nextVal,
      };
      setActiveFormats((prev) => ({ ...prev, [command]: nextVal }));
    }
    emitChange();
  };

  const handleToggleHighlight = () => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const sel = window.getSelection();
    const currentBg = (document.queryCommandValue('hiliteColor') || '')
      .replace(/\s+/g, '')
      .toLowerCase();
    const isHighlighted =
      activeFormats.highlight ||
      stickyFormatsRef.current.highlight ||
      currentBg === '#fff1b8' ||
      currentBg === 'rgb(255,241,184)' ||
      currentBg === 'rgba(255,241,184,1)';
    const nextHighlight = !isHighlighted;

    if (sel && sel.rangeCount > 0 && sel.getRangeAt(0).collapsed && editor.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      if (nextHighlight) {
        const mark = document.createElement('mark');
        mark.setAttribute('data-note-highlight', 'true');
        mark.style.backgroundColor = '#FFF1B8';
        mark.style.color = '#202124';
        const zwsp = document.createTextNode('\u200B');
        mark.appendChild(zwsp);
        range.insertNode(mark);
        const nextRange = document.createRange();
        nextRange.setStart(zwsp, 1);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRangeRef.current = nextRange.cloneRange();
      } else {
        const baseEl =
          sel.anchorNode?.nodeType === Node.TEXT_NODE
            ? sel.anchorNode.parentElement
            : (sel.anchorNode as HTMLElement | null);
        const markEl = baseEl?.closest('mark[data-note-highlight="true"]') as HTMLElement | null;
        if (markEl && editor.contains(markEl) && markEl.parentNode) {
          const zwsp = document.createTextNode('\u200B');
          markEl.parentNode.insertBefore(zwsp, markEl.nextSibling);
          const nextRange = document.createRange();
          nextRange.setStart(zwsp, 1);
          nextRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          savedRangeRef.current = nextRange.cloneRange();
        } else {
          document.execCommand('hiliteColor', false, 'transparent');
        }
      }
    } else {
      document.execCommand('hiliteColor', false, isHighlighted ? 'transparent' : '#FFF1B8');
    }

    stickyFormatsRef.current = {
      ...stickyFormatsRef.current,
      highlight: nextHighlight,
    };
    setActiveFormats((prev) => ({ ...prev, highlight: nextHighlight }));
    emitChange();
  };

  const restoreSavedRange = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  }, []);

  const handleInsertDivider = () => {
    setInsertMenuOpen(false);
    restoreSavedRange();
    document.execCommand('insertHTML', false, '<hr /><p><br></p>');
    emitChange();
  };

  const handleInsertCodeBlock = () => {
    setInsertMenuOpen(false);
    const editor = editorRef.current;
    if (!editor) return;

    restoreSavedRange();
    const sel = window.getSelection();
    const selectedText =
      sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)
        ? sel.toString()
        : '';

    const blockId = `cb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const codeContent = selectedText ? escapeHtmlText(selectedText) : '<br>';
    const codeHtml =
      `<div class="note-code-block" data-code-block="true" data-cb-id="${blockId}">` +
      `<div class="note-code-header" contenteditable="false">` +
      `<span class="note-code-lang">Code</span>` +
      `<button type="button" class="note-code-copy" data-action="copy-code">Copy</button>` +
      `</div>` +
      `<pre><code>${codeContent}</code></pre>` +
      `</div><p><br></p>`;

    document.execCommand('insertHTML', false, codeHtml);

    const inserted = editor.querySelector(`[data-cb-id="${blockId}"]`);
    if (inserted) {
      inserted.removeAttribute('data-cb-id');
      const codeEl = inserted.querySelector('pre code');
      if (codeEl && sel) {
        const range = document.createRange();
        range.selectNodeContents(codeEl);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
        savedRangeRef.current = range.cloneRange();
      }
    }

    emitChange();
  };

  const closeColorBar = useCallback(() => {
    setColorBarOpen(false);
    colorRangeRef.current = null;
  }, []);

  useBackHandler(colorBarOpen, closeColorBar);

  const handleOpenColorBar = () => {
    const editor = editorRef.current;
    if (!editor) return;

    const sel = window.getSelection();
    let range: Range | null = null;
    if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      range = sel.getRangeAt(0);
    } else if (
      savedRangeRef.current &&
      editor.contains(savedRangeRef.current.commonAncestorContainer)
    ) {
      range = savedRangeRef.current;
    }

    if (range && !range.collapsed && range.toString().trim()) {
      colorRangeRef.current = range.cloneRange();
      setSizeSliderOpen(false);
      closeTranslateBar();
      setInsertMenuOpen(false);
      setColorBarOpen((prev) => !prev);
      return;
    }

    if (colorBarOpen) {
      closeColorBar();
    } else {
      showToast('Select text first to change color');
    }
  };

  const handleApplyTextColor = (colorId: (typeof NOTE_TEXT_COLORS)[number]['id']) => {
    const editor = editorRef.current;
    if (!editor) return;

    const sel = window.getSelection();
    let range: Range | null = null;
    if (
      sel &&
      sel.rangeCount > 0 &&
      editor.contains(sel.getRangeAt(0).commonAncestorContainer) &&
      !sel.getRangeAt(0).collapsed
    ) {
      range = sel.getRangeAt(0);
    } else if (
      colorRangeRef.current &&
      editor.contains(colorRangeRef.current.commonAncestorContainer) &&
      !colorRangeRef.current.collapsed
    ) {
      range = colorRangeRef.current;
    }

    if (!range || range.collapsed || !range.toString().trim()) {
      showToast('Select text first to change color');
      return;
    }

    editor.focus();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }

    document.execCommand('fontSize', false, '7');
    const createdFonts = Array.from(editor.querySelectorAll('font[size="7"]'));
    if (createdFonts.length === 0) {
      showToast('Select text first to change color');
      return;
    }

    const resultingNodes: Node[] = [];

    createdFonts.forEach((fontEl) => {
      fontEl.querySelectorAll('[data-note-color]').forEach((nested) => {
        const parent = nested.parentNode;
        if (!parent) return;
        while (nested.firstChild) {
          parent.insertBefore(nested.firstChild, nested);
        }
        parent.removeChild(nested);
      });

      if (colorId === 'default') {
        const ancestor = fontEl.closest('[data-note-color]') as HTMLElement | null;
        if (ancestor && editor.contains(ancestor)) {
          const ancestorColor = ancestor.getAttribute('data-note-color');
          const beforeRange = document.createRange();
          beforeRange.setStart(ancestor, 0);
          beforeRange.setEndBefore(fontEl);
          const beforeFrag = beforeRange.extractContents();

          const afterRange = document.createRange();
          afterRange.setStartAfter(fontEl);
          afterRange.setEnd(ancestor, ancestor.childNodes.length);
          const afterFrag = afterRange.extractContents();

          const parent = ancestor.parentNode;
          if (parent) {
            if (beforeFrag.textContent || beforeFrag.querySelector('*')) {
              const beforeSpan = document.createElement('span');
              if (ancestorColor) beforeSpan.setAttribute('data-note-color', ancestorColor);
              beforeSpan.appendChild(beforeFrag);
              parent.insertBefore(beforeSpan, ancestor);
            }
            while (fontEl.firstChild) {
              const child = fontEl.firstChild;
              parent.insertBefore(child, ancestor);
              resultingNodes.push(child);
            }
            if (afterFrag.textContent || afterFrag.querySelector('*')) {
              const afterSpan = document.createElement('span');
              if (ancestorColor) afterSpan.setAttribute('data-note-color', ancestorColor);
              afterSpan.appendChild(afterFrag);
              parent.insertBefore(afterSpan, ancestor);
            }
            ancestor.remove();
            return;
          }
        }

        const parent = fontEl.parentNode;
        if (parent) {
          while (fontEl.firstChild) {
            const child = fontEl.firstChild;
            parent.insertBefore(child, fontEl);
            resultingNodes.push(child);
          }
          parent.removeChild(fontEl);
        }
      } else {
        const span = document.createElement('span');
        span.setAttribute('data-note-color', colorId);
        while (fontEl.firstChild) {
          span.appendChild(fontEl.firstChild);
        }
        fontEl.parentNode?.replaceChild(span, fontEl);

        const parentEl = span.parentElement;
        if (
          parentEl &&
          parentEl.hasAttribute('data-note-color') &&
          parentEl.childNodes.length === 1
        ) {
          parentEl.parentNode?.replaceChild(span, parentEl);
        }
        resultingNodes.push(span);
      }
    });

    if (sel && resultingNodes.length > 0) {
      const nextRange = document.createRange();
      nextRange.setStartBefore(resultingNodes[0]);
      nextRange.setEndAfter(resultingNodes[resultingNodes.length - 1]);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
      colorRangeRef.current = nextRange.cloneRange();
    }

    setActiveTextColor(colorId);
    stickyFormatsRef.current = {
      ...stickyFormatsRef.current,
      textColor: colorId,
    };
    emitChange();
  };

  useBackHandler(ocrSheetOpen, () => {
    if (!ocrScanning) setOcrSheetOpen(false);
  });

  const handleOpenOcrScanner = () => {
    saveSelection();
    setInsertMenuOpen(false);
    setOcrSheetOpen(true);
  };

  const handleOcrFileSelected = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file || ocrScanning) return;
    setOcrScanning(true);
    try {
      const extracted = await scanTextFromImageFile(file);
      if (!extracted) {
        showToast('No readable text found in image');
        return;
      }
      setOcrSheetOpen(false);
      restoreSavedRange();

      const paragraphs = extracted
        .split(/\n{2,}/)
        .map((para) =>
          `<p>${para
            .split(/\n/)
            .map((line) => escapeHtmlText(line))
            .join('<br>')}</p>`
        )
        .join('');

      const ok = document.execCommand('insertHTML', false, paragraphs || escapeHtmlText(extracted));
      if (!ok) {
        document.execCommand('insertText', false, extracted);
      }
      saveSelection();
      emitChange();
      showToast('Scanned text inserted');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not scan text from image',
        'danger'
      );
    } finally {
      setOcrScanning(false);
    }
  };

  useBackHandler(aiEnhanceOpen, () => {
    if (!aiEnhancing) {
      setAiEnhanceOpen(false);
    }
  });

  useEffect(() => {
    const container = aiPreviewRef.current;
    if (!container) return;
    container.replaceChildren();
    if (!aiEnhanceResult?.formattedHtml) return;
    const parser = new DOMParser();
    const doc = parser.parseFromString(`<div>${aiEnhanceResult.formattedHtml}</div>`, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return;
    Array.from(root.childNodes).forEach((node) => {
      container.appendChild(document.importNode(node, true));
    });
  }, [aiEnhanceResult, aiEnhanceOpen]);

  const runAiEnhance = async () => {
    const editorHtml = editorRef.current?.innerHTML ?? content;
    const seq = ++aiRequestSeqRef.current;
    setAiEnhancing(true);
    setAiEnhanceError(null);
    setAiEnhanceResult(null);

    try {
      const result = await enhanceNoteWithAi({
        title,
        contentHtml: editorHtml,
      });
      if (aiRequestSeqRef.current !== seq) return;
      setAiEnhanceResult(result);
      setApplySuggestedTitle(!title.trim() && Boolean(result.suggestedTitle));
    } catch (err) {
      if (aiRequestSeqRef.current !== seq) return;
      setAiEnhanceError(
        err instanceof Error ? err.message : 'Could not enhance this note. Please try again.'
      );
    } finally {
      if (aiRequestSeqRef.current === seq) {
        setAiEnhancing(false);
      }
    }
  };

  const handleOpenAiEnhance = () => {
    const editor = editorRef.current;
    const rawHtml = editor?.innerHTML ?? content;
    const plainCheck = rawHtml.replace(/<[^>]*>/g, '').trim();
    if (!plainCheck) {
      showToast('Write some notes first to enhance with AI');
      return;
    }
    saveSelection();
    setInsertMenuOpen(false);
    setColorBarOpen(false);
    setSizeSliderOpen(false);
    setTranslateOpen(false);
    setAiEnhanceOpen(true);
    void runAiEnhance();
  };

  const handleApplyAiEnhance = () => {
    const editor = editorRef.current;
    if (!editor || !aiEnhanceResult) return;

    editor.focus();
    editor.innerHTML = aiEnhanceResult.formattedHtml;
    if (applySuggestedTitle && !title.trim() && aiEnhanceResult.suggestedTitle) {
      onChangeTitle(aiEnhanceResult.suggestedTitle);
    }
    emitChange();
    placeCaretAtEnd(editor);
    saveSelection();
    setAiEnhanceOpen(false);
    setAiEnhanceResult(null);
    showToast('Note organized with AI Enhance');
  };

  const getAiModeLabel = (mode: AiEnhanceMode): string => {
    switch (mode) {
      case 'story':
        return 'Story & Writing';
      case 'calculation':
        return 'Calculation & Hisab';
      case 'mixed':
        return 'Mixed Notes';
      default:
        return 'Clean Structure';
    }
  };

  const handleOpenTableModal = () => {
    saveSelection();
    setInsertMenuOpen(false);
    setTableColsInput('3');
    setTableRowsInput('3');
    setTableModalOpen(true);
  };

  const handleConfirmTable = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCols = parseInt(tableColsInput, 10);
    const parsedRows = parseInt(tableRowsInput, 10);
    if (!Number.isFinite(parsedCols) || parsedCols < 1 || !Number.isFinite(parsedRows) || parsedRows < 1) {
      return;
    }
    const cols = Math.min(500, parsedCols);
    const rows = Math.min(2000, parsedRows);

    setTableModalOpen(false);
    restoreSavedRange();

    const headerCells = Array.from(
      { length: cols },
      (_, idx) => `<th>Column ${idx + 1}</th>`
    ).join('');
    const bodyCells = Array.from({ length: cols }, () => '<td><br></td>').join('');
    const bodyRows = Array.from({ length: rows }, () => `<tr>${bodyCells}</tr>`).join('');

    const tableHtml =
      `<div class="note-table-wrap"><table class="note-table"><thead><tr>${headerCells}</tr></thead>` +
      `<tbody>${bodyRows}</tbody></table></div><p><br></p>`;
    document.execCommand('insertHTML', false, tableHtml);
    emitChange();
  };

  const focusTableCell = (cell: HTMLTableCellElement | null) => {
    const editor = editorRef.current;
    if (!editor || !cell || !editor.contains(cell)) return;
    editor.focus();
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(cell);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    savedRangeRef.current = range.cloneRange();
    syncActiveTableFromNode(cell);
  };

  const getActiveTableParts = () => {
    const editor = editorRef.current;
    let cell = activeTableCellRef.current;
    if (!cell || !editor?.contains(cell)) {
      const node = savedRangeRef.current?.commonAncestorContainer;
      if (node && editor?.contains(node)) {
        const baseEl =
          node.nodeType === Node.TEXT_NODE
            ? node.parentElement
            : (node as HTMLElement | null);
        cell = baseEl?.closest('td, th') as HTMLTableCellElement | null;
      }
    }
    if (!cell || !editor?.contains(cell)) return null;
    const tr = cell.closest('tr') as HTMLTableRowElement | null;
    const table = cell.closest('table') as HTMLTableElement | null;
    if (!tr || !table || !editor.contains(table)) return null;
    return { cell, tr, table };
  };

  const handleTableAddRow = () => {
    const parts = getActiveTableParts();
    if (!parts) return;
    const { cell, tr, table } = parts;
    const colIdx = Math.max(0, Array.from(tr.children).indexOf(cell));
    const colCount = tr.children.length || table.rows[0]?.cells.length || 1;

    const newTr = document.createElement('tr');
    for (let i = 0; i < colCount; i += 1) {
      const td = document.createElement('td');
      td.innerHTML = '<br>';
      newTr.appendChild(td);
    }

    if (tr.closest('thead')) {
      let tbody = table.querySelector('tbody');
      if (!tbody) {
        tbody = document.createElement('tbody');
        table.appendChild(tbody);
      }
      tbody.insertBefore(newTr, tbody.firstChild);
    } else {
      tr.parentNode?.insertBefore(newTr, tr.nextSibling);
    }

    const nextCell =
      (newTr.children[Math.min(colIdx, newTr.children.length - 1)] as HTMLTableCellElement) ||
      null;
    focusTableCell(nextCell);
    emitChange();
  };

  const handleTableDeleteRow = () => {
    const parts = getActiveTableParts();
    if (!parts) return;
    const { cell, tr, table } = parts;
    if (tr.closest('thead')) return;
    const totalRows = table.querySelectorAll('tr').length;
    if (totalRows <= 1) return;

    const colIdx = Math.max(0, Array.from(tr.children).indexOf(cell));
    const siblingRow =
      (tr.nextElementSibling as HTMLTableRowElement | null) ||
      (tr.previousElementSibling as HTMLTableRowElement | null) ||
      (table.querySelector('thead tr') as HTMLTableRowElement | null);

    tr.remove();

    const nextCell = siblingRow
      ? ((siblingRow.children[
          Math.min(colIdx, siblingRow.children.length - 1)
        ] as HTMLTableCellElement) || null)
      : null;
    focusTableCell(nextCell);
    emitChange();
  };

  const handleTableAddColumn = () => {
    const parts = getActiveTableParts();
    if (!parts) return;
    const { cell, tr, table } = parts;
    const colIdx = Math.max(0, Array.from(tr.children).indexOf(cell));
    const allRows = getAllDirectTableRows(table);
    let focusTarget: HTMLTableCellElement | null = null;

    const cg = getDirectColElements(table);
    if (cg) {
      const newCol = document.createElement('col');
      newCol.style.width = '120px';
      const refCol = cg.cols[colIdx] || null;
      cg.colgroup.insertBefore(newCol, refCol ? refCol.nextSibling : null);
      updateTableWidthFromCols(table);
    }

    allRows.forEach((row) => {
      const isHead =
        Boolean(row.closest('thead')) || row.firstElementChild?.tagName === 'TH';
      const newCell = document.createElement(isHead ? 'th' : 'td') as HTMLTableCellElement;
      if (isHead) {
        newCell.textContent = `Column ${row.children.length + 1}`;
      } else {
        newCell.innerHTML = '<br>';
      }
      const refCell = row.children[colIdx] || null;
      row.insertBefore(newCell, refCell ? refCell.nextSibling : null);
      if (row === tr) {
        focusTarget = newCell;
      }
    });

    focusTableCell(focusTarget);
    emitChange();
  };

  const handleTableDeleteColumn = () => {
    const parts = getActiveTableParts();
    if (!parts) return;
    const { cell, tr, table } = parts;
    if (tr.children.length <= 1) return;

    const colIdx = Math.max(0, Array.from(tr.children).indexOf(cell));
    const allRows = getAllDirectTableRows(table);

    const cg = getDirectColElements(table);
    if (cg && cg.cols[colIdx]) {
      cg.cols[colIdx].remove();
      updateTableWidthFromCols(table);
    }

    allRows.forEach((row) => {
      const targetCell = row.children[colIdx];
      if (targetCell) {
        targetCell.remove();
      }
    });

    const nextCell =
      (tr.children[Math.min(colIdx, tr.children.length - 1)] as HTMLTableCellElement) || null;
    focusTableCell(nextCell);
    emitChange();
  };

  const handleTableDeleteWhole = () => {
    const parts = getActiveTableParts();
    const editor = editorRef.current;
    if (!parts || !editor) return;
    const { table } = parts;
    const removeTarget = table.closest('.note-table-wrap') || table;

    let nextEditable = removeTarget.nextElementSibling as HTMLElement | null;
    if (!nextEditable) {
      nextEditable = document.createElement('p');
      nextEditable.innerHTML = '<br>';
      removeTarget.parentNode?.insertBefore(nextEditable, removeTarget.nextSibling);
    }

    removeTarget.remove();
    activeTableCellRef.current = null;
    setActiveTableContext(null);

    editor.focus();
    try {
      const sel = window.getSelection();
      if (sel && nextEditable) {
        const range = document.createRange();
        range.setStart(nextEditable, 0);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        savedRangeRef.current = range.cloneRange();
      }
    } catch {
      // Ignore selection placement errors
    }

    emitChange();
  };

  const closeActiveLinkBar = useCallback(() => {
    setActiveLinkInfo(null);
    activeLinkElRef.current = null;
  }, []);

  const handleOpenLinkModal = () => {
    saveSelection();
    setInsertMenuOpen(false);
    closeActiveLinkBar();
    const sel = window.getSelection();
    const selectedText = sel && editorRef.current?.contains(sel.anchorNode) ? sel.toString() : '';
    setEditingLink(false);
    setLinkText(selectedText);
    setLinkUrl('');
    setLinkModalOpen(true);
  };

  const handleEditActiveLink = () => {
    const el = activeLinkElRef.current;
    if (!el) return;
    setEditingLink(true);
    setLinkUrl(el.getAttribute('href') || '');
    setLinkText(el.textContent || '');
    setLinkModalOpen(true);
  };

  const handleCopyActiveLink = async () => {
    const href = activeLinkInfo?.href || activeLinkElRef.current?.getAttribute('href') || '';
    if (!href) return;
    try {
      await navigator.clipboard.writeText(href);
      showToast('Link copied');
    } catch {
      showToast('Could not copy link', 'danger');
    }
  };

  const handleOpenActiveLink = () => {
    const href = activeLinkInfo?.href || activeLinkElRef.current?.getAttribute('href') || '';
    if (!href) return;
    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  const handleRemoveActiveLink = () => {
    const el = activeLinkElRef.current;
    if (!el || !el.parentNode) return;
    const textNode = document.createTextNode(el.textContent || el.getAttribute('href') || '');
    el.parentNode.replaceChild(textNode, el);
    closeActiveLinkBar();
    emitChange();
    showToast('Link removed');
  };

  const handleConfirmLink = (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = linkUrl.trim();
    if (!rawUrl) return;
    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    const displayText = linkText.trim() || rawUrl;

    if (editingLink && activeLinkElRef.current) {
      const targetEl = activeLinkElRef.current;
      targetEl.setAttribute('href', normalizedUrl);
      targetEl.setAttribute('target', '_blank');
      targetEl.setAttribute('rel', 'noopener noreferrer');
      targetEl.textContent = displayText;
      setLinkModalOpen(false);
      setEditingLink(false);
      setActiveLinkInfo({ href: normalizedUrl, label: displayText });
      emitChange();
      return;
    }

    setLinkModalOpen(false);
    setEditingLink(false);
    restoreSavedRange();

    const safeHref = normalizedUrl.replace(/"/g, '&quot;');
    const safeLabel = displayText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    document.execCommand(
      'insertHTML',
      false,
      `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>&nbsp;`
    );
    emitChange();
  };

  const handleOpenSketch = () => {
    saveSelection();
    setInsertMenuOpen(false);
    setSketchOpen(true);
  };

  const closeTranslateBar = useCallback(() => {
    setTranslateOpen(false);
    setTranslateSourceText('');
    setTranslatingLang(null);
    translateRangeRef.current = null;
  }, []);

  useBackHandler(translateOpen, closeTranslateBar);

  const handleOpenTranslateBar = () => {
    const editor = editorRef.current;
    if (!editor) return;

    const sel = window.getSelection();
    let range: Range | null = null;
    if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      range = sel.getRangeAt(0);
    } else if (
      savedRangeRef.current &&
      editor.contains(savedRangeRef.current.commonAncestorContainer)
    ) {
      range = savedRangeRef.current;
    }

    const selectedText = range ? range.toString().trim() : '';
    if (!range || range.collapsed || !selectedText) {
      if (translateOpen) {
        closeTranslateBar();
      } else {
        showToast('Select text first to translate');
      }
      return;
    }

    translateRangeRef.current = range.cloneRange();
    setTranslateSourceText(selectedText);
    setSizeSliderOpen(false);
    setInsertMenuOpen(false);
    setTranslateOpen(true);
  };

  const handleRunTranslate = async (targetCode: string, targetLabel: string) => {
    if (!translateSourceText || translatingLang) return;
    setTranslatingLang(targetCode);
    try {
      const translated = await translateText(translateSourceText, targetCode);
      const editor = editorRef.current;
      const savedRange = translateRangeRef.current;
      if (editor && savedRange && editor.contains(savedRange.commonAncestorContainer)) {
        editor.focus();
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(savedRange);
        }
        const replaced = document.execCommand('insertText', false, translated);
        if (!replaced) {
          savedRange.deleteContents();
          const textNode = document.createTextNode(translated);
          savedRange.insertNode(textNode);
          savedRange.setStartAfter(textNode);
          savedRange.collapse(true);
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(savedRange);
          }
        }
        saveSelection();
        emitChange();
      }
      closeTranslateBar();
      showToast(`Translated to ${targetLabel}`);
    } catch {
      showToast('Translation failed. Check your connection.');
      setTranslatingLang(null);
    }
  };

  const stopWebRecognition = useCallback(() => {
    manualStopRef.current = true;
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    recognitionRef.current = null;
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  const startWebRecognition = useCallback(
    (activeLang: 'bn-BD' | 'en-US') => {
      const win = window as unknown as {
        SpeechRecognition?: SpeechRecognitionCtor;
        webkitSpeechRecognition?: SpeechRecognitionCtor;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

      if (!SpeechRec) {
        showToast('Voice typing is not supported in this browser', 'danger');
        return;
      }

      manualStopRef.current = false;
      saveSelection();
      const recognition = new SpeechRec();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = activeLang;

      const formatVoiceTranscript = (raw: string, lang: 'bn-BD' | 'en-US') => {
        let text = raw.replace(/\s+/g, ' ').trim();
        if (!text) return '';
        if (lang === 'en-US') {
          text = text
            .replace(/\b(full stop|period)\b/gi, '.')
            .replace(/\bquestion mark\b/gi, '?')
            .replace(/\bexclamation mark\b/gi, '!')
            .replace(/\bcomma\b/gi, ',')
            .replace(/\bnew line\b/gi, '\n')
            .replace(/\s+([.,?!])/g, '$1')
            .replace(/(^|[.?!]\s+)([a-z])/g, (_, prefix: string, ch: string) =>
              `${prefix}${ch.toUpperCase()}`
            );
        } else {
          text = text
            .replace(/(^|\s)(দাঁড়ি|দাঁড়ি|দাড়ি|দাড়ি)(?=\s|$)/g, '।')
            .replace(/(^|\s)কমা(?=\s|$)/g, ',')
            .replace(/(^|\s)প্রশ্নবোধক চিহ্ন(?=\s|$)/g, '?')
            .replace(/(^|\s)নতুন লাইন(?=\s|$)/g, '\n')
            .replace(/\s+([।,?!])/g, '$1');
        }
        return text;
      };

      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            const formatted = formatVoiceTranscript(piece, activeLang);
            if (formatted) {
              finalText += formatted.endsWith('\n') ? formatted : `${formatted} `;
            }
          } else {
            interimText += piece;
          }
        }
        setInterimTranscript(interimText.trim());
        if (finalText && editorRef.current) {
          restoreSavedRange();
          document.execCommand('insertText', false, finalText);
          saveSelection();
          emitChange();
        }
      };

      recognition.onerror = (event) => {
        const errCode = event?.error || '';
        setIsListening(false);
        setInterimTranscript('');
        if (errCode === 'aborted' || manualStopRef.current) return;
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          showToast('Microphone permission denied', 'danger');
        } else if (errCode === 'no-speech') {
          showToast('No speech detected. Try again.', 'danger');
        } else if (errCode === 'audio-capture') {
          showToast('No microphone found', 'danger');
        } else if (errCode === 'network') {
          showToast('Network error during voice typing', 'danger');
        } else {
          showToast('Could not capture voice input', 'danger');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
      };

      try {
        recognitionRef.current = recognition;
        recognition.start();
        setIsListening(true);
        setInsertMenuOpen(false);
      } catch {
        setIsListening(false);
        setInterimTranscript('');
        showToast('Microphone permission unavailable', 'danger');
      }
    },
    [emitChange, restoreSavedRange, saveSelection, showToast]
  );

  const handleToggleVoice = async (overrideLang?: 'bn-BD' | 'en-US') => {
    const activeLang = overrideLang || speechLang;
    if (overrideLang) setSpeechLang(overrideLang);

    let isNative = false;
    try {
      isNative = Capacitor.isNativePlatform();
    } catch {
      isNative = false;
    }

    if (isNative) {
      if (isListening && !overrideLang) {
        void NativeSpeechRecognition.stop().catch(() => {});
        setIsListening(false);
        setInterimTranscript('');
        return;
      }

      try {
        const { available } = await NativeSpeechRecognition.available();
        if (!available) {
          showToast('Voice typing is unavailable on this device', 'danger');
          return;
        }
        const perm = await NativeSpeechRecognition.checkPermissions();
        if (perm.speechRecognition !== 'granted') {
          const requested = await NativeSpeechRecognition.requestPermissions();
          if (requested.speechRecognition !== 'granted') {
            showToast('Microphone permission denied', 'danger');
            return;
          }
        }

        saveSelection();
        setInsertMenuOpen(false);
        setInterimTranscript('');
        setIsListening(true);
        const result = await NativeSpeechRecognition.start({
          language: activeLang,
          maxResults: 1,
          partialResults: false,
          popup: false,
        });
        setIsListening(false);
        setInterimTranscript('');
        const spoken = result?.matches?.[0]?.trim();
        if (spoken && editorRef.current) {
          restoreSavedRange();
          document.execCommand('insertText', false, `${spoken} `);
          saveSelection();
          emitChange();
        }
      } catch (err) {
        setIsListening(false);
        setInterimTranscript('');
        const rawMsg =
          err instanceof Error ? err.message : typeof err === 'string' ? err : '';
        const lower = rawMsg.toLowerCase();
        if (lower.includes('network')) {
          showToast('No internet connection for voice typing', 'danger');
        } else if (lower.includes('permission')) {
          showToast('Microphone permission denied', 'danger');
        } else if (lower.includes('no speech') || lower.includes('no match')) {
          showToast('Could not hear anything, try again');
        } else if (rawMsg && !lower.includes('client side')) {
          showToast(rawMsg, 'danger');
        }
      }
      return;
    }

    if (isListening && !overrideLang) {
      stopWebRecognition();
      return;
    }

    if (isListening && overrideLang) {
      stopWebRecognition();
      window.setTimeout(() => startWebRecognition(activeLang), 180);
      return;
    }

    startWebRecognition(activeLang);
  };

  const handleSwitchVoiceLanguage = (nextLang: 'bn-BD' | 'en-US') => {
    setSpeechLang(nextLang);
    setInsertMenuOpen(false);
    if (!isListening) {
      showToast(`Voice language: ${nextLang === 'bn-BD' ? 'বাংলা' : 'English'}`);
      return;
    }

    let isNative = false;
    try {
      isNative = Capacitor.isNativePlatform();
    } catch {
      isNative = false;
    }

    if (isNative) {
      void NativeSpeechRecognition.stop().catch(() => {});
      setIsListening(false);
      setInterimTranscript('');
      window.setTimeout(() => {
        void handleToggleVoice(nextLang);
      }, 220);
      return;
    }

    stopWebRecognition();
    window.setTimeout(() => startWebRecognition(nextLang), 180);
  };

  const isToolEnabled = (id: TextToolId) => toolRules[id]?.enabled !== false;

  const runToolAction = (id: TextToolId, _label: string, action: () => void) => {
    if (!isToolEnabled(id)) return;
    action();
  };

  const handleInsertChecklist = () => {
    const editor = editorRef.current;
    if (!editor) return;
    restoreSavedRange();
    const item = document.createElement('div');
    item.className = 'note-check-item';
    item.setAttribute('data-checked', 'false');
    const box = document.createElement('span');
    box.className = 'note-check-box';
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-checked', 'false');
    box.setAttribute('tabindex', '0');
    const textSpan = document.createElement('span');
    textSpan.className = 'note-check-text';
    textSpan.innerHTML = '<br>';
    item.appendChild(box);
    item.appendChild(textSpan);

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.anchorNode)) {
      let block: Node | null = sel.anchorNode;
      while (block && block.parentNode !== editor) {
        block = block.parentNode;
      }
      if (block && block.parentNode === editor) {
        editor.insertBefore(item, block.nextSibling);
      } else {
        editor.appendChild(item);
      }
    } else {
      editor.appendChild(item);
    }

    const nextRange = document.createRange();
    nextRange.setStart(textSpan, 0);
    nextRange.collapse(true);
    sel?.removeAllRanges();
    sel?.addRange(nextRange);
    savedRangeRef.current = nextRange.cloneRange();
    emitChange();
  };

  const closeSizeSlider = useCallback(() => {
    setSizeSliderOpen(false);
    activeSizeGroupRef.current = null;
  }, []);

  useBackHandler(sizeSliderOpen, closeSizeSlider);
  useBackHandler(linkModalOpen, () => {
    setLinkModalOpen(false);
    setEditingLink(false);
  });
  useBackHandler(Boolean(activeLinkInfo), closeActiveLinkBar);

  const applyFontSizeToActiveGroup = useCallback((nextSize: number, commitHistory: boolean) => {
    const editor = editorRef.current;
    const groupId = activeSizeGroupRef.current;
    if (!editor || !groupId) return;

    const clamped = Math.max(MIN_TEXT_SIZE, Math.min(MAX_TEXT_SIZE, Math.round(nextSize)));
    setActiveFontSize(clamped);
    hasExplicitFontSizeRef.current = true;

    const targets = editor.querySelectorAll<HTMLElement>(`[data-size-group="${groupId}"]`);
    targets.forEach((el) => {
      el.style.fontSize = `${clamped}px`;
      el.style.lineHeight = '1.35';
    });

    if (commitHistory) {
      emitChange();
    }
  }, [emitChange]);

  const updateSliderFromClientX = useCallback(
    (clientX: number, commitHistory: boolean) => {
      const track = sliderTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const nextSize = Math.round(MIN_TEXT_SIZE + ratio * (MAX_TEXT_SIZE - MIN_TEXT_SIZE));
      applyFontSizeToActiveGroup(nextSize, commitHistory);
    },
    [applyFontSizeToActiveGroup]
  );

  const handleOpenTextSizeSlider = () => {
    const editor = editorRef.current;
    if (!editor) return;

    const sel = window.getSelection();
    let range: Range | null = null;
    if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      range = sel.getRangeAt(0);
    } else if (
      savedRangeRef.current &&
      editor.contains(savedRangeRef.current.commonAncestorContainer)
    ) {
      range = savedRangeRef.current;
    }

    if (!range || range.collapsed || !range.toString().trim()) {
      if (sizeSliderOpen) {
        closeSizeSlider();
      } else {
        showToast('Select text first to resize');
      }
      return;
    }

    // Measure current computed font-size at selection start
    let startEl: HTMLElement | null =
      range.startContainer.nodeType === Node.ELEMENT_NODE
        ? (range.startContainer as HTMLElement)
        : range.startContainer.parentElement;
    if (!startEl || !editor.contains(startEl)) {
      startEl = editor;
    }
    const existingSpan = startEl.closest('.note-sized-text') as HTMLElement | null;
    const rawSize = parseFloat(
      existingSpan?.style.fontSize || window.getComputedStyle(startEl).fontSize || '16'
    );
    const initialSize = Math.max(MIN_TEXT_SIZE, Math.min(MAX_TEXT_SIZE, Math.round(rawSize || 16)));

    editor.focus();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }

    const groupId = `fs_${Date.now()}`;
    document.execCommand('fontSize', false, '7');

    const createdFonts = Array.from(editor.querySelectorAll('font[size="7"]'));
    if (createdFonts.length === 0) {
      showToast('Select text first to resize');
      return;
    }

    const wrappedSpans: HTMLSpanElement[] = [];
    createdFonts.forEach((fontEl) => {
      const span = document.createElement('span');
      span.className = 'note-sized-text';
      span.setAttribute('data-size-group', groupId);
      span.style.fontSize = `${initialSize}px`;
      span.style.lineHeight = '1.35';
      while (fontEl.firstChild) {
        span.appendChild(fontEl.firstChild);
      }

      // Unwrap any nested sized spans inside the new selection wrapper
      span.querySelectorAll('.note-sized-text').forEach((nested) => {
        const parent = nested.parentNode;
        if (!parent) return;
        while (nested.firstChild) {
          parent.insertBefore(nested.firstChild, nested);
        }
        parent.removeChild(nested);
      });

      fontEl.parentNode?.replaceChild(span, fontEl);

      // If parent is an old .note-sized-text containing only this new span, replace the parent cleanly
      const parentEl = span.parentElement;
      if (
        parentEl &&
        parentEl.classList.contains('note-sized-text') &&
        parentEl.childNodes.length === 1
      ) {
        parentEl.parentNode?.replaceChild(span, parentEl);
      }

      wrappedSpans.push(span);
    });

    if (sel && wrappedSpans.length > 0) {
      const nextRange = document.createRange();
      nextRange.setStartBefore(wrappedSpans[0]);
      nextRange.setEndAfter(wrappedSpans[wrappedSpans.length - 1]);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      savedRangeRef.current = nextRange.cloneRange();
    }

    activeSizeGroupRef.current = groupId;
    setActiveFontSize(initialSize);
    closeTranslateBar();
    setSizeSliderOpen(true);
    emitChange();
  };

  const handleToggleBlockquote = () => {
    if (!editorRef.current) return;
    editorRef.current.focus();
    const currentBlock = document.queryCommandValue('formatBlock');
    if (currentBlock && currentBlock.toLowerCase() === 'blockquote') {
      document.execCommand('formatBlock', false, 'p');
    } else {
      document.execCommand('formatBlock', false, 'blockquote');
    }
    emitChange();
  };

  const handleImageTrigger = (picker: 'gallery' | 'camera') => {
    saveSelection();
    if (picker === 'gallery') {
      fileInputRef.current?.click();
    } else {
      cameraInputRef.current?.click();
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const loaded: string[] = [];
    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/')) continue;
      try {
        const compressed = await readAndCompressImage(file);
        loaded.push(compressed);
      } catch {
        // Skip unreadable image
      }
    }
    if (loaded.length > 0) {
      insertImageBlocksAtSavedRange(loaded);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      saveSelection();
      const loaded: string[] = [];
      for (const file of imageFiles) {
        try {
          loaded.push(await readAndCompressImage(file));
        } catch {
          // Ignore
        }
      }
      if (loaded.length > 0) {
        insertImageBlocksAtSavedRange(loaded);
      }
      return;
    }

    const pastedHtml = e.clipboardData?.getData('text/html') || '';
    const pastedText = e.clipboardData?.getData('text/plain') || '';

    if (pastedHtml || pastedText) {
      e.preventDefault();

      // Snapshot whichever text tools are currently active so pasted text inherits them
      let qBold = false;
      let qItalic = false;
      let qUnderline = false;
      let qStrike = false;
      try {
        qBold = document.queryCommandState('bold');
        qItalic = document.queryCommandState('italic');
        qUnderline = document.queryCommandState('underline');
        qStrike = document.queryCommandState('strikeThrough');
      } catch {
        // Ignore queryCommandState errors
      }

      let caretHasExplicitFontSize = false;
      const selForSize = window.getSelection();
      if (selForSize && selForSize.rangeCount > 0 && editorRef.current?.contains(selForSize.anchorNode)) {
        let cur: Node | null = selForSize.anchorNode;
        while (cur && cur !== editorRef.current) {
          if (cur.nodeType === Node.ELEMENT_NODE && (cur as HTMLElement).style?.fontSize) {
            caretHasExplicitFontSize = true;
            break;
          }
          cur = cur.parentNode;
        }
      }

      const activeToApply: ActivePasteFormats = {
        bold: qBold || activeFormats.bold || stickyFormatsRef.current.bold,
        italic: qItalic || activeFormats.italic || stickyFormatsRef.current.italic,
        underline: qUnderline || activeFormats.underline || stickyFormatsRef.current.underline,
        strikeThrough:
          qStrike || activeFormats.strikeThrough || stickyFormatsRef.current.strikeThrough,
        highlight: activeFormats.highlight || stickyFormatsRef.current.highlight,
        textColor:
          activeTextColor !== 'default'
            ? activeTextColor
            : stickyFormatsRef.current.textColor !== 'default'
            ? stickyFormatsRef.current.textColor
            : null,
        fontSize:
          hasExplicitFontSizeRef.current && (sizeSliderOpen || caretHasExplicitFontSize)
            ? activeFontSize
            : null,
      };

      const rawFormatted = formatClipboardForPaste(pastedHtml, pastedText);
      const formattedHtml = applyActiveFormatsToHtml(rawFormatted, activeToApply);

      if (formattedHtml) {
        const inserted = document.execCommand('insertHTML', false, formattedHtml);
        if (!inserted && editorRef.current) {
          const sel = window.getSelection();
          if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            range.deleteContents();
            const frag = range.createContextualFragment(formattedHtml);
            const lastNode = frag.lastChild;
            range.insertNode(frag);
            if (lastNode) {
              range.setStartAfter(lastNode);
              range.collapse(true);
              sel.removeAllRanges();
              sel.addRange(range);
            }
          }
        }
        // Keep active inline formatting toggled ON so continuing to type after paste keeps formatting
        try {
          if (activeToApply.bold && !document.queryCommandState('bold')) {
            document.execCommand('bold', false);
          }
          if (activeToApply.italic && !document.queryCommandState('italic')) {
            document.execCommand('italic', false);
          }
          if (activeToApply.underline && !document.queryCommandState('underline')) {
            document.execCommand('underline', false);
          }
          if (activeToApply.strikeThrough && !document.queryCommandState('strikeThrough')) {
            document.execCommand('strikeThrough', false);
          }
        } catch {
          // Ignore browser command errors
        }
        emitChange();
      }
      return;
    }

    window.setTimeout(() => {
      if (editorRef.current) {
        sanitizeNoteThemeElements(editorRef.current);
        emitChange();
      }
    }, 0);
  };

  const handleRemoveLegacyImage = (index: number) => {
    onChangeImages(images.filter((_, i) => i !== index));
  };

  const applyHistorySnapshot = (
    currentHtml: string,
    target: { html: string; cursorOffset: number | null; scrollTop: number }
  ) => {
    const editor = editorRef.current;
    const scroller = scrollContainerRef.current;
    if (!editor) return;

    const prevScrollTop = scroller?.scrollTop ?? target.scrollTop ?? 0;

    // Locate the first differing character offset so Undo/Redo lands right on the restored text
    const getPlainTextFromHtml = (html: string): string => {
      const temp = document.createElement('div');
      temp.innerHTML = html;
      return temp.textContent || '';
    };
    const oldText = getPlainTextFromHtml(currentHtml);
    const newText = getPlainTextFromHtml(target.html);
    let diffOffset: number | null = null;
    if (oldText !== newText) {
      const minLen = Math.min(oldText.length, newText.length);
      let i = 0;
      while (i < minLen && oldText.charCodeAt(i) === newText.charCodeAt(i)) {
        i += 1;
      }
      diffOffset = i;
    }

    editor.innerHTML = target.html;

    // Immediately keep the previous scroll position so replacing innerHTML never flashes to top
    if (scroller) {
      scroller.scrollTop = prevScrollTop;
    }

    const restoreOffset = diffOffset ?? target.cursorOffset;
    if (restoreOffset !== null) {
      try {
        editor.focus({ preventScroll: true });
      } catch {
        // Ignore if focus is unsupported
      }
      const restoredRange = placeCaretAtCharOffset(editor, restoreOffset);
      if (restoredRange) {
        savedRangeRef.current = restoredRange.cloneRange();
        window.requestAnimationFrame(() => {
          const activeScroller = scrollContainerRef.current;
          if (!activeScroller) return;

          let rect =
            restoredRange.getClientRects()[0] || restoredRange.getBoundingClientRect();
          if (!rect || (rect.height === 0 && rect.width === 0)) {
            const anchorEl =
              restoredRange.startContainer.nodeType === Node.TEXT_NODE
                ? restoredRange.startContainer.parentElement
                : (restoredRange.startContainer as HTMLElement | null);
            if (anchorEl) {
              rect = anchorEl.getBoundingClientRect();
            }
          }

          if (!rect || rect.height === 0) {
            activeScroller.scrollTop = prevScrollTop;
            return;
          }

          const scrollerRect = activeScroller.getBoundingClientRect();
          const toolbarRect = toolbarRef.current?.getBoundingClientRect();
          const topLimit = scrollerRect.top + (headerOverlay ? 72 : 20);
          const bottomLimit = (toolbarRect ? toolbarRect.top : scrollerRect.bottom) - 36;

          if (rect.bottom > bottomLimit) {
            activeScroller.scrollTop += rect.bottom - bottomLimit;
          } else if (rect.top < topLimit) {
            activeScroller.scrollTop -= topLimit - rect.top;
          }
        });
      }
    }

    isInternalChangeRef.current = true;
    onChangeContent(target.html);
    window.setTimeout(() => {
      isInternalChangeRef.current = false;
    }, 0);
    activeTableCellRef.current = null;
    setActiveTableContext(null);
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(historyIndexRef.current < historyRef.current.length - 1);
    updateToolbarState();
    scheduleSyncTableRowHandles();
  };

  const handleUndo = () => {
    if (historyIndexRef.current <= 0 || !editorRef.current) return;
    const currentHtml = editorRef.current.innerHTML;
    historyIndexRef.current -= 1;
    applyHistorySnapshot(currentHtml, historyRef.current[historyIndexRef.current]);
  };

  const handleRedo = () => {
    if (historyIndexRef.current >= historyRef.current.length - 1 || !editorRef.current) return;
    const currentHtml = editorRef.current.innerHTML;
    historyIndexRef.current += 1;
    applyHistorySnapshot(currentHtml, historyRef.current[historyIndexRef.current]);
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    const copyCodeBtn = target.closest('[data-action="copy-code"]');
    if (copyCodeBtn) {
      e.preventDefault();
      e.stopPropagation();
      const codeBlock = copyCodeBtn.closest('.note-code-block');
      const codeText =
        codeBlock?.querySelector('pre code')?.textContent ||
        codeBlock?.querySelector('pre')?.textContent ||
        '';
      if (!codeText.trim()) {
        showToast('Code block is empty');
        return;
      }
      navigator.clipboard
        ?.writeText(codeText)
        .then(() => showToast('Code copied'))
        .catch(() => showToast('Copy unavailable in this browser'));
      return;
    }

    const removeBtn = target.closest('[data-action="remove-image"]');
    if (removeBtn) {
      e.preventDefault();
      e.stopPropagation();
      const block = removeBtn.closest('.note-image-block');
      if (block) {
        block.remove();
        emitChange();
      }
      return;
    }

    const clickedLink = target.closest('a[href]') as HTMLAnchorElement | null;
    if (clickedLink && editorRef.current?.contains(clickedLink)) {
      e.preventDefault();
      activeLinkElRef.current = clickedLink;
      setActiveLinkInfo({
        href: clickedLink.getAttribute('href') || '',
        label: clickedLink.textContent || clickedLink.getAttribute('href') || '',
      });
      return;
    }

    if (activeLinkInfo) {
      closeActiveLinkBar();
    }

    const box = target.closest('.note-check-box') as HTMLElement | null;
    if (box) {
      e.preventDefault();
      const item = box.closest('.note-check-item') as HTMLElement | null;
      if (!item) return;
      const isChecked = item.getAttribute('data-checked') === 'true';
      const nextChecked = !isChecked;
      item.setAttribute('data-checked', nextChecked ? 'true' : 'false');
      box.setAttribute('aria-checked', nextChecked ? 'true' : 'false');
      box.innerHTML = nextChecked
        ? '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>'
        : '';

      const parent = item.parentElement;
      if (parent) {
        const group: HTMLElement[] = [item];
        let prev = item.previousElementSibling as HTMLElement | null;
        while (prev && prev.classList.contains('note-check-item')) {
          group.unshift(prev);
          prev = prev.previousElementSibling as HTMLElement | null;
        }
        let next = item.nextElementSibling as HTMLElement | null;
        while (next && next.classList.contains('note-check-item')) {
          group.push(next);
          next = next.nextElementSibling as HTMLElement | null;
        }

        if (group.length > 1) {
          if (nextChecked) {
            const lastItem = group[group.length - 1];
            if (lastItem !== item) {
              parent.insertBefore(item, lastItem.nextSibling);
            }
          } else {
            const firstChecked = group.find(
              (el) => el !== item && el.getAttribute('data-checked') === 'true'
            );
            if (firstChecked) {
              parent.insertBefore(item, firstChecked);
            }
          }
        }
      }

      emitChange();
    } else {
      saveSelection();
      updateToolbarState();
    }
  };

  const toolbarBtnClass = (active = false, disabled = false) =>
    `relative min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
      disabled
        ? 'opacity-30 cursor-not-allowed text-[var(--text-secondary)]'
        : active
        ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
        : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
    }`;

  const isToolbarVisible =
    isBodyFocused ||
    sizeSliderOpen ||
    colorBarOpen ||
    translateOpen ||
    insertMenuOpen ||
    Boolean(activeTableContext) ||
    Boolean(activeLinkInfo) ||
    isListening ||
    tableModalOpen ||
    linkModalOpen ||
    sketchOpen ||
    ocrSheetOpen ||
    aiEnhanceOpen;

  return (
    <div className="relative flex flex-col flex-1 min-h-0">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={ocrGalleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleOcrFileSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={ocrCameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleOcrFileSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Distraction-free scrollable writing & inline media area */}
      <div
        ref={scrollContainerRef}
        data-header-scroll-container="true"
        className={`flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 pb-8 ${
          headerOverlay ? 'pt-[calc(57px+0.5rem)]' : 'pt-2'
        }`}
      >
        <div ref={pullStretchRef} style={{ willChange: 'transform' }}>
        <input
          ref={titleInputRef}
          type="text"
          value={title}
          onChange={(e) => onChangeTitle(e.target.value)}
          onFocus={() => {
            if (blurTimeoutRef.current !== null) {
              window.clearTimeout(blurTimeoutRef.current);
              blurTimeoutRef.current = null;
            }
            setIsBodyFocused(false);
            activeTableCellRef.current = null;
            setActiveTableContext(null);
          }}
          placeholder="Note title"
          aria-label="Note title"
          className={`w-full bg-transparent text-[16px] sm:text-[18px] font-semibold tracking-[-0.01em] leading-tight py-0.5 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:outline-none ${
            isBodyFocused ? 'select-none' : ''
          }`}
        />

        <div className="my-2 h-px bg-[var(--divider)]" />

        <div ref={editorWrapperRef} className="relative">
          {dropIndicatorTop !== null && (
            <div
              aria-hidden="true"
              style={{ top: `${dropIndicatorTop}px` }}
              className="pointer-events-none select-none absolute left-0 right-0 z-30 flex items-center"
            >
              <span className="h-2.5 w-2.5 -ml-1 rounded-full bg-[var(--accent-primary)] shrink-0" />
              <span className="h-0.5 flex-1 bg-[var(--accent-primary)] rounded-full" />
              <span className="h-2.5 w-2.5 -mr-1 rounded-full bg-[var(--accent-primary)] shrink-0" />
            </div>
          )}

          {rowDropIndicator && (
            <div
              aria-hidden="true"
              style={{
                top: `${rowDropIndicator.top - 1}px`,
                left: `${rowDropIndicator.left}px`,
                width: `${rowDropIndicator.width}px`,
              }}
              className="pointer-events-none select-none absolute z-30 flex items-center"
            >
              <span className="h-2 w-2 -ml-1 rounded-full bg-[var(--accent-primary)] shrink-0" />
              <span className="h-0.5 flex-1 bg-[var(--accent-primary)] rounded-full" />
              <span className="h-2 w-2 -mr-1 rounded-full bg-[var(--accent-primary)] shrink-0" />
            </div>
          )}

          {colDropIndicator && (
            <div
              aria-hidden="true"
              style={{
                top: `${colDropIndicator.top}px`,
                left: `${colDropIndicator.left - 1}px`,
                height: `${colDropIndicator.height}px`,
              }}
              className="pointer-events-none select-none absolute z-30 flex flex-col items-center"
            >
              <span className="h-2 w-2 -mt-1 rounded-full bg-[var(--accent-primary)] shrink-0" />
              <span className="w-0.5 flex-1 bg-[var(--accent-primary)] rounded-full" />
              <span className="h-2 w-2 -mb-1 rounded-full bg-[var(--accent-primary)] shrink-0" />
            </div>
          )}

          {colResizeIndicator && (
            <div
              aria-hidden="true"
              style={{
                top: `${colResizeIndicator.top}px`,
                left: `${colResizeIndicator.left - 1}px`,
                height: `${colResizeIndicator.height}px`,
              }}
              className="pointer-events-none select-none absolute z-40 flex flex-col items-center"
            >
              <span className="absolute -top-6 rounded-md bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#171717] shadow-sm whitespace-nowrap">
                {colResizeIndicator.widthPx}px
              </span>
              <span className="w-0.5 flex-1 bg-[var(--accent-primary)] rounded-full" />
            </div>
          )}

          {tableColRails.length > 0 && (
            <div aria-hidden="false" className="pointer-events-none absolute inset-0 z-20">
              {tableColRails.map((rail) => (
                <div
                  key={rail.key}
                  style={{
                    top: `${rail.top}px`,
                    left: `${rail.left}px`,
                    width: `${rail.width + 9}px`,
                    height: `${22 + rail.headerHeight}px`,
                  }}
                  className="pointer-events-none absolute overflow-hidden"
                >
                  {rail.handles.map((handle) => {
                    const isDraggingThis =
                      draggingColInfo?.key === handle.key &&
                      draggingColInfo?.tableKey === rail.key;
                    const isResizingThis =
                      resizingColKey?.key === handle.key &&
                      resizingColKey?.tableKey === rail.key;
                    const handleLeft =
                      handle.left +
                      handle.width / 2 -
                      14 +
                      (isDraggingThis ? draggingColInfo.offsetX : 0);
                    const resizeLeft = handle.left + handle.width - 9;
                    return (
                      <React.Fragment key={handle.key}>
                        {rail.canReorder && (
                          <button
                            type="button"
                            data-col-drag-handle="true"
                            contentEditable={false}
                            aria-label="Drag to reorder column"
                            title="Drag to reorder column"
                            onPointerDown={(e) => handleColDragPointerDown(e, rail, handle)}
                            style={{ left: `${handleLeft}px` }}
                            className={`note-col-drag-handle pointer-events-auto absolute top-0 flex h-[22px] w-7 items-center justify-center rounded-md transition-colors cursor-grab active:cursor-grabbing ${
                              isDraggingThis
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                                : 'text-[var(--text-secondary)]/60 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-primary)]'
                            }`}
                          >
                            <GripHorizontal className="h-3.5 w-3.5" strokeWidth={2.2} />
                          </button>
                        )}
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          aria-label="Resize column width"
                          title="Drag to resize column"
                          data-col-resize-handle="true"
                          contentEditable={false}
                          onPointerDown={(e) => handleColResizePointerDown(e, rail, handle)}
                          style={{ left: `${resizeLeft}px` }}
                          className="note-col-resize-handle group pointer-events-auto absolute top-0 bottom-0 flex w-[18px] items-start justify-center"
                        >
                          <span
                            className={`mt-1 h-3.5 w-[2px] rounded-full transition-colors ${
                              isResizingThis
                                ? 'bg-[var(--accent-primary)]'
                                : 'bg-[var(--divider)] group-hover:bg-[var(--accent-primary)]'
                            }`}
                          />
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {rowResizeIndicator && (
            <div
              aria-hidden="true"
              style={{
                top: `${rowResizeIndicator.top - 1}px`,
                left: `${rowResizeIndicator.left}px`,
                width: `${rowResizeIndicator.width}px`,
              }}
              className="pointer-events-none select-none absolute z-40 flex items-center"
            >
              <span className="absolute left-0 -top-5 rounded-md bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#171717] shadow-sm whitespace-nowrap">
                {rowResizeIndicator.heightPx}px
              </span>
              <span className="h-0.5 flex-1 bg-[var(--accent-primary)] rounded-full" />
            </div>
          )}

          {tableRowRails.length > 0 && (
            <div aria-hidden="false" className="pointer-events-none absolute inset-0 z-20">
              {tableRowRails.map((rail) => (
                <div
                  key={rail.key}
                  style={{
                    top: `${rail.top}px`,
                    left: `${rail.left}px`,
                    height: `${rail.height + 6}px`,
                  }}
                  className="pointer-events-none absolute w-[22px] overflow-hidden"
                >
                  {rail.handles.map((handle) => {
                    const isDraggingThis = draggingRowInfo?.key === handle.key;
                    const isResizingThis = resizingRowKey === handle.key;
                    const compactRow = handle.height < 44;
                    const handleTop =
                      handle.top +
                      (compactRow ? Math.max(2, handle.height / 2 - 12) : Math.min(handle.height / 2, 24) - 10) +
                      (isDraggingThis ? draggingRowInfo.offsetY : 0);
                    const resizeTop = handle.top + handle.height - 6;
                    return (
                      <React.Fragment key={handle.key}>
                        {rail.canReorder && (
                          <button
                            type="button"
                            data-row-drag-handle="true"
                            contentEditable={false}
                            aria-label="Drag to reorder row"
                            title="Drag to reorder row"
                            onPointerDown={(e) => handleRowDragPointerDown(e, handle)}
                            style={{ top: `${handleTop}px`, left: '0px' }}
                            className={`note-row-drag-handle pointer-events-auto absolute flex h-5 w-[22px] items-center justify-center rounded-md transition-colors cursor-grab active:cursor-grabbing ${
                              isDraggingThis
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                                : 'text-[var(--text-secondary)]/60 hover:bg-[var(--accent-soft)] hover:text-[var(--accent-primary)]'
                            }`}
                          >
                            <GripVertical className="h-3.5 w-3.5" strokeWidth={2.2} />
                          </button>
                        )}
                        <div
                          role="separator"
                          aria-orientation="horizontal"
                          aria-label="Resize row height"
                          title="Drag to resize row height"
                          data-row-resize-handle="true"
                          contentEditable={false}
                          onPointerDown={(e) => handleRowResizePointerDown(e, handle)}
                          style={{ top: `${resizeTop}px`, left: '0px' }}
                          className="note-row-resize-handle group pointer-events-auto absolute flex h-3 w-[22px] items-center justify-center"
                        >
                          <span
                            className={`h-[2px] w-3 rounded-full transition-colors ${
                              isResizingThis
                                ? 'bg-[var(--accent-primary)]'
                                : 'bg-[var(--divider)] group-hover:bg-[var(--accent-primary)]'
                            }`}
                          />
                        </div>
                      </React.Fragment>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            data-placeholder="Start writing..."
            onFocus={() => {
              if (blurTimeoutRef.current !== null) {
                window.clearTimeout(blurTimeoutRef.current);
                blurTimeoutRef.current = null;
              }
              setIsBodyFocused(true);
            }}
            onKeyDown={(e) => {
              const sel = window.getSelection();
              const anchorEl =
                sel?.anchorNode?.nodeType === Node.TEXT_NODE
                  ? sel.anchorNode.parentElement
                  : (sel?.anchorNode as HTMLElement | null);
              const inCodeBlock = Boolean(anchorEl?.closest('.note-code-block pre'));

              if (inCodeBlock && e.key === 'Enter') {
                e.preventDefault();
                document.execCommand('insertText', false, '\n');
                saveSelection();
                emitChange();
                return;
              }
              if (inCodeBlock && e.key === 'Tab') {
                e.preventDefault();
                document.execCommand('insertText', false, '  ');
                saveSelection();
                emitChange();
                return;
              }

              const activeCheckItem = anchorEl?.closest('.note-check-item') as HTMLElement | null;
              if (
                activeCheckItem &&
                editorRef.current?.contains(activeCheckItem) &&
                !e.ctrlKey &&
                !e.metaKey &&
                !e.altKey
              ) {
                const textSpan = activeCheckItem.querySelector(
                  '.note-check-text'
                ) as HTMLElement | null;

                if (e.key === 'Enter' && textSpan && sel && sel.rangeCount > 0) {
                  e.preventDefault();
                  const currentText = (textSpan.textContent || '').replace(/\u200B/g, '').trim();

                  if (!currentText) {
                    const p = document.createElement('p');
                    p.innerHTML = '<br>';
                    activeCheckItem.replaceWith(p);
                    const nextRange = document.createRange();
                    nextRange.setStart(p, 0);
                    nextRange.collapse(true);
                    sel.removeAllRanges();
                    sel.addRange(nextRange);
                    savedRangeRef.current = nextRange.cloneRange();
                    emitChange();
                    return;
                  }

                  const range = sel.getRangeAt(0);
                  const tailRange = document.createRange();
                  if (textSpan.contains(range.endContainer)) {
                    tailRange.setStart(range.endContainer, range.endOffset);
                    tailRange.setEnd(textSpan, textSpan.childNodes.length);
                  } else {
                    tailRange.setStart(textSpan, textSpan.childNodes.length);
                    tailRange.setEnd(textSpan, textSpan.childNodes.length);
                  }
                  const tailFragment = tailRange.extractContents();
                  if (!textSpan.textContent?.trim() && !textSpan.querySelector('br')) {
                    textSpan.innerHTML = '<br>';
                  }

                  const newItem = document.createElement('div');
                  newItem.className = 'note-check-item';
                  newItem.setAttribute('data-checked', 'false');
                  const newBox = document.createElement('span');
                  newBox.className = 'note-check-box';
                  newBox.setAttribute('role', 'checkbox');
                  newBox.setAttribute('aria-checked', 'false');
                  newBox.setAttribute('tabindex', '0');
                  const newTextSpan = document.createElement('span');
                  newTextSpan.className = 'note-check-text';
                  newTextSpan.appendChild(tailFragment);
                  if (!newTextSpan.textContent?.trim() && !newTextSpan.querySelector('br')) {
                    newTextSpan.innerHTML = '<br>';
                  }
                  newItem.appendChild(newBox);
                  newItem.appendChild(newTextSpan);

                  activeCheckItem.parentNode?.insertBefore(newItem, activeCheckItem.nextSibling);

                  const nextRange = document.createRange();
                  nextRange.setStart(newTextSpan, 0);
                  nextRange.collapse(true);
                  sel.removeAllRanges();
                  sel.addRange(nextRange);
                  savedRangeRef.current = nextRange.cloneRange();
                  emitChange();
                  return;
                }

                if (
                  e.key === 'Backspace' &&
                  textSpan &&
                  !(textSpan.textContent || '').replace(/\u200B/g, '').trim()
                ) {
                  e.preventDefault();
                  const p = document.createElement('p');
                  p.innerHTML = '<br>';
                  activeCheckItem.replaceWith(p);
                  if (sel) {
                    const nextRange = document.createRange();
                    nextRange.setStart(p, 0);
                    nextRange.collapse(true);
                    sel.removeAllRanges();
                    sel.addRange(nextRange);
                    savedRangeRef.current = nextRange.cloneRange();
                  }
                  emitChange();
                  return;
                }
              }

              const activeCell = anchorEl?.closest('td, th') as HTMLTableCellElement | null;
              if (
                activeCell &&
                editorRef.current?.contains(activeCell) &&
                e.key === 'Enter' &&
                !e.ctrlKey &&
                !e.metaKey &&
                !e.altKey
              ) {
                e.preventDefault();
                if (e.shiftKey) {
                  document.execCommand('insertLineBreak');
                  saveSelection();
                  emitChange();
                  return;
                }

                const tr = activeCell.closest('tr') as HTMLTableRowElement | null;
                const table = activeCell.closest('table') as HTMLTableElement | null;
                if (tr && table && editorRef.current.contains(table)) {
                  const colIdx = Math.max(0, Array.from(tr.children).indexOf(activeCell));
                  const allRows = getAllDirectTableRows(table);
                  const rowIdx = allRows.indexOf(tr);

                  if (rowIdx >= 0 && rowIdx < allRows.length - 1) {
                    const nextRow = allRows[rowIdx + 1];
                    const nextCell =
                      (nextRow.children[
                        Math.min(colIdx, nextRow.children.length - 1)
                      ] as HTMLTableCellElement) || null;
                    if (nextCell) {
                      focusTableCell(nextCell);
                      nextCell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                    }
                    return;
                  }

                  const colCount = tr.children.length || 1;
                  const newTr = document.createElement('tr');
                  for (let i = 0; i < colCount; i += 1) {
                    const td = document.createElement('td');
                    td.innerHTML = '<br>';
                    newTr.appendChild(td);
                  }
                  let tbody = Array.from(table.children).find(
                    (el) => el.tagName === 'TBODY'
                  ) as HTMLElement | undefined;
                  if (!tbody) {
                    tbody = document.createElement('tbody');
                    table.appendChild(tbody);
                  }
                  tbody.appendChild(newTr);
                  const targetCell =
                    (newTr.children[
                      Math.min(colIdx, newTr.children.length - 1)
                    ] as HTMLTableCellElement) || null;
                  focusTableCell(targetCell);
                  targetCell?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                  emitChange();
                  return;
                }
              }

              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
                e.preventDefault();
                if (editorRef.current) {
                  const codeTarget = anchorEl?.closest('.note-code-block pre code');
                  if (sel) {
                    const range = document.createRange();
                    range.selectNodeContents(codeTarget || editorRef.current);
                    sel.removeAllRanges();
                    sel.addRange(range);
                    savedRangeRef.current = range.cloneRange();
                  }
                }
              }
            }}
            onInput={() => {
              saveSelection();
              emitChange();
            }}
            onKeyUp={() => {
              saveSelection();
              updateToolbarState();
            }}
            onMouseUp={() => {
              saveSelection();
              updateToolbarState();
            }}
            onTouchEnd={() => {
              saveSelection();
              updateToolbarState();
            }}
            onBlur={() => {
              saveSelection();
              if (blurTimeoutRef.current !== null) {
                window.clearTimeout(blurTimeoutRef.current);
              }
              blurTimeoutRef.current = window.setTimeout(() => {
                blurTimeoutRef.current = null;
                const activeEl = document.activeElement;
                if (
                  activeEl &&
                  (editorRef.current?.contains(activeEl) || toolbarRef.current?.contains(activeEl))
                ) {
                  return;
                }
                setIsBodyFocused(false);
              }, 180);
            }}
            onPointerDown={handleEditorPointerDown}
            onClick={handleEditorClick}
            onPaste={handlePaste}
            aria-label="Note content"
            className="note-content min-h-[260px] select-text text-[var(--text-primary)] focus:outline-none"
          />
        </div>

        {/* Legacy bottom attachments fallback (if any older note has note.images) */}
        {images.length > 0 && (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 select-none">
            {images.map((src, idx) => (
              <div
                key={`${idx}_${src.slice(0, 32)}`}
                className="relative overflow-hidden rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)]"
              >
                <img
                  src={src}
                  alt={`Note attachment ${idx + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-72 object-cover"
                />
                <button
                  type="button"
                  onClick={() => handleRemoveLegacyImage(idx)}
                  aria-label="Remove image"
                  className="absolute top-2.5 right-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-[#202124]/80 text-white hover:bg-[#E45B5B] transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={2.2} />
                </button>
              </div>
            ))}
          </div>
        )}
        </div>
      </div>

      {/* ChatGPT-style Pull-up Ring -> Solid Compose Circle Overlay */}
      {onPullUpNewNote && pullUpProgress > 0.01 && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center justify-center ${
            isToolbarVisible
              ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]'
              : 'bottom-[calc(2.5rem+env(safe-area-inset-bottom))]'
          }`}
          style={{
            opacity: Math.min(1, pullUpProgress * 1.9),
            transform: `translateY(${Math.round((1 - pullUpProgress) * 18)}px)`,
          }}
        >
          <div
            className={`relative flex h-11 w-11 items-center justify-center rounded-full transition-transform duration-150 ${
              pullUpPhase === 'ready' || pullUpPhase === 'triggered'
                ? 'bg-[var(--accent-primary)] scale-105 shadow-[0_6px_20px_-4px_rgba(0,0,0,0.22)]'
                : 'scale-100'
            }`}
          >
            {pullUpPhase === 'ready' || pullUpPhase === 'triggered' ? (
              <SquarePen
                className="h-5 w-5 text-white dark:text-[#171717]"
                strokeWidth={2.2}
              />
            ) : (
              <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44">
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeOpacity="0.22"
                  strokeWidth="3.2"
                />
                <circle
                  cx="22"
                  cy="22"
                  r="18"
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeDasharray={113.1}
                  strokeDashoffset={113.1 * (1 - pullUpProgress)}
                />
              </svg>
            )}
          </div>
          <span className="mt-2 text-[13px] font-medium text-[var(--text-secondary)]">
            New note
          </span>
        </div>
      )}

      {/* Keyboard-Docked Formatting & Image Toolbar (shown only while writing/editing) */}
      {isToolbarVisible && (
        <div
          ref={toolbarRef}
          onPointerDownCapture={() => {
            if (blurTimeoutRef.current !== null) {
              window.clearTimeout(blurTimeoutRef.current);
              blurTimeoutRef.current = null;
            }
          }}
          className="shrink-0 relative z-30 select-none bg-[var(--bg-canvas)]/95 backdrop-blur-md border-t border-[var(--divider)] px-3 sm:px-6 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
        >
        {sizeSliderOpen && (
          <div className="mb-2 flex items-center gap-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] px-3.5 py-2">
            <span className="text-[11px] font-semibold text-[var(--text-secondary)] shrink-0">
              Size
            </span>

            <div
              ref={sliderTrackRef}
              role="slider"
              aria-label="Selected text font size"
              aria-valuemin={MIN_TEXT_SIZE}
              aria-valuemax={MAX_TEXT_SIZE}
              aria-valuenow={activeFontSize}
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                isSlidingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateSliderFromClientX(e.clientX, false);
              }}
              onPointerMove={(e) => {
                if (!isSlidingRef.current) return;
                e.preventDefault();
                updateSliderFromClientX(e.clientX, false);
              }}
              onPointerUp={(e) => {
                if (!isSlidingRef.current) return;
                isSlidingRef.current = false;
                updateSliderFromClientX(e.clientX, true);
              }}
              onPointerCancel={() => {
                if (!isSlidingRef.current) return;
                isSlidingRef.current = false;
                emitChange();
              }}
              className="relative flex-1 h-8 flex items-center touch-none cursor-pointer select-none"
            >
              <div className="w-full h-1.5 rounded-full bg-[var(--divider)] overflow-hidden">
                <div
                  className="h-full bg-[var(--accent-primary)] rounded-full"
                  style={{
                    width: `${((activeFontSize - MIN_TEXT_SIZE) / (MAX_TEXT_SIZE - MIN_TEXT_SIZE)) * 100}%`,
                  }}
                />
              </div>
              <div
                style={{
                  left: `${((activeFontSize - MIN_TEXT_SIZE) / (MAX_TEXT_SIZE - MIN_TEXT_SIZE)) * 100}%`,
                }}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-[var(--accent-primary)] border-2 border-white dark:border-[#171717] shadow-sm pointer-events-none"
              />
            </div>

            <span className="min-w-[38px] text-right text-xs font-semibold tabular-nums text-[var(--text-primary)] shrink-0">
              {activeFontSize}px
            </span>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={closeSizeSlider}
              aria-label="Done resizing"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] hover:opacity-85 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
            </button>
          </div>
        )}

        {colorBarOpen && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] px-3 py-2">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)] shrink-0">
                Color
              </span>
              {NOTE_TEXT_COLORS.map((c) => {
                const active = activeTextColor === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleApplyTextColor(c.id);
                    }}
                    aria-label={`${c.label} text color`}
                    title={c.label}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-transform active:scale-95 cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/30'
                        : 'border-[var(--divider)]'
                    }`}
                  >
                    {c.swatch ? (
                      <span
                        className="h-4.5 w-4.5 rounded-full"
                        style={{ backgroundColor: c.swatch }}
                      />
                    ) : (
                      <span className="h-4.5 w-4.5 rounded-full border border-[var(--text-secondary)]/60 bg-[var(--text-primary)]/15 flex items-center justify-center text-[9px] font-bold text-[var(--text-primary)]">
                        A
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={closeColorBar}
              aria-label="Done coloring"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)] hover:opacity-85 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
            </button>
          </div>
        )}

        {translateOpen && (
          <div className="mb-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                <Languages className="h-4 w-4 text-[var(--accent-primary)] shrink-0" strokeWidth={2} />
                <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                  Translate: “{translateSourceText}”
                </span>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={closeTranslateBar}
                aria-label="Close translate"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {TRANSLATE_LANGUAGES.map((lang) => {
                const busy = translatingLang === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    disabled={Boolean(translatingLang)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleRunTranslate(lang.code, lang.label)}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]/70 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {busy && <Loader2 className="h-3 w-3 animate-spin text-[var(--accent-primary)]" />}
                    <span>{lang.nativeLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeLinkInfo && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] px-2.5 py-1.5 shadow-sm">
            <span className="min-w-0 flex-1 truncate pl-1 text-xs font-medium text-[var(--accent-primary)]">
              {activeLinkInfo.href.replace(/^https?:\/\//i, '')}
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={handleOpenActiveLink}
                aria-label="Open link"
                title="Open"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleCopyActiveLink();
                }}
                aria-label="Copy link"
                title="Copy"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={handleEditActiveLink}
                aria-label="Edit link"
                title="Edit"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={handleRemoveActiveLink}
                aria-label="Remove link"
                title="Remove"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#E45B5B] hover:bg-[#E45B5B]/10 cursor-pointer"
              >
                <Unlink className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
              <button
                type="button"
                onClick={closeActiveLinkBar}
                aria-label="Close link bar"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}

        {isListening && (
          <div className="mb-2 flex items-center justify-between gap-2.5 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent-primary)]/25 px-3 py-2 text-xs">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <span className="flex h-5 items-center gap-[3px] shrink-0" aria-hidden="true">
                <span className="voice-wave-bar h-3.5 w-[3px] rounded-full bg-[var(--accent-primary)]" />
                <span className="voice-wave-bar h-4 w-[3px] rounded-full bg-[var(--accent-primary)]" />
                <span className="voice-wave-bar h-3 w-[3px] rounded-full bg-[var(--accent-primary)]" />
              </span>
              <span className="min-w-0 truncate font-medium text-[var(--text-primary)]">
                {interimTranscript
                  ? interimTranscript
                  : `Listening (${speechLang === 'bn-BD' ? 'বাংলা' : 'English'})…`}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center rounded-full bg-[var(--bg-card)] border border-[var(--divider)] p-0.5">
                <button
                  type="button"
                  onClick={() => handleSwitchVoiceLanguage('bn-BD')}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    speechLang === 'bn-BD'
                      ? 'bg-[var(--accent-primary)] text-white dark:text-[#171717]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  বাংলা
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchVoiceLanguage('en-US')}
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    speechLang === 'en-US'
                      ? 'bg-[var(--accent-primary)] text-white dark:text-[#171717]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  EN
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleToggleVoice()}
                className="rounded-full bg-[#E45B5B]/15 px-2.5 py-1 text-[11px] font-semibold text-[#E45B5B] hover:bg-[#E45B5B]/25 transition-colors cursor-pointer"
              >
                Stop
              </button>
            </div>
          </div>
        )}

        {activeTableContext && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] px-2.5 py-1.5">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0">
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleTableAddRow();
                }}
                aria-label="Add row"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-primary)] transition-colors shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>Row</span>
              </button>

              <button
                type="button"
                disabled={activeTableContext.isHeaderRow || activeTableContext.rowCount <= 1}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleTableDeleteRow();
                }}
                aria-label="Delete row"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[#E45B5B]/12 hover:text-[#E45B5B] disabled:opacity-35 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>Row</span>
              </button>

              <div className="mx-0.5 h-4 w-px bg-[var(--divider)] shrink-0" />

              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleTableAddColumn();
                }}
                aria-label="Add column"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-primary)] transition-colors shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>Col</span>
              </button>

              <button
                type="button"
                disabled={activeTableContext.colCount <= 1}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleTableDeleteColumn();
                }}
                aria-label="Delete column"
                className="inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-[var(--bg-subtle)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[#E45B5B]/12 hover:text-[#E45B5B] disabled:opacity-35 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={2.2} />
                <span>Col</span>
              </button>
            </div>

            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleTableDeleteWhole();
              }}
              aria-label="Delete table"
              title="Delete table"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E45B5B]/10 text-[#E45B5B] hover:bg-[#E45B5B]/20 transition-colors cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-1">
          {(() => {
            const isFreeTool = (id: TextToolId) =>
              isToolEnabled(id) && selectedTextTools.includes(id);

            const group1Visible =
              isFreeTool('bold') ||
              isFreeTool('italic') ||
              isFreeTool('underline') ||
              isFreeTool('strikethrough') ||
              isFreeTool('highlight') ||
              isFreeTool('text_color') ||
              isFreeTool('bullet_list') ||
              isFreeTool('numbered_list') ||
              isFreeTool('quote') ||
              isFreeTool('checklist');
            const group2Visible = isFreeTool('text_size');
            const group3Visible =
              isFreeTool('simple_table') ||
              isFreeTool('insert_link') ||
              isFreeTool('divider') ||
              isFreeTool('code_block') ||
              isFreeTool('quick_sketch');
            const group4Visible =
              isFreeTool('add_image') ||
              isFreeTool('take_photo') ||
              isFreeTool('ocr_scan') ||
              isFreeTool('voice_typing') ||
              isFreeTool('translate') ||
              isFreeTool('ai_enhance');


            const renderToolIcon = (id: TextToolId, inMenu = false) => {
              const cls = inMenu ? 'h-4 w-4 text-[var(--text-secondary)] shrink-0' : 'h-4 w-4';
              switch (id) {
                case 'bold':
                  return <Bold className={cls} strokeWidth={2.2} />;
                case 'italic':
                  return <Italic className={cls} strokeWidth={2} />;
                case 'underline':
                  return <Underline className={cls} strokeWidth={2} />;
                case 'strikethrough':
                  return <Strikethrough className={cls} strokeWidth={2} />;
                case 'highlight':
                  return <Highlighter className={cls} strokeWidth={2} />;
                case 'text_color':
                  return <Palette className={cls} strokeWidth={2} />;
                case 'bullet_list':
                  return <List className={cls} strokeWidth={2} />;
                case 'text_size':
                  return <Heading2 className={cls} strokeWidth={2} />;
                case 'simple_table':
                  return <Table2 className={cls} strokeWidth={2} />;
                case 'insert_link':
                  return <Link2 className={cls} strokeWidth={2} />;
                case 'divider':
                  return <Minus className={cls} strokeWidth={2} />;
                case 'code_block':
                  return <Code2 className={cls} strokeWidth={2} />;
                case 'quick_sketch':
                  return <PenTool className={cls} strokeWidth={2} />;
                case 'add_image':
                  return <ImagePlus className={cls} strokeWidth={2} />;
                case 'take_photo':
                  return <Camera className={cls} strokeWidth={2} />;
                case 'ocr_scan':
                  return <ScanText className={cls} strokeWidth={2} />;
                case 'ai_enhance':
                  return <Sparkles className={inMenu ? 'h-4 w-4 text-[var(--accent-primary)] shrink-0' : 'h-4 w-4'} strokeWidth={2} />;
                case 'voice_typing':
                  return isListening ? (
                    <MicOff className="h-4 w-4 text-[#E45B5B] shrink-0" strokeWidth={2} />
                  ) : (
                    <Mic className={cls} strokeWidth={2} />
                  );
                case 'translate':
                  return <Languages className={cls} strokeWidth={2} />;
                case 'quote':
                  return <Quote className={cls} strokeWidth={1.85} />;
                case 'numbered_list':
                  return <ListOrdered className={cls} strokeWidth={1.85} />;
                case 'checklist':
                  return <CheckSquare className={cls} strokeWidth={1.85} />;
              }
            };

            const triggerMenuTool = (meta: TextToolMeta) => {
              setInsertMenuOpen(false);
              runToolAction(meta.id, meta.label, () => {
                switch (meta.id) {
                  case 'bold':
                    restoreSavedRange();
                    handleFormat('bold');
                    break;
                  case 'italic':
                    restoreSavedRange();
                    handleFormat('italic');
                    break;
                  case 'underline':
                    restoreSavedRange();
                    handleFormat('underline');
                    break;
                  case 'strikethrough':
                    restoreSavedRange();
                    handleFormat('strikeThrough');
                    break;
                  case 'highlight':
                    restoreSavedRange();
                    handleToggleHighlight();
                    break;
                  case 'text_color':
                    handleOpenColorBar();
                    break;
                  case 'bullet_list':
                    restoreSavedRange();
                    handleFormat('insertUnorderedList');
                    break;
                  case 'text_size':
                    handleOpenTextSizeSlider();
                    break;
                  case 'simple_table':
                    handleOpenTableModal();
                    break;
                  case 'insert_link':
                    handleOpenLinkModal();
                    break;
                  case 'divider':
                    handleInsertDivider();
                    break;
                  case 'code_block':
                    handleInsertCodeBlock();
                    break;
                  case 'quick_sketch':
                    handleOpenSketch();
                    break;
                  case 'add_image':
                    handleImageTrigger('gallery');
                    break;
                  case 'take_photo':
                    handleImageTrigger('camera');
                    break;
                  case 'ocr_scan':
                    handleOpenOcrScanner();
                    break;
                  case 'ai_enhance':
                    handleOpenAiEnhance();
                    break;
                  case 'voice_typing':
                    void handleToggleVoice();
                    break;
                  case 'translate':
                    handleOpenTranslateBar();
                    break;
                  case 'quote':
                    restoreSavedRange();
                    handleToggleBlockquote();
                    break;
                  case 'numbered_list':
                    restoreSavedRange();
                    handleFormat('insertOrderedList');
                    break;
                  case 'checklist':
                    restoreSavedRange();
                    handleInsertChecklist();
                    break;
                }
              });
            };

            return (
              <>
                <div className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar min-w-0">
                  {isFreeTool('bold') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runToolAction('bold', 'Bold formatting', () => handleFormat('bold'));
                      }}
                      aria-label="Bold"
                      title="Bold"
                      className={toolbarBtnClass(activeFormats.bold)}
                    >
                      <Bold className="h-4 w-4" strokeWidth={2.2} />
                    </button>
                  )}

                  {isFreeTool('italic') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runToolAction('italic', 'Italic formatting', () => handleFormat('italic'));
                      }}
                      aria-label="Italic"
                      title="Italic"
                      className={toolbarBtnClass(activeFormats.italic)}
                    >
                      <Italic className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('underline') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runToolAction('underline', 'Underline formatting', () =>
                          handleFormat('underline')
                        );
                      }}
                      aria-label="Underline"
                      title="Underline"
                      className={toolbarBtnClass(activeFormats.underline)}
                    >
                      <Underline className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('strikethrough') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runToolAction('strikethrough', 'Strikethrough formatting', () =>
                          handleFormat('strikeThrough')
                        );
                      }}
                      aria-label="Strikethrough"
                      title="Strikethrough"
                      className={toolbarBtnClass(activeFormats.strikeThrough)}
                    >
                      <Strikethrough className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('highlight') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runToolAction('highlight', 'Text highlight', handleToggleHighlight);
                      }}
                      aria-label="Highlight text"
                      title="Highlight"
                      className={toolbarBtnClass(activeFormats.highlight)}
                    >
                      <Highlighter className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('text_color') && (
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        runToolAction('text_color', 'Text color', handleOpenColorBar);
                      }}
                      aria-label="Text color"
                      title="Text color"
                      className={toolbarBtnClass(colorBarOpen)}
                    >
                      <Palette className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('bullet_list') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runToolAction('bullet_list', 'Bullet lists', () =>
                          handleFormat('insertUnorderedList')
                        );
                      }}
                      aria-label="Bullet list"
                      title="Bullet list"
                      className={toolbarBtnClass(activeFormats.unorderedList)}
                    >
                      <List className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('numbered_list') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runToolAction('numbered_list', 'Numbered lists', () =>
                          handleFormat('insertOrderedList')
                        );
                      }}
                      aria-label="Numbered list"
                      title="Numbered List"
                      className={toolbarBtnClass(activeFormats.orderedList)}
                    >
                      <ListOrdered className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('quote') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runToolAction('quote', 'Quote blocks', handleToggleBlockquote);
                      }}
                      aria-label="Quote"
                      title="Quote"
                      className={toolbarBtnClass(false)}
                    >
                      <Quote className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('checklist') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        runToolAction('checklist', 'Interactive checklists', handleInsertChecklist);
                      }}
                      aria-label="Checklist"
                      title="Checklist"
                      className={toolbarBtnClass(false)}
                    >
                      <CheckSquare className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {group1Visible && (group2Visible || group3Visible || group4Visible) && (
                    <div className="mx-1 h-4 w-px bg-[var(--divider)] shrink-0" />
                  )}

                  {isFreeTool('text_size') && (
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        runToolAction('text_size', 'Text resizing', handleOpenTextSizeSlider);
                      }}
                      aria-label="Resize selected text"
                      title="Resize selected text"
                      className={toolbarBtnClass(sizeSliderOpen)}
                    >
                      <Heading2 className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {group2Visible && (group3Visible || group4Visible) && (
                    <div className="mx-1 h-4 w-px bg-[var(--divider)] shrink-0" />
                  )}

                  {isFreeTool('simple_table') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveSelection();
                      }}
                      onTouchStart={() => saveSelection()}
                      onClick={() =>
                        runToolAction('simple_table', 'Simple tables', handleOpenTableModal)
                      }
                      aria-label="Simple Table"
                      title="Simple Table"
                      className={toolbarBtnClass(tableModalOpen)}
                    >
                      <Table2 className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('insert_link') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveSelection();
                      }}
                      onTouchStart={() => saveSelection()}
                      onClick={() =>
                        runToolAction('insert_link', 'Link insertion', handleOpenLinkModal)
                      }
                      aria-label="Insert Link"
                      title="Insert Link"
                      className={toolbarBtnClass(linkModalOpen)}
                    >
                      <Link2 className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('divider') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveSelection();
                        runToolAction('divider', 'Divider lines', handleInsertDivider);
                      }}
                      aria-label="Divider Line"
                      title="Divider Line"
                      className={toolbarBtnClass(false)}
                    >
                      <Minus className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('code_block') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveSelection();
                        runToolAction('code_block', 'Code blocks', handleInsertCodeBlock);
                      }}
                      aria-label="Code Block"
                      title="Code Block"
                      className={toolbarBtnClass(false)}
                    >
                      <Code2 className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('quick_sketch') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveSelection();
                      }}
                      onTouchStart={() => saveSelection()}
                      onClick={() =>
                        runToolAction('quick_sketch', 'Quick Sketch', handleOpenSketch)
                      }
                      aria-label="Quick Sketch"
                      title="Quick Sketch"
                      className={toolbarBtnClass(sketchOpen)}
                    >
                      <PenTool className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {group3Visible && group4Visible && (
                    <div className="mx-1 h-4 w-px bg-[var(--divider)] shrink-0" />
                  )}

                  {isFreeTool('add_image') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveSelection();
                      }}
                      onTouchStart={() => saveSelection()}
                      onClick={() =>
                        runToolAction('add_image', 'Gallery images', () =>
                          handleImageTrigger('gallery')
                        )
                      }
                      aria-label="Add image"
                      title="Add image at cursor"
                      className={toolbarBtnClass(false)}
                    >
                      <ImagePlus className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('take_photo') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveSelection();
                      }}
                      onTouchStart={() => saveSelection()}
                      onClick={() =>
                        runToolAction('take_photo', 'Camera photos', () =>
                          handleImageTrigger('camera')
                        )
                      }
                      aria-label="Take photo"
                      title="Take photo at cursor"
                      className={toolbarBtnClass(false)}
                    >
                      <Camera className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('ocr_scan') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveSelection();
                      }}
                      onTouchStart={() => saveSelection()}
                      onClick={() =>
                        runToolAction('ocr_scan', 'Image to Text (OCR)', handleOpenOcrScanner)
                      }
                      aria-label="Scan Text (OCR)"
                      title="Scan Text (OCR)"
                      className={toolbarBtnClass(ocrSheetOpen)}
                    >
                      <ScanText className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('voice_typing') && (
                    <>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          saveSelection();
                        }}
                        onTouchStart={() => saveSelection()}
                        onClick={() =>
                          runToolAction('voice_typing', 'Voice typing', () => handleToggleVoice())
                        }
                        aria-label={isListening ? 'Stop voice typing' : 'Voice typing'}
                        title={
                          isListening
                            ? 'Stop listening'
                            : `Voice typing (${speechLang === 'bn-BD' ? 'বাংলা' : 'EN'})`
                        }
                        className={toolbarBtnClass(isListening)}
                      >
                        {isListening ? (
                          <MicOff className="h-4 w-4 text-[#E45B5B]" strokeWidth={2} />
                        ) : (
                          <Mic className="h-4 w-4" strokeWidth={2} />
                        )}
                      </button>

                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          handleSwitchVoiceLanguage(speechLang === 'bn-BD' ? 'en-US' : 'bn-BD')
                        }
                        aria-label="Switch voice language"
                        title="Switch voice language"
                        className="h-9 px-2 rounded-xl flex items-center justify-center text-[11px] font-semibold text-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
                      >
                        {speechLang === 'bn-BD' ? 'বাংলা' : 'EN'}
                      </button>
                    </>
                  )}

                  {isFreeTool('translate') && (
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        runToolAction('translate', 'Text translation', handleOpenTranslateBar);
                      }}
                      aria-label="Translate selected text"
                      title="Translate selected text"
                      className={toolbarBtnClass(translateOpen)}
                    >
                      <Languages className="h-4 w-4" strokeWidth={2} />
                    </button>
                  )}

                  {isFreeTool('ai_enhance') && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        saveSelection();
                      }}
                      onTouchStart={() => saveSelection()}
                      onClick={() =>
                        runToolAction('ai_enhance', 'AI Enhance', handleOpenAiEnhance)
                      }
                      aria-label="AI Enhance"
                      title="AI Enhance"
                      className={toolbarBtnClass(aiEnhanceOpen)}
                    >
                      <Sparkles className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={2} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleUndo();
                    }}
                    disabled={!canUndo}
                    aria-label="Undo"
                    title="Undo"
                    className={toolbarBtnClass(false, !canUndo)}
                  >
                    <Undo2 className="h-4 w-4" strokeWidth={2} />
                  </button>

                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleRedo();
                    }}
                    disabled={!canRedo}
                    aria-label="Redo"
                    title="Redo"
                    className={toolbarBtnClass(false, !canRedo)}
                  >
                    <Redo2 className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
              </>
            );
          })()}
        </div>
        </div>
      )}

      {/* Floating thumbnail ghost while dragging an inline image */}
      {dragGhost && (
        <div
          aria-hidden="true"
          style={{
            left: `${dragGhost.x}px`,
            top: `${dragGhost.y}px`,
            transform: 'translate(-50%, -65%)',
          }}
          className="pointer-events-none fixed z-50 h-20 w-28 overflow-hidden rounded-xl border-2 border-[var(--accent-primary)] bg-[var(--bg-card)] opacity-90"
        >
          <img
            src={dragGhost.src}
            alt=""
            className="h-full w-full object-cover"
          />
        </div>
      )}

      {/* Insert Table Modal */}
      {tableModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setTableModalOpen(false)}
        >
          <form
            onSubmit={handleConfirmTable}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--divider)] p-6 space-y-3"
          >
            <h3 className="text-lg font-bold text-[var(--text-primary)]">Simple Table</h3>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                autoFocus
                value={tableColsInput}
                onChange={(e) => setTableColsInput(e.target.value)}
                placeholder="Columns"
                aria-label="Columns"
                className="w-full min-h-[44px] rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={tableRowsInput}
                onChange={(e) => setTableRowsInput(e.target.value)}
                placeholder="Rows"
                aria-label="Rows"
                className="w-full min-h-[44px] rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
            <div className="pt-2 flex gap-2.5">
              <button
                type="button"
                onClick={() => setTableModalOpen(false)}
                className="flex-1 min-h-[44px] rounded-full bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={
                  !(parseInt(tableColsInput, 10) >= 1) ||
                  !(parseInt(tableRowsInput, 10) >= 1)
                }
                className="flex-1 min-h-[44px] rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] disabled:opacity-40 cursor-pointer"
              >
                Insert
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Insert / Edit Link Modal */}
      {linkModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 px-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            setLinkModalOpen(false);
            setEditingLink(false);
          }}
        >
          <form
            onSubmit={handleConfirmLink}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--divider)] p-6 space-y-3"
          >
            <h3 className="text-lg font-bold text-[var(--text-primary)]">
              {editingLink ? 'Edit Link' : 'Insert Link'}
            </h3>
            <input
              type="text"
              autoFocus
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="Paste URL (https://...)"
              aria-label="Link URL"
              className="w-full min-h-[44px] rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            <input
              type="text"
              value={linkText}
              onChange={(e) => setLinkText(e.target.value)}
              placeholder="Display text (optional)"
              aria-label="Link text"
              className="w-full min-h-[44px] rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            <div className="pt-2 flex gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setLinkModalOpen(false);
                  setEditingLink(false);
                }}
                className="flex-1 min-h-[44px] rounded-full bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!linkUrl.trim()}
                className="flex-1 min-h-[44px] rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] disabled:opacity-40 cursor-pointer"
              >
                {editingLink ? 'Save' : 'Insert'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Sketch Modal */}
      <SketchModal
        open={sketchOpen}
        onInsert={(dataUrl) => insertImageBlocksAtSavedRange([dataUrl])}
        onClose={() => setSketchOpen(false)}
      />

      {/* Image-to-Text (OCR) Sheet */}
      {ocrSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!ocrScanning) setOcrSheetOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--bg-card)] border border-[var(--divider)] p-6 space-y-4"
          >
            <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-[var(--divider)] sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--text-primary)]">
                Scan Text (OCR)
              </h3>
              {!ocrScanning && (
                <button
                  type="button"
                  onClick={() => setOcrSheetOpen(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {ocrScanning ? (
              <div className="py-6 flex flex-col items-center text-center gap-3">
                <Loader2 className="h-7 w-7 animate-spin text-[var(--accent-primary)]" />
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  Scanning text from image...
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => ocrCameraInputRef.current?.click()}
                  className="flex w-full min-h-[46px] items-center justify-center gap-2.5 rounded-xl bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
                >
                  <Camera className="h-4 w-4" strokeWidth={2} />
                  <span>Take Photo (Camera)</span>
                </button>

                <button
                  type="button"
                  onClick={() => ocrGalleryInputRef.current?.click()}
                  className="flex w-full min-h-[46px] items-center justify-center gap-2.5 rounded-xl bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" strokeWidth={2} />
                  <span>Choose from Gallery</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      {/* AI Enhance Sheet */}
      {aiEnhanceOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!aiEnhancing) setAiEnhanceOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[var(--bg-card)] border border-[var(--divider)] p-5 sm:p-6 space-y-4 max-h-[88dvh] flex flex-col"
          >
            <div className="mx-auto mb-0.5 h-1 w-10 rounded-full bg-[var(--divider)] sm:hidden shrink-0" />

            <div className="flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <Sparkles className="h-4.5 w-4.5" strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--text-primary)] leading-tight">
                    AI Enhance
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                    {aiEnhancing
                      ? 'Scanning your page…'
                      : aiEnhanceResult
                      ? getAiModeLabel(aiEnhanceResult.detectedType)
                      : 'Organize writing & calculations'}
                  </p>
                </div>
              </div>

              {!aiEnhancing && (
                <button
                  type="button"
                  onClick={() => setAiEnhanceOpen(false)}
                  aria-label="Close"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {aiEnhancing ? (
              <div className="py-10 flex flex-col items-center text-center gap-3">
                <Loader2 className="h-7 w-7 animate-spin text-[var(--accent-primary)]" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Scanning & organizing your note…
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] max-w-xs">
                    Keeping your own style, language, and details intact.
                  </p>
                </div>
              </div>
            ) : aiEnhanceError ? (
              <div className="py-4 space-y-4">
                <p className="rounded-2xl bg-[#E45B5B]/10 border border-[#E45B5B]/25 px-4 py-3 text-sm text-[#E45B5B]">
                  {aiEnhanceError}
                </p>
                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAiEnhanceOpen(false)}
                    className="flex-1 min-h-[44px] rounded-full bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => void runAiEnhance()}
                    className="flex-1 min-h-[44px] rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
                  >
                    Try Again
                  </button>
                </div>
              </div>
            ) : aiEnhanceResult ? (
              <>
                {aiEnhanceResult.summary && (
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed shrink-0">
                    {aiEnhanceResult.summary}
                  </p>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-[var(--bg-canvas)] border border-[var(--divider)] p-4">
                  <div
                    ref={aiPreviewRef}
                    className="note-content note-readonly text-[var(--text-primary)]"
                  />
                </div>

                {!title.trim() && aiEnhanceResult.suggestedTitle && (
                  <label className="flex items-center gap-2.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 py-2.5 text-xs text-[var(--text-primary)] cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={applySuggestedTitle}
                      onChange={(e) => setApplySuggestedTitle(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent-primary)] rounded cursor-pointer"
                    />
                    <span className="min-w-0 truncate">
                      Add title: <strong className="font-semibold">{aiEnhanceResult.suggestedTitle}</strong>
                    </span>
                  </label>
                )}

                <div className="pt-1 flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void runAiEnhance()}
                    aria-label="Re-run AI Enhance"
                    title="Re-run"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:opacity-85 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiEnhanceOpen(false)}
                    className="flex-1 min-h-[44px] rounded-full bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyAiEnhance}
                    className="flex-1 min-h-[44px] rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
                  >
                    Apply
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
