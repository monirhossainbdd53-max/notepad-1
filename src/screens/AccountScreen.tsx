import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  LogOut,
  RotateCcw,
  User,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { NavigationShell } from '../components/NavigationShell';
import { useNotes } from '../context/NotesContext';

export function AccountScreen() {
  const {
    account,
    activeNotes,
    folders,
    isPremium,
    authLoading,
    authError,
    signInGoogleAccount,
    signOutGoogleAccount,
    resetLocalData,
    goBack,
  } = useNotes();

  const [resetOpen, setResetOpen] = useState(false);
  const [imgError, setImgError] = useState(false);

  const isGuest = account.isGuest !== false;

  const initials = (account.name || '')
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <NavigationShell showMobileTabs={false}>
      <header className="sticky top-0 z-20 ios-glass-header px-4 sm:px-8 pt-5 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goBack}
            aria-label="Back"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" strokeWidth={2} />
          </button>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            Account
          </h1>
        </div>
      </header>

      <section className="px-5 sm:px-8 pt-4 space-y-6">
        <div className="flex items-center gap-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] p-5">
          {!isGuest && account.photoUrl && !imgError ? (
            <img
              src={account.photoUrl}
              alt={account.name}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="h-16 w-16 shrink-0 rounded-full object-cover border border-[var(--divider)]"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent-primary)]">
              {isGuest ? <User className="h-6 w-6" /> : initials || <User className="h-6 w-6" />}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <p className="text-base font-semibold truncate">
                {isGuest ? 'Guest Account' : account.name}
              </p>
              {!isGuest && account.emailVerified && (
                <span
                  title="Verified Email"
                  className="inline-flex items-center gap-1 rounded-full bg-[#34A853]/12 px-2 py-0.5 text-[11px] font-medium text-[#2E7D32] dark:text-[#81C995] shrink-0"
                >
                  <CheckCircle2 className="h-3 w-3" strokeWidth={2.25} />
                  Verified
                </span>
              )}
            </div>
            <p className="text-sm text-[var(--text-secondary)] truncate">
              {isGuest ? 'Guest mode · Saved on this device' : account.email}
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
              {isPremium ? 'Premium' : 'Free'} · {activeNotes.length} notes · {folders.length}{' '}
              folders
            </p>
          </div>
        </div>

        {isGuest ? (
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] p-5 space-y-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Connect Google Account
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                Sign in with Google to display your name, verified email, and profile photo.
              </p>
            </div>

            <GoogleSignInButton onClick={signInGoogleAccount} loading={authLoading} />
            {authError && (
              <p className="rounded-xl bg-[#E45B5B]/10 border border-[#E45B5B]/25 px-3 py-2 text-xs text-[#C62828] dark:text-[#FCA5A5] select-text">
                {authError}
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] p-5">
            <button
              type="button"
              onClick={signOutGoogleAccount}
              className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[var(--divider)] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/50 transition-colors cursor-pointer"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.85} />
              Sign Out
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setResetOpen(true)}
          className="flex w-full min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--divider)] text-sm font-medium text-[#E45B5B] hover:bg-[#E45B5B]/5 transition-colors cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" strokeWidth={1.85} />
          Reset Local Workspace
        </button>
      </section>

      <ConfirmDialog
        open={resetOpen}
        title="Reset Workspace?"
        description="This will clear all locally stored notes and folders on this device."
        confirmLabel="Reset Data"
        onConfirm={resetLocalData}
        onClose={() => setResetOpen(false)}
      />
    </NavigationShell>
  );
}

