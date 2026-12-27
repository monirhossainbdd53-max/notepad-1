import rawConfig from '../../app.config.json';

export interface AppBrandingConfig {
  appName: string;
  appTagline: string;
  appDescription: string;
  supportSenderName: string;
  adminEmail: string;
  officialSpaceUrl: string;
  backupFileName: string;
  androidPackageId: string;
  apkOutputName: string;
  fcmUpdateTopic: string;
}

const envAdmin =
  typeof import.meta !== 'undefined' &&
  typeof import.meta.env?.VITE_ADMIN_EMAIL === 'string'
    ? import.meta.env.VITE_ADMIN_EMAIL.trim()
    : '';

export const APP_CONFIG: AppBrandingConfig = {
  appName: (rawConfig.appName || 'Note').trim(),
  appTagline: (rawConfig.appTagline || 'Capture your thoughts').trim(),
  appDescription: (
    rawConfig.appDescription || 'A minimal, distraction-free notes and folder workspace.'
  ).trim(),
  supportSenderName: (rawConfig.supportSenderName || 'Note Support').trim(),
  adminEmail: (envAdmin || rawConfig.adminEmail || '').trim().toLowerCase(),
  officialSpaceUrl: (rawConfig.officialSpaceUrl || 'https://example.com').trim(),
  backupFileName: (rawConfig.backupFileName || 'note-backup.json').trim(),
  androidPackageId: (rawConfig.androidPackageId || 'com.example.notes').trim(),
  apkOutputName: (rawConfig.apkOutputName || 'Note.apk').trim(),
  fcmUpdateTopic: (rawConfig.fcmUpdateTopic || 'app_updates').trim(),
};
