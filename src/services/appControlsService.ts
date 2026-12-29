import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  AdNetworkType,
  AnnouncementActionTarget,
  AppControlsConfig,
} from '../types/notes';
import { ADMIN_EMAIL, FirestoreSyncState } from './adminConfigService';
import { auth, db, diagnoseFirestoreTimeout, isFirebaseConfigured } from './googleAuthDrive';

const APP_CONTROLS_CACHE_KEY = 'notes_app_controls_cache_v1';

export const DEFAULT_APP_CONTROLS_CONFIG: AppControlsConfig = {
  announcement: {
    enabled: false,
    title: '',
    message: '',
    actionLabel: '',
    actionTarget: 'none',
    updatedAt: '',
  },
  homeAdBanner: {
    enabled: true,
    network: 'none',
    embedCode: '',
    adUnitId: '',
    heightPx: 72,
    updatedAt: '',
  },
  updatedAt: '',
};

function normalizeActionTarget(val: unknown): AnnouncementActionTarget {
  if (val === 'about' || val === 'help') {
    return val;
  }
  return 'none';
}

function normalizeAdNetwork(val: unknown): AdNetworkType {
  if (
    val === 'adsterra' ||
    val === 'monetag' ||
    val === 'admob' ||
    val === 'custom'
  ) {
    return val;
  }
  return 'none';
}

function normalizeAdHeight(val: unknown): number {
  const allowed = [60, 72, 90, 120];
  const n = typeof val === 'number' ? Math.round(val) : Number(val);
  if (!Number.isFinite(n)) return 72;
  let closest = allowed[0];
  for (const candidate of allowed) {
    if (Math.abs(candidate - n) < Math.abs(closest - n)) {
      closest = candidate;
    }
  }
  return closest;
}

export function normalizeAppControlsConfig(
  raw: Partial<AppControlsConfig> | null | undefined
): AppControlsConfig {
  const rawAnn = raw?.announcement;
  const rawAd = raw?.homeAdBanner;

  return {
    announcement: {
      enabled: Boolean(rawAnn?.enabled),
      title: typeof rawAnn?.title === 'string' ? rawAnn.title.trim().slice(0, 120) : '',
      message: typeof rawAnn?.message === 'string' ? rawAnn.message.trim().slice(0, 400) : '',
      actionLabel:
        typeof rawAnn?.actionLabel === 'string'
          ? rawAnn.actionLabel.trim().slice(0, 32)
          : '',
      actionTarget: normalizeActionTarget(rawAnn?.actionTarget),
      updatedAt: typeof rawAnn?.updatedAt === 'string' ? rawAnn.updatedAt : '',
    },
    homeAdBanner: {
      enabled: typeof rawAd?.enabled === 'boolean' ? rawAd.enabled : true,
      network: normalizeAdNetwork(rawAd?.network),
      embedCode:
        typeof rawAd?.embedCode === 'string' ? rawAd.embedCode.trim().slice(0, 12000) : '',
      adUnitId:
        typeof rawAd?.adUnitId === 'string' ? rawAd.adUnitId.trim().slice(0, 160) : '',
      heightPx: normalizeAdHeight(rawAd?.heightPx),
      updatedAt: typeof rawAd?.updatedAt === 'string' ? rawAd.updatedAt : '',
    },
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

export function loadCachedAppControlsConfig(): AppControlsConfig {
  try {
    const raw = localStorage.getItem(APP_CONTROLS_CACHE_KEY);
    if (!raw) return DEFAULT_APP_CONTROLS_CONFIG;
    return normalizeAppControlsConfig(JSON.parse(raw) as Partial<AppControlsConfig>);
  } catch {
    return DEFAULT_APP_CONTROLS_CONFIG;
  }
}

function cacheAppControlsConfig(config: AppControlsConfig): void {
  try {
    localStorage.setItem(APP_CONTROLS_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function subscribeAppControlsConfig(
  onConfig: (
    config: AppControlsConfig,
    syncState: FirestoreSyncState,
    errorMessage?: string
  ) => void
): () => void {
  if (!isFirebaseConfigured || !db) {
    onConfig(loadCachedAppControlsConfig(), 'unconfigured');
    return () => {};
  }

  try {
    const configRef = doc(db, 'app_config', 'app_controls');

    return onSnapshot(
      configRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const normalized = normalizeAppControlsConfig(
            snapshot.data() as Partial<AppControlsConfig>
          );
          cacheAppControlsConfig(normalized);
          onConfig(normalized, 'synced');
        } else {
          onConfig(loadCachedAppControlsConfig(), 'synced');
        }
      },
      (err) => {
        onConfig(
          loadCachedAppControlsConfig(),
          'error',
          err?.message || 'Could not load App Controls settings from Firestore'
        );
      }
    );
  } catch (err) {
    onConfig(
      loadCachedAppControlsConfig(),
      'error',
      err instanceof Error ? err.message : 'Firestore initialization failed'
    );
    return () => {};
  }
}

export async function saveAppControlsConfig(
  next: Partial<Pick<AppControlsConfig, 'announcement' | 'homeAdBanner'>>,
  current?: AppControlsConfig
): Promise<AppControlsConfig> {
  if (!isFirebaseConfigured || !db || !auth?.currentUser) {
    throw new Error('Sign in with your admin Google account first.');
  }
  const currentEmail = (auth.currentUser.email || '').trim().toLowerCase();
  if (currentEmail !== ADMIN_EMAIL || !auth.currentUser.emailVerified) {
    throw new Error('Only the verified admin account can update App Controls.');
  }

  const base = current || loadCachedAppControlsConfig();
  const nowIso = new Date().toISOString();
  const normalized = normalizeAppControlsConfig({
    announcement: next.announcement
      ? {
          ...next.announcement,
          updatedAt: next.announcement.updatedAt || nowIso,
        }
      : base.announcement,
    homeAdBanner: next.homeAdBanner
      ? {
          ...next.homeAdBanner,
          updatedAt: next.homeAdBanner.updatedAt || nowIso,
        }
      : base.homeAdBanner,
    updatedAt: nowIso,
    updatedBy: currentEmail,
  });

  const payload = {
    announcement: normalized.announcement,
    homeAdBanner: normalized.homeAdBanner,
    updatedAt: normalized.updatedAt,
    updatedBy: currentEmail,
  };

  const configRef = doc(db, 'app_config', 'app_controls');
  await Promise.race([
    setDoc(configRef, payload, { merge: true }),
    new Promise<never>((_, reject) =>
      setTimeout(() => {
        void diagnoseFirestoreTimeout('app_config/app_controls').then((reason) =>
          reject(new Error(reason))
        );
      }, 12000)
    ),
  ]);
  cacheAppControlsConfig(normalized);
  return normalized;
}
