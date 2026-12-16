import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AppSettings, BpRecord, PendingPhotoTask } from '../types/bp';

interface BpTrackerSchema extends DBSchema {
  records: {
    key: string;
    value: BpRecord;
    indexes: { 'by-measuredAt': string };
  };
  pending_queue: {
    key: string;
    value: PendingPhotoTask;
    indexes: { 'by-capturedAt': string };
  };
  settings: {
    key: string;
    value: AppSettings;
  };
}

const DB_NAME = 'bp_tracker_db';
const DB_VERSION = 1;
const SETTINGS_KEY = 'app_settings';

export const DEFAULT_SETTINGS: AppSettings = {
  apiBaseUrl: 'https://api.deepseek.com',
  apiKey: '',
  apiModel: 'deepseek-flash',
  ttsEnabled: true,
  ttsRate: 0.9,
  reminders: [
    { id: 1001, label: '早上量血压', hour: 7, minute: 30, enabled: false },
    { id: 1002, label: '中午量血压', hour: 12, minute: 30, enabled: false },
    { id: 1003, label: '晚上量血压', hour: 20, minute: 0, enabled: false },
  ],
  patientName: '',
  displayMode: 'standard',
};

let dbPromise: Promise<IDBPDatabase<BpTrackerSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<BpTrackerSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<BpTrackerSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('records')) {
          const store = db.createObjectStore('records', { keyPath: 'id' });
          store.createIndex('by-measuredAt', 'measuredAt');
        }
        if (!db.objectStoreNames.contains('pending_queue')) {
          const qStore = db.createObjectStore('pending_queue', { keyPath: 'id' });
          qStore.createIndex('by-capturedAt', 'capturedAt');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
      },
    });
  }
  return dbPromise;
}

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// --- Records ---

export async function getAllRecords(): Promise<BpRecord[]> {
  const db = await getDb();
  const list = await db.getAll('records');
  // 兼容旧数据里可能存在的 afternoon 字段
  const normalized = list.map((r) => ({
    ...r,
    period: (r.period as string) === 'afternoon' ? 'noon' : r.period,
  }));
  return normalized.sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
}

export async function saveRecord(record: BpRecord): Promise<void> {
  const db = await getDb();
  await db.put('records', record);
}

export async function deleteRecord(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('records', id);
}

export async function deleteDemoRecords(): Promise<number> {
  const db = await getDb();
  const all = await db.getAll('records');
  const demoIds = all.filter((r) => r.id.startsWith('demo-bp-')).map((r) => r.id);
  if (demoIds.length === 0) return 0;
  const tx = db.transaction('records', 'readwrite');
  for (const id of demoIds) {
    await tx.store.delete(id);
  }
  await tx.done;
  return demoIds.length;
}

export async function replaceOrMergeRecords(
  incoming: BpRecord[],
  mode: 'merge' | 'replace'
): Promise<{ total: number; added: number; updated: number }> {
  const db = await getDb();
  const tx = db.transaction('records', 'readwrite');
  let added = 0;
  let updated = 0;

  if (mode === 'replace') {
    await tx.store.clear();
    for (const item of incoming) {
      await tx.store.put(item);
      added += 1;
    }
  } else {
    for (const item of incoming) {
      const existing = await tx.store.get(item.id);
      if (existing) {
        updated += 1;
      } else {
        added += 1;
      }
      await tx.store.put(item);
    }
  }
  await tx.done;
  const all = await getAllRecords();
  return { total: all.length, added, updated };
}

export function filterRecordsByDays(records: BpRecord[], days: number | 'all'): BpRecord[] {
  if (days === 'all') return records;
  const cutoff = Date.now() - days * 86400000;
  return records.filter((r) => new Date(r.measuredAt).getTime() >= cutoff);
}

// --- Pending Queue ---

export async function getPendingPhotos(): Promise<PendingPhotoTask[]> {
  const db = await getDb();
  const list = await db.getAll('pending_queue');
  return list.sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

export async function savePendingPhoto(task: PendingPhotoTask): Promise<void> {
  const db = await getDb();
  await db.put('pending_queue', task);
}

export async function deletePendingPhoto(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('pending_queue', id);
}

// --- Settings ---

export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const saved = await db.get('settings', SETTINGS_KEY);
  if (!saved) return { ...DEFAULT_SETTINGS, reminders: DEFAULT_SETTINGS.reminders.map((r) => ({ ...r })) };
  let reminders =
    saved.reminders && saved.reminders.length > 0
      ? saved.reminders
      : DEFAULT_SETTINGS.reminders.map((r) => ({ ...r }));
  // 自动兼容旧版仅早晚 2 个提醒的情况，补齐「中午量血压」
  if (reminders.length === 2 && !reminders.some((r) => r.label.includes('中午'))) {
    const morning = reminders[0];
    const evening = { ...reminders[1], id: 1003 };
    reminders = [
      morning,
      { id: 1002, label: '中午量血压', hour: 12, minute: 30, enabled: false },
      evening,
    ];
  }
  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    patientName: saved.patientName === '妈妈' ? '' : (saved.patientName ?? ''),
    displayMode:
      saved.displayMode === 'standard' ||
      saved.displayMode === 'large' ||
      saved.displayMode === 'elderly'
        ? saved.displayMode
        : 'standard',
    reminders,
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put('settings', settings, SETTINGS_KEY);
}
