import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  UploadCloud,
  UserCheck,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  cn,
  compareStudentsByLastName,
  formatStudentDisplayName,
  resolveStudentDisplayNameFromList,
} from '../../lib/utils';

type CompressionStatus =
  | 'not_needed'
  | 'pending'
  | 'compressing'
  | 'compressed'
  | 'failed_kept_original';

interface StoredPhotoMeta {
  studentId: string;
  nationalId: string;
  studentName: string;
  grade?: string;
  originalFileName: string;
  mimeType: string;
  ext: string;
  size: number;
  originalSize: number;
  compressed: boolean;
  compressionStatus: CompressionStatus;
  compressionError?: string;
  width?: number;
  height?: number;
  version: number;
  updatedAt: string;
}

interface PhotoStatusResponse {
  success: boolean;
  storagePath: string;
  storageMode: 'mysql' | 'ram-shm' | 'tmp-fallback' | 'memory-only';
  storageDescription: string;
  tableReady?: boolean;
  tableError?: string | null;
  maxBytes: number;
  maxRowBytes?: number;
  maxAllowedPacketBytes?: number;
  lruBytes?: number;
  totalPhotos: number;
  totalBytes: number;
  totalOriginalBytes: number;
  packFileBytes: number;
  compressingCount: number;
  overLimitCount: number;
  updatedAt: string;
  photos: StoredPhotoMeta[];
}

interface MinimalStudent {
  id: string;
  name: string;
  nationalId: string;
  studentCode: string;
  grade: string;
  isActive: boolean;
}

interface UnmatchedItem {
  localId: string;
  file: File;
  previewUrl: string;
  extractedCode: string;
  selectedStudentId: string;
  searchQuery: string;
  uploading: boolean;
  error?: string;
}

interface UploadSummary {
  total: number;
  done: number;
  succeeded: number;
  replaced: number;
  unmatched: number;
  failed: number;
  active: boolean;
  errors: string[];
}

const MAX_BYTES = 320 * 1024;
const MAX_RAW_BYTES = 15 * 1024 * 1024;
const UPLOAD_BATCH_SIZE = 10;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function isAllowedImageFile(file: File): boolean {
  const mime = String(file.type || '').toLowerCase();
  if (mime) {
    return ALLOWED_MIME_TYPES.has(mime);
  }
  return /\.(jpe?g|png|webp)$/i.test(file.name || '');
}

function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  if (typeof window !== 'undefined') {
    const token =
      localStorage.getItem('auth_token') ||
      sessionStorage.getItem('auth_token') ||
      localStorage.getItem('access_token') ||
      sessionStorage.getItem('access_token') ||
      localStorage.getItem('token') ||
      sessionStorage.getItem('token');
    if (token) headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function normalizeDigits(input: string): string {
  if (!input) return '';
  return String(input)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF\u00A0]/g, '')
    .trim();
}

function extractNationalIdFromFilename(fileName: string): string {
  const withoutExt = String(fileName || '').replace(/\.[^.]+$/, '');
  return normalizeDigits(withoutExt).replace(/[\s\-_]+/g, '');
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '۰ بایت';
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 100) / 100} MB`;
}


function matchStudentByNationalId(students: MinimalStudent[], rawCode: string): MinimalStudent | null {
  const cleanCode = normalizeDigits(rawCode).replace(/[\s\-_]+/g, '');
  if (!cleanCode) return null;

  const normalizeStudentCode = (s: MinimalStudent) =>
    normalizeDigits(s.nationalId || '').replace(/[\s\-_]+/g, '');

  const exact = students.filter((s) => {
    const c = normalizeStudentCode(s);
    return c && c === cleanCode;
  });
  if (exact.length === 1) return exact[0];

  if (/^\d{6,10}$/.test(cleanCode)) {
    const padded = cleanCode.padStart(10, '0');
    const stripped = cleanCode.replace(/^0+/, '');
    const fuzzy = students.filter((s) => {
      const c = normalizeStudentCode(s);
      if (!c || !/^\d{6,10}$/.test(c)) return false;
      return c.padStart(10, '0') === padded || c.replace(/^0+/, '') === stripped;
    });
    if (fuzzy.length === 1) return fuzzy[0];
  }

  return null;
}

export default function UserPhotosManager() {
  const [status, setStatus] = useState<PhotoStatusResponse | null>(null);
  const [students, setStudents] = useState<MinimalStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [unmatched, setUnmatched] = useState<UnmatchedItem[]>([]);
  const [uploadSummary, setUploadSummary] = useState<UploadSummary | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'compressing' | 'compressed' | 'original' | 'fallback'>('all');

  const [deleteTarget, setDeleteTarget] = useState<StoredPhotoMeta | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [previewPhoto, setPreviewPhoto] = useState<StoredPhotoMeta | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const unmatchedRef = useRef<UnmatchedItem[]>([]);
  unmatchedRef.current = unmatched;

  const showToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  // Cleanup object URLs on unmount
  useEffect(() => {
    return () => {
      unmatchedRef.current.forEach((item) => {
        try {
          URL.revokeObjectURL(item.previewUrl);
        } catch {}
      });
    };
  }, []);

  const fetchStatus = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await fetch('/api/user-photos/status', {
        method: 'GET',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setStatus(json);
      } else if (!silent) {
        showToast('error', json?.message || 'خطا در دریافت وضعیت عکس‌ها');
      }
    } catch {
      if (!silent) showToast('error', 'ارتباط با سرور برای دریافت وضعیت عکس‌ها برقرار نشد.');
    } finally {
      setRefreshing(false);
    }
  }, [showToast]);

  const fetchStudents = useCallback(async () => {
    try {
      const res = await fetch('/api/user-photos/students', {
        method: 'GET',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && Array.isArray(json.students)) {
        setStudents(json.students);
      }
    } catch {
      // Handled softly
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      await Promise.all([fetchStatus(true), fetchStudents()]);
      if (mounted) setLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [fetchStatus, fetchStudents]);

  // Auto-poll while background compression is active
  useEffect(() => {
    if (!status || status.compressingCount <= 0) return;
    const timer = window.setInterval(() => {
      void fetchStatus(true);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [status?.compressingCount, fetchStatus]);

  const existingPhotoByStudentId = useMemo(() => {
    const map = new Map<string, StoredPhotoMeta>();
    (status?.photos || []).forEach((p) => map.set(p.studentId, p));
    return map;
  }, [status?.photos]);

  const uploadBatchMultipart = useCallback(
    async (items: Array<{ file: File; studentId?: string }>) => {
      const formData = new FormData();
      const studentIds = items.map((i) => i.studentId || null);
      for (const item of items) {
        formData.append('photos', item.file, item.file.name);
      }
      if (items.length === 1 && items[0].studentId) {
        formData.append('studentId', items[0].studentId);
      } else if (studentIds.some(Boolean)) {
        formData.append('studentIds', JSON.stringify(studentIds));
      }

      const res = await fetch('/api/user-photos/upload-batch', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      return { ok: res.ok, json };
    },
    []
  );

  const uploadSinglePhoto = useCallback(
    async (file: File, explicitStudentId?: string) => {
      const { ok, json } = await uploadBatchMultipart([{ file, studentId: explicitStudentId }]);
      const first = Array.isArray(json?.results) ? json.results[0] : null;
      if (ok && first && first.status === 'matched') {
        return {
          ok: true,
          json: {
            success: true,
            replacedPrevious: Boolean(first.replacedPrevious),
            photo: first.photo,
            photoUrl: first.photoUrl,
            message: first.message,
          },
        };
      }
      return {
        ok: false,
        json: {
          success: false,
          message: first?.message || json?.message || 'خطا در ذخیره‌سازی عکس',
        },
      };
    },
    [uploadBatchMultipart]
  );

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      const rawFiles = Array.from(fileList || []).filter((f) => f && f.size > 0);
      if (rawFiles.length === 0) return;

      // Ensure we have latest students directory
      let directory = students;
      if (directory.length === 0) {
        try {
          const res = await fetch('/api/user-photos/students', {
            headers: getAuthHeaders(),
            credentials: 'include',
          });
          const json = await res.json().catch(() => null);
          if (res.ok && json?.success && Array.isArray(json.students)) {
            directory = json.students;
            setStudents(directory);
          }
        } catch (err) {
          console.error('[STORAGE_FAILURE] [UserPhotosManager fetch students]:', err);
        }
      }

      const matchedQueue: Array<{ file: File; student: MinimalStudent }> = [];
      const newUnmatched: UnmatchedItem[] = [];
      const earlyErrors: string[] = [];

      for (const file of rawFiles) {
        if (!isAllowedImageFile(file)) {
          earlyErrors.push(`«${file.name}»: فقط فرمت‌های JPG, PNG و WebP مجاز هستند.`);
          continue;
        }
        if (file.size > MAX_RAW_BYTES) {
          earlyErrors.push(`«${file.name}»: حجم فایل بیش از ۱۵ مگابایت است.`);
          continue;
        }

        const code = extractNationalIdFromFilename(file.name);
        const match = matchStudentByNationalId(directory, code);
        if (match) {
          matchedQueue.push({ file, student: match });
        } else {
          newUnmatched.push({
            localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            file,
            previewUrl: URL.createObjectURL(file),
            extractedCode: code,
            selectedStudentId: '',
            searchQuery: '',
            uploading: false,
          });
        }
      }

      if (newUnmatched.length > 0) {
        setUnmatched((prev) => [...newUnmatched, ...prev]);
      }

      const summary: UploadSummary = {
        total: matchedQueue.length,
        done: 0,
        succeeded: 0,
        replaced: 0,
        unmatched: newUnmatched.length,
        failed: earlyErrors.length,
        active: matchedQueue.length > 0,
        errors: earlyErrors,
      };
      setUploadSummary({ ...summary });

      if (matchedQueue.length === 0) {
        if (newUnmatched.length > 0) {
          showToast(
            'info',
            `${newUnmatched.length} عکس از روی نام فایل شناسایی نشد؛ لطفاً در بخش پایین طلبه هر عکس را انتخاب کنید.`
          );
        } else if (earlyErrors.length > 0) {
          showToast('error', earlyErrors[0]);
        }
        return;
      }

      // Send multipart/form-data in batches of 10 sequentially, refreshing status after each batch
      for (let start = 0; start < matchedQueue.length; start += UPLOAD_BATCH_SIZE) {
        const batch = matchedQueue.slice(start, start + UPLOAD_BATCH_SIZE);
        try {
          const { ok, json } = await uploadBatchMultipart(
            batch.map((b) => ({ file: b.file, studentId: b.student.id }))
          );
          if (ok && json?.success && Array.isArray(json.results)) {
            const newlyUnmatched: UnmatchedItem[] = [];
            json.results.forEach((r: any, idx: number) => {
              const source = batch[idx];
              if (r?.status === 'matched') {
                summary.succeeded += 1;
                if (r.replacedPrevious) summary.replaced += 1;
              } else if (r?.status === 'unmatched' && source) {
                summary.unmatched += 1;
                newlyUnmatched.push({
                  localId: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                  file: source.file,
                  previewUrl: URL.createObjectURL(source.file),
                  extractedCode: r.extractedCode || '',
                  selectedStudentId: '',
                  searchQuery: '',
                  uploading: false,
                });
              } else {
                summary.failed += 1;
                summary.errors.push(
                  `«${r?.fileName || source?.file.name || 'عکس'}»: ${r?.message || 'خطا در ذخیره‌سازی'}`
                );
              }
            });
            if (newlyUnmatched.length > 0) {
              setUnmatched((prev) => [...newlyUnmatched, ...prev]);
            }
          } else {
            summary.failed += batch.length;
            summary.errors.push(json?.message || 'خطا در ارسال بسته عکس‌ها به سرور');
          }
        } catch (err) {
          console.error('[STORAGE_FAILURE] [UserPhotosManager upload batch]:', err);
          summary.failed += batch.length;
          summary.errors.push('خطا در ارتباط با سرور هنگام ارسال بسته عکس‌ها');
        } finally {
          summary.done += batch.length;
          setUploadSummary({ ...summary, errors: [...summary.errors] });
          await fetchStatus(true);
        }
      }

      summary.active = false;
      setUploadSummary({ ...summary, errors: [...summary.errors] });

      if (summary.succeeded > 0) {
        const extra =
          summary.unmatched > 0
            ? ` (${summary.unmatched} عکس نیازمند انتخاب دستی طلبه است)`
            : '';
        showToast(
          'success',
          `${summary.succeeded} عکس با موفقیت در MySQL ذخیره شد؛ فایل‌های بالای ۳۲۰KB در پشت‌پرده فشرده می‌شوند.${extra}`
        );
      } else if (summary.failed > 0) {
        showToast('error', summary.errors[0] || 'بارگذاری عکس‌ها ناموفق بود.');
      }
    },
    [students, uploadBatchMultipart, fetchStatus, showToast]
  );

  const handleAssignUnmatched = useCallback(
    async (localId: string) => {
      const item = unmatchedRef.current.find((u) => u.localId === localId);
      if (!item || !item.selectedStudentId) {
        showToast('error', 'لطفاً ابتدا طلبه مربوط به این عکس را انتخاب کنید.');
        return;
      }

      setUnmatched((prev) =>
        prev.map((u) => (u.localId === localId ? { ...u, uploading: true, error: undefined } : u))
      );

      try {
        const { ok, json } = await uploadSinglePhoto(item.file, item.selectedStudentId);
        if (ok && json?.success) {
          try {
            URL.revokeObjectURL(item.previewUrl);
          } catch {}
          setUnmatched((prev) => prev.filter((u) => u.localId !== localId));
          await fetchStatus(true);
          showToast(
            'success',
            json.replacedPrevious
              ? 'عکس ذخیره و جایگزین عکس قبلی طلبه شد.'
              : 'عکس با موفقیت برای طلبه ثبت شد.'
          );
        } else {
          setUnmatched((prev) =>
            prev.map((u) =>
              u.localId === localId
                ? { ...u, uploading: false, error: json?.message || 'خطا در ذخیره‌سازی عکس' }
                : u
            )
          );
        }
      } catch {
        setUnmatched((prev) =>
          prev.map((u) =>
            u.localId === localId
              ? { ...u, uploading: false, error: 'خطا در ارتباط با سرور' }
              : u
          )
        );
      }
    },
    [uploadSinglePhoto, fetchStatus, showToast]
  );

  const handleDismissUnmatched = useCallback((localId: string) => {
    setUnmatched((prev) => {
      const target = prev.find((u) => u.localId === localId);
      if (target) {
        try {
          URL.revokeObjectURL(target.previewUrl);
        } catch {}
      }
      return prev.filter((u) => u.localId !== localId);
    });
  }, []);

  const handleReplaceSinglePhoto = useCallback(
    async (file: File, studentId: string) => {
      if (!isAllowedImageFile(file)) {
        showToast('error', 'فقط فرمت‌های JPG, PNG و WebP مجاز هستند.');
        return;
      }
      if (file.size > MAX_RAW_BYTES) {
        showToast('error', 'حجم تصویر بیش از ۱۵ مگابایت است.');
        return;
      }
      try {
        const { ok, json } = await uploadSinglePhoto(file, studentId);
        if (ok && json?.success) {
          await fetchStatus(true);
          showToast('success', 'عکس جدید جایگزین عکس قبلی شد.');
        } else {
          showToast('error', json?.message || 'خطا در تعویض عکس');
        }
      } catch {
        showToast('error', 'خطا در ارتباط با سرور');
      } finally {
        setReplaceTargetId(null);
      }
    },
    [uploadSinglePhoto, fetchStatus, showToast]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/user-photos/${encodeURIComponent(deleteTarget.studentId)}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success) {
        setDeleteTarget(null);
        await fetchStatus(true);
        showToast('success', 'عکس طلبه حذف شد.');
      } else {
        showToast('error', json?.message || 'خطا در حذف عکس');
      }
    } catch {
      showToast('error', 'خطا در ارتباط با سرور');
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, fetchStatus, showToast]);

  const handleDownloadAllZip = useCallback(async () => {
    if (!status || status.totalPhotos === 0) {
      showToast('info', 'هنوز عکسی برای دانلود وجود ندارد.');
      return;
    }
    setDownloadingAll(true);
    try {
      const res = await fetch('/api/user-photos/download-all', {
        method: 'GET',
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        showToast('error', errJson?.message || 'خطا در ساخت فایل دانلود عکس‌ها');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateTag = new Date().toISOString().slice(0, 10);
      a.download = `hosoon-student-photos-${dateTag}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('success', `فایل ZIP شامل ${status.totalPhotos} عکس دانلود شد.`);
    } catch {
      showToast('error', 'خطا در دانلود فایل یکپارچه عکس‌ها');
    } finally {
      setDownloadingAll(false);
    }
  }, [status, showToast]);

  const filteredPhotos = useMemo(() => {
    const q = normalizeDigits(searchQuery).toLowerCase();
    return (status?.photos || []).filter((p) => {
      if (filterMode === 'compressing' && p.compressionStatus !== 'pending' && p.compressionStatus !== 'compressing') {
        return false;
      }
      if (filterMode === 'compressed' && p.compressionStatus !== 'compressed') return false;
      if (filterMode === 'original' && p.compressionStatus !== 'not_needed') return false;
      if (filterMode === 'fallback' && p.compressionStatus !== 'failed_kept_original') return false;
      if (!q) return true;
      return (
        p.studentName.toLowerCase().includes(q) ||
        resolveStudentDisplayNameFromList(students, p.studentId, p.studentName).toLowerCase().includes(q) ||
        normalizeDigits(p.nationalId || '').toLowerCase().includes(q) ||
        (p.grade || '').toLowerCase().includes(q) ||
        (p.originalFileName || '').toLowerCase().includes(q)
      );
    }).sort((a, b) =>
      compareStudentsByLastName(
        { name: resolveStudentDisplayNameFromList(students, a.studentId, a.studentName) },
        { name: resolveStudentDisplayNameFromList(students, b.studentId, b.studentName) }
      )
    );
  }, [status?.photos, students, searchQuery, filterMode]);

  const savedBytes = status ? Math.max(0, status.totalOriginalBytes - status.totalBytes) : 0;

  return (
    <div className="space-y-6 font-vazir" dir="rtl">
      {/* Toast Notification */}
      {toast && (
        <div
          className={cn(
            'fixed bottom-5 left-5 z-50 max-w-md flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-sm font-bold transition-all',
            toast.type === 'success' && 'bg-emerald-600 text-white border-emerald-500',
            toast.type === 'error' && 'bg-rose-600 text-white border-rose-500',
            toast.type === 'info' && 'bg-indigo-600 text-white border-indigo-500'
          )}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 size={18} className="shrink-0" />
          ) : (
            <AlertTriangle size={18} className="shrink-0" />
          )}
          <span>{toast.text}</span>
          <button
            onClick={() => setToast(null)}
            className="mr-2 p-1 rounded-lg hover:bg-white/20 transition-colors"
            aria-label="بستن"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Header & Actions */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <ImageIcon size={24} />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-slate-100">
                مدیریت عکس کاربران (طلاب)
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 leading-6">
                تشخیص خودکار طلبه براساس کدملی در نام فایل • ذخیره ماندگار در MySQL (جدول student_photos) • فشرده‌سازی خودکار پشت‌پرده به زیر ۳۲۰ کیلوبایت
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={() => {
                void fetchStatus(false);
                void fetchStudents();
              }}
              disabled={refreshing}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors disabled:opacity-60"
            >
              <RefreshCw size={15} className={cn(refreshing && 'animate-spin')} />
              <span>بروزرسانی</span>
            </button>

            <button
              onClick={handleDownloadAllZip}
              disabled={downloadingAll || !status || status.totalPhotos === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {downloadingAll ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Download size={15} />
              )}
              <span>دانلود کل عکس‌ها (یک فایل ZIP)</span>
            </button>
          </div>
        </div>

        {/* Metrics & Storage Location */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">تعداد عکس ذخیره‌شده</div>
            <div className="text-xl font-black text-slate-900 dark:text-slate-100 mt-1">
              {status ? status.totalPhotos.toLocaleString('fa-IR') : '—'}
              <span className="text-xs font-bold text-slate-400 mr-1">نفر</span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">حجم کل عکس‌ها</div>
            <div className="text-xl font-black text-indigo-700 dark:text-indigo-400 mt-1 dir-ltr text-right">
              {status ? formatBytes(status.totalBytes) : '—'}
            </div>
            {savedBytes > 0 && (
              <div className="text-[10px] font-bold text-emerald-600 mt-0.5">
                صرفه‌جویی: {formatBytes(savedBytes)}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400">فشرده‌سازی پشت‌پرده</div>
            <div className="flex items-center gap-2 text-lg font-black mt-1">
              {status && status.compressingCount > 0 ? (
                <span className="text-amber-600 flex items-center gap-1.5">
                  <Loader2 size={16} className="animate-spin" />
                  {status.compressingCount.toLocaleString('fa-IR')} در حال انجام
                </span>
              ) : (
                <span className="text-emerald-600 flex items-center gap-1.5">
                  <CheckCircle2 size={16} />
                  تکمیل شده
                </span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 p-3.5">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <HardDrive size={12} />
              <span>محل ذخیره ماندگار</span>
            </div>
            <div
              className="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-300 mt-1.5 break-all dir-ltr text-left"
              title={status?.storageDescription}
            >
              {status?.storagePath || 'MySQL: student_photos'}
            </div>
          </div>
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              void handleFilesSelected(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            'cursor-pointer rounded-3xl border-2 border-dashed p-6 sm:p-8 text-center transition-all select-none',
            isDragging
              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 scale-[1.005]'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-indigo-400 hover:bg-indigo-50/30'
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleFilesSelected(e.target.files);
              }
              e.target.value = '';
            }}
          />
          <div className="mx-auto w-14 h-14 rounded-2xl bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3">
            <UploadCloud size={28} />
          </div>
          <h3 className="text-sm sm:text-base font-black text-slate-800 dark:text-slate-100">
            برای بارگذاری تکی یا دسته‌جمعی عکس طلاب کلیک کنید یا فایل‌ها را اینجا رها کنید
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-6">
            نام هر فایل باید کدملی طلبه باشد (مثال: <span className="font-mono font-bold text-slate-700 dark:text-slate-300">0012345678.jpg</span>). اگر عکسی شناسایی نشود، تصویر آن پایین نمایش داده می‌شود تا خودتان طلبه مربوطه را انتخاب کنید.
          </p>
        </div>

        {/* Hidden Replace Single File Input */}
        <input
          ref={replaceInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file && replaceTargetId) {
              void handleReplaceSinglePhoto(file, replaceTargetId);
            }
            e.target.value = '';
          }}
        />

        {/* Upload Progress Banner */}
        {uploadSummary && (
          <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-indigo-900 dark:text-indigo-200">
              <div className="flex items-center gap-2">
                {uploadSummary.active ? (
                  <Loader2 size={15} className="animate-spin text-indigo-600" />
                ) : (
                  <CheckCircle2 size={15} className="text-emerald-600" />
                )}
                <span>
                  {uploadSummary.active
                    ? `در حال ذخیره سریع عکس‌ها... (${uploadSummary.done} از ${uploadSummary.total})`
                    : 'عملیات بارگذاری پایان یافت'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800">
                  موفق: {uploadSummary.succeeded}
                </span>
                {uploadSummary.replaced > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-sky-100 text-sky-800">
                    جایگزین‌شده: {uploadSummary.replaced}
                  </span>
                )}
                {uploadSummary.unmatched > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800">
                    شناسایی‌نشده: {uploadSummary.unmatched}
                  </span>
                )}
                {uploadSummary.failed > 0 && (
                  <span className="px-2 py-0.5 rounded-lg bg-rose-100 text-rose-800">
                    خطا: {uploadSummary.failed}
                  </span>
                )}
                {!uploadSummary.active && (
                  <button
                    onClick={() => setUploadSummary(null)}
                    className="p-1 rounded-lg hover:bg-indigo-100 text-indigo-700"
                    aria-label="بستن گزارش"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
            {uploadSummary.total > 0 && (
              <div className="h-2 w-full rounded-full bg-indigo-200/70 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-200"
                  style={{ width: `${Math.round((uploadSummary.done / uploadSummary.total) * 100)}%` }}
                />
              </div>
            )}
            {uploadSummary.errors.length > 0 && (
              <ul className="text-[11px] font-bold text-rose-700 space-y-1 max-h-24 overflow-y-auto pt-1">
                {uploadSummary.errors.map((err, i) => (
                  <li key={i}>• {err}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* DB Table Warning */}
        {status && status.tableReady === false && (
          <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 leading-6">
            <AlertTriangle size={16} className="shrink-0 text-rose-600 mt-1" />
            <div>
              <strong>جدول ذخیره‌سازی آماده نیست:</strong>{' '}
              {status.tableError || 'جدول student_photos در دیتابیس MySQL در دسترس نیست.'}
            </div>
          </div>
        )}

        {/* Storage Notice */}
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-6">
          <HardDrive size={16} className="shrink-0 text-indigo-500 mt-1" />
          <div>
            <strong>نکته ذخیره‌سازی:</strong> تمام عکس‌ها به‌صورت ماندگار در{' '}
            <span className="font-mono font-bold text-slate-800 dark:text-slate-100 dir-ltr inline-block">
              {status?.storagePath || 'MySQL: student_photos'}
            </span>{' '}
            (جدول اختصاصی جدا از سایر داده‌ها) ذخیره می‌شوند و با ریست شدن سرور از بین نمی‌روند. فقط فرمت‌های JPG, PNG و WebP پذیرفته می‌شوند و فایل‌های بالای ۳۲۰KB در پشت‌پرده به زیر ۳۲۰KB فشرده می‌شوند.
          </div>
        </div>
      </div>

      {/* Unmatched Photos Manual Assignment Section */}
      {unmatched.length > 0 && (
        <div className="bg-amber-50/70 dark:bg-amber-950/25 rounded-3xl border border-amber-300 dark:border-amber-800/70 shadow-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
              <AlertTriangle size={20} className="shrink-0 text-amber-600" />
              <div>
                <h3 className="text-sm sm:text-base font-black">
                  عکس‌های شناسایی‌نشده ({unmatched.length.toLocaleString('fa-IR')} مورد)
                </h3>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                  کدملی نام این فایل‌ها با هیچ طلاب ثبت‌شده‌ای مطابقت نداشت. لطفاً برای هر عکس طلبه مربوطه را مشخص کنید.
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                unmatched.forEach((u) => {
                  try {
                    URL.revokeObjectURL(u.previewUrl);
                  } catch {}
                });
                setUnmatched([]);
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-amber-900 hover:bg-amber-200/60 transition-colors"
            >
              پاک کردن همه
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {unmatched.map((item) => {
              const q = normalizeDigits(item.searchQuery).toLowerCase();
              const filteredStudents = students
                .filter((s) => {
                  if (!q) return true;
                  return (
                    s.name.toLowerCase().includes(q) ||
                    formatStudentDisplayName(s).toLowerCase().includes(q) ||
                    normalizeDigits(s.nationalId).toLowerCase().includes(q) ||
                    normalizeDigits(s.studentCode).toLowerCase().includes(q) ||
                    (s.grade || '').toLowerCase().includes(q)
                  );
                })
                .sort(compareStudentsByLastName);
              const willReplace = item.selectedStudentId
                ? existingPhotoByStudentId.has(item.selectedStudentId)
                : false;

              return (
                <div
                  key={item.localId}
                  className="bg-white dark:bg-slate-900 rounded-2xl border border-amber-200 dark:border-amber-800/60 p-3.5 shadow-sm flex flex-col gap-3"
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="w-20 h-24 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs font-black text-slate-900 dark:text-slate-100 break-all dir-ltr text-right">
                        {item.file.name}
                      </div>
                      <div className="text-[11px] font-bold text-slate-500">
                        حجم: <span className="dir-ltr inline-block">{formatBytes(item.file.size)}</span>
                      </div>
                      {item.extractedCode && (
                        <div className="text-[10px] font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-md inline-block">
                          کد استخراج‌شده: <span className="font-mono">{item.extractedCode}</span>
                        </div>
                      )}
                      {item.file.size > MAX_BYTES && (
                        <div className="text-[10px] font-bold text-indigo-600">
                          پس از ثبت در پشت‌پرده به زیر ۳۲۰KB فشرده می‌شود
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <input
                      type="text"
                      value={item.searchQuery}
                      onChange={(e) => {
                        const val = e.target.value;
                        setUnmatched((prev) =>
                          prev.map((u) => (u.localId === item.localId ? { ...u, searchQuery: val } : u))
                        );
                      }}
                      placeholder="جستجو نام یا کدملی طلبه..."
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    />
                    <select
                      value={item.selectedStudentId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setUnmatched((prev) =>
                          prev.map((u) => (u.localId === item.localId ? { ...u, selectedStudentId: val } : u))
                        );
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-indigo-400"
                    >
                      <option value="">-- انتخاب طلبه مربوطه --</option>
                      {filteredStudents.slice(0, 200).map((st) => (
                        <option key={st.id} value={st.id}>
                          {formatStudentDisplayName(st)} {st.nationalId ? `(${st.nationalId})` : ''} {st.grade ? `• ${st.grade}` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {willReplace && (
                    <div className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">
                      این طلبه قبلاً عکس دارد؛ با ثبت، عکس قبلی حذف و جایگزین می‌شود.
                    </div>
                  )}

                  {item.error && (
                    <div className="text-[11px] font-bold text-rose-600">{item.error}</div>
                  )}

                  <div className="flex items-center gap-2 mt-auto">
                    <button
                      onClick={() => void handleAssignUnmatched(item.localId)}
                      disabled={item.uploading || !item.selectedStudentId}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                    >
                      {item.uploading ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <UserCheck size={14} />
                      )}
                      <span>ثبت برای این طلبه</span>
                    </button>
                    <button
                      onClick={() => handleDismissUnmatched(item.localId)}
                      disabled={item.uploading}
                      className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 hover:text-rose-600 text-slate-600 text-xs font-bold transition-colors"
                    >
                      حذف
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Stored Photos Gallery */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو بر اساس نام طلبه، کدملی یا پایه..."
              className="w-full pr-10 pl-3.5 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'همه' },
                { id: 'compressing', label: 'در حال فشرده‌سازی' },
                { id: 'compressed', label: 'فشرده‌شده' },
                { id: 'original', label: 'اصلی مجاز' },
                { id: 'fallback', label: 'اصل حفظ‌شده' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                onClick={() => setFilterMode(chip.id)}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors border',
                  filterMode === chip.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100'
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 size={28} className="animate-spin text-indigo-500" />
            <span className="text-sm font-bold">در حال دریافت لیست عکس‌های ذخیره‌شده...</span>
          </div>
        ) : filteredPhotos.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
              <ImageIcon size={22} />
            </div>
            <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
              {status && status.totalPhotos > 0
                ? 'عکسی با این فیلتر یا عبارت جستجو پیدا نشد.'
                : 'هنوز هیچ عکسی در پایگاه داده MySQL بارگذاری نشده است.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredPhotos.map((photo) => {
              const imgSrc = `/api/user-photos/${encodeURIComponent(photo.studentId)}?v=${photo.version}`;
              const isBusy =
                photo.compressionStatus === 'pending' || photo.compressionStatus === 'compressing';
              return (
                <div
                  key={photo.studentId}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 p-3 flex flex-col gap-3 hover:border-indigo-300 transition-colors"
                >
                  <div className="flex items-start gap-3">
                    <button
                      onClick={() => setPreviewPhoto(photo)}
                      className="relative group w-16 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white shrink-0"
                      title="بزرگ‌نمایی عکس"
                    >
                      <img
                        src={imgSrc}
                        alt={resolveStudentDisplayNameFromList(students, photo.studentId, photo.studentName)}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      <span className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/40 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-all">
                        <ZoomIn size={16} />
                      </span>
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-slate-100 truncate">
                        {resolveStudentDisplayNameFromList(students, photo.studentId, photo.studentName)}
                      </h4>
                      <div className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                        {photo.nationalId || 'بدون کدملی'}
                      </div>
                      {photo.grade && (
                        <div className="text-[10px] font-bold text-slate-500">{photo.grade}</div>
                      )}
                      <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300 dir-ltr text-right">
                        {formatBytes(photo.size)}
                        {photo.compressed && photo.originalSize > photo.size && (
                          <span className="text-[10px] text-slate-400 line-through mr-1.5">
                            {formatBytes(photo.originalSize)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Compression Status Badge */}
                  <div>
                    {isBusy && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 text-[10px] font-bold">
                        <Loader2 size={11} className="animate-spin" />
                        در حال فشرده‌سازی پشت‌پرده...
                      </span>
                    )}
                    {photo.compressionStatus === 'compressed' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        <CheckCircle2 size={11} />
                        فشرده‌شده به زیر ۳۲۰KB
                      </span>
                    )}
                    {photo.compressionStatus === 'not_needed' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-100 text-sky-800 text-[10px] font-bold">
                        <CheckCircle2 size={11} />
                        حجم اصلی مجاز (≤ ۳۲۰KB)
                      </span>
                    )}
                    {photo.compressionStatus === 'failed_kept_original' && (
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-orange-100 text-orange-800 text-[10px] font-bold"
                        title={photo.compressionError || ''}
                      >
                        <AlertTriangle size={11} />
                        حجم اصلی حفظ شد
                      </span>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 mt-auto pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
                    <button
                      onClick={() => {
                        setReplaceTargetId(photo.studentId);
                        replaceInputRef.current?.click();
                      }}
                      className="flex-1 px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 hover:text-indigo-600 text-[11px] font-bold text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      تعویض عکس
                    </button>
                    <button
                      onClick={() => setDeleteTarget(photo)}
                      className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-slate-500 transition-colors"
                      title="حذف عکس"
                      aria-label="حذف عکس"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Preview Lightbox Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-5 max-w-md w-full shadow-2xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">
                  {resolveStudentDisplayNameFromList(students, previewPhoto.studentId, previewPhoto.studentName)}
                </h3>
                <p className="text-xs font-mono text-slate-500">{previewPhoto.nationalId}</p>
              </div>
              <button
                onClick={() => setPreviewPhoto(null)}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={`/api/user-photos/${encodeURIComponent(previewPhoto.studentId)}?v=${previewPhoto.version}`}
              alt={resolveStudentDisplayNameFromList(students, previewPhoto.studentId, previewPhoto.studentName)}
              className="w-full max-h-[65vh] object-contain rounded-2xl bg-slate-100 dark:bg-slate-800"
            />
            <div className="flex items-center justify-between text-xs font-bold text-slate-500 dir-ltr">
              <span>{previewPhoto.mimeType}</span>
              <span>
                {formatBytes(previewPhoto.size)}
                {previewPhoto.width && previewPhoto.height ? ` • ${previewPhoto.width}×${previewPhoto.height}` : ''}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4 border border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900 dark:text-slate-100">حذف عکس طلبه</h3>
                <p className="text-xs text-slate-500 mt-0.5">{resolveStudentDisplayNameFromList(students, deleteTarget.studentId, deleteTarget.studentName)}</p>
              </div>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-6">
              آیا از حذف عکس این طلبه از پایگاه داده MySQL مطمئن هستید؟
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-60"
              >
                {deleting && <Loader2 size={14} className="animate-spin" />}
                <span>بله، حذف شود</span>
              </button>
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="flex-1 px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
