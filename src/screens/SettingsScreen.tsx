import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Crown,
  FileDown,
  FileText,
  HelpCircle,
  Info,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { InfoSheetDialog } from '../components/ConfirmDialog';
import { NavigationShell } from '../components/NavigationShell';
import { APP_CONFIG } from '../config/appConfig';
import { useNotes } from '../context/NotesContext';
import { getInstalledAppVersion } from '../services/appUpdateService';
import { exportNotesAsPdfZip, exportNotesAsTextZip } from '../utils/exportNotesZip';

export function SettingsScreen() {
  const {
    account,
    isPremium,
    canViewSubscriptionPage,
    isAdmin,
    folders,
    notes,
    billingBusy,
    restorePurchase,
    navigate,
    showToast,
  } = useNotes();

  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreTxId, setRestoreTxId] = useState('');
  const [restoreStatusMsg, setRestoreStatusMsg] = useState<string | null>(null);
  const [backingUpFormat, setBackingUpFormat] = useState<'pdf' | 'text' | null>(null);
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

  const handleBackUpNow = async (format: 'pdf' | 'text') => {
    if (backingUpFormat) return;
    setBackingUpFormat(format);
    try {
      const result =
        format === 'pdf'
          ? await exportNotesAsPdfZip(notes, folders, { destination: 'device' })
          : await exportNotesAsTextZip(notes, folders, { destination: 'device' });
      if (result.mode === 'saved') {
        showToast(`Saved ${result.fileName} to Documents/Note`);
      } else if (result.mode === 'shared') {
        showToast(`Ready to save ${result.fileName}`);
      } else {
        showToast(
          `Downloaded ${format === 'pdf' ? 'PDF' : 'TEXT'} backup (${result.count} notes)`
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Backup unavailable';
      showToast(msg, 'danger');
    } finally {
      setBackingUpFormat(null);
    }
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
              disabled={backingUpFormat !== null}
              onClick={() => {
                void handleBackUpNow('pdf');
              }}
              className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  {backingUpFormat === 'pdf' ? (
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                  ) : (
                    <FileDown className="h-[18px] w-[18px]" strokeWidth={1.85} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Back Up Now PDF
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    {backingUpFormat === 'pdf' ? 'Creating PDF ZIP backup...' : 'Download all notes as PDF ZIP'}
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-[var(--text-secondary)]">
                <span>ZIP</span>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </span>
            </button>

            <button
              type="button"
              disabled={backingUpFormat !== null}
              onClick={() => {
                void handleBackUpNow('text');
              }}
              className="flex w-full min-h-[66px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  {backingUpFormat === 'text' ? (
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                  ) : (
                    <FileText className="h-[18px] w-[18px]" strokeWidth={1.85} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Back Up Now TEXT
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    {backingUpFormat === 'text' ? 'Creating TEXT ZIP backup...' : 'Download all notes as TEXT ZIP'}
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-[var(--text-secondary)]">
                <span>ZIP</span>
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
