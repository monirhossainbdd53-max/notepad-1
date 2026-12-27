import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { APP_CONFIG } from '../config/appConfig';

function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export const APP_UPDATE_NOTIFICATION_ID = 2001;
const UPDATE_CHANNEL_ID = 'notes_app_updates';

async function ensureUpdateChannel(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await LocalNotifications.createChannel({
      id: UPDATE_CHANNEL_ID,
      name: 'App Updates',
      description: `Notifications when a new version of ${APP_CONFIG.appName} is available`,
      importance: 4,
      visibility: 1,
    });
  } catch {
    // Ignore channel errors on unsupported platforms
  }
}

export async function notifyAppUpdateStatusBar(
  latestVersion: string,
  downloadUrl: string
): Promise<boolean> {
  if (!isNativePlatform()) return false;
  try {
    const current = await LocalNotifications.checkPermissions();
    let granted = current.display === 'granted';
    if (!granted) {
      const req = await LocalNotifications.requestPermissions();
      granted = req.display === 'granted';
    }
    if (!granted) return false;

    await ensureUpdateChannel();
    await LocalNotifications.cancel({
      notifications: [{ id: APP_UPDATE_NOTIFICATION_ID }],
    });
    await LocalNotifications.schedule({
      notifications: [
        {
          id: APP_UPDATE_NOTIFICATION_ID,
          title: `${APP_CONFIG.appName} Update Available (v${latestVersion})`,
          body: 'A new APK version is ready to download. Tap to update.',
          channelId: UPDATE_CHANNEL_ID,
          smallIcon: 'ic_stat_notification',
          iconColor: '#D6AD3A',
          foreground: true,
          isExactNotification: false,
          extra: {
            type: 'app_update',
            version: latestVersion,
            downloadUrl,
          },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function clearAppUpdateStatusBarNotification(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: APP_UPDATE_NOTIFICATION_ID }],
    });
    await LocalNotifications.removeDeliveredNotificationsById({
      ids: [APP_UPDATE_NOTIFICATION_ID],
    });
  } catch {
    // Ignore cleanup errors
  }
}

export const PDF_DOWNLOAD_CHANNEL_ID = 'notes_pdf_downloads';
export const PDF_DOWNLOAD_NOTIFICATION_TYPE = 'pdf_download';
let nextPdfNotificationId = 2100;

async function ensurePdfDownloadChannel(): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await LocalNotifications.createChannel({
      id: PDF_DOWNLOAD_CHANNEL_ID,
      name: 'PDF Downloads',
      description: `Notifications when a PDF or backup finishes saving in ${APP_CONFIG.appName}`,
      importance: 4,
      visibility: 1,
    });
  } catch {
    // Ignore channel errors on unsupported platforms
  }
}

export async function notifyPdfDownloadComplete(params: {
  fileName: string;
  mode: 'drive' | 'saved' | 'shared' | 'downloaded';
  mimeType: string;
  fileUri?: string;
  driveUrl?: string;
  noteCount?: number;
}): Promise<boolean> {
  if (!isNativePlatform()) return false;
  try {
    const current = await LocalNotifications.checkPermissions();
    let granted = current.display === 'granted';
    if (!granted) {
      const req = await LocalNotifications.requestPermissions();
      granted = req.display === 'granted';
    }
    if (!granted) return false;

    await ensurePdfDownloadChannel();
    const id = nextPdfNotificationId++;
    if (nextPdfNotificationId > 2999) {
      nextPdfNotificationId = 2100;
    }

    const isZip = params.mimeType === 'application/zip';
    const title =
      params.mode === 'drive'
        ? isZip
          ? 'PDF Backup Saved to Drive'
          : 'PDF Saved to Google Drive'
        : isZip
          ? 'PDF Backup Ready'
          : 'PDF Download Complete';
    const body =
      params.mode === 'drive'
        ? `${params.fileName} — Tap to open in Google Drive.`
        : params.mode === 'saved'
          ? `${params.fileName} saved to Documents/Note. Tap to open or share.`
          : `${params.fileName} is ready. Tap to open or share.`;

    await LocalNotifications.schedule({
      notifications: [
        {
          id,
          title,
          body,
          channelId: PDF_DOWNLOAD_CHANNEL_ID,
          smallIcon: 'ic_stat_notification',
          iconColor: '#D6AD3A',
          foreground: true,
          isExactNotification: false,
          extra: {
            type: PDF_DOWNLOAD_NOTIFICATION_TYPE,
            fileName: params.fileName,
            mode: params.mode,
            mimeType: params.mimeType,
            fileUri: params.fileUri || '',
            driveUrl: params.driveUrl || '',
            noteCount: params.noteCount,
          },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

