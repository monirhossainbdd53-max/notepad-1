import React, { useEffect, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { AppUpdateDialog } from './components/AppUpdateDialog';
import { PdfDownloadCompleteDialog } from './components/PdfDownloadCompleteDialog';
import { PinDialog } from './components/PinDialog';
import { NotesProvider, useNotes } from './context/NotesContext';
import {
  AppUpdateInfo,
  UpdateCheckOptions,
  checkForGitHubApkUpdate,
  dismissAppUpdateVersion,
  getCachedUpdateInfo,
  parsePushUpdateInfo,
  subscribeFirestoreAppUpdate,
} from './services/appUpdateService';
import {
  PdfDownloadCompleteInfo,
  openOrShareNativePdf,
  subscribePdfDownloadComplete,
} from './services/pdfDownloadService';
import { initPushUpdateNotifications } from './services/pushNotificationService';
import {
  APP_UPDATE_NOTIFICATION_ID,
  PDF_DOWNLOAD_NOTIFICATION_TYPE,
} from './utils/notificationHelper';
import { SplashScreen } from './screens/SplashScreen';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { NotesHomeScreen } from './screens/NotesHomeScreen';
import { NoteEditorScreen } from './screens/NoteEditorScreen';
import { NoteDetailsScreen } from './screens/NoteDetailsScreen';
import { FavoriteNotesScreen } from './screens/FavoriteNotesScreen';
import { FoldersScreen } from './screens/FoldersScreen';
import { FolderDetailsScreen } from './screens/FolderDetailsScreen';
import { SearchScreen } from './screens/SearchScreen';
import { ArchiveScreen } from './screens/ArchiveScreen';
import { TrashScreen } from './screens/TrashScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { AppearanceScreen } from './screens/AppearanceScreen';
import { TextToolsScreen } from './screens/TextToolsScreen';
import { HelpSupportScreen } from './screens/HelpSupportScreen';
import { AboutAppScreen } from './screens/AboutAppScreen';
import { AdminPanelScreen } from './screens/AdminPanelScreen';
import { CvGeneratorScreen } from './screens/CvGeneratorScreen';

function ScreenRouter() {
  const {
    screen,
    toast,
    dismissToast,
    notePin,
    pendingUnlock,
    confirmPendingUnlock,
    cancelPendingUnlock,
  } = useNotes();

  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [pdfDownloadInfo, setPdfDownloadInfo] = useState<PdfDownloadCompleteInfo | null>(null);

  useEffect(() => {
    return subscribePdfDownloadComplete((info) => {
      setPdfDownloadInfo(info);
    });
  }, []);

  useEffect(() => {
    const updateScrolled = (innerScrollTop = 0) => {
      const scrolled = window.scrollY > 4 || innerScrollTop > 4;
      document.documentElement.dataset.scrolled = scrolled ? 'true' : 'false';
    };

    updateScrolled(0);

    const onWindowScroll = () => {
      updateScrolled(0);
    };

    const onCaptureScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.dataset.headerScrollContainer === 'true') {
        updateScrolled(target.scrollTop);
      }
    };

    window.addEventListener('scroll', onWindowScroll, { passive: true });
    document.addEventListener('scroll', onCaptureScroll, { passive: true, capture: true });

    return () => {
      window.removeEventListener('scroll', onWindowScroll);
      document.removeEventListener('scroll', onCaptureScroll, true);
    };
  }, [screen]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
      return;
    }

    let cancelled = false;
    const runCheck = async (options: UpdateCheckOptions) => {
      const info = await checkForGitHubApkUpdate(options);
      if (!cancelled && info) {
        setUpdateInfo(info);
      }
    };

    const timer = window.setTimeout(() => {
      void runCheck({ ignoreThrottle: true, respectDismissed: true });
    }, 800);

    const onOnline = () => {
      void runCheck({ ignoreThrottle: true, respectDismissed: true });
    };
    window.addEventListener('online', onOnline);

    const unsubscribeFirestoreUpdate = subscribeFirestoreAppUpdate((info) => {
      if (!cancelled) {
        setUpdateInfo(info);
      }
    });

    const listenerPromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void runCheck({ ignoreThrottle: false, respectDismissed: true });
      }
    });

    const notifListenerPromise = LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (event) => {
        const extra = event?.notification?.extra as
          | {
              type?: string;
              fileName?: string;
              fileUri?: string;
              mimeType?: string;
              driveUrl?: string;
              mode?: 'drive' | 'saved' | 'shared' | 'downloaded';
              noteCount?: number;
            }
          | undefined;

        if (extra?.type === PDF_DOWNLOAD_NOTIFICATION_TYPE && extra.fileName) {
          if (extra.driveUrl || extra.fileUri) {
            void openOrShareNativePdf({
              fileName: extra.fileName,
              fileUri: extra.fileUri || undefined,
              driveUrl: extra.driveUrl || undefined,
            }).catch(() => {
              // Ignore share sheet cancel or missing file
            });
          } else {
            setPdfDownloadInfo({
              id: `notif-${Date.now()}`,
              fileName: extra.fileName,
              mode: extra.mode || 'saved',
              mimeType: extra.mimeType || 'application/pdf',
              sourceLabel: 'PDF',
              fileUri: extra.fileUri || undefined,
              driveUrl: extra.driveUrl || undefined,
              noteCount: extra.noteCount,
            });
          }
          return;
        }

        const isUpdateNotif =
          event?.notification?.id === APP_UPDATE_NOTIFICATION_ID ||
          extra?.type === 'app_update';
        if (!isUpdateNotif) return;

        void checkForGitHubApkUpdate({ ignoreThrottle: true, respectDismissed: false }).then((fresh) => {
          if (cancelled) return;
          if (fresh) {
            setUpdateInfo(fresh);
            return;
          }
          const cached = getCachedUpdateInfo();
          if (cached) {
            setUpdateInfo(cached);
          }
        });
      }
    );

    const cleanupPushPromise = initPushUpdateNotifications({
      onUpdatePush: (data) => {
        void checkForGitHubApkUpdate({ ignoreThrottle: true, respectDismissed: false }).then(
          async (fresh) => {
            if (cancelled) return;
            if (fresh) {
              setUpdateInfo(fresh);
              return;
            }
            const fromPush = await parsePushUpdateInfo(data);
            if (!cancelled && fromPush) {
              setUpdateInfo(fromPush);
              return;
            }
            const cached = getCachedUpdateInfo();
            if (!cancelled && cached) {
              setUpdateInfo(cached);
            }
          }
        );
      },
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('online', onOnline);
      unsubscribeFirestoreUpdate();
      void listenerPromise.then((handle) => handle.remove()).catch(() => {});
      void notifListenerPromise.then((handle) => handle.remove()).catch(() => {});
      void cleanupPushPromise.then((cleanup) => cleanup()).catch(() => {});
    };
  }, []);

  const renderScreen = () => {
    switch (screen) {
      case 'splash':
        return <SplashScreen />;
      case 'onboarding':
        return <OnboardingScreen />;
      case 'home':
        return <NotesHomeScreen />;
      case 'create-note':
        return <NoteEditorScreen mode="create" />;
      case 'edit-note':
        return <NoteEditorScreen mode="edit" />;
      case 'note-details':
        return <NoteDetailsScreen />;
      case 'favorites':
        return <FavoriteNotesScreen />;
      case 'folders':
        return <FoldersScreen />;
      case 'folder-details':
        return <FolderDetailsScreen />;
      case 'search':
        return <SearchScreen />;
      case 'archive':
        return <ArchiveScreen />;
      case 'trash':
        return <TrashScreen />;
      case 'settings':
        return <SettingsScreen />;
      case 'appearance':
        return <AppearanceScreen />;
      case 'text-tools':
        return <TextToolsScreen />;
      case 'help':
        return <HelpSupportScreen />;
      case 'about':
        return <AboutAppScreen />;
      case 'admin':
        return <AdminPanelScreen />;
      case 'cv-generator':
        return <CvGeneratorScreen />;
      default:
        return <NotesHomeScreen />;
    }
  };

  return (
    <>
      {renderScreen()}

      <PinDialog
        open={Boolean(pendingUnlock)}
        mode="verify"
        expectedPin={notePin}
        title={pendingUnlock?.noteTitle || 'Locked Note'}
        onSuccess={() => confirmPendingUnlock()}
        onClose={() => cancelPendingUnlock()}
      />

      {screen !== 'splash' && (
        <AppUpdateDialog
          updateInfo={updateInfo}
          onDismiss={() => {
            if (updateInfo) {
              dismissAppUpdateVersion(updateInfo.latestVersion);
            }
            setUpdateInfo(null);
          }}
          onDownload={() => {
            if (updateInfo) {
              dismissAppUpdateVersion(updateInfo.latestVersion);
            }
            setUpdateInfo(null);
          }}
        />
      )}

      <PdfDownloadCompleteDialog
        info={pdfDownloadInfo}
        onClose={() => setPdfDownloadInfo(null)}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6 left-1/2 -translate-x-1/2 z-[80] max-w-[calc(100vw-2rem)] sm:max-w-md"
        >
          <div className="flex items-center gap-3 rounded-2xl bg-[#202124] dark:bg-[var(--bg-card)] border border-transparent dark:border-[var(--divider)] px-4 py-2.5 text-xs font-medium text-white dark:text-[var(--text-primary)] shadow-lg">
            <button
              type="button"
              onClick={dismissToast}
              className="flex items-center gap-2 text-left cursor-pointer"
            >
              {toast.variant === 'danger' ? (
                <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#E45B5B]" strokeWidth={2.2} />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={2.2} />
              )}
              <span className="leading-snug">{toast.text}</span>
            </button>

            {toast.undoAction && (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.undoAction;
                  dismissToast();
                  fn?.();
                }}
                className="pl-2 border-l border-white/20 dark:border-[var(--divider)] font-semibold text-[#D6AD3A] hover:opacity-85 cursor-pointer"
              >
                Undo
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <NotesProvider>
      <ScreenRouter />
    </NotesProvider>
  );
}
