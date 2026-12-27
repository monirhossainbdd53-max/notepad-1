import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  ActionPerformed,
  PushNotifications,
  PushNotificationSchema,
} from '@capacitor/push-notifications';
import { APP_CONFIG } from '../config/appConfig';

const UPDATE_CHANNEL_ID = 'notes_app_updates';
const UPDATE_TOPIC = 'app_updates';

interface AppPushBridgePlugin {
  isFcmReady(): Promise<{ ready: boolean }>;
  subscribeToTopic?(options: { topic: string }): Promise<{ subscribed?: boolean }>;
}

const AppPushBridge = registerPlugin<AppPushBridgePlugin>('AppPushBridge');

export interface PushUpdateCallbacks {
  onUpdatePush: (data: Record<string, string>) => void;
}

function isAndroidNative(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

async function isFirebaseMessagingAvailable(): Promise<boolean> {
  if (!isAndroidNative() || !Capacitor.isPluginAvailable('AppPushBridge')) {
    return false;
  }
  try {
    const res = await AppPushBridge.isFcmReady();
    return Boolean(res?.ready);
  } catch {
    return false;
  }
}

function normalizePushData(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string') {
      result[key] = value;
    } else if (value !== null && value !== undefined) {
      result[key] = String(value);
    }
  }
  return result;
}

export async function initPushUpdateNotifications({
  onUpdatePush,
}: PushUpdateCallbacks): Promise<() => void> {
  if (!isAndroidNative()) {
    return () => {};
  }

  const fcmReady = await isFirebaseMessagingAvailable();
  if (!fcmReady) {
    return () => {};
  }

  let disposed = false;
  const handles: Array<{ remove: () => Promise<void> }> = [];

  try {
    await PushNotifications.createChannel({
      id: UPDATE_CHANNEL_ID,
      name: 'App Updates',
      description: `Notifications when a new version of ${APP_CONFIG.appName} is available`,
      importance: 4,
      visibility: 1,
    });
  } catch {
    // Ignore channel creation issues on older Android versions
  }

  try {
    const receivedHandle = await PushNotifications.addListener(
      'pushNotificationReceived',
      (notification: PushNotificationSchema) => {
        if (disposed) return;
        const data = normalizePushData(notification?.data);
        if (data.type === 'app_update' || data.latestVersion) {
          onUpdatePush(data);
        }
      }
    );
    handles.push(receivedHandle);

    const actionHandle = await PushNotifications.addListener(
      'pushNotificationActionPerformed',
      (action: ActionPerformed) => {
        if (disposed) return;
        const data = normalizePushData(action?.notification?.data);
        if (data.type === 'app_update' || data.latestVersion) {
          onUpdatePush(data);
        }
      }
    );
    handles.push(actionHandle);

    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') {
      perm = await PushNotifications.requestPermissions();
    }

    if (perm.receive === 'granted' && !disposed) {
      await PushNotifications.register();
      if (typeof AppPushBridge.subscribeToTopic === 'function') {
        try {
          await AppPushBridge.subscribeToTopic({ topic: UPDATE_TOPIC });
        } catch {
          // Ignore if native bridge handles topic subscription internally
        }
      }
    }
  } catch {
    // Gracefully skip if Google Play Services or google-services.json is not present
  }

  return () => {
    disposed = true;
    for (const h of handles) {
      void h.remove().catch(() => {});
    }
  };
}
