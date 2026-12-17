import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  ChevronRight,
  Cloud,
  CloudDownload,
  CloudUpload,
  Crown,
  FileDown,
  FileText,
  HelpCircle,
  Info,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ConfirmDialog, InfoSheetDialog } from '../components/ConfirmDialog';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { NavigationShell } from '../components/NavigationShell';
import { TrashRetentionDialog } from '../components/TrashRetentionDialog';
import { APP_CONFIG } from '../config/appConfig';
import { useNotes } from '../context/NotesContext';
import { getInstalledAppVersion } from '../services/appUpdateService';
import { exportNotesAsPdfZip, exportNotesAsTextZip } from '../utils/exportNotesZip';
import { formatFullDate, formatTrashRetentionDuration } from '../utils/noteHelpers';

export function SettingsScreen() {
  const {
    account,
    isPremium,
    canViewSubscriptionPage,
    canUseDriveBackup,
    isAdmin,
    requestUpgrade,
    folders,
    notes,
    authLoading,
    authError,
    driveBusy,
    billingBusy,
    signInGoogleAccount,
    backupToGoogleDrive,
    restoreFromGoogleDrive,
    autoBackup,
    updateAutoBackupSchedule,
    disableAutoBackupSchedule,
    trashRetention,
    restorePurchase,
    navigate,
    showToast,
  } = useNotes();

  const [backupOpen, setBackupOpen] = useState(false);
  const [autoBackupOpen, setAutoBackupOpen] = useState(false);
  const [trashRetentionOpen, setTrashRetentionOpen] = useState(false);
  const [autoMonthsInput, setAutoMonthsInput] = useState('');
  const [autoDaysInput, setAutoDaysInput] = useState('');
  const [driveBackupConfirmOpen, setDriveBackupConfirmOpen] = useState(false);
  const [driveRestoreConfirmOpen, setDriveRestoreConfirmOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreTxId, setRestoreTxId] = useState('');
  const [restoreStatusMsg, setRestoreStatusMsg] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'txt' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState<string>(
    (import.meta.env.VITE_APP_VERSION || '1.0.0').replace(/^v/i, '')
  );

  useEffect(() => {
    let active = true;
    void getInstalledAppVersion()
      .then((ver) => {
        if (active && ver) {
          setAppVersion(ver.replace(/^v/i, ''));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isGuest = account.isGuest !== false;

  const handleExportZip = async (format: 'txt' | 'pdf') => {
    if (exportingFormat) return;
    setExportError(null);
    setExportingFormat(format);
    try {
      const destination = isGuest ? 'device' : 'drive';
      const result =
        format === 'txt'
          ? await exportNotesAsTextZip(notes, folders, { destination })
          : await exportNotesAsPdfZip(notes, folders, { destination });
      if (result.mode === 'drive') {
        showToast(`Saved ${result.fileName} to Google Drive`);
      } else if (result.mode === 'saved') {
        showToast(`Saved ${result.fileName} to Documents/Note`);
      } else if (result.mode === 'shared') {
        showToast(`Ready to save ${result.fileName}`);
      } else {
        showToast(`Downloaded ${result.count} ${format.toUpperCase()} notes`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export unavailable';
      setExportError(msg);
      showToast(msg, 'danger');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleBackUpNowAndDownloadPdf = async () => {
    await backupToGoogleDrive();
    await handleExportZip('pdf');
  };

  const autoBackupStatusLabel = (() => {
    if (!autoBackup.enabled || (autoBackup.months <= 0 && autoBackup.days <= 0)) {
      return 'Off';
    }
    const parts: string[] = [];
    if (autoBackup.months > 0) parts.push(`${autoBackup.months}m`);
    if (autoBackup.days > 0) parts.push(`${autoBackup.days}d`);
    return `Every ${parts.join(' ')}`;
  })();

  const handleOpenAutoBackupDialog = () => {
    const hasConfigured = autoBackup.months > 0 || autoBackup.days > 0;
    setAutoMonthsInput(
      hasConfigured ? (autoBackup.months > 0 ? String(autoBackup.months) : '') : '1'
    );
    setAutoDaysInput(
      hasConfigured ? (autoBackup.days > 0 ? String(autoBackup.days) : '') : '1'
    );
    setAutoBackupOpen(true);
  };

  const handleSaveAutoBackup = (e: React.FormEvent) => {
    e.preventDefault();
    const months = Math.max(0, Math.floor(Number(autoMonthsInput || '0')));
    const days = Math.max(0, Math.floor(Number(autoDaysInput || '0')));
    if (months === 0 && days === 0) {
      showToast('Enter at least 1 month or 1 day', 'danger');
      return;
    }
    updateAutoBackupSchedule(months, days);
    setAutoBackupOpen(false);
  };

  return (
    <NavigationShell showMobileTabs>
      <header className="sticky top-0 z-20 ios-glass-header px-5 sm:px-8 pt-5 pb-3">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
      </header>

      <section className="px-5 sm:px-8 pt-2 space-y-6">
        {/* Data & Backup */}
        <div>
          <h2 className="px-1 mb-2 text-xs font-semibold text-[var(--text-secondary)]">
            Data &amp; Backup
          </h2>
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] divide-y divide-[var(--divider)] overflow-hidden">
            <button
              type="button"
              onClick={() => setBackupOpen(true)}
              className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <Cloud className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Backup &amp; Sync
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    Google Drive &amp; ZIP export
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-[var(--text-secondary)]">
                <span>
                  {!canUseDriveBackup ? 'Premium' : !isGuest ? 'Google Drive' : 'Local'}
                </span>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </span>
            </button>

            <button
              type="button"
              onClick={handleOpenAutoBackupDialog}
              className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <CalendarClock className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Auto Backup
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    Scheduled cloud backup
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                <span>{autoBackupStatusLabel}</span>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTrashRetentionOpen(true)}
              className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Trash Retention
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    Auto-delete deleted notes
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                <span>{formatTrashRetentionDuration(trashRetention, true)}</span>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </span>
            </button>
          </div>
        </div>

        {/* Premium (Hidden for active subscribers and Try Mode users) */}
        {canViewSubscriptionPage && (
          <div>
            <h2 className="px-1 mb-2 text-xs font-semibold text-[var(--text-secondary)]">
              Premium
            </h2>
            <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] divide-y divide-[var(--divider)] overflow-hidden">
              <button
                type="button"
                onClick={() => navigate('premium')}
                className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3.5 min-w-0 flex-1">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Crown className="h-[18px] w-[18px]" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Subscription
                    </span>
                    <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Manage plan &amp; pro features
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-[var(--text-secondary)]">
                  <span>{isPremium ? 'Premium' : 'Free'}</span>
                  <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRestoreOpen(true)}
                className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3.5 min-w-0 flex-1">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <RotateCcw className="h-[18px] w-[18px]" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Restore Purchase
                    </span>
                    <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Verify existing transaction
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}

        {/* App & Support */}
        <div>
          <h2 className="px-1 mb-2 text-xs font-semibold text-[var(--text-secondary)]">
            App &amp; Support
          </h2>
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] divide-y divide-[var(--divider)] overflow-hidden">
            <button
              type="button"
              onClick={() => navigate('help')}
              className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <HelpCircle className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Help &amp; Support
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    FAQ, privacy &amp; terms
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={() => navigate('about')}
              className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <Info className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    About App
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    Updates &amp; app details
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {isAdmin && (
          <div>
            <h2 className="px-1 mb-2 text-xs font-semibold text-[var(--text-secondary)]">
              Admin
            </h2>
            <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] overflow-hidden">
              <button
                type="button"
                onClick={() => navigate('admin')}
                className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3.5 min-w-0 flex-1">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Admin Panel
                    </span>
                    <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Controls, users &amp; announcements
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}

        <p className="pt-2 pb-2 text-center text-xs text-[var(--text-secondary)] tabular-nums">
          {APP_CONFIG.appName} · v{appVersion}
        </p>
      </section>

      <InfoSheetDialog
        open={backupOpen}
        title="Backup & Sync"
        onClose={() => {
          setBackupOpen(false);
          setExportError(null);
        }}
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-[var(--bg-canvas)] border border-[var(--divider)] p-4 space-y-3">
            <div>
              <p className="text-sm font-semibold">Google Drive Backup</p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                {isGuest
                  ? 'Sign in with Google to save and restore your notes via Google Drive.'
                  : account.lastDriveBackupAt
                  ? `Signed in as ${account.email} · Last backup ${formatFullDate(account.lastDriveBackupAt)}`
                  : `Signed in as ${account.email} · Ready to back up`}
              </p>
            </div>

            {isGuest ? (
              <div className="space-y-2.5">
                <GoogleSignInButton onClick={signInGoogleAccount} loading={authLoading} />
                {authError && (
                  <p className="rounded-xl bg-[#E45B5B]/10 border border-[#E45B5B]/25 px-3 py-2 text-xs text-[#C62828] dark:text-[#FCA5A5] select-text">
                    {authError}
                  </p>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={driveBusy || exportingFormat === 'pdf'}
                  onClick={() => {
                    if (!canUseDriveBackup) {
                      setBackupOpen(false);
                      requestUpgrade(`Google Drive cloud backup & restore is a ${APP_CONFIG.premiumName} feature.`);
                      return;
                    }
                    setDriveBackupConfirmOpen(true);
                  }}
                  className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-semibold text-white dark:text-[#171717] disabled:opacity-60 cursor-pointer"
                >
                  {driveBusy || exportingFormat === 'pdf' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : !canUseDriveBackup ? (
                    <Lock className="h-3.5 w-3.5" strokeWidth={2} />
                  ) : (
                    <CloudUpload className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                  Back Up Now
                </button>
                <button
                  type="button"
                  disabled={driveBusy}
                  onClick={() => {
                    if (!canUseDriveBackup) {
                      setBackupOpen(false);
                      requestUpgrade(`Google Drive cloud backup & restore is a ${APP_CONFIG.premiumName} feature.`);
                      return;
                    }
                    setDriveRestoreConfirmOpen(true);
                  }}
                  className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[var(--divider)] bg-[var(--bg-card)] px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-60 cursor-pointer"
                >
                  {driveBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : !canUseDriveBackup ? (
                    <Lock className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={2} />
                  ) : (
                    <CloudDownload className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                  Restore
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={Boolean(exportingFormat)}
              onClick={() => {
                void handleExportZip('pdf');
              }}
              className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {exportingFormat === 'pdf' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4" strokeWidth={2} />
              )}
              {isGuest ? 'Download PDF (.zip)' : 'Download PDF (.zip) to Google Drive'}
            </button>

            <button
              type="button"
              disabled={Boolean(exportingFormat)}
              onClick={() => {
                void handleExportZip('txt');
              }}
              className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-4 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {exportingFormat === 'txt' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" strokeWidth={2} />
              )}
              {isGuest ? 'Download Text (.zip)' : 'Download Text (.zip) to Google Drive'}
            </button>

            {exportError && (
              <p className="rounded-xl bg-[#E45B5B]/10 border border-[#E45B5B]/25 px-3.5 py-2.5 text-xs text-[#C62828] dark:text-[#FCA5A5] select-text">
                {exportError}
              </p>
            )}
          </div>
        </div>
      </InfoSheetDialog>

      <InfoSheetDialog
        open={autoBackupOpen}
        title="Auto Backup Date"
        onClose={() => setAutoBackupOpen(false)}
      >
        <form onSubmit={handleSaveAutoBackup} className="space-y-4">
          {autoBackup.enabled && autoBackup.nextBackupAt && (
            <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
              Next auto PDF backup: <span className="font-medium text-[var(--text-primary)]">{formatFullDate(autoBackup.nextBackupAt)}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="number"
              min={0}
              max={120}
              inputMode="numeric"
              value={autoMonthsInput}
              onChange={(e) => setAutoMonthsInput(e.target.value)}
              placeholder="Months"
              aria-label="Months"
              className="w-full min-h-[44px] rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
            <input
              type="number"
              min={0}
              max={365}
              inputMode="numeric"
              value={autoDaysInput}
              onChange={(e) => setAutoDaysInput(e.target.value)}
              placeholder="Days"
              aria-label="Days"
              className="w-full min-h-[44px] rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div className="flex gap-2.5">
            {autoBackup.enabled && (
              <button
                type="button"
                onClick={() => {
                  disableAutoBackupSchedule();
                  setAutoBackupOpen(false);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#E45B5B]/10 text-sm font-semibold text-[#E45B5B] cursor-pointer"
              >
                Turn Off
              </button>
            )}
            <button
              type="submit"
              className="flex-1 min-h-[44px] rounded-xl bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] cursor-pointer"
            >
              Save Schedule
            </button>
          </div>
        </form>
      </InfoSheetDialog>

      <TrashRetentionDialog
        open={trashRetentionOpen}
        onClose={() => setTrashRetentionOpen(false)}
      />

      <ConfirmDialog
        open={driveBackupConfirmOpen}
        title="Back up & export PDF ZIP?"
        description={`This will save your ${notes.length} notes and ${folders.length} folders to Google Drive (${account.email}) and save a PDF ZIP to Google Drive.`}
        confirmLabel="Back Up Now"
        danger={false}
        onConfirm={() => {
          void handleBackUpNowAndDownloadPdf();
        }}
        onClose={() => setDriveBackupConfirmOpen(false)}
      />

      <ConfirmDialog
        open={driveRestoreConfirmOpen}
        title="Restore from Google Drive?"
        description="This will replace your current local notes and folders with the backup stored in your Google Drive."
        confirmLabel="Restore Backup"
        onConfirm={() => {
          void restoreFromGoogleDrive();
        }}
        onClose={() => setDriveRestoreConfirmOpen(false)}
      />

      <InfoSheetDialog
        open={restoreOpen}
        title="Restore Purchase"
        onClose={() => {
          setRestoreOpen(false);
          setRestoreStatusMsg(null);
        }}
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--text-secondary)]">
            {account.email
              ? `Verify purchases linked to ${account.email} or enter a verified SSLCommerz / Binance Pay transaction ID.`
              : 'Enter your payment Transaction ID or sign in with Google to restore an active subscription.'}
          </p>

          <input
            type="text"
            value={restoreTxId}
            onChange={(e) => setRestoreTxId(e.target.value)}
            placeholder="Transaction ID (optional)"
            aria-label="Transaction ID"
            className="w-full min-h-[44px] rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:border-[var(--accent-primary)]"
          />

          {restoreStatusMsg && (
            <p className="text-xs text-[var(--text-secondary)]">{restoreStatusMsg}</p>
          )}

          <button
            type="button"
            disabled={billingBusy}
            onClick={() => {
              void restorePurchase(restoreTxId).then((res) => {
                setRestoreStatusMsg(res.message);
                if (res.restored) {
                  setRestoreOpen(false);
                }
              });
            }}
            className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] disabled:opacity-60 cursor-pointer"
          >
            {billingBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            Verify & Restore Purchase
          </button>
        </div>
      </InfoSheetDialog>

    </NavigationShell>
  );
}
