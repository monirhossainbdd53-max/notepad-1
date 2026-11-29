import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  AlarmClock,
  Archive,
  Bell,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronRight,
  FileText,
  Fingerprint,
  FolderPlus,
  KeyRound,
  Layers,
  Lock,
  Megaphone,
  Menu,
  Moon,
  Pin,
  Plus,
  Search,
  SquarePen,
  Trash2,
  User,
  Vibrate,
  X,
} from 'lucide-react';
import { useBulkSelection } from '../components/BulkActionBar';
import { FolderNameDialog, InfoSheetDialog } from '../components/ConfirmDialog';
import { NavigationShell } from '../components/NavigationShell';
import { NoteCard } from '../components/NoteCard';
import { PinDialog } from '../components/PinDialog';
import { APP_CONFIG } from '../config/appConfig';
import { useBackHandler, useNotes } from '../context/NotesContext';
import { CV_GENERATION_FOLDER_ID } from '../data/initialData';
import { verifyBiometricIdentity } from '../utils/biometricHelper';

const DISMISSED_BANNER_KEY = 'notes_dismissed_announcement_at';

export function NotesHomeScreen() {
  const {
    activeNotes,
    pinnedNotes,
    archivedNotes,
    trashedNotes,
    folders,
    navigate,
    getFolderById,
    createNote,
    createFolder,
    deleteFolder,
    canCreateFolder,
    requestUpgrade,
    bulkDeleteNotes,
    canViewSubscriptionPage,
    appControlsConfig,
    account,
    theme,
    palette,
    canUseNoteLock,
    notePin,
    setNotePin,
    noteLockMethod,
    enableFingerprintLock,
    disableNoteLock,
    biometricSupported,
    biometryLabel,
    notifications,
    updateNotifications,
    showToast,
  } = useNotes();
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [pinDialogOpen, setPinDialogOpen] = useState(false);
  const [pinSheetOpen, setPinSheetOpen] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderActionTargetId, setFolderActionTargetId] = useState<string | null>(null);
  const [dismissedAt, setDismissedAt] = useState<string>(() => {
    try {
      return localStorage.getItem(DISMISSED_BANNER_KEY) || '';
    } catch {
      return '';
    }
  });
  const folderActionBarRef = useRef<HTMLDivElement>(null);
  const folderLongPressTimerRef = useRef<number | null>(null);
  const folderLongPressTriggeredRef = useRef(false);
  const folderPressStartRef = useRef<{ x: number; y: number } | null>(null);

  const isGuest = account.isGuest !== false;
  const initials = (account.name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  useEffect(() => {
    setAvatarError(false);
  }, [account.photoUrl]);

  const themeLabel =
    theme !== 'system' && palette === 'classic-warm'
      ? 'Classic Warm'
      : theme !== 'system' && palette === 'midnight-luxury'
      ? 'Midnight Luxury'
      : theme !== 'system' && palette === 'botanical-sage'
      ? 'Botanical Sage'
      : 'System';

  const handleNotePinClick = () => {
    if (!canUseNoteLock) {
      requestUpgrade(`Secure Note Lock is a ${APP_CONFIG.premiumName} feature.`);
      return;
    }
    setPinSheetOpen(true);
  };

  const handleSelectFingerprintOption = async () => {
    if (noteLockMethod === 'fingerprint' || biometricBusy) return;
    if (!biometricSupported) {
      showToast(`${biometryLabel} is not available on this device`, 'danger');
      return;
    }
    setBiometricBusy(true);
    try {
      const res = await verifyBiometricIdentity({
        title: `Enable ${biometryLabel} Unlock`,
        subtitle: 'Confirm your identity',
        reason: `Verify ${biometryLabel.toLowerCase()} to use it as your note lock`,
      });
      if (res.verified) {
        enableFingerprintLock();
      } else if (!res.cancelled && res.errorMessage) {
        showToast(res.errorMessage, 'danger');
      }
    } finally {
      setBiometricBusy(false);
    }
  };

  const announcement = appControlsConfig.announcement;
  const hasBannerText = Boolean(announcement.title || announcement.message);
  const showAnnouncement =
    announcement.enabled &&
    hasBannerText &&
    (!announcement.updatedAt || dismissedAt !== announcement.updatedAt);

  const handleDismissAnnouncement = () => {
    const stamp = announcement.updatedAt || 'dismissed';
    setDismissedAt(stamp);
    try {
      localStorage.setItem(DISMISSED_BANNER_KEY, stamp);
    } catch {
      // Ignore storage errors
    }
  };

  useBackHandler(drawerOpen, () => setDrawerOpen(false));

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const filterTabs = useMemo(() => {
    const preferredOrder = ['Personal', 'Work', 'Ideas'];
    const ordered = folders
      .filter((f) => !f.isSystem && f.id !== CV_GENERATION_FOLDER_ID)
      .sort((a, b) => {
        const ia = preferredOrder.indexOf(a.name);
        const ib = preferredOrder.indexOf(b.name);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.name.localeCompare(b.name);
      });
    return [{ id: 'all', name: 'All' }, ...ordered];
  }, [folders]);

  useEffect(() => {
    if (selectedFilter !== 'all' && !filterTabs.some((t) => t.id === selectedFilter)) {
      setSelectedFilter('all');
    }
  }, [filterTabs, selectedFilter]);

  const filteredNotes = useMemo(() => {
    if (selectedFilter === 'all') return activeNotes;
    return activeNotes.filter((n) => n.folderId === selectedFilter);
  }, [activeNotes, selectedFilter]);

  const visibleNoteIds = useMemo(() => filteredNotes.map((n) => n.id), [filteredNotes]);
  const bulk = useBulkSelection(visibleNoteIds);

  useEffect(() => {
    if (bulk.selectionMode) {
      setCreateMenuOpen(false);
      setFolderActionTargetId(null);
    }
  }, [bulk.selectionMode]);

  useBackHandler(Boolean(folderActionTargetId), () => setFolderActionTargetId(null));

  const folderActionTarget = useMemo(
    () =>
      folderActionTargetId
        ? folders.find(
            (f) =>
              f.id === folderActionTargetId &&
              !f.isSystem &&
              f.id !== CV_GENERATION_FOLDER_ID
          ) ?? null
        : null,
    [folderActionTargetId, folders]
  );

  useEffect(() => {
    if (folderActionTargetId && !folderActionTarget) {
      setFolderActionTargetId(null);
    }
  }, [folderActionTarget, folderActionTargetId]);

  useEffect(() => {
    if (!folderActionTargetId) return;
    const onOutside = (e: MouseEvent) => {
      if (
        folderActionBarRef.current &&
        !folderActionBarRef.current.contains(e.target as Node)
      ) {
        setFolderActionTargetId(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [folderActionTargetId]);

  useEffect(() => {
    return () => {
      if (folderLongPressTimerRef.current !== null) {
        window.clearTimeout(folderLongPressTimerRef.current);
      }
    };
  }, []);

  const clearFolderLongPress = () => {
    if (folderLongPressTimerRef.current !== null) {
      window.clearTimeout(folderLongPressTimerRef.current);
      folderLongPressTimerRef.current = null;
    }
    folderPressStartRef.current = null;
  };

  const handleQuickCreate = () => {
    const folderId = selectedFilter !== 'all' ? selectedFilter : undefined;
    const note = createNote(folderId ? { folderId } : undefined);
    if (note) {
      navigate('create-note', { noteId: note.id });
    }
  };

  const handleOpenNewFolder = () => {
    setCreateMenuOpen(false);
    if (!canCreateFolder) {
      requestUpgrade(
        `Free plan supports up to ${appControlsConfig.freeLimits.maxFolders} folders. Upgrade to ${APP_CONFIG.premiumName} for unlimited folders.`
      );
      return;
    }
    setNewFolderOpen(true);
  };

  return (
    <NavigationShell
      showMobileTabs
      showFab={!bulk.selectionMode}
      fabFolderId={selectedFilter !== 'all' ? selectedFilter : undefined}
      fabOpen={createMenuOpen}
      onFabClick={() => setCreateMenuOpen((v) => !v)}
    >
      <header className="sticky top-0 z-20 ios-glass-header px-5 sm:px-8 pt-5 pb-3">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu drawer"
              aria-expanded={drawerOpen}
              className="lg:hidden -ml-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0"
            >
              <Menu className="h-5 w-5" strokeWidth={1.95} />
            </button>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)] truncate">
              Notes
            </h1>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {filteredNotes.length > 0 && !bulk.selectionMode && (
              <button
                type="button"
                onClick={() => bulk.enterSelectionMode()}
                aria-label="Select notes"
                className="hidden lg:inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckSquare className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.85} />
                <span>Select</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => navigate('search')}
              aria-label="Search notes"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              <Search className="h-5 w-5" strokeWidth={1.85} />
            </button>

            <button
              type="button"
              onClick={() => navigate('account')}
              aria-label={isGuest ? 'Profile and account' : `${account.name} account`}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              {!isGuest && account.photoUrl && !avatarError ? (
                <img
                  src={account.photoUrl}
                  alt={account.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="h-8 w-8 rounded-full object-cover border border-[var(--card-border)]"
                />
              ) : (
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full border border-[var(--card-border)] ${
                    !isGuest && initials
                      ? 'bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-primary)]'
                      : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                  }`}
                >
                  {!isGuest && initials ? (
                    initials
                  ) : (
                    <User className="h-[18px] w-[18px]" strokeWidth={1.85} />
                  )}
                </span>
              )}
            </button>
          </div>
        </div>

        {bulk.selectionMode ? (
          <div
            role="region"
            aria-label="Selection actions"
            className="mt-3 flex items-center justify-between gap-2 pb-1"
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={bulk.clearSelection}
                aria-label="Exit selection"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={2.2} />
              </button>
              <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums truncate">
                {bulk.selectedCount} selected
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={bulk.toggleSelectAll}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--bg-card)] border border-[var(--divider)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--accent-soft)] cursor-pointer"
              >
                <CheckSquare className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={2} />
                <span>{bulk.allSelected ? 'Clear All' : 'Select All'}</span>
              </button>

              <button
                type="button"
                disabled={bulk.selectedIds.length === 0}
                onClick={() => {
                  bulkDeleteNotes(bulk.selectedIds);
                  bulk.clearSelection();
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#E45B5B]/12 px-3.5 text-xs font-semibold text-[#E45B5B] hover:bg-[#E45B5B]/20 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Delete</span>
              </button>
            </div>
          </div>
        ) : (
          <div ref={folderActionBarRef}>
            <div
              className="mt-3 flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
              role="tablist"
              aria-label="Filter notes by folder"
            >
              {filterTabs.map((tab) => {
                const active = selectedFilter === tab.id;
                const isFolder = tab.id !== 'all';
                const isDeleteTarget = isFolder && folderActionTarget?.id === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onPointerDown={(e) => {
                      if (!isFolder || (e.pointerType === 'mouse' && e.button !== 0)) return;
                      clearFolderLongPress();
                      folderLongPressTriggeredRef.current = false;
                      folderPressStartRef.current = { x: e.clientX, y: e.clientY };
                      folderLongPressTimerRef.current = window.setTimeout(() => {
                        folderLongPressTimerRef.current = null;
                        folderLongPressTriggeredRef.current = true;
                        setFolderActionTargetId(tab.id);
                      }, 450);
                    }}
                    onPointerMove={(e) => {
                      if (!folderPressStartRef.current || folderLongPressTimerRef.current === null) {
                        return;
                      }
                      const dist = Math.hypot(
                        e.clientX - folderPressStartRef.current.x,
                        e.clientY - folderPressStartRef.current.y
                      );
                      if (dist > 10) {
                        clearFolderLongPress();
                      }
                    }}
                    onPointerUp={clearFolderLongPress}
                    onPointerCancel={clearFolderLongPress}
                    onContextMenu={(e) => {
                      if (!isFolder) return;
                      e.preventDefault();
                      clearFolderLongPress();
                      setFolderActionTargetId(tab.id);
                    }}
                    onClick={() => {
                      if (folderLongPressTriggeredRef.current) {
                        folderLongPressTriggeredRef.current = false;
                        return;
                      }
                      setFolderActionTargetId(null);
                      setSelectedFilter(tab.id);
                    }}
                    className={`min-h-[36px] px-4 rounded-full text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer select-none ${
                      isDeleteTarget
                        ? 'bg-[#E45B5B]/15 text-[#E45B5B] border-2 border-[#E45B5B]'
                        : active
                          ? 'bg-[var(--text-primary)] text-[var(--bg-card)] dark:bg-[var(--accent-primary)] dark:text-[#171717]'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--divider)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab.name}
                  </button>
                );
              })}
            </div>

            {folderActionTarget && (
              <div
                role="region"
                aria-label="Folder actions"
                className="mt-2 flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] px-3 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setFolderActionTargetId(null)}
                    aria-label="Cancel folder delete"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <X className="h-4 w-4" strokeWidth={2.2} />
                  </button>
                  <span className="text-xs sm:text-sm font-medium text-[var(--text-primary)] truncate">
                    {folderActionTarget.name}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    deleteFolder(folderActionTarget.id);
                    setFolderActionTargetId(null);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#E45B5B] px-3.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <section className="px-4 sm:px-8 pt-2 space-y-2.5">
        {showAnnouncement && (
          <div className="rounded-2xl bg-[var(--accent-soft)]/70 border border-[var(--accent-primary)]/30 p-4 flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white dark:text-[#171717]">
              <Megaphone className="h-4 w-4" strokeWidth={2.1} />
            </div>

            <div className="min-w-0 flex-1">
              {announcement.title && (
                <p className="text-sm font-semibold text-[var(--text-primary)] leading-snug">
                  {announcement.title}
                </p>
              )}
              {announcement.message && (
                <p className="mt-0.5 text-xs text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">
                  {announcement.message}
                </p>
              )}
              {announcement.actionTarget !== 'none' &&
                announcement.actionLabel &&
                !(announcement.actionTarget === 'premium' && !canViewSubscriptionPage) && (() => {
                const targetScreen = announcement.actionTarget;
                return (
                  <button
                    type="button"
                    onClick={() => navigate(targetScreen)}
                    className="mt-2.5 inline-flex min-h-[32px] items-center gap-1 rounded-xl bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer hover:opacity-90 transition-opacity"
                  >
                    <span>{announcement.actionLabel}</span>
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={2.2} />
                  </button>
                );
              })()}
            </div>

            <button
              type="button"
              onClick={handleDismissAnnouncement}
              aria-label="Dismiss announcement"
              className="min-h-[32px] min-w-[32px] -mr-1 -mt-1 flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-card)]/60 hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
        )}

        {filteredNotes.length === 0 ? (
          <div className="mt-16 flex flex-col items-center justify-center text-center px-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-secondary)]">
              <FileText className="h-6 w-6" strokeWidth={1.6} />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
              No notes here yet
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-xs">
              Tap the button below to capture a new note in this view.
            </p>
            <button
              type="button"
              onClick={handleQuickCreate}
              className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2.2} />
              New Note
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {filteredNotes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                folder={getFolderById(note.folderId)}
                previewLines={1}
                highlightedBorder
                selectionMode={bulk.selectionMode}
                selected={bulk.isSelected(note.id)}
                onLongPress={() => bulk.startSelection(note.id)}
                onClick={() =>
                  bulk.selectionMode
                    ? bulk.toggleSelect(note.id)
                    : navigate('note-details', { noteId: note.id })
                }
              />
            ))}
          </div>
        )}
      </section>

      {createMenuOpen && !bulk.selectionMode && (
        <>
          <div
            className="fixed inset-0 z-[25] bg-black/20 backdrop-blur-[1px]"
            onClick={() => setCreateMenuOpen(false)}
            aria-hidden="true"
          />
          <div
            role="menu"
            aria-label="Create options"
            className="fixed right-5 bottom-[calc(9.5rem+env(safe-area-inset-bottom))] lg:right-auto lg:bottom-auto lg:left-6 lg:top-28 z-[35] w-52 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] p-1.5 shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setCreateMenuOpen(false);
                navigate('cv-generator');
              }}
              className="flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              <FileText className="h-4 w-4 text-[var(--accent-primary)] shrink-0" strokeWidth={1.9} />
              <span>Cv Generation</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={handleOpenNewFolder}
              className="flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              <FolderPlus className="h-4 w-4 text-[var(--accent-primary)] shrink-0" strokeWidth={1.9} />
              <span>New Folder</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setCreateMenuOpen(false);
                handleQuickCreate();
              }}
              className="flex w-full min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
            >
              <SquarePen className="h-4 w-4 text-[var(--accent-primary)] shrink-0" strokeWidth={1.9} />
              <span>Create Notes</span>
            </button>
          </div>
        </>
      )}

      {/* Mobile & Tablet Left Slide-Out Menu Drawer */}
      <div
        aria-hidden={!drawerOpen}
        onClick={() => setDrawerOpen(false)}
        className={`fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] transition-opacity duration-200 lg:hidden ${
          drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Notes menu drawer"
        aria-hidden={!drawerOpen}
        className={`fixed inset-y-0 left-0 z-50 w-[292px] max-w-[84vw] bg-[var(--bg-canvas)] border-r border-[var(--card-border)] flex flex-col pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] lg:hidden ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        <div className="flex items-center justify-between gap-2 px-4 pb-3 border-b border-[var(--divider)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/app-logo.png"
              alt={APP_CONFIG.appName}
              referrerPolicy="no-referrer"
              className="h-8 w-8 object-contain shrink-0"
            />
            <span className="text-base font-bold tracking-tight text-[var(--text-primary)] truncate">
              {APP_CONFIG.appName}
            </span>
          </div>
          <button
            type="button"
            tabIndex={drawerOpen ? 0 : -1}
            onClick={() => setDrawerOpen(false)}
            aria-label="Close menu drawer"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" strokeWidth={1.9} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-4 space-y-5" aria-label="Drawer navigation">
          {filteredNotes.length > 0 && (
            <button
              type="button"
              tabIndex={drawerOpen ? 0 : -1}
              onClick={() => {
                setDrawerOpen(false);
                bulk.enterSelectionMode();
              }}
              className="flex w-full min-h-[54px] items-center justify-between gap-3 rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] px-3.5 py-2.5 text-left hover:border-[var(--accent-primary)]/60 active:scale-[0.99] transition-all cursor-pointer"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <CheckSquare className="h-4 w-4" strokeWidth={1.9} />
                </span>
                <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                  Select Notes
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
            </button>
          )}

          <div>
            <p className="px-1 mb-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              Library
            </p>
            <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] divide-y divide-[var(--divider)] overflow-hidden">
              <button
                type="button"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => {
                  setDrawerOpen(false);
                  navigate('all-notes');
                }}
                className="flex w-full min-h-[54px] items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Layers className="h-4 w-4" strokeWidth={1.85} />
                  </span>
                  <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                    All Notes
                  </span>
                </span>
                <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums shrink-0">
                  {activeNotes.length}
                </span>
              </button>

              <button
                type="button"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => {
                  setDrawerOpen(false);
                  navigate('pinned-notes');
                }}
                className="flex w-full min-h-[54px] items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Pin className="h-4 w-4" strokeWidth={1.85} />
                  </span>
                  <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                    Pinned Notes
                  </span>
                </span>
                <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums shrink-0">
                  {pinnedNotes.length}
                </span>
              </button>

              <button
                type="button"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => {
                  setDrawerOpen(false);
                  navigate('archive');
                }}
                className="flex w-full min-h-[54px] items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                    <Archive className="h-4 w-4" strokeWidth={1.85} />
                  </span>
                  <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                    Archived Notes
                  </span>
                </span>
                <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums shrink-0">
                  {archivedNotes.length}
                </span>
              </button>

              <button
                type="button"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => {
                  setDrawerOpen(false);
                  navigate('trash');
                }}
                className="flex w-full min-h-[54px] items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E45B5B]/12 text-[#E45B5B]">
                    <Trash2 className="h-4 w-4" strokeWidth={1.85} />
                  </span>
                  <span className="text-[14px] font-semibold text-[#E45B5B] truncate">
                    Trash
                  </span>
                </span>
                <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums shrink-0">
                  {trashedNotes.length}
                </span>
              </button>
            </div>
          </div>

          <div>
            <p className="px-1 mb-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              General
            </p>
            <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] divide-y divide-[var(--divider)] overflow-hidden">
              <button
                type="button"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => {
                  setDrawerOpen(false);
                  navigate('appearance');
                }}
                className="flex w-full min-h-[58px] items-center justify-between gap-2.5 px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Moon className="h-4 w-4" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Appearance
                    </span>
                    <span className="block text-[11.5px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      {themeLabel}
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => {
                  setDrawerOpen(false);
                  handleNotePinClick();
                }}
                className="flex w-full min-h-[58px] items-center justify-between gap-2.5 px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Lock className="h-4 w-4" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Note Lock
                    </span>
                    <span className="block text-[11.5px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      {!canUseNoteLock
                        ? 'Premium'
                        : noteLockMethod === 'fingerprint'
                        ? biometryLabel
                        : noteLockMethod === 'pin' && notePin
                        ? '4-Digit PIN'
                        : 'Off'}
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
              </button>

              <button
                type="button"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => {
                  setDrawerOpen(false);
                  setNotifOpen(true);
                }}
                className="flex w-full min-h-[58px] items-center justify-between gap-2.5 px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Bell className="h-4 w-4" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Notifications
                    </span>
                    <span className="block text-[11.5px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Reminders &amp; haptics
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </nav>
      </aside>

      <InfoSheetDialog
        open={pinSheetOpen}
        title="Note Lock"
        onClose={() => setPinSheetOpen(false)}
      >
        <div className="space-y-3">
          <p className="text-sm text-[var(--text-secondary)]">
            Choose either {biometryLabel} Unlock or a 4-Digit PIN for your locked notes. You can switch anytime.
          </p>

          <button
            type="button"
            disabled={!biometricSupported || biometricBusy}
            onClick={() => {
              void handleSelectFingerprintOption();
            }}
            className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
              noteLockMethod === 'fingerprint'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/50'
                : 'border-[var(--divider)] bg-[var(--bg-canvas)] hover:border-[var(--accent-primary)]/60'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                <Fingerprint className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--text-primary)]">
                  {biometryLabel} Unlock
                </span>
                <span className="block text-xs text-[var(--text-secondary)] truncate">
                  {biometricSupported
                    ? 'Unlock notes using your phone sensor'
                    : 'Available on mobile devices with fingerprint'}
                </span>
              </span>
            </span>
            {noteLockMethod === 'fingerprint' && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-white dark:text-[#171717]">
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={biometricBusy}
            onClick={() => {
              setPinSheetOpen(false);
              setPinDialogOpen(true);
            }}
            className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors cursor-pointer disabled:opacity-60 ${
              noteLockMethod === 'pin' && notePin
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/50'
                : 'border-[var(--divider)] bg-[var(--bg-canvas)] hover:border-[var(--accent-primary)]/60'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                <KeyRound className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--text-primary)]">
                  4-Digit PIN
                </span>
                <span className="block text-xs text-[var(--text-secondary)] truncate">
                  {noteLockMethod === 'pin' && notePin
                    ? 'Active · Tap to change PIN'
                    : 'Unlock notes with a 4-digit passcode'}
                </span>
              </span>
            </span>
            {noteLockMethod === 'pin' && notePin && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-white dark:text-[#171717]">
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
              </span>
            )}
          </button>

          {noteLockMethod && (
            <button
              type="button"
              onClick={() => {
                disableNoteLock();
                setPinSheetOpen(false);
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#E45B5B]/10 text-sm font-semibold text-[#E45B5B] cursor-pointer"
            >
              Turn Off Lock & Unlock All Notes
            </button>
          )}
        </div>
      </InfoSheetDialog>

      <PinDialog
        open={pinDialogOpen}
        mode="create"
        onSuccess={(newPin) => setNotePin(newPin)}
        onClose={() => setPinDialogOpen(false)}
      />

      <InfoSheetDialog
        open={notifOpen}
        title="Notification Preferences"
        onClose={() => setNotifOpen(false)}
      >
        <div className="divide-y divide-[var(--divider)]">
          {[
            {
              key: 'dailyReminder' as const,
              title: 'Daily Writing Reminder',
              desc: 'Gentle evening prompt to capture daily notes',
              icon: AlarmClock,
            },
            {
              key: 'weeklyDigest' as const,
              title: 'Weekly Archive Summary',
              desc: 'Recap of newly created and pinned notes',
              icon: CalendarDays,
            },
            {
              key: 'subtleSounds' as const,
              title: 'Subtle Haptic Feedback',
              desc: 'Soft tactile response on checklist completion',
              icon: Vibrate,
            },
          ].map((item) => {
            const Icon = item.icon;
            const enabled = notifications[item.key];
            return (
              <div key={item.key} className="flex items-center justify-between gap-3.5 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                      enabled
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                        : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)]">{item.title}</p>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">{item.desc}</p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => updateNotifications({ [item.key]: !enabled })}
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors cursor-pointer ${
                    enabled ? 'bg-[var(--accent-primary)]' : 'bg-[var(--divider)]'
                  }`}
                >
                  <span
                    className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white transition-transform ${
                      enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      </InfoSheetDialog>

      <FolderNameDialog
        open={newFolderOpen}
        title="New Folder"
        confirmLabel="Create"
        onSubmit={(name) => {
          const created = createFolder(name);
          if (created) {
            setSelectedFilter(created.id);
          }
        }}
        onClose={() => setNewFolderOpen(false)}
      />
    </NavigationShell>
  );
}
