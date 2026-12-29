import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Folder as FolderIcon,
  FolderInput,
  FolderPlus,
  Megaphone,
  Plus,
  Search,
  SquarePen,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { ConfirmDialog, FolderNameDialog, FolderPickerDialog } from '../components/ConfirmDialog';
import { HomeBannerAdCard } from '../components/HomeBannerAdCard';
import { NavigationShell } from '../components/NavigationShell';
import { NoteCard } from '../components/NoteCard';
import { APP_CONFIG } from '../config/appConfig';
import { useBackHandler, useNotes } from '../context/NotesContext';
import { CV_GENERATION_FOLDER_ID } from '../data/initialData';
import { stripHtmlToText } from '../utils/noteHelpers';

const DISMISSED_BANNER_KEY = 'notes_dismissed_announcement_at';

export function NotesHomeScreen() {
  const {
    activeNotes,
    archivedNotes,
    folders,
    navigate,
    getFolderById,
    getFolderNoteCount,
    recentSearches,
    addRecentSearch,
    clearRecentSearches,
    createNote,
    createFolder,
    deleteFolder,
    moveNoteToFolder,
    appControlsConfig,
    account,
  } = useNotes();
  const [selectedFilter, setSelectedFilter] = useState<string>('all');
  const [avatarError, setAvatarError] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [movePickerOpen, setMovePickerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [folderActionTargetId, setFolderActionTargetId] = useState<string | null>(null);
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<{ id: string; name: string } | null>(null);
  const [dismissedAt, setDismissedAt] = useState<string>(() => {
    try {
      return localStorage.getItem(DISMISSED_BANNER_KEY) || '';
    } catch {
      return '';
    }
  });
  const searchInputRef = useRef<HTMLInputElement>(null);
  const folderActionBarRef = useRef<HTMLDivElement>(null);
  const folderLongPressTimerRef = useRef<number | null>(null);
  const folderLongPressTriggeredRef = useRef(false);
  const folderPressStartRef = useRef<{ x: number; y: number } | null>(null);

  const isGuest = account.isGuest !== false;
  const workspaceAdKey = `notes_home_ad_unlocked_v1:${isGuest ? 'offline' : account.uid || 'offline'}`;
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [adUnlocked, setAdUnlocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem(workspaceAdKey) === 'true';
    } catch {
      return false;
    }
  });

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

  useEffect(() => {
    try {
      setAdUnlocked(localStorage.getItem(workspaceAdKey) === 'true');
    } catch {
      setAdUnlocked(false);
    }
  }, [workspaceAdKey]);

  const archivedCount = archivedNotes.length;
  const nonDeletedCount = activeNotes.length + archivedCount;

  useEffect(() => {
    if (nonDeletedCount >= 8 && !adUnlocked) {
      setAdUnlocked(true);
      try {
        localStorage.setItem(workspaceAdKey, 'true');
      } catch {
        // Ignore storage errors
      }
    }
  }, [adUnlocked, nonDeletedCount, workspaceAdKey]);

  const shouldShowHomeAdCard =
    isOnline && ((adUnlocked && nonDeletedCount >= 6) || archivedCount > 5);

  const initials = (account.name || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  useEffect(() => {
    setAvatarError(false);
  }, [account.photoUrl]);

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
    setNewFolderOpen(true);
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchingFolders = useMemo(() => {
    if (!normalizedQuery) return [];
    return folders.filter((f) => f.name.toLowerCase().includes(normalizedQuery));
  }, [folders, normalizedQuery]);

  const matchingNotes = useMemo(() => {
    if (!normalizedQuery) return [];
    return activeNotes.filter((n) => {
      const titleMatch = n.title.toLowerCase().includes(normalizedQuery);
      if (n.isLocked) return titleMatch;
      const bodyMatch = stripHtmlToText(n.content).toLowerCase().includes(normalizedQuery);
      return titleMatch || bodyMatch;
    });
  }, [activeNotes, normalizedQuery]);

  const closeSearch = () => {
    setSearchOpen(false);
    setSearchQuery('');
  };

  const openSearch = () => {
    setCreateMenuOpen(false);
    setFolderActionTargetId(null);
    setSelectedIds([]);
    setSearchOpen(true);
    window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
  };

  const handleOpenSearchNote = (noteId: string) => {
    if (searchQuery.trim()) addRecentSearch(searchQuery.trim());
    navigate('note-details', { noteId });
  };

  const handleOpenSearchFolder = (folderId: string) => {
    if (searchQuery.trim()) addRecentSearch(searchQuery.trim());
    navigate('folder-details', { folderId });
  };

  const selectionMode = selectedIds.length > 0;
  useBackHandler(selectionMode, () => setSelectedIds([]));
  useBackHandler(searchOpen, closeSearch);

  const toggleSelectNote = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleMoveSelected = (targetFolderId: string) => {
    selectedIds.forEach((id) => {
      moveNoteToFolder(id, targetFolderId);
    });
    setSelectedIds([]);
  };

  return (
    <NavigationShell
      showMobileTabs={!selectionMode && !searchOpen}
      showFab={!selectionMode && !searchOpen}
      fabFolderId={selectedFilter !== 'all' ? selectedFilter : undefined}
      fabOpen={createMenuOpen}
      onFabClick={() => setCreateMenuOpen((v) => !v)}
    >
      <header
        className={`sticky top-0 z-20 ios-glass-header px-4 sm:px-8 pt-4 sm:pt-5 pb-3 ${
          searchOpen ? 'border-b border-[var(--divider)]' : ''
        }`}
      >
        {searchOpen ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={closeSearch}
              aria-label="Close search"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] shrink-0 cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" strokeWidth={2} />
            </button>

            <div className="relative flex-1 flex items-center min-w-0">
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim()) {
                    addRecentSearch(searchQuery.trim());
                  } else if (e.key === 'Escape') {
                    closeSearch();
                  }
                }}
                placeholder="Search notes or folders..."
                aria-label="Search notes or folders"
                autoFocus
                className="w-full min-h-[44px] rounded-full bg-[var(--bg-card)] border border-[var(--divider)] pl-4 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)]"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-1.5 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              ) : (
                <Search
                  className="pointer-events-none absolute right-3.5 h-4 w-4 text-[var(--text-secondary)]"
                  strokeWidth={1.9}
                />
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2 sm:gap-3">
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => navigate('about')}
                  aria-label="About App"
                  className="lg:hidden shrink-0 rounded-lg focus:outline-none cursor-pointer"
                >
                  <img
                    src="/assets/app-logo.png"
                    alt={APP_CONFIG.appName}
                    referrerPolicy="no-referrer"
                    className="h-8 w-8 object-contain drop-shadow-[0_2px_6px_rgba(15,23,42,0.18)] dark:drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]"
                  />
                </button>

                <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap drop-shadow-[0_1px_4px_rgba(15,23,42,0.14)] dark:drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]">
                  Notes
                </h1>
              </div>

              <button
                type="button"
                onClick={openSearch}
                aria-label="Search notes"
                className="flex-1 min-w-0 h-9 sm:h-10 rounded-full bg-[var(--bg-card)] border border-[var(--card-border)] px-3.5 flex items-center justify-between gap-2 text-left text-[13px] sm:text-sm text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/60 transition-colors cursor-pointer sm:max-w-md sm:mx-auto"
              >
                <span className="truncate sm:hidden">Search</span>
                <span className="hidden sm:inline truncate">Search notes or folders...</span>
                <Search className="h-4 w-4 shrink-0" strokeWidth={1.9} />
              </button>

              <button
                type="button"
                onClick={() => navigate('settings')}
                aria-label={isGuest ? `${account.name || 'Offline Profile'}` : `${account.name} account`}
                className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-full hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer shrink-0"
              >
                {account.photoUrl && !avatarError ? (
                  <img
                    src={account.photoUrl}
                    alt={account.name || 'Offline Profile'}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="h-8 w-8 rounded-full object-cover border border-[var(--card-border)] shadow-[0_2px_8px_rgba(15,23,42,0.16)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.5)]"
                  />
                ) : (
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full border border-[var(--card-border)] shadow-[0_2px_8px_rgba(15,23,42,0.16)] dark:shadow-[0_2px_10px_rgba(0,0,0,0.5)] ${
                      initials && account.name !== 'Offline Profile'
                        ? 'bg-[var(--accent-soft)] text-xs font-bold text-[var(--accent-primary)]'
                        : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                    }`}
                  >
                    {initials && account.name !== 'Offline Profile' ? (
                      initials
                    ) : (
                      <User className="h-[18px] w-[18px]" strokeWidth={1.85} />
                    )}
                  </span>
                )}
              </button>
            </div>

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
                    className={`h-[36px] inline-flex items-center justify-center rounded-full text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer select-none ${
                      isFolder ? 'w-[96px] px-2.5' : 'px-4'
                    } ${
                      isDeleteTarget
                        ? 'bg-[#E45B5B]/15 text-[#E45B5B] border-2 border-[#E45B5B]'
                        : active
                          ? 'bg-[var(--text-primary)] text-[var(--bg-card)] dark:bg-[var(--accent-primary)] dark:text-[#171717]'
                          : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border border-[var(--divider)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className={isFolder ? 'block w-full truncate text-center' : undefined}>
                      {tab.name}
                    </span>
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
                    setDeleteFolderTarget({
                      id: folderActionTarget.id,
                      name: folderActionTarget.name,
                    });
                    setFolderActionTargetId(null);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#E45B5B] px-3.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Delete</span>
                </button>
              </div>
            )}
            </div>
          </>
        )}
      </header>

      {searchOpen ? (
        <section className="px-5 sm:px-8 pt-6 pb-8 space-y-6">
          {!normalizedQuery ? (
            <div>
              {recentSearches.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-xs font-semibold text-[var(--text-secondary)]">
                      Recent Searches
                    </h2>
                    <button
                      type="button"
                      onClick={clearRecentSearches}
                      className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setSearchQuery(term)}
                        className="min-h-[36px] rounded-full bg-[var(--bg-card)] border border-[var(--divider)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)] transition-colors cursor-pointer"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeNotes.length > 0 ? (
                <div className={recentSearches.length > 0 ? 'mt-8' : ''}>
                  <h2 className="text-xs font-semibold text-[var(--text-secondary)] mb-3">
                    Quick Suggestions
                  </h2>
                  <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] divide-y divide-[var(--divider)]">
                    {activeNotes.slice(0, 4).map((note) => (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => navigate('note-details', { noteId: note.id })}
                        className="flex w-full min-h-[48px] items-center gap-3 px-4 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/60 transition-colors cursor-pointer"
                      >
                        <Search className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
                        <span className="truncate">{note.title || 'Untitled Note'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                recentSearches.length === 0 && (
                  <div className="mt-16 flex flex-col items-center text-center px-4">
                    <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-secondary)]">
                      <Search className="h-6 w-6" strokeWidth={1.6} />
                    </div>
                    <h2 className="mt-4 text-base font-semibold">Nothing to search yet</h2>
                    <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-xs">
                      Create notes or folders to search across them here.
                    </p>
                  </div>
                )
              )}
            </div>
          ) : matchingFolders.length === 0 && matchingNotes.length === 0 ? (
            <div className="mt-16 flex flex-col items-center text-center px-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-secondary)]">
                <Search className="h-6 w-6" strokeWidth={1.6} />
              </div>
              <h2 className="mt-4 text-base font-semibold">No matching results</h2>
              <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-xs">
                Try searching with a different keyword or folder name.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {matchingFolders.length > 0 && (
                <div>
                  <h2 className="text-xs font-semibold text-[var(--text-secondary)] mb-2.5">
                    Folders
                  </h2>
                  <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] divide-y divide-[var(--divider)]">
                    {matchingFolders.map((folder) => (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => handleOpenSearchFolder(folder.id)}
                        className="flex w-full min-h-[52px] items-center justify-between px-4 text-left hover:bg-[var(--bg-subtle)]/60 transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-3 text-sm font-medium">
                          <FolderIcon className="h-4 w-4 text-[var(--accent-primary)]" strokeWidth={1.85} />
                          {folder.name}
                        </span>
                        <span className="flex items-center gap-2 text-xs text-[var(--text-secondary)] tabular-nums">
                          {getFolderNoteCount(folder.id)}
                          <ChevronRight className="h-4 w-4" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {matchingNotes.length > 0 && (
                <div>
                  <h2 className="text-xs font-semibold text-[var(--text-secondary)] mb-2.5 tabular-nums">
                    Notes ({matchingNotes.length})
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {matchingNotes.map((note) => (
                      <NoteCard
                        key={note.id}
                        note={note}
                        folder={getFolderById(note.folderId)}
                        previewLines={1}
                        highlightedBorder
                        onClick={() => handleOpenSearchNote(note.id)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      ) : (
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
                announcement.actionLabel && (() => {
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
              Tap the + button to write your first note here.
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
                selected={selectedIds.includes(note.id)}
                selectionMode={selectionMode}
                onLongPress={() => {
                  setCreateMenuOpen(false);
                  setSelectedIds([note.id]);
                }}
                onClick={() => {
                  if (selectionMode) {
                    toggleSelectNote(note.id);
                    return;
                  }
                  navigate('note-details', { noteId: note.id });
                }}
              />
            ))}
          </div>
        )}

        {shouldShowHomeAdCard && (
          <HomeBannerAdCard config={appControlsConfig.homeAdBanner} />
        )}
      </section>
      )}

      {createMenuOpen && (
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
              <span>Create CV</span>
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
              <span>New Note</span>
            </button>
          </div>
        </>
      )}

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

      <ConfirmDialog
        open={Boolean(deleteFolderTarget)}
        title={`Delete "${deleteFolderTarget?.name}"?`}
        description="Your notes inside won't be deleted. You can still find them on Home."
        confirmLabel="Delete Folder"
        onConfirm={() => {
          if (deleteFolderTarget) {
            deleteFolder(deleteFolderTarget.id);
          }
        }}
        onClose={() => setDeleteFolderTarget(null)}
      />

      {selectionMode && (
        <div className="fixed inset-x-0 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4">
          <div className="flex items-center gap-3 rounded-full bg-[var(--bg-card)] border border-[var(--card-border)] px-3 py-2 shadow-[0_8px_24px_-4px_rgba(0,0,0,0.18)] dark:shadow-[0_10px_28px_-4px_rgba(0,0,0,0.55)]">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              aria-label="Cancel selection"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <X className="h-4 w-4" strokeWidth={2.2} />
            </button>
            <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums pr-1">
              {selectedIds.length} selected
            </span>
            <button
              type="button"
              onClick={() => setMovePickerOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] px-4 text-xs font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
            >
              <FolderInput className="h-3.5 w-3.5" strokeWidth={2.1} />
              <span>Move</span>
            </button>
          </div>
        </div>
      )}

      <FolderPickerDialog
        open={movePickerOpen}
        folders={folders}
        selectedFolderId={
          selectedFilter !== 'all' ? selectedFilter : folders[0]?.id ?? ''
        }
        onSelect={handleMoveSelected}
        onClose={() => setMovePickerOpen(false)}
      />
    </NavigationShell>
  );
}
