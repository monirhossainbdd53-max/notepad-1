import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { APP_CONFIG } from '../config/appConfig';
import {
  CV_GENERATION_FOLDER_ID,
  DEFAULT_FOLDERS,
  DEFAULT_MY_NOTES_FOLDER_ID,
  FEATURED_STORY_NOTE_ID,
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
  PreviewModeConfig,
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
  initFirebaseAuth,
  signInWithGoogle,
  signOutGoogle,
} from '../services/googleAuthDrive';
import {
  checkBiometricAvailability,
  subscribeBiometryChange,
  verifyBiometricIdentity,
} from '../utils/biometricHelper';
import {
  restorePurchaseOnServer,
  verifyPurchaseTransaction,
} from '../services/billingService';
import {
  DEFAULT_PREVIEW_CONFIG,
  FirestoreSyncState,
  getPreviewExpiresAtMs,
  isAdminAccount,
  loadCachedPreviewConfig,
  savePreviewModeConfig,
  subscribePreviewModeConfig,
} from '../services/adminConfigService';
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
  saveSelectedTextTools,
  saveTextToolsConfig,
  subscribeTextToolsConfig,
} from '../services/textToolsService';
import {
  DEFAULT_APP_CONTROLS_CONFIG,
  loadCachedAppControlsConfig,
  saveAppControlsConfig,
  subscribeAppControlsConfig,
} from '../services/appControlsService';

const STORAGE_KEY = 'notes_app_state_v2';

interface PersistedState {
  notes: Note[];
  folders: Folder[];
  theme: ThemePreference;
  noteFontSize: NoteFontSize;
  isPremium: boolean;
  notePin: string | null;
  noteLockMethod: NoteLockMethod;
  account: UserAccount;
  recentSearches: string[];
  hasOnboarded: boolean;
  previewStartedAt: number;
  seededDefaultStoryV1: boolean;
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
  isPremium: boolean;
  setIsPremium: (value: boolean) => void;
  hasPaidSubscription: boolean;
  isPreviewAvailable: boolean;
  canViewSubscriptionPage: boolean;
  previewConfig: PreviewModeConfig;
  previewSyncState: FirestoreSyncState;
  previewSyncError: string | null;
  isAdmin: boolean;
  adminSaving: boolean;
  updateAdminPreviewConfig: (
    next: Pick<PreviewModeConfig, 'enabled' | 'days'>
  ) => Promise<boolean>;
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
    next: Pick<AppControlsConfig, 'freeLimits' | 'announcement' | 'premiumControls'>
  ) => Promise<boolean>;
  canUseNoteLock: boolean;
  canCreateNote: boolean;
  canCreateFolder: boolean;
  maxImagesAllowed: number;
  upgradePromptReason: string | null;
  requestUpgrade: (reason: string) => void;
  dismissUpgradePrompt: () => void;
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
  billingBusy: boolean;
  signInGoogleAccount: () => Promise<void>;
  signOutGoogleAccount: () => Promise<void>;
  restorePurchase: (transactionId?: string) => Promise<{ restored: boolean; message: string }>;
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

const defaultPersistedState: PersistedState = {
  notes: INITIAL_NOTES,
  folders: DEFAULT_FOLDERS,
  theme: 'system',
  noteFontSize: NOTE_FONT_SIZE_DEFAULT,
  isPremium: false,
  notePin: null,
  noteLockMethod: null,
  account: INITIAL_ACCOUNT,
  recentSearches: INITIAL_RECENT_SEARCHES,
  hasOnboarded: false,
  previewStartedAt: Date.now(),
  seededDefaultStoryV1: true,
};

function loadInitialState(): PersistedState {
  const fallbackNow = Date.now();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...defaultPersistedState,
        previewStartedAt: fallbackNow,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const previewStartedAt =
      typeof parsed.previewStartedAt === 'number' &&
      Number.isFinite(parsed.previewStartedAt) &&
      parsed.previewStartedAt > 0
        ? parsed.previewStartedAt
        : fallbackNow;

    const rawLoadedFolders: Folder[] = Array.isArray(parsed.folders)
      ? [...parsed.folders]
      : [...defaultPersistedState.folders];
    const loadedFolders: Folder[] = ensureSystemFolders(rawLoadedFolders);
    const loadedNotes: Note[] = Array.isArray(parsed.notes)
      ? [...parsed.notes]
      : [...defaultPersistedState.notes];

    if (!parsed.seededDefaultStoryV1) {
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

    const fallbackIso = new Date(fallbackNow).toISOString();
    const cleanedNotes: Note[] = loadedNotes
      .map((n) =>
        n.isDeleted && !n.deletedAt
          ? { ...n, deletedAt: n.updatedAt || fallbackIso }
          : n
      )
      .filter((n) => !(n.isDeleted && isTrashExpired(n.deletedAt, fallbackNow)));

    return {
      notes: cleanedNotes,
      folders: loadedFolders,
      theme:
        parsed.theme === 'light' ||
        parsed.theme === 'sage' ||
        parsed.theme === 'dark' ||
        parsed.theme === 'system'
          ? parsed.theme
          : 'system',
      noteFontSize: normalizeNoteFontSize(parsed.noteFontSize),
      isPremium: Boolean(parsed.isPremium),
      notePin: typeof parsed.notePin === 'string' ? parsed.notePin : null,
      noteLockMethod:
        parsed.noteLockMethod === 'pin' || parsed.noteLockMethod === 'fingerprint'
          ? parsed.noteLockMethod
          : parsed.noteLockMethod === null
          ? null
          : typeof parsed.notePin === 'string' && parsed.notePin
          ? 'pin'
          : null,
      account: (() => {
        const saved = parsed.account;
        if (
          !saved ||
          (!saved.uid &&
            saved.name === 'Riyad Islam' &&
            saved.email === APP_CONFIG.adminEmail)
        ) {
          return defaultPersistedState.account;
        }
        return {
          ...defaultPersistedState.account,
          ...saved,
          isGuest: saved.uid ? false : saved.isGuest !== false,
        };
      })(),
      recentSearches: Array.isArray(parsed.recentSearches)
        ? parsed.recentSearches
        : defaultPersistedState.recentSearches,
      hasOnboarded: Boolean(parsed.hasOnboarded),
      previewStartedAt,
      seededDefaultStoryV1: true,
    };
  } catch {
    return {
      ...defaultPersistedState,
      previewStartedAt: fallbackNow,
    };
  }
}

interface HistoryEntry {
  screen: ScreenName;
  noteId: string | null;
  folderId: string | null;
  cursorTarget?: EditorCursorTarget | null;
}

const NotesContext = createContext<NotesContextValue | undefined>(undefined);

export function NotesProvider({ children }: { children: React.ReactNode }) {
  const [initial] = useState<PersistedState>(() => loadInitialState());

  const [notes, setNotes] = useState<Note[]>(initial.notes);
  const [folders, setFolders] = useState<Folder[]>(initial.folders);
  const [theme, setThemeState] = useState<ThemePreference>(initial.theme);
  const [noteFontSize, setNoteFontSizeState] = useState<NoteFontSize>(initial.noteFontSize);
  const [isPremiumState, setIsPremiumState] = useState<boolean>(initial.isPremium);
  const [notePin, setNotePinState] = useState<string | null>(initial.notePin);
  const [noteLockMethod, setNoteLockMethodState] = useState<NoteLockMethod>(
    initial.noteLockMethod
  );
  const [biometricSupported, setBiometricSupported] = useState<boolean>(false);
  const [biometryLabel, setBiometryLabel] = useState<string>('Fingerprint');
  const [unlockedNoteIds, setUnlockedNoteIds] = useState<string[]>([]);
  const [pendingUnlock, setPendingUnlock] = useState<PendingUnlock | null>(null);
  const pendingUnlockRef = useRef<PendingUnlock | null>(null);
  pendingUnlockRef.current = pendingUnlock;
  const biometricUnlockingRef = useRef(false);
  const [upgradePromptReason, setUpgradePromptReason] = useState<string | null>(null);

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });
  const [account, setAccount] = useState<UserAccount>(initial.account);
  const [recentSearches, setRecentSearches] = useState<string[]>(initial.recentSearches);
  const [hasOnboarded, setHasOnboarded] = useState<boolean>(initial.hasOnboarded);
  const [previewStartedAt] = useState<number>(initial.previewStartedAt);
  const [previewConfig, setPreviewConfig] = useState<PreviewModeConfig>(() =>
    loadCachedPreviewConfig()
  );
  const [previewSyncState, setPreviewSyncState] = useState<FirestoreSyncState>('loading');
  const [previewSyncError, setPreviewSyncError] = useState<string | null>(null);
  const [aboutConfig, setAboutConfig] = useState<AboutAppConfig>(() => loadCachedAboutConfig());
  const [aboutSyncError, setAboutSyncError] = useState<string | null>(null);
  const [aboutSaving, setAboutSaving] = useState(false);
  const [textToolsConfig, setTextToolsConfig] = useState<TextToolsConfig>(() =>
    loadCachedTextToolsConfig()
  );
  const [selectedTextTools, setSelectedTextTools] = useState<TextToolId[]>(() =>
    loadSelectedTextTools()
  );
  const [textToolsSyncError, setTextToolsSyncError] = useState<string | null>(null);
  const [textToolsSaving, setTextToolsSaving] = useState(false);
  const [appControlsConfig, setAppControlsConfig] = useState<AppControlsConfig>(() =>
    loadCachedAppControlsConfig()
  );
  const [appControlsSyncError, setAppControlsSyncError] = useState<string | null>(null);
  const [appControlsSaving, setAppControlsSaving] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [adminSaving, setAdminSaving] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);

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

  const currentEntry = history[history.length - 1];
  const screen = currentEntry.screen;
  const activeNoteId = currentEntry.noteId;
  const activeFolderId = currentEntry.folderId;
  const activeCursorTarget = currentEntry.cursorTarget ?? null;

  useEffect(() => {
    try {
      const payload: PersistedState = {
        notes,
        folders,
        theme,
        noteFontSize,
        isPremium: isPremiumState,
        notePin,
        noteLockMethod,
        account,
        recentSearches,
        hasOnboarded,
        previewStartedAt,
        seededDefaultStoryV1: true,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    notes,
    folders,
    theme,
    noteFontSize,
    isPremiumState,
    notePin,
    noteLockMethod,
    account,
    recentSearches,
    hasOnboarded,
    previewStartedAt,
  ]);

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

  const hasPaidSubscription = useMemo(() => {
    if (!account.lastTransactionId) return false;
    if (!account.premiumExpiresAt) return true;
    const expiry = new Date(account.premiumExpiresAt).getTime();
    return Number.isFinite(expiry) && expiry > nowMs;
  }, [account.lastTransactionId, account.premiumExpiresAt, nowMs]);

  const previewExpiresAtMs = useMemo(
    () => getPreviewExpiresAtMs(previewConfig, previewStartedAt),
    [previewConfig, previewStartedAt]
  );

  const isPreviewAvailable = useMemo(() => {
    if (!previewConfig.enabled || previewExpiresAtMs <= 0) return false;
    return nowMs < previewExpiresAtMs;
  }, [nowMs, previewConfig.enabled, previewExpiresAtMs]);

  const isInTryMode = isPreviewAvailable || (isPremiumState && !hasPaidSubscription);
  const canViewSubscriptionPage = !hasPaidSubscription && !isInTryMode;
  const isPremium = hasPaidSubscription || isInTryMode;

  const canUseNoteLock =
    isPremium || !appControlsConfig.premiumControls.features.noteLock;

  useEffect(() => {
    document.documentElement.removeAttribute('data-palette');
  }, []);

  useEffect(() => {
    const normalized = normalizeNoteFontSize(noteFontSize);
    document.documentElement.style.setProperty('--note-font-size', `${normalized}px`);
  }, [noteFontSize]);

  useEffect(() => {
    const unsubscribe = initFirebaseAuth((user) => {
      if (user) {
        setAuthError(null);
        setAccount((prev) => ({
          ...prev,
          uid: user.uid,
          name: user.displayName || user.email?.split('@')[0] || 'Google User',
          email: user.email || '',
          photoUrl: user.photoURL || '',
          emailVerified: Boolean(user.emailVerified),
          isGuest: false,
        }));
      } else {
        setAccount((prev) => (prev.uid ? INITIAL_ACCOUNT : { ...prev, isGuest: true }));
      }
    });
    return () => unsubscribe();
  }, []);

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

  useEffect(() => {
    const unsubscribe = subscribePreviewModeConfig((config, syncState, errMsg) => {
      setPreviewConfig(config || DEFAULT_PREVIEW_CONFIG);
      setPreviewSyncState(syncState);
      setPreviewSyncError(errMsg || null);
      setNowMs(Date.now());
    });
    return () => unsubscribe();
  }, []);

  const isAdmin = useMemo(() => isAdminAccount(account), [account]);

  useEffect(() => {
    if (!previewConfig.enabled || previewExpiresAtMs <= 0) return;
    const now = Date.now();
    const remaining = previewExpiresAtMs - now;
    if (remaining <= 0) {
      setNowMs((prev) => (prev < previewExpiresAtMs ? now : prev));
      return;
    }
    const timer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, Math.min(remaining + 25, 2147483647));

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNowMs(Date.now());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [previewConfig.enabled, previewExpiresAtMs]);

  useEffect(() => {
    if (isPremiumState && !isPreviewAvailable && !hasPaidSubscription) {
      setIsPremiumState(false);
    }
  }, [hasPaidSubscription, isPremiumState, isPreviewAvailable]);

  useEffect(() => {
    if (!canViewSubscriptionPage) {
      setUpgradePromptReason((prev) => (prev === null ? prev : null));
      if (screen === 'premium') {
        setHistory((prev) => {
          const filtered = prev.filter((item) => item.screen !== 'premium');
          return filtered.length > 0
            ? filtered
            : [{ screen: 'home', noteId: null, folderId: null }];
        });
      }
    }
  }, [canViewSubscriptionPage, screen]);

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

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const status = params.get('billing_status');
    const tranId = params.get('tran_id');
    if (!status) return;

    const cleanUrl = () => {
      try {
        window.history.replaceState({}, '', window.location.pathname);
      } catch {
        // Ignore history errors
      }
    };

    if ((status === 'success' || status === 'verify_binance') && tranId) {
      setBillingBusy(true);
      void verifyPurchaseTransaction(tranId)
        .then((res) => {
          if (res.verified && res.purchase) {
            setIsPremiumState(true);
            setAccount((prev) => ({
              ...prev,
              lastTransactionId: res.purchase?.tranId,
              premiumExpiresAt: res.purchase?.expiresAt,
            }));
            showToast(`${APP_CONFIG.premiumName} activated!`);
          } else {
            showToast(res.error || 'Payment could not be verified yet', 'danger');
          }
        })
        .catch(() => {
          showToast('Could not verify payment right now', 'danger');
        })
        .finally(() => {
          setBillingBusy(false);
          cleanUrl();
        });
      return;
    }

    if (status === 'cancelled') {
      showToast('Payment cancelled');
    } else if (status === 'failed') {
      showToast('Payment failed', 'danger');
    }
    cleanUrl();
  }, [showToast]);

  const signInGoogleAccount = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { user } = await signInWithGoogle(false, true);
      setAccount((prev) => ({
        ...prev,
        uid: user.uid,
        name: user.displayName || user.email?.split('@')[0] || 'Google User',
        email: user.email || '',
        photoUrl: user.photoURL || '',
        emailVerified: Boolean(user.emailVerified),
        isGuest: false,
      }));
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
  }, [showToast]);

  const signOutGoogleAccount = useCallback(async () => {
    try {
      setAuthError(null);
      await signOutGoogle();
      setAccount(INITIAL_ACCOUNT);
      showToast('Signed out · Switched to Guest Account');
    } catch {
      showToast('Could not sign out', 'danger');
    }
  }, [showToast]);

  const requestUpgrade = useCallback(
    (reason: string) => {
      if (!canViewSubscriptionPage) return;
      setUpgradePromptReason(reason);
    },
    [canViewSubscriptionPage]
  );

  const dismissUpgradePrompt = useCallback(() => {
    setUpgradePromptReason(null);
  }, []);

  const restorePurchase = useCallback(
    async (transactionId?: string): Promise<{ restored: boolean; message: string }> => {
      setBillingBusy(true);
      try {
        const result = await restorePurchaseOnServer({
          email: account.email || undefined,
          transactionId: transactionId?.trim() || account.lastTransactionId || undefined,
        });
        if (result.restored && result.purchase) {
          setIsPremiumState(true);
          setAccount((prev) => ({
            ...prev,
            lastTransactionId: result.purchase?.tranId,
            premiumExpiresAt: result.purchase?.expiresAt,
          }));
          const msg = 'Premium subscription restored';
          showToast(msg);
          return { restored: true, message: msg };
        }
        const msg = result.message || 'No active verified purchase found.';
        showToast(msg);
        return { restored: false, message: msg };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to reach billing verification server';
        showToast(msg, 'danger');
        return { restored: false, message: msg };
      } finally {
        setBillingBusy(false);
      }
    },
    [account.email, account.lastTransactionId, showToast]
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

  const canCreateNote =
    isPremium || activeNotes.length < appControlsConfig.freeLimits.maxActiveNotes;
  const userCreatedFolderCount = folders.filter((f) => !f.isSystem).length;
  const canCreateFolder =
    isPremium || userCreatedFolderCount < appControlsConfig.freeLimits.maxFolders;
  const maxImagesAllowed = isPremium
    ? Number.POSITIVE_INFINITY
    : appControlsConfig.freeLimits.maxImagesPerNote;

  const registerBackHandler = useCallback((fn: () => boolean) => {
    const id = ++backHandlerSeqRef.current;
    backHandlersRef.current.push({ id, fn });
    return () => {
      backHandlersRef.current = backHandlersRef.current.filter((item) => item.id !== id);
    };
  }, []);

  const performNavigate = useCallback(
    (next: ScreenName, options?: NavigateOptions) => {
      if (next === 'premium' && !canViewSubscriptionPage) {
        return;
      }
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
    [canViewSubscriptionPage]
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
    setHasOnboarded(true);
    setHistory([{ screen: 'home', noteId: null, folderId: null }]);
  }, []);

  const setTheme = useCallback((nextTheme: ThemePreference) => {
    setThemeState(nextTheme);
  }, []);

  const setNoteFontSize = useCallback((size: NoteFontSize) => {
    setNoteFontSizeState(normalizeNoteFontSize(size));
  }, []);

  const setIsPremium = useCallback(
    (value: boolean) => {
      if (value && !isPreviewAvailable && !hasPaidSubscription) {
        return;
      }
      setIsPremiumState(value);
      showToast(value ? 'Previewing Premium plan' : 'Previewing Free plan');
    },
    [hasPaidSubscription, isPreviewAvailable, showToast]
  );

  const updateAdminPreviewConfig = useCallback(
    async (next: Pick<PreviewModeConfig, 'enabled' | 'days'>): Promise<boolean> => {
      if (!isAdmin) {
        showToast('Admin access required', 'danger');
        return false;
      }
      setAdminSaving(true);
      try {
        const saved = await savePreviewModeConfig(next);
        setPreviewConfig(saved);
        setPreviewSyncState('synced');
        setPreviewSyncError(null);
        setNowMs(Date.now());
        showToast('Preview timer saved');
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not save admin settings';
        setPreviewSyncState('error');
        setPreviewSyncError(msg);
        showToast(msg, 'danger');
        return false;
      } finally {
        setAdminSaving(false);
      }
    },
    [isAdmin, showToast]
  );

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
        saveSelectedTextTools(next);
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
      saveSelectedTextTools(next);
      return true;
    },
    [selectedTextTools, textToolsConfig.tools, showToast]
  );

  const resetSelectedTextTools = useCallback(() => {
    const next = [...DEFAULT_SELECTED_TEXT_TOOLS];
    setSelectedTextTools(next);
    saveSelectedTextTools(next);
    showToast('Default 10 tools restored');
  }, [showToast]);

  const updateAdminAppControlsConfig = useCallback(
    async (
      next: Pick<AppControlsConfig, 'freeLimits' | 'announcement' | 'premiumControls'>
    ): Promise<boolean> => {
      if (!isAdmin) {
        showToast('Admin access required', 'danger');
        return false;
      }
      setAppControlsSaving(true);
      try {
        const saved = await saveAppControlsConfig(next);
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
    [isAdmin, showToast]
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
      if (!canUseNoteLock) {
        requestUpgrade(`Secure Note Lock is a ${APP_CONFIG.premiumName} feature.`);
        return;
      }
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
    [biometryLabel, canUseNoteLock, noteLockMethod, requestUpgrade, showToast]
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
      const maxNotesLimit = appControlsConfig.freeLimits.maxActiveNotes;
      if (!isPremium && activeNotes.length >= maxNotesLimit) {
        requestUpgrade(
          `You have reached the Free plan limit of ${maxNotesLimit} active notes. Upgrade to ${APP_CONFIG.premiumName} for unlimited notes.`
        );
        return null;
      }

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
    [
      activeNotes.length,
      appControlsConfig.freeLimits.maxActiveNotes,
      folders,
      isPremium,
      requestUpgrade,
    ]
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
      const maxFoldersLimit = appControlsConfig.freeLimits.maxFolders;
      const userFoldersCount = folders.filter((f) => !f.isSystem).length;
      if (!isPremium && userFoldersCount >= maxFoldersLimit) {
        requestUpgrade(
          `Free plan supports up to ${maxFoldersLimit} folders. Upgrade to ${APP_CONFIG.premiumName} for unlimited folders.`
        );
        return null;
      }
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
    [
      appControlsConfig.freeLimits.maxFolders,
      folders,
      isPremium,
      requestUpgrade,
      showToast,
    ]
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
    setNotes(INITIAL_NOTES);
    setFolders(DEFAULT_FOLDERS);
    setAccount(INITIAL_ACCOUNT);
    setRecentSearches(INITIAL_RECENT_SEARCHES);
    setThemeState('system');
    setNotePinState(null);
    setNoteLockMethodState(null);
    setUnlockedNoteIds([]);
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
    isPremium,
    setIsPremium,
    hasPaidSubscription,
    isPreviewAvailable,
    canViewSubscriptionPage,
    previewConfig,
    previewSyncState,
    previewSyncError,
    isAdmin,
    adminSaving,
    updateAdminPreviewConfig,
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
    canUseNoteLock,
    canCreateNote,
    canCreateFolder,
    maxImagesAllowed,
    upgradePromptReason,
    requestUpgrade,
    dismissUpgradePrompt,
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
    billingBusy,
    signInGoogleAccount,
    signOutGoogleAccount,
    restorePurchase,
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
