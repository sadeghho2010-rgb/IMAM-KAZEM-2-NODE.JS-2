import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  verifyAccessToken,
  fetchUserByUsername,
  fetchAllUsersFromStorage,
  logServerAudit,
} from '../lib/serverAuth';
import {
  userPhotoVault,
  detectImageMimeFromBuffer,
  extractNationalIdFromFilename,
  normalizeDigitsForMatch,
  sanitizeZipEntryName,
  MAX_UPLOAD_RAW_BYTES,
  MAX_BATCH_FILES,
  BatchSaveInputItem,
} from '../lib/userPhotoStore';
import {
  serverQueryCollection,
  isStudentLevelUser,
  isRegularStudentUser,
} from '../lib/serverDataApi';

const router = Router();

const STUDENT_DIR_CACHE_TTL_MS = 30 * 1000; // 30s national ID -> student map cache (NO permission cache)

interface MinimalStudentRecord {
  id: string;
  name: string;
  nationalId: string;
  studentCode: string;
  grade: string;
  isActive: boolean;
  normalizedCodes: string[];
}

interface StudentDirectoryCache {
  loadedAt: number;
  list: MinimalStudentRecord[];
  byId: Map<string, MinimalStudentRecord>;
  byExactCode: Map<string, MinimalStudentRecord[]>;
  byPadded10: Map<string, MinimalStudentRecord[]>;
  byStripped: Map<string, MinimalStudentRecord[]>;
}

let studentDirCache: StudentDirectoryCache | null = null;
let studentDirInFlight: Promise<StudentDirectoryCache> | null = null;

// Anti-stale cache headers for management endpoints
const setNoStore = (res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
};

function logAuditNonBlocking(params: Parameters<typeof logServerAudit>[0]): void {
  void logServerAudit(params).catch((err: any) => {
    console.error('[STORAGE_FAILURE] [userPhotos auditLog]:', err?.message || err);
  });
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return String(req.socket?.remoteAddress || '');
}

function extractToken(req: Request): string | null {
  if (req.cookies) {
    if (req.cookies.auth_access_token) return req.cookies.auth_access_token;
    if (req.cookies.auth_token) return req.cookies.auth_token;
    if (req.cookies.access_token) return req.cookies.access_token;
    if (req.cookies.token) return req.cookies.token;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }
  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

/**
 * Reuses existing serverAuth.ts helpers (NO extra permission cache here).
 */
async function resolveCallerUser(req: Request): Promise<any | null> {
  const token = extractToken(req);
  if (!token) return null;
  const verification = verifyAccessToken(token);
  if (!verification.valid || !verification.decoded) return null;
  const decoded: any = verification.decoded;

  try {
    const cleanUser = String(decoded.username || '').trim().toUpperCase();
    if (cleanUser) {
      const fastMatched = await fetchUserByUsername(cleanUser);
      if (fastMatched) return { ...fastMatched, ...decoded };
    }
    const allUsers = await fetchAllUsersFromStorage();
    const uId = String(decoded.userId || decoded.id || '');
    const matched = allUsers.find(
      (u) =>
        (cleanUser && u.username && u.username.toUpperCase() === cleanUser) ||
        (uId && u.id === uId)
    );
    if (matched) return { ...matched, ...decoded };
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos resolveCallerUser]:', err?.message || err);
  }
  return decoded;
}

function verifySameOriginForCookieMutation(req: Request): boolean {
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (!reqHost) return true;
    return originHost === reqHost;
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos verifySameOrigin]:', err?.message || err);
    return false;
  }
}

function isAuthorizedForBackupPhotos(user: any): boolean {
  if (!user || user.isActive === false) return false;
  const level = Number(user.level) || 3;
  const role = String(user.role || '');
  const usernameUpper = String(user.username || '').toUpperCase();
  const allowedTabs = Array.isArray(user.allowedTabs) ? user.allowedTabs : [];

  return Boolean(
    level === 1 ||
      role === 'super_admin' ||
      role === 'school_manager' ||
      role === 'education_manager' ||
      role === 'education_officer' ||
      user.canBackup === true ||
      usernameUpper === 'SADEGH' ||
      usernameUpper === 'SHAH' ||
      allowedTabs.includes('backup')
  );
}

async function requirePhotoAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await resolveCallerUser(req);
    if (!user) {
      return res.status(401).json({ success: false, message: 'احراز هویت الزامی است.' });
    }
    if (!isAuthorizedForBackupPhotos(user)) {
      return res.status(403).json({
        success: false,
        message: 'دسترسی غیرمجاز: مدیریت عکس کاربران فقط برای مدیران مجاز بخش پشتیبانی است.',
      });
    }
    if (
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      !verifySameOriginForCookieMutation(req)
    ) {
      return res.status(403).json({ success: false, message: 'درخواست نامعتبر (عدم تطابق مبدا).' });
    }
    (req as any).user = user;
    next();
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos requirePhotoAdmin]:', err?.message || err);
    return res.status(500).json({ success: false, message: 'خطای داخلی در بررسی دسترسی.' });
  }
}

function pushMapArray<K, V>(map: Map<K, V[]>, key: K, val: V): void {
  const existing = map.get(key);
  if (existing) {
    if (!existing.includes(val)) existing.push(val);
  } else {
    map.set(key, [val]);
  }
}

/**
 * 30-second in-memory cache of minimal student fields for national ID matching.
 */
async function getStudentDirectoryCache(caller: any, forceRefresh = false): Promise<StudentDirectoryCache> {
  const now = Date.now();
  if (!forceRefresh && studentDirCache && now - studentDirCache.loadedAt < STUDENT_DIR_CACHE_TTL_MS) {
    return studentDirCache;
  }
  if (studentDirInFlight) {
    return studentDirInFlight;
  }

  studentDirInFlight = (async () => {
    try {
      const students = await serverQueryCollection('students', caller);
      const list: MinimalStudentRecord[] = [];
      const byId = new Map<string, MinimalStudentRecord>();
      const byExactCode = new Map<string, MinimalStudentRecord[]>();
      const byPadded10 = new Map<string, MinimalStudentRecord[]>();
      const byStripped = new Map<string, MinimalStudentRecord[]>();

      for (const s of students || []) {
        if (!s || !s.id || s.isDeleted || s.status === 'deleted') continue;
        const id = String(s.id);
        const name = String(
          s.name || `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'بدون نام'
        );
        const primaryNationalId = String(
          s.nationalId || s.national_id || s.nationalCode || s.national_code || ''
        ).trim();
        const studentCode = String(s.studentCode || s.student_code || '').trim();
        const grade = String(s.grade || '').trim();
        const isActive = s.isActive !== false && s.status !== 'inactive';

        const normalizedCodes = Array.from(
          new Set(
            [s.nationalId, s.national_id, s.nationalCode, s.national_code]
              .filter(Boolean)
              .map((v) => normalizeDigitsForMatch(String(v)).replace(/[\s\-_]+/g, ''))
              .filter(Boolean)
          )
        );

        const rec: MinimalStudentRecord = {
          id,
          name,
          nationalId: primaryNationalId,
          studentCode,
          grade,
          isActive,
          normalizedCodes,
        };
        list.push(rec);
        byId.set(id, rec);

        for (const c of normalizedCodes) {
          pushMapArray(byExactCode, c, rec);
          if (/^\d{6,10}$/.test(c)) {
            pushMapArray(byPadded10, c.padStart(10, '0'), rec);
            const stripped = c.replace(/^0+/, '');
            if (stripped) pushMapArray(byStripped, stripped, rec);
          }
        }
      }

      list.sort((a, b) => a.name.localeCompare(b.name, 'fa'));

      const cache: StudentDirectoryCache = {
        loadedAt: Date.now(),
        list,
        byId,
        byExactCode,
        byPadded10,
        byStripped,
      };
      studentDirCache = cache;
      return cache;
    } catch (err: any) {
      console.error('[STORAGE_FAILURE] [userPhotos getStudentDirectoryCache]:', err?.message || err);
      throw err;
    } finally {
      studentDirInFlight = null;
    }
  })();

  return studentDirInFlight;
}

function matchStudentInCache(cache: StudentDirectoryCache, rawCode: string): MinimalStudentRecord | null {
  const cleanCode = normalizeDigitsForMatch(rawCode).replace(/[\s\-_]+/g, '');
  if (!cleanCode) return null;

  // 1. Exact match
  const exact = cache.byExactCode.get(cleanCode);
  if (exact && exact.length === 1) return exact[0];

  // 2. Leading-zero padded / stripped 6-10 digit match
  if (/^\d{6,10}$/.test(cleanCode)) {
    const padded = cleanCode.padStart(10, '0');
    const stripped = cleanCode.replace(/^0+/, '');
    const candidates = new Map<string, MinimalStudentRecord>();
    for (const r of cache.byPadded10.get(padded) || []) candidates.set(r.id, r);
    if (stripped) {
      for (const r of cache.byStripped.get(stripped) || []) candidates.set(r.id, r);
    }
    if (candidates.size === 1) {
      return Array.from(candidates.values())[0];
    }
  }

  return null;
}

function parseImageDataUrl(dataUrl: string): Buffer | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const base64Marker = ';base64,';
  const idx = trimmed.indexOf(base64Marker);
  const rawBase64 =
    idx !== -1 && trimmed.startsWith('data:image/')
      ? trimmed.substring(idx + base64Marker.length)
      : '';
  if (!rawBase64) return null;
  try {
    const buf = Buffer.from(rawBase64, 'base64');
    return buf.length > 0 ? buf : null;
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos parseImageDataUrl]:', err?.message || err);
    return null;
  }
}

const uploadBatchMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_RAW_BYTES,
    files: MAX_BATCH_FILES,
  },
}).array('photos', MAX_BATCH_FILES);

function runMulterBatch(req: Request, res: Response, next: NextFunction) {
  const t0 = Date.now();
  (req as any)._photoTimingStart = t0;
  uploadBatchMiddleware(req, res, (err: any) => {
    (req as any)._photoParseMs = Date.now() - t0;
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({
          success: false,
          message: `حجم یکی از فایل‌ها از سقف مجاز (${Math.round(MAX_UPLOAD_RAW_BYTES / (1024 * 1024))} مگابایت) بیشتر است.`,
        });
      }
      if (err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({
          success: false,
          message: `حداکثر ${MAX_BATCH_FILES} عکس در هر بسته قابل ارسال است.`,
        });
      }
      console.error('[STORAGE_FAILURE] [userPhotos multer]:', err?.message || err);
      return res.status(400).json({
        success: false,
        message: 'خطا در دریافت فایل‌های ارسالی.',
      });
    }
    next();
  });
}

function buildStudentLookupMap(cache: StudentDirectoryCache) {
  const map = new Map<string, { name: string; grade: string; nationalId: string }>();
  for (const s of cache.list) {
    map.set(s.id, { name: s.name, grade: s.grade, nationalId: s.nationalId });
  }
  return map;
}

/**
 * GET /api/user-photos/status
 * Returns storage info and list of stored student photo metadata (NEVER selects image_data).
 */
router.get('/status', requirePhotoAdmin, async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const caller = (req as any).user;
    let studentLookup: Map<string, { name: string; grade: string; nationalId: string }> | undefined;
    try {
      const cache = await getStudentDirectoryCache(caller);
      studentLookup = buildStudentLookupMap(cache);
    } catch (err: any) {
      console.error('[STORAGE_FAILURE] [userPhotos status studentLookup]:', err?.message || err);
    }
    const status = await userPhotoVault.getStatusAsync(studentLookup);
    return res.json({ success: true, ...status });
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos GET /status]:', err?.message || err);
    return res.status(500).json({
      success: false,
      message: err?.message || 'خطا در دریافت وضعیت عکس‌ها از MySQL',
    });
  }
});

/**
 * GET /api/user-photos/students
 * Returns minimal student directory (cached 30s) for filename matching and manual assignment.
 */
router.get('/students', requirePhotoAdmin, async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const caller = (req as any).user;
    const cache = await getStudentDirectoryCache(caller);
    const minimal = cache.list.map((s) => ({
      id: s.id,
      name: s.name,
      nationalId: s.nationalId,
      studentCode: s.studentCode,
      grade: s.grade,
      isActive: s.isActive,
    }));
    return res.json({ success: true, students: minimal });
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos GET /students]:', err?.message || err);
    return res.status(500).json({
      success: false,
      message: err?.message || 'خطا در دریافت لیست طلاب',
    });
  }
});

/**
 * POST /api/user-photos/upload-batch
 * Accepts multipart/form-data (`photos`, up to 20 files; optional `studentId` or JSON `studentIds`).
 * Persists matched photos in ONE transactional multi-row UPSERT to MySQL `student_photos`.
 */
router.post('/upload-batch', requirePhotoAdmin, runMulterBatch, async (req: Request, res: Response) => {
  setNoStore(res);
  const tStart = (req as any)._photoTimingStart || Date.now();
  const parseMs = (req as any)._photoParseMs ?? 0;

  try {
    const caller = (req as any).user;
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      return res.status(400).json({ success: false, message: 'هیچ فایل تصویری ارسال نشده است.' });
    }

    const tDirStart = Date.now();
    const cache = await getStudentDirectoryCache(caller);
    const dirMs = Date.now() - tDirStart;

    let explicitStudentIds: Array<string | null> = [];
    if (typeof req.body?.studentIds === 'string' && req.body.studentIds.trim()) {
      try {
        const parsed = JSON.parse(req.body.studentIds);
        if (Array.isArray(parsed)) {
          explicitStudentIds = parsed.map((v) => (v ? String(v).trim() : null));
        }
      } catch (err: any) {
        console.error('[STORAGE_FAILURE] [userPhotos upload-batch parse studentIds]:', err?.message || err);
      }
    }
    const singleStudentId =
      typeof req.body?.studentId === 'string' && req.body.studentId.trim()
        ? req.body.studentId.trim()
        : null;

    const limits = userPhotoVault.getLimits();

    type BatchOutItem = {
      fileName: string;
      status: 'matched' | 'unmatched' | 'failed';
      studentId?: string;
      nationalId?: string;
      studentName?: string;
      replacedPrevious?: boolean;
      photo?: any;
      photoUrl?: string;
      extractedCode?: string;
      message?: string;
    };

    const tValStart = Date.now();
    const results: Array<BatchOutItem | null> = new Array(files.length).fill(null);
    const pendingSave: Array<{
      index: number;
      fileName: string;
      student: MinimalStudentRecord;
      item: BatchSaveInputItem;
    }> = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const fileName = String(f.originalname || `photo_${i + 1}`).slice(0, 200);
      const buf = f.buffer;

      if (!buf || buf.length === 0) {
        results[i] = { fileName, status: 'failed', message: 'فایل تصویر خالی است.' };
        continue;
      }
      if (buf.length > limits.maxRowBytes) {
        results[i] = {
          fileName,
          status: 'failed',
          message: `حجم فایل (${Math.round(buf.length / 1024)} KB) از سقف مجاز سرور (${Math.round(limits.maxRowBytes / 1024)} KB) بیشتر است.`,
        };
        continue;
      }

      const detected = detectImageMimeFromBuffer(buf);
      if (!detected) {
        results[i] = {
          fileName,
          status: 'failed',
          message: 'فرمت تصویر مجاز نیست (فقط JPG, PNG و WebP پشتیبانی می‌شوند).',
        };
        continue;
      }

      const explicitId =
        explicitStudentIds[i] || (files.length === 1 && singleStudentId ? singleStudentId : null);

      let matched: MinimalStudentRecord | null = null;
      let extractedCode = '';
      if (explicitId) {
        matched = cache.byId.get(explicitId) || null;
        if (!matched) {
          results[i] = { fileName, status: 'failed', message: 'طلبه انتخاب‌شده یافت نشد.' };
          continue;
        }
      } else {
        extractedCode = extractNationalIdFromFilename(fileName);
        matched = matchStudentInCache(cache, extractedCode);
        if (!matched) {
          results[i] = {
            fileName,
            status: 'unmatched',
            extractedCode,
            message: 'طلبه مطابق با کدملی نام فایل یافت نشد.',
          };
          continue;
        }
      }

      pendingSave.push({
        index: i,
        fileName,
        student: matched,
        item: {
          studentId: matched.id,
          nationalId: matched.nationalId,
          mimeType: detected.mimeType,
          ext: detected.ext,
          buffer: buf,
          originalFileName: fileName,
        },
      });
    }
    const validateMs = Date.now() - tValStart;

    let saveMs = 0;
    if (pendingSave.length > 0) {
      const tSaveStart = Date.now();
      try {
        const savedRows = await userPhotoVault.savePhotosBatch(pendingSave.map((p) => p.item));
        saveMs = Date.now() - tSaveStart;

        const savedByStudentId = new Map(savedRows.map((r) => [r.studentId, r]));
        const clientIp = getClientIp(req);

        for (const p of pendingSave) {
          const saved = savedByStudentId.get(p.student.id);
          if (!saved) {
            results[p.index] = {
              fileName: p.fileName,
              status: 'failed',
              message: 'خطا در ثبت نتیجه ذخیره‌سازی عکس.',
            };
            continue;
          }

          const photoUrl = `/api/user-photos/${encodeURIComponent(p.student.id)}?v=${saved.version}`;
          results[p.index] = {
            fileName: p.fileName,
            status: 'matched',
            studentId: p.student.id,
            nationalId: p.student.nationalId,
            studentName: p.student.name,
            replacedPrevious: saved.replacedPrevious,
            photo: {
              studentId: saved.studentId,
              nationalId: saved.nationalId,
              studentName: p.student.name,
              grade: p.student.grade,
              mimeType: saved.mimeType,
              ext: saved.ext,
              size: saved.size,
              originalSize: saved.originalSize,
              compressed: false,
              compressionStatus: saved.compressionStatus,
              etag: saved.etag,
              version: saved.version,
              updatedAt: saved.updatedAt,
            },
            photoUrl,
            message: saved.replacedPrevious
              ? 'عکس جدید ذخیره و جایگزین عکس قبلی شد.'
              : 'عکس با موفقیت ذخیره شد.',
          };

          logAuditNonBlocking({
            userId: String(caller.id || caller.userId || ''),
            username: String(caller.username || ''),
            userName: String(caller.name || caller.username || ''),
            userRole: String(caller.role || ''),
            userLevel: Number(caller.level) || undefined,
            action: saved.replacedPrevious ? 'STUDENT_PHOTO_REPLACE' : 'STUDENT_PHOTO_UPLOAD',
            actionType: saved.replacedPrevious ? 'update' : 'create',
            entityType: 'student_photo',
            entityId: p.student.id,
            entityName: p.student.name,
            description: saved.replacedPrevious
              ? `جایگزینی عکس طلبه ${p.student.name} (${Math.round(saved.size / 1024)} KB)`
              : `بارگذاری عکس طلبه ${p.student.name} (${Math.round(saved.size / 1024)} KB)`,
            ipAddress: clientIp,
          });
        }
      } catch (saveErr: any) {
        saveMs = Date.now() - tSaveStart;
        console.error('[STORAGE_FAILURE] [userPhotos upload-batch savePhotosBatch]:', saveErr?.message || saveErr);
        for (const p of pendingSave) {
          results[p.index] = {
            fileName: p.fileName,
            status: 'failed',
            message: saveErr?.message || 'خطا در ذخیره‌سازی عکس در پایگاه داده MySQL.',
          };
        }
      }
    }

    const totalMs = Date.now() - tStart;
    console.log(
      `[PHOTO_TIMING] upload-batch files=${files.length} saved=${pendingSave.length} parseMs=${parseMs} dirMs=${dirMs} validateMs=${validateMs} saveBatchMs=${saveMs} totalMs=${totalMs}`
    );

    const finalResults = results.filter(Boolean) as BatchOutItem[];
    return res.status(200).json({
      success: true,
      results: finalResults,
    });
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos POST /upload-batch]:', err?.message || err);
    return res.status(500).json({
      success: false,
      message: err?.message || 'خطا در پردازش دسته عکس‌ها',
    });
  }
});

/**
 * Legacy POST /api/user-photos/upload (JSON + Base64)
 * Connected to MySQL `student_photos` so existing callers remain functional.
 */
router.post('/upload', requirePhotoAdmin, async (req: Request, res: Response) => {
  setNoStore(res);
  const tStart = Date.now();
  try {
    const caller = (req as any).user;
    const { studentId: explicitStudentId, fileName, dataUrl } = req.body || {};

    if (!fileName || typeof fileName !== 'string') {
      return res.status(400).json({ success: false, message: 'نام فایل تصویر ارسال نشده است.' });
    }
    const rawBuffer = parseImageDataUrl(dataUrl);
    if (!rawBuffer) {
      return res.status(400).json({ success: false, message: 'محتوای تصویر نامعتبر است.' });
    }
    const limits = userPhotoVault.getLimits();
    if (rawBuffer.length > limits.maxRowBytes) {
      return res.status(413).json({
        success: false,
        message: `حجم فایل تصویر بیش از حد مجاز (${Math.round(limits.maxRowBytes / 1024)} KB) است.`,
      });
    }

    const detected = detectImageMimeFromBuffer(rawBuffer);
    if (!detected) {
      return res.status(400).json({
        success: false,
        message: 'فرمت فایل تصویر مجاز نیست (فقط JPG, PNG و WebP پشتیبانی می‌شوند).',
      });
    }

    const tDirStart = Date.now();
    const cache = await getStudentDirectoryCache(caller);
    const dirMs = Date.now() - tDirStart;

    let matched: MinimalStudentRecord | null = null;
    if (explicitStudentId && typeof explicitStudentId === 'string') {
      matched = cache.byId.get(explicitStudentId.trim()) || null;
      if (!matched) {
        return res.status(404).json({ success: false, message: 'طلبه انتخاب‌شده یافت نشد.' });
      }
    } else {
      const codeFromName = extractNationalIdFromFilename(fileName);
      matched = matchStudentInCache(cache, codeFromName);
      if (!matched) {
        return res.status(200).json({
          success: false,
          unmatched: true,
          fileName,
          extractedCode: codeFromName,
          message: 'طلبه مطابق با کدملی نام فایل یافت نشد.',
        });
      }
    }

    const tSaveStart = Date.now();
    const { meta, replacedPrevious } = await userPhotoVault.savePhotoImmediate({
      studentId: matched.id,
      nationalId: matched.nationalId,
      studentName: matched.name,
      grade: matched.grade,
      originalFileName: fileName.slice(0, 200),
      buffer: rawBuffer,
      mimeType: detected.mimeType,
      ext: detected.ext,
    });
    const saveMs = Date.now() - tSaveStart;

    logAuditNonBlocking({
      userId: String(caller.id || caller.userId || ''),
      username: String(caller.username || ''),
      userName: String(caller.name || caller.username || ''),
      userRole: String(caller.role || ''),
      userLevel: Number(caller.level) || undefined,
      action: replacedPrevious ? 'STUDENT_PHOTO_REPLACE' : 'STUDENT_PHOTO_UPLOAD',
      actionType: replacedPrevious ? 'update' : 'create',
      entityType: 'student_photo',
      entityId: matched.id,
      entityName: matched.name,
      description: replacedPrevious
        ? `جایگزینی عکس طلبه ${matched.name} (${Math.round(meta.size / 1024)} KB)`
        : `بارگذاری عکس طلبه ${matched.name} (${Math.round(meta.size / 1024)} KB)`,
      ipAddress: getClientIp(req),
    });

    console.log(
      `[PHOTO_TIMING] upload-legacy bytes=${rawBuffer.length} dirMs=${dirMs} saveMs=${saveMs} totalMs=${Date.now() - tStart}`
    );

    return res.status(200).json({
      success: true,
      replacedPrevious,
      photo: meta,
      photoUrl: `/api/user-photos/${encodeURIComponent(matched.id)}?v=${meta.version}`,
      message: replacedPrevious
        ? 'عکس جدید ذخیره و جایگزین عکس قبلی شد.'
        : 'عکس با موفقیت ذخیره شد.',
    });
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos POST /upload]:', err?.message || err);
    return res.status(500).json({ success: false, message: err?.message || 'خطا در ذخیره‌سازی عکس' });
  }
});

/**
 * GET /api/user-photos/download-all
 * Streams ALL stored student photos as a ZIP via `archiver` in bounded batches of 20 rows.
 */
router.get('/download-all', requirePhotoAdmin, async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const totalCount = await userPhotoVault.countPhotosAsync();
    if (totalCount === 0) {
      return res.status(404).json({
        success: false,
        message: 'هنوز هیچ عکسی برای دانلود ثبت نشده است.',
      });
    }

    const caller = (req as any).user;
    let studentLookup: Map<string, { name: string; grade: string; nationalId: string }> | undefined;
    try {
      const cache = await getStudentDirectoryCache(caller);
      studentLookup = buildStudentLookupMap(cache);
    } catch (err: any) {
      console.error('[STORAGE_FAILURE] [userPhotos download-all studentLookup]:', err?.message || err);
    }

    const dateTag = new Date().toISOString().slice(0, 10);
    const outFileName = `hosoon-student-photos-${dateTag}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${outFileName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const { ZipArchive } = await import('archiver');
    const archive = new ZipArchive({ store: true });
    let clientClosed = false;

    req.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
        archive.abort();
      }
    });

    archive.on('warning', (warn: any) => {
      console.warn('[STORAGE_FAILURE] [userPhotos download-all warning]:', warn?.message || warn);
    });

    archive.on('error', (archErr: any) => {
      console.error('[STORAGE_FAILURE] [userPhotos download-all archive error]:', archErr?.message || archErr);
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: 'خطا در ساخت فایل فشرده عکس‌ها' });
      } else if (!res.writableEnded) {
        res.end();
      }
    });

    archive.pipe(res);

    const usedNames = new Set<string>();
    const manifest: Array<{
      fileName: string;
      studentId: string;
      nationalId: string;
      studentName: string;
      grade?: string;
      sizeBytes: number;
      originalSizeBytes: number;
      compressed: boolean;
      updatedAt: string;
    }> = [];

    const EXPORT_BATCH_SIZE = 20;
    let offset = 0;

    while (!clientClosed) {
      const batch = await userPhotoVault.readPhotosBatchForExport(EXPORT_BATCH_SIZE, offset);
      if (!batch || batch.length === 0) break;

      for (const row of batch) {
        if (clientClosed) break;
        const stInfo = studentLookup?.get(row.studentId);
        const rawBase = row.nationalId || stInfo?.nationalId || row.studentId;
        const baseName = sanitizeZipEntryName(rawBase, 'student');
        const ext = (row.ext || 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
        let zipName = `${baseName}.${ext}`;
        let counter = 2;
        while (usedNames.has(zipName.toLowerCase())) {
          zipName = `${baseName}_${counter}.${ext}`;
          counter++;
        }
        usedNames.add(zipName.toLowerCase());

        archive.append(row.buffer, { name: zipName });
        manifest.push({
          fileName: zipName,
          studentId: row.studentId,
          nationalId: row.nationalId || stInfo?.nationalId || '',
          studentName: stInfo?.name || row.nationalId || row.studentId,
          grade: stInfo?.grade || '',
          sizeBytes: row.size,
          originalSizeBytes: row.originalSize,
          compressed: row.compressed,
          updatedAt: row.updatedAt,
        });
      }

      if (batch.length < EXPORT_BATCH_SIZE) break;
      offset += batch.length;
    }

    if (clientClosed) return;

    archive.append(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          totalPhotos: manifest.length,
          photos: manifest,
        },
        null,
        2
      ),
      { name: 'manifest.json' }
    );

    await archive.finalize();
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos GET /download-all]:', err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: err?.message || 'خطا در ساخت فایل فشرده عکس‌ها',
      });
    }
    if (!res.writableEnded) res.end();
  }
});

/**
 * Shared handler to serve a single student photo from MySQL (backed by 30 MB LRU).
 * Mounted on BOTH `/image/:studentId` (backward compat) and `/:studentId`.
 */
async function handleServePhoto(req: Request, res: Response) {
  try {
    const user = await resolveCallerUser(req);
    if (!user || user.isActive === false) {
      return res.status(401).json({ success: false, message: 'احراز هویت الزامی است.' });
    }

    const studentId = String(req.params.studentId || '').trim();
    if (!studentId || studentId.length > 150) {
      return res.status(400).json({ success: false, message: 'شناسه طلبه نامعتبر است.' });
    }

    // Row-level permission check for student-level accounts
    if (isStudentLevelUser(user) && !isAuthorizedForBackupPhotos(user)) {
      if (isRegularStudentUser(user)) {
        const ownIds = [user.studentId, user.linkedStudentId, user.id, user.userId]
          .filter(Boolean)
          .map((x: any) => String(x).trim());
        if (!ownIds.includes(studentId)) {
          return res.status(403).json({
            success: false,
            message: 'دسترسی به تصویر سایر طلاب مجاز نیست.',
          });
        }
      } else {
        const visibleStudents = await serverQueryCollection('students', user);
        const canSee = (visibleStudents || []).some((s: any) => String(s?.id) === studentId);
        if (!canSee) {
          return res.status(403).json({
            success: false,
            message: 'دسترسی به تصویر این طلبه مجاز نیست.',
          });
        }
      }
    }

    const found = await userPhotoVault.getPhotoBufferAsync(studentId);
    if (!found) {
      return res.status(404).json({ success: false, message: 'عکسی یافت نشد.' });
    }

    const etag = `"${found.meta.etag}"`;
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    res.setHeader('Content-Type', found.meta.mimeType || 'image/jpeg');
    res.setHeader('Content-Length', String(found.buffer.length));
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('ETag', etag);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(found.buffer);
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos serve photo]:', err?.message || err);
    return res.status(500).json({ success: false, message: err?.message || 'خطا در نمایش تصویر' });
  }
}

router.get('/image/:studentId', handleServePhoto);
router.get('/:studentId', handleServePhoto);

/**
 * DELETE /api/user-photos/:studentId
 * Deletes a student's photo row from MySQL `student_photos`.
 */
router.delete('/:studentId', requirePhotoAdmin, async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const caller = (req as any).user;
    const studentId = String(req.params.studentId || '').trim();
    if (!studentId || studentId.length > 150) {
      return res.status(400).json({ success: false, message: 'شناسه طلبه نامعتبر است.' });
    }
    const deleted = await userPhotoVault.deletePhoto(studentId);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'عکسی برای این طلبه ثبت نشده است.' });
    }

    logAuditNonBlocking({
      userId: String(caller.id || caller.userId || ''),
      username: String(caller.username || ''),
      userName: String(caller.name || caller.username || ''),
      userRole: String(caller.role || ''),
      userLevel: Number(caller.level) || undefined,
      action: 'STUDENT_PHOTO_DELETE',
      actionType: 'delete',
      entityType: 'student_photo',
      entityId: studentId,
      description: `حذف عکس طلبه با شناسه ${studentId}`,
      ipAddress: getClientIp(req),
    });

    return res.json({ success: true, message: 'عکس طلبه حذف شد.' });
  } catch (err: any) {
    console.error('[STORAGE_FAILURE] [userPhotos DELETE /:studentId]:', err?.message || err);
    return res.status(500).json({ success: false, message: err?.message || 'خطا در حذف عکس' });
  }
});

export default router;
