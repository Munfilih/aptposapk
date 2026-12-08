/**
 * IndexedDB binary persistence for the on-device SQLite database (pos.sqlite)
 * and virtual filesystem files inside the Standalone Android / WebView app.
 */

const IDB_NAME = 'aptpos_standalone_db_v1';
const IDB_STORE = 'files';
const DB_KEY = '/data/pos.sqlite';

const memoryFiles = new Map<string, Uint8Array>();
let idbPromise: Promise<IDBDatabase> | null = null;
let hydrated = false;

function openIdb(): Promise<IDBDatabase> {
  if (idbPromise) return idbPromise;
  idbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB.'));
  });
  return idbPromise;
}

export function normalizeVirtualPath(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/').replace(/\/+/g, '/');
  if (normalized.endsWith('/pos.sqlite') || normalized === 'pos.sqlite') {
    return DB_KEY;
  }
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

export async function hydrateVirtualFs(): Promise<void> {
  if (hydrated) return;
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value;
          if (val instanceof Uint8Array) {
            memoryFiles.set(String(cursor.key), val);
          } else if (val instanceof ArrayBuffer) {
            memoryFiles.set(String(cursor.key), new Uint8Array(val));
          }
          cursor.continue();
        } else {
          resolve();
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('[aptPOS Standalone] IndexedDB hydration warning:', err);
  } finally {
    hydrated = true;
  }
}

let pendingPersistTimer: number | null = null;
const dirtyKeys = new Set<string>();

function schedulePersist(key: string): void {
  dirtyKeys.add(key);
  if (pendingPersistTimer !== null) return;
  pendingPersistTimer = window.setTimeout(() => {
    pendingPersistTimer = null;
    void flushVirtualFs();
  }, 80);
}

export async function flushVirtualFs(): Promise<void> {
  if (dirtyKeys.size === 0) return;
  const keys = Array.from(dirtyKeys);
  dirtyKeys.clear();
  try {
    const db = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      for (const k of keys) {
        const data = memoryFiles.get(k);
        if (data) {
          store.put(data, k);
        } else {
          store.delete(k);
        }
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('[aptPOS Standalone] Failed persisting SQLite to IndexedDB:', err);
  }
}

export function vfsExists(filePath: string): boolean {
  const key = normalizeVirtualPath(filePath);
  if (key === '/data' || key === '/data/zatca-xml') return true;
  return memoryFiles.has(key);
}

export function vfsReadFile(filePath: string): Uint8Array {
  const key = normalizeVirtualPath(filePath);
  const data = memoryFiles.get(key);
  if (!data) throw new Error(`ENOENT: ${key}`);
  return data;
}

export function vfsWriteFile(filePath: string, data: Uint8Array | string): void {
  const key = normalizeVirtualPath(filePath);
  const bytes =
    typeof data === 'string'
      ? new TextEncoder().encode(data)
      : new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice();
  memoryFiles.set(key, bytes);
  schedulePersist(key);
}

export function vfsDeleteFile(filePath: string): void {
  const key = normalizeVirtualPath(filePath);
  memoryFiles.delete(key);
  schedulePersist(key);
}

export function getStoredDbBytes(): Uint8Array | null {
  return memoryFiles.get(DB_KEY) || null;
}
