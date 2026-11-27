import rawConfig from '../../app.config.json';

export interface AppBrandingConfig {
  appName: string;
  appTagline: string;
  appDescription: string;
  premiumName: string;
  supportSenderName: string;
  adminEmail: string;
  officialSpaceUrl: string;
  backupFileName: string;
  androidPackageId: string;
  apkOutputName: string;
  fcmUpdateTopic: string;
  pricing: {
    monthlyBdt: string;
    monthlyUsdt: string;
    yearlyBdt: string;
    yearlyUsdt: string;
  };
}

const envAdmin =
  typeof import.meta !== 'undefined' &&
  typeof import.meta.env?.VITE_ADMIN_EMAIL === 'string'
    ? import.meta.env.VITE_ADMIN_EMAIL.trim()
    : '';

export const APP_CONFIG: AppBrandingConfig = {
  appName: (rawConfig.appName || 'Notes').trim(),
  appTagline: (rawConfig.appTagline || 'Capture your thoughts').trim(),
  appDescription: (
    rawConfig.appDescription || 'A minimal, distraction-free notes and folder workspace.'
  ).trim(),
  premiumName: (rawConfig.premiumName || 'Notes Premium').trim(),
  supportSenderName: (rawConfig.supportSenderName || 'Notes Support').trim(),
  adminEmail: (envAdmin || rawConfig.adminEmail || '').trim().toLowerCase(),
  officialSpaceUrl: (rawConfig.officialSpaceUrl || 'https://example.com').trim(),
  backupFileName: (rawConfig.backupFileName || 'notes-app-backup.json').trim(),
  androidPackageId: (rawConfig.androidPackageId || 'com.example.notes').trim(),
  apkOutputName: (rawConfig.apkOutputName || 'Notes.apk').trim(),
  fcmUpdateTopic: (rawConfig.fcmUpdateTopic || 'app_updates').trim(),
  pricing: {
    monthlyBdt: rawConfig.pricing?.monthlyBdt || '590.00',
    monthlyUsdt: rawConfig.pricing?.monthlyUsdt || '4.99',
    yearlyBdt: rawConfig.pricing?.yearlyBdt || '4790.00',
    yearlyUsdt: rawConfig.pricing?.yearlyUsdt || '39.99',
  },
};
