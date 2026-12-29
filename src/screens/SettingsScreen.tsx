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
    <NavigationShell showMobileTabs noPaddingBottom>
      <div className="min-h-screen bg-[var(--bg-card)] dark:bg-[var(--bg-canvas)] pb-28 lg:pb-12">
        {/* Curved Hero Header & Profile */}
        <div className="relative overflow-hidden rounded-b-[34px] bg-[color-mix(in_srgb,var(--accent-soft)_78%,var(--bg-card))] dark:bg-[color-mix(in_srgb,var(--accent-primary)_10%,var(--bg-card))] px-5 sm:px-8 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-6 sm:pb-7">
          {/* Subtle diagonal decorative wash matching reference header */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div className="absolute -right-24 -top-24 h-80 w-80 rotate-[24deg] rounded-[48px] bg-[var(--accent-primary)]/[0.06] dark:bg-[var(--accent-primary)]/[0.07]" />
            <div className="absolute -right-10 top-10 h-72 w-72 rotate-[18deg] rounded-[56px] bg-[var(--accent-primary)]/[0.08] dark:bg-[var(--accent-primary)]/[0.06]" />
            <div className="absolute right-12 -bottom-24 h-56 w-56 rounded-full bg-[var(--bg-card)]/35 dark:bg-white/[0.02] blur-2xl" />
          </div>

          <div className="relative z-10">
            <h1 className="text-[28px] sm:text-3xl font-bold tracking-tight text-[var(--text-primary)] mb-5">
              Settings
            </h1>

            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                {account.photoUrl && !imgError ? (
                  <img
                    src={account.photoUrl}
                    alt={account.name || 'Offline Profile'}
                    referrerPolicy="no-referrer"
                    onError={() => setImgError(true)}
                    className="h-[74px] w-[74px] sm:h-20 sm:w-20 rounded-full object-cover ring-[3px] ring-[var(--bg-card)]/90 shadow-sm"
                  />
                ) : (
                  <div className="flex h-[74px] w-[74px] sm:h-20 sm:w-20 items-center justify-center rounded-full bg-[var(--bg-card)]/90 text-xl font-bold text-[var(--accent-primary)] ring-[3px] ring-[var(--bg-card)]/90 shadow-sm">
                    {initials && account.name !== 'Offline Profile' ? (
                      initials
                    ) : (
                      <User className="h-8 w-8" />
                    )}
                  </div>
                )}

                {isGuest && (
                  <button
                    type="button"
                    onClick={openOfflineProfileEditor}
                    aria-label="Edit offline profile"
                    className="absolute -right-0.5 -bottom-0.5 flex h-7 w-7 items-center justify-center rounded-full bg-[var(--bg-card)] border border-[var(--divider)] text-[var(--text-primary)] shadow-sm hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={2.2} />
                  </button>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <p className="text-[19px] sm:text-xl font-bold tracking-tight text-[var(--text-primary)] truncate leading-tight">
                    {account.name || 'Offline Profile'}
                  </p>
                  {!isGuest && account.emailVerified && (
                    <span
                      title="Verified Email"
                      className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-card)]/85 border border-[#34A853]/30 px-2.5 py-0.5 text-[11px] font-semibold text-[#2E7D32] dark:text-[#81C995] shrink-0"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.15} />
                      Verified
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[13.5px] sm:text-sm text-[var(--text-secondary)] truncate">
                  {isGuest ? 'Offline · Saved on this device' : account.email}
                </p>
                <p className="mt-0.5 text-[13px] font-medium text-[var(--text-secondary)] tabular-nums">
                  {activeNotes.length} notes · {folders.length} folders
                </p>
              </div>

              {isGuest && (
                <button
                  type="button"
                  onClick={openOfflineProfileEditor}
                  className="shrink-0 min-h-[34px] rounded-full border border-[var(--divider)] bg-[var(--bg-card)]/90 px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-card)] transition-colors cursor-pointer"
                >
                  Edit
                </button>
              )}
            </div>

            {isGuest ? (
              <div className="mt-5 space-y-2.5">
                <GoogleSignInButton onClick={signInGoogleAccount} loading={authLoading} />
                {authError && (
                  <p className="rounded-2xl bg-[#E45B5B]/12 border border-[#E45B5B]/25 px-3.5 py-2 text-xs text-[#C62828] dark:text-[#FCA5A5] select-text">
                    {authError}
                  </p>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={signOutGoogleAccount}
                className="mt-5 flex w-full min-h-[50px] items-center justify-center gap-2.5 rounded-full bg-[var(--bg-card)]/92 dark:bg-[var(--bg-card)] border border-[var(--divider)]/80 shadow-[0_2px_10px_rgba(0,0,0,0.03)] text-[15px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-card)] active:scale-[0.99] transition-all cursor-pointer"
              >
                <LogOut className="h-[19px] w-[19px] text-[var(--accent-primary)]" strokeWidth={2} />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>

        {/* Open Flat Settings List */}
        <section className="px-4 sm:px-7 pt-5 space-y-5">
          {/* More Options */}
          <div>
            <h2 className="px-2 mb-2 text-[13px] font-semibold text-[var(--text-secondary)]">
              More Options
            </h2>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate('archive')}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Archive className="h-[20px] w-[20px]" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Archived
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Saved away from Home
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0 text-[14px] font-medium text-[var(--text-secondary)] tabular-nums">
                  <span>{archivedNotes.length}</span>
                  <ChevronRight className="h-[18px] w-[18px] text-[var(--text-secondary)]/80" strokeWidth={1.85} />
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate('trash')}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E45B5B]/10 text-[#E45B5B]">
                    <Trash2 className="h-[20px] w-[20px]" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[#E45B5B] leading-snug truncate">
                      Trash
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Kept for 60 days
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0 text-[14px] font-medium text-[var(--text-secondary)] tabular-nums">
                  <span>{trashedNotes.length}</span>
                  <ChevronRight className="h-[18px] w-[18px] text-[var(--text-secondary)]/80" strokeWidth={1.85} />
                </span>
              </button>
            </div>
            <div className="my-3 border-t border-[var(--divider)]/85 mx-2" />
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate('appearance')}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Moon className="h-[20px] w-[20px]" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Theme
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      {themeLabel}
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[var(--text-secondary)]/80" strokeWidth={1.85} />
              </button>

              <button
                type="button"
                onClick={handleNotePinClick}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Lock className="h-[20px] w-[20px]" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Note Lock
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      {noteLockMethod === 'fingerprint'
                        ? biometryLabel
                        : noteLockMethod === 'pin' && notePin
                        ? '4-Digit PIN'
                        : 'Off'}
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[var(--text-secondary)]/80" strokeWidth={1.85} />
              </button>

              <button
                type="button"
                onClick={() => navigate('text-tools')}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <SlidersHorizontal className="h-[20px] w-[20px]" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Text Tools
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5 tabular-nums">
                      {selectedToolsCount} / {MAX_SELECTED_TEXT_TOOLS} tools
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[var(--text-secondary)]/80" strokeWidth={1.85} />
              </button>
              <button
                type="button"
                disabled={backingUpFormat !== null}
                onClick={() => {
                  void handleBackUpNow('pdf');
                }}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    {backingUpFormat === 'pdf' ? (
                      <Loader2 className="h-[20px] w-[20px] animate-spin" />
                    ) : (
                      <FileDown className="h-[20px] w-[20px]" strokeWidth={1.85} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Back Up Now PDF
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      {backingUpFormat === 'pdf' ? 'Creating PDF backup...' : 'Save all notes as PDF'}
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0 text-[13px] font-medium text-[var(--text-secondary)]">
                  <span>ZIP</span>
                  <ChevronRight className="h-[18px] w-[18px] text-[var(--text-secondary)]/80" strokeWidth={1.85} />
                </span>
              </button>

              <button
                type="button"
                disabled={backingUpFormat !== null}
                onClick={() => {
                  void handleBackUpNow('text');
                }}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    {backingUpFormat === 'text' ? (
                      <Loader2 className="h-[20px] w-[20px] animate-spin" />
                    ) : (
                      <FileText className="h-[20px] w-[20px]" strokeWidth={1.85} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Back Up Now TEXT
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      {backingUpFormat === 'text' ? 'Creating text backup...' : 'Save all notes as text'}
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0 text-[13px] font-medium text-[var(--text-secondary)]">
                  <span>ZIP</span>
                  <ChevronRight className="h-[18px] w-[18px] text-[var(--text-secondary)]/80" strokeWidth={1.85} />
                </span>
              </button>
              <button
                type="button"
                disabled={permBusy !== null}
                onClick={() => {
                  void handleRequestCameraPermission();
                }}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    {permBusy === 'camera' ? (
                      <Loader2 className="h-[20px] w-[20px] animate-spin" />
                    ) : (
                      <Camera className="h-[20px] w-[20px]" strokeWidth={1.85} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Camera
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Take photos &amp; scan text
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  {renderPermissionBadge(cameraPerm)}
                  <ChevronRight className="h-[18px] w-[18px] text-[var(--text-secondary)]/80" strokeWidth={1.85} />
                </span>
              </button>

              <button
                type="button"
                disabled={permBusy !== null}
                onClick={() => {
                  void handleRequestMicPermission();
                }}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    {permBusy === 'microphone' ? (
                      <Loader2 className="h-[20px] w-[20px] animate-spin" />
                    ) : (
                      <Mic className="h-[20px] w-[20px]" strokeWidth={1.85} />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Microphone
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Voice typing in notes
                    </span>
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  {renderPermissionBadge(micPerm)}
                  <ChevronRight className="h-[18px] w-[18px] text-[var(--text-secondary)]/80" strokeWidth={1.85} />
                </span>
              </button>
              <button
                type="button"
                onClick={() => navigate('help')}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <HelpCircle className="h-[20px] w-[20px]" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      Help &amp; Support
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Help, privacy &amp; rules
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[var(--text-secondary)]/80" strokeWidth={1.85} />
              </button>

              <button
                type="button"
                onClick={() => navigate('about')}
                className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-4 min-w-0 flex-1">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <Info className="h-[20px] w-[20px]" strokeWidth={1.85} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                      About App
                    </span>
                    <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                      Version &amp; updates
                    </span>
                  </span>
                </span>
                <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[var(--text-secondary)]/80" strokeWidth={1.85} />
              </button>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigate('admin')}
                  className="flex w-full min-h-[64px] items-center justify-between gap-3.5 rounded-2xl px-2 py-2.5 text-left hover:bg-[var(--bg-subtle)]/55 active:bg-[var(--bg-subtle)]/80 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-4 min-w-0 flex-1">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                      <ShieldCheck className="h-[20px] w-[20px]" strokeWidth={1.9} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug truncate">
                        Admin Panel
                      </span>
                      <span className="block text-[13px] text-[var(--text-secondary)] leading-snug truncate mt-0.5">
                        Controls, users &amp; announcements
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-[18px] w-[18px] shrink-0 text-[var(--text-secondary)]/80" strokeWidth={1.85} />
                </button>
              )}
            </div>
          </div>

          <p className="pt-2 pb-2 text-center text-xs text-[var(--text-secondary)] tabular-nums">
            {APP_CONFIG.appName} · v{appVersion}
          </p>
        </section>
      </div>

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
