import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ChevronLeft,
  Copy,
  Edit3,
  FileDown,
  FileText,
  FolderInput,
  Loader2,
  Lock,
  MoreHorizontal,
  Pin,
  Search,
  Share2,
  Star,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { ConfirmDialog, FolderPickerDialog, InfoSheetDialog } from '../components/ConfirmDialog';
import { LockMethodDialog } from '../components/LockMethodDialog';
import { NavigationShell } from '../components/NavigationShell';
import { PinDialog } from '../components/PinDialog';
import { APP_CONFIG } from '../config/appConfig';
import { useBackHandler, useNotes } from '../context/NotesContext';
import { EditorCursorTarget } from '../types/notes';
import { exportSingleNoteAsPdf, exportSingleNoteAsText } from '../utils/exportNotesZip';
import { verifyBiometricIdentity } from '../utils/biometricHelper';
import {
  extractNoteImages,
  getCaretRangeFromPoint,
  getCharOffsetInRootFromRange,
  sanitizeNoteThemeHtml,
  stripHtmlToText,
  toggleChecklistItemInHtml,
} from '../utils/noteHelpers';

function highlightSearchMatches(html: string, query: string): { html: string; count: number } {
  const q = query.trim();
  if (!q || typeof window === 'undefined') return { html, count: 0 };

  const container = document.createElement('div');
  container.innerHTML = html;

  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, 'gi');
  let count = 0;

  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
  const textNodes: Text[] = [];
  let current: Node | null = walker.nextNode();
  while (current) {
    const parentEl = current.parentElement;
    if (
      parentEl &&
      !parentEl.closest('.note-image-controls, .note-code-header') &&
      current.nodeValue &&
      regex.test(current.nodeValue)
    ) {
      textNodes.push(current as Text);
    }
    regex.lastIndex = 0;
    current = walker.nextNode();
  }

  textNodes.forEach((node) => {
    const val = node.nodeValue || '';
    regex.lastIndex = 0;
    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    let match: RegExpExecArray | null = regex.exec(val);
    while (match) {
      if (match.index > lastIdx) {
        frag.appendChild(document.createTextNode(val.slice(lastIdx, match.index)));
      }
      const mark = document.createElement('mark');
      mark.className = 'find-match';
      mark.textContent = match[0];
      frag.appendChild(mark);
      count += 1;
      lastIdx = match.index + match[0].length;
      match = regex.exec(val);
    }
    if (lastIdx < val.length) {
      frag.appendChild(document.createTextNode(val.slice(lastIdx)));
    }
    node.parentNode?.replaceChild(frag, node);
  });

  return { html: container.innerHTML, count };
}

export function NoteDetailsScreen() {
  const {
    activeNoteId,
    getNoteById,
    getFolderById,
    folders,
    updateNote,
    togglePinNote,
    toggleFavoriteNote,
    toggleLockNote,
    notePin,
    setNotePin,
    noteLockMethod,
    enableFingerprintLock,
    unlockedNoteIds,
    lockNoteSession,
    biometryLabel,
    canUseNoteLock,
    requestUpgrade,
    moveNoteToFolder,
    archiveNote,
    deleteNote,
    account,
    goBack,
    navigate,
    showToast,
  } = useNotes();

  const note = activeNoteId ? getNoteById(activeNoteId) : undefined;
  const isGuest = account.isGuest !== false;
  const [menuOpen, setMenuOpen] = useState(false);
  const [folderPickerOpen, setFolderPickerOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingText, setExportingText] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [pinCreateOpen, setPinCreateOpen] = useState(false);
  const [lockMethodOpen, setLockMethodOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [isBodySelecting, setIsBodySelecting] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  useBackHandler(menuOpen, () => setMenuOpen(false));
  useBackHandler(findOpen, () => {
    setFindOpen(false);
    setFindQuery('');
  });
  useBackHandler(Boolean(lightboxSrc), () => setLightboxSrc(null));

  const highlightedResult = useMemo(() => {
    const cleanHtml = sanitizeNoteThemeHtml(note?.content || '');
    if (!note || !findOpen || !findQuery.trim()) {
      return { html: cleanHtml, count: 0 };
    }
    return highlightSearchMatches(cleanHtml, findQuery);
  }, [findOpen, findQuery, note]);

  useEffect(() => {
    const handleSelectionChange = () => {
      const body = bodyRef.current;
      if (!body) return;
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) {
        setIsBodySelecting(false);
        return;
      }
      const anchor = sel.anchorNode;
      if (anchor && body.contains(anchor)) {
        setIsBodySelecting(true);
      } else if (sel.isCollapsed) {
        setIsBodySelecting(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'a') return;
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      const body = bodyRef.current;
      if (!body) return;
      e.preventDefault();
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(body);
        sel.removeAllRanges();
        sel.addRange(range);
        setIsBodySelecting(true);
      }
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [menuOpen]);

  const isLockConfigured =
    noteLockMethod === 'fingerprint' || (noteLockMethod === 'pin' && Boolean(notePin));
  const requiresUnlock = Boolean(
    note?.isLocked && isLockConfigured && !unlockedNoteIds.includes(note.id)
  );

  useEffect(() => {
    if (note && requiresUnlock) {
      navigate('home', { replace: true });
    }
  }, [navigate, note, requiresUnlock]);

  if (!note) {
    return (
      <NavigationShell showMobileTabs={false}>
        <div className="p-8 text-center">
          <p className="text-sm text-[var(--text-secondary)]">Note not found.</p>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="mt-4 min-h-[44px] rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
          >
            Back to Notes
          </button>
        </div>
      </NavigationShell>
    );
  }

  if (requiresUnlock) {
    return null;
  }

  const folder = getFolderById(note.folderId);
  const legacyImages = note.images ?? [];

  const handleContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const copyCodeBtn = target.closest('[data-action="copy-code"]') as HTMLElement | null;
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

    const box = target.closest('.note-check-box');
    if (box) {
      const container = e.currentTarget;
      const boxes = Array.from(container.querySelectorAll('.note-check-box'));
      const index = boxes.indexOf(box);
      if (index !== -1) {
        const updatedHtml = toggleChecklistItemInHtml(note.content, index);
        updateNote(note.id, { content: updatedHtml });
      }
      return;
    }

    const clickedImg = target.closest('.note-image-block img') as HTMLImageElement | null;
    if (clickedImg && clickedImg.src) {
      setLightboxSrc(clickedImg.src);
    }
  };

  const handleToggleLock = () => {
    setMenuOpen(false);
    if (!canUseNoteLock) {
      requestUpgrade(`Secure Note Lock is a ${APP_CONFIG.premiumName} feature.`);
      return;
    }
    if (note.isLocked) {
      toggleLockNote(note.id);
      return;
    }
    if (!isLockConfigured) {
      setLockMethodOpen(true);
      return;
    }
    toggleLockNote(note.id);
  };

  const handleSelectFingerprintSetup = async () => {
    if (biometricBusy) return;
    setBiometricBusy(true);
    try {
      const res = await verifyBiometricIdentity({
        title: `Enable ${biometryLabel} Lock`,
        subtitle: 'Confirm your identity',
        reason: `Verify ${biometryLabel.toLowerCase()} to lock notes on this device`,
      });
      if (res.verified) {
        enableFingerprintLock();
        toggleLockNote(note.id);
        setLockMethodOpen(false);
      } else if (!res.cancelled && res.errorMessage) {
        showToast(res.errorMessage, 'danger');
      }
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleCopyNote = async () => {
    const plain = `${note.title || 'Untitled Note'}\n\n${stripHtmlToText(note.content)}`;
    try {
      await navigator.clipboard.writeText(plain);
      showToast('Copied to clipboard');
      setShareOpen(false);
    } catch {
      showToast('Copy unavailable in this browser');
    }
  };

  const handleExportSinglePdf = async () => {
    if (exportingPdf || exportingText) return;
    setExportError(null);
    setExportingPdf(true);
    try {
      const result = await exportSingleNoteAsPdf(note, folder?.name || 'Notes', {
        destination: isGuest ? 'device' : 'drive',
      });
      setShareOpen(false);
      if (result.mode === 'drive') {
        showToast(`Saved ${result.fileName} to Google Drive`);
      } else if (result.mode === 'saved') {
        showToast(`Saved ${result.fileName} to Documents/Note`);
      } else if (result.mode === 'shared') {
        showToast(`Ready to save ${result.fileName}`);
      } else {
        showToast(`Downloaded ${result.fileName}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not export PDF';
      setExportError(msg);
      showToast(msg, 'danger');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportSingleText = async () => {
    if (exportingText || exportingPdf) return;
    setExportError(null);
    setExportingText(true);
    try {
      const result = await exportSingleNoteAsText(note, folder?.name || 'Notes', {
        destination: isGuest ? 'device' : 'drive',
      });
      setShareOpen(false);
      if (result.mode === 'drive') {
        showToast(`Saved ${result.fileName} to Google Drive`);
      } else if (result.mode === 'saved') {
        showToast(`Saved ${result.fileName} to Documents/Note`);
      } else if (result.mode === 'shared') {
        showToast(`Ready to save ${result.fileName}`);
      } else {
        showToast(`Downloaded ${result.fileName}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not export text file';
      setExportError(msg);
      showToast(msg, 'danger');
    } finally {
      setExportingText(false);
    }
  };

  return (
    <NavigationShell showMobileTabs={false}>
      <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)]">
        {/* Header */}
        <header className="sticky top-0 z-30 select-none flex h-[57px] items-center justify-between ios-glass-header border-b border-[var(--divider)] px-2 sm:px-6">
          <button
            type="button"
            onClick={goBack}
            aria-label="Back"
            className="min-h-[44px] min-w-[40px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2} />
          </button>

          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            {note.isLocked && (
              <button
                type="button"
                onClick={() => {
                  lockNoteSession(note.id);
                  showToast('Note locked');
                  navigate('home', { replace: true });
                }}
                aria-label="Lock note now"
                title="Lock note now"
                className="min-h-[44px] min-w-[38px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <Lock className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </button>
            )}

            <button
              type="button"
              onClick={() => togglePinNote(note.id)}
              aria-label={note.isPinned ? 'Unpin note' : 'Pin note'}
              title={note.isPinned ? 'Unpin' : 'Pin'}
              className={`min-h-[44px] min-w-[38px] sm:min-w-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                note.isPinned
                  ? 'text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Pin
                className={`h-[18px] w-[18px] ${
                  note.isPinned ? 'fill-[var(--accent-primary)]' : ''
                }`}
                strokeWidth={1.9}
              />
            </button>

            <button
              type="button"
              onClick={() => toggleFavoriteNote(note.id)}
              aria-label={note.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              title={note.isFavorite ? 'Unfavorite' : 'Favorite'}
              className={`min-h-[44px] min-w-[38px] sm:min-w-[44px] flex items-center justify-center rounded-full transition-colors cursor-pointer ${
                note.isFavorite
                  ? 'text-[var(--accent-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Star
                className={`h-[18px] w-[18px] ${
                  note.isFavorite ? 'fill-[var(--accent-primary)]' : ''
                }`}
                strokeWidth={1.9}
              />
            </button>

            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label="Share note"
              title="Share"
              className="min-h-[44px] min-w-[38px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Share2 className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="More options"
                title="More"
                className="min-h-[44px] min-w-[38px] sm:min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <MoreHorizontal className="h-5 w-5" strokeWidth={1.9} />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-1.5 w-52 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] py-1.5 z-40">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      navigate('edit-note', { noteId: note.id });
                    }}
                    className="flex w-full min-h-[42px] items-center gap-2.5 px-4 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Edit3 className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                    Edit Note
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setFindOpen(true);
                    }}
                    className="flex w-full min-h-[42px] items-center gap-2.5 px-4 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Search className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                    Find Text
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleLock}
                    className="flex w-full min-h-[42px] items-center justify-between px-4 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      {note.isLocked ? (
                        <Unlock className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.8} />
                      ) : (
                        <Lock className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                      )}
                      {note.isLocked ? 'Remove Lock' : 'Lock Note'}
                    </span>
                    {!canUseNoteLock && (
                      <Lock className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setFolderPickerOpen(true);
                    }}
                    className="flex w-full min-h-[42px] items-center gap-2.5 px-4 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <FolderInput className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                    Move to Folder
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      archiveNote(note.id);
                      navigate('home');
                    }}
                    className="flex w-full min-h-[42px] items-center gap-2.5 px-4 text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Archive className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.8} />
                    Archive Note
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setDeleteOpen(true);
                    }}
                    className="flex w-full min-h-[42px] items-center gap-2.5 px-4 text-sm text-[#E45B5B] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.8} />
                    Delete Note
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => navigate('edit-note', { noteId: note.id })}
              className="ml-1 min-h-[40px] px-4 rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-xs font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
            >
              Edit
            </button>
          </div>
        </header>

        {/* Compact Find in Note Bar */}
        {findOpen && (
          <div className="print-hide border-b border-[var(--divider)] bg-[var(--bg-card)] px-4 sm:px-8 py-2.5">
            <div className="max-w-3xl mx-auto flex items-center gap-2">
              <Search className="h-4 w-4 text-[var(--text-secondary)] shrink-0" />
              <input
                type="text"
                autoFocus
                value={findQuery}
                onChange={(e) => setFindQuery(e.target.value)}
                placeholder="Find in this note..."
                aria-label="Find in this note"
                className="flex-1 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
              />
              {findQuery.trim() && (
                <span className="text-xs text-[var(--text-secondary)] tabular-nums shrink-0">
                  {highlightedResult.count} {highlightedResult.count === 1 ? 'match' : 'matches'}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setFindOpen(false);
                  setFindQuery('');
                }}
                aria-label="Close find"
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Note Content */}
        <article
          onDoubleClick={(e) => {
            const target = e.target as HTMLElement | null;
            if (
              target?.closest(
                'a, button, input, textarea, .note-check-box, .note-image-block img, [data-action="copy-code"]'
              )
            ) {
              return;
            }
            const resolveCursorTarget = (): EditorCursorTarget => {
              const titleEl = titleRef.current;
              if (
                titleEl &&
                (titleEl.contains(target) ||
                  e.clientY <= titleEl.getBoundingClientRect().bottom + 8)
              ) {
                if (!note.title.trim()) {
                  return { type: 'title', offset: 0, preferredViewportY: e.clientY };
                }
                const range = getCaretRangeFromPoint(e.clientX, e.clientY);
                if (range && titleEl.contains(range.startContainer)) {
                  const offset = getCharOffsetInRootFromRange(titleEl, range);
                  if (offset !== null) {
                    return { type: 'title', offset, preferredViewportY: e.clientY };
                  }
                }
                return { type: 'title', offset: note.title.length, preferredViewportY: e.clientY };
              }

              const bodyEl = bodyRef.current;
              if (!bodyEl || !stripHtmlToText(note.content).trim()) {
                return { type: 'body-end' };
              }

              const lastChild = bodyEl.lastElementChild;
              if (lastChild && e.clientY > lastChild.getBoundingClientRect().bottom + 24) {
                return { type: 'body-end' };
              }

              const range = getCaretRangeFromPoint(e.clientX, e.clientY);
              if (range && bodyEl.contains(range.startContainer)) {
                const startEl =
                  range.startContainer.nodeType === Node.TEXT_NODE
                    ? range.startContainer.parentElement
                    : (range.startContainer as HTMLElement | null);
                if (
                  startEl?.closest(
                    '.note-image-block, .note-image-controls, .note-code-header, .note-check-box'
                  )
                ) {
                  return { type: 'body-end' };
                }
                const offset = getCharOffsetInRootFromRange(bodyEl, range);
                if (offset !== null) {
                  return { type: 'body-offset', offset, preferredViewportY: e.clientY };
                }
              }

              return { type: 'body-end' };
            };

            const cursorTarget = resolveCursorTarget();
            window.getSelection()?.removeAllRanges();
            navigate('edit-note', { noteId: note.id, cursorTarget });
          }}
          onTouchStart={(e) => {
            if (e.touches.length === 1) {
              touchStartPosRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
              };
            } else {
              touchStartPosRef.current = null;
            }
          }}
          onTouchEnd={(e) => {
            if (e.changedTouches.length !== 1) return;
            const touch = e.changedTouches[0];
            const start = touchStartPosRef.current;
            touchStartPosRef.current = null;
            if (
              start &&
              Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 14
            ) {
              lastTapRef.current = null;
              return;
            }
            const target = e.target as HTMLElement | null;
            if (
              target?.closest(
                'a, button, input, textarea, .note-check-box, .note-image-block img, [data-action="copy-code"]'
              )
            ) {
              lastTapRef.current = null;
              return;
            }
            const now = Date.now();
            const prev = lastTapRef.current;
            if (
              prev &&
              now - prev.time <= 320 &&
              Math.hypot(touch.clientX - prev.x, touch.clientY - prev.y) <= 32
            ) {
              lastTapRef.current = null;
              e.preventDefault();

              let cursorTarget: EditorCursorTarget = { type: 'body-end' };
              const titleEl = titleRef.current;
              const bodyEl = bodyRef.current;
              if (
                titleEl &&
                (titleEl.contains(target) ||
                  touch.clientY <= titleEl.getBoundingClientRect().bottom + 8)
              ) {
                if (!note.title.trim()) {
                  cursorTarget = { type: 'title', offset: 0, preferredViewportY: touch.clientY };
                } else {
                  const range = getCaretRangeFromPoint(touch.clientX, touch.clientY);
                  const offset =
                    range && titleEl.contains(range.startContainer)
                      ? getCharOffsetInRootFromRange(titleEl, range)
                      : null;
                  cursorTarget = {
                    type: 'title',
                    offset: offset ?? note.title.length,
                    preferredViewportY: touch.clientY,
                  };
                }
              } else if (bodyEl && stripHtmlToText(note.content).trim()) {
                const lastChild = bodyEl.lastElementChild;
                const clickedBelowContent =
                  lastChild && touch.clientY > lastChild.getBoundingClientRect().bottom + 24;
                if (!clickedBelowContent) {
                  const range = getCaretRangeFromPoint(touch.clientX, touch.clientY);
                  if (range && bodyEl.contains(range.startContainer)) {
                    const startEl =
                      range.startContainer.nodeType === Node.TEXT_NODE
                        ? range.startContainer.parentElement
                        : (range.startContainer as HTMLElement | null);
                    if (
                      !startEl?.closest(
                        '.note-image-block, .note-image-controls, .note-code-header, .note-check-box'
                      )
                    ) {
                      const offset = getCharOffsetInRootFromRange(bodyEl, range);
                      if (offset !== null) {
                        cursorTarget = {
                          type: 'body-offset',
                          offset,
                          preferredViewportY: touch.clientY,
                        };
                      }
                    }
                  }
                }
              }

              window.getSelection()?.removeAllRanges();
              navigate('edit-note', { noteId: note.id, cursorTarget });
            } else {
              lastTapRef.current = { time: now, x: touch.clientX, y: touch.clientY };
            }
          }}
          className="flex-1 px-5 sm:px-8 pt-2.5 pb-16 max-w-3xl w-full min-w-0 mx-auto touch-manipulation"
        >
          <div className="w-full overflow-x-auto no-scrollbar">
            <h1
              ref={titleRef}
              onPointerDown={() => setIsBodySelecting(false)}
              className={`inline-block min-w-full whitespace-nowrap text-[16px] sm:text-[18px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] leading-tight py-0.5 ${
                isBodySelecting ? 'select-none' : 'select-text'
              }`}
            >
              {note.title.trim() || 'Untitled Note'}
            </h1>
          </div>

          <div className="my-2 h-px bg-[var(--divider)]" />

          <div
            ref={bodyRef}
            onPointerDown={() => setIsBodySelecting(true)}
            onClick={handleContentClick}
            className="note-content note-readonly select-text text-[var(--text-primary)]"
            dangerouslySetInnerHTML={{
              __html:
                highlightedResult.html ||
                (extractNoteImages(note.content, legacyImages).length > 0
                  ? ''
                  : '<p style="color:var(--text-secondary);">This note is empty. Tap Edit to start writing.</p>'),
            }}
          />

          {legacyImages.length > 0 && (
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {legacyImages.map((src, idx) => (
                <button
                  key={`${idx}_${src.slice(0, 28)}`}
                  type="button"
                  onClick={() => setLightboxSrc(src)}
                  className="overflow-hidden rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] text-left cursor-pointer hover:border-[var(--accent-primary)]/70 transition-colors"
                >
                  <img
                    src={src}
                    alt={`${note.title || 'Note'} attachment ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-80 object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </article>

        {lightboxSrc && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
            onClick={() => setLightboxSrc(null)}
            role="dialog"
            aria-modal="true"
          >
            <button
              type="button"
              onClick={() => setLightboxSrc(null)}
              aria-label="Close preview"
              className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={lightboxSrc}
              alt="Full preview"
              referrerPolicy="no-referrer"
              onClick={(e) => e.stopPropagation()}
              className="max-h-[88vh] max-w-full rounded-2xl object-contain"
            />
          </div>
        )}

        <FolderPickerDialog
          open={folderPickerOpen}
          folders={folders}
          selectedFolderId={note.folderId}
          onSelect={(fid) => moveNoteToFolder(note.id, fid)}
          onClose={() => setFolderPickerOpen(false)}
        />

        <InfoSheetDialog
          open={shareOpen}
          title="Share Note"
          onClose={() => {
            setShareOpen(false);
            setExportError(null);
          }}
        >
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--divider)] p-4">
              <p className="font-semibold text-[var(--text-primary)]">
                {note.title || 'Untitled Note'}
              </p>
              <p className="mt-1.5 text-xs text-[var(--text-secondary)] line-clamp-4">
                {stripHtmlToText(note.content) || 'No content'}
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleCopyNote}
                className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
              >
                <Copy className="h-4 w-4" strokeWidth={2} />
                Copy Text
              </button>

              <button
                type="button"
                disabled={exportingPdf || exportingText}
                onClick={() => {
                  void handleExportSinglePdf();
                }}
                className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] hover:opacity-90 disabled:opacity-60 cursor-pointer"
              >
                {exportingPdf ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" strokeWidth={2} />
                )}
                {exportingPdf
                  ? isGuest
                    ? 'Saving PDF...'
                    : 'Saving PDF to Drive...'
                  : isGuest
                  ? 'Save as PDF'
                  : 'Save PDF to Google Drive'}
              </button>

              <button
                type="button"
                disabled={exportingText || exportingPdf}
                onClick={() => {
                  void handleExportSingleText();
                }}
                className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-60 cursor-pointer"
              >
                {exportingText ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileText className="h-4 w-4" strokeWidth={2} />
                )}
                {exportingText
                  ? isGuest
                    ? 'Saving text...'
                    : 'Saving text to Drive...'
                  : isGuest
                  ? 'Save as Text (.txt)'
                  : 'Save Text (.txt) to Google Drive'}
              </button>

              {exportError && (
                <p className="rounded-xl bg-[#E45B5B]/10 border border-[#E45B5B]/25 px-3.5 py-2.5 text-xs text-[#C62828] dark:text-[#FCA5A5] select-text">
                  {exportError}
                </p>
              )}
            </div>
          </div>
        </InfoSheetDialog>

        <ConfirmDialog
          open={deleteOpen}
          title="Move to Trash?"
          description="You can bring this note back from Trash within 60 days."
          confirmLabel="Move to Trash"
          onConfirm={() => {
            deleteNote(note.id);
            navigate('home');
          }}
          onClose={() => setDeleteOpen(false)}
        />

        <LockMethodDialog
          open={lockMethodOpen}
          busy={biometricBusy}
          onSelectFingerprint={() => {
            void handleSelectFingerprintSetup();
          }}
          onSelectPin={() => {
            setLockMethodOpen(false);
            setPinCreateOpen(true);
          }}
          onClose={() => setLockMethodOpen(false)}
        />

        <PinDialog
          open={pinCreateOpen}
          mode="create"
          onSuccess={(newPin) => {
            setNotePin(newPin);
            toggleLockNote(note.id);
          }}
          onClose={() => setPinCreateOpen(false)}
        />
      </div>
    </NavigationShell>
  );
}
