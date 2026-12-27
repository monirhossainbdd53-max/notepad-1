import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { TextToolId, TextToolRule, TextToolsConfig } from '../types/notes';
import { ADMIN_EMAIL, FirestoreSyncState } from './adminConfigService';
import { auth, db, diagnoseFirestoreTimeout, isFirebaseConfigured } from './googleAuthDrive';

const TEXT_TOOLS_CACHE_KEY = 'notes_text_tools_config_cache_v1';

export interface TextToolMeta {
  id: TextToolId;
  label: string;
  defaultEnabled: boolean;
}

export const TEXT_TOOLS_CATALOG: TextToolMeta[] = [
  { id: 'bold', label: 'Bold', defaultEnabled: true },
  { id: 'italic', label: 'Italic', defaultEnabled: true },
  { id: 'underline', label: 'Underline', defaultEnabled: true },
  { id: 'strikethrough', label: 'Strikethrough', defaultEnabled: true },
  { id: 'highlight', label: 'Highlight', defaultEnabled: true },
  { id: 'text_color', label: 'Text Color', defaultEnabled: true },
  { id: 'bullet_list', label: 'Bullet List', defaultEnabled: true },
  { id: 'text_size', label: 'Text Size', defaultEnabled: true },
  { id: 'simple_table', label: 'Simple Table', defaultEnabled: true },
  { id: 'insert_link', label: 'Insert Link', defaultEnabled: true },
  { id: 'divider', label: 'Divider Line', defaultEnabled: true },
  { id: 'quick_sketch', label: 'Quick Sketch', defaultEnabled: true },
  { id: 'add_image', label: 'Add Image', defaultEnabled: true },
  { id: 'take_photo', label: 'Take Photo', defaultEnabled: true },
  { id: 'voice_typing', label: 'Voice Typing', defaultEnabled: true },
  { id: 'translate', label: 'Translate', defaultEnabled: true },
  { id: 'quote', label: 'Quote', defaultEnabled: true },
  { id: 'numbered_list', label: 'Numbered List', defaultEnabled: true },
  { id: 'checklist', label: 'Checklist', defaultEnabled: true },
  { id: 'code_block', label: 'Code Block', defaultEnabled: true },
  { id: 'ocr_scan', label: 'Scan Text (OCR)', defaultEnabled: true },
  { id: 'ai_enhance', label: 'AI Enhance', defaultEnabled: true },
];

export function buildDefaultToolsMap(): Record<TextToolId, TextToolRule> {
  const map = {} as Record<TextToolId, TextToolRule>;
  for (const item of TEXT_TOOLS_CATALOG) {
    map[item.id] = {
      enabled: item.defaultEnabled,
    };
  }
  return map;
}

export const DEFAULT_TEXT_TOOLS_CONFIG: TextToolsConfig = {
  tools: buildDefaultToolsMap(),
  updatedAt: '',
};

export function normalizeTextToolsConfig(
  raw: Partial<TextToolsConfig> | null | undefined
): TextToolsConfig {
  const defaults = buildDefaultToolsMap();
  const rawTools = raw?.tools && typeof raw.tools === 'object' ? raw.tools : undefined;

  const tools = {} as Record<TextToolId, TextToolRule>;
  for (const item of TEXT_TOOLS_CATALOG) {
    const candidate = rawTools?.[item.id];
    tools[item.id] = {
      enabled:
        typeof candidate?.enabled === 'boolean'
          ? candidate.enabled
          : defaults[item.id].enabled,
    };
  }

  return {
    tools,
    updatedAt: typeof raw?.updatedAt === 'string' ? raw.updatedAt : '',
    updatedBy: typeof raw?.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

export function loadCachedTextToolsConfig(): TextToolsConfig {
  try {
    const raw = localStorage.getItem(TEXT_TOOLS_CACHE_KEY);
    if (!raw) return DEFAULT_TEXT_TOOLS_CONFIG;
    return normalizeTextToolsConfig(JSON.parse(raw) as Partial<TextToolsConfig>);
  } catch {
    return DEFAULT_TEXT_TOOLS_CONFIG;
  }
}

function cacheTextToolsConfig(config: TextToolsConfig): void {
  try {
    localStorage.setItem(TEXT_TOOLS_CACHE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function subscribeTextToolsConfig(
  onConfig: (
    config: TextToolsConfig,
    syncState: FirestoreSyncState,
    errorMessage?: string
  ) => void
): () => void {
  if (!isFirebaseConfigured || !db) {
    onConfig(loadCachedTextToolsConfig(), 'unconfigured');
    return () => {};
  }

  try {
    const configRef = doc(db, 'app_config', 'text_tools');

    return onSnapshot(
      configRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const normalized = normalizeTextToolsConfig(snapshot.data() as Partial<TextToolsConfig>);
          cacheTextToolsConfig(normalized);
          onConfig(normalized, 'synced');
        } else {
          onConfig(loadCachedTextToolsConfig(), 'synced');
        }
      },
      (err) => {
        onConfig(
          loadCachedTextToolsConfig(),
          'error',
          err?.message || 'Could not load Text Tools settings from Firestore'
        );
      }
    );
  } catch (err) {
    onConfig(
      loadCachedTextToolsConfig(),
      'error',
      err instanceof Error ? err.message : 'Firestore initialization failed'
    );
    return () => {};
  }
}

export async function saveTextToolsConfig(
  nextTools: Record<TextToolId, TextToolRule>
): Promise<TextToolsConfig> {
  if (!isFirebaseConfigured || !db || !auth?.currentUser) {
    throw new Error('Sign in with your admin Google account first.');
  }
  const currentEmail = (auth.currentUser.email || '').trim().toLowerCase();
  if (currentEmail !== ADMIN_EMAIL || !auth.currentUser.emailVerified) {
    throw new Error('Only the verified admin account can update Text Tools settings.');
  }

  const normalized = normalizeTextToolsConfig({
    tools: nextTools,
    updatedAt: new Date().toISOString(),
    updatedBy: currentEmail,
  });

  const payload = {
    tools: normalized.tools,
    updatedAt: normalized.updatedAt,
    updatedBy: currentEmail,
  };

  const configRef = doc(db, 'app_config', 'text_tools');
  await Promise.race([
    setDoc(configRef, payload),
    new Promise<never>((_, reject) =>
      setTimeout(() => {
        void diagnoseFirestoreTimeout('app_config/text_tools').then((reason) =>
          reject(new Error(reason))
        );
      }, 12000)
    ),
  ]);
  cacheTextToolsConfig(normalized);
  return normalized;
}

export const MAX_SELECTED_TEXT_TOOLS = 10;

const USER_SELECTED_TOOLS_KEY = 'notes_user_selected_text_tools_v1';

export const DEFAULT_SELECTED_TEXT_TOOLS: TextToolId[] = [
  'bold',
  'italic',
  'underline',
  'highlight',
  'text_color',
  'bullet_list',
  'text_size',
  'insert_link',
  'add_image',
  'voice_typing',
];

const VALID_TOOL_IDS = new Set<string>(TEXT_TOOLS_CATALOG.map((item) => item.id));

export function normalizeSelectedTextTools(raw: unknown): TextToolId[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SELECTED_TEXT_TOOLS];
  const unique: TextToolId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_TOOL_IDS.has(item)) {
      const id = item as TextToolId;
      if (!unique.includes(id)) {
        unique.push(id);
      }
    }
    if (unique.length >= MAX_SELECTED_TEXT_TOOLS) break;
  }
  return unique;
}

export function loadSelectedTextTools(): TextToolId[] {
  try {
    const raw = localStorage.getItem(USER_SELECTED_TOOLS_KEY);
    if (!raw) return [...DEFAULT_SELECTED_TEXT_TOOLS];
    return normalizeSelectedTextTools(JSON.parse(raw));
  } catch {
    return [...DEFAULT_SELECTED_TEXT_TOOLS];
  }
}

export function saveSelectedTextTools(tools: TextToolId[]): void {
  try {
    const normalized = normalizeSelectedTextTools(tools);
    localStorage.setItem(USER_SELECTED_TOOLS_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
}
