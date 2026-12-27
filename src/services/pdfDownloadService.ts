import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export type PdfDownloadMode = 'drive' | 'saved' | 'shared' | 'downloaded';

export interface PdfDownloadCompleteInfo {
  id: string;
  fileName: string;
  mode: PdfDownloadMode;
  mimeType: string;
  sourceLabel: string;
  bytes?: Uint8Array;
  fileUri?: string;
  driveUrl?: string;
  driveFileId?: string;
  noteCount?: number;
}

type PdfDownloadListener = (info: PdfDownloadCompleteInfo) => void;

const listeners = new Set<PdfDownloadListener>();

export function emitPdfDownloadComplete(info: PdfDownloadCompleteInfo): void {
  listeners.forEach((listener) => {
    try {
      listener(info);
    } catch {
      // Isolate listener errors
    }
  });
}

export function subscribePdfDownloadComplete(listener: PdfDownloadListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function createBlobFromBytes(bytes: Uint8Array, mimeType: string): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: mimeType });
}

export function triggerBrowserDownload(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string
): void {
  const blob = createBlobFromBytes(bytes, mimeType);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openPdfPreviewInBrowser(bytes: Uint8Array, mimeType: string): void {
  const blob = createBlobFromBytes(bytes, mimeType);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function openOrShareNativePdf(params: {
  fileName: string;
  fileUri?: string;
  bytes?: Uint8Array;
  driveUrl?: string;
}): Promise<boolean> {
  if (params.driveUrl && !params.fileUri && !params.bytes) {
    const link = document.createElement('a');
    link.href = params.driveUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }

  if (!Capacitor.isNativePlatform()) {
    return false;
  }

  let targetUri = params.fileUri;
  if (!targetUri && params.bytes) {
    const cached = await Filesystem.writeFile({
      path: params.fileName,
      data: uint8ArrayToBase64(params.bytes),
      directory: Directory.Cache,
      recursive: true,
    });
    targetUri = cached.uri;
  }

  if (!targetUri) {
    return false;
  }

  await Share.share({
    title: params.fileName,
    files: [targetUri],
    dialogTitle: `Open or share ${params.fileName}`,
  });
  return true;
}

export function getDriveFallbackUrl(driveUrl?: string, driveFileId?: string): string | undefined {
  if (driveUrl) return driveUrl;
  if (driveFileId) return `https://drive.google.com/file/d/${encodeURIComponent(driveFileId)}/view`;
  return undefined;
}
