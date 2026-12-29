import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  User,
} from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId
);

export const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId?.trim() ||
  undefined;

export const firebaseApp = isFirebaseConfigured
  ? getApps().length > 0
    ? getApps()[0]
    : initializeApp(firebaseConfig)
  : null;
export const auth: Auth | null = firebaseApp ? getAuth(firebaseApp) : null;
export const db: Firestore | null = firebaseApp
  ? (() => {
      try {
        return initializeFirestore(
          firebaseApp,
          { experimentalAutoDetectLongPolling: true },
          firestoreDatabaseId
        );
      } catch {
        return firestoreDatabaseId
          ? getFirestore(firebaseApp, firestoreDatabaseId)
          : getFirestore(firebaseApp);
      }
    })()
  : null;

export async function diagnoseFirestoreTimeout(docPath: string): Promise<string> {
  const dbName = firestoreDatabaseId || '(default)';
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseConfig.projectId
      )}/databases/${encodeURIComponent(dbName)}/documents/${docPath}`
    );
    const json = (await res.json()) as { error?: { status?: string; message?: string } };
    if (json?.error?.status === 'NOT_FOUND' && json.error.message?.includes('does not exist')) {
      return `Firestore database "${dbName}" does not exist in project "${firebaseConfig.projectId}". Create it in Firebase Console or configure its Database ID.`;
    }
    if (json?.error?.status === 'PERMISSION_DENIED') {
      return 'Permission denied by Firestore Rules. Publish the updated rules in Firebase Console.';
    }
    if (json?.error?.message) {
      return json.error.message;
    }
  } catch {
    // Ignore network diagnostic error
  }
  return 'Save timed out. Check your internet connection and Firebase Firestore Rules.';
}

function createGoogleProvider(includeDriveScope: boolean, forceConsent = false): GoogleAuthProvider {
  const p = new GoogleAuthProvider();
  if (includeDriveScope) {
    SCOPES.forEach((scope) => p.addScope(scope));
  }
  p.setCustomParameters({
    prompt: forceConsent ? 'consent select_account' : 'select_account',
  });
  return p;
}

let isSigningIn = false;
let nativeInitialized = false;
// Keep OAuth access token strictly in memory (never in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

async function ensureNativeSocialLoginInitialized(): Promise<void> {
  if (nativeInitialized) return;
  if (!firebaseConfig.oAuthClientId) {
    throw new Error('Google OAuth Client ID is not configured yet');
  }
  await SocialLogin.initialize({
    google: {
      webClientId: firebaseConfig.oAuthClientId,
      mode: 'online',
    },
  });
  nativeInitialized = true;
}

export function initFirebaseAuth(
  onUserChange: (user: User | null, hasDriveToken: boolean) => void
) {
  if (!auth) {
    onUserChange(null, false);
    return () => {};
  }

  if (!isNativeApp()) {
    void getRedirectResult(auth)
      .then((result) => {
        if (result) {
          const credential = GoogleAuthProvider.credentialFromResult(result);
          if (credential?.accessToken) {
            cachedAccessToken = credential.accessToken;
          }
          onUserChange(result.user, Boolean(cachedAccessToken));
        }
      })
      .catch(() => {
        // Ignore stale redirect errors; interactive sign-in surfaces active errors
      });
  }

  return onAuthStateChanged(auth, (user) => {
    if (user) {
      onUserChange(user, Boolean(cachedAccessToken));
    } else {
      cachedAccessToken = null;
      if (!isSigningIn) {
        onUserChange(null, false);
      }
    }
  });
}

function formatBrowserAuthError(err: unknown): Error {
  const errObj = err as { code?: string; message?: string };
  const code = errObj?.code || '';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain') {
    return new Error(
      `Domain "${host}" is not authorized for sign-in. Add it in Firebase Console → Authentication → Settings → Authorized domains.`
    );
  }
  if (code === 'auth/popup-blocked') {
    return new Error(
      'Sign-in popup was blocked by your browser. Allow popups for this site or open in a new tab.'
    );
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'Google Sign-In is disabled in Firebase Console → Authentication → Sign-in method.'
    );
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    const cancelled = new Error('Sign-in cancelled');
    (cancelled as Error & { code?: string }).code = 'USER_CANCELLED';
    return cancelled;
  }
  return err instanceof Error ? err : new Error(errObj?.message || 'Google sign-in failed');
}

export async function signInWithGoogle(
  forceRefreshToken = false,
  requireDriveScope = false
): Promise<{ user: User; accessToken: string | null }> {
  if (!auth) {
    throw new Error('Firebase is not configured yet');
  }
  try {
    isSigningIn = true;

    if (isNativeApp()) {
      await ensureNativeSocialLoginInitialized();
      const loginRes = await SocialLogin.login({
        provider: 'google',
        options: {
          scopes: SCOPES,
          style: 'standard',
          forceRefreshToken,
        },
      });

      if (loginRes.result.responseType !== 'online') {
        throw new Error('Unexpected offline login response');
      }

      const idToken = loginRes.result.idToken;
      const accessToken = loginRes.result.accessToken?.token;

      if (!idToken) {
        throw new Error('Could not obtain Google ID token');
      }

      const credential = GoogleAuthProvider.credential(idToken);
      const userCred = await signInWithCredential(auth, credential);

      if (accessToken) {
        cachedAccessToken = accessToken;
      } else if (requireDriveScope) {
        throw new Error('Could not obtain Google Drive access token');
      }

      return { user: userCred.user, accessToken: cachedAccessToken };
    }

    const webProvider = createGoogleProvider(requireDriveScope, forceRefreshToken);
    try {
      const result = await signInWithPopup(auth, webProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
      } else if (requireDriveScope) {
        throw new Error('Could not obtain Google Drive access token');
      }
      return { user: result.user, accessToken: cachedAccessToken };
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const isTopLevelWindow =
        typeof window !== 'undefined' && window.self === window.top;
      if (code === 'auth/popup-blocked' && isTopLevelWindow) {
        await signInWithRedirect(auth, webProvider);
        return new Promise(() => {});
      }
      throw formatBrowserAuthError(err);
    }
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogle(): Promise<void> {
  cachedAccessToken = null;
  if (isNativeApp()) {
    try {
      await ensureNativeSocialLoginInitialized();
      await SocialLogin.logout({ provider: 'google' });
    } catch {
      // Ignore native logout cleanup errors
    }
  }
  if (auth) {
    await signOut(auth);
  }
}

export function getCachedDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function hasDriveAccessToken(): boolean {
  return Boolean(cachedAccessToken);
}

export async function ensureDriveAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedAccessToken) return cachedAccessToken;
  const { accessToken } = await signInWithGoogle(forceRefresh, true);
  if (!accessToken) {
    throw new Error('Could not obtain Google Drive access token');
  }
  return accessToken;
}

export interface DriveBackupFileMeta {
  id: string;
  modifiedTime?: string;
}

export async function findDriveBackupFile(
  accessToken: string,
  fileName: string
): Promise<DriveBackupFileMeta | null> {
  const safeName = fileName.replace(/'/g, "\\'").trim();
  if (!safeName) return null;

  const query = encodeURIComponent(`name='${safeName}' and trashed=false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&spaces=drive&orderBy=modifiedTime%20desc&fields=files(id,modifiedTime)&pageSize=1`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    const errInfo = await extractDriveApiError(res, 'Drive backup lookup failed');
    if (errInfo.isAuthOrScopeError) {
      cachedAccessToken = null;
      throw new Error('AUTH_EXPIRED');
    }
    throw new Error(errInfo.message);
  }

  const json = (await res.json()) as { files?: Array<{ id?: string; modifiedTime?: string }> };
  const first = json.files?.[0];
  if (!first?.id) return null;
  return { id: first.id, modifiedTime: first.modifiedTime };
}

export async function downloadDriveBackupJson<T>(
  fileName: string,
  explicitAccessToken?: string
): Promise<{ fileId: string; modifiedTime?: string; data: T } | null> {
  const token = explicitAccessToken || cachedAccessToken;
  if (!token) return null;

  const meta = await findDriveBackupFile(token, fileName);
  if (!meta) return null;

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(meta.id)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  if (res.status === 404) {
    return null;
  }

  if (!res.ok) {
    const errInfo = await extractDriveApiError(res, 'Drive backup download failed');
    if (errInfo.isAuthOrScopeError) {
      cachedAccessToken = null;
      throw new Error('AUTH_EXPIRED');
    }
    throw new Error(errInfo.message);
  }

  const text = await res.text();
  if (!text.trim()) return null;

  const data = JSON.parse(text) as T;
  return { fileId: meta.id, modifiedTime: meta.modifiedTime, data };
}

export async function upsertDriveBackupJson(
  fileName: string,
  data: unknown,
  options?: { fileId?: string | null; accessToken?: string }
): Promise<{ fileId: string; modifiedTime: string }> {
  const token = options?.accessToken || cachedAccessToken;
  if (!token) {
    throw new Error('NO_TOKEN');
  }

  const serialized = JSON.stringify(data);

  const sendMultipart = async (targetFileId: string | null) => {
    const metadata: { name: string; mimeType: string } = {
      name: fileName,
      mimeType: 'application/json',
    };
    const boundary = `note_sync_${Date.now().toString(36)}`;
    const body = new Blob(
      [
        `--${boundary}\r\n`,
        `Content-Type: application/json; charset=UTF-8\r\n\r\n`,
        `${JSON.stringify(metadata)}\r\n`,
        `--${boundary}\r\n`,
        `Content-Type: application/json; charset=UTF-8\r\n\r\n`,
        serialized,
        `\r\n--${boundary}--`,
      ],
      { type: `multipart/related; boundary=${boundary}` }
    );

    const url = targetFileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
          targetFileId
        )}?uploadType=multipart&fields=id,modifiedTime`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime';

    return fetch(url, {
      method: targetFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    });
  };

  let targetFileId = options?.fileId || null;
  if (!targetFileId) {
    const existing = await findDriveBackupFile(token, fileName);
    targetFileId = existing?.id || null;
  }

  let res = await sendMultipart(targetFileId);

  // If the cached Drive file ID was deleted manually in Drive, recreate it cleanly.
  if (targetFileId && res.status === 404) {
    res = await sendMultipart(null);
  }

  if (!res.ok) {
    const errInfo = await extractDriveApiError(res, 'Drive backup sync failed');
    if (errInfo.isAuthOrScopeError) {
      cachedAccessToken = null;
      throw new Error('AUTH_EXPIRED');
    }
    throw new Error(errInfo.message);
  }

  const json = (await res.json()) as { id?: string; modifiedTime?: string };
  return {
    fileId: json.id || targetFileId || '',
    modifiedTime: json.modifiedTime || new Date().toISOString(),
  };
}

async function extractDriveApiError(res: Response, fallback: string): Promise<{
  message: string;
  isAuthOrScopeError: boolean;
}> {
  let message = fallback;
  let isAuthOrScopeError = res.status === 401;

  try {
    const json = (await res.json()) as {
      error?: {
        code?: number;
        message?: string;
        status?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    };
    const apiMsg = json?.error?.message?.trim();
    const reasons = (json?.error?.errors || []).map((e) => e.reason || '');
    const status = json?.error?.status || '';

    if (
      res.status === 401 ||
      (res.status === 403 &&
        (reasons.includes('insufficientPermissions') ||
          status === 'PERMISSION_DENIED' && apiMsg?.toLowerCase().includes('scope') ||
          apiMsg?.toLowerCase().includes('insufficient')))
    ) {
      isAuthOrScopeError = true;
    }

    if (apiMsg) {
      message = apiMsg;
    }
  } catch {
    // Keep fallback error message
  }

  return { message, isAuthOrScopeError };
}

async function ensureDriveFolderId(
  accessToken: string,
  folderName: string
): Promise<string | null> {
  const safeName = folderName.replace(/'/g, "\\'").trim();
  if (!safeName) return null;

  const query = encodeURIComponent(
    `name='${safeName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&spaces=drive&fields=files(id,name)&pageSize=1`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!searchRes.ok) {
    const errInfo = await extractDriveApiError(searchRes, 'Drive folder lookup failed');
    if (errInfo.isAuthOrScopeError) {
      cachedAccessToken = null;
      throw new Error('AUTH_EXPIRED');
    }
    return null;
  }

  const searchJson = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchJson.files && searchJson.files.length > 0) {
    return searchJson.files[0].id;
  }

  const createRes = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName.trim(),
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );

  if (!createRes.ok) {
    const errInfo = await extractDriveApiError(createRes, 'Drive folder creation failed');
    if (errInfo.isAuthOrScopeError) {
      cachedAccessToken = null;
      throw new Error('AUTH_EXPIRED');
    }
    return null;
  }
  const created = (await createRes.json()) as { id?: string };
  return created.id || null;
}

export async function uploadFileToGoogleDrive(params: {
  fileName: string;
  mimeType: string;
  data: Uint8Array | string;
  folderName?: string;
}): Promise<{
  fileId: string;
  fileName: string;
  modifiedTime: string;
  webViewLink?: string;
}> {
  const uploadWithToken = async (accessToken: string) => {
    const folderId = params.folderName
      ? await ensureDriveFolderId(accessToken, params.folderName).catch((err) => {
          if (err instanceof Error && err.message === 'AUTH_EXPIRED') throw err;
          return null;
        })
      : null;

    const metadata: { name: string; mimeType: string; parents?: string[] } = {
      name: params.fileName,
      mimeType: params.mimeType,
    };
    if (folderId) {
      metadata.parents = [folderId];
    }

    const boundary = `note_drive_upload_${Date.now().toString(36)}`;
    const payloadBlob =
      typeof params.data === 'string'
        ? new Blob([params.data], { type: params.mimeType })
        : (() => {
            const copy = new Uint8Array(params.data.byteLength);
            copy.set(params.data);
            return new Blob([copy.buffer], { type: params.mimeType });
          })();

    const multipartBlob = new Blob(
      [
        `--${boundary}\r\n`,
        `Content-Type: application/json; charset=UTF-8\r\n\r\n`,
        `${JSON.stringify(metadata)}\r\n`,
        `--${boundary}\r\n`,
        `Content-Type: ${params.mimeType}\r\n\r\n`,
        payloadBlob,
        `\r\n--${boundary}--`,
      ],
      { type: `multipart/related; boundary=${boundary}` }
    );

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBlob,
      }
    );

    if (!res.ok) {
      const errInfo = await extractDriveApiError(res, 'Could not upload file to Google Drive');
      if (errInfo.isAuthOrScopeError) {
        cachedAccessToken = null;
        throw new Error('AUTH_EXPIRED');
      }
      throw new Error(errInfo.message);
    }

    const json = (await res.json()) as {
      id: string;
      name?: string;
      modifiedTime?: string;
      webViewLink?: string;
    };

    return {
      fileId: json.id,
      fileName: json.name || params.fileName,
      modifiedTime: json.modifiedTime || new Date().toISOString(),
      webViewLink: json.webViewLink,
    };
  };

  let token = await ensureDriveAccessToken();
  try {
    return await uploadWithToken(token);
  } catch (err) {
    if (err instanceof Error && err.message === 'AUTH_EXPIRED') {
      token = await ensureDriveAccessToken(true);
      return await uploadWithToken(token);
    }
    throw err;
  }
}
