import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FolderArchive,
  Share2,
} from 'lucide-react';
import { useBackHandler } from '../context/NotesContext';
import {
  PdfDownloadCompleteInfo,
  getDriveFallbackUrl,
  openOrShareNativePdf,
  openPdfPreviewInBrowser,
  triggerBrowserDownload,
} from '../services/pdfDownloadService';

interface PdfDownloadCompleteDialogProps {
  info: PdfDownloadCompleteInfo | null;
  onClose: () => void;
}

export function PdfDownloadCompleteDialog({
  info,
  onClose,
}: PdfDownloadCompleteDialogProps) {
  const [busy, setBusy] = useState(false);

  useBackHandler(Boolean(info), onClose);

  if (!info) return null;

  const isZip = info.mimeType === 'application/zip';
  const driveHref = getDriveFallbackUrl(info.driveUrl, info.driveFileId);
  const canOpenDrive = info.mode === 'drive' && Boolean(driveHref);
  const canOpenNative =
    (info.mode === 'saved' || info.mode === 'shared') &&
    Boolean(info.fileUri || info.bytes);
  const canOpenWebPdf =
    info.mode === 'downloaded' && !isZip && Boolean(info.bytes);
  const canDownloadAgain =
    info.mode === 'downloaded' && Boolean(info.bytes);

  const heading =
    info.mode === 'drive'
      ? 'Saved to Google Drive'
      : isZip
        ? 'Backup Complete'
        : 'Download Complete';

  const locationText =
    info.mode === 'drive'
      ? 'Saved inside Google Drive / Note'
      : info.mode === 'saved'
        ? 'Saved to Documents / Note'
        : info.mode === 'shared'
          ? 'Ready to open or save on your device'
          : 'Saved to your Downloads folder';

  const handleNativeOpen = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await openOrShareNativePdf({
        fileName: info.fileName,
        fileUri: info.fileUri,
        bytes: info.bytes,
        driveUrl: driveHref,
      });
    } catch {
      // User dismissed native share sheet or file unavailable
    } finally {
      setBusy(false);
    }
  };

  const handleWebOpen = () => {
    if (!info.bytes) return;
    openPdfPreviewInBrowser(info.bytes, info.mimeType);
  };

  const handleDownloadAgain = () => {
    if (!info.bytes) return;
    triggerBrowserDownload(info.bytes, info.fileName, info.mimeType);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-download-complete-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-[var(--bg-card)] border border-[var(--divider)] p-6 shadow-xl"
      >
        <div className="mb-3.5 flex items-center justify-between">
          <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
            {isZip ? (
              <FolderArchive className="h-5.5 w-5.5" strokeWidth={1.9} />
            ) : (
              <FileText className="h-5.5 w-5.5" strokeWidth={1.9} />
            )}
            <span className="absolute -right-1 -bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-card)] text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" strokeWidth={2.4} />
            </span>
          </div>
        </div>

        <h3
          id="pdf-download-complete-title"
          className="text-lg font-bold text-[var(--text-primary)]"
        >
          {heading}
        </h3>

        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          {locationText}
          {typeof info.noteCount === 'number' ? ` · ${info.noteCount} notes` : ''}
        </p>

        <div className="mt-3.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--divider)] px-3.5 py-2.5">
          <p className="text-xs font-semibold text-[var(--text-primary)] break-all">
            {info.fileName}
          </p>
        </div>

        <div className="mt-5 flex flex-col gap-2">
          {canOpenDrive && driveHref && (
            <a
              href={driveHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <ExternalLink className="h-4 w-4" strokeWidth={2.1} />
              <span>Open in Drive</span>
            </a>
          )}

          {canOpenNative && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleNativeOpen()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] hover:opacity-90 disabled:opacity-60 transition-opacity cursor-pointer"
            >
              <Share2 className="h-4 w-4" strokeWidth={2.1} />
              <span>{busy ? 'Opening...' : 'Open / Share'}</span>
            </button>
          )}

          {canOpenWebPdf && (
            <button
              type="button"
              onClick={handleWebOpen}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-sm font-semibold text-[var(--bg-card)] dark:text-[#171717] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <ExternalLink className="h-4 w-4" strokeWidth={2.1} />
              <span>Open PDF</span>
            </button>
          )}

          <div className="flex gap-2">
            {canDownloadAgain && (
              <button
                type="button"
                onClick={handleDownloadAgain}
                className={`flex-1 flex min-h-[44px] items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer ${
                  canOpenWebPdf
                    ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]'
                    : 'bg-[var(--text-primary)] dark:bg-[var(--accent-primary)] text-[var(--bg-card)] dark:text-[#171717]'
                }`}
              >
                <Download className="h-4 w-4" strokeWidth={2} />
                <span>Download Again</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-full bg-[var(--bg-subtle)] text-sm font-semibold text-[var(--text-primary)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
