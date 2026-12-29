import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import {
  AdNetworkType,
  AnnouncementActionTarget,
  AppControlsConfig,
  HomeAdBannerConfig,
  HomeAdCard,
} from '../types/notes';
import { ADMIN_EMAIL, FirestoreSyncState } from './adminConfigService';
import { auth, db, diagnoseFirestoreTimeout, isFirebaseConfigured } from './googleAuthDrive';

const APP_CONTROLS_CACHE_KEY = 'notes_app_controls_cache_v1';

export const AUTO_SCROLL_INTERVAL_MS = 10000;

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
    cards: [],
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

function clampAdHeight(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 72;
  return Math.max(50, Math.min(250, Math.round(n)));
}

export function detectAdHeightFromCode(code: string): number {
  const raw = (code || '').trim();
  if (!raw) return 72;

  const patterns = [
    /['"]height['"]\s*:\s*['"]?(\d{2,3})(?:px)?['"]?/i,
    /\bheight\s*=\s*['"]?(\d{2,3})(?:px)?['"]?/i,
    /\bheight\s*:\s*(\d{2,3})px\b/i,
  ];

  for (const re of patterns) {
    const match = raw.match(re);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed >= 30 && parsed <= 400) {
        return clampAdHeight(parsed);
      }
    }
  }

  return 72;
}

export function getEffectiveHomeAdCards(config: HomeAdBannerConfig): HomeAdCard[] {
  if (Array.isArray(config.cards)) {
    return config.cards;
  }
  const hasLegacyContent =
    config.network !== 'none' ||
    Boolean((config.embedCode || '').trim()) ||
    Boolean((config.adUnitId || '').trim());
  if (hasLegacyContent) {
    return [
      {
        id: 'legacy-card-1',
        network: config.network,
        embedCode: config.embedCode || '',
        adUnitId: config.adUnitId || '',
        heightPx: clampAdHeight(config.heightPx || detectAdHeightFromCode(config.embedCode || '')),
        updatedAt: config.updatedAt || '',
      },
    ];
  }
  return [];
}

function normalizeAdCard(raw: Partial<HomeAdCard> | null | undefined, index: number): HomeAdCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const network = normalizeAdNetwork(raw.network);
  const embedCode = typeof raw.embedCode === 'string' ? raw.embedCode.trim().slice(0, 12000) : '';
  const adUnitId = typeof raw.adUnitId === 'string' ? raw.adUnitId.trim().slice(0, 160) : '';
  if (network === 'none' && !embedCode && !adUnitId) return null;

  const autoHeight = network === 'admob' ? 72 : detectAdHeightFromCode(embedCode);
  const providedHeight = typeof raw.heightPx === 'number' && Number.isFinite(raw.heightPx) ? raw.heightPx : NaN;
  const heightPx = Number.isFinite(providedHeight) && providedHeight > 0
    ? clampAdHeight(providedHeight)
    : autoHeight;

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 80)
      : `ad_card_${index + 1}`;

  return {
    id,
    network,
    embedCode,
    adUnitId,
    heightPx,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '',
  };
}

export function normalizeAppControlsConfig(
  raw: Partial<AppControlsConfig> | null | undefined
): AppControlsConfig {
  const rawAnn = raw?.announcement;
  const rawAd = raw?.homeAdBanner;

  const legacyNetwork = normalizeAdNetwork(rawAd?.network);
  const legacyEmbed =
    typeof rawAd?.embedCode === 'string' ? rawAd.embedCode.trim().slice(0, 12000) : '';
  const legacyUnitId =
    typeof rawAd?.adUnitId === 'string' ? rawAd.adUnitId.trim().slice(0, 160) : '';
  const legacyHeight =
    typeof rawAd?.heightPx === 'number' && Number.isFinite(rawAd.heightPx)
      ? clampAdHeight(rawAd.heightPx)
      : detectAdHeightFromCode(legacyEmbed);

  let normalizedCards: HomeAdCard[] = [];
  if (Array.isArray(rawAd?.cards)) {
    normalizedCards = rawAd.cards
      .map((item, idx) => normalizeAdCard(item, idx))
      .filter((item): item is HomeAdCard => Boolean(item))
      .slice(0, 20);
  } else if (legacyNetwork !== 'none' || legacyEmbed || legacyUnitId) {
    normalizedCards = [
      {
        id: 'legacy-card-1',
        network: legacyNetwork,
        embedCode: legacyEmbed,
        adUnitId: legacyUnitId,
        heightPx: legacyHeight,
        updatedAt: typeof rawAd?.updatedAt === 'string' ? rawAd.updatedAt : '',
      },
    ];
  }

  const primaryCard = normalizedCards[0];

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
      network: primaryCard ? primaryCard.network : 'none',
      embedCode: primaryCard ? primaryCard.embedCode : '',
      adUnitId: primaryCard ? primaryCard.adUnitId : '',
      heightPx: primaryCard ? primaryCard.heightPx : 72,
      updatedAt: typeof rawAd?.updatedAt === 'string' ? rawAd.updatedAt : '',
      cards: normalizedCards,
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
