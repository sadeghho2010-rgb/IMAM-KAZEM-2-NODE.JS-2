import { Router, Request, Response, NextFunction } from 'express';
import JSZip from 'jszip';
import { verifyAccessToken, fetchUserByUsername, fetchAllUsersFromStorage } from '../lib/serverAuth';
import {
  userPhotoVault,
  detectImageMimeFromBuffer,
  extractNationalIdFromFilename,
  normalizeDigitsForMatch,
  sanitizeZipEntryName,
  MAX_UPLOAD_RAW_BYTES,
} from '../lib/userPhotoStore';
import { serverQueryCollection, isStudentLevelUser, isRegularStudentUser } from '../lib/serverDataApi';

const router = Router();

// Anti-stale cache headers for management endpoints
const setNoStore = (res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
};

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
  } catch {
    // Use decoded token payload if storage lookup fails
  }
  return decoded;
}

function verifySameOriginForCookieMutation(req: Request): boolean {
  // Requests carrying an explicit Bearer token are immune to ambient cookie CSRF
  if (req.headers.authorization?.startsWith('Bearer ')) return true;
  const origin = req.headers.origin;
  if (!origin) return true; // Same-origin non-CORS or server tool
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    if (!reqHost) return true;
    return originHost === reqHost;
  } catch {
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
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !verifySameOriginForCookieMutation(req)) {
    return res.status(403).json({ success: false, message: 'درخواست نامعتبر (عدم تطابق مبدا).' });
  }
  (req as any).user = user;
  next();
}

function matchStudentByNationalId(students: any[], rawCode: string): any | null {
  const cleanCode = normalizeDigitsForMatch(rawCode).replace(/[\s\-_]+/g, '');
  if (!cleanCode) return null;

  const getCodes = (s: any): string[] =>
    [s.nationalId, s.national_id, s.nationalCode, s.national_code]
      .filter(Boolean)
      .map((v) => normalizeDigitsForMatch(String(v)).replace(/[\s\-_]+/g, ''))
      .filter(Boolean);

  // 1. Exact match
  const exactMatches = students.filter((s) => getCodes(s).includes(cleanCode));
  if (exactMatches.length === 1) return exactMatches[0];

  // 2. Leading-zero padded 10-digit match (e.g. "12345678" vs "0012345678")
  if (/^\d{6,10}$/.test(cleanCode)) {
    const padded = cleanCode.padStart(10, '0');
    const stripped = cleanCode.replace(/^0+/, '');
    const fuzzyMatches = students.filter((s) =>
      getCodes(s).some((c) => {
        if (!/^\d{6,10}$/.test(c)) return false;
        return c.padStart(10, '0') === padded || c.replace(/^0+/, '') === stripped;
      })
    );
    if (fuzzyMatches.length === 1) return fuzzyMatches[0];
  }

  return null;
}

function parseImageDataUrl(dataUrl: string): Buffer | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const base64Marker = ';base64,';
  const idx = trimmed.indexOf(base64Marker);
  const rawBase64 = idx !== -1 && trimmed.startsWith('data:image/')
    ? trimmed.substring(idx + base64Marker.length)
    : '';
  if (!rawBase64) return null;
  try {
    const buf = Buffer.from(rawBase64, 'base64');
    return buf.length > 0 ? buf : null;
  } catch {
    return null;
  }
}

/**
 * GET /api/user-photos/status
 * Returns storage info and list of stored student photo metadata (zero raw bytes).
 */
router.get('/status', requirePhotoAdmin, (_req: Request, res: Response) => {
  setNoStore(res);
  try {
    const status = userPhotoVault.getStatus();
    return res.json({ success: true, ...status });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'خطا در دریافت وضعیت عکس‌ها' });
  }
});

/**
 * GET /api/user-photos/students
 * Returns minimal student directory for filename matching and manual photo assignment.
 */
router.get('/students', requirePhotoAdmin, async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const caller = (req as any).user;
    const students = await serverQueryCollection('students', caller);
    const minimal = (students || [])
      .filter((s: any) => s && s.id && !s.isDeleted && s.status !== 'deleted')
      .map((s: any) => ({
        id: String(s.id),
        name: String(s.name || `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'بدون نام'),
        nationalId: String(s.nationalId || s.national_id || s.nationalCode || '').trim(),
        studentCode: String(s.studentCode || s.student_code || '').trim(),
        grade: String(s.grade || '').trim(),
        isActive: s.isActive !== false && s.status !== 'inactive',
      }))
      .sort((a: any, b: any) => a.name.localeCompare(b.name, 'fa'));
    return res.json({ success: true, students: minimal });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'خطا در دریافت لیست طلاب' });
  }
});

/**
 * POST /api/user-photos/upload
 * Uploads a single student photo:
 * - Resolves student either by explicit `studentId` or auto-matched via filename national ID.
 * - Immediately saves the original image into the single in-RAM packed file.
 * - Replaces and deletes any previous photo for the same student.
 * - Queues non-blocking background compression to <= 320 KB if larger.
 */
router.post('/upload', requirePhotoAdmin, async (req: Request, res: Response) => {
  setNoStore(res);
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
    if (rawBuffer.length > MAX_UPLOAD_RAW_BYTES) {
      return res.status(413).json({
        success: false,
        message: 'حجم فایل تصویر بیش از حد مجاز (۱۵ مگابایت) است.',
      });
    }

    const detected = detectImageMimeFromBuffer(rawBuffer);
    if (!detected) {
      return res.status(400).json({
        success: false,
        message: 'فرمت فایل تصویر معتبر یا پشتیبانی‌شده نیست (فقط JPG, PNG, WebP, GIF, AVIF, TIFF, HEIC, BMP مجاز است).',
      });
    }

    const allStudents = await serverQueryCollection('students', caller);
    const activeList = (allStudents || []).filter((s: any) => s && s.id && !s.isDeleted && s.status !== 'deleted');

    let matchedStudent: any = null;
    if (explicitStudentId && typeof explicitStudentId === 'string') {
      matchedStudent = activeList.find((s: any) => String(s.id) === explicitStudentId.trim());
      if (!matchedStudent) {
        return res.status(404).json({ success: false, message: 'طلبه انتخاب‌شده یافت نشد.' });
      }
    } else {
      const codeFromName = extractNationalIdFromFilename(fileName);
      matchedStudent = matchStudentByNationalId(activeList, codeFromName);
      if (!matchedStudent) {
        return res.status(200).json({
          success: false,
          unmatched: true,
          fileName,
          extractedCode: codeFromName,
          message: 'طلبه مطابق با کدملی نام فایل یافت نشد.',
        });
      }
    }

    const studentId = String(matchedStudent.id);
    const nationalId = String(
      matchedStudent.nationalId || matchedStudent.national_id || matchedStudent.nationalCode || ''
    ).trim();
    const studentName = String(
      matchedStudent.name || `${matchedStudent.firstName || ''} ${matchedStudent.lastName || ''}`.trim() || 'بدون نام'
    );
    const grade = String(matchedStudent.grade || '').trim();

    const { meta, replacedPrevious } = await userPhotoVault.savePhotoImmediate({
      studentId,
      nationalId,
      studentName,
      grade,
      originalFileName: fileName.slice(0, 200),
      buffer: rawBuffer,
      mimeType: detected.mimeType,
      ext: detected.ext,
    });

    return res.status(200).json({
      success: true,
      replacedPrevious,
      photo: meta,
      photoUrl: `/api/user-photos/image/${encodeURIComponent(studentId)}?v=${meta.version}`,
      message: replacedPrevious
        ? 'عکس جدید ذخیره و جایگزین عکس قبلی شد.'
        : 'عکس با موفقیت ذخیره شد.',
    });
  } catch (err: any) {
    console.error('[UserPhotos Upload Error]:', err);
    return res.status(500).json({ success: false, message: err?.message || 'خطا در ذخیره‌سازی عکس' });
  }
});

/**
 * DELETE /api/user-photos/:studentId
 * Removes a student's photo from the single in-RAM packed file.
 */
router.delete('/:studentId', requirePhotoAdmin, async (req: Request, res: Response) => {
  setNoStore(res);
  try {
    const studentId = String(req.params.studentId || '').trim();
    if (!studentId || studentId.length > 150) {
      return res.status(400).json({ success: false, message: 'شناسه طلبه نامعتبر است.' });
    }
    const deleted = await userPhotoVault.deletePhoto(studentId);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'عکسی برای این طلبه ثبت نشده است.' });
    }
    return res.json({ success: true, message: 'عکس طلبه حذف شد.' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'خطا در حذف عکس' });
  }
});

/**
 * GET /api/user-photos/download-all
 * Exports ALL stored student photos as a SINGLE `.zip` file.
 * Files inside the zip are named `{nationalId}.{ext}` so re-uploading them
 * automatically restores every student's photo cleanly!
 */
router.get('/download-all', requirePhotoAdmin, async (_req: Request, res: Response) => {
  setNoStore(res);
  try {
    const all = userPhotoVault.getAllPhotosForExport();
    if (all.length === 0) {
      return res.status(404).json({ success: false, message: 'هنوز هیچ عکسی برای دانلود ثبت نشده است.' });
    }

    const zip = new JSZip();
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

    for (const { meta, buffer } of all) {
      const baseName = meta.nationalId
        ? sanitizeZipEntryName(meta.nationalId, meta.studentId)
        : sanitizeZipEntryName(meta.studentId, 'student');
      const ext = (meta.ext || 'jpg').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
      let zipName = `${baseName}.${ext}`;
      let counter = 2;
      while (usedNames.has(zipName.toLowerCase())) {
        zipName = `${baseName}_${counter}.${ext}`;
        counter++;
      }
      usedNames.add(zipName.toLowerCase());

      zip.file(zipName, buffer, { binary: true, compression: 'STORE' }); // images are already compressed
      manifest.push({
        fileName: zipName,
        studentId: meta.studentId,
        nationalId: meta.nationalId,
        studentName: meta.studentName,
        grade: meta.grade,
        sizeBytes: buffer.length,
        originalSizeBytes: meta.originalSize,
        compressed: meta.compressed,
        updatedAt: meta.updatedAt,
      });
    }

    zip.file(
      'manifest.json',
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          totalPhotos: manifest.length,
          photos: manifest,
        },
        null,
        2
      )
    );

    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
    const dateTag = new Date().toISOString().slice(0, 10);
    const outFileName = `hosoon-student-photos-${dateTag}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${outFileName}"`);
    res.setHeader('Content-Length', String(zipBuffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(zipBuffer);
  } catch (err: any) {
    console.error('[UserPhotos Export ZIP Error]:', err);
    return res.status(500).json({ success: false, message: err?.message || 'خطا در ساخت فایل فشرده عکس‌ها' });
  }
});

/**
 * GET /api/user-photos/image/:studentId
 * Serves a student's photo directly from the single in-RAM packed file.
 * Authenticated with safe row-level scoping (admins/staff/teachers see allowed students;
 * regular students see only their own photo).
 */
router.get('/image/:studentId', async (req: Request, res: Response) => {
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
          return res.status(403).json({ success: false, message: 'دسترسی به تصویر سایر طلاب مجاز نیست.' });
        }
      } else {
        // Class representative: allow if student is visible via existing student query authorization
        const visibleStudents = await serverQueryCollection('students', user);
        const canSee = (visibleStudents || []).some((s: any) => String(s?.id) === studentId);
        if (!canSee) {
          return res.status(403).json({ success: false, message: 'دسترسی به تصویر این طلبه مجاز نیست.' });
        }
      }
    }

    const found = userPhotoVault.getPhotoBuffer(studentId);
    if (!found) {
      return res.status(404).json({ success: false, message: 'عکسی یافت نشد.' });
    }

    const etag = `"photo-${encodeURIComponent(studentId)}-v${found.meta.version}"`;
    if (req.headers['if-none-match'] === etag) {
      return res.status(304).end();
    }

    res.setHeader('Content-Type', found.meta.mimeType || 'image/jpeg');
    res.setHeader('Content-Length', String(found.buffer.length));
    res.setHeader('Cache-Control', 'private, max-age=120');
    res.setHeader('ETag', etag);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(found.buffer);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'خطا در نمایش تصویر' });
  }
});

export default router;
