import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { APP_CONFIG } from '../config/appConfig';
import {
  CV_GENERATION_FOLDER_ID,
  DEFAULT_FOLDERS,
  DEFAULT_MY_NOTES_FOLDER_ID,
  FEATURED_STORY_NOTE_ID,
  LEGACY_FEATURED_STORY_TITLES,
  INITIAL_ACCOUNT,
  INITIAL_NOTES,
  INITIAL_RECENT_SEARCHES,
  createFeaturedStoryNote,
} from '../data/initialData';
import {
  AboutAppConfig,
  AppControlsConfig,
  EditorCursorTarget,
  Folder,
  Note,
  NOTE_FONT_SIZE_DEFAULT,
  NoteFontSize,
  normalizeNoteFontSize,
  NoteLockMethod,
  ScreenName,
  TextToolId,
  TextToolRule,
  TextToolsConfig,
  ThemePreference,
  ToastMessage,
  UserAccount,
} from '../types/notes';
import {
  generateId,
  isTrashExpired,
} from '../utils/noteHelpers';
import {
  downloadDriveBackupJson,
  getCachedDriveAccessToken,
  hasDriveAccessToken,
  initFirebaseAuth,
  signInWithGoogle,
  signOutGoogle,
  upsertDriveBackupJson,
} from '../services/googleAuthDrive';
import {
  checkBiometricAvailability,
  subscribeBiometryChange,
  verifyBiometricIdentity,
} from '../utils/biometricHelper';
import { isAdminAccount } from '../services/adminConfigService';
import {
  loadCachedAboutConfig,
  saveAboutAppConfig,
  subscribeAboutAppConfig,
} from '../services/aboutAppService';
import {
  DEFAULT_SELECTED_TEXT_TOOLS,
  DEFAULT_TEXT_TOOLS_CONFIG,
  MAX_SELECTED_TEXT_TOOLS,
  loadCachedTextToolsConfig,
  loadSelectedTextTools,
  normalizeSelectedTextTools,
  saveTextToolsConfig,
  subscribeTextToolsConfig,
} from '../services/textToolsService';
import {
  DEFAULT_APP_CONTROLS_CONFIG,
  loadCachedAppControlsConfig,
  saveAppControlsConfig,
  subscribeAppControlsConfig,
} from '../services/appControlsService';

const LEGACY_STORAGE_KEY = 'notes_app_state_v2';
const LEGACY_MIGRATED_KEY = 'notes_legacy_migrated_v1';
const WORKSPACE_STORAGE_PREFIX = 'notes_workspace_v1:';
const ACTIVE_WORKSPACE_KEY = 'notes_active_workspace_v1';
const HAS_ONBOARDED_KEY = 'notes_has_onboarded_v1';
const OFFLINE_PROFILE_KEY = 'notes_offline_profile_v1';
const DRIVE_SYNC_DEBOUNCE_MS = 2500;
const DRIVE_SIGNOUT_FLUSH_TIMEOUT_MS = 4000;

type WorkspaceKey = 'offline' | `uid:${string}`;

interface OfflineProfileData {
  name: string;
  photoUrl: string;
}

function loadOfflineProfile(): OfflineProfileData {
  try {
    const raw = localStorage.getItem(OFFLINE_PROFILE_KEY);
    if (!raw) return { name: INITIAL_ACCOUNT.name, photoUrl: '' };
    const parsed = JSON.parse(raw) as Partial<OfflineProfileData>;
    const name =
      typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim()
        : INITIAL_ACCOUNT.name;
    const photoUrl = typeof parsed.photoUrl === 'string' ? parsed.photoUrl : '';
    return { name, photoUrl };
  } catch {
    return { name: INITIAL_ACCOUNT.name, photoUrl: '' };
  }
}

function saveOfflineProfile(profile: OfflineProfileData): void {
  try {
    localStorage.setItem(OFFLINE_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

function buildOfflineAccount(profile?: OfflineProfileData): UserAccount {
  const data = profile || loadOfflineProfile();
  return {
    name: data.name.trim() || INITIAL_ACCOUNT.name,
    email: '',
    photoUrl: data.photoUrl || '',
    emailVerified: false,
    isGuest: true,
  };
}

interface WorkspaceSnapshot {
  version: 1;
  notes: Note[];
  folders: Folder[];
  theme: ThemePreference;
  noteFontSize: NoteFontSize;
  notePin: string | null;
  noteLockMethod: NoteLockMethod;
  recentSearches: string[];
  selectedTextTools: TextToolId[];
  seededDefaultStoryV1: boolean;
  updatedAt: string;
  driveFileId?: string | null;
  lastSyncedAt?: string | null;
}

interface LegacyPersistedState {
  notes?: Note[];
  folders?: Folder[];
  theme?: ThemePreference;
  noteFontSize?: NoteFontSize;
  notePin?: string | null;
  noteLockMethod?: NoteLockMethod;
  account?: UserAccount;
  recentSearches?: string[];
  hasOnboarded?: boolean;
  seededDefaultStoryV1?: boolean;
}

interface DriveBackupPayload {
  version: number;
  app?: string;
  updatedAt?: string;
  notes?: Note[];
  folders?: Folder[];
  theme?: ThemePreference;
  noteFontSize?: NoteFontSize;
  notePin?: string | null;
  noteLockMethod?: NoteLockMethod;
  recentSearches?: string[];
  selectedTextTools?: TextToolId[];
}

function getWorkspaceStorageKey(workspaceKey: WorkspaceKey): string {
  return `${WORKSPACE_STORAGE_PREFIX}${workspaceKey}`;
}

function getWorkspaceKeyForAccount(acc: Pick<UserAccount, 'uid' | 'isGuest'>): WorkspaceKey {
  if (acc.isGuest === false && acc.uid) {
    return `uid:${acc.uid}`;
  }
  return 'offline';
}

function readStoredHasOnboarded(): boolean {
  try {
    return localStorage.getItem(HAS_ONBOARDED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredHasOnboarded(value: boolean): void {
  try {
    if (value) {
      localStorage.setItem(HAS_ONBOARDED_KEY, '1');
    } else {
      localStorage.removeItem(HAS_ONBOARDED_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function saveActiveWorkspaceKey(workspaceKey: WorkspaceKey): void {
  try {
    localStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceKey);
  } catch {
    // Ignore storage quota errors
  }
}

function saveWorkspaceSnapshot(workspaceKey: WorkspaceKey, snapshot: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(getWorkspaceStorageKey(workspaceKey), JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

function parseTimestampMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function ensureSystemFolders(folders: Folder[]): Folder[] {
  const cvTemplate = DEFAULT_FOLDERS.find((f) => f.id === CV_GENERATION_FOLDER_ID);
  if (!cvTemplate) return folders;
  let found = false;
  const normalized = folders.map((f) => {
    if (f.id === CV_GENERATION_FOLDER_ID || f.name.trim().toLowerCase() === 'cv generation') {
      found = true;
      return {
        ...f,
        id: f.id === CV_GENERATION_FOLDER_ID ? f.id : f.id,
        name: 'Cv Generation',
        isDefault: true,
        isSystem: true,
      };
    }
    return f;
  });
  return found ? normalized : [...normalized, cvTemplate];
}

interface NavigateOptions {
  noteId?: string | null;
  folderId?: string | null;
  replace?: boolean;
  cursorTarget?: EditorCursorTarget | null;
}

interface PendingUnlock {
  noteId: string;
  targetScreen: ScreenName;
  options?: NavigateOptions;
  noteTitle: string;
}

interface NotesContextValue {
  screen: ScreenName;
  navigate: (next: ScreenName, options?: NavigateOptions) => void;
  goBack: () => void;
  registerBackHandler: (handler: () => boolean) => () => void;
  activeNoteId: string | null;
  activeFolderId: string | null;
  activeCursorTarget: EditorCursorTarget | null;
  notes: Note[];
  activeNotes: Note[];
  pinnedNotes: Note[];
  favoriteNotes: Note[];
  archivedNotes: Note[];
  trashedNotes: Note[];
  folders: Folder[];
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  noteFontSize: NoteFontSize;
  setNoteFontSize: (size: NoteFontSize) => void;
  isAdmin: boolean;
  aboutConfig: AboutAppConfig;
  aboutSyncError: string | null;
  aboutSaving: boolean;
  updateAdminAboutConfig: (
    next: Pick<AboutAppConfig, 'ceo' | 'team' | 'socials'>
  ) => Promise<boolean>;
  textToolsConfig: TextToolsConfig;
  textToolsSyncError: string | null;
  textToolsSaving: boolean;
  updateAdminTextToolsConfig: (
    nextTools: Record<TextToolId, TextToolRule>
  ) => Promise<boolean>;
  selectedTextTools: TextToolId[];
  toggleSelectedTextTool: (id: TextToolId) => boolean;
  resetSelectedTextTools: () => void;
  appControlsConfig: AppControlsConfig;
  appControlsSyncError: string | null;
  appControlsSaving: boolean;
  updateAdminAppControlsConfig: (
    next: Partial<Pick<AppControlsConfig, 'announcement' | 'homeAdBanner'>>
  ) => Promise<boolean>;
  notePin: string | null;
  setNotePin: (pin: string | null) => void;
  noteLockMethod: NoteLockMethod;
  enableFingerprintLock: () => void;
  disableNoteLock: () => void;
  biometricSupported: boolean;
  biometryLabel: string;
  unlockedNoteIds: string[];
  pendingUnlock: PendingUnlock | null;
  confirmPendingUnlock: () => void;
  cancelPendingUnlock: () => void;
  unlockNoteSession: (noteId: string) => void;
  lockNoteSession: (noteId: string) => void;
  toggleLockNote: (noteId: string) => void;
  account: UserAccount;
  authLoading: boolean;
  authError: string | null;
  signInGoogleAccount: () => Promise<void>;
  signOutGoogleAccount: () => Promise<void>;
  updateOfflineProfile: (patch: { name?: string; photoUrl?: string }) => void;
  recentSearches: string[];
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
  completeOnboarding: () => void;
  createNote: (partial?: Partial<Note>) => Note | null;
  updateNote: (id: string, patch: Partial<Note>) => void;
  togglePinNote: (id: string) => void;
  toggleFavoriteNote: (id: string) => void;
  moveNoteToFolder: (id: string, folderId: string) => void;
  archiveNote: (id: string) => void;
  restoreArchivedNote: (id: string) => void;
  deleteNote: (id: string) => void;
  restoreDeletedNote: (id: string) => void;
  permanentlyDeleteNote: (id: string) => void;
  emptyTrash: () => void;
  createFolder: (name: string) => Folder | null;
  renameFolder: (id: string, name: string) => void;
  deleteFolder: (id: string) => void;
  getFolderById: (id: string) => Folder | undefined;
  getNoteById: (id: string) => Note | undefined;
  getFolderNoteCount: (folderId: string) => number;
  resetLocalData: () => void;
  toast: ToastMessage | null;
  showToast: (text: string, variant?: 'default' | 'danger', undoAction?: () => void) => void;
  dismissToast: () => void;
}

function buildDefaultWorkspaceSnapshot(workspaceKey: WorkspaceKey): WorkspaceSnapshot {
  const isGoogleWorkspace = workspaceKey.startsWith('uid:');
  return {
    version: 1,
    // Google accounts start clean so another user's starter/local notes never appear to leak in.
    notes: isGoogleWorkspace ? [] : [...INITIAL_NOTES],
    folders: ensureSystemFolders([...DEFAULT_FOLDERS]),
    theme: 'system',
    noteFontSize: NOTE_FONT_SIZE_DEFAULT,
    notePin: null,
    noteLockMethod: null,
    recentSearches: [...INITIAL_RECENT_SEARCHES],
    selectedTextTools: [...DEFAULT_SELECTED_TEXT_TOOLS],
    seededDefaultStoryV1: true,
    updatedAt: '',
    driveFileId: null,
    lastSyncedAt: null,
  };
}

function normalizeWorkspaceSnapshot(
  raw: (Partial<Omit<WorkspaceSnapshot, 'version'>> & Partial<DriveBackupPayload>) | null | undefined,
  workspaceKey: WorkspaceKey,
  options?: { allowStorySeed?: boolean }
): WorkspaceSnapshot {
  const fallback = buildDefaultWorkspaceSnapshot(workspaceKey);
  if (!raw || typeof raw !== 'object') {
    return fallback;
  }

  const rawFolders: Folder[] = Array.isArray(raw.folders)
    ? [...raw.folders]
    : [...fallback.folders];
  const loadedFolders = ensureSystemFolders(rawFolders);
  let loadedNotes: Note[] = Array.isArray(raw.notes)
    ? [...raw.notes]
    : [...fallback.notes];

  if (options?.allowStorySeed && workspaceKey === 'offline' && !raw.seededDefaultStoryV1) {
    const existingMyNotesFolder = loadedFolders.find(
      (f) =>
        f.id === DEFAULT_MY_NOTES_FOLDER_ID ||
        f.name.trim().toLowerCase() === 'my notes'
    );
    const targetFolderId = existingMyNotesFolder
      ? existingMyNotesFolder.id
      : DEFAULT_MY_NOTES_FOLDER_ID;
    if (!existingMyNotesFolder) {
      loadedFolders.unshift(DEFAULT_FOLDERS[0]);
    }
    if (!loadedNotes.some((n) => n.id === FEATURED_STORY_NOTE_ID)) {
      loadedNotes.unshift(createFeaturedStoryNote(targetFolderId));
    }
  }

  // Upgrade unmodified legacy featured story versions to the latest 52-proverb story
  loadedNotes = loadedNotes.map((n) => {
    if (
      n.id === FEATURED_STORY_NOTE_ID &&
      LEGACY_FEATURED_STORY_TITLES.includes(n.title.trim())
    ) {
      const fresh = createFeaturedStoryNote(n.folderId);
      return {
        ...fresh,
        isPinned: n.isPinned,
        isFavorite: n.isFavorite,
        isArchived: n.isArchived,
        isDeleted: n.isDeleted,
        deletedAt: n.deletedAt,
      };
    }
    return n;
  });

  const fallbackNow = Date.now();
  const fallbackIso = new Date(fallbackNow).toISOString();
  const cleanedNotes: Note[] = loadedNotes
    .map((n) =>
      n.isDeleted && !n.deletedAt
        ? { ...n, deletedAt: n.updatedAt || fallbackIso }
        : n
    )
    .filter((n) => !(n.isDeleted && isTrashExpired(n.deletedAt, fallbackNow)));

  const normalizedPin = typeof raw.notePin === 'string' && raw.notePin ? raw.notePin : null;
  const normalizedLockMethod: NoteLockMethod =
    raw.noteLockMethod === 'pin' || raw.noteLockMethod === 'fingerprint'
      ? raw.noteLockMethod
      : raw.noteLockMethod === null
      ? null
      : normalizedPin
      ? 'pin'
      : null;

  return {
    version: 1,
    notes: cleanedNotes,
    folders: loadedFolders,
    theme:
      raw.theme === 'light' ||
      raw.theme === 'sage' ||
      raw.theme === 'dark' ||
      raw.theme === 'system'
        ? raw.theme
        : 'system',
    noteFontSize: normalizeNoteFontSize(raw.noteFontSize),
    notePin: normalizedPin,
    noteLockMethod: normalizedLockMethod,
    recentSearches: Array.isArray(raw.recentSearches) ? [...raw.recentSearches] : [],
    selectedTextTools: Array.isArray(raw.selectedTextTools)
      ? normalizeSelectedTextTools(raw.selectedTextTools)
      : [...DEFAULT_SELECTED_TEXT_TOOLS],
    seededDefaultStoryV1: true,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
    driveFileId: typeof raw.driveFileId === 'string' ? raw.driveFileId : null,
    lastSyncedAt: typeof raw.lastSyncedAt === 'string' ? raw.lastSyncedAt : null,
  };
}

function loadWorkspaceSnapshot(workspaceKey: WorkspaceKey): WorkspaceSnapshot {
  try {
    const raw = localStorage.getItem(getWorkspaceStorageKey(workspaceKey));
    if (!raw) {
      return buildDefaultWorkspaceSnapshot(workspaceKey);
    }
    const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>;
    return normalizeWorkspaceSnapshot(parsed, workspaceKey, {
      allowStorySeed: workspaceKey === 'offline',
    });
  } catch {
    return buildDefaultWorkspaceSnapshot(workspaceKey);
  }
}

function normalizeLegacyAccount(saved: UserAccount | undefined): UserAccount {
  const offlineFallback = buildOfflineAccount();
  if (
    !saved ||
    (!saved.uid &&
      saved.name === 'Riyad Islam' &&
      saved.email === APP_CONFIG.adminEmail)
  ) {
    return offlineFallback;
  }
  const isGuest = saved.uid ? false : saved.isGuest !== false;
  if (isGuest) {
    const normalizedName =
      !saved.name || saved.name === 'Guest Account' ? offlineFallback.name : saved.name;
    return {
      ...offlineFallback,
      ...saved,
      name: normalizedName,
      photoUrl: saved.photoUrl || offlineFallback.photoUrl,
      isGuest: true,
    };
  }
  return {
    ...INITIAL_ACCOUNT,
    ...saved,
    isGuest: false,
  };
}

interface InitialBootstrap {
  workspaceKey: WorkspaceKey;
  snapshot: WorkspaceSnapshot;
  account: UserAccount;
  hasOnboarded: boolean;
}

function loadInitialBootstrap(): InitialBootstrap {
  let hasOnboarded = readStoredHasOnboarded();

  try {
    const alreadyMigrated = localStorage.getItem(LEGACY_MIGRATED_KEY) === '1';
    if (!alreadyMigrated) {
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw) as LegacyPersistedState;
        const legacyAccount = normalizeLegacyAccount(legacyParsed.account);
        const targetKey = getWorkspaceKeyForAccount(legacyAccount);
        const existingTarget = localStorage.getItem(getWorkspaceStorageKey(targetKey));

        if (legacyParsed.hasOnboarded && !hasOnboarded) {
          hasOnboarded = true;
          writeStoredHasOnboarded(true);
        }

        if (!existingTarget) {
          const migratedSnapshot = normalizeWorkspaceSnapshot(
            {
              notes: legacyParsed.notes,
              folders: legacyParsed.folders,
              theme: legacyParsed.theme,
              noteFontSize: legacyParsed.noteFontSize,
              notePin: legacyParsed.notePin,
              noteLockMethod: legacyParsed.noteLockMethod,
              recentSearches: legacyParsed.recentSearches,
              selectedTextTools: loadSelectedTextTools(),
              seededDefaultStoryV1: legacyParsed.seededDefaultStoryV1,
              updatedAt: new Date().toISOString(),
            },
            targetKey,
            { allowStorySeed: targetKey === 'offline' }
          );
          saveWorkspaceSnapshot(targetKey, migratedSnapshot);
        }
        saveActiveWorkspaceKey(targetKey);
        localStorage.setItem(LEGACY_MIGRATED_KEY, '1');

        return {
          workspaceKey: targetKey,
          snapshot: loadWorkspaceSnapshot(targetKey),
          account: legacyAccount,
          hasOnboarded,
        };
      }
      localStorage.setItem(LEGACY_MIGRATED_KEY, '1');
    }
  } catch {
    // Ignore legacy migration errors and proceed with isolated workspace load
  }

  // Never assume a cached Google uid is still signed in on boot; Firebase Auth will activate it immediately.
  const bootKey: WorkspaceKey = 'offline';
  return {
    workspaceKey: bootKey,
    snapshot: loadWorkspaceSnapshot(bootKey),
    account: buildOfflineAccount(),
    hasOnboarded,
  };
}

interface HistoryEntry {
  screen: ScreenName;
  noteId: string | null;
  folderId: string | null;
  cursorTarget?: EditorCursorTarget | null;
}

const ACCOUNT_SCOPED_SCREENS = new Set<ScreenName>([
  'note-details',
  'edit-note',
  'create-note',
  'folder-details',
]);

const NotesContext = createContext<NotesContextValue | undefined>(undefined);

export function NotesProvider({ children }: { children: React.ReactNode }) {
  const [initial] = useState<InitialBootstrap>(() => loadInitialBootstrap());

  const [notes, setNotes] = useState<Note[]>(initial.snapshot.notes);
  const [folders, setFolders] = useState<Folder[]>(initial.snapshot.folders);
  const [theme, setThemeState] = useState<ThemePreference>(initial.snapshot.theme);
  const [noteFontSize, setNoteFontSizeState] = useState<NoteFontSize>(
    initial.snapshot.noteFontSize
  );
  const [notePin, setNotePinState] = useState<string | null>(initial.snapshot.notePin);
  const [noteLockMethod, setNoteLockMethodState] = useState<NoteLockMethod>(
    initial.snapshot.noteLockMethod
  );
  const [biometricSupported, setBiometricSupported] = useState<boolean>(false);
  const [biometryLabel, setBiometryLabel] = useState<string>('Fingerprint');
  const [unlockedNoteIds, setUnlockedNoteIds] = useState<string[]>([]);
  const [pendingUnlock, setPendingUnlock] = useState<PendingUnlock | null>(null);
  const pendingUnlockRef = useRef<PendingUnlock | null>(null);
  pendingUnlockRef.current = pendingUnlock;
  const biometricUnlockingRef = useRef(false);

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const [account, setAccount] = useState<UserAccount>(initial.account);
  const [recentSearches, setRecentSearches] = useState<string[]>(
    initial.snapshot.recentSearches
  );
  const [hasOnboarded, setHasOnboarded] = useState<boolean>(initial.hasOnboarded);
  const [aboutConfig, setAboutConfig] = useState<AboutAppConfig>(() => loadCachedAboutConfig());
  const [aboutSyncError, setAboutSyncError] = useState<string | null>(null);
  const [aboutSaving, setAboutSaving] = useState(false);
  const [textToolsConfig, setTextToolsConfig] = useState<TextToolsConfig>(() =>
    loadCachedTextToolsConfig()
  );
  const [selectedTextTools, setSelectedTextTools] = useState<TextToolId[]>(
    initial.snapshot.selectedTextTools
  );
  const [textToolsSyncError, setTextToolsSyncError] = useState<string | null>(null);
  const [textToolsSaving, setTextToolsSaving] = useState(false);
  const [appControlsConfig, setAppControlsConfig] = useState<AppControlsConfig>(() =>
    loadCachedAppControlsConfig()
  );
  const [appControlsSyncError, setAppControlsSyncError] = useState<string | null>(null);
  const [appControlsSaving, setAppControlsSaving] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [history, setHistory] = useState<HistoryEntry[]>([
    {
      screen: initial.hasOnboarded ? 'home' : 'splash',
      noteId: null,
      folderId: null,
    },
  ]);

  const [toast, setToast] = useState<ToastMessage | null>(null);

  const historyRef = useRef<HistoryEntry[]>(history);
  historyRef.current = history;
  const backHandlersRef = useRef<Array<{ id: number; fn: () => boolean }>>([]);
  const backHandlerSeqRef = useRef(0);
  const ignoreNextPopRef = useRef(false);
  const lastExitPressRef = useRef(0);

  const activeWorkspaceKeyRef = useRef<WorkspaceKey>(initial.workspaceKey);
  const driveFileIdRef = useRef<string | null>(initial.snapshot.driveFileId || null);
  const lastSyncedAtRef = useRef<string | null>(initial.snapshot.lastSyncedAt || null);
  const workspaceUpdatedAtRef = useRef<string>(initial.snapshot.updatedAt || '');
  const dirtyForDriveRef = useRef(false);
  const skipNextPersistRef = useRef(true);
  const driveSyncTimerRef = useRef<number | null>(null);
  const driveSyncInFlightRef = useRef(false);
  const drivePullInFlightForRef = useRef<string | null>(null);
  const syncGenerationRef = useRef(0);

  const latestWorkspaceDataRef = useRef({
    notes,
    folders,
    theme,
    noteFontSize,
    notePin,
    noteLockMethod,
    recentSearches,
    selectedTextTools,
  });
  latestWorkspaceDataRef.current = {
    notes,
    folders,
    theme,
    noteFontSize,
    notePin,
    noteLockMethod,
    recentSearches,
    selectedTextTools,
  };

  const buildCurrentSnapshot = useCallback(
    (overrides?: Partial<WorkspaceSnapshot>): WorkspaceSnapshot => {
      const data = latestWorkspaceDataRef.current;
      return {
        version: 1,
        notes: data.notes,
        folders: data.folders,
        theme: data.theme,
        noteFontSize: data.noteFontSize,
        notePin: data.notePin,
        noteLockMethod: data.noteLockMethod,
        recentSearches: data.recentSearches,
        selectedTextTools: data.selectedTextTools,
        seededDefaultStoryV1: true,
        updatedAt: workspaceUpdatedAtRef.current,
        driveFileId: driveFileIdRef.current,
        lastSyncedAt: lastSyncedAtRef.current,
        ...overrides,
      };
    },
    []
  );

  const buildDriveBackupPayload = useCallback(
    (snapshot: WorkspaceSnapshot): DriveBackupPayload => ({
      version: 1,
      app: APP_CONFIG.appName,
      updatedAt: snapshot.updatedAt || new Date().toISOString(),
      notes: snapshot.notes,
      folders: snapshot.folders,
      theme: snapshot.theme,
      noteFontSize: snapshot.noteFontSize,
      notePin: snapshot.notePin,
      noteLockMethod: snapshot.noteLockMethod,
      recentSearches: snapshot.recentSearches,
      selectedTextTools: snapshot.selectedTextTools,
    }),
    []
  );

  const clearScheduledDriveSync = useCallback(() => {
    if (driveSyncTimerRef.current !== null) {
      window.clearTimeout(driveSyncTimerRef.current);
      driveSyncTimerRef.current = null;
    }
  }, []);

  const pushWorkspaceToDrive = useCallback(
    async (
      workspaceKey: WorkspaceKey,
      snapshot: WorkspaceSnapshot,
      options?: { accessToken?: string; generation?: number; timeoutMs?: number }
    ): Promise<boolean> => {
      if (!workspaceKey.startsWith('uid:')) return false;
      const token = options?.accessToken || getCachedDriveAccessToken();
      if (!token) return false;
      if (!snapshot.updatedAt) return false;

      const gen = options?.generation ?? syncGenerationRef.current;
      const uploadTask = upsertDriveBackupJson(
        APP_CONFIG.backupFileName,
        buildDriveBackupPayload(snapshot),
        {
          fileId: snapshot.driveFileId || null,
          accessToken: token,
        }
      );

      try {
        const result = options?.timeoutMs
          ? await Promise.race([
              uploadTask,
              new Promise<null>((resolve) =>
                window.setTimeout(() => resolve(null), options.timeoutMs)
              ),
            ])
          : await uploadTask;

        if (!result) return false;

        // Always persist Drive file metadata to the target workspace's own local slot if still same generation.
        if (gen === syncGenerationRef.current && activeWorkspaceKeyRef.current === workspaceKey) {
          driveFileIdRef.current = result.fileId || driveFileIdRef.current;
          lastSyncedAtRef.current = result.modifiedTime || new Date().toISOString();
          if (workspaceUpdatedAtRef.current === snapshot.updatedAt) {
            dirtyForDriveRef.current = false;
          }
          saveWorkspaceSnapshot(
            workspaceKey,
            buildCurrentSnapshot({
              driveFileId: driveFileIdRef.current,
              lastSyncedAt: lastSyncedAtRef.current,
            })
          );
        } else {
          const savedTarget = loadWorkspaceSnapshot(workspaceKey);
          saveWorkspaceSnapshot(workspaceKey, {
            ...savedTarget,
            driveFileId: result.fileId || savedTarget.driveFileId || null,
            lastSyncedAt: result.modifiedTime || new Date().toISOString(),
          });
        }
        return true;
      } catch {
        // Silent background failure (offline, expired token, or Drive unreachable).
        // Local workspace snapshot remains safely stored and will sync on next sign-in.
        return false;
      }
    },
    [buildCurrentSnapshot, buildDriveBackupPayload]
  );

  const scheduleDriveSync = useCallback(() => {
    const key = activeWorkspaceKeyRef.current;
    if (!key.startsWith('uid:')) return;
    if (!hasDriveAccessToken()) return;
    clearScheduledDriveSync();
    driveSyncTimerRef.current = window.setTimeout(() => {
      driveSyncTimerRef.current = null;
      const currentKey = activeWorkspaceKeyRef.current;
      if (!currentKey.startsWith('uid:') || !dirtyForDriveRef.current || !hasDriveAccessToken()) {
        return;
      }
      if (driveSyncInFlightRef.current) {
        scheduleDriveSync();
        return;
      }
      driveSyncInFlightRef.current = true;
      const gen = syncGenerationRef.current;
      const snap = buildCurrentSnapshot();
      void pushWorkspaceToDrive(currentKey, snap, { generation: gen }).finally(() => {
        driveSyncInFlightRef.current = false;
        if (
          dirtyForDriveRef.current &&
          activeWorkspaceKeyRef.current === currentKey &&
          hasDriveAccessToken()
        ) {
          scheduleDriveSync();
        }
      });
    }, DRIVE_SYNC_DEBOUNCE_MS);
  }, [buildCurrentSnapshot, clearScheduledDriveSync, pushWorkspaceToDrive]);

  const applyWorkspaceSnapshotToState = useCallback(
    (workspaceKey: WorkspaceKey, snapshot: WorkspaceSnapshot) => {
      skipNextPersistRef.current = true;
      driveFileIdRef.current = snapshot.driveFileId || null;
      lastSyncedAtRef.current = snapshot.lastSyncedAt || null;
      workspaceUpdatedAtRef.current = snapshot.updatedAt || '';
      dirtyForDriveRef.current = false;
      latestWorkspaceDataRef.current = {
        notes: snapshot.notes,
        folders: snapshot.folders,
        theme: snapshot.theme,
        noteFontSize: snapshot.noteFontSize,
        notePin: snapshot.notePin,
        noteLockMethod: snapshot.noteLockMethod,
        recentSearches: snapshot.recentSearches,
        selectedTextTools: snapshot.selectedTextTools,
      };
      setNotes(snapshot.notes);
      setFolders(snapshot.folders);
      setThemeState(snapshot.theme);
      setNoteFontSizeState(snapshot.noteFontSize);
      setNotePinState(snapshot.notePin);
      setNoteLockMethodState(snapshot.noteLockMethod);
      setRecentSearches(snapshot.recentSearches);
      setSelectedTextTools(snapshot.selectedTextTools);
      saveWorkspaceSnapshot(workspaceKey, snapshot);
    },
    []
  );

  const switchToWorkspace = useCallback(
    (nextKey: WorkspaceKey, nextAccount: UserAccount) => {
      const prevKey = activeWorkspaceKeyRef.current;
      setAccount(nextAccount);

      if (prevKey === nextKey) {
        return;
      }

      clearScheduledDriveSync();
      syncGenerationRef.current += 1;
      drivePullInFlightForRef.current = null;

      // Flush outgoing workspace immediately to its own isolated storage slot.
      saveWorkspaceSnapshot(prevKey, buildCurrentSnapshot());

      const nextSnapshot = loadWorkspaceSnapshot(nextKey);
      activeWorkspaceKeyRef.current = nextKey;
      saveActiveWorkspaceKey(nextKey);

      setUnlockedNoteIds([]);
      pendingUnlockRef.current = null;
      setPendingUnlock(null);

      applyWorkspaceSnapshotToState(nextKey, nextSnapshot);

      const currScreen = historyRef.current[historyRef.current.length - 1]?.screen;
      if (currScreen && ACCOUNT_SCOPED_SCREENS.has(currScreen)) {
        if (typeof window !== 'undefined') {
          window.history.replaceState({ notesDepth: 0 }, '');
        }
        setHistory([{ screen: 'home', noteId: null, folderId: null }]);
      }
    },
    [applyWorkspaceSnapshotToState, buildCurrentSnapshot, clearScheduledDriveSync]
  );

  const pullAndMergeFromDrive = useCallback(
    async (uid: string, explicitAccessToken?: string) => {
      const workspaceKey: WorkspaceKey = `uid:${uid}`;
      const token = explicitAccessToken || getCachedDriveAccessToken();
      if (!token) return;
      if (activeWorkspaceKeyRef.current !== workspaceKey) return;

      const pullId = `${workspaceKey}:${token.slice(-12)}`;
      if (drivePullInFlightForRef.current === pullId) return;
      drivePullInFlightForRef.current = pullId;

      const gen = syncGenerationRef.current;

      try {
        const remote = await downloadDriveBackupJson<DriveBackupPayload>(
          APP_CONFIG.backupFileName,
          token
        );

        if (gen !== syncGenerationRef.current || activeWorkspaceKeyRef.current !== workspaceKey) {
          return;
        }

        const localSnapshot = buildCurrentSnapshot();

        if (remote?.data && typeof remote.data === 'object') {
          const remoteUpdatedAt =
            (typeof remote.data.updatedAt === 'string' && remote.data.updatedAt) ||
            remote.modifiedTime ||
            new Date().toISOString();
          const remoteMs = parseTimestampMs(remoteUpdatedAt);
          const localMs = parseTimestampMs(localSnapshot.updatedAt);

          if (!localSnapshot.updatedAt || remoteMs > localMs) {
            const hydrated = normalizeWorkspaceSnapshot(
              {
                ...remote.data,
                updatedAt: remoteUpdatedAt,
                driveFileId: remote.fileId,
                lastSyncedAt: remote.modifiedTime || new Date().toISOString(),
              },
              workspaceKey
            );
            applyWorkspaceSnapshotToState(workspaceKey, hydrated);
            return;
          }

          driveFileIdRef.current = remote.fileId;
          lastSyncedAtRef.current = remote.modifiedTime || new Date().toISOString();
          saveWorkspaceSnapshot(
            workspaceKey,
            buildCurrentSnapshot({
              driveFileId: remote.fileId,
              lastSyncedAt: lastSyncedAtRef.current,
            })
          );

          if (localMs > remoteMs && localSnapshot.updatedAt) {
            await pushWorkspaceToDrive(
              workspaceKey,
              buildCurrentSnapshot({ driveFileId: remote.fileId }),
              { accessToken: token, generation: gen }
            );
          }
          return;
        }

        // No backup file exists yet in this Google account's Drive.
        // If this local workspace already has edits/content, upload it now.
        if (localSnapshot.updatedAt) {
          await pushWorkspaceToDrive(workspaceKey, localSnapshot, {
            accessToken: token,
            generation: gen,
          });
        }
      } catch {
        // Silent failure when offline or token unavailable; local isolated data stays intact.
      } finally {
        if (drivePullInFlightForRef.current === pullId) {
          drivePullInFlightForRef.current = null;
        }
      }
    },
    [applyWorkspaceSnapshotToState, buildCurrentSnapshot, pushWorkspaceToDrive]
  );

  const currentEntry = history[history.length - 1];
  const screen = currentEntry.screen;
  const activeNoteId = currentEntry.noteId;
  const activeFolderId = currentEntry.folderId;
  const activeCursorTarget = currentEntry.cursorTarget ?? null;

  useEffect(() => {
    const workspaceKey = activeWorkspaceKeyRef.current;

    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      saveWorkspaceSnapshot(workspaceKey, buildCurrentSnapshot());
      return;
    }

    const nextUpdatedAt = new Date().toISOString();
    workspaceUpdatedAtRef.current = nextUpdatedAt;
    const snapshot = buildCurrentSnapshot({ updatedAt: nextUpdatedAt });
    saveWorkspaceSnapshot(workspaceKey, snapshot);

    if (workspaceKey.startsWith('uid:')) {
      dirtyForDriveRef.current = true;
      scheduleDriveSync();
    }
  }, [
    notes,
    folders,
    theme,
    noteFontSize,
    notePin,
    noteLockMethod,
    recentSearches,
    selectedTextTools,
    buildCurrentSnapshot,
    scheduleDriveSync,
  ]);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const flushIfDirty = () => {
      const key = activeWorkspaceKeyRef.current;
      if (!key.startsWith('uid:') || !dirtyForDriveRef.current || !hasDriveAccessToken()) {
        return;
      }
      clearScheduledDriveSync();
      void pushWorkspaceToDrive(key, buildCurrentSnapshot(), {
        generation: syncGenerationRef.current,
      });
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushIfDirty();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushIfDirty);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushIfDirty);
      clearScheduledDriveSync();
    };
  }, [buildCurrentSnapshot, clearScheduledDriveSync, pushWorkspaceToDrive]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'sage' | 'dark' =
    theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.classList.toggle('sage', resolvedTheme === 'sage');
  }, [resolvedTheme]);


  useEffect(() => {
    document.documentElement.removeAttribute('data-palette');
  }, []);

  useEffect(() => {
    const normalized = normalizeNoteFontSize(noteFontSize);
    document.documentElement.style.setProperty('--note-font-size', `${normalized}px`);
  }, [noteFontSize]);

  useEffect(() => {
    const unsubscribe = initFirebaseAuth((user, hasDriveToken) => {
      if (user) {
        setAuthError(null);
        const nextAccount: UserAccount = {
          uid: user.uid,
          name: user.displayName || user.email?.split('@')[0] || 'Google User',
          email: user.email || '',
          photoUrl: user.photoURL || '',
          emailVerified: Boolean(user.emailVerified),
          isGuest: false,
        };
        switchToWorkspace(`uid:${user.uid}`, nextAccount);
        if (hasDriveToken) {
          void pullAndMergeFromDrive(user.uid);
        }
      } else {
        switchToWorkspace('offline', buildOfflineAccount());
      }
    });
    return () => unsubscribe();
  }, [pullAndMergeFromDrive, switchToWorkspace]);

  useEffect(() => {
    const unsubscribe = subscribeAboutAppConfig((config, _syncState, errMsg) => {
      setAboutConfig(config);
      setAboutSyncError(errMsg || null);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeTextToolsConfig((config, _syncState, errMsg) => {
      setTextToolsConfig(config || DEFAULT_TEXT_TOOLS_CONFIG);
      setTextToolsSyncError(errMsg || null);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeAppControlsConfig((config, _syncState, errMsg) => {
      setAppControlsConfig(config || DEFAULT_APP_CONTROLS_CONFIG);
      setAppControlsSyncError(errMsg || null);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    let cleanupListener: (() => void) | null = null;

    void checkBiometricAvailability().then((status) => {
      if (!active) return;
      setBiometricSupported(status.available);
      setBiometryLabel(status.label);
    });

    void subscribeBiometryChange((status) => {
      if (!active) return;
      setBiometricSupported(status.available);
      setBiometryLabel(status.label);
    }).then((unsub) => {
      if (!active) {
        unsub?.();
      } else {
        cleanupListener = unsub;
      }
    });

    return () => {
      active = false;
      cleanupListener?.();
    };
  }, []);

  const isAdmin = useMemo(() => isAdminAccount(account), [account]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const refreshNow = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', refreshNow);
    const hourlyTimer = window.setInterval(() => setNowMs(Date.now()), 60 * 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', refreshNow);
      window.clearInterval(hourlyTimer);
    };
  }, []);

  useEffect(() => {
    setNotes((prev) => {
      const hasExpired = prev.some(
        (n) => n.isDeleted && isTrashExpired(n.deletedAt, nowMs)
      );
      if (!hasExpired) return prev;
      return prev.filter(
        (n) => !(n.isDeleted && isTrashExpired(n.deletedAt, nowMs))
      );
    });
  }, [nowMs]);

  useEffect(() => {
    if (!toast) return;
    const duration = toast.undoAction ? 4000 : 2600;
    const timer = window.setTimeout(() => setToast(null), duration);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback(
    (text: string, variant: 'default' | 'danger' = 'default', undoAction?: () => void) => {
      setToast({ id: generateId('toast'), text, variant, undoAction });
    },
    []
  );

  const dismissToast = useCallback(() => setToast(null), []);


  const signInGoogleAccount = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      // Best-effort flush if switching directly from another active Google session.
      const outgoingKey = activeWorkspaceKeyRef.current;
      if (outgoingKey.startsWith('uid:') && dirtyForDriveRef.current && hasDriveAccessToken()) {
        clearScheduledDriveSync();
        await pushWorkspaceToDrive(outgoingKey, buildCurrentSnapshot(), {
          generation: syncGenerationRef.current,
          timeoutMs: DRIVE_SIGNOUT_FLUSH_TIMEOUT_MS,
        });
      }

      const { user, accessToken } = await signInWithGoogle(false, true);
      const nextAccount: UserAccount = {
        uid: user.uid,
        name: user.displayName || user.email?.split('@')[0] || 'Google User',
        email: user.email || '',
        photoUrl: user.photoURL || '',
        emailVerified: Boolean(user.emailVerified),
        isGuest: false,
      };
      switchToWorkspace(`uid:${user.uid}`, nextAccount);
      void pullAndMergeFromDrive(user.uid, accessToken || undefined);
      showToast(`Signed in as ${user.displayName || user.email || 'Google User'}`);
    } catch (err) {
      const errObj = err as { code?: string; message?: string };
      const rawMsg = (errObj?.message || '').toLowerCase();
      const isCancelled =
        errObj?.code === 'USER_CANCELLED' ||
        rawMsg.includes('popup-closed') ||
        rawMsg.includes('cancel');
      const detail = errObj?.message || errObj?.code || '';
      if (isCancelled) {
        setAuthError(null);
        showToast('Sign-in cancelled', 'danger');
      } else {
        const message = detail || 'Could not sign in with Google';
        setAuthError(message);
        const shortDetail = message.length > 72 ? `${message.slice(0, 72)}...` : message;
        showToast(`Sign-in failed: ${shortDetail}`, 'danger');
      }
    } finally {
      setAuthLoading(false);
    }
  }, [
    buildCurrentSnapshot,
    clearScheduledDriveSync,
    pullAndMergeFromDrive,
    pushWorkspaceToDrive,
    showToast,
    switchToWorkspace,
  ]);

  const signOutGoogleAccount = useCallback(async () => {
    try {
      setAuthError(null);
      clearScheduledDriveSync();

      const outgoingKey = activeWorkspaceKeyRef.current;
      saveWorkspaceSnapshot(outgoingKey, buildCurrentSnapshot());
      if (outgoingKey.startsWith('uid:') && dirtyForDriveRef.current && hasDriveAccessToken()) {
        await pushWorkspaceToDrive(outgoingKey, buildCurrentSnapshot(), {
          generation: syncGenerationRef.current,
          timeoutMs: DRIVE_SIGNOUT_FLUSH_TIMEOUT_MS,
        });
      }

      await signOutGoogle();
      switchToWorkspace('offline', buildOfflineAccount());
      showToast('Signed out · Switched to Offline Profile');
    } catch {
      showToast('Could not sign out', 'danger');
    }
  }, [
    buildCurrentSnapshot,
    clearScheduledDriveSync,
    pushWorkspaceToDrive,
    showToast,
    switchToWorkspace,
  ]);

  const updateOfflineProfile = useCallback(
    (patch: { name?: string; photoUrl?: string }) => {
      const current = loadOfflineProfile();
      const next: OfflineProfileData = {
        name:
          patch.name !== undefined
            ? patch.name.trim() || INITIAL_ACCOUNT.name
            : current.name,
        photoUrl: patch.photoUrl !== undefined ? patch.photoUrl : current.photoUrl,
      };
      saveOfflineProfile(next);
      setAccount((prev) =>
        prev.isGuest === false
          ? prev
          : {
              ...prev,
              name: next.name,
              photoUrl: next.photoUrl,
              isGuest: true,
            }
      );
      showToast('Offline profile saved');
    },
    [showToast]
  );

  const activeNotes = useMemo(
    () =>
      notes
        .filter((n) => !n.isArchived && !n.isDeleted)
        .sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        }),
    [notes]
  );

  const registerBackHandler = useCallback((fn: () => boolean) => {
    const id = ++backHandlerSeqRef.current;
    backHandlersRef.current.push({ id, fn });
    return () => {
      backHandlersRef.current = backHandlersRef.current.filter((item) => item.id !== id);
    };
  }, []);

  const performNavigate = useCallback(
    (next: ScreenName, options?: NavigateOptions) => {
      const prev = historyRef.current;
      const current = prev[prev.length - 1];
      const nextEntry: HistoryEntry = {
        screen: next,
        noteId: options?.noteId !== undefined ? options.noteId : current.noteId,
        folderId: options?.folderId !== undefined ? options.folderId : current.folderId,
        cursorTarget: options?.cursorTarget ?? null,
      };

      const topTabs: ScreenName[] = ['home', 'favorites', 'settings'];
      if (topTabs.includes(next) && !options?.replace) {
        if (typeof window !== 'undefined') {
          window.history.replaceState({ notesDepth: 0 }, '');
        }
        setHistory([{ screen: next, noteId: null, folderId: null }]);
      } else if (options?.replace) {
        setHistory((curr) => [...curr.slice(0, -1), nextEntry]);
      } else if (
        current.screen !== nextEntry.screen ||
        current.noteId !== nextEntry.noteId ||
        current.folderId !== nextEntry.folderId
      ) {
        if (typeof window !== 'undefined') {
          window.history.pushState({ notesDepth: prev.length }, '');
        }
        setHistory((curr) => [...curr, nextEntry]);
      }
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    },
    []
  );

  const navigate = useCallback(
    (next: ScreenName, options?: NavigateOptions) => {
      if (
        (next === 'note-details' || next === 'edit-note') &&
        options?.noteId
      ) {
        const targetNote = notes.find((n) => n.id === options.noteId);
        const lockConfigured =
          noteLockMethod === 'fingerprint' ||
          (noteLockMethod === 'pin' && Boolean(notePin));
        if (
          targetNote?.isLocked &&
          lockConfigured &&
          !unlockedNoteIds.includes(targetNote.id)
        ) {
          const noteTitle = targetNote.title.trim() || 'Locked Note';
          if (noteLockMethod === 'fingerprint') {
            if (!biometricSupported) {
              showToast(
                `${biometryLabel} is unavailable on this device. Switch to 4-Digit PIN in Settings.`,
                'danger'
              );
              return;
            }
            if (biometricUnlockingRef.current) return;
            biometricUnlockingRef.current = true;
            void (async () => {
              try {
                const res = await verifyBiometricIdentity({
                  title: noteTitle,
                  subtitle: `Unlock with ${biometryLabel}`,
                });
                if (res.verified) {
                  setUnlockedNoteIds((prev) =>
                    prev.includes(targetNote.id) ? prev : [...prev, targetNote.id]
                  );
                  performNavigate(next, options);
                } else if (!res.cancelled && res.errorMessage) {
                  showToast(res.errorMessage, 'danger');
                }
              } finally {
                biometricUnlockingRef.current = false;
              }
            })();
            return;
          }
          if (noteLockMethod === 'pin' && notePin) {
            setPendingUnlock({
              noteId: targetNote.id,
              targetScreen: next,
              options,
              noteTitle,
            });
            return;
          }
        }
      }
      performNavigate(next, options);
    },
    [
      biometricSupported,
      biometryLabel,
      noteLockMethod,
      notePin,
      notes,
      performNavigate,
      showToast,
      unlockedNoteIds,
    ]
  );

  const confirmPendingUnlock = useCallback(() => {
    const curr = pendingUnlockRef.current;
    if (!curr) return;
    pendingUnlockRef.current = null;
    setPendingUnlock(null);
    setUnlockedNoteIds((prev) =>
      prev.includes(curr.noteId) ? prev : [...prev, curr.noteId]
    );
    performNavigate(curr.targetScreen, curr.options);
  }, [performNavigate]);

  const cancelPendingUnlock = useCallback(() => {
    pendingUnlockRef.current = null;
    setPendingUnlock(null);
  }, []);

  const goBack = useCallback(() => {
    const prevLen = historyRef.current.length;
    if (prevLen > 1 && typeof window !== 'undefined' && (window.history.state?.notesDepth ?? 0) > 0) {
      ignoreNextPopRef.current = true;
      window.history.back();
    }
    setHistory((prev) => {
      if (prev.length <= 1) {
        return [{ screen: 'home', noteId: null, folderId: null }];
      }
      return prev.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.history.state || typeof window.history.state.notesDepth !== 'number') {
      window.history.replaceState({ notesDepth: 0 }, '');
    }

    const handlePopState = () => {
      if (ignoreNextPopRef.current) {
        ignoreNextPopRef.current = false;
        return;
      }

      const handlers = backHandlersRef.current;
      for (let i = handlers.length - 1; i >= 0; i--) {
        if (handlers[i].fn()) {
          window.history.pushState({ notesDepth: historyRef.current.length - 1 }, '');
          return;
        }
      }

      const currentHist = historyRef.current;
      if (currentHist.length > 1) {
        setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
        return;
      }

      const activeScreen = currentHist[0]?.screen;
      if (activeScreen && activeScreen !== 'home' && activeScreen !== 'splash') {
        setHistory([{ screen: 'home', noteId: null, folderId: null }]);
        window.history.pushState({ notesDepth: 0 }, '');
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    let isNative = false;
    try {
      isNative = Capacitor.isNativePlatform();
    } catch {
      isNative = false;
    }
    if (!isNative) return;

    const listenerPromise = CapApp.addListener('backButton', () => {
      const handlers = backHandlersRef.current;
      for (let i = handlers.length - 1; i >= 0; i--) {
        if (handlers[i].fn()) {
          return;
        }
      }

      const currentHist = historyRef.current;
      if (currentHist.length > 1) {
        goBack();
        return;
      }

      const activeScreen = currentHist[0]?.screen;
      if (activeScreen && activeScreen !== 'home' && activeScreen !== 'splash') {
        setHistory([{ screen: 'home', noteId: null, folderId: null }]);
        return;
      }

      const now = Date.now();
      if (now - lastExitPressRef.current < 2000) {
        CapApp.exitApp();
      } else {
        lastExitPressRef.current = now;
        showToast('Press back again to exit');
      }
    });

    return () => {
      listenerPromise.then((handle) => handle.remove()).catch(() => {});
    };
  }, [goBack, showToast]);

  const completeOnboarding = useCallback(() => {
    writeStoredHasOnboarded(true);
    setHasOnboarded(true);
    setHistory([{ screen: 'home', noteId: null, folderId: null }]);
  }, []);

  const setTheme = useCallback((nextTheme: ThemePreference) => {
    setThemeState(nextTheme);
  }, []);

  const setNoteFontSize = useCallback((size: NoteFontSize) => {
    setNoteFontSizeState(normalizeNoteFontSize(size));
  }, []);


  const updateAdminAboutConfig = useCallback(
    async (
      next: Pick<AboutAppConfig, 'ceo' | 'team' | 'socials'>
    ): Promise<boolean> => {
      if (!isAdmin) {
        showToast('Admin access required', 'danger');
        return false;
      }
      setAboutSaving(true);
      try {
        const saved = await saveAboutAppConfig(next);
        setAboutConfig(saved);
        setAboutSyncError(null);
        showToast('About App updated');
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not save About App settings';
        setAboutSyncError(msg);
        showToast(msg, 'danger');
        return false;
      } finally {
        setAboutSaving(false);
      }
    },
    [isAdmin, showToast]
  );

  const updateAdminTextToolsConfig = useCallback(
    async (nextTools: Record<TextToolId, TextToolRule>): Promise<boolean> => {
      if (!isAdmin) {
        showToast('Admin access required', 'danger');
        return false;
      }
      setTextToolsSaving(true);
      try {
        const saved = await saveTextToolsConfig(nextTools);
        setTextToolsConfig(saved);
        setTextToolsSyncError(null);
        showToast('Text Tools updated');
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not save Text Tools settings';
        setTextToolsSyncError(msg);
        showToast(msg, 'danger');
        return false;
      } finally {
        setTextToolsSaving(false);
      }
    },
    [isAdmin, showToast]
  );

  const toggleSelectedTextTool = useCallback(
    (id: TextToolId): boolean => {
      if (selectedTextTools.includes(id)) {
        const next = selectedTextTools.filter((item) => item !== id);
        setSelectedTextTools(next);
        return true;
      }

      const activeEnabledCount = selectedTextTools.filter(
        (toolId) => textToolsConfig.tools[toolId]?.enabled !== false
      ).length;

      if (activeEnabledCount >= MAX_SELECTED_TEXT_TOOLS) {
        showToast(
          `Maximum ${MAX_SELECTED_TEXT_TOOLS} tools allowed. Remove one first.`,
          'danger'
        );
        return false;
      }

      const next = [...selectedTextTools, id];
      setSelectedTextTools(next);
      return true;
    },
    [selectedTextTools, textToolsConfig.tools, showToast]
  );

  const resetSelectedTextTools = useCallback(() => {
    const next = [...DEFAULT_SELECTED_TEXT_TOOLS];
    setSelectedTextTools(next);
    showToast('Default 10 tools restored');
  }, [showToast]);

  const updateAdminAppControlsConfig = useCallback(
    async (
      next: Partial<Pick<AppControlsConfig, 'announcement' | 'homeAdBanner'>>
    ): Promise<boolean> => {
      if (!isAdmin) {
        showToast('Admin access required', 'danger');
        return false;
      }
      setAppControlsSaving(true);
      try {
        const saved = await saveAppControlsConfig(next, appControlsConfig);
        setAppControlsConfig(saved);
        setAppControlsSyncError(null);
        showToast('App controls updated');
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not save App Controls settings';
        setAppControlsSyncError(msg);
        showToast(msg, 'danger');
        return false;
      } finally {
        setAppControlsSaving(false);
      }
    },
    [appControlsConfig, isAdmin, showToast]
  );

  const setNotePin = useCallback(
    (pin: string | null) => {
      setNotePinState(pin);
      if (pin) {
        setNoteLockMethodState('pin');
        showToast('4-Digit PIN lock saved');
      } else {
        setNoteLockMethodState(null);
        setNotes((prev) => prev.map((n) => ({ ...n, isLocked: false })));
        setUnlockedNoteIds([]);
        showToast('Note lock turned off');
      }
    },
    [showToast]
  );

  const enableFingerprintLock = useCallback(() => {
    setNotePinState(null);
    setNoteLockMethodState('fingerprint');
    showToast(`${biometryLabel} lock enabled`);
  }, [biometryLabel, showToast]);

  const disableNoteLock = useCallback(() => {
    setNoteLockMethodState(null);
    setNotePinState(null);
    setNotes((prev) => prev.map((n) => ({ ...n, isLocked: false })));
    setUnlockedNoteIds([]);
    showToast('Note lock turned off');
  }, [showToast]);

  const unlockNoteSession = useCallback((noteId: string) => {
    setUnlockedNoteIds((prev) => (prev.includes(noteId) ? prev : [...prev, noteId]));
  }, []);

  const lockNoteSession = useCallback((noteId: string) => {
    setUnlockedNoteIds((prev) => prev.filter((id) => id !== noteId));
  }, []);

  const toggleLockNote = useCallback(
    (noteId: string) => {
      setNotes((prev) =>
        prev.map((n) => {
          if (n.id !== noteId) return n;
          const nextLocked = !n.isLocked;
          if (!nextLocked) {
            setUnlockedNoteIds((u) => u.filter((id) => id !== noteId));
          } else {
            setUnlockedNoteIds((u) => (u.includes(noteId) ? u : [...u, noteId]));
          }
          showToast(
            nextLocked
              ? noteLockMethod === 'fingerprint'
                ? `Note locked with ${biometryLabel}`
                : 'Note locked with PIN'
              : 'Note lock removed'
          );
          return { ...n, isLocked: nextLocked };
        })
      );
    },
    [biometryLabel, noteLockMethod, showToast]
  );

  const addRecentSearch = useCallback((query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setRecentSearches((prev) => {
      const filtered = prev.filter((q) => q.toLowerCase() !== trimmed.toLowerCase());
      return [trimmed, ...filtered].slice(0, 6);
    });
  }, []);

  const clearRecentSearches = useCallback(() => {
    setRecentSearches([]);
  }, []);

  const createNote = useCallback(
    (partial?: Partial<Note>): Note | null => {
      const nowIso = new Date().toISOString();
      const fallbackFolderId =
        folders.find((f) => !f.isSystem && f.id !== CV_GENERATION_FOLDER_ID)?.id ||
        folders[0]?.id ||
        '';
      const targetFolder =
        partial?.folderId && folders.some((f) => f.id === partial.folderId)
          ? partial.folderId
          : fallbackFolderId;

      const newNote: Note = {
        id: generateId('note'),
        title: partial?.title ?? '',
        content: partial?.content ?? '',
        images: partial?.images ?? [],
        folderId: targetFolder,
        isPinned: partial?.isPinned ?? false,
        isFavorite: partial?.isFavorite ?? false,
        isLocked: false,
        isArchived: false,
        isDeleted: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setNotes((prev) => [newNote, ...prev]);
      return newNote;
    },
    [folders]
  );

  const updateNote = useCallback((id: string, patch: Partial<Note>) => {
    setNotes((prev) =>
      prev.map((note) =>
        note.id === id
          ? {
              ...note,
              ...patch,
              updatedAt: patch.updatedAt ?? new Date().toISOString(),
            }
          : note
      )
    );
  }, []);

  const togglePinNote = useCallback(
    (id: string) => {
      setNotes((prev) =>
        prev.map((n) => {
          if (n.id !== id) return n;
          const nextPinned = !n.isPinned;
          showToast(nextPinned ? 'Note pinned' : 'Note unpinned');
          return { ...n, isPinned: nextPinned };
        })
      );
    },
    [showToast]
  );

  const toggleFavoriteNote = useCallback(
    (id: string) => {
      setNotes((prev) =>
        prev.map((n) => {
          if (n.id !== id) return n;
          const nextFav = !n.isFavorite;
          showToast(nextFav ? 'Added to Favorites' : 'Removed from Favorites');
          return { ...n, isFavorite: nextFav };
        })
      );
    },
    [showToast]
  );

  const moveNoteToFolder = useCallback(
    (id: string, folderId: string) => {
      const target = folders.find((f) => f.id === folderId);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, folderId, updatedAt: new Date().toISOString() } : n
        )
      );
      if (target) showToast(`Moved to ${target.name}`);
    },
    [folders, showToast]
  );

  const archiveNote = useCallback(
    (id: string) => {
      const existing = notes.find((n) => n.id === id);
      const wasPinned = Boolean(existing?.isPinned);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id
            ? {
                ...n,
                isArchived: true,
                isPinned: false,
                updatedAt: new Date().toISOString(),
              }
            : n
        )
      );
      showToast('Note archived', 'default', () => {
        setNotes((prev) =>
          prev.map((n) =>
            n.id === id
              ? { ...n, isArchived: false, isPinned: wasPinned }
              : n
          )
        );
      });
    },
    [notes, showToast]
  );

  const restoreArchivedNote = useCallback(
    (id: string) => {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id
            ? { ...n, isArchived: false, updatedAt: new Date().toISOString() }
            : n
        )
      );
      showToast('Note restored');
    },
    [showToast]
  );

  const deleteNote = useCallback(
    (id: string) => {
      const existing = notes.find((n) => n.id === id);
      const wasPinned = Boolean(existing?.isPinned);
      const wasArchived = Boolean(existing?.isArchived);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id
            ? {
                ...n,
                isDeleted: true,
                isPinned: false,
                isArchived: false,
                deletedAt: new Date().toISOString(),
              }
            : n
        )
      );
      showToast('Note moved to Trash', 'default', () => {
        setNotes((prev) =>
          prev.map((n) =>
            n.id === id
              ? {
                  ...n,
                  isDeleted: false,
                  isPinned: wasPinned,
                  isArchived: wasArchived,
                  deletedAt: undefined,
                }
              : n
          )
        );
      });
    },
    [notes, showToast]
  );

  const restoreDeletedNote = useCallback(
    (id: string) => {
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id
            ? {
                ...n,
                isDeleted: false,
                deletedAt: undefined,
                updatedAt: new Date().toISOString(),
              }
            : n
        )
      );
      showToast('Note restored');
    },
    [showToast]
  );

  const permanentlyDeleteNote = useCallback(
    (id: string) => {
      setNotes((prev) => prev.filter((n) => n.id !== id));
      showToast('Note permanently deleted', 'danger');
    },
    [showToast]
  );

  const emptyTrash = useCallback(() => {
    setNotes((prev) => prev.filter((n) => !n.isDeleted));
    showToast('Trash emptied', 'danger');
  }, [showToast]);

  const createFolder = useCallback(
    (name: string): Folder | null => {
      const trimmed = name.trim() || 'Untitled Folder';
      const newFolder: Folder = {
        id: generateId('folder'),
        name: trimmed,
        createdAt: new Date().toISOString(),
      };
      setFolders((prev) => [...prev, newFolder]);
      showToast(`Folder "${trimmed}" created`);
      return newFolder;
    },
    [showToast]
  );

  const renameFolder = useCallback(
    (id: string, name: string) => {
      const target = folders.find((f) => f.id === id);
      if (target?.isSystem || id === CV_GENERATION_FOLDER_ID) {
        showToast('Cv Generation folder cannot be renamed', 'danger');
        return;
      }
      const trimmed = name.trim();
      if (!trimmed) return;
      setFolders((prev) => prev.map((f) => (f.id === id ? { ...f, name: trimmed } : f)));
      showToast('Folder renamed');
    },
    [folders, showToast]
  );

  const deleteFolder = useCallback(
    (id: string) => {
      const target = folders.find((f) => f.id === id);
      if (target?.isSystem || id === CV_GENERATION_FOLDER_ID) {
        showToast('Cv Generation folder cannot be deleted', 'danger');
        return;
      }
      const remaining = folders.filter((f) => f.id !== id);
      const fallbackId =
        remaining.find((f) => !f.isSystem && f.id !== CV_GENERATION_FOLDER_ID)?.id || '';
      setFolders(remaining);
      setNotes((prev) =>
        prev.map((n) => (n.folderId === id ? { ...n, folderId: fallbackId } : n))
      );
      showToast('Folder deleted');
    },
    [folders, showToast]
  );

  const resetLocalData = useCallback(() => {
    const key = activeWorkspaceKeyRef.current;
    const isGoogleWorkspace = key.startsWith('uid:');
    setNotes(isGoogleWorkspace ? [] : [...INITIAL_NOTES]);
    setFolders(ensureSystemFolders([...DEFAULT_FOLDERS]));
    setRecentSearches([...INITIAL_RECENT_SEARCHES]);
    setThemeState('system');
    setNoteFontSizeState(NOTE_FONT_SIZE_DEFAULT);
    setNotePinState(null);
    setNoteLockMethodState(null);
    setSelectedTextTools([...DEFAULT_SELECTED_TEXT_TOOLS]);
    setUnlockedNoteIds([]);
    pendingUnlockRef.current = null;
    setPendingUnlock(null);
    showToast('Workspace cleared');
  }, [showToast]);

  const pinnedNotes = useMemo(() => activeNotes.filter((n) => n.isPinned), [activeNotes]);
  const favoriteNotes = useMemo(() => activeNotes.filter((n) => n.isFavorite), [activeNotes]);

  const archivedNotes = useMemo(
    () =>
      notes
        .filter((n) => n.isArchived && !n.isDeleted)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [notes]
  );

  const trashedNotes = useMemo(
    () =>
      notes
        .filter((n) => n.isDeleted)
        .sort(
          (a, b) =>
            new Date(b.deletedAt || b.updatedAt).getTime() -
            new Date(a.deletedAt || a.updatedAt).getTime()
        ),
    [notes]
  );

  const getFolderById = useCallback(
    (id: string) => folders.find((f) => f.id === id),
    [folders]
  );

  const getNoteById = useCallback((id: string) => notes.find((n) => n.id === id), [notes]);

  const getFolderNoteCount = useCallback(
    (folderId: string) =>
      notes.filter((n) => !n.isArchived && !n.isDeleted && n.folderId === folderId).length,
    [notes]
  );

  const value: NotesContextValue = {
    screen,
    navigate,
    goBack,
    registerBackHandler,
    activeNoteId,
    activeFolderId,
    activeCursorTarget,
    notes,
    activeNotes,
    pinnedNotes,
    favoriteNotes,
    archivedNotes,
    trashedNotes,
    folders,
    theme,
    setTheme,
    noteFontSize,
    setNoteFontSize,
    isAdmin,
    aboutConfig,
    aboutSyncError,
    aboutSaving,
    updateAdminAboutConfig,
    textToolsConfig,
    textToolsSyncError,
    textToolsSaving,
    updateAdminTextToolsConfig,
    selectedTextTools,
    toggleSelectedTextTool,
    resetSelectedTextTools,
    appControlsConfig,
    appControlsSyncError,
    appControlsSaving,
    updateAdminAppControlsConfig,
    notePin,
    setNotePin,
    noteLockMethod,
    enableFingerprintLock,
    disableNoteLock,
    biometricSupported,
    biometryLabel,
    unlockedNoteIds,
    pendingUnlock,
    confirmPendingUnlock,
    cancelPendingUnlock,
    unlockNoteSession,
    lockNoteSession,
    toggleLockNote,
    account,
    authLoading,
    authError,
    signInGoogleAccount,
    signOutGoogleAccount,
    updateOfflineProfile,
    recentSearches,
    addRecentSearch,
    clearRecentSearches,
    completeOnboarding,
    createNote,
    updateNote,
    togglePinNote,
    toggleFavoriteNote,
    moveNoteToFolder,
    archiveNote,
    restoreArchivedNote,
    deleteNote,
    restoreDeletedNote,
    permanentlyDeleteNote,
    emptyTrash,
    createFolder,
    renameFolder,
    deleteFolder,
    getFolderById,
    getNoteById,
    getFolderNoteCount,
    resetLocalData,
    toast,
    showToast,
    dismissToast,
  };

  return <NotesContext.Provider value={value}>{children}</NotesContext.Provider>;
}

export function useNotes() {
  const ctx = useContext(NotesContext);
  if (!ctx) throw new Error('useNotes must be used within NotesProvider');
  return ctx;
}

export function useBackHandler(active: boolean, onBack: () => void) {
  const { registerBackHandler } = useNotes();
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    return registerBackHandler(() => {
      onBackRef.current();
      return true;
    });
  }, [active, registerBackHandler]);
}
