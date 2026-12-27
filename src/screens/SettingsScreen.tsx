import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  FileDown,
  FileText,
  Fingerprint,
  HelpCircle,
  Info,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mic,
  Moon,
  Pencil,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  User,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { SpeechRecognition as NativeSpeechRecognition } from '@capacitor-community/speech-recognition';
import { InfoSheetDialog } from '../components/ConfirmDialog';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { NavigationShell } from '../components/NavigationShell';
import { PinDialog } from '../components/PinDialog';
import { APP_CONFIG } from '../config/appConfig';
import { useNotes } from '../context/NotesContext';
import { getInstalledAppVersion } from '../services/appUpdateService';
import { MAX_SELECTED_TEXT_TOOLS } from '../services/textToolsService';
import { verifyBiometricIdentity } from '../utils/biometricHelper';
import { exportNotesAsPdfZip, exportNotesAsTextZip } from '../utils/exportNotesZip';

export function SettingsScreen() {
  const {
    account,
    isAdmin,
    folders,
    notes,
    activeNotes,
    archivedNotes,
    trashedNotes,
    theme,
    textToolsConfig,
    selectedTextTools,
    notePin,
    setNotePin,
    noteLockMethod,
    enableFingerprintLock,
    disableNoteLock,
    biometricSupported,
    biometryLabel,
    authLoading,
    authError,
    signInGoogleAccount,
    signOutGoogleAccount,
    updateOfflineProfile,
    navigate,
    showToast,
  } = useNotes();

  const [backingUpFormat, setBackingUpFormat] = useState<'pdf' | 'text' | null>(null);
  const [pinSheetOpen, setPinSheetOpen] = useState(false);
  const [pinDialogOpen, setPinDialogOpen] = useState(false);
  const [biometricBusy, setBiometricBusy] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState('');
  const [profilePhotoDraft, setProfilePhotoDraft] = useState('');
  const [profilePhotoBusy, setProfilePhotoBusy] = useState(false);
  const profileFileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraPerm, setCameraPerm] = useState<'granted' | 'denied' | 'prompt' | 'unknown'>(
    'unknown'
  );
  const [micPerm, setMicPerm] = useState<'granted' | 'denied' | 'prompt' | 'unknown'>('unknown');
  const [permBusy, setPermBusy] = useState<'camera' | 'microphone' | null>(null);
  const [appVersion, setAppVersion] = useState<string>(
    (import.meta.env.VITE_APP_VERSION || '1.0.0').replace(/^v/i, '')
  );

  const isGuest = account.isGuest !== false;
  const initials = (account.name || '')
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    setImgError(false);
  }, [account.photoUrl]);

  const openOfflineProfileEditor = () => {
    setProfileNameDraft(account.name === 'Offline Profile' ? '' : account.name || '');
    setProfilePhotoDraft(account.photoUrl || '');
    setProfileOpen(true);
  };

  const handleProfilePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file', 'danger');
      return;
    }

    setProfilePhotoBusy(true);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) {
        setProfilePhotoBusy(false);
        showToast('Could not read image', 'danger');
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          setProfilePhotoDraft(canvas.toDataURL('image/jpeg', 0.82));
        } else {
          setProfilePhotoDraft(dataUrl);
        }
        setProfilePhotoBusy(false);
      };
      img.onerror = () => {
        setProfilePhotoBusy(false);
        showToast('Could not process image', 'danger');
      };
      img.src = dataUrl;
    };
    reader.onerror = () => {
      setProfilePhotoBusy(false);
      showToast('Could not read image', 'danger');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveOfflineProfile = () => {
    updateOfflineProfile({
      name: profileNameDraft.trim() || 'Offline Profile',
      photoUrl: profilePhotoDraft,
    });
    setProfileOpen(false);
  };

  const selectedToolsCount = selectedTextTools.filter(
    (id) => textToolsConfig.tools[id]?.enabled !== false
  ).length;

  const themeLabel =
    theme === 'light'
      ? 'Light'
      : theme === 'sage'
      ? 'Sage Green'
      : theme === 'dark'
      ? 'Dark'
      : 'System';

  const handleNotePinClick = () => {
    setPinSheetOpen(true);
  };

  const handleSelectFingerprintOption = async () => {
    if (noteLockMethod === 'fingerprint' || biometricBusy) return;
    if (!biometricSupported) {
      showToast(`${biometryLabel} is not available on this device`, 'danger');
      return;
    }
    setBiometricBusy(true);
    try {
      const res = await verifyBiometricIdentity({
        title: `Enable ${biometryLabel} Unlock`,
        subtitle: 'Confirm your identity',
        reason: `Verify ${biometryLabel.toLowerCase()} to use it as your note lock`,
      });
      if (res.verified) {
        enableFingerprintLock();
      } else if (!res.cancelled && res.errorMessage) {
        showToast(res.errorMessage, 'danger');
      }
    } finally {
      setBiometricBusy(false);
    }
  };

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

  useEffect(() => {
    let active = true;
    const checkStatuses = async () => {
      let isNative = false;
      try {
        isNative = Capacitor.isNativePlatform();
      } catch {
        isNative = false;
      }

      if (isNative) {
        try {
          const micRes = await NativeSpeechRecognition.checkPermissions();
          if (active) {
            setMicPerm(
              micRes.speechRecognition === 'granted'
                ? 'granted'
                : micRes.speechRecognition === 'denied'
                ? 'denied'
                : 'prompt'
            );
          }
        } catch {
          // Ignore native mic status errors
        }
      }

      if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
        try {
          const camStatus = await navigator.permissions.query({
            name: 'camera' as PermissionName,
          });
          if (active) {
            setCameraPerm(
              camStatus.state === 'granted'
                ? 'granted'
                : camStatus.state === 'denied'
                ? 'denied'
                : 'prompt'
            );
          }
        } catch {
          // Ignore unsupported Permissions API query
        }

        if (!isNative) {
          try {
            const micStatus = await navigator.permissions.query({
              name: 'microphone' as PermissionName,
            });
            if (active) {
              setMicPerm(
                micStatus.state === 'granted'
                  ? 'granted'
                  : micStatus.state === 'denied'
                  ? 'denied'
                  : 'prompt'
              );
            }
          } catch {
            // Ignore unsupported Permissions API query
          }
        }
      }
    };

    void checkStatuses();
    return () => {
      active = false;
    };
  }, []);

  const handleRequestCameraPermission = async () => {
    if (permBusy) return;
    setPermBusy('camera');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Camera permission is unavailable in this browser', 'danger');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      stream.getTracks().forEach((track) => track.stop());
      setCameraPerm('granted');
      showToast('Camera permission allowed');
    } catch {
      setCameraPerm('denied');
      showToast(
        'Camera permission blocked. Enable it in browser or device settings.',
        'danger'
      );
    } finally {
      setPermBusy(null);
    }
  };

  const handleRequestMicPermission = async () => {
    if (permBusy) return;
    setPermBusy('microphone');
    try {
      let isNative = false;
      try {
        isNative = Capacitor.isNativePlatform();
      } catch {
        isNative = false;
      }

      if (isNative) {
        const res = await NativeSpeechRecognition.requestPermissions();
        if (res.speechRecognition === 'granted') {
          setMicPerm('granted');
          showToast('Microphone permission allowed');
        } else {
          setMicPerm('denied');
          showToast(
            'Microphone permission blocked. Enable it in device settings.',
            'danger'
          );
        }
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        showToast('Microphone permission is unavailable in this browser', 'danger');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setMicPerm('granted');
      showToast('Microphone permission allowed');
    } catch {
      setMicPerm('denied');
      showToast(
        'Microphone permission blocked. Enable it in browser or device settings.',
        'danger'
      );
    } finally {
      setPermBusy(null);
    }
  };

  const renderPermissionBadge = (state: 'granted' | 'denied' | 'prompt' | 'unknown') => {
    if (state === 'granted') {
      return (
        <span className="text-xs font-semibold text-[#2E7D32] dark:text-[#81C995]">
          Allowed
        </span>
      );
    }
    if (state === 'denied') {
      return <span className="text-xs font-semibold text-[#E45B5B]">Blocked</span>;
    }
    return <span className="text-xs font-medium text-[var(--text-secondary)]">Allow</span>;
  };

  const handleBackUpNow = async (format: 'pdf' | 'text') => {
    if (backingUpFormat) return;
    setBackingUpFormat(format);
    try {
      const result =
        format === 'pdf'
          ? await exportNotesAsPdfZip(notes, folders, { destination: 'device' })
          : await exportNotesAsTextZip(notes, folders, { destination: 'device' });
      if (format === 'text') {
        if (result.mode === 'saved') {
          showToast(`Saved ${result.fileName} to Documents/Note`);
        } else if (result.mode === 'shared') {
          showToast(`Ready to save ${result.fileName}`);
        } else {
          showToast(`Downloaded TEXT backup (${result.count} notes)`);
        }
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
        {/* Profile & Account */}
        <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-3.5 sm:gap-4">
            <div className="relative shrink-0">
              {account.photoUrl && !imgError ? (
                <img
                  src={account.photoUrl}
                  alt={account.name || 'Offline Profile'}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="h-14 w-14 sm:h-16 sm:w-16 rounded-full object-cover border border-[var(--divider)]"
                />
              ) : (
                <div className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-full bg-[var(--accent-soft)] text-lg font-bold text-[var(--accent-primary)]">
                  {initials && account.name !== 'Offline Profile' ? (
                    initials
                  ) : (
                    <User className="h-6 w-6" />
                  )}
                </div>
              )}

              {isGuest && (
                <button
                  type="button"
                  onClick={openOfflineProfileEditor}
                  aria-label="Edit offline profile"
                  className="absolute -right-0.5 -bottom-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-primary)] shadow-sm hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                >
                  <Pencil className="h-3 w-3" strokeWidth={2.2} />
                </button>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <p className="text-base font-semibold text-[var(--text-primary)] truncate">
                  {account.name || 'Offline Profile'}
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
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] truncate">
                {isGuest ? 'Offline · Saved on this device' : account.email}
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)] tabular-nums">
                {activeNotes.length} notes · {folders.length} folders
              </p>
            </div>

            {isGuest && (
              <button
                type="button"
                onClick={openOfflineProfileEditor}
                className="shrink-0 min-h-[34px] rounded-full border border-[var(--divider)] bg-[var(--bg-canvas)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
              >
                Edit
              </button>
            )}
          </div>

          {isGuest ? (
            <div className="pt-1 space-y-2.5 border-t border-[var(--divider)]">
              <div className="pt-2">
                <GoogleSignInButton onClick={signInGoogleAccount} loading={authLoading} />
              </div>
              {authError && (
                <p className="rounded-xl bg-[#E45B5B]/10 border border-[#E45B5B]/25 px-3 py-2 text-xs text-[#C62828] dark:text-[#FCA5A5] select-text">
                  {authError}
                </p>
              )}
            </div>
          ) : (
            <div className="pt-3 border-t border-[var(--divider)]">
              <button
                type="button"
                onClick={signOutGoogleAccount}
                className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[var(--divider)] text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]/50 transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.85} />
                Sign Out
              </button>
            </div>
          )}
        </div>

        {/* Archived & Trash */}
        <div>
          <h2 className="px-1 mb-2 text-xs font-semibold text-[var(--text-secondary)]">
            More Notes
          </h2>
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] divide-y divide-[var(--divider)] overflow-hidden">
            <button
              type="button"
              onClick={() => navigate('archive')}
              className="flex w-full min-h-[64px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                  <Archive className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Archived
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    Saved away from Home
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                <span>{archivedNotes.length}</span>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate('trash')}
              className="flex w-full min-h-[64px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E45B5B]/12 text-[#E45B5B]">
                  <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[#E45B5B] leading-snug truncate">
                    Trash
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    Kept for 60 days
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                <span>{trashedNotes.length}</span>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
              </span>
            </button>
          </div>
        </div>

        {/* Theme & Lock */}
        <div>
          <h2 className="px-1 mb-2 text-xs font-semibold text-[var(--text-secondary)]">
            Theme &amp; Lock
          </h2>
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] divide-y divide-[var(--divider)] overflow-hidden">
            <button
              type="button"
              onClick={() => navigate('appearance')}
              className="flex w-full min-h-[64px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <Moon className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Theme
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    {themeLabel}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={handleNotePinClick}
              className="flex w-full min-h-[64px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <Lock className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Note Lock
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    {noteLockMethod === 'fingerprint'
                      ? biometryLabel
                      : noteLockMethod === 'pin' && notePin
                      ? '4-Digit PIN'
                      : 'Off'}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
            </button>

            <button
              type="button"
              onClick={() => navigate('text-tools')}
              className="flex w-full min-h-[64px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <SlidersHorizontal className="h-[18px] w-[18px]" strokeWidth={1.85} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Text Tools
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5 tabular-nums">
                    {selectedToolsCount} / {MAX_SELECTED_TEXT_TOOLS} tools
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Backup */}
        <div>
          <h2 className="px-1 mb-2 text-xs font-semibold text-[var(--text-secondary)]">
            Backup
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
                    {backingUpFormat === 'pdf' ? 'Creating PDF backup...' : 'Save all notes as PDF'}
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
                    {backingUpFormat === 'text' ? 'Creating text backup...' : 'Save all notes as text'}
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

        {/* Permissions */}
        <div>
          <h2 className="px-1 mb-2 text-xs font-semibold text-[var(--text-secondary)]">
            Permissions
          </h2>
          <div className="rounded-2xl bg-[var(--bg-card)] border border-[var(--card-border)] divide-y divide-[var(--divider)] overflow-hidden">
            <button
              type="button"
              disabled={permBusy !== null}
              onClick={() => {
                void handleRequestCameraPermission();
              }}
              className="flex w-full min-h-[64px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  {permBusy === 'camera' ? (
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                  ) : (
                    <Camera className="h-[18px] w-[18px]" strokeWidth={1.85} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Camera
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    Take photos &amp; scan text
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {renderPermissionBadge(cameraPerm)}
                <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
              </span>
            </button>

            <button
              type="button"
              disabled={permBusy !== null}
              onClick={() => {
                void handleRequestMicPermission();
              }}
              className="flex w-full min-h-[64px] items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-subtle)]/45 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3.5 min-w-0 flex-1">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  {permBusy === 'microphone' ? (
                    <Loader2 className="h-[18px] w-[18px] animate-spin" />
                  ) : (
                    <Mic className="h-[18px] w-[18px]" strokeWidth={1.85} />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                    Microphone
                  </span>
                  <span className="block text-xs text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                    Voice typing in notes
                  </span>
                </span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {renderPermissionBadge(micPerm)}
                <ChevronRight className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} />
              </span>
            </button>
          </div>
        </div>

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
                    Help, privacy &amp; rules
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
                    Version &amp; updates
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
        open={pinSheetOpen}
        title="Note Lock"
        onClose={() => setPinSheetOpen(false)}
      >
        <div className="space-y-3">
          <p className="text-sm text-[var(--text-secondary)]">
            Choose either {biometryLabel} Unlock or a 4-Digit PIN for your locked notes. You can switch anytime.
          </p>

          <button
            type="button"
            disabled={!biometricSupported || biometricBusy}
            onClick={() => {
              void handleSelectFingerprintOption();
            }}
            className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed ${
              noteLockMethod === 'fingerprint'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/50'
                : 'border-[var(--divider)] bg-[var(--bg-canvas)] hover:border-[var(--accent-primary)]/60'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                <Fingerprint className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--text-primary)]">
                  {biometryLabel} Unlock
                </span>
                <span className="block text-xs text-[var(--text-secondary)] truncate">
                  {biometricSupported
                    ? 'Unlock notes using your phone sensor'
                    : 'Available on mobile devices with fingerprint'}
                </span>
              </span>
            </span>
            {noteLockMethod === 'fingerprint' && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-white dark:text-[#171717]">
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={biometricBusy}
            onClick={() => {
              setPinSheetOpen(false);
              setPinDialogOpen(true);
            }}
            className={`flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors cursor-pointer disabled:opacity-60 ${
              noteLockMethod === 'pin' && notePin
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]/50'
                : 'border-[var(--divider)] bg-[var(--bg-canvas)] hover:border-[var(--accent-primary)]/60'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                <KeyRound className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[var(--text-primary)]">
                  4-Digit PIN
                </span>
                <span className="block text-xs text-[var(--text-secondary)] truncate">
                  {noteLockMethod === 'pin' && notePin
                    ? 'Active · Tap to change PIN'
                    : 'Unlock notes with a 4-digit passcode'}
                </span>
              </span>
            </span>
            {noteLockMethod === 'pin' && notePin && (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] text-white dark:text-[#171717]">
                <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
              </span>
            )}
          </button>

          {noteLockMethod && (
            <button
              type="button"
              onClick={() => {
                disableNoteLock();
                setPinSheetOpen(false);
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#E45B5B]/10 text-sm font-semibold text-[#E45B5B] cursor-pointer"
            >
              Turn Off Lock &amp; Unlock All Notes
            </button>
          )}
        </div>
      </InfoSheetDialog>

      <InfoSheetDialog
        open={profileOpen}
        title="Offline Profile"
        onClose={() => setProfileOpen(false)}
      >
        <div className="space-y-4">
          <div className="flex flex-col items-center gap-3 pt-1">
            <div className="relative">
              {profilePhotoDraft ? (
                <img
                  src={profilePhotoDraft}
                  alt={profileNameDraft || 'Offline Profile'}
                  className="h-20 w-20 rounded-full object-cover border border-[var(--divider)]"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--accent-soft)] text-xl font-bold text-[var(--accent-primary)]">
                  {profileNameDraft.trim() ? (
                    profileNameDraft
                      .trim()
                      .split(' ')
                      .filter(Boolean)
                      .map((p) => p[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase()
                  ) : (
                    <User className="h-8 w-8" strokeWidth={1.85} />
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={profilePhotoBusy}
                onClick={() => profileFileInputRef.current?.click()}
                aria-label="Choose profile photo"
                className="absolute right-0 bottom-0 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-[var(--bg-card)] dark:text-[#171717] shadow-md hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
              >
                {profilePhotoBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" strokeWidth={2.2} />
                ) : (
                  <Camera className="h-4 w-4" strokeWidth={2.1} />
                )}
              </button>
            </div>

            <input
              ref={profileFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleProfilePhotoChange}
              className="hidden"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={profilePhotoBusy}
                onClick={() => profileFileInputRef.current?.click()}
                className="min-h-[34px] rounded-full bg-[var(--bg-subtle)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90 transition-opacity cursor-pointer"
              >
                {profilePhotoDraft ? 'Change Photo' : 'Add Photo'}
              </button>
              {profilePhotoDraft && (
                <button
                  type="button"
                  onClick={() => setProfilePhotoDraft('')}
                  className="min-h-[34px] rounded-full bg-[#E45B5B]/10 px-3.5 text-xs font-semibold text-[#E45B5B] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          <input
            type="text"
            value={profileNameDraft}
            onChange={(e) => setProfileNameDraft(e.target.value)}
            maxLength={40}
            placeholder="Your name"
            className="w-full min-h-[44px] rounded-xl border border-[var(--divider)] bg-[var(--bg-canvas)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:outline-none focus:border-[var(--accent-primary)] transition-colors"
          />

          <div className="flex gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setProfileOpen(false)}
              className="flex-1 min-h-[44px] rounded-full bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveOfflineProfile}
              className="flex-1 min-h-[44px] rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Save
            </button>
          </div>
        </div>
      </InfoSheetDialog>

      <PinDialog
        open={pinDialogOpen}
        mode="create"
        onSuccess={(newPin) => setNotePin(newPin)}
        onClose={() => setPinDialogOpen(false)}
      />
    </NavigationShell>
  );
}
