import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { getStoredDbBytes } from './vfsStore';

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Exports a binary file (SQLite backup .db, Excel .xlsx, or PDF) to Android Cache
 * and opens the native Android Share Sheet (WhatsApp / Email / Drive / Files),
 * or falls back to a standard browser download on desktop.
 */
export async function exportAndShareFile(
  filename: string,
  bytes: Uint8Array,
  mimeType: string,
  shareTitle = 'aptPOS Export'
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const base64Data = uint8ToBase64(bytes);
    const saved = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
    });
    await Share.share({
      title: shareTitle,
      url: saved.uri,
      dialogTitle: shareTitle,
    });
    return;
  }

  const blob = new Blob([new Uint8Array(bytes)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportStandaloneDatabaseBackup(): Promise<void> {
  const bytes = getStoredDbBytes();
  if (!bytes || bytes.byteLength === 0) {
    throw new Error('Local SQLite database has not been initialized yet.');
  }
  const stamp = new Date().toISOString().slice(0, 10);
  await exportAndShareFile(
    `aptpos-vansales-backup-${stamp}.sqlite`,
    bytes,
    'application/x-sqlite3',
    'aptPOS Van Sales Backup'
  );
}
