export type DriveItemKind = 'folder' | 'document' | 'file';

export interface DriveItem {
  id: string;
  name: string;
  kind: DriveItemKind;
  parentId: string | null;
  mimeType: string;
  sizeBytes: number;
  starred: boolean;
  trashed: boolean;
  createdAt: number;
  updatedAt: number;
  textContent?: string;
  hasBlob?: boolean;
}

const DRIVE_META_KEY = 'raven.drive.meta.v1';
const DRIVE_DB_NAME = 'raven_drive_blobs_v1';
const DRIVE_STORE_NAME = 'blobs';

function createInitialDriveItems(): DriveItem[] {
  const now = Date.now();
  const docsFolderId = 'folder-dokumenty';
  const welcomeText =
    'Vítejte v Raven Disku!\n\n' +
    'Zde můžete bezpečně ukládat své dokumenty, obrázky, PDF soubory i vlastní poznámky přímo v prohlížeči Raven.\n\n' +
    '• Přetáhněte libovolný soubor do okna nebo klikněte na „+ Nový“.\n' +
    '• Organizujte soubory do složek a označujte důležité položky hvězdičkou.\n' +
    '• Textové poznámky můžete kdykoli upravovat a ihned ukládat.\n';

  return [
    {
      id: docsFolderId,
      name: 'Dokumenty',
      kind: 'folder',
      parentId: null,
      mimeType: 'inode/directory',
      sizeBytes: 0,
      starred: true,
      trashed: false,
      createdAt: now - 3600_000,
      updatedAt: now - 3600_000,
    },
    {
      id: 'doc-welcome',
      name: 'Vítejte v Raven Disku.txt',
      kind: 'document',
      parentId: null,
      mimeType: 'text/plain',
      sizeBytes: new Blob([welcomeText]).size,
      starred: false,
      trashed: false,
      createdAt: now - 1800_000,
      updatedAt: now - 1800_000,
      textContent: welcomeText,
    },
  ];
}

export function loadDriveItems(): DriveItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DRIVE_META_KEY);
    if (!raw) {
      const seed = createInitialDriveItems();
      saveDriveItems(seed);
      return seed;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return createInitialDriveItems();
    return parsed.filter(
      (item): item is DriveItem =>
        Boolean(item) && typeof item.id === 'string' && typeof item.name === 'string'
    );
  } catch {
    return createInitialDriveItems();
  }
}

export function saveDriveItems(items: DriveItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DRIVE_META_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function formatBytesCs(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function openBlobDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const req = window.indexedDB.open(DRIVE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DRIVE_STORE_NAME)) {
        db.createObjectStore(DRIVE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function putDriveBlob(id: string, blob: Blob): Promise<boolean> {
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRIVE_STORE_NAME, 'readwrite');
      tx.objectStore(DRIVE_STORE_NAME).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function getDriveBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openBlobDb();
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(DRIVE_STORE_NAME, 'readonly');
      const req = tx.objectStore(DRIVE_STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteDriveBlob(id: string): Promise<void> {
  try {
    const db = await openBlobDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(DRIVE_STORE_NAME, 'readwrite');
      tx.objectStore(DRIVE_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore errors
  }
}
