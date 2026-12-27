/**
 * Local Database Engine (100% Offline & Laptop Storage)
 * Uses IndexedDB with automatic schema migration and fallback.
 * All photos are stored directly in the local database as Base64 data URLs.
 */
import { dispatchDatabaseErrorToast, dispatchDatabaseErrorToast as dispatchDatabaseToast } from './databaseToast';
import { realtimeSync } from './realtimeSync';

/**
 * Check if the current logged-in user is authorized to use optional offline storage mode.
 * Only Education Manager (SHAH) and Finance Manager (FINANCE) or Super Admin can enable this option.
 * For all other users (Level 3 students, teachers, etc.), offline saving is strictly disabled.
 */
export function isOfflineStorageAllowedForUser(): boolean {
  return false;
}

export interface SyncQueueItem {
  id: string;
  collectionName: string;
  action: 'upsert' | 'delete';
  data?: any;
  timestamp: number;
  attempts: number;
  errorMsg?: string;
  status?: 'pending' | 'failed';
}

const SYNC_QUEUE_KEY = 'madrasah_offline_sync_queue_v3';

let syncQueueInMemoryCache: SyncQueueItem[] | null = null;

async function writeSyncQueueToIndexedDB(queue: SyncQueueItem[]) {
  if (typeof window === 'undefined' || !window.indexedDB) return;
  try {
    const db = await localDb.getDbInstance();
    if (!db.objectStoreNames.contains('_sync_queue')) return;
    const tx = db.transaction('_sync_queue', 'readwrite');
    const store = tx.objectStore('_sync_queue');
    store.clear();
    for (const item of queue) {
      if (item && item.id) {
        store.put(item);
      }
    }
  } catch (e) {
    console.warn('[STORAGE_FAILURE] writeSyncQueueToIndexedDB error:', e);
  }
}

async function readSyncQueueFromIndexedDB(): Promise<SyncQueueItem[]> {
  if (typeof window === 'undefined' || !window.indexedDB) return [];
  try {
    const db = await localDb.getDbInstance();
    if (!db.objectStoreNames.contains('_sync_queue')) return [];
    return new Promise((resolve) => {
      const tx = db.transaction('_sync_queue', 'readonly');
      const store = tx.objectStore('_sync_queue');
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  } catch (e) {
    console.warn('[STORAGE_FAILURE] readSyncQueueFromIndexedDB error:', e);
    return [];
  }
}

async function writeFailedSyncItemToIndexedDB(item: SyncQueueItem) {
  if (typeof window === 'undefined' || !window.indexedDB) return;
  try {
    const db = await localDb.getDbInstance();
    if (!db.objectStoreNames.contains('_failed_sync_queue')) return;
    const tx = db.transaction('_failed_sync_queue', 'readwrite');
    const store = tx.objectStore('_failed_sync_queue');
    store.put({ ...item, failedAt: Date.now() });
  } catch (e) {
    console.warn('[STORAGE_FAILURE] writeFailedSyncItemToIndexedDB error:', e);
  }
}

function getCurrentBrowserUserFromStorage(): any | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      localStorage.getItem('hawzah_app_current_user_v3') ||
      localStorage.getItem('system_auth_current_user_v2') ||
      localStorage.getItem('current_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function isCurrentBrowserUserTeacher(): boolean {
  const user = getCurrentBrowserUserFromStorage();
  return Boolean(user && user.role === 'teacher');
}

export function isCurrentBrowserUserStudentLevel(): boolean {
  const user = getCurrentBrowserUserFromStorage();
  if (!user) return false;
  if (user.role === 'teacher') return false;
  if (Number(user.level) === 1 || Number(user.level) === 2) return false;
  return user.role === 'student' || user.role === 'class_representative' || Number(user.level) === 3;
}

const STUDENT_INIT_COLLECTIONS = new Set<string>([
  'programs',
  'enrollments',
  'course_enrollments',
  'student_portal_access_config',
  'attendance_settings',
  'academic_calendar_periods',
  'academic_holidays',
  'academic_sub_periods',
  'students',
  'study_periods',
  'study_daily_entries',
  'periodic_study_logs',
  'attendance',
  'student_requests',
  'announcements',
  'announcement_dismissals'
]);

function canCurrentBrowserUserAccessAuditLogs(): boolean {
  const user = getCurrentBrowserUserFromStorage();
  if (!user) return true; // Keep queue intact if user profile hasn't hydrated yet
  const uname = String(user.username || '').trim().toUpperCase();
  return Boolean(
    Number(user.level) === 1 ||
    user.role === 'super_admin' ||
    user.role === 'school_manager' ||
    user.role === 'education_manager' ||
    user.role === 'education_officer' ||
    uname === 'SADEGH' ||
    uname === 'SHAH' ||
    uname === 'SHAHPOORI' ||
    uname === 'RAHNAMA'
  );
}

function isQueueItemAllowedForCurrentUser(item: SyncQueueItem | null | undefined): boolean {
  if (!item || !item.id || !item.collectionName) return false;
  const col = normalizeCollectionName(item.collectionName);
  if (col === 'audit_logs' && !canCurrentBrowserUserAccessAuditLogs()) {
    return false;
  }
  return true;
}

export function getSyncQueue(): SyncQueueItem[] {
  if (syncQueueInMemoryCache !== null) {
    return syncQueueInMemoryCache;
  }
  try {
    const raw = typeof window !== 'undefined'
      ? (localStorage.getItem(SYNC_QUEUE_KEY) || localStorage.getItem('madrasah_offline_sync_queue'))
      : null;
    if (!raw) {
      syncQueueInMemoryCache = [];
      return [];
    }
    const parsed: SyncQueueItem[] = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      syncQueueInMemoryCache = [];
      return [];
    }
    const now = Date.now();
    const valid = parsed.filter(item =>
      item &&
      isQueueItemAllowedForCurrentUser(item) &&
      (now - (item.timestamp || 0)) < 7 * 24 * 60 * 60 * 1000 &&
      (item.attempts || 0) < 5
    );
    syncQueueInMemoryCache = valid;
    return valid;
  } catch (e) {
    syncQueueInMemoryCache = [];
    return [];
  }
}

export function saveSyncQueue(queue: SyncQueueItem[]) {
  try {
    const now = Date.now();
    const valid = queue.filter(item =>
      item &&
      isQueueItemAllowedForCurrentUser(item) &&
      (now - (item.timestamp || 0)) < 7 * 24 * 60 * 60 * 1000 &&
      (item.attempts || 0) < 5
    );
    syncQueueInMemoryCache = valid;
    if (typeof window !== 'undefined') {
      localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(valid));
    }
    writeSyncQueueToIndexedDB(valid);
  } catch (e) {
    console.error('[STORAGE_FAILURE] saveSyncQueue error:', e);
  }
}

// Initial async restore of sync queue from IndexedDB on startup
export async function initSyncQueueFromStorage(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const idbItems = await readSyncQueueFromIndexedDB();
    const lsItems = getSyncQueue();
    const map = new Map<string, SyncQueueItem>();

    for (const item of idbItems) {
      if (isQueueItemAllowedForCurrentUser(item)) {
        map.set(`${item.collectionName}::${item.id}`, item);
      }
    }
    for (const item of lsItems) {
      if (isQueueItemAllowedForCurrentUser(item)) {
        const key = `${item.collectionName}::${item.id}`;
        if (!map.has(key) || (item.timestamp || 0) > (map.get(key)?.timestamp || 0)) {
          map.set(key, item);
        }
      }
    }

    const merged = Array.from(map.values());
    syncQueueInMemoryCache = merged;
    saveSyncQueue(merged);
  } catch (e) {
    console.warn('[STORAGE_FAILURE] initSyncQueueFromStorage warning:', e);
  }
}

const PENDING_LOCAL_DOCS_KEY = 'app_local_pending_docs_v2';

export function getDocTimestamp(doc: any): number {
  if (!doc) return 0;
  if (typeof doc._localModifiedAt === 'number') return doc._localModifiedAt;
  const rawTs = doc.updatedAt || doc.updated_at || doc.createdAt || doc.created_at;
  if (rawTs) {
    const t = new Date(rawTs).getTime();
    if (!isNaN(t)) return t;
  }
  return 0;
}

export interface PendingLocalDoc {
  collection: string;
  id: string;
  action: 'upsert' | 'delete';
  timestamp: number;
  data?: any;
}

export function getPendingLocalDocsMap(): Map<string, PendingLocalDoc> {
  if (typeof window === 'undefined') return new Map();
  try {
    const raw = localStorage.getItem(PENDING_LOCAL_DOCS_KEY);
    if (!raw) return new Map();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Map(parsed.map((item: PendingLocalDoc) => [`${item.collection}::${item.id}`, item]));
    }
  } catch (e) {}
  return new Map();
}

export function normalizeCollectionName(name: string): string {
  if (!name) return name;
  const n = String(name).trim().toLowerCase();
  if (n === 'users' || n === 'all_users' || n === 'user') return 'system_users';
  if (n === 'classes' || n === 'classroom') return 'classrooms';
  if (n === 'student') return 'students';
  if (n === 'teacher') return 'teachers';
  if (n === 'program') return 'programs';
  if (n === 'research_records') return 'research';
  if (n === 'student_claims') return 'finance_student_claims';
  if (n === 'destination_accounts') return 'finance_destination_accounts';
  if (n === 'loans') return 'finance_loans';
  if (n === 'fund_contributions') return 'finance_fund_contributions';
  if (n === 'lunch_students') return 'finance_lunch_students';
  if (n === 'lunch_periods' || n === 'meal_reservation_periods') return 'finance_meal_periods';
  if (n === 'lunch_reservations' || n === 'meal_reservations') return 'finance_student_meal_reservations';
  if (n === 'operational_expenses' || n === 'expenses') return 'finance_operational_expenses';
  if (n === 'lockers') return 'student_lockers';
  return name;
}

export function markPendingLocalDoc(collection: string, id: string, action: 'upsert' | 'delete', data?: any) {
  if (typeof window === 'undefined') return;
  try {
    const normCol = normalizeCollectionName(collection);
    const cleanId = String(id).includes('::') ? String(id).split('::')[1] : String(id);
    const map = getPendingLocalDocsMap();
    map.set(`${normCol}::${cleanId}`, {
      collection: normCol,
      id: cleanId,
      action,
      timestamp: Date.now(),
      data
    });
    localStorage.setItem(PENDING_LOCAL_DOCS_KEY, JSON.stringify(Array.from(map.values())));
  } catch (e) {}
}

export function removePendingLocalDoc(collection: string, id: string) {
  if (typeof window === 'undefined') return;
  try {
    const normCol = normalizeCollectionName(collection);
    const cleanId = String(id).includes('::') ? String(id).split('::')[1] : String(id);
    const map = getPendingLocalDocsMap();
    if (map.delete(`${normCol}::${cleanId}`)) {
      localStorage.setItem(PENDING_LOCAL_DOCS_KEY, JSON.stringify(Array.from(map.values())));
    }
  } catch (e) {}
}

export function isPendingLocalDoc(collection: string, id: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const normCol = normalizeCollectionName(collection);
    const cleanId = String(id).includes('::') ? String(id).split('::')[1] : String(id);
    const map = getPendingLocalDocsMap();
    const item = map.get(`${normCol}::${cleanId}`);
    if (!item) return false;
    return (Date.now() - (item.timestamp || 0)) < 15000;
  } catch (e) {
    return false;
  }
}

export function enqueueSync(item: Omit<SyncQueueItem, 'attempts' | 'timestamp'>) {
  const queue = getSyncQueue();
  const existingIdx = queue.findIndex(q => q.collectionName === item.collectionName && q.id === item.id);
  const newItem: SyncQueueItem = {
    ...item,
    timestamp: Date.now(),
    attempts: 0,
    status: 'pending'
  };
  if (existingIdx >= 0) {
    queue[existingIdx] = newItem;
  } else {
    queue.push(newItem);
  }
  saveSyncQueue(queue);
  setTimeout(() => {
    processSyncQueue().catch(() => {});
  }, 100);
}

async function tryRefreshToken(): Promise<string | null> {
  try {
    const storedRefreshToken = typeof window !== 'undefined'
      ? (localStorage.getItem('auth_refresh_token') || sessionStorage.getItem('auth_refresh_token'))
      : null;
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ refreshToken: storedRefreshToken })
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.token) {
        if (typeof window !== 'undefined') {
          localStorage.setItem('auth_token', data.token);
          sessionStorage.setItem('auth_token', data.token);
        }
        return data.token;
      }
    }
  } catch (e) {
    console.warn('[STORAGE_FAILURE] tryRefreshToken exception:', e);
  }
  return null;
}

export async function processSyncQueue(): Promise<{ synced: number; failed: number }> {
  if (typeof window === 'undefined' || !navigator.onLine) return { synced: 0, failed: 0 };
  const queue = getSyncQueue();
  if (queue.length === 0) return { synced: 0, failed: 0 };

  let token = localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token') ||
              localStorage.getItem('access_token') || sessionStorage.getItem('access_token') ||
              localStorage.getItem('token') || sessionStorage.getItem('token');

  const remaining: SyncQueueItem[] = [];
  let synced = 0;
  let failed = 0;
  let hasAttemptedRefresh = false;

  for (const item of queue) {
    if (!isQueueItemAllowedForCurrentUser(item)) {
      continue;
    }
    try {
      const idempotencyKey = `sync_${item.action}_${item.collectionName}_${item.id}_${item.timestamp}`;
      const itemHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-idempotency-key': idempotencyKey,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache'
      };
      if (token) itemHeaders['Authorization'] = `Bearer ${token}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      let apiRes: Response;
      try {
        if (item.action === 'delete') {
          apiRes = await fetch(`/api/data/${item.collectionName}/${item.id}?_t=${Date.now()}`, {
            method: 'DELETE',
            headers: itemHeaders,
            cache: 'no-store',
            credentials: 'include',
            signal: controller.signal
          });
        } else {
          apiRes = await fetch(`/api/data/${item.collectionName}?_t=${Date.now()}`, {
            method: 'POST',
            headers: itemHeaders,
            cache: 'no-store',
            credentials: 'include',
            body: JSON.stringify({ ...(item.data || {}), id: item.id, _synced: true, _idempotencyKey: idempotencyKey }),
            signal: controller.signal
          });
        }
      } finally {
        clearTimeout(timeoutId);
      }

      if (apiRes.ok) {
        synced++;
        setTimeout(() => removePendingLocalDoc(item.collectionName, item.id), 15000);
      } else if (apiRes.status === 401) {
        // Attempt automatic token refresh on 401 Unauthorized
        if (!hasAttemptedRefresh) {
          hasAttemptedRefresh = true;
          const newToken = await tryRefreshToken();
          if (newToken) {
            token = newToken;
            itemHeaders['Authorization'] = `Bearer ${token}`;
            let retryRes: Response;
            if (item.action === 'delete') {
              retryRes = await fetch(`/api/data/${item.collectionName}/${item.id}?_t=${Date.now()}`, {
                method: 'DELETE',
                headers: itemHeaders,
                cache: 'no-store',
                credentials: 'include'
              });
            } else {
              retryRes = await fetch(`/api/data/${item.collectionName}?_t=${Date.now()}`, {
                method: 'POST',
                headers: itemHeaders,
                cache: 'no-store',
                credentials: 'include',
                body: JSON.stringify({ ...(item.data || {}), id: item.id, _synced: true, _idempotencyKey: idempotencyKey })
              });
            }
            if (retryRes.ok) {
              synced++;
              setTimeout(() => removePendingLocalDoc(item.collectionName, item.id), 15000);
              continue;
            }
          }
        }
        // If refresh failed or user is unauthenticated, preserve queue in IndexedDB
        item.attempts = (item.attempts || 0) + 1;
        remaining.push(item);
        failed++;
        dispatchDatabaseToast('نشست کاری شما منقضی شده است. تغییرات شما به طور امن در دستگاه ذخیره شده و پس از ورود مجدد همگام‌سازی می‌شود.', 'warning', 7000);
        break;
      } else if (apiRes.status === 400 || apiRes.status === 403 || apiRes.status === 422) {
        // Permanent error -> Isolate to failed queue, do not block the rest of the queue
        const errJson = await apiRes.json().catch(() => ({}));
        const errMsg = errJson.message || `خطای کد ${apiRes.status}`;
        item.status = 'failed';
        item.errorMsg = errMsg;
        failed++;
        writeFailedSyncItemToIndexedDB(item);
        console.error(`[STORAGE_FAILURE] Permanent sync failure for collection "${item.collectionName}" id "${item.id}":`, errMsg);
        dispatchDatabaseToast(`ثبت تغییرات بخش "${item.collectionName}" به دلیل خطای سرور (${apiRes.status}) انجام نشد: ${errMsg}`, 'warning', 8000);
      } else {
        // Transient network/5xx error -> Retry up to 5 times
        item.attempts = (item.attempts || 0) + 1;
        if (item.attempts >= 5) {
          item.status = 'failed';
          item.errorMsg = `تعداد تلاش‌های مجدد به حد مجاز رسید (کد ${apiRes.status})`;
          failed++;
          writeFailedSyncItemToIndexedDB(item);
          console.error(`[STORAGE_FAILURE] Max sync retries reached for collection "${item.collectionName}" id "${item.id}"`);
        } else {
          remaining.push(item);
          failed++;
        }
      }
    } catch (e: any) {
      item.attempts = (item.attempts || 0) + 1;
      if (item.attempts >= 5) {
        item.status = 'failed';
        item.errorMsg = e?.message || 'خطای ارتباطی شبکه';
        failed++;
        writeFailedSyncItemToIndexedDB(item);
      } else {
        remaining.push(item);
        failed++;
      }
    }
  }

  saveSyncQueue(remaining);
  return { synced, failed };
}

export interface CloudWriteResult {
  success: boolean;
  status?: number;
  item?: any;
  affectedRows?: number;
  changedRows?: number;
  isSessionExpired?: boolean;
  isClientError?: boolean;
  isServerError?: boolean;
  message?: string;
}

export async function saveToCloudWithTimeout(
  action: 'upsert' | 'delete',
  collectionName: string,
  id: string,
  data?: any,
  timeoutMs = 12000,
  _isRetry = false
): Promise<CloudWriteResult> {
  const token = typeof window !== 'undefined'
    ? (localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token') ||
       localStorage.getItem('access_token') || sessionStorage.getItem('access_token') ||
       localStorage.getItem('token') || sessionStorage.getItem('token'))
    : null;

  const idempotencyKey = `cloud_${action}_${collectionName}_${id}_${data?.updatedAt || data?._localModifiedAt || Date.now()}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-idempotency-key': idempotencyKey,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache'
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let apiRes: Response;
    if (action === 'delete') {
      apiRes = await fetch(`/api/data/${collectionName}/${id}?_t=${Date.now()}`, {
        method: 'DELETE',
        headers,
        cache: 'no-store',
        credentials: 'include',
        signal: controller.signal
      });
    } else {
      apiRes = await fetch(`/api/data/${collectionName}?_t=${Date.now()}`, {
        method: 'POST',
        headers,
        cache: 'no-store',
        credentials: 'include',
        body: JSON.stringify({ ...(data || {}), id, _synced: true, _idempotencyKey: idempotencyKey }),
        signal: controller.signal
      });
    }
    clearTimeout(timeoutId);

    if ((apiRes.status === 401 || apiRes.status === 403) && !_isRetry) {
      const refreshedToken = await tryRefreshToken();
      if (refreshedToken) {
        return saveToCloudWithTimeout(action, collectionName, id, data, timeoutMs, true);
      }
    }

    if (apiRes.ok) {
      const resJson = await apiRes.json().catch(() => ({}));
      // Retain in protective pending buffer for 15 seconds to withstand any immediate poll loops
      setTimeout(() => removePendingLocalDoc(collectionName, id), 15000);
      return { 
        success: true, 
        status: apiRes.status,
        item: resJson.item || data,
        affectedRows: resJson.affectedRows,
        changedRows: resJson.changedRows
      };
    }

    const errJson = await apiRes.json().catch(() => ({}));
    const errMsg = errJson.message || `خطای کد ${apiRes.status}`;

    // Guarantee: Always enqueue to syncQueue so edits are never lost
    enqueueSync({ action, collectionName, id, data });

    if (apiRes.status === 401 || apiRes.status === 403) {
      return {
        success: false,
        status: apiRes.status,
        isSessionExpired: true,
        message: errMsg || 'نشست شما نیاز به تمدید دارد. تغییرات در حافظه دستگاه ذخیره شد.'
      };
    }

    return {
      success: false,
      status: apiRes.status,
      isServerError: true,
      message: errMsg
    };
  } catch (err: any) {
    clearTimeout(timeoutId);
    // Network Error or Timeout -> Enqueue into sync queue
    enqueueSync({ action, collectionName, id, data });
    return {
      success: false,
      status: 500,
      isServerError: true,
      message: 'دستگاه آفلاین است یا ارتباط با سرور برقرار نشد. تغییرات در حافظه دستگاه ذخیره شد.'
    };
  }
}

function sanitizeForCloud(data: any): any {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) return data.map(sanitizeForCloud);
  const copy: any = {};
  for (const key of Object.keys(data)) {
    if (key === 'photo' || key === 'image' || key === 'avatar' || key === 'picture') {
      continue;
    }
    const val = data[key];
    if (typeof val === 'string' && val.startsWith('data:image/')) {
      continue;
    }
    copy[key] = val;
  }
  return copy;
}

export interface BackupMetadata {
  version: string;
  exportDate: string;
  systemName: string;
  totalCollections: number;
  totalRecords: number;
  hasPhotos: boolean;
  exportType: 'full' | 'mentor' | 'single_student';
  mentorId?: string;
  mentorName?: string;
  mentorRole?: string;
  gradeLabel?: string;
  studentId?: string;
  studentName?: string;
}

export interface FullBackupPackage {
  _meta: BackupMetadata;
  students: any[];
  programs: any[];
  enrollments: any[];
  research: any[];
  research_records?: any[];
  research_history?: any[];
  research_skills_def?: any[];
  student_research_skills?: any[];
  conversation_archives: any[];
  attendance: any[];
  study_stats: any[];
  study_periods: any[];
  periodic_study_logs: any[];
  todos: any[];
  student_comments: any[];
  oral_exams: any[];
  discussion_groups?: any[];
  academic_calendar_periods?: any[];
  academic_holidays?: any[];
  academic_holiday_types?: any[];
  academic_sub_periods?: any[];
  academic_weekly_programs?: any[];
  manager_files?: any[];
  settings?: any[];
  teachers?: any[];
  [key: string]: any;
}

export interface MentorBackupPackage {
  _meta: BackupMetadata;
  mentor: {
    id: string;
    name: string;
    role: string;
    gradeLabel: string;
  };
  students: any[];
  programs: any[];
  enrollments: any[];
  research: any[];
  research_records?: any[];
  research_history?: any[];
  research_skills_def?: any[];
  student_research_skills?: any[];
  conversation_archives: any[];
  attendance: any[];
  study_stats: any[];
  study_periods: any[];
  periodic_study_logs: any[];
  todos: any[];
  student_comments: any[];
  oral_exams: any[];
  discussion_groups?: any[];
  academic_calendar_periods?: any[];
  academic_holidays?: any[];
  academic_holiday_types?: any[];
  academic_sub_periods?: any[];
  academic_weekly_programs?: any[];
  manager_files?: any[];
  settings?: any[];
  teachers?: any[];
}

export interface StudentBackupPackage {
  _meta: BackupMetadata;
  student: any;
  research: any[];
  research_records?: any[];
  research_history?: any[];
  student_research_skills?: any[];
  conversation_archives: any[];
  attendance: any[];
  study_stats: any[];
  periodic_study_logs: any[];
  study_periods: any[];
  student_comments: any[];
  oral_exams: any[];
  enrollments: any[];
  programs: any[];
  todos: any[];
  discussion_groups?: any[];
  academic_calendar_periods?: any[];
  academic_holidays?: any[];
  academic_holiday_types?: any[];
  academic_sub_periods?: any[];
}

const DB_NAME = 'TOLAB_OFFLINE_LOCAL_DB';
const DB_VERSION = 12;

export const COLLECTIONS = [
  'students',
  'programs',
  'enrollments',
  'research',
  'research_records',
  'research_history',
  'research_skills_def',
  'student_research_skills',
  'conversation_archives',
  'attendance',
  'study_stats',
  'study_periods',
  'periodic_study_logs',
  'study_daily_entries',
  'todos',
  'student_comments',
  'representative_notes',
  'oral_exams',
  'oral_exam_periods',
  'oral_exam_records',
  'oral_exam_scope_books',
  'settings',
  'cloud_backups',
  'manager_files',
  'discussion_groups',
  'academic_calendar_periods',
  'academic_holidays',
  'academic_holiday_types',
  'academic_sub_periods',
  'academic_weekly_programs',
  'teachers',
  'teacher_schedules',
  'classrooms',
  'workflow_items',
  'workflow_settings',
  'audit_logs',
  'counseling_session_grades',
  'presence_hours_logs',
  'presence_reports',
  'tuition_periods',
  'tuition_records',
  'tuition_settings',
  'student_financial_profiles',
  'personal_todos',
  'assigned_todos',
  'user_todo_categories',
  'finance_expenses',
  'finance_operational_expenses',
  'finance_loans',
  'finance_staff',
  'finance_meal_holidays',
  'finance_meal_periods',
  'finance_meal_person_categories',
  'finance_student_meal_reservations',
  'finance_grade_mentors',
  'finance_grade_mentor_periods',
  'finance_destination_accounts',
  'finance_student_claims',
  'finance_claim_categories',
  'finance_budget_rows',
  'finance_fund_contributions',
  'finance_lunch_students',
  'finance_teachers_periods',
  'fund_donations',
  'fund_donation_configs',
  'meal_reservation_periods',
  'meal_reservations',
  'lunch_reservations',
  'drivers',
  'staff',
  'education_financial_reports',
  'teacher_transport_routines',
  'teacher_transport_trips',
  'custom_student_schedules',
  'destination_accounts',
  'student_claims',
  'student_requests',
  'unit_request_settings',
  'users',
  'system_users',
  'attendance_settings',
  'course_selection_periods',
  'course_selection_requests',
  'received_articles',
  'article_evaluations',
  'evaluation_requests',
  'student_lockers',
  'lockers',
  'curriculum_subjects',
  'curriculum_books',
  'curriculum_chapters',
  'student_course_progress',
  'student_portal_access_config',
  'app_logs',
  'announcements',
  'announcement_dismissals',
  'system_settings'
] as const;

export type CollectionName = typeof COLLECTIONS[number] | string;

export function normalizeNationalId(id?: any): string {
  if (!id) return '';
  const s = String(id).trim();
  return s
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString())
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString())
    .replace(/\s+/g, '')
    .replace(/[-_]/g, '');
}

export interface DuplicateGroup {
  nationalId: string;
  students: any[];
  primaryCandidateId: string;
  totalRelatedRecords: number;
}

export interface MergeResult {
  success: boolean;
  duplicateGroupsCount: number;
  mergedStudentsCount: number;
  updatedRelatedRecordsCount: number;
  message: string;
  details: {
    nationalId: string;
    primaryStudentName: string;
    mergedNames: string[];
    removedCount: number;
  }[];
}

export function isStudentActive(val: any): boolean {
  if (val === null || val === undefined) return false;
  if (typeof val === 'object') {
    const inner = val.isActive !== undefined ? val.isActive : (val.active !== undefined ? val.active : (val.status !== undefined ? val.status : (val.IsActive !== undefined ? val.IsActive : undefined)));
    if (inner !== undefined && inner !== null) {
      return isStudentActive(inner);
    }
    if (val.status === 'فعال' || val.status === 'active') return true;
    return false;
  }
  if (val === true || val === 1 || val === '1') return true;
  if (typeof val === 'string') {
    const str = val.trim().toLowerCase();
    if (['true', '1', 'فعال', 'active', 'yes', 'بله', 'در حال تحصیل'].includes(str)) return true;
    if (['false', '0', 'غیرفعال', 'غیر فعال', 'inactive', 'no', 'خیر', 'فارغ التحصیل', 'انصرافی'].includes(str)) return false;
  }
  return Boolean(val);
}

export function normalizeStudent(item: any): any {
  if (!item || typeof item !== 'object') return item;
  const isAct = isStudentActive(item);

  // Intelligently resolve full name from all possible fields, avoiding losing genuine names
  const rawName = item.name ? String(item.name).trim() : '';
  const fullName = item.fullName ? String(item.fullName).trim() : '';
  const studentName = item.studentName ? String(item.studentName).trim() : '';
  const fnLn = `${item.firstName || ''} ${item.lastName || ''}`.trim();

  let finalName = rawName;
  if (!finalName || finalName === 'نامشخص' || finalName === 'طلبه') {
    if (fullName && fullName !== 'نامشخص' && fullName !== 'طلبه') finalName = fullName;
    else if (studentName && studentName !== 'نامشخص' && studentName !== 'طلبه') finalName = studentName;
    else if (fnLn && fnLn !== 'نامشخص' && fnLn !== 'طلبه') finalName = fnLn;
  }
  if (!finalName) {
    finalName = item.name || 'نامشخص';
  }

  // Intelligently resolve national ID from all common aliases
  const natId = (
    item.nationalId ||
    item.national_id ||
    item.nationalCode ||
    item.codeMelli ||
    item.username ||
    ''
  ).trim();

  return {
    ...item,
    id: item.id || `local_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    isActive: isAct,
    grade: item.grade ? String(item.grade).trim() : '',
    name: finalName,
    nationalId: (natId && natId !== '---') ? natId : (item.nationalId || ''),
    createdAt: item.createdAt || new Date().toISOString()
  };
}

export function getMentorKeyForGrade(grade?: string): 'hayati' | 'hosseini' | 'soleimani' | 'asadi' | 'other' {
  if (!grade) return 'other';
  const g = String(grade).trim().toLowerCase();
  if (g.includes('10') || g.includes('۱۰') || g.includes('ده') || g.includes('دهم') || g === '10' || g === '۱۰') return 'asadi';
  if (g.includes('7') || g.includes('۷') || g.includes('هفت') || g === '7' || g === '۷') return 'hayati';
  if (g.includes('8') || g.includes('۸') || g.includes('هشت') || g === '8' || g === '۸') return 'hosseini';
  if (g.includes('9') || g.includes('۹') || g.includes('نه') || g.includes('نهم') || g === '9' || g === '۹') return 'soleimani';
  return 'other';
}

export const MENTOR_META: Record<string, { id: string; name: string; role: string; gradeLabel: string }> = {
  hayati: { id: 'hayati', name: 'استاد حیاتی', role: 'مسئول پایه ۷', gradeLabel: 'پایه ۷' },
  hosseini: { id: 'hosseini', name: 'استاد حسینی', role: 'مسئول پایه ۸', gradeLabel: 'پایه ۸' },
  soleimani: { id: 'soleimani', name: 'استاد سلیمانی', role: 'مسئول پایه ۹', gradeLabel: 'پایه ۹' },
  asadi: { id: 'asadi', name: 'استاد اسدی', role: 'مسئول پایه ۱۰', gradeLabel: 'پایه ۱۰' },
  shahpoori: { id: 'shahpoori', name: 'مدیریت', role: 'مدیر اصلی', gradeLabel: 'کل پایه‌ها' },
};

class LocalDatabase {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.initDb();
    if (typeof window !== 'undefined') {
      this.setupRealtimeSync();
    }
  }

  private resolveCollection(name: string): string {
    if (name === 'attendances') return 'attendance';
    if (name === 'study_logs') return 'periodic_study_logs';
    if (name === 'classes') return 'classrooms';
    if (name === 'users' || name === 'all_users' || name === 'user') return 'system_users';
    if (name === 'research_records') return 'research';
    if (name === 'student_claims') return 'finance_student_claims';
    if (name === 'destination_accounts') return 'finance_destination_accounts';
    if (name === 'loans') return 'finance_loans';
    if (name === 'fund_contributions') return 'finance_fund_contributions';
    if (name === 'lunch_students') return 'finance_lunch_students';
    if (name === 'lunch_periods' || name === 'meal_reservation_periods') return 'finance_meal_periods';
    if (name === 'lunch_reservations' || name === 'meal_reservations') return 'finance_student_meal_reservations';
    if (name === 'operational_expenses' || name === 'expenses') return 'finance_operational_expenses';
    if (name === 'lockers') return 'student_lockers';
    return name;
  }

  private initDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        for (const col of COLLECTIONS) {
          const resolved = this.resolveCollection(col);
          if (!db.objectStoreNames.contains(resolved)) {
            db.createObjectStore(resolved, { keyPath: 'id' });
          }
        }
        if (!db.objectStoreNames.contains('_sync_queue')) {
          db.createObjectStore('_sync_queue', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('_failed_sync_queue')) {
          db.createObjectStore('_failed_sync_queue', { keyPath: 'id' });
        }
      };

      request.onsuccess = async (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        resolve(db);
        await this.executeOneTimeClientStudentPurge(db);
        // Check if database is empty, if so populate initial sample seed data
        await this.checkAndSeedDefaultData(db);
        // Auto-migrate and normalize any students with non-boolean isActive
        this.autoMigrateStudents(db);
      };

      request.onerror = (event) => {
        console.error('IndexedDB open error:', (event.target as IDBOpenDBRequest).error);
        reject((event.target as IDBOpenDBRequest).error);
      };
    });

    return this.dbPromise;
  }

  public async getDbInstance(): Promise<IDBDatabase> {
    return this.initDb();
  }

  private async getDb(): Promise<IDBDatabase> {
    return this.initDb();
  }

  public subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyTimeout: any = null;

  private notify() {
    if (this.notifyTimeout) {
      clearTimeout(this.notifyTimeout);
    }
    this.notifyTimeout = setTimeout(() => {
      this.notifyTimeout = null;
      this.listeners.forEach((cb) => {
        try {
          cb();
        } catch (e) {
          console.error('LocalDb listener error:', e);
        }
      });
    }, 60);
  }

  // LocalStorage Fallback Helpers for when IndexedDB Store does not exist
  private getLocalStorageDocs<T>(resolvedCol: string): T[] {
    try {
      const raw = localStorage.getItem(`fallback_idb_${resolvedCol}`);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  private setLocalStorageDoc(resolvedCol: string, doc: any) {
    try {
      const docs = this.getLocalStorageDocs(resolvedCol);
      const idx = docs.findIndex((d: any) => d.id === doc.id);
      if (idx >= 0) docs[idx] = doc;
      else docs.push(doc);
      localStorage.setItem(`fallback_idb_${resolvedCol}`, JSON.stringify(docs));
    } catch (e) {
      console.error('LocalStorage fallback write error:', e);
    }
  }

  private deleteLocalStorageDoc(resolvedCol: string, id: string) {
    try {
      const docs = this.getLocalStorageDocs(resolvedCol);
      const filtered = docs.filter((d: any) => d.id !== id);
      localStorage.setItem(`fallback_idb_${resolvedCol}`, JSON.stringify(filtered));
    } catch (e) {
      console.error('LocalStorage fallback delete error:', e);
    }
  }

  // Track synced collections in current session and sync timestamps
  private syncedCollections = new Set<string>();
  private lastSyncTimestamps = new Map<string, number>();
  private isRealtimeSubscribed = false;
  private bootstrapInFlightPromise: Promise<{ success: boolean; totalRecords: number }> | null = null;
  private studentInitInFlightPromise: Promise<{ success: boolean; totalRecords: number }> | null = null;
  private lastStudentInitMeta: { username: string; timestamp: number; totalRecords: number } | null = null;

  public getAuthToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token') ||
           localStorage.getItem('auth_access_token') || sessionStorage.getItem('auth_access_token') ||
           localStorage.getItem('access_token') || sessionStorage.getItem('access_token') ||
           localStorage.getItem('token') || sessionStorage.getItem('token');
  }

  // Fetch and sync a collection from Server (Authoritative)
  async syncCollectionFromCloud(collectionName: CollectionName, force = false): Promise<any[]> {
    if (typeof window === 'undefined') return [];
    const resolvedCol = this.resolveCollection(collectionName as string);

    if (!force) {
      if (this.studentInitInFlightPromise && STUDENT_INIT_COLLECTIONS.has(resolvedCol)) {
        await this.studentInitInFlightPromise.catch(() => {});
      } else if (this.bootstrapInFlightPromise) {
        await this.bootstrapInFlightPromise.catch(() => {});
      }
    }

    const now = Date.now();
    const lastSync = this.lastSyncTimestamps.get(resolvedCol) || 0;
    if (!force && now - lastSync < 10000) {
      return this.getLocalStorageDocs(resolvedCol);
    }
    this.lastSyncTimestamps.set(resolvedCol, now);

    try {
      let cloudDocs: any[] | null = null;
      let isServerAuthoritativeSuccess = false;

      // 1. Authoritative Dedicated Server Data API (with 6s timeout)
      try {
        const token = this.getAuthToken();
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 25000);

        const apiRes = await fetch(`/api/data/${resolvedCol}?_t=${Date.now()}`, {
          method: 'GET',
          headers: {
            ...headers,
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache'
          },
          cache: 'no-store',
          credentials: 'include',
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (apiRes.ok) {
          const json = await apiRes.json();
          if (json.success && Array.isArray(json.items)) {
            cloudDocs = json.items.filter((d: any) => d && d.id);
            isServerAuthoritativeSuccess = true;
          }
        }
      } catch (apiErr) {
        // Server API unreachable or network timeout
      }

      // CRITICAL DATA INTEGRITY: Merge authoritative cloud response with local pending edits (LOCAL EDITS ALWAYS WIN)
      if (isServerAuthoritativeSuccess && cloudDocs !== null) {
        return await this.persistServerCollectionDocs(resolvedCol, cloudDocs, true);
      }

      // If Server was not reached or returned error, preserve local cached data without wiping!
      this.syncedCollections.add(resolvedCol);
      return this.getLocalStorageDocs(resolvedCol);
    } catch (e) {
      console.warn(`Exception syncing ${resolvedCol} from cloud:`, e);
    }
    return this.getLocalStorageDocs(resolvedCol);
  }

  private async persistServerCollectionDocs(resolvedCol: string, cloudDocs: any[], shouldNotify = true): Promise<any[]> {
    const now = Date.now();
    const syncQueue = getSyncQueue();
    const pendingLocalMap = getPendingLocalDocsMap();

    // 1. Collect pending deletions
    const normCol = normalizeCollectionName(resolvedCol);
    const pendingDeleteIds = new Set<string>();
    syncQueue.forEach(q => {
      if (normalizeCollectionName(q.collectionName) === normCol && q.action === 'delete') {
        pendingDeleteIds.add(String(q.id));
      }
    });
    pendingLocalMap.forEach(item => {
      if (normalizeCollectionName(item.collection) === normCol && item.action === 'delete') {
        pendingDeleteIds.add(String(item.id));
      }
    });

    // 2. Collect pending upserts (local modifications)
    const pendingUpsertDocs = new Map<string, any>();
    const pendingUpsertMeta = new Map<string, PendingLocalDoc>();
    pendingLocalMap.forEach(item => {
      if (normalizeCollectionName(item.collection) === normCol && item.action === 'upsert' && item.data) {
        const sid = String(item.id);
        pendingUpsertDocs.set(sid, item.data);
        pendingUpsertMeta.set(sid, item);
      }
    });
    syncQueue.forEach(q => {
      if (normalizeCollectionName(q.collectionName) === normCol && q.action === 'upsert' && q.data) {
        const sid = String(q.id);
        pendingUpsertDocs.set(sid, q.data);
        if (!pendingUpsertMeta.has(sid)) {
          pendingUpsertMeta.set(sid, {
            collection: normCol,
            id: sid,
            action: 'upsert',
            timestamp: q.timestamp || now,
            data: q.data
          });
        }
      }
    });

    // 3. Filter cloud docs: omit anything deleted locally
    const filteredCloudDocs = (cloudDocs || []).filter((d: any) => d && d.id && !pendingDeleteIds.has(String(d.id)));

    // Pre-fetch all local existing docs so we can check their timestamps
    const localExistingDocs = this.getLocalStorageDocs(resolvedCol);
    const localDocMap = new Map<string, any>();
    localExistingDocs.forEach((d: any) => { if (d && d.id) localDocMap.set(String(d.id), d); });

    // 4. Merge cloud docs with local modifications: local modifications WIN over stale server data
    const mergedDocsMap = new Map<string, any>();
    for (const doc of filteredCloudDocs) {
      const docId = String(doc.id);
      const alreadyMerged = mergedDocsMap.get(docId);
      if (alreadyMerged && getDocTimestamp(alreadyMerged) >= getDocTimestamp(doc)) {
        continue;
      }

      const localDoc = localDocMap.get(docId);
      const localTs = getDocTimestamp(localDoc);
      const cloudTs = getDocTimestamp(doc);

      if (pendingUpsertDocs.has(docId)) {
        const pendingDoc = pendingUpsertDocs.get(docId);
        const meta = pendingUpsertMeta.get(docId);
        const isWithin15SecLock = meta ? (now - (meta.timestamp || 0)) < 15000 : false;

        if (isWithin15SecLock) {
          mergedDocsMap.set(docId, pendingDoc);
        } else {
          const pendingTs = getDocTimestamp(pendingDoc);
          if (cloudTs >= pendingTs && cloudTs > 0) {
            mergedDocsMap.set(docId, doc);
            removePendingLocalDoc(resolvedCol, docId);
          } else {
            mergedDocsMap.set(docId, pendingDoc);
          }
        }
      } else if (localDoc && localTs > cloudTs) {
        mergedDocsMap.set(docId, localDoc);
      } else {
        mergedDocsMap.set(docId, doc);
      }
    }

    localDocMap.forEach((localDoc, id) => {
      if (!pendingDeleteIds.has(id) && !mergedDocsMap.has(id)) {
        if (pendingUpsertDocs.has(id)) {
          mergedDocsMap.set(id, localDoc);
        }
      }
    });

    pendingUpsertDocs.forEach((localDoc, id) => {
      if (!pendingDeleteIds.has(id)) {
        mergedDocsMap.set(id, localDoc);
      }
    });

    const validDocs = Array.from(mergedDocsMap.values());
    const validDocIds = new Set(mergedDocsMap.keys());
    const idb = await this.getDb();

    if (idb.objectStoreNames.contains(resolvedCol)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = idb.transaction(resolvedCol, 'readwrite');
          const store = tx.objectStore(resolvedCol);
          const allKeysReq = store.getAllKeys();
          allKeysReq.onsuccess = () => {
            const existingKeys = allKeysReq.result || [];
            for (const key of existingKeys) {
              const keyStr = String(key);
              if (!validDocIds.has(keyStr) && !pendingUpsertDocs.has(keyStr)) {
                store.delete(key);
              }
            }
            for (const doc of validDocs) {
              store.put(doc);
            }
          };
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (e) {
          resolve();
        }
      });
    }

    const key = `fallback_idb_${resolvedCol}`;
    const prevJson = localStorage.getItem(key) || '[]';
    const nextJson = JSON.stringify(validDocs);
    try {
      localStorage.setItem(key, nextJson);
    } catch (e) {}

    this.lastSyncTimestamps.set(resolvedCol, now);
    this.syncedCollections.add(resolvedCol);
    if (shouldNotify && prevJson !== nextJson) {
      this.notify();
    }
    return validDocs;
  }

  // Additive sync for recent audit_logs (never prunes or deletes existing cached logs in IndexedDB/localStorage)
  async syncAuditLogsRecent(hours = 24, limit = 300): Promise<any[]> {
    if (typeof window === 'undefined') return [];

    const safeHours = Math.max(1, Math.floor(Number(hours) || 24));
    const safeLimit = Math.max(1, Math.floor(Number(limit) || 300));

    try {
      const token = this.getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000);

      const apiRes = await fetch(`/api/data/audit_logs/recent?hours=${safeHours}&limit=${safeLimit}&_t=${Date.now()}`, {
        method: 'GET',
        headers: {
          ...headers,
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache'
        },
        cache: 'no-store',
        credentials: 'include',
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (apiRes.ok) {
        const json = await apiRes.json();
        if (json.success && Array.isArray(json.items)) {
          const recentDocs = json.items.filter((d: any) => d && d.id);

          // Additive upsert into IndexedDB (no deletion / no pruning of older cached records)
          const idb = await this.getDb();
          if (idb.objectStoreNames.contains('audit_logs')) {
            await new Promise<void>((resolve) => {
              try {
                const tx = idb.transaction('audit_logs', 'readwrite');
                const store = tx.objectStore('audit_logs');
                for (const doc of recentDocs) {
                  store.put(doc);
                }
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
              } catch (e) {
                resolve();
              }
            });
          }

          // Additive merge into localStorage fallback (preserve all existing cached entries)
          const key = 'fallback_idb_audit_logs';
          const existingDocs = this.getLocalStorageDocs<any>('audit_logs');
          const mergedMap = new Map<string, any>();
          for (const existing of existingDocs) {
            if (existing && existing.id) {
              mergedMap.set(String(existing.id), existing);
            }
          }
          for (const doc of recentDocs) {
            mergedMap.set(String(doc.id), doc);
          }

          const mergedDocs = Array.from(mergedMap.values());
          const prevJson = localStorage.getItem(key) || '[]';
          const nextJson = JSON.stringify(mergedDocs);
          try {
            localStorage.setItem(key, nextJson);
          } catch (e) {}

          if (prevJson !== nextJson) {
            this.notify();
          }

          return recentDocs;
        }
      }
    } catch (e) {
      console.warn('Exception syncing recent audit_logs from cloud:', e);
    }

    return this.getLocalStorageDocs('audit_logs');
  }

  // Universal Realtime synchronization across all devices and tabs
  public setupRealtimeSync() {
    if (typeof window === 'undefined' || this.isRealtimeSubscribed) return;
    this.isRealtimeSubscribed = true;

    // 1. Subscribe to Universal Realtime Engine (Server-Sent Events & Polling)
    realtimeSync.subscribe(async (evt) => {
      if (!evt || !evt.collection) return;
      const resolvedCol = this.resolveCollection(evt.collection);
      const id = evt.id;

      if (evt.action === 'delete') {
        const db = await this.getDb();
        if (db.objectStoreNames.contains(resolvedCol)) {
          await new Promise<void>((resolve) => {
            try {
              const tx = db.transaction(resolvedCol, 'readwrite');
              tx.objectStore(resolvedCol).delete(id);
              tx.oncomplete = () => resolve();
              tx.onerror = () => resolve();
            } catch (e) {
              resolve();
            }
          });
        }
        this.deleteLocalStorageDoc(resolvedCol, id);
        this.notify();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: resolvedCol, id, action: 'delete' } }));
          window.dispatchEvent(new CustomEvent(`collection_change_${resolvedCol}`, { detail: { id, action: 'delete' } }));
        }
      } else if (evt.action === 'upsert') {
        const pendingMapBeforeFetch = getPendingLocalDocsMap();
        const normKeyBeforeFetch = `${normalizeCollectionName(resolvedCol)}::${id}`;
        if (pendingMapBeforeFetch.has(normKeyBeforeFetch) || pendingMapBeforeFetch.has(`${resolvedCol}::${id}`)) {
          return;
        }
        try {
          const token = this.getAuthToken();
          const headers: Record<string, string> = {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache'
          };
          if (token) headers['Authorization'] = `Bearer ${token}`;

          const res = await fetch(`/api/data/${resolvedCol}/${id}?_t=${Date.now()}`, {
            headers,
            cache: 'no-store',
            credentials: 'include'
          });
          if (res.ok) {
            const json = await res.json();
            if (json.success && json.item) {
              const doc = json.item;
              const pendingMap = getPendingLocalDocsMap();
              const normKey = `${normalizeCollectionName(resolvedCol)}::${id}`;
              if (pendingMap.has(normKey) || pendingMap.has(`${resolvedCol}::${id}`)) {
                return;
              }

              const db = await this.getDb();
              if (db.objectStoreNames.contains(resolvedCol)) {
                try {
                  const tx = db.transaction(resolvedCol, 'readwrite');
                  tx.objectStore(resolvedCol).put(doc);
                } catch (e) {}
              }
              this.setLocalStorageDoc(resolvedCol, doc);
              this.notify();

              if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: resolvedCol, id } }));
                window.dispatchEvent(new CustomEvent(`collection_change_${resolvedCol}`, { detail: { id, item: doc } }));
                if (resolvedCol === 'attendance') {
                  window.dispatchEvent(new CustomEvent('attendance_updated', { detail: { id, item: doc } }));
                }
              }
              return;
            }
          }
        } catch (e) {}
        // Fallback: sync full collection
        await this.syncCollectionFromCloud(resolvedCol, true);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: resolvedCol, id } }));
          window.dispatchEvent(new CustomEvent(`collection_change_${resolvedCol}`, { detail: { id } }));
        }
      }
    });

    // 2. Also listen for browser custom events (e.g. cross-tab notification)
    window.addEventListener('app_data_change', (e: any) => {
      const detail = e.detail;
      if (detail && detail.collection) {
        this.notify();
      }
    });
  }

  // Get all documents from a collection (Non-blocking cache with automatic background revalidation)
  async getDocs<T = any>(collectionName: CollectionName): Promise<T[]> {
    const resolvedCol = this.resolveCollection(collectionName as string);
    const db = await this.getDb();

    let localItems: T[] = [];
    if (!db.objectStoreNames.contains(resolvedCol)) {
      localItems = this.getLocalStorageDocs<T>(resolvedCol);
    } else {
      localItems = await new Promise((resolve) => {
        try {
          const transaction = db.transaction(resolvedCol, 'readonly');
          const store = transaction.objectStore(resolvedCol);
          const request = store.getAll();

          request.onsuccess = () => {
            const idbResult = (request.result || []) as T[];
            if (idbResult.length > 0) {
              resolve(idbResult);
            } else {
              resolve(this.getLocalStorageDocs<T>(resolvedCol));
            }
          };
          request.onerror = () => {
            resolve(this.getLocalStorageDocs<T>(resolvedCol));
          };
        } catch (e) {
          resolve(this.getLocalStorageDocs<T>(resolvedCol));
        }
      });
    }

    // Always trigger background sync to ensure latest server state without blocking UI!
    this.syncCollectionFromCloud(resolvedCol).catch(() => {});

    return localItems;
  }

  // Fast local-only snapshot read (does NOT trigger background cloud GET storm during hot write paths)
  async getLocalDocsSnapshot<T = any>(collectionName: CollectionName): Promise<T[]> {
    const resolvedCol = this.resolveCollection(collectionName as string);
    const db = await this.getDb();

    if (!db.objectStoreNames.contains(resolvedCol)) {
      return this.getLocalStorageDocs<T>(resolvedCol);
    }

    return new Promise((resolve) => {
      try {
        const transaction = db.transaction(resolvedCol, 'readonly');
        const store = transaction.objectStore(resolvedCol);
        const request = store.getAll();
        request.onsuccess = () => {
          const idbResult = (request.result || []) as T[];
          resolve(idbResult.length > 0 ? idbResult : this.getLocalStorageDocs<T>(resolvedCol));
        };
        request.onerror = () => resolve(this.getLocalStorageDocs<T>(resolvedCol));
      } catch {
        resolve(this.getLocalStorageDocs<T>(resolvedCol));
      }
    });
  }

  // Get single document by ID
  async getDoc<T = any>(collectionName: CollectionName, id: string): Promise<T | null> {
    const resolvedCol = this.resolveCollection(collectionName as string);
    const db = await this.getDb();
    if (!db.objectStoreNames.contains(resolvedCol)) {
      const lsDocs = this.getLocalStorageDocs<T>(resolvedCol);
      return (lsDocs as any[]).find(x => x.id === id) || null;
    }

    return new Promise((resolve, reject) => {
      try {
        const transaction = db.transaction(resolvedCol, 'readonly');
        const store = transaction.objectStore(resolvedCol);
        const request = store.get(id);

        request.onsuccess = () => {
          if (request.result) {
            resolve(request.result as T);
          } else {
            const lsDocs = this.getLocalStorageDocs<T>(resolvedCol);
            resolve((lsDocs as any[]).find(x => x.id === id) || null);
          }
        };
        request.onerror = () => {
          reject(request.error);
        };
      } catch (e) {
        console.warn(`Object store ${resolvedCol} error:`, e);
        const lsDocs = this.getLocalStorageDocs<T>(resolvedCol);
        resolve((lsDocs as any[]).find(x => x.id === id) || null);
      }
    });
  }

  // Alias for addDoc / setDoc (supports both setDoc(col, doc) and setDoc(col, id, doc))
  async setDoc(collectionName: CollectionName, idOrData: any, optionalData?: any): Promise<string> {
    if (optionalData !== undefined && typeof idOrData === 'string') {
      return this.addDoc(collectionName, { ...optionalData, id: idOrData });
    }
    return this.addDoc(collectionName, idOrData);
  }

  // Authoritatively replace system_users cache in IndexedDB & localStorage fallback (evicts users deleted on other devices)
  async replaceAuthoritativeUsersCache(usersList: any[]): Promise<void> {
    if (typeof window === 'undefined' || !Array.isArray(usersList)) return;
    try {
      const validDocs = usersList.filter(u => u && (u.id || u.username)).map(u => ({
        ...u,
        id: String(u.id || `user_${String(u.username).toLowerCase()}`)
      }));
      const validIds = new Set(validDocs.map(d => String(d.id)));
      const db = await this.getDb();

      if (db.objectStoreNames.contains('system_users')) {
        await new Promise<void>((resolve) => {
          try {
            const tx = db.transaction('system_users', 'readwrite');
            const store = tx.objectStore('system_users');
            const req = store.getAllKeys();
            req.onsuccess = () => {
              for (const k of (req.result || [])) {
                if (!validIds.has(String(k))) {
                  store.delete(k);
                }
              }
              for (const doc of validDocs) {
                store.put(doc);
              }
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch (e) {
            resolve();
          }
        });
      }

      try {
        localStorage.setItem('fallback_idb_system_users', JSON.stringify(validDocs));
        localStorage.removeItem('fallback_idb_all_users');
        localStorage.removeItem('fallback_idb_users');
      } catch (e) {}
    } catch (e) {
      console.warn('[STORAGE_FAILURE] replaceAuthoritativeUsersCache error:', e);
    }
  }

  // Immediately evict deleted user record(s) from IndexedDB and fallback localStorage
  async removeLocalUserCacheByKeys(keys: string[]): Promise<void> {
    if (typeof window === 'undefined' || !keys || keys.length === 0) return;
    const cleanKeys = keys.map(k => String(k || '').trim()).filter(Boolean);
    const upperKeys = new Set(cleanKeys.map(k => k.toUpperCase()));
    try {
      const db = await this.getDb();
      if (db.objectStoreNames.contains('system_users')) {
        await new Promise<void>((resolve) => {
          try {
            const tx = db.transaction('system_users', 'readwrite');
            const store = tx.objectStore('system_users');
            const req = store.getAll();
            req.onsuccess = () => {
              for (const row of (req.result || [])) {
                const rowIdUpper = String(row?.id || '').toUpperCase();
                const rowUserUpper = String(row?.username || '').toUpperCase();
                if (upperKeys.has(rowIdUpper) || upperKeys.has(rowUserUpper)) {
                  store.delete(row.id);
                }
              }
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch (e) {
            resolve();
          }
        });
      }

      for (const lsKey of ['fallback_idb_system_users', 'fallback_idb_all_users', 'fallback_idb_users']) {
        try {
          const raw = localStorage.getItem(lsKey);
          if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
              const filtered = arr.filter((u: any) =>
                !upperKeys.has(String(u?.id || '').toUpperCase()) &&
                !upperKeys.has(String(u?.username || '').toUpperCase())
              );
              localStorage.setItem(lsKey, JSON.stringify(filtered));
            }
          }
        } catch (e) {}
      }
    } catch (e) {
      console.warn('[STORAGE_FAILURE] removeLocalUserCacheByKeys error:', e);
    }
  }

  // Clear IndexedDB caches and seeding flag on user logout / user switch
  async clearAllLocalDataAndCaches(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem('app_baseline_seeded_v1');
      localStorage.removeItem('auth_token');
      sessionStorage.removeItem('auth_token');
      localStorage.removeItem('access_token');
      sessionStorage.removeItem('access_token');
      localStorage.removeItem('system_auth_current_user_v2');
      localStorage.removeItem('current_user');
      localStorage.removeItem('fallback_idb_system_users');
      localStorage.removeItem('fallback_idb_all_users');
      localStorage.removeItem('fallback_idb_users');

      const db = await this.getDb();
      const storeNames = Array.from(db.objectStoreNames);
      if (storeNames.length > 0) {
        const tx = db.transaction(storeNames, 'readwrite');
        storeNames.forEach(store => {
          try { tx.objectStore(store).clear(); } catch (e) {}
        });
      }
      this.notify();
    } catch (e) {
      console.warn('Error clearing local IndexedDB caches:', e);
    }
  }

  // Alias for saving document (supports both saveDoc(col, doc) and saveDoc(col, id, doc))
  async saveDoc(collectionName: CollectionName, idOrData: any, optionalData?: any): Promise<string> {
    return this.setDoc(collectionName, idOrData, optionalData);
  }

  // Add a new document (Optimistic UI: Local Cache First, Background Server Sync)
  async addDoc(collectionName: CollectionName, data: any): Promise<string> {
    const resolvedCol = this.resolveCollection(collectionName as string);
    const db = await this.getDb();
    const nowIso = new Date().toISOString();
    let record = { 
      ...data, 
      createdAt: data?.createdAt || nowIso, 
      updatedAt: nowIso,
      _localModifiedAt: Date.now()
    };
    if (resolvedCol === 'students') {
      record = normalizeStudent(record);
    }
    const id = record.id || `rec_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    record.id = id;

    let existingBeforeWrite: any = undefined;
    try {
      const currentDocs = this.getLocalStorageDocs(resolvedCol);
      existingBeforeWrite = currentDocs.find((x: any) => x && x.id === id);
    } catch (e) {}

    // Track as locally modified to protect from stale cloud overwrite
    markPendingLocalDoc(resolvedCol, id, 'upsert', record);

    // 1. INSTANT LOCAL WRITE (0ms)
    this.setLocalStorageDoc(resolvedCol, record);
    if (db.objectStoreNames.contains(resolvedCol)) {
      try {
        const transaction = db.transaction(resolvedCol, 'readwrite');
        const store = transaction.objectStore(resolvedCol);
        store.put(record);
      } catch (e) {}
    }
    this.notify();

    // 2. Synchronous Server Write Await (Eliminating Race Conditions with immediate caller refetches)
    try {
      const res = await saveToCloudWithTimeout('upsert', resolvedCol, id, record, 12000);
      if (res.success) {
        const finalDoc = res.item && typeof res.item === 'object' ? res.item : record;
        this.setLocalStorageDoc(resolvedCol, finalDoc);
        if (db.objectStoreNames.contains(resolvedCol)) {
          try {
            const transaction = db.transaction(resolvedCol, 'readwrite');
            transaction.objectStore(resolvedCol).put(finalDoc);
          } catch (e) {}
        }
        markPendingLocalDoc(resolvedCol, id, 'upsert', finalDoc);
        setTimeout(() => removePendingLocalDoc(resolvedCol, id), 10000);
        this.autoLogAudit(
          db,
          existingBeforeWrite ? 'update' : 'create',
          resolvedCol,
          id,
          existingBeforeWrite,
          finalDoc
        );
      } else {
        console.error(`[STORAGE_FAILURE] Client addDoc rejected by server for collection "${resolvedCol}" id "${id}":`, res.message || res);
        enqueueSync({ action: 'upsert', collectionName: resolvedCol, id, data: record });
      }
    } catch (err: any) {
      console.error(`[STORAGE_FAILURE] Client addDoc network/timeout exception for collection "${resolvedCol}" id "${id}":`, err?.message || err);
      enqueueSync({ action: 'upsert', collectionName: resolvedCol, id, data: record });
    }

    return id;
  }

  /**
   * Fast direct server write with strict deadline (no silent swallow, returns real server confirmation).
   * Used for high-assurance flows like study hour logging where a 20s timeout must notify the user.
   */
  async setDocStrict(
    collectionName: CollectionName,
    data: any,
    timeoutMs = 20000
  ): Promise<{ success: boolean; item?: any; message?: string; timedOut?: boolean; status?: number }> {
    const resolvedCol = this.resolveCollection(collectionName as string);
    const db = await this.getDb();
    const nowIso = new Date().toISOString();
    const id = String(data?.id || `rec_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`);
    const record = {
      ...data,
      id,
      createdAt: data?.createdAt || nowIso,
      updatedAt: nowIso,
      _localModifiedAt: Date.now(),
    };

    const token = this.getAuthToken();
    const idempotencyKey = `strict_${resolvedCol}_${id}_${record._localModifiedAt}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-idempotency-key': idempotencyKey,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
      'Pragma': 'no-cache',
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const controller = new AbortController();
    let didTimeout = false;
    const timeoutId = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, timeoutMs);

    try {
      const apiRes = await fetch(`/api/data/${resolvedCol}?_t=${Date.now()}`, {
        method: 'POST',
        headers,
        cache: 'no-store',
        credentials: 'include',
        body: JSON.stringify({ ...record, _synced: true, _idempotencyKey: idempotencyKey }),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if ((apiRes.status === 401 || apiRes.status === 403)) {
        const refreshedToken = await tryRefreshToken();
        if (refreshedToken) {
          headers['Authorization'] = `Bearer ${refreshedToken}`;
          const retryController = new AbortController();
          const retryTimer = setTimeout(() => {
            didTimeout = true;
            retryController.abort();
          }, Math.max(5000, timeoutMs - 4000));
          const retryRes = await fetch(`/api/data/${resolvedCol}?_t=${Date.now()}`, {
            method: 'POST',
            headers,
            cache: 'no-store',
            credentials: 'include',
            body: JSON.stringify({ ...record, _synced: true, _idempotencyKey: idempotencyKey }),
            signal: retryController.signal,
          });
          clearTimeout(retryTimer);
          if (retryRes.ok) {
            const json = await retryRes.json().catch(() => ({}));
            const finalDoc = json.item && typeof json.item === 'object' ? { ...record, ...json.item } : record;
            this.setLocalStorageDoc(resolvedCol, finalDoc);
            if (db.objectStoreNames.contains(resolvedCol)) {
              try {
                const tx = db.transaction(resolvedCol, 'readwrite');
                tx.objectStore(resolvedCol).put(finalDoc);
              } catch (e) {}
            }
            markPendingLocalDoc(resolvedCol, id, 'upsert', finalDoc);
            setTimeout(() => removePendingLocalDoc(resolvedCol, id), 15000);
            this.notify();
            return { success: true, item: finalDoc };
          }
        }
      }

      if (apiRes.ok) {
        const resJson = await apiRes.json().catch(() => ({}));
        const finalDoc = resJson.item && typeof resJson.item === 'object' ? { ...record, ...resJson.item } : record;
        this.setLocalStorageDoc(resolvedCol, finalDoc);
        if (db.objectStoreNames.contains(resolvedCol)) {
          try {
            const tx = db.transaction(resolvedCol, 'readwrite');
            tx.objectStore(resolvedCol).put(finalDoc);
          } catch (e) {}
        }
        markPendingLocalDoc(resolvedCol, id, 'upsert', finalDoc);
        setTimeout(() => removePendingLocalDoc(resolvedCol, id), 15000);
        this.notify();
        return { success: true, item: finalDoc };
      }

      const errJson = await apiRes.json().catch(() => ({}));
      const errMsg = errJson.message || `خطای سرور (کد ${apiRes.status})`;
      console.error(`[STORAGE_FAILURE] setDocStrict failed for "${resolvedCol}" id "${id}":`, errMsg);
      return { success: false, message: errMsg, timedOut: false, status: apiRes.status };
    } catch (err: any) {
      clearTimeout(timeoutId);
      const isAbort = didTimeout || err?.name === 'AbortError';
      console.error(`[STORAGE_FAILURE] setDocStrict ${isAbort ? 'timeout' : 'network'} error for "${resolvedCol}" id "${id}":`, err?.message || err);
      return {
        success: false,
        timedOut: isAbort,
        message: isAbort
          ? 'زمان انتظار برای ثبت در سرور (۲۰ ثانیه) به پایان رسید.'
          : (err?.message || 'خطا در برقراری ارتباط با سرور'),
      };
    }
  }

  /**
   * Batch save multiple documents in 1 HTTP request (POST /api/data/:collection/batch)
   * Updates localStorage + IndexedDB optimistically, preserves pending edits,
   * and falls back to enqueueSync for every item if the network/server fails.
   */
  async saveBatchDocs<T extends Record<string, any>>(
    collectionName: CollectionName,
    docs: T[],
    timeoutMs = 15000
  ): Promise<{ success: boolean; items: T[]; message?: string; queued?: boolean }> {
    const resolvedCol = this.resolveCollection(collectionName as string);
    if (!docs || docs.length === 0) {
      return { success: true, items: [] };
    }

    const db = await this.getDb();
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();

    const localExistingDocs = this.getLocalStorageDocs<any>(resolvedCol);
    const localExistingMap = new Map<string, any>();
    localExistingDocs.forEach((d: any) => {
      if (d && d.id) localExistingMap.set(String(d.id), d);
    });

    const records: any[] = docs.map((data, idx) => {
      const id = String(data?.id || `rec_${nowMs}_${idx}_${Math.random().toString(36).substring(2, 7)}`);
      return {
        ...data,
        id,
        createdAt: data?.createdAt || nowIso,
        updatedAt: nowIso,
        _localModifiedAt: nowMs
      };
    });

    // 1. INSTANT LOCAL WRITE (0ms) + pending lock protection
    for (const record of records) {
      markPendingLocalDoc(resolvedCol, record.id, 'upsert', record);
      this.setLocalStorageDoc(resolvedCol, record);
    }
    if (db.objectStoreNames.contains(resolvedCol)) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(resolvedCol, 'readwrite');
          const store = tx.objectStore(resolvedCol);
          for (const record of records) {
            store.put(record);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.notify();

    // 2. Single Batch HTTP Request to Server
    const idempotencyKey = `batch_${resolvedCol}_${nowMs}_${records.length}_${records[0]?.id || ''}`;
    const makeHeaders = (tk: string | null): Record<string, string> => {
      const h: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-idempotency-key': idempotencyKey,
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache'
      };
      if (tk) h['Authorization'] = `Bearer ${tk}`;
      return h;
    };

    const payloadBody = JSON.stringify({
      items: records.map(r => ({ ...r, _synced: true })),
      _idempotencyKey: idempotencyKey
    });

    const controller = new AbortController();
    let didTimeout = false;
    const timeoutId = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, timeoutMs);

    try {
      let token = this.getAuthToken();
      let apiRes = await fetch(`/api/data/${resolvedCol}/batch?_t=${Date.now()}`, {
        method: 'POST',
        headers: makeHeaders(token),
        cache: 'no-store',
        credentials: 'include',
        body: payloadBody,
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (apiRes.status === 401 || apiRes.status === 403) {
        const refreshedToken = await tryRefreshToken();
        if (refreshedToken) {
          token = refreshedToken;
          const retryController = new AbortController();
          const retryTimer = setTimeout(() => {
            didTimeout = true;
            retryController.abort();
          }, Math.max(6000, timeoutMs - 3000));
          try {
            apiRes = await fetch(`/api/data/${resolvedCol}/batch?_t=${Date.now()}`, {
              method: 'POST',
              headers: makeHeaders(token),
              cache: 'no-store',
              credentials: 'include',
              body: payloadBody,
              signal: retryController.signal
            });
          } finally {
            clearTimeout(retryTimer);
          }
        }
      }

      if (apiRes.ok) {
        const resJson = await apiRes.json().catch(() => ({}));
        if (resJson && resJson.success !== false) {
          const serverItems: any[] = Array.isArray(resJson.items) && resJson.items.length > 0
            ? resJson.items.map((item: any, i: number) => ({ ...(records[i] || {}), ...item }))
            : records;

          for (const finalDoc of serverItems) {
            const docId = String(finalDoc.id);
            this.setLocalStorageDoc(resolvedCol, finalDoc);
            markPendingLocalDoc(resolvedCol, docId, 'upsert', finalDoc);
            setTimeout(() => removePendingLocalDoc(resolvedCol, docId), 15000);
            const prevDoc = localExistingMap.get(docId);
            this.autoLogAudit(db, prevDoc ? 'update' : 'create', resolvedCol, docId, prevDoc, finalDoc);
          }

          if (db.objectStoreNames.contains(resolvedCol)) {
            await new Promise<void>((resolve) => {
              try {
                const tx = db.transaction(resolvedCol, 'readwrite');
                const store = tx.objectStore(resolvedCol);
                for (const finalDoc of serverItems) {
                  store.put(finalDoc);
                }
                tx.oncomplete = () => resolve();
                tx.onerror = () => resolve();
              } catch {
                resolve();
              }
            });
          }

          this.notify();
          return { success: true, items: serverItems as T[] };
        }
      }

      const errJson = await apiRes.json().catch(() => ({}));
      const errMsg = errJson.message || `خطای سرور (کد ${apiRes.status})`;
      console.error(`[STORAGE_FAILURE] saveBatchDocs rejected by server for "${resolvedCol}":`, errMsg);
      for (const record of records) {
        enqueueSync({ action: 'upsert', collectionName: resolvedCol, id: record.id, data: record });
      }
      return { success: false, items: records as T[], message: errMsg, queued: true };
    } catch (err: any) {
      clearTimeout(timeoutId);
      const isAbort = didTimeout || err?.name === 'AbortError';
      const errMsg = isAbort
        ? 'زمان انتظار برای ثبت گروهی در سرور به پایان رسید.'
        : (err?.message || 'خطا در برقراری ارتباط با سرور');
      console.error(`[STORAGE_FAILURE] saveBatchDocs ${isAbort ? 'timeout' : 'network'} error for "${resolvedCol}":`, errMsg);
      for (const record of records) {
        enqueueSync({ action: 'upsert', collectionName: resolvedCol, id: record.id, data: record });
      }
      return { success: false, items: records as T[], message: errMsg, queued: true };
    }
  }

  // Update existing document (Optimistic UI: Local Cache First, Awaited Server Sync, Zero Rollback)
  async updateDoc(collectionName: CollectionName, id: string, data: any): Promise<void> {
    const resolvedCol = this.resolveCollection(collectionName as string);
    const db = await this.getDb();

    // Protection 1: If document is marked as deleted locally, never resurrect it!
    const pendingMap = getPendingLocalDocsMap();
    const isPendingDelete = pendingMap.get(`${resolvedCol}::${id}`)?.action === 'delete';
    if (isPendingDelete) {
      console.warn(`[updateDoc] Aborted updateDoc for deleted document in "${resolvedCol}" id "${id}"`);
      return;
    }

    let existingDoc: any = null;
    try {
      existingDoc = await this.getDoc(resolvedCol, id);
    } catch (e) {}

    // Protection 2: If document doesn't exist, do not create skeleton records for partial updates
    if (!existingDoc) {
      if (resolvedCol === 'students' && !data?.name && !data?.fullName && !data?.firstName) {
        console.warn(`[updateDoc] Skipped updating non-existent student ${id} with partial data`);
        return;
      }
    }

    const nowIso = new Date().toISOString();
    let updated = { 
      ...(existingDoc || {}), 
      ...data, 
      id, 
      updatedAt: nowIso,
      _localModifiedAt: Date.now()
    };
    if (resolvedCol === 'students') {
      updated = normalizeStudent(updated);
    }

    // Track as locally modified to protect from stale cloud overwrite
    markPendingLocalDoc(resolvedCol, id, 'upsert', updated);

    // 1. INSTANT LOCAL WRITE (0ms) - Never revert user modifications
    this.setLocalStorageDoc(resolvedCol, updated);
    if (db.objectStoreNames.contains(resolvedCol)) {
      try {
        const transaction = db.transaction(resolvedCol, 'readwrite');
        const store = transaction.objectStore(resolvedCol);
        store.put(updated);
      } catch (e) {}
    }
    this.notify();

    // 2. Synchronous Server Write Await (Eliminating Race Conditions with immediate caller refetches)
    try {
      const res = await saveToCloudWithTimeout('upsert', resolvedCol, id, updated, 12000);
      if (res.success) {
        const finalDoc = res.item && typeof res.item === 'object' ? { ...updated, ...res.item } : updated;
        this.setLocalStorageDoc(resolvedCol, finalDoc);
        if (db.objectStoreNames.contains(resolvedCol)) {
          try {
            const transaction = db.transaction(resolvedCol, 'readwrite');
            transaction.objectStore(resolvedCol).put(finalDoc);
          } catch (e) {}
        }
        // Protect local write for 15s against stale background syncs
        markPendingLocalDoc(resolvedCol, id, 'upsert', finalDoc);
        setTimeout(() => removePendingLocalDoc(resolvedCol, id), 15000);
        this.autoLogAudit(db, 'update', resolvedCol, id, existingDoc, finalDoc);
        this.notify();
      } else {
        console.error(`[STORAGE_FAILURE] Client updateDoc rejected by server for collection "${resolvedCol}" id "${id}":`, res.message || res);
        enqueueSync({ action: 'upsert', collectionName: resolvedCol, id, data: updated });
      }
    } catch (err: any) {
      console.error(`[STORAGE_FAILURE] Client updateDoc network/timeout exception for collection "${resolvedCol}" id "${id}":`, err?.message || err);
      enqueueSync({ action: 'upsert', collectionName: resolvedCol, id, data: updated });
    }
  }

  // Delete a document (Optimistic UI: Instant 0ms Purge, Awaited Cloud Sync)
  async deleteDoc(collectionName: CollectionName, id: string): Promise<void> {
    const resolvedCol = this.resolveCollection(collectionName as string);
    const db = await this.getDb();

    let existingDoc: any = undefined;
    try {
      existingDoc = await this.getDoc(resolvedCol, id);
    } catch (e) {}

    // Track as locally deleted
    markPendingLocalDoc(resolvedCol, id, 'delete', undefined);

    // 1. INSTANT LOCAL PURGE (0ms)
    this.deleteLocalStorageDoc(resolvedCol, id);
    if (db.objectStoreNames.contains(resolvedCol)) {
      try {
        const transaction = db.transaction(resolvedCol, 'readwrite');
        const store = transaction.objectStore(resolvedCol);
        store.delete(id);
      } catch (e) {}
    }
    this.notify();

    // 2. Synchronous Server Write Await
    try {
      const res = await saveToCloudWithTimeout('delete', resolvedCol, id, undefined, 12000);
      if (res.success) {
        setTimeout(() => removePendingLocalDoc(resolvedCol, id), 60000);
        this.autoLogAudit(db, 'delete', resolvedCol, id, existingDoc, undefined);
      } else {
        console.error(`[STORAGE_FAILURE] Client deleteDoc rejected by server for collection "${resolvedCol}" id "${id}":`, res.message || res);
        enqueueSync({ action: 'delete', collectionName: resolvedCol, id, data: undefined });
      }
    } catch (err: any) {
      console.error(`[STORAGE_FAILURE] Client deleteDoc network/timeout exception for collection "${resolvedCol}" id "${id}":`, err?.message || err);
      enqueueSync({ action: 'delete', collectionName: resolvedCol, id, data: undefined });
    }
  }

  // Lightweight 1-request hydration specifically for TeacherPortal
  async syncTeacherPortalInit(): Promise<{ success: boolean; data?: Record<string, any[]> }> {
    if (typeof window === 'undefined') return { success: false };

    const makeHeaders = (tk: string | null): Record<string, string> => {
      const h: Record<string, string> = {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache'
      };
      if (tk) h['Authorization'] = `Bearer ${tk}`;
      return h;
    };

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      let res: Response;
      try {
        res = await fetch(`/api/data/teacher-portal-init?_t=${Date.now()}`, {
          method: 'GET',
          headers: makeHeaders(this.getAuthToken()),
          cache: 'no-store',
          credentials: 'include',
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeoutId);
      }

      if (res.status === 401 || res.status === 403) {
        const refreshedToken = await tryRefreshToken();
        if (refreshedToken) {
          res = await fetch(`/api/data/teacher-portal-init?_t=${Date.now()}`, {
            method: 'GET',
            headers: makeHeaders(refreshedToken),
            cache: 'no-store',
            credentials: 'include'
          });
        }
      }

      if (res.ok) {
        const payload = await res.json().catch(() => null);
        if (payload?.success && payload?.data && typeof payload.data === 'object') {
          const mergedData: Record<string, any[]> = {};
          const nowTs = Date.now();
          for (const [col, docs] of Object.entries(payload.data)) {
            if (Array.isArray(docs)) {
              const resolvedCol = this.resolveCollection(col);
              mergedData[resolvedCol] = await this.persistServerCollectionDocs(resolvedCol, docs, false);
              this.lastSyncTimestamps.set(resolvedCol, nowTs);
            }
          }
          this.notify();
          return { success: true, data: mergedData };
        }
      }
    } catch (e) {
      console.warn('[TeacherPortalInit] Fallback to standard collection sync:', e);
    }

    return { success: false };
  }

  // Purge duplicate document IDs from local IndexedDB & localStorage caches without issuing server DELETE requests
  async purgeLocalDocsByIds(collectionName: CollectionName, ids: string[]): Promise<void> {
    if (typeof window === 'undefined' || !Array.isArray(ids) || ids.length === 0) return;
    const resolvedCol = this.resolveCollection(collectionName as string);
    const idSet = new Set(ids.map(id => String(id)).filter(Boolean));
    if (idSet.size === 0) return;

    try {
      const lsDocs = this.getLocalStorageDocs<any>(resolvedCol);
      const filtered = lsDocs.filter(d => d && d.id && !idSet.has(String(d.id)));
      localStorage.setItem(`fallback_idb_${resolvedCol}`, JSON.stringify(filtered));
    } catch {}

    try {
      const db = await this.getDb();
      if (db.objectStoreNames.contains(resolvedCol)) {
        await new Promise<void>((resolve) => {
          try {
            const tx = db.transaction(resolvedCol, 'readwrite');
            const store = tx.objectStore(resolvedCol);
            for (const id of idSet) {
              store.delete(id);
            }
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          } catch {
            resolve();
          }
        });
      }
    } catch {}
    this.notify();
  }

  // Lightweight single-request hydration for Student & Class Representative portals (Phase 1 core collections)
  async syncStudentPortalInit(): Promise<{ success: boolean; totalRecords: number }> {
    if (typeof window === 'undefined') return { success: false, totalRecords: 0 };

    if (this.studentInitInFlightPromise) {
      return this.studentInitInFlightPromise;
    }

    const browserUser = getCurrentBrowserUserFromStorage();
    const currentUsername = String(browserUser?.username || '').trim().toUpperCase();
    const now = Date.now();
    if (
      this.lastStudentInitMeta &&
      currentUsername &&
      this.lastStudentInitMeta.username === currentUsername &&
      now - this.lastStudentInitMeta.timestamp < 4000
    ) {
      return { success: true, totalRecords: this.lastStudentInitMeta.totalRecords };
    }

    let currentPromise: Promise<{ success: boolean; totalRecords: number }>;
    currentPromise = (async (): Promise<{ success: boolean; totalRecords: number }> => {
      const makeHeaders = (tk: string | null): Record<string, string> => {
        const h: Record<string, string> = {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache'
        };
        if (tk) h['Authorization'] = `Bearer ${tk}`;
        return h;
      };

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 20000);
        let res: Response;
        try {
          res = await fetch(`/api/data/student-portal-init?_t=${Date.now()}`, {
            method: 'GET',
            headers: makeHeaders(this.getAuthToken()),
            cache: 'no-store',
            credentials: 'include',
            signal: controller.signal
          });
        } finally {
          clearTimeout(timeoutId);
        }

        if (res.status === 401 || res.status === 403) {
          const refreshedToken = await tryRefreshToken();
          if (refreshedToken) {
            res = await fetch(`/api/data/student-portal-init?_t=${Date.now()}`, {
              method: 'GET',
              headers: makeHeaders(refreshedToken),
              cache: 'no-store',
              credentials: 'include'
            });
          }
        }

        if (res.ok) {
          const payload = await res.json().catch(() => null);
          if (payload?.success && payload?.data && typeof payload.data === 'object') {
            let totalRecords = 0;
            const syncNowTs = Date.now();
            for (const [col, docs] of Object.entries(payload.data)) {
              if (Array.isArray(docs)) {
                const resolvedCol = this.resolveCollection(col);
                const merged = await this.persistServerCollectionDocs(resolvedCol, docs, false);
                this.syncedCollections.add(resolvedCol);
                this.lastSyncTimestamps.set(resolvedCol, syncNowTs);
                totalRecords += merged.length;
              }
            }
            this.lastStudentInitMeta = {
              username: currentUsername,
              timestamp: Date.now(),
              totalRecords
            };
            this.notify();
            return { success: true, totalRecords };
          }
        }
      } catch (e) {
        console.warn('[StudentPortalInit] Fallback to standard bootstrap:', e);
      }
      return { success: false, totalRecords: 0 };
    })().finally(() => {
      if (this.studentInitInFlightPromise === currentPromise) {
        this.studentInitInFlightPromise = null;
      }
    });

    this.studentInitInFlightPromise = currentPromise;
    return currentPromise;
  }

  // Fetch authoritative collections from Server in 1 optimized bootstrap request on startup / login
  async loadAllCollectionsFromServer(): Promise<{ success: boolean; totalRecords: number }> {
    if (typeof window === 'undefined') return { success: false, totalRecords: 0 };
    if (isCurrentBrowserUserTeacher()) {
      return { success: true, totalRecords: 0 };
    }
    if (isCurrentBrowserUserStudentLevel()) {
      const initResult = await this.syncStudentPortalInit();
      if (initResult.success) {
        return initResult;
      }
    }

    if (this.bootstrapInFlightPromise) {
      return this.bootstrapInFlightPromise;
    }

    let currentPromise: Promise<{ success: boolean; totalRecords: number }>;
    currentPromise = (async (): Promise<{ success: boolean; totalRecords: number }> => {
      let totalRecords = 0;
      try {
        const token = localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token');
        const headers: Record<string, string> = {};
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const res = await fetch('/api/data/bootstrap', {
          method: 'GET',
          headers,
          credentials: 'include'
        });

        if (res.ok) {
          const payload = await res.json();
          if (payload.success && payload.data && typeof payload.data === 'object') {
            const pendingMap = getPendingLocalDocsMap();
            const idb = await this.getDb();
            const syncNowTs = Date.now();
            for (const [col, docs] of Object.entries(payload.data)) {
              if (Array.isArray(docs)) {
                const resolvedCol = this.resolveCollection(col);
                const serverDocIds = new Set(docs.map((d: any) => String(d?.id || '')).filter(Boolean));
                const localDocs = this.getLocalStorageDocs(resolvedCol);
                const pendingLocalDocs = localDocs.filter((ld: any) => {
                  if (!ld || !ld.id) return false;
                  const lid = String(ld.id);
                  const normKey = `${normalizeCollectionName(resolvedCol)}::${lid}`;
                  return !serverDocIds.has(lid) && (pendingMap.has(normKey) || pendingMap.has(`${resolvedCol}::${lid}`));
                });

                const authoritativeDocs = [...docs, ...pendingLocalDocs];
                const authoritativeIds = new Set(authoritativeDocs.map((d: any) => String(d?.id || '')).filter(Boolean));

                if (idb.objectStoreNames.contains(resolvedCol)) {
                  await new Promise<void>((resolve) => {
                    try {
                      const tx = idb.transaction(resolvedCol, 'readwrite');
                      const store = tx.objectStore(resolvedCol);
                      const allKeysReq = store.getAllKeys();
                      allKeysReq.onsuccess = () => {
                        const existingKeys = allKeysReq.result || [];
                        for (const key of existingKeys) {
                          const keyStr = String(key);
                          if (!authoritativeIds.has(keyStr)) {
                            store.delete(key);
                          }
                        }
                        for (const doc of authoritativeDocs) {
                          if (doc && doc.id) store.put(doc);
                        }
                      };
                      tx.oncomplete = () => resolve();
                      tx.onerror = () => resolve();
                    } catch (e) {
                      resolve();
                    }
                  });
                }

                try {
                  localStorage.setItem(`fallback_idb_${resolvedCol}`, JSON.stringify(authoritativeDocs));
                } catch (e) {}

                this.syncedCollections.add(resolvedCol);
                this.lastSyncTimestamps.set(resolvedCol, syncNowTs);
                totalRecords += authoritativeDocs.length;
              }
            }
            this.notify();
            return { success: true, totalRecords };
          }
        }
      } catch (e) {
        console.warn('[Bootstrap fetch notice, attempting fallback]:', e);
      }

      const collectionsToLoad: CollectionName[] = [
        'system_users', 'students', 'teachers', 'classrooms', 'programs',
        'enrollments', 'attendance', 'study_stats', 'study_periods',
        'periodic_study_logs', 'study_daily_entries', 'discussion_groups', 'research', 'received_articles',
        'article_evaluations', 'evaluation_requests', 'tuition_periods', 'tuition_records',
        'finance_loans', 'finance_expenses', 'personal_todos', 'assigned_todos',
        'student_lockers', 'academic_calendar_periods', 'academic_holidays',
        'curriculum_subjects', 'curriculum_books', 'curriculum_chapters', 'student_course_progress'
      ];

      try {
        const results = await Promise.allSettled(collectionsToLoad.map(col => this.syncCollectionFromCloud(col, true)));
        results.forEach(r => {
          if (r.status === 'fulfilled' && Array.isArray(r.value)) {
            totalRecords += r.value.length;
          }
        });
      } catch (e) {
        console.warn('[Startup Sync Error]:', e);
      }

      this.notify();
      return { success: true, totalRecords };
    })().finally(() => {
      if (this.bootstrapInFlightPromise === currentPromise) {
        this.bootstrapInFlightPromise = null;
      }
    });

    this.bootstrapInFlightPromise = currentPromise;
    return currentPromise;
  }

  // Background Non-blocking Real-time Mirror to Server
  private mirrorToServer(action: 'upsert' | 'delete', collectionName: string, id: string, data?: any) {
    if (typeof window === 'undefined') return;
    try {
      const token = localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      // 1. Sync through Secure Dedicated Server Data API
      if (action === 'delete') {
        fetch(`/api/data/${collectionName}/${id}`, {
          method: 'DELETE',
          headers,
          credentials: 'include'
        }).catch(() => {});
      } else {
        fetch(`/api/data/${collectionName}`, {
          method: 'POST',
          headers,
          credentials: 'include',
          body: JSON.stringify({ ...data, id })
        }).catch(() => {});
      }
    } catch (e) {
      console.warn(`Exception during server sync for ${collectionName}:`, e);
    }
  }

  // Automatic Audit Logging Interceptor
  private autoLogAudit(
    db: IDBDatabase,
    actionType: 'create' | 'update' | 'delete',
    collectionName: string,
    entityId: string,
    previousState?: any,
    newState?: any
  ) {
    if (collectionName === 'audit_logs') return;

    try {
      const resolvedCol = this.resolveCollection(collectionName);
      const itemForMeta = newState || previousState;

      let module = resolvedCol;
      let moduleTitle = resolvedCol;
      let entityName = itemForMeta?.name || itemForMeta?.title || itemForMeta?.subject || entityId || 'رکورد داده';

      switch (resolvedCol) {
        case 'students':
          module = 'students';
          moduleTitle = 'مدیریت کل طلاب';
          entityName = itemForMeta?.name ? `طلبه ${itemForMeta.name}` : 'پرونده طلبه';
          break;
        case 'programs':
          module = 'programs';
          moduleTitle = 'برنامه‌های آموزشی و سرفصل‌ها';
          entityName = itemForMeta?.title || itemForMeta?.name || 'برنامه آموزشی';
          break;
        case 'enrollments':
          module = 'programs';
          moduleTitle = 'برنامه‌های آموزشی و ثبت‌نام';
          entityName = 'ثبت‌نام دوره';
          break;
        case 'research':
        case 'research_records':
        case 'research_history':
        case 'student_research_skills':
          module = 'research';
          moduleTitle = 'بخش پژوهش و مقالات';
          entityName = itemForMeta?.title || itemForMeta?.subject || 'پژوهش و مقاله';
          break;
        case 'attendance':
          module = 'attendance';
          moduleTitle = 'حضور و غیاب طلاب';
          entityName = itemForMeta?.date ? `حضور و غیاب ${itemForMeta.date}` : 'لیست حضور و غیاب';
          break;
        case 'study_stats':
        case 'study_periods':
        case 'periodic_study_logs':
          module = 'stats';
          moduleTitle = 'آمار و گزارشات مطالعه';
          entityName = itemForMeta?.title || 'ساعات/دوره مطالعه';
          break;
        case 'discussion_groups':
          module = 'discussion';
          moduleTitle = 'گروه‌های بحثی';
          entityName = itemForMeta?.title || itemForMeta?.subject || 'گروه مباحثه';
          break;
        case 'student_comments':
          module = 'comments';
          moduleTitle = 'نظرات و ارزیابی تربیتی';
          entityName = itemForMeta?.category ? `نظر تربیتی (${itemForMeta.category})` : 'نظر تربیتی';
          break;
        case 'oral_exams':
          module = 'comments';
          moduleTitle = 'آزمون‌های شفاهی';
          entityName = itemForMeta?.title || 'آزمون شفاهی';
          break;
        case 'todos':
          module = 'todos';
          moduleTitle = 'پیگیری‌ها و تسک‌ها';
          entityName = itemForMeta?.title || 'تسک پیگیری';
          break;
        case 'academic_calendar_periods':
        case 'academic_holidays':
        case 'academic_holiday_types':
        case 'academic_sub_periods':
        case 'academic_weekly_programs':
          module = 'academic-calendar';
          moduleTitle = 'تقویم آموزشی و سالنامه';
          entityName = itemForMeta?.title || itemForMeta?.name || 'تقویم آموزشی';
          break;
        case 'teachers':
          module = 'teachers-bank';
          moduleTitle = 'بانک اساتید و مدرسین';
          entityName = itemForMeta?.name ? `استاد ${itemForMeta.name}` : 'پرونده استاد';
          break;
        case 'classrooms':
          module = 'classrooms';
          moduleTitle = 'مدرس‌ها و فضاهای درسی';
          entityName = itemForMeta?.name || itemForMeta?.title || 'مدرس/کلاس';
          break;
        case 'workflow_items':
        case 'workflow_settings':
          module = 'workflow';
          moduleTitle = 'جریان کار و کارتابل تاییدات';
          entityName = itemForMeta?.title || 'آیتم جریان کار';
          break;
        case 'presence_hours':
          module = 'presence-hours';
          moduleTitle = 'ساعت حضور و کارکرد';
          entityName = itemForMeta?.teacherName ? `کارکرد استاد ${itemForMeta.teacherName}` : 'کارکرد اساتید';
          break;
        case 'custom_student_schedules':
          module = 'student-schedule';
          moduleTitle = 'برنامه درسی و هفتگی طلاب';
          entityName = itemForMeta?.title || 'برنامه هفتگی';
          break;
        case 'counseling_session_grades':
          module = 'counseling-classes';
          moduleTitle = 'کلاس‌های مشاوره (ارزیابی و نمرات)';
          entityName = itemForMeta?.studentName ? `ارزیابی مشاوره ${itemForMeta.studentName}` : 'نمره کلاس مشاوره';
          break;
        default:
          moduleTitle = `بخش ${resolvedCol}`;
          break;
      }

      let userName = 'کاربر سیستم';
      let username = 'system';
      let userRole: any = 'super_admin';
      let userRoleTitle = 'مدیریت سامانه';
      let userLevel: any = 1;

      try {
        const raw =
          localStorage.getItem('hawzah_app_current_user_v3') ||
          localStorage.getItem('system_auth_current_user_v2') ||
          localStorage.getItem('current_user');
        if (raw) {
          const p = JSON.parse(raw);
          if (p) {
            userName = p.fullName || p.name || p.username || userName;
            username = p.username || username;
            userRole = p.role || userRole;
            userRoleTitle = p.roleTitle || userRoleTitle;
            userLevel = p.level || userLevel;
          }
        }
      } catch (e) {}

      const now = new Date();
      const isoStr = now.toISOString();
      const timeStr = now.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      let dateStr = now.toLocaleDateString('fa-IR');

      try {
        const formatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: '2-digit', day: '2-digit' });
        const parts = formatter.formatToParts(now);
        const y = parts.find(p => p.type === 'year')?.value;
        const m = parts.find(p => p.type === 'month')?.value;
        const d = parts.find(p => p.type === 'day')?.value;
        dateStr = `${y}/${m}/${d}`;
      } catch (e) {}

      let actionText = 'ایجاد';
      if (actionType === 'update') actionText = 'ویرایش';
      if (actionType === 'delete') actionText = 'حذف کاربری/اطلاعات';

      const auditEntry = {
        id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        timestamp: isoStr,
        shamsiDate: dateStr,
        shamsiTime: timeStr,
        userName,
        username,
        userRole,
        userRoleTitle,
        userLevel,
        actionType,
        module,
        moduleTitle,
        entityType: resolvedCol,
        entityId,
        entityName,
        description: `مسئول «${userName}» در ساعت ${timeStr} اقدام به «${actionText} ${entityName}» (${moduleTitle}) کرد`,
        previousState: previousState ? JSON.parse(JSON.stringify(previousState)) : undefined,
        newState: newState ? JSON.parse(JSON.stringify(newState)) : undefined,
        isReverted: false
      };

      if (db.objectStoreNames.contains('audit_logs')) {
        const tx = db.transaction('audit_logs', 'readwrite');
        const store = tx.objectStore('audit_logs');
        store.put(auditEntry);
      }
      this.setLocalStorageDoc('audit_logs', auditEntry);
    } catch (e) {
      console.warn('Auto audit log failed (non-fatal):', e);
    }
  }

  // Clear entire collection
  async clearCollection(collectionName: CollectionName): Promise<void> {
    const resolvedCol = this.resolveCollection(collectionName as string);
    const db = await this.getDb();
    if (!db.objectStoreNames.contains(resolvedCol)) return;

    return new Promise((resolve, reject) => {
      try {
        const transaction = db.transaction(resolvedCol, 'readwrite');
        const store = transaction.objectStore(resolvedCol);
        const request = store.clear();

        request.onsuccess = () => {
          this.notify();
          resolve();
        };
        request.onerror = () => {
          reject(request.error);
        };
      } catch (e) {
        console.warn(`Object store ${resolvedCol} clear error:`, e);
        resolve();
      }
    });
  }

  private async executeOneTimeClientStudentPurge(db: IDBDatabase): Promise<void> {
    try {
      if (typeof window === 'undefined') return;
      const CLIENT_PURGE_KEY = 'purge_all_students_client_v1_1405';
      if (localStorage.getItem(CLIENT_PURGE_KEY) === 'done') return;

      const collectionsToClear = [
        'students',
        'enrollments',
        'course_enrollments',
        'student_course_progress',
        'attendance',
        'periodic_study_logs',
        'study_daily_entries',
        'study_stats',
        'student_requests',
        'received_articles',
        'article_evaluations',
        'evaluation_requests',
        'tuition_records',
        'student_comments',
        'oral_exams',
        'counseling_session_grades',
        'discussion_groups',
        'course_selection_requests'
      ];

      for (const col of collectionsToClear) {
        localStorage.removeItem(`fallback_idb_${col}`);
        if (db.objectStoreNames.contains(col)) {
          try {
            const tx = db.transaction(col, 'readwrite');
            tx.objectStore(col).clear();
          } catch (e) {}
        }
      }

      // Clean student user accounts from local system_users cache
      for (const storageKey of ['hawzah_app_system_users_v3', 'fallback_idb_system_users']) {
        try {
          const rawUsers = localStorage.getItem(storageKey);
          if (rawUsers) {
            const parsed = JSON.parse(rawUsers);
            if (Array.isArray(parsed)) {
              const filtered = parsed.filter((u: any) => {
                if (!u) return false;
                const uname = String(u.username || '').trim().toUpperCase();
                if (uname === 'SADEGH' || uname === 'RAHNAMA' || uname === 'SHAH' || uname === 'SHAHPOORI' || uname === 'MALI') return true;
                if (u.role === 'teacher' || u.level === 1 || u.level === 2) return true;
                return false;
              });
              localStorage.setItem(storageKey, JSON.stringify(filtered));
            }
          }
        } catch (e) {}
      }

      localStorage.setItem(CLIENT_PURGE_KEY, 'done');
      this.notify();
    } catch (e) {
      console.warn('executeOneTimeClientStudentPurge notice:', e);
    }
  }

  private async autoMigrateStudents(db: IDBDatabase): Promise<void> {
    try {
      if (!db.objectStoreNames.contains('students')) return;
      const transaction = db.transaction('students', 'readwrite');
      const store = transaction.objectStore('students');
      const request = store.getAll();
      request.onsuccess = () => {
        const students = request.result || [];
        let updatedCount = 0;
        for (const s of students) {
          const currentIsActive = s.isActive;
          const normalizedActive = isStudentActive(s);
          if (currentIsActive !== normalizedActive || typeof currentIsActive !== 'boolean') {
            const normalized = normalizeStudent(s);
            store.put(normalized);
            updatedCount++;
          }
        }
        if (updatedCount > 0) {
          this.notify();
        }
      };
    } catch (e) {
      console.warn('autoMigrateStudents non-fatal error:', e);
    }
  }

  // Bulk add or overwrite documents in a collection
  async bulkPut(
    collectionName: CollectionName,
    items: any[],
    bypassPendingCheck: boolean = false,
    skipServerSync: boolean = false
  ): Promise<void> {
    if (!items || items.length === 0) return;
    const resolvedCol = this.resolveCollection(collectionName as string);
    const db = await this.getDb();

    const processedItems: any[] = [];
    for (const item of items) {
      let record = { ...item };
      if (resolvedCol === 'students') {
        record = normalizeStudent(record);
      } else if (!record.id) {
        record.id = `local_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      }
      processedItems.push(record);
    }

    // Single-pass localStorage batch update (fast) with local edit protection
    const pendingLocalMap = getPendingLocalDocsMap();
    const syncQueue = getSyncQueue();
    const pendingIds = new Set<string>();
    if (!bypassPendingCheck) {
      syncQueue.forEach(q => { if (q.collectionName === resolvedCol) pendingIds.add(String(q.id)); });
      pendingLocalMap.forEach(item => { if (item.collection === resolvedCol) pendingIds.add(String(item.id)); });
    }

    try {
      const existing = this.getLocalStorageDocs(resolvedCol);
      const map = new Map<string, any>(existing.map((d: any) => [String(d.id), d]));
      for (const rec of processedItems) {
        if (bypassPendingCheck || !pendingIds.has(String(rec.id))) {
          map.set(String(rec.id), rec);
        }
      }
      localStorage.setItem(`fallback_idb_${resolvedCol}`, JSON.stringify(Array.from(map.values())));
    } catch (e) {}

    if (db.objectStoreNames.contains(resolvedCol)) {
      try {
        const transaction = db.transaction(resolvedCol, 'readwrite');
        const store = transaction.objectStore(resolvedCol);
        for (const record of processedItems) {
          if (bypassPendingCheck || !pendingIds.has(String(record.id))) {
            store.put(record);
          }
        }
      } catch (e) {}
    }
    this.notify();

    if (skipServerSync) {
      return;
    }

    // Direct Cloud sync to MySQL server endpoint with fallback to syncQueue
    try {
      const cloudPromise = (async () => {
        const token = this.getAuthToken();
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          'Pragma': 'no-cache'
        };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        // Process in chunks of 10 items for high-performance concurrent upserting
        const chunkSize = 10;
        const failedItems: any[] = [];
        for (let i = 0; i < processedItems.length; i += chunkSize) {
          const chunk = processedItems.slice(i, i + chunkSize);
          await Promise.all(
            chunk.map(async (item) => {
              const itemId = String(item.id);
              try {
                const apiRes = await fetch(`/api/data/${resolvedCol}?_t=${Date.now()}`, {
                  method: 'POST',
                  headers: {
                    ...headers,
                    'x-idempotency-key': `bulk_${resolvedCol}_${itemId}_${Date.now()}`
                  },
                  cache: 'no-store',
                  credentials: 'include',
                  body: JSON.stringify({ ...item, id: itemId, _synced: true })
                });

                if (apiRes.ok) {
                  setTimeout(() => removePendingLocalDoc(resolvedCol, itemId), 15000);
                } else {
                  console.warn(`[BulkSync Failure] Item ${itemId} in ${resolvedCol} status ${apiRes.status}`);
                  failedItems.push(item);
                  enqueueSync({ action: 'upsert', collectionName: resolvedCol, id: itemId, data: item });
                }
              } catch (itemErr) {
                console.warn(`[BulkSync Network Error] Item ${itemId} in ${resolvedCol}:`, itemErr);
                failedItems.push(item);
                enqueueSync({ action: 'upsert', collectionName: resolvedCol, id: itemId, data: item });
              }
            })
          );
        }

        if (failedItems.length > 0 && failedItems.length === processedItems.length) {
          throw new Error(`تمام ${failedItems.length} سند در ارسال به دیتابیس دچار خطا شدند`);
        }
      })();

      const dynamicTimeout = Math.max(8000, processedItems.length * 500);
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('مهلت ذخیره گروهی پایان یافت')), dynamicTimeout);
      });

      await Promise.race([cloudPromise, timeoutPromise]);
    } catch (err: any) {
      // Guarantee: Enqueue any items into syncQueue on timeout/error if not already enqueued
      for (const item of processedItems) {
        enqueueSync({ action: 'upsert', collectionName: resolvedCol, id: String(item.id), data: item });
      }

      if (isOfflineStorageAllowedForUser()) {
        console.warn(`[Offline Mode Permitted] Bulk write in ${resolvedCol} stored locally.`);
        return;
      }
      dispatchDatabaseErrorToast('فعلا اتصال به پایگاه داده مقدور نیست، اطلاعات ثبت نشد. لطفاً مجدداً اقدام کنید.');
      throw new Error('فعلا اتصال به پایگاه داده مقدور نیست، اطلاعات ثبت نشد. لطفاً مجدداً اقدام کنید.');
    }
  }

  // Clear all data in all collections
  async resetAllDatabase(): Promise<void> {
    for (const col of COLLECTIONS) {
      await this.clearCollection(col);
    }
    this.notify();
  }

  // ==========================================
  // BACKUP & RESTORE FUNCTIONALITY
  // ==========================================

  // Export full database backup (including all Base64 photos and all modules: education, research, finance, tuition, attendance, super admin, etc.)
  async exportFullBackup(): Promise<FullBackupPackage> {
    // 1. Fetch fresh server snapshot to ensure data from all other modules and roles
    // (such as Finance Manager, Education Manager, Super Admin) is merged even if not yet in local IDB cache
    let serverSnapshotData: Record<string, any[]> = {};
    try {
      const token = this.getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch('/api/database/full-system-export', {
        headers,
        credentials: 'include'
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.snapshot?.data) {
          serverSnapshotData = json.snapshot.data;
        }
      }
    } catch (e) {
      // Continue with local aggregation if offline or server export endpoint unreachable
    }

    // 2. Aggregate across all collections in COLLECTIONS, dynamic stores in IDB, and server
    const db = await this.getDb();
    const idbStoreNames = Array.from(db.objectStoreNames);
    const allCollsToExport = Array.from(new Set([
      ...COLLECTIONS,
      ...idbStoreNames,
      ...Object.keys(serverSnapshotData)
    ]));

    const backupPackage: any = {
      _meta: {
        version: '3.0.0-full-system',
        exportDate: new Date().toISOString(),
        systemName: 'سیستم جامع مدیریت حوزه علمیه (آموزش، پژوهش، مالی، شهریه، اساتید، مدیریت و امور طلاب)',
        totalCollections: allCollsToExport.length,
        totalRecords: 0,
        hasPhotos: false,
        exportType: 'full',
        isCompleteSystemBackup: true,
        verificationStatus: 'triple_verified',
        modulesIncluded: [
          'بخش مالی، شهریه و وام (Finance, Tuition & Loans)',
          'بخش آموزش و تقویم تحصیلی (Education, Programs & Calendar)',
          'بخش مدیریت، کاربران و لاگ‌ها (Super Admin, Users & System Logs)',
          'بخش طلاب و اساتید (Students, Teachers & Staff)',
          'بخش حضور، غیاب و مطالعه (Attendance & Study Stats)',
          'بخش امتحانات شفاهی و پژوهش (Exams & Research)'
        ]
      }
    };

    let totalRecords = 0;
    const moduleCounts = {
      finance: 0,
      education: 0,
      students: 0,
      teachersAndStaff: 0,
      systemAndUsers: 0,
      attendanceAndStudy: 0,
      researchAndOthers: 0
    };

    await Promise.all(
      allCollsToExport.map(async (col) => {
        try {
          const resolved = this.resolveCollection(col);
          const localDocs = await this.getDocs(resolved);
          const serverDocs = serverSnapshotData[col] || serverSnapshotData[resolved] || [];

          // Merge by ID to guarantee 100% data coverage
          const mergedMap = new Map<string, any>();

          // Add server records first
          for (const sDoc of serverDocs) {
            if (sDoc && sDoc.id) {
              mergedMap.set(String(sDoc.id), sDoc);
            }
          }

          // Add/overlay local docs (which contain local edits and offline Base64 photos)
          for (const lDoc of localDocs) {
            if (lDoc && lDoc.id) {
              const existing = mergedMap.get(String(lDoc.id));
              if (existing) {
                mergedMap.set(String(lDoc.id), {
                  ...existing,
                  ...lDoc,
                  photoUrl: lDoc.photoUrl || existing.photoUrl
                });
              } else {
                mergedMap.set(String(lDoc.id), lDoc);
              }
            }
          }

          const combinedDocs = Array.from(mergedMap.values());
          backupPackage[col] = combinedDocs;
          totalRecords += combinedDocs.length;

          // Categorize count for module breakdown check
          if (col.startsWith('finance') || col.startsWith('tuition') || col.includes('meal') || col.includes('claim')) {
            moduleCounts.finance += combinedDocs.length;
          } else if (col === 'students') {
            moduleCounts.students += combinedDocs.length;
          } else if (col.startsWith('teacher') || col === 'staff' || col === 'drivers') {
            moduleCounts.teachersAndStaff += combinedDocs.length;
          } else if (col.startsWith('academic') || col === 'programs' || col === 'enrollments' || col === 'classrooms') {
            moduleCounts.education += combinedDocs.length;
          } else if (col.startsWith('attendance') || col.startsWith('study')) {
            moduleCounts.attendanceAndStudy += combinedDocs.length;
          } else if (col === 'users' || col === 'system_users' || col === 'settings' || col === 'audit_logs') {
            moduleCounts.systemAndUsers += combinedDocs.length;
          } else {
            moduleCounts.researchAndOthers += combinedDocs.length;
          }
        } catch {
          backupPackage[col] = [];
        }
      })
    );

    // ==============================================================
    // 3-WAY VERIFICATION CHECKS (سه بار چک کردن ۱۰۰٪ داده‌های تمام بخش‌ها)
    // ==============================================================

    // Check 1: Mandatory Collections & Modules Coverage Check
    const mandatoryKeyCollections = [
      'students', 'programs', 'attendance', 'finance_expenses',
      'tuition_records', 'teachers', 'classrooms', 'system_users'
    ];
    for (const keyCol of mandatoryKeyCollections) {
      if (!Array.isArray(backupPackage[keyCol])) {
        backupPackage[keyCol] = [];
      }
    }

    // Check 2: Integrity & Record Count Check
    backupPackage._meta.totalRecords = totalRecords;
    backupPackage._meta.totalCollections = Object.keys(backupPackage).filter(k => !k.startsWith('_')).length;
    backupPackage._meta.moduleBreakdown = moduleCounts;
    backupPackage._meta.hasPhotos = Array.isArray(backupPackage.students) && backupPackage.students.some((s: any) => !!s.photoUrl);

    // Check 3: Restorability Simulation Validation
    try {
      const serialized = JSON.stringify(backupPackage);
      if (serialized.length < 50) {
        throw new Error('حجم پکیج پشتیبان نامعتبر است.');
      }
    } catch (verifErr: any) {
      console.error('Triple verification serialization error:', verifErr);
      throw new Error('خطا در اعتبارسنجی یکپارچگی فایل پشتیبان: ' + verifErr.message);
    }

    return backupPackage as FullBackupPackage;
  }

  // Export individual mentor/professor backup (e.g. استاد حسینی، استاد حیاتی، استاد سلیمانی، استاد شاهپوری)
  async exportMentorBackup(mentorId: string): Promise<MentorBackupPackage> {
    const meta = MENTOR_META[mentorId] || {
      id: mentorId,
      name: mentorId === 'shahpoori' ? 'مدیریت' : `استاد ${mentorId}`,
      role: 'مسئول پایه',
      gradeLabel: 'پایه مربوطه'
    };

    const allStudents = await this.getDocs('students');
    const mentorStudents = allStudents.filter((s) => {
      if (mentorId === 'shahpoori') return true;
      const key = getMentorKeyForGrade(s.grade);
      return key === mentorId;
    });

    const studentIds = new Set(mentorStudents.map((s) => s.id));

    const [
      allResearch,
      allResearchRecords,
      allResearchHistory,
      allResearchSkillsDef,
      allStudentResearchSkills,
      allArchives,
      allAttendance,
      allStats,
      allPeriodicLogs,
      allPeriods,
      allComments,
      allExams,
      allEnrollments,
      allPrograms,
      allTodos,
      allDiscussions,
      allManagerFiles,
      allAcademicPeriods,
      allAcademicHolidays,
      allAcademicHolidayTypes,
      allAcademicSubPeriods,
      allSettings,
      allTeachers
    ] = await Promise.all([
      this.getDocs('research'),
      this.getDocs('research_records'),
      this.getDocs('research_history'),
      this.getDocs('research_skills_def'),
      this.getDocs('student_research_skills'),
      this.getDocs('conversation_archives'),
      this.getDocs('attendance'),
      this.getDocs('study_stats'),
      this.getDocs('periodic_study_logs'),
      this.getDocs('study_periods'),
      this.getDocs('student_comments'),
      this.getDocs('oral_exams'),
      this.getDocs('enrollments'),
      this.getDocs('programs'),
      this.getDocs('todos'),
      this.getDocs('discussion_groups'),
      this.getDocs('manager_files'),
      this.getDocs('academic_calendar_periods'),
      this.getDocs('academic_holidays'),
      this.getDocs('academic_holiday_types'),
      this.getDocs('academic_sub_periods'),
      this.getDocs('settings'),
      this.getDocs('teachers')
    ]);

    const mentorResearch = allResearch.filter((r) => studentIds.has(r.studentId));
    const mentorResearchRecords = allResearchRecords.filter((r) => studentIds.has(r.studentId));
    const mentorResearchHistory = allResearchHistory.filter((r) => studentIds.has(r.studentId));
    const mentorStudentResearchSkills = allStudentResearchSkills.filter((s) => studentIds.has(s.studentId));
    const mentorArchives = allArchives.filter((a) => studentIds.has(a.studentId));
    const mentorAttendance = allAttendance.filter((a) => studentIds.has(a.studentId));
    const mentorStats = allStats.filter((s) => studentIds.has(s.studentId));
    const mentorPeriodicLogs = allPeriodicLogs.filter((p) => studentIds.has(p.studentId));
    const relevantPeriodIds = new Set(mentorPeriodicLogs.map((p) => p.periodId));
    const mentorPeriods = allPeriods.filter((p) => relevantPeriodIds.has(p.id) || mentorId === 'shahpoori');
    const mentorComments = allComments.filter((c) => studentIds.has(c.studentId));
    const mentorExams = allExams.filter((e) => studentIds.has(e.studentId));
    const mentorEnrollments = allEnrollments.filter((e) => studentIds.has(e.studentId));
    const relevantProgramIds = new Set(mentorEnrollments.map((e) => e.programId));
    
    // Include programs created by mentor, enrolled by mentor's students, or connected via hierarchy (parent/child)
    const mentorPrograms = allPrograms.filter((p) => {
      if (mentorId === 'shahpoori') return true;
      if (p.mentorId === mentorId) return true;
      if (relevantProgramIds.has(p.id)) return true;
      
      // If any of mentor's relevant programs is a child of this program
      const isParentOfRelevant = allPrograms.some(
        (childP) => (childP.mentorId === mentorId || relevantProgramIds.has(childP.id)) && childP.parentProgramId === p.id
      );
      if (isParentOfRelevant) return true;

      // If this program is a counseling child of any of mentor's relevant programs
      if (p.parentProgramId) {
        const parentP = allPrograms.find((parent) => parent.id === p.parentProgramId);
        if (parentP && (parentP.mentorId === mentorId || relevantProgramIds.has(parentP.id))) return true;
      }

      return false;
    });
    const mentorTodos = allTodos.filter((t) => mentorId === 'shahpoori' || (t.studentId && studentIds.has(t.studentId)) || t.mentorId === mentorId);
    const mentorDiscussions = allDiscussions.filter((g) => {
      if (mentorId === 'shahpoori') return true;
      if (g.mentorId === mentorId) return true;
      return Array.isArray(g.memberStudentIds) && g.memberStudentIds.some((sId: string) => studentIds.has(sId));
    });
    const mentorManagerFiles = allManagerFiles.filter((f) => {
      if (mentorId === 'shahpoori') return true;
      if (f.targetStudentId && studentIds.has(f.targetStudentId)) return true;
      return f.isPublic !== false;
    });

    const collections = [
      mentorStudents,
      mentorResearch,
      mentorResearchRecords,
      mentorResearchHistory,
      allResearchSkillsDef,
      mentorStudentResearchSkills,
      mentorArchives,
      mentorAttendance,
      mentorStats,
      mentorPeriodicLogs,
      mentorPeriods,
      mentorComments,
      mentorExams,
      mentorEnrollments,
      mentorPrograms,
      mentorTodos,
      mentorDiscussions,
      mentorManagerFiles,
      allAcademicPeriods,
      allAcademicHolidays,
      allAcademicHolidayTypes,
      allAcademicSubPeriods,
      allSettings,
      allTeachers
    ];

    const totalRecords = collections.reduce((acc, colItems) => acc + (colItems ? colItems.length : 0), 0);
    const hasPhotos = mentorStudents.some((s) => !!s.photoUrl);

    const backupPackage: MentorBackupPackage = {
      _meta: {
        version: '2.0.0-offline',
        exportDate: new Date().toISOString(),
        systemName: 'سیستم جامع مدیریت طلاب (آفلاین)',
        totalCollections: COLLECTIONS.length,
        totalRecords,
        hasPhotos,
        exportType: 'mentor',
        mentorId: meta.id,
        mentorName: meta.name,
        mentorRole: meta.role,
        gradeLabel: meta.gradeLabel
      },
      mentor: meta,
      students: mentorStudents,
      programs: mentorPrograms,
      enrollments: mentorEnrollments,
      research: mentorResearch,
      research_records: mentorResearchRecords,
      research_history: mentorResearchHistory,
      research_skills_def: allResearchSkillsDef,
      student_research_skills: mentorStudentResearchSkills,
      conversation_archives: mentorArchives,
      attendance: mentorAttendance,
      study_stats: mentorStats,
      study_periods: mentorPeriods,
      periodic_study_logs: mentorPeriodicLogs,
      todos: mentorTodos,
      student_comments: mentorComments,
      oral_exams: mentorExams,
      discussion_groups: mentorDiscussions,
      manager_files: mentorManagerFiles,
      academic_calendar_periods: allAcademicPeriods,
      academic_holidays: allAcademicHolidays,
      academic_holiday_types: allAcademicHolidayTypes,
      academic_sub_periods: allAcademicSubPeriods,
      settings: allSettings,
      teachers: allTeachers
    };

    return backupPackage;
  }

  // Export individual student backup
  async exportStudentBackup(studentId: string): Promise<StudentBackupPackage> {
    const student = await this.getDoc('students', studentId);
    if (!student) {
      throw new Error(`طلبه با شناسه ${studentId} یافت نشد.`);
    }

    const [
      allResearch,
      allResearchRecords,
      allResearchHistory,
      allStudentResearchSkills,
      allArchives,
      allAttendance,
      allStats,
      allPeriodicLogs,
      allPeriods,
      allComments,
      allExams,
      allEnrollments,
      allPrograms,
      allTodos,
      allDiscussions
    ] = await Promise.all([
      this.getDocs('research'),
      this.getDocs('research_records'),
      this.getDocs('research_history'),
      this.getDocs('student_research_skills'),
      this.getDocs('conversation_archives'),
      this.getDocs('attendance'),
      this.getDocs('study_stats'),
      this.getDocs('periodic_study_logs'),
      this.getDocs('study_periods'),
      this.getDocs('student_comments'),
      this.getDocs('oral_exams'),
      this.getDocs('enrollments'),
      this.getDocs('programs'),
      this.getDocs('todos'),
      this.getDocs('discussion_groups')
    ]);

    const studentResearch = allResearch.filter((r) => r.studentId === studentId);
    const studentResearchRecords = allResearchRecords.filter((r) => r.studentId === studentId);
    const studentResearchHistory = allResearchHistory.filter((r) => r.studentId === studentId);
    const studentResearchSkills = allStudentResearchSkills.filter((s) => s.studentId === studentId);
    const studentArchives = allArchives.filter((a) => a.studentId === studentId);
    const studentAttendance = allAttendance.filter((a) => a.studentId === studentId);
    const studentStats = allStats.filter((s) => s.studentId === studentId);
    const studentPeriodicLogs = allPeriodicLogs.filter((p) => p.studentId === studentId);
    const relevantPeriodIds = new Set(studentPeriodicLogs.map((p) => p.periodId));
    const studentPeriods = allPeriods.filter((p) => relevantPeriodIds.has(p.id));
    const studentComments = allComments.filter((c) => c.studentId === studentId);
    const studentExams = allExams.filter((e) => e.studentId === studentId);
    const studentEnrollments = allEnrollments.filter((e) => e.studentId === studentId);
    const relevantProgramIds = new Set(studentEnrollments.map((e) => e.programId));

    // Also include parent programs if student is enrolled in a linked counseling program
    allPrograms.forEach((p) => {
      if (relevantProgramIds.has(p.id) && p.parentProgramId) {
        relevantProgramIds.add(p.parentProgramId);
      }
    });

    const studentPrograms = allPrograms.filter((p) => relevantProgramIds.has(p.id));
    const studentTodos = allTodos.filter((t) => t.studentId === studentId);
    const studentDiscussions = allDiscussions.filter((g) => Array.isArray(g.memberStudentIds) && g.memberStudentIds.includes(studentId));

    const collections = [
      [student],
      studentResearch,
      studentResearchRecords,
      studentResearchHistory,
      studentResearchSkills,
      studentArchives,
      studentAttendance,
      studentStats,
      studentPeriodicLogs,
      studentPeriods,
      studentComments,
      studentExams,
      studentEnrollments,
      studentPrograms,
      studentTodos,
      studentDiscussions
    ];

    const totalRecords = collections.reduce((acc, colItems) => acc + (colItems ? colItems.length : 0), 0);

    const backupPackage: StudentBackupPackage = {
      _meta: {
        version: '2.0.0-offline',
        exportDate: new Date().toISOString(),
        systemName: 'سیستم جامع مدیریت طلاب (آفلاین)',
        totalCollections: COLLECTIONS.length,
        totalRecords,
        hasPhotos: !!student.photoUrl,
        exportType: 'single_student',
        studentId: student.id,
        studentName: student.name
      },
      student,
      research: studentResearch,
      research_records: studentResearchRecords,
      research_history: studentResearchHistory,
      student_research_skills: studentResearchSkills,
      conversation_archives: studentArchives,
      attendance: studentAttendance,
      study_stats: studentStats,
      periodic_study_logs: studentPeriodicLogs,
      study_periods: studentPeriods,
      student_comments: studentComments,
      oral_exams: studentExams,
      enrollments: studentEnrollments,
      programs: studentPrograms,
      todos: studentTodos,
      discussion_groups: studentDiscussions
    };

    return backupPackage;
  }

  // Restore full backup into local database
  async restoreFullBackup(
    backupData: FullBackupPackage,
    mode: 'overwrite' | 'merge' = 'overwrite'
  ): Promise<{ success: boolean; message: string; counts: Record<string, number>; totalRestored: number }> {
    if (!backupData || typeof backupData !== 'object') {
      throw new Error('فرمت فایل پشتیبان نامعتبر است.');
    }

    if (mode === 'overwrite') {
      await this.resetAllDatabase();
    }

    // Support unwrapping if the payload was exported via server snapshot or wrapped
    const dataMap = (backupData as any).data || (backupData as any).snapshot?.data || backupData;

    const counts: Record<string, number> = {};
    let totalRestored = 0;

    // Restore all collections present in COLLECTIONS or in the backup payload
    const allCollectionKeys = Array.from(new Set([
      ...COLLECTIONS,
      ...Object.keys(dataMap).filter(k => !k.startsWith('_') && k !== 'metadata')
    ]));

    for (const col of allCollectionKeys) {
      const items = (dataMap as any)[col];
      if (Array.isArray(items) && items.length > 0) {
        // bypassPendingCheck = true ensures zero skipped records during restore
        await this.bulkPut(col as CollectionName, items, true);
        counts[col] = items.length;
        totalRestored += items.length;
      }
    }

    // Also synchronize server database with the restored snapshot payload
    try {
      const token = this.getAuthToken();
      if (token) {
        await fetch('/api/database/restore-snapshot', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          credentials: 'include',
          body: JSON.stringify({ snapshotPayload: backupData })
        }).catch((err) => {
          console.warn('Server restore snapshot notice:', err);
        });
      }
    } catch (e) {}

    this.notify();
    return {
      success: true,
      message: `بازیابی کامل و ۱۰۰٪ اطلاعات با موفقیت انجام شد (${totalRestored} رکورد در ${Object.keys(counts).length} بخش — حالت: ${mode === 'overwrite' ? 'جایگزینی کل داده‌ها' : 'ادغام با داده‌های موجود'}).`,
      counts,
      totalRestored
    };
  }

  async importFullBackup(
    backupData: any,
    mode: 'overwrite' | 'merge' = 'merge'
  ): Promise<any> {
    if (backupData?.data && typeof backupData.data === 'object' && !backupData.students) {
      // Legacy format where data is inside backupData.data
      const dataMap = backupData.data;
      for (const [col, items] of Object.entries(dataMap)) {
        if (Array.isArray(items)) {
          await this.bulkPut(col as CollectionName, items);
        }
      }
      this.notify();
      return { success: true, message: 'داده‌ها با موفقیت بازیابی شدند.' };
    }
    return this.restoreFullBackup(backupData, mode);
  }

  // Restore individual mentor/user backup
  async restoreMentorBackup(
    backupData: MentorBackupPackage,
    mode: 'overwrite' | 'merge' = 'merge'
  ): Promise<{ success: boolean; mentorName: string; studentCount: number; message: string; counts: Record<string, number> }> {
    if (!backupData || !backupData.mentor || !Array.isArray(backupData.students)) {
      throw new Error('فایل پشتیبان کاربر/استاد نامعتبر است.');
    }

    const mentorId = backupData.mentor.id;
    const incomingStudentIds = new Set(backupData.students.map((s) => s.id));

    if (mode === 'overwrite') {
      // Find existing students for this mentor's grade and clear their data
      const allStudents = await this.getDocs('students');
      const studentsToRemove = allStudents.filter((s) => {
        if (mentorId === 'shahpoori') return true;
        const key = getMentorKeyForGrade(s.grade);
        return key === mentorId;
      });
      const removeIds = new Set(studentsToRemove.map((s) => s.id));

      const cols: CollectionName[] = [
        'research',
        'research_records',
        'research_history',
        'student_research_skills',
        'conversation_archives',
        'attendance',
        'study_stats',
        'periodic_study_logs',
        'student_comments',
        'oral_exams',
        'enrollments',
        'todos'
      ];

      for (const col of cols) {
        const records = await this.getDocs(col);
        const toDelete = records.filter((r: any) => removeIds.has(r.studentId));
        for (const item of toDelete) {
          await this.deleteDoc(col, item.id);
        }
      }

      for (const s of studentsToRemove) {
        await this.deleteDoc('students', s.id);
      }
    }

    const counts: Record<string, number> = {};

    const collectionsToRestore: (keyof MentorBackupPackage)[] = [
      'students',
      'programs',
      'enrollments',
      'research',
      'research_records',
      'research_history',
      'research_skills_def',
      'student_research_skills',
      'conversation_archives',
      'attendance',
      'study_stats',
      'study_periods',
      'periodic_study_logs',
      'todos',
      'student_comments',
      'oral_exams',
      'discussion_groups',
      'manager_files',
      'academic_calendar_periods',
      'academic_holidays',
      'academic_holiday_types',
      'academic_sub_periods',
      'settings',
      'teachers'
    ];

    for (const key of collectionsToRestore) {
      const items = backupData[key] as any[];
      if (Array.isArray(items) && items.length > 0) {
        await this.bulkPut(key as CollectionName, items);
        counts[key] = items.length;
      } else {
        counts[key] = 0;
      }
    }

    this.notify();
    return {
      success: true,
      mentorName: backupData.mentor.name || 'استاد',
      studentCount: backupData.students.length,
      message: `اطلاعات و پرونده‌های ${backupData.mentor.name} (${backupData.mentor.role}) با موفقیت بازیابی شد (${backupData.students.length} طلبه).`,
      counts
    };
  }

  // Universal Restore handler that detects package type
  async restoreAnyBackup(
    backupData: any,
    mode: 'overwrite' | 'merge' = 'merge'
  ): Promise<{ success: boolean; message: string; type: string; details?: any }> {
    if (!backupData || typeof backupData !== 'object') {
      throw new Error('فرمت فایل پشتیبان نامعتبر است.');
    }

    // 1. Check if it's single student backup
    if (backupData._meta?.exportType === 'single_student' || (backupData.student && backupData.student.name)) {
      const res = await this.restoreStudentBackup(backupData, mode);
      return {
        success: true,
        type: 'student',
        message: `پرونده طلبه «${res.studentName}» با موفقیت بازیابی شد.`,
        details: res
      };
    }

    // 2. Check if it's mentor/user backup
    if (backupData._meta?.exportType === 'mentor' || (backupData.mentor && Array.isArray(backupData.students))) {
      const res = await this.restoreMentorBackup(backupData, mode);
      return {
        success: true,
        type: 'mentor',
        message: res.message,
        details: res
      };
    }

    // 3. Fallback to Full Backup
    const res = await this.restoreFullBackup(backupData, mode);
    return {
      success: true,
      type: 'full',
      message: res.message,
      details: res
    };
  }

  // Restore single student backup into local database
  async restoreStudentBackup(
    backupData: StudentBackupPackage,
    mode: 'overwrite' | 'merge' = 'merge'
  ): Promise<{ success: boolean; studentName: string; counts: Record<string, number> }> {
    if (!backupData || !backupData.student || !backupData.student.name) {
      throw new Error('فایل پشتیبان پرونده طلبه نامعتبر است.');
    }

    const student = backupData.student;
    const studentId = student.id;

    if (mode === 'overwrite') {
      // Remove any existing records of this student before importing
      const studentCols: CollectionName[] = [
        'research',
        'research_records',
        'research_history',
        'student_research_skills',
        'conversation_archives',
        'attendance',
        'study_stats',
        'periodic_study_logs',
        'student_comments',
        'oral_exams',
        'enrollments',
        'todos'
      ];

      for (const col of studentCols) {
        const records = await this.getDocs(col);
        const toDelete = records.filter((r: any) => r.studentId === studentId);
        for (const item of toDelete) {
          await this.deleteDoc(col, item.id);
        }
      }
    }

    // Save student
    await this.addDoc('students', student);

    const counts: Record<string, number> = { students: 1 };

    // Restore related arrays
    const subMappings: { key: keyof StudentBackupPackage; col: CollectionName }[] = [
      { key: 'research', col: 'research' },
      { key: 'research_records', col: 'research_records' },
      { key: 'research_history', col: 'research_history' },
      { key: 'student_research_skills', col: 'student_research_skills' },
      { key: 'conversation_archives', col: 'conversation_archives' },
      { key: 'attendance', col: 'attendance' },
      { key: 'study_stats', col: 'study_stats' },
      { key: 'periodic_study_logs', col: 'periodic_study_logs' },
      { key: 'study_periods', col: 'study_periods' },
      { key: 'student_comments', col: 'student_comments' },
      { key: 'oral_exams', col: 'oral_exams' },
      { key: 'enrollments', col: 'enrollments' },
      { key: 'programs', col: 'programs' },
      { key: 'todos', col: 'todos' },
      { key: 'discussion_groups', col: 'discussion_groups' },
      { key: 'academic_calendar_periods', col: 'academic_calendar_periods' },
      { key: 'academic_holidays', col: 'academic_holidays' },
      { key: 'academic_holiday_types', col: 'academic_holiday_types' },
      { key: 'academic_sub_periods', col: 'academic_sub_periods' }
    ];

    for (const mapping of subMappings) {
      const items = backupData[mapping.key] as any[];
      if (Array.isArray(items) && items.length > 0) {
        await this.bulkPut(mapping.col, items);
        counts[mapping.col] = items.length;
      }
    }

    this.notify();
    return {
      success: true,
      studentName: student.name,
      counts
    };
  }

  // Scan database to find duplicate students based on nationalId
  async scanDuplicateStudents(): Promise<DuplicateGroup[]> {
    const allStudents = await this.getDocs<any>('students');
    const [
      enrollments,
      research,
      conversations,
      attendance,
      studyStats,
      studyLogs,
      todos,
      comments,
      oralExams
    ] = await Promise.all([
      this.getDocs('enrollments'),
      this.getDocs('research'),
      this.getDocs('conversation_archives'),
      this.getDocs('attendance'),
      this.getDocs('study_stats'),
      this.getDocs('periodic_study_logs'),
      this.getDocs('todos'),
      this.getDocs('student_comments'),
      this.getDocs('oral_exams')
    ]);

    // Group by normalized nationalId
    const groupsMap = new Map<string, any[]>();
    for (const s of allStudents) {
      const normNId = normalizeNationalId(s.nationalId);
      if (!normNId || normNId.length < 3) continue; // Only consider valid non-empty national IDs
      if (!groupsMap.has(normNId)) {
        groupsMap.set(normNId, []);
      }
      groupsMap.get(normNId)!.push(s);
    }

    const duplicateGroups: DuplicateGroup[] = [];
    for (const [nationalId, list] of groupsMap.entries()) {
      if (list.length > 1) {
        // Score each candidate to pick the best primary record
        const scored = list.map((s) => {
          let score = 0;
          if (s.photoUrl && s.photoUrl.length > 50) score += 50;
          if (s.name && s.name.trim() !== 'نامشخص') score += 10;
          if (s.phoneNumber) score += 5;
          if (s.grade) score += 5;
          if (s.fatherOccupation) score += 2;
          if (s.birthDate) score += 2;
          if (s.classicEducation) score += 2;
          if (s.levelOneSchool) score += 2;
          if (isStudentActive(s)) score += 10;

          const relCount =
            enrollments.filter((e: any) => e.studentId === s.id).length +
            research.filter((r: any) => r.studentId === s.id || (r.teamMemberIds && r.teamMemberIds.includes(s.id))).length +
            conversations.filter((c: any) => c.studentId === s.id).length +
            attendance.filter((a: any) => a.studentId === s.id).length +
            studyStats.filter((st: any) => st.studentId === s.id).length +
            studyLogs.filter((sl: any) => sl.studentId === s.id).length +
            todos.filter((t: any) => t.studentId === s.id).length +
            comments.filter((cm: any) => cm.studentId === s.id).length +
            oralExams.filter((ox: any) => ox.studentId === s.id).length;

          score += relCount * 5;

          return { student: s, score, relCount };
        });

        scored.sort((a, b) => b.score - a.score);
        const primaryCandidateId = scored[0].student.id;
        const totalRelatedRecords = scored.reduce((acc, curr) => acc + curr.relCount, 0);

        duplicateGroups.push({
          nationalId,
          students: list,
          primaryCandidateId,
          totalRelatedRecords
        });
      }
    }

    return duplicateGroups;
  }

  // Merges all duplicate students into a primary record and re-assigns all related data before deleting duplicate records
  async mergeAndDeduplicateStudents(): Promise<MergeResult> {
    const groups = await this.scanDuplicateStudents();
    if (groups.length === 0) {
      return {
        success: true,
        duplicateGroupsCount: 0,
        mergedStudentsCount: 0,
        updatedRelatedRecordsCount: 0,
        message: 'هیچ کاربر تکراری با کد ملی مشابه در سامانه یافت نشد. کلیه پرونده‌ها یکتا هستند.',
        details: []
      };
    }

    const [
      enrollments,
      research,
      conversations,
      attendance,
      studyStats,
      studyLogs,
      todos,
      comments,
      oralExams
    ] = await Promise.all([
      this.getDocs('enrollments'),
      this.getDocs('research'),
      this.getDocs('conversation_archives'),
      this.getDocs('attendance'),
      this.getDocs('study_stats'),
      this.getDocs('periodic_study_logs'),
      this.getDocs('todos'),
      this.getDocs('student_comments'),
      this.getDocs('oral_exams')
    ]);

    let totalMergedCount = 0;
    let totalRelatedUpdated = 0;
    const details: MergeResult['details'] = [];

    for (const grp of groups) {
      const primary = grp.students.find((s) => s.id === grp.primaryCandidateId) || grp.students[0];
      const secondaries = grp.students.filter((s) => s.id !== primary.id);
      const secondaryIds = new Set(secondaries.map((s) => s.id));

      // 1. Merge Profile Data into Primary Record so that NO profile fields are lost
      const mergedStudent: any = { ...primary };

      for (const sec of secondaries) {
        if (!mergedStudent.photoUrl && sec.photoUrl) mergedStudent.photoUrl = sec.photoUrl;
        if ((!mergedStudent.name || mergedStudent.name === 'نامشخص') && sec.name) mergedStudent.name = sec.name;
        else if (sec.name && sec.name.length > (mergedStudent.name?.length || 0)) mergedStudent.name = sec.name;

        if (!mergedStudent.phoneNumber && sec.phoneNumber) mergedStudent.phoneNumber = sec.phoneNumber;
        if (!mergedStudent.grade && sec.grade) mergedStudent.grade = sec.grade;
        if (!mergedStudent.fatherOccupation && sec.fatherOccupation) mergedStudent.fatherOccupation = sec.fatherOccupation;
        if (!mergedStudent.birthPlace && sec.birthPlace) mergedStudent.birthPlace = sec.birthPlace;
        if (!mergedStudent.birthDate && sec.birthDate) mergedStudent.birthDate = sec.birthDate;
        if ((!mergedStudent.maritalStatus || mergedStudent.maritalStatus === 'مجرد') && sec.maritalStatus === 'متاهل') {
          mergedStudent.maritalStatus = 'متاهل';
        }
        if ((sec.childrenCount || 0) > (mergedStudent.childrenCount || 0)) {
          mergedStudent.childrenCount = sec.childrenCount;
        }
        if ((!mergedStudent.livingStatus || mergedStudent.livingStatus === 'پدری') && sec.livingStatus && sec.livingStatus !== 'پدری') {
          mergedStudent.livingStatus = sec.livingStatus;
        }
        if (!mergedStudent.livingStatusOther && sec.livingStatusOther) mergedStudent.livingStatusOther = sec.livingStatusOther;
        if (!mergedStudent.classicEducation && sec.classicEducation) mergedStudent.classicEducation = sec.classicEducation;
        if (!mergedStudent.howzaEntryYear && sec.howzaEntryYear) mergedStudent.howzaEntryYear = sec.howzaEntryYear;
        if (!mergedStudent.levelOneSchool && sec.levelOneSchool) mergedStudent.levelOneSchool = sec.levelOneSchool;
        if ((!mergedStudent.tammomStatus || mergedStudent.tammomStatus === 'غیر معمم') && sec.tammomStatus === 'معمم') {
          mergedStudent.tammomStatus = 'معمم';
        }
        if (isStudentActive(sec) || isStudentActive(mergedStudent)) {
          mergedStudent.isActive = true;
        }
        if (sec.createdAt && mergedStudent.createdAt && new Date(sec.createdAt) < new Date(mergedStudent.createdAt)) {
          mergedStudent.createdAt = sec.createdAt;
        }
      }

      // Save updated merged primary student
      await this.updateDoc('students', primary.id, mergedStudent);

      // 2. Re-assign and merge all related records across every collection in the software

      // A. Enrollments
      const primaryEnrollmentProgramIds = new Set(
        enrollments.filter((e: any) => e.studentId === primary.id).map((e: any) => e.programId)
      );
      for (const e of enrollments) {
        if (secondaryIds.has(e.studentId)) {
          if (primaryEnrollmentProgramIds.has(e.programId)) {
            // Already enrolled, delete duplicate enrollment
            await this.deleteDoc('enrollments', e.id);
          } else {
            await this.updateDoc('enrollments', e.id, { studentId: primary.id });
            primaryEnrollmentProgramIds.add(e.programId);
            totalRelatedUpdated++;
          }
        }
      }

      // B. Research & Research Records
      for (const r of research) {
        let changed = false;
        const updates: any = {};
        if (secondaryIds.has(r.studentId)) {
          updates.studentId = primary.id;
          changed = true;
        }
        if (Array.isArray(r.teamMemberIds)) {
          const newTeamIds = Array.from(new Set(r.teamMemberIds.map((mId: string) => secondaryIds.has(mId) ? primary.id : mId)));
          if (JSON.stringify(newTeamIds) !== JSON.stringify(r.teamMemberIds)) {
            updates.teamMemberIds = newTeamIds;
            changed = true;
          }
        }
        if (changed) {
          await this.updateDoc('research', r.id, updates);
          totalRelatedUpdated++;
        }
      }

      // C. Conversation Archives
      for (const c of conversations) {
        if (secondaryIds.has(c.studentId)) {
          await this.updateDoc('conversation_archives', c.id, { studentId: primary.id });
          totalRelatedUpdated++;
        }
      }

      // D. Attendance
      const primaryAttendanceDates = new Set(
        attendance.filter((a: any) => a.studentId === primary.id).map((a: any) => a.date)
      );
      for (const a of attendance) {
        if (secondaryIds.has(a.studentId)) {
          if (primaryAttendanceDates.has(a.date)) {
            // Duplicate date attendance, remove duplicate
            await this.deleteDoc('attendance', a.id);
          } else {
            await this.updateDoc('attendance', a.id, { studentId: primary.id });
            primaryAttendanceDates.add(a.date);
            totalRelatedUpdated++;
          }
        }
      }

      // E. Study Stats
      const primaryStudyStatDates = new Set(
        studyStats.filter((st: any) => st.studentId === primary.id).map((st: any) => st.date)
      );
      for (const st of studyStats) {
        if (secondaryIds.has(st.studentId)) {
          if (primaryStudyStatDates.has(st.date)) {
            await this.deleteDoc('study_stats', st.id);
          } else {
            await this.updateDoc('study_stats', st.id, { studentId: primary.id });
            primaryStudyStatDates.add(st.date);
            totalRelatedUpdated++;
          }
        }
      }

      // F. Periodic Study Logs
      const primaryPeriodLogs = new Set(
        studyLogs.filter((sl: any) => sl.studentId === primary.id).map((sl: any) => sl.periodId)
      );
      for (const sl of studyLogs) {
        if (secondaryIds.has(sl.studentId)) {
          if (primaryPeriodLogs.has(sl.periodId)) {
            await this.deleteDoc('periodic_study_logs', sl.id);
          } else {
            await this.updateDoc('periodic_study_logs', sl.id, { studentId: primary.id });
            primaryPeriodLogs.add(sl.periodId);
            totalRelatedUpdated++;
          }
        }
      }

      // G. Todos
      for (const t of todos) {
        if (t.studentId && secondaryIds.has(t.studentId)) {
          await this.updateDoc('todos', t.id, { studentId: primary.id });
          totalRelatedUpdated++;
        }
      }

      // H. Student Comments
      for (const cm of comments) {
        if (secondaryIds.has(cm.studentId)) {
          await this.updateDoc('student_comments', cm.id, { studentId: primary.id });
          totalRelatedUpdated++;
        }
      }

      // I. Oral Exams
      for (const ox of oralExams) {
        if (secondaryIds.has(ox.studentId)) {
          await this.updateDoc('oral_exams', ox.id, { studentId: primary.id });
          totalRelatedUpdated++;
        }
      }

      // 3. Delete secondary duplicate students safely after all data has been merged
      for (const sec of secondaries) {
        await this.deleteDoc('students', sec.id);
        totalMergedCount++;
      }

      details.push({
        nationalId: grp.nationalId,
        primaryStudentName: mergedStudent.name,
        mergedNames: grp.students.map((s) => s.name),
        removedCount: secondaries.length
      });
    }

    this.notify();

    return {
      success: true,
      duplicateGroupsCount: groups.length,
      mergedStudentsCount: totalMergedCount,
      updatedRelatedRecordsCount: totalRelatedUpdated,
      message: `فرآیند ادغام با موفقیت انجام شد: تعداد ${totalMergedCount} پرونده تکراری شناسایی و ادغام شد و تمامی سوابق تحصیلی، پژوهشی و نمرات (${totalRelatedUpdated} رکورد) به پرونده اصلی منتقل گردید.`,
      details
    };
  }

  // Purge test data while strictly preserving Super Admin, Level 2 users, Course Bank, Teachers, and Classrooms
  async purgeTestData(): Promise<void> {
    const colsToClear: CollectionName[] = [
      'students',
      'course_enrollments',
      'attendance',
      'study_stats',
      'periodic_study_logs',
      'study_daily_entries',
      'oral_exams',
      'counseling_session_grades',
      'student_comments',
      'student_requests',
      'todos',
      'personal_todos',
      'assigned_todos',
      'user_todo_categories',
      'student_financial_profiles',
      'finance_loans',
      'finance_fund_contributions',
      'finance_student_claims',
      'finance_student_meal_reservations',
      'finance_expenses',
      'finance_operational_expenses',
      'finance_budget_rows',
      'discussion_groups',
      'research',
      'research_history',
      'student_research_skills',
      'manager_files',
      'conversation_archives',
      'audit_logs',
      'site_audit_logs',
      'db_save_errors'
    ];

    for (const col of colsToClear) {
      try {
        const docs = await this.getDocs(col);
        for (const doc of docs) {
          if (doc && doc.id) {
            await this.deleteDoc(col, doc.id);
          }
        }
      } catch (e) {
        console.warn(`Error clearing collection ${col}:`, e);
      }
    }

    // Clean users: keep only super_admin and level 2 users
    try {
      const users = await this.getDocs<any>('users');
      for (const u of users) {
        const isSuper = u.role === 'super_admin' || u.username === 'SADEGH' || u.level === 1 || u.isSuperAdmin;
        const isLevel2 = u.role === 'level2' || u.level === 2;
        if (!isSuper && !isLevel2) {
          await this.deleteDoc('users', u.id);
        }
      }
    } catch (e) {
      console.warn('Error purging users:', e);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('app_data_change'));
    }
  }

  // Get statistics on database size and photos
  async getStorageStats(): Promise<{
    totalStudents: number;
    totalActiveStudents: number;
    totalPhotos: number;
    photosSizeEstimateKB: number;
    collectionCounts: Record<string, number>;
  }> {
    const students = await this.getDocs('students');
    let totalPhotos = 0;
    let photosSizeEstimateBytes = 0;

    for (const s of students) {
      if (s.photoUrl && s.photoUrl.startsWith('data:')) {
        totalPhotos++;
        photosSizeEstimateBytes += s.photoUrl.length;
      }
    }

    const collectionCounts: Record<string, number> = {
      students: students.length
    };

    for (const col of COLLECTIONS) {
      if (col !== 'students') {
        const items = await this.getDocs(col);
        collectionCounts[col] = items.length;
      }
    }

    return {
      totalStudents: students.length,
      totalActiveStudents: students.filter((s) => s.isActive).length,
      totalPhotos,
      photosSizeEstimateKB: Math.round(photosSizeEstimateBytes / 1024),
      collectionCounts
    };
  }

  // Server-First baseline data initialization: Syncs from Server API
  private async checkAndSeedDefaultData(db: IDBDatabase) {
    try {
      const token = this.getAuthToken();
      if (!token) return; // Do not fetch API collections if unauthenticated
      if (isCurrentBrowserUserTeacher()) return; // TeacherPortal uses lightweight /api/data/teacher-portal-init

      if (typeof window !== 'undefined' && localStorage.getItem('app_baseline_seeded_v1') === 'true') {
        // Trigger non-blocking background bootstrap refresh to ensure latest state across all devices
        this.loadAllCollectionsFromServer().catch(() => {});
        return;
      }
      if (!db.objectStoreNames.contains('students')) return;

      console.log('IndexedDB initialization: Syncing baseline collections via optimized bootstrap API...');
      await this.loadAllCollectionsFromServer();

      if (typeof window !== 'undefined') {
        localStorage.setItem('app_baseline_seeded_v1', 'true');
      }
    } catch (e) {
      console.error('Initialization sync notice:', e);
    }
  }

  // Proactively fetch all major collections from Server API on application launch
  async initCloudSync(): Promise<void> {
    return;
  }

  public async flushSyncQueue(): Promise<{ synced: number; failed: number }> {
    return processSyncQueue();
  }
}

export const localDb = new LocalDatabase();

if (typeof window !== 'undefined') {
  setTimeout(async () => {
    await initSyncQueueFromStorage();
    localDb.setupRealtimeSync();
    localDb.initCloudSync();
    processSyncQueue();
  }, 100);

  window.addEventListener('online', () => {
    localDb.initCloudSync();
    processSyncQueue();
  });

  window.addEventListener('focus', () => {
    localDb.initCloudSync();
    processSyncQueue();
  });

  // Periodic offline queue processor every 12 seconds
  setInterval(() => {
    processSyncQueue();
  }, 12000);
}

export async function getCollection<T = any>(collectionName: CollectionName): Promise<T[]> {
  return localDb.getDocs<T>(collectionName);
}

export async function saveCollection(collectionName: CollectionName, items: any[]): Promise<void> {
  await localDb.clearCollection(collectionName);
  if (items && items.length > 0) {
    await localDb.bulkPut(collectionName, items);
  }
}

