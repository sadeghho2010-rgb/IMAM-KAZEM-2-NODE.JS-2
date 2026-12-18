import crypto from 'crypto';
import { getMysqlPool } from './databaseAbstraction';

/**
 * MySQL Persistent Student Photo Store (`student_photos`)
 * ---------------------------------------------------------------------------
 * - Stores ALL student photos durably in a dedicated MySQL table `student_photos`.
 * - Zero `.pak` files, zero `/dev/shm`, zero temp files on disk.
 * - Strictly ONE row per student (`PRIMARY KEY (student_id)`); uploads use
 *   atomic `INSERT ... ON DUPLICATE KEY UPDATE`.
 * - Never selects `image_data` in list/status/bootstrap queries; only fetches
 *   `image_data` for single-photo display (`WHERE student_id = ?`) or in
 *   20-row batches during streaming ZIP export.
 * - Uses a small 30 MB in-memory LRU cache for hot image reads (MySQL is
 *   always the source of truth) and a lightweight metadata map (no blobs) for
 *   synchronous `attachVirtualPhotoUrls(students)`.
 * - Background compression queue runs strictly sequentially (`concurrency = 1`)
 *   with `sharp.concurrency(1)`, `limitInputPixels`, `failOn: 'none'`, EXIF
 *   `rotate()`, metadata stripping, descending mozjpeg (max side 1600 px) to
 *   <= 320 KB, and atomic conditional `UPDATE ... WHERE student_id=? AND version=?`.
 * - Images <= 320 KB NEVER enter sharp.
 */

export const MAX_COMPRESSED_BYTES = 320 * 1024; // 320 KB
export const MAX_UPLOAD_RAW_BYTES = 15 * 1024 * 1024; // 15 MB per photo hard cap
export const MAX_BATCH_FILES = 20;
const LRU_MAX_BYTES = 30 * 1024 * 1024; // 30 MB in-memory LRU cache
const META_CACHE_TTL_MS = 30 * 1000; // 30s lightweight metadata cache
const MAX_INPUT_PIXELS = 40_000_000; // 40 MP anti decompression bomb
const MAX_INPUT_DIMENSION = 12_000;
const COMPRESSION_RESUME_DELAY_MS = 1500;
const DEFAULT_MAX_ALLOWED_PACKET = 16 * 1024 * 1024;

export type CompressionStatus =
  | 'not_needed'
  | 'pending'
  | 'compressing'
  | 'compressed'
  | 'failed_kept_original';

export interface StoredPhotoMeta {
  studentId: string;
  nationalId: string;
  studentName: string;
  grade?: string;
  originalFileName?: string;
  mimeType: string;
  ext: string;
  size: number;
  originalSize: number;
  compressed: boolean;
  compressionStatus: CompressionStatus;
  compressionError?: string;
  width?: number;
  height?: number;
  etag: string;
  version: number;
  updatedAt: string;
}

interface LightMetaEntry {
  studentId: string;
  nationalId: string;
  mimeType: string;
  ext: string;
  size: number;
  originalSize: number;
  compressed: boolean;
  etag: string;
  version: number;
  updatedAt: string;
}

interface LruEntry {
  meta: StoredPhotoMeta;
  buffer: Buffer;
  sizeBytes: number;
}

export interface BatchSaveInputItem {
  studentId: string;
  nationalId: string;
  mimeType: string;
  ext: string;
  buffer: Buffer;
  originalFileName?: string;
}

export interface BatchSaveResultItem {
  studentId: string;
  nationalId: string;
  version: number;
  etag: string;
  size: number;
  originalSize: number;
  mimeType: string;
  ext: string;
  replacedPrevious: boolean;
  compressionStatus: CompressionStatus;
  updatedAt: string;
}

export interface ExportPhotoRow {
  studentId: string;
  nationalId: string;
  mimeType: string;
  ext: string;
  buffer: Buffer;
  size: number;
  originalSize: number;
  compressed: boolean;
  version: number;
  updatedAt: string;
}

const MIME_EXT_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function mimeToExt(mimeType: string): string {
  return MIME_EXT_MAP[String(mimeType || '').toLowerCase()] || 'jpg';
}

/**
 * Detects real image MIME type using magic bytes.
 * ONLY allows JPEG, PNG, and WebP. Strictly rejects SVG, GIF, HTML, scripts, etc.
 */
export function detectImageMimeFromBuffer(
  buf: Buffer
): { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }

  return null;
}

export function normalizeDigitsForMatch(input: string): string {
  if (!input) return '';
  return String(input)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF\u00A0]/g, '')
    .trim();
}

export function extractNationalIdFromFilename(fileName: string): string {
  const base = String(fileName || '').replace(/^.*[\\/]/, '');
  const withoutExt = base.replace(/\.[^.]+$/, '');
  return normalizeDigitsForMatch(withoutExt).replace(/[\s\-_]+/g, '');
}

export function sanitizeZipEntryName(raw: string, fallback: string): string {
  const cleaned = normalizeDigitsForMatch(raw)
    .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

function computeEtag(buffer: Buffer, version: number): string {
  const hash = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 16);
  return `${hash}-v${version}`;
}

function isMissingTableError(err: any): boolean {
  return err?.code === 'ER_NO_SUCH_TABLE' || String(err?.message || '').includes("doesn't exist");
}

function isPermissionDeniedError(err: any): boolean {
  return (
    err?.code === 'ER_TABLEACCESS_DENIED_ERROR' ||
    err?.code === 'ER_DBACCESS_DENIED_ERROR' ||
    err?.code === 'ER_SPECIFIC_ACCESS_DENIED_ERROR'
  );
}

const CREATE_STUDENT_PHOTOS_SQL = `
CREATE TABLE IF NOT EXISTS \`student_photos\` (
  \`student_id\` VARCHAR(100) NOT NULL,
  \`national_id\` VARCHAR(20) NULL,
  \`mime_type\` VARCHAR(30) NOT NULL,
  \`image_data\` MEDIUMBLOB NOT NULL,
  \`size_bytes\` INT NOT NULL,
  \`original_size_bytes\` INT NULL,
  \`version\` INT NOT NULL DEFAULT 1,
  \`compressed\` TINYINT(1) NOT NULL DEFAULT 0,
  \`etag\` VARCHAR(64) NULL,
  \`updated_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`student_id\`),
  KEY \`idx_student_photos_national\` (\`national_id\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`;

class UserPhotoStore {
  private tableExists = false;
  private tableInitAttempted = false;
  private tableInitError: string | null = null;
  private maxAllowedPacketBytes = DEFAULT_MAX_ALLOWED_PACKET;
  private maxRowBytes = MAX_UPLOAD_RAW_BYTES;
  private maxBatchBytes = 100 * 1024 * 1024;

  // Lightweight metadata map (NO image_data ever!) for sync attachVirtualPhotoUrls
  private metaCache = new Map<string, LightMetaEntry>();
  private metaCacheLoadedAt = 0;
  private metaRefreshInFlight: Promise<void> | null = null;

  // Small 30 MB LRU cache for hot image buffers
  private lru = new Map<string, LruEntry>();
  private lruTotalBytes = 0;

  // In-memory transient compression status overlays (schema stays clean!)
  private activeCompressingIds = new Set<string>();
  private queuedIds = new Set<string>();
  private failedCompressionErrors = new Map<string, string>();
  private lastKnownDims = new Map<string, { width?: number; height?: number }>();

  // Strictly sequential compression queue (concurrency = 1 for 0.25 vCPU)
  private compressionQueue: Array<{ studentId: string; version: number }> = [];
  private isCompressing = false;
  private sharpConfigured = false;
  private lastUpdatedAt = new Date().toISOString();

  public getLimits() {
    return {
      maxAllowedPacketBytes: this.maxAllowedPacketBytes,
      maxRowBytes: this.maxRowBytes,
      maxBatchBytes: this.maxBatchBytes,
      maxCompressedBytes: MAX_COMPRESSED_BYTES,
      maxBatchFiles: MAX_BATCH_FILES,
    };
  }

  public getTableHealth() {
    return {
      tableExists: this.tableExists,
      tableInitAttempted: this.tableInitAttempted,
      tableInitError: this.tableInitError,
      maxAllowedPacketBytes: this.maxAllowedPacketBytes,
      maxRowBytes: this.maxRowBytes,
      maxBatchBytes: this.maxBatchBytes,
      lruBytes: this.lruTotalBytes,
      lruEntries: this.lru.size,
    };
  }

  private getPoolOrThrow() {
    const pool = getMysqlPool();
    if (!pool) {
      throw new Error('پایگاه داده MySQL در دسترس نیست.');
    }
    return pool;
  }

  private applyPacketLimits(packetBytes: number): void {
    if (!Number.isFinite(packetBytes) || packetBytes <= 0) return;
    this.maxAllowedPacketBytes = packetBytes;
    if (packetBytes < DEFAULT_MAX_ALLOWED_PACKET) {
      // Reserve 256 KB headroom for SQL protocol framing
      const safeRowLimit = Math.max(512 * 1024, Math.min(MAX_UPLOAD_RAW_BYTES, packetBytes - 256 * 1024));
      this.maxRowBytes = safeRowLimit;
      this.maxBatchBytes = Math.max(safeRowLimit, Math.floor(packetBytes * 0.8));
      console.warn(
        `[STORAGE_FAILURE] MySQL max_allowed_packet=${packetBytes} bytes (< 16MB). Clamped maxRowBytes=${this.maxRowBytes}, maxBatchBytes=${this.maxBatchBytes}.`
      );
    } else {
      this.maxRowBytes = MAX_UPLOAD_RAW_BYTES;
      this.maxBatchBytes = Math.max(MAX_UPLOAD_RAW_BYTES, Math.min(100 * 1024 * 1024, Math.floor(packetBytes * 0.8)));
    }
  }

  /**
   * Non-blocking initialization invoked strictly AFTER server.listen().
   * Never crashes the server if CREATE permission is missing or DB is offline.
   */
  public async initStudentPhotosTableAsync(): Promise<void> {
    this.tableInitAttempted = true;
    const pool = getMysqlPool();
    if (!pool) {
      this.tableExists = false;
      this.tableInitError = 'MySQL pool is not configured or unavailable.';
      console.error('[STORAGE_FAILURE] [student_photos init] MySQL pool unavailable; photo endpoints will return errors until DB connects.');
      return;
    }

    // 1. Inspect max_allowed_packet
    try {
      const [varRows]: any = await pool.query("SHOW VARIABLES LIKE 'max_allowed_packet'");
      const rawVal = Number(varRows?.[0]?.Value ?? varRows?.[0]?.value ?? 0);
      if (rawVal > 0) {
        this.applyPacketLimits(rawVal);
        console.log(`[student_photos init] max_allowed_packet = ${rawVal} bytes (${(rawVal / (1024 * 1024)).toFixed(2)} MB)`);
      } else {
        console.warn('[STORAGE_FAILURE] [student_photos init] Could not parse max_allowed_packet value from MySQL.');
      }
    } catch (err: any) {
      console.error('[STORAGE_FAILURE] [student_photos init] Failed reading max_allowed_packet:', err?.message || err);
    }

    // 2. Create table if not exists (never ALTER/DROP any existing table)
    try {
      await pool.query(CREATE_STUDENT_PHOTOS_SQL);
    } catch (err: any) {
      this.tableExists = false;
      if (isPermissionDeniedError(err)) {
        this.tableInitError = 'کاربر دیتابیس مجوز CREATE برای ساخت جدول student_photos را ندارد.';
        console.error('[STORAGE_FAILURE] [student_photos init] CREATE permission denied:', err?.message || err);
      } else {
        this.tableInitError = err?.message || 'خطا در ساخت جدول student_photos';
        console.error('[STORAGE_FAILURE] [student_photos init] CREATE TABLE failed:', err?.message || err);
      }
    }

    // 3. Verify existence with SHOW TABLES LIKE 'student_photos'
    try {
      const [tables]: any = await pool.query("SHOW TABLES LIKE 'student_photos'");
      const exists = Array.isArray(tables) && tables.length > 0;
      this.tableExists = exists;
      if (exists) {
        this.tableInitError = null;
        console.log("[student_photos init] SHOW TABLES LIKE 'student_photos' -> FOUND (table ready).");
      } else {
        this.tableInitError =
          this.tableInitError || "جدول student_photos یافت نشد. لطفاً دسترسی CREATE بدهید یا جدول را دستی در phpMyAdmin ایجاد کنید.";
        console.error("[STORAGE_FAILURE] [student_photos init] SHOW TABLES LIKE 'student_photos' -> NOT FOUND.");
        return;
      }
    } catch (err: any) {
      this.tableExists = false;
      this.tableInitError = err?.message || 'خطا در بررسی وجود جدول student_photos';
      console.error("[STORAGE_FAILURE] [student_photos init] SHOW TABLES check failed:", err?.message || err);
      return;
    }

    // 4. Warm lightweight metadata cache (no image_data!)
    await this.refreshMetaCache(true);

    // 5. Gradually resume any pending compressions (compressed = 0 AND size_bytes > 320 KB)
    void this.resumePendingCompressionsAfterRestart();
  }

  public async refreshMetaCache(force = false): Promise<void> {
    const now = Date.now();
    if (!force && now - this.metaCacheLoadedAt < META_CACHE_TTL_MS) {
      return;
    }
    if (this.metaRefreshInFlight) {
      return this.metaRefreshInFlight;
    }
    const pool = getMysqlPool();
    if (!pool) return;

    this.metaRefreshInFlight = (async () => {
      try {
        const [rows]: any = await pool.query(
          `SELECT student_id, national_id, mime_type, size_bytes, original_size_bytes, version, compressed, etag, updated_at
           FROM student_photos`
        );
        const nextMap = new Map<string, LightMetaEntry>();
        let latest = this.lastUpdatedAt;
        for (const r of rows || []) {
          const sid = String(r.student_id);
          const mime = String(r.mime_type || 'image/jpeg');
          const ver = Number(r.version) || 1;
          const upd = r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString();
          if (upd > latest) latest = upd;
          nextMap.set(sid, {
            studentId: sid,
            nationalId: String(r.national_id || ''),
            mimeType: mime,
            ext: mimeToExt(mime),
            size: Number(r.size_bytes) || 0,
            originalSize: Number(r.original_size_bytes ?? r.size_bytes) || 0,
            compressed: Boolean(r.compressed),
            etag: String(r.etag || `v${ver}`),
            version: ver,
            updatedAt: upd,
          });
        }
        this.metaCache = nextMap;
        this.metaCacheLoadedAt = Date.now();
        this.lastUpdatedAt = latest;
        this.tableExists = true;
        this.tableInitError = null;
      } catch (err: any) {
        if (isMissingTableError(err)) {
          this.tableExists = false;
          this.tableInitError = 'جدول student_photos در دیتابیس وجود ندارد.';
        }
        console.error('[STORAGE_FAILURE] [student_photos refreshMetaCache]:', err?.message || err);
      } finally {
        this.metaRefreshInFlight = null;
      }
    })();

    return this.metaRefreshInFlight;
  }

  private getLru(studentId: string): LruEntry | null {
    const entry = this.lru.get(studentId);
    if (!entry) return null;
    // Refresh recency (move to end)
    this.lru.delete(studentId);
    this.lru.set(studentId, entry);
    return entry;
  }

  private setLru(studentId: string, meta: StoredPhotoMeta, buffer: Buffer): void {
    const existing = this.lru.get(studentId);
    if (existing) {
      this.lruTotalBytes -= existing.sizeBytes;
      this.lru.delete(studentId);
    }
    const sizeBytes = buffer.length;
    if (sizeBytes > LRU_MAX_BYTES) return;
    while (this.lruTotalBytes + sizeBytes > LRU_MAX_BYTES && this.lru.size > 0) {
      const oldestKey = this.lru.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.lru.get(oldestKey);
      if (oldest) this.lruTotalBytes -= oldest.sizeBytes;
      this.lru.delete(oldestKey);
    }
    this.lru.set(studentId, { meta, buffer, sizeBytes });
    this.lruTotalBytes += sizeBytes;
  }

  private deleteLru(studentId: string): void {
    const existing = this.lru.get(studentId);
    if (existing) {
      this.lruTotalBytes -= existing.sizeBytes;
      this.lru.delete(studentId);
    }
  }

  private computeCompressionStatus(entry: {
    studentId: string;
    size: number;
    compressed: boolean;
  }): CompressionStatus {
    if (entry.compressed) return 'compressed';
    if (this.activeCompressingIds.has(entry.studentId)) return 'compressing';
    if (this.queuedIds.has(entry.studentId)) return 'pending';
    if (this.failedCompressionErrors.has(entry.studentId)) return 'failed_kept_original';
    if (entry.size > MAX_COMPRESSED_BYTES) return 'pending';
    return 'not_needed';
  }

  /**
   * Executes an async DB operation with exactly ONE retry on transient error.
   */
  private async withSingleRetry<T>(label: string, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (firstErr: any) {
      console.error(`[STORAGE_FAILURE] [${label}] attempt 1 failed, retrying once:`, firstErr?.message || firstErr);
      if (isMissingTableError(firstErr) || isPermissionDeniedError(firstErr)) {
        throw firstErr;
      }
      try {
        return await fn();
      } catch (secondErr: any) {
        console.error(`[STORAGE_FAILURE] [${label}] attempt 2 failed:`, secondErr?.message || secondErr);
        throw secondErr;
      }
    }
  }

  /**
   * Atomic single-row UPSERT into MySQL `student_photos` (O(1)).
   * Immediately returns; queues background compression if > 320 KB.
   */
  public async savePhotoImmediate(params: {
    studentId: string;
    nationalId: string;
    studentName?: string;
    grade?: string;
    originalFileName?: string;
    buffer: Buffer;
    mimeType: string;
    ext: string;
  }): Promise<{ meta: StoredPhotoMeta; replacedPrevious: boolean }> {
    if (params.buffer.length > this.maxRowBytes) {
      throw new Error(
        `حجم عکس (${Math.round(params.buffer.length / 1024)} KB) از سقف مجاز سرور (${Math.round(this.maxRowBytes / 1024)} KB) بیشتر است.`
      );
    }

    const batchRes = await this.savePhotosBatch([
      {
        studentId: params.studentId,
        nationalId: params.nationalId,
        mimeType: params.mimeType,
        ext: params.ext,
        buffer: params.buffer,
        originalFileName: params.originalFileName,
      },
    ]);

    const saved = batchRes[0];
    const meta: StoredPhotoMeta = {
      studentId: saved.studentId,
      nationalId: saved.nationalId,
      studentName: params.studentName || '',
      grade: params.grade || '',
      originalFileName: params.originalFileName,
      mimeType: saved.mimeType,
      ext: saved.ext,
      size: saved.size,
      originalSize: saved.originalSize,
      compressed: false,
      compressionStatus: saved.compressionStatus,
      etag: saved.etag,
      version: saved.version,
      updatedAt: saved.updatedAt,
    };

    return { meta, replacedPrevious: saved.replacedPrevious };
  }

  /**
   * Transactional multi-row UPSERT for a batch of matched student photos.
   * Respects `max_allowed_packet` by splitting into safe sub-chunks if needed.
   */
  public async savePhotosBatch(items: BatchSaveInputItem[]): Promise<BatchSaveResultItem[]> {
    if (!items || items.length === 0) return [];
    const pool = this.getPoolOrThrow();

    // Validate per-row limit first
    for (const item of items) {
      if (item.buffer.length > this.maxRowBytes) {
        throw new Error(
          `حجم یکی از عکس‌ها (${Math.round(item.buffer.length / 1024)} KB) از سقف مجاز max_allowed_packet سرور (${Math.round(this.maxRowBytes / 1024)} KB) بیشتر است.`
        );
      }
    }

    // Deduplicate same studentId inside a single batch (keep last)
    const dedupMap = new Map<string, BatchSaveInputItem>();
    for (const item of items) {
      dedupMap.set(item.studentId, item);
    }
    const uniqueItems = Array.from(dedupMap.values());
    const studentIds = uniqueItems.map((i) => i.studentId);

    const results = await this.withSingleRetry('savePhotosBatch', async () => {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();

        // Read existing versions in ONE query (bound params)
        const placeholders = studentIds.map(() => '?').join(',');
        const [existingRows]: any = await conn.query(
          `SELECT student_id, version FROM student_photos WHERE student_id IN (${placeholders})`,
          studentIds
        );
        const existingVersionMap = new Map<string, number>();
        for (const r of existingRows || []) {
          existingVersionMap.set(String(r.student_id), Number(r.version) || 1);
        }

        const prepared = uniqueItems.map((item) => {
          const prevVer = existingVersionMap.get(item.studentId);
          const nextVer = prevVer ? prevVer + 1 : 1;
          const etag = computeEtag(item.buffer, nextVer);
          return {
            item,
            prevVer,
            nextVer,
            etag,
            replacedPrevious: Boolean(prevVer),
          };
        });

        // Split multi-row INSERT by maxBatchBytes so we never exceed max_allowed_packet
        let chunk: typeof prepared = [];
        let chunkBytes = 0;
        const flushChunk = async () => {
          if (chunk.length === 0) return;
          const rowPlaceholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, 0, ?, NOW())').join(', ');
          const params: any[] = [];
          for (const entry of chunk) {
            params.push(
              entry.item.studentId,
              entry.item.nationalId ? entry.item.nationalId.slice(0, 20) : null,
              entry.item.mimeType,
              entry.item.buffer,
              entry.item.buffer.length,
              entry.item.buffer.length,
              entry.nextVer,
              entry.etag
            );
          }
          await conn.query(
            `INSERT INTO student_photos
              (student_id, national_id, mime_type, image_data, size_bytes, original_size_bytes, version, compressed, etag, updated_at)
             VALUES ${rowPlaceholders}
             ON DUPLICATE KEY UPDATE
               national_id = VALUES(national_id),
               mime_type = VALUES(mime_type),
               image_data = VALUES(image_data),
               size_bytes = VALUES(size_bytes),
               original_size_bytes = VALUES(original_size_bytes),
               version = version + 1,
               compressed = 0,
               etag = VALUES(etag),
               updated_at = CURRENT_TIMESTAMP`,
            params
          );
          chunk = [];
          chunkBytes = 0;
        };

        for (const entry of prepared) {
          const estBytes = entry.item.buffer.length + 512;
          if (chunk.length > 0 && chunkBytes + estBytes > this.maxBatchBytes) {
            await flushChunk();
          }
          chunk.push(entry);
          chunkBytes += estBytes;
        }
        await flushChunk();

        await conn.commit();
        return prepared;
      } catch (txErr) {
        try {
          await conn.rollback();
        } catch (rbErr: any) {
          console.error('[STORAGE_FAILURE] [savePhotosBatch rollback]:', rbErr?.message || rbErr);
        }
        throw txErr;
      } finally {
        conn.release();
      }
    });

    const nowIso = new Date().toISOString();
    this.tableExists = true;
    this.tableInitError = null;
    this.lastUpdatedAt = nowIso;

    const out: BatchSaveResultItem[] = [];
    for (const entry of results) {
      const { item, nextVer, etag, replacedPrevious } = entry;
      const needsCompression = item.buffer.length > MAX_COMPRESSED_BYTES;
      const compressionStatus: CompressionStatus = needsCompression ? 'pending' : 'not_needed';

      this.failedCompressionErrors.delete(item.studentId);
      this.lastKnownDims.delete(item.studentId);

      // Update lightweight metadata cache (no image_data!)
      this.metaCache.set(item.studentId, {
        studentId: item.studentId,
        nationalId: item.nationalId,
        mimeType: item.mimeType,
        ext: item.ext,
        size: item.buffer.length,
        originalSize: item.buffer.length,
        compressed: false,
        etag,
        version: nextVer,
        updatedAt: nowIso,
      });

      const metaForLru: StoredPhotoMeta = {
        studentId: item.studentId,
        nationalId: item.nationalId,
        studentName: '',
        mimeType: item.mimeType,
        ext: item.ext,
        size: item.buffer.length,
        originalSize: item.buffer.length,
        compressed: false,
        compressionStatus,
        etag,
        version: nextVer,
        updatedAt: nowIso,
      };
      this.setLru(item.studentId, metaForLru, item.buffer);

      if (needsCompression) {
        this.enqueueCompression(item.studentId, nextVer);
      }

      out.push({
        studentId: item.studentId,
        nationalId: item.nationalId,
        version: nextVer,
        etag,
        size: item.buffer.length,
        originalSize: item.buffer.length,
        mimeType: item.mimeType,
        ext: item.ext,
        replacedPrevious,
        compressionStatus,
        updatedAt: nowIso,
      });
    }

    return out;
  }

  /**
   * Returns status & lightweight metadata list (NEVER selects `image_data`).
   */
  public async getStatusAsync(
    studentLookup?: Map<string, { name: string; grade: string; nationalId: string }>
  ) {
    const pool = getMysqlPool();
    if (!pool) {
      return {
        storagePath: 'MySQL: student_photos',
        storageMode: 'mysql' as const,
        storageDescription: 'پایگاه داده MySQL (جدول اختصاصی student_photos)',
        tableReady: false,
        tableError: 'پایگاه داده MySQL متصل نیست.',
        maxBytes: MAX_COMPRESSED_BYTES,
        maxRowBytes: this.maxRowBytes,
        maxAllowedPacketBytes: this.maxAllowedPacketBytes,
        totalPhotos: 0,
        totalBytes: 0,
        totalOriginalBytes: 0,
        packFileBytes: 0,
        compressingCount: 0,
        overLimitCount: 0,
        lruBytes: this.lruTotalBytes,
        updatedAt: this.lastUpdatedAt,
        photos: [] as StoredPhotoMeta[],
      };
    }

    try {
      const [rows]: any = await pool.query(
        `SELECT student_id, national_id, mime_type, size_bytes, original_size_bytes, version, compressed, etag, updated_at
         FROM student_photos`
      );
      this.tableExists = true;
      this.tableInitError = null;

      const nextMetaMap = new Map<string, LightMetaEntry>();
      const photos: StoredPhotoMeta[] = [];
      let totalBytes = 0;
      let totalOriginalBytes = 0;
      let compressingCount = 0;
      let overLimitCount = 0;
      let latest = this.lastUpdatedAt;

      for (const r of rows || []) {
        const studentId = String(r.student_id);
        const mimeType = String(r.mime_type || 'image/jpeg');
        const ext = mimeToExt(mimeType);
        const size = Number(r.size_bytes) || 0;
        const originalSize = Number(r.original_size_bytes ?? r.size_bytes) || size;
        const version = Number(r.version) || 1;
        const compressed = Boolean(r.compressed);
        const etag = String(r.etag || `v${version}`);
        const updatedAt = r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString();
        if (updatedAt > latest) latest = updatedAt;

        const nationalIdFromRow = String(r.national_id || '');
        nextMetaMap.set(studentId, {
          studentId,
          nationalId: nationalIdFromRow,
          mimeType,
          ext,
          size,
          originalSize,
          compressed,
          etag,
          version,
          updatedAt,
        });

        const stInfo = studentLookup?.get(studentId);
        const compressionStatus = this.computeCompressionStatus({ studentId, size, compressed });
        if (compressionStatus === 'pending' || compressionStatus === 'compressing') compressingCount++;
        if (size > MAX_COMPRESSED_BYTES) overLimitCount++;
        totalBytes += size;
        totalOriginalBytes += originalSize;

        const dims = this.lastKnownDims.get(studentId);
        photos.push({
          studentId,
          nationalId: nationalIdFromRow || stInfo?.nationalId || '',
          studentName: stInfo?.name || nationalIdFromRow || studentId,
          grade: stInfo?.grade || '',
          mimeType,
          ext,
          size,
          originalSize,
          compressed,
          compressionStatus,
          compressionError: this.failedCompressionErrors.get(studentId),
          width: dims?.width,
          height: dims?.height,
          etag,
          version,
          updatedAt,
        });
      }

      this.metaCache = nextMetaMap;
      this.metaCacheLoadedAt = Date.now();
      this.lastUpdatedAt = latest;

      photos.sort((a, b) => (a.studentName || '').localeCompare(b.studentName || '', 'fa'));

      return {
        storagePath: 'MySQL: student_photos',
        storageMode: 'mysql' as const,
        storageDescription: 'پایگاه داده MySQL (جدول اختصاصی student_photos — ماندگار)',
        tableReady: true,
        tableError: null,
        maxBytes: MAX_COMPRESSED_BYTES,
        maxRowBytes: this.maxRowBytes,
        maxAllowedPacketBytes: this.maxAllowedPacketBytes,
        totalPhotos: photos.length,
        totalBytes,
        totalOriginalBytes,
        packFileBytes: totalBytes,
        compressingCount,
        overLimitCount,
        lruBytes: this.lruTotalBytes,
        updatedAt: latest,
        photos,
      };
    } catch (err: any) {
      if (isMissingTableError(err)) {
        this.tableExists = false;
        this.tableInitError = 'جدول student_photos در دیتابیس وجود ندارد.';
      }
      console.error('[STORAGE_FAILURE] [student_photos getStatusAsync]:', err?.message || err);
      throw err;
    }
  }

  /**
   * Fetches ONE photo buffer by student_id (`WHERE student_id = ?`), backed by
   * the 30 MB in-memory LRU cache. MySQL is always the source of truth.
   */
  public async getPhotoBufferAsync(
    studentId: string
  ): Promise<{ meta: StoredPhotoMeta; buffer: Buffer } | null> {
    if (!studentId) return null;

    const cached = this.getLru(studentId);
    if (cached) {
      return { meta: cached.meta, buffer: cached.buffer };
    }

    const pool = this.getPoolOrThrow();
    try {
      const [rows]: any = await pool.query(
        `SELECT student_id, national_id, mime_type, image_data, size_bytes, original_size_bytes, version, compressed, etag, updated_at
         FROM student_photos
         WHERE student_id = ?
         LIMIT 1`,
        [studentId]
      );
      const r = rows?.[0];
      if (!r || !r.image_data) return null;

      const buf = Buffer.isBuffer(r.image_data) ? r.image_data : Buffer.from(r.image_data);
      const mimeType = String(r.mime_type || 'image/jpeg');
      const version = Number(r.version) || 1;
      const compressed = Boolean(r.compressed);
      const etag = String(r.etag || computeEtag(buf, version));
      const updatedAt = r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString();

      const meta: StoredPhotoMeta = {
        studentId: String(r.student_id),
        nationalId: String(r.national_id || ''),
        studentName: '',
        mimeType,
        ext: mimeToExt(mimeType),
        size: buf.length,
        originalSize: Number(r.original_size_bytes ?? buf.length) || buf.length,
        compressed,
        compressionStatus: this.computeCompressionStatus({
          studentId: String(r.student_id),
          size: buf.length,
          compressed,
        }),
        etag,
        version,
        updatedAt,
      };

      this.metaCache.set(meta.studentId, {
        studentId: meta.studentId,
        nationalId: meta.nationalId,
        mimeType: meta.mimeType,
        ext: meta.ext,
        size: meta.size,
        originalSize: meta.originalSize,
        compressed: meta.compressed,
        etag: meta.etag,
        version: meta.version,
        updatedAt: meta.updatedAt,
      });

      this.setLru(meta.studentId, meta, buf);
      return { meta, buffer: buf };
    } catch (err: any) {
      if (isMissingTableError(err)) {
        this.tableExists = false;
      }
      console.error(`[STORAGE_FAILURE] [student_photos getPhotoBufferAsync] studentId=${studentId}:`, err?.message || err);
      throw err;
    }
  }

  public async deletePhoto(studentId: string): Promise<boolean> {
    const pool = this.getPoolOrThrow();
    const res: any = await this.withSingleRetry('deletePhoto', async () => {
      const [execRes]: any = await pool.query(
        'DELETE FROM student_photos WHERE student_id = ?',
        [studentId]
      );
      return execRes;
    });

    const deleted = Number(res?.affectedRows || 0) > 0;
    if (deleted) {
      this.metaCache.delete(studentId);
      this.deleteLru(studentId);
      this.failedCompressionErrors.delete(studentId);
      this.lastKnownDims.delete(studentId);
      this.queuedIds.delete(studentId);
      this.compressionQueue = this.compressionQueue.filter((j) => j.studentId !== studentId);
    }
    return deleted;
  }

  /**
   * Streams photos out in bounded batches (e.g. 20 rows at a time) for archiver ZIP export.
   */
  public async readPhotosBatchForExport(limit = 20, offset = 0): Promise<ExportPhotoRow[]> {
    const pool = this.getPoolOrThrow();
    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
    const safeOffset = Math.max(0, Math.floor(offset));
    try {
      const [rows]: any = await pool.query(
        `SELECT student_id, national_id, mime_type, image_data, size_bytes, original_size_bytes, version, compressed, updated_at
         FROM student_photos
         ORDER BY student_id ASC
         LIMIT ? OFFSET ?`,
        [safeLimit, safeOffset]
      );
      return (rows || [])
        .filter((r: any) => r && r.image_data)
        .map((r: any) => {
          const buf = Buffer.isBuffer(r.image_data) ? r.image_data : Buffer.from(r.image_data);
          const mimeType = String(r.mime_type || 'image/jpeg');
          return {
            studentId: String(r.student_id),
            nationalId: String(r.national_id || ''),
            mimeType,
            ext: mimeToExt(mimeType),
            buffer: buf,
            size: buf.length,
            originalSize: Number(r.original_size_bytes ?? buf.length) || buf.length,
            compressed: Boolean(r.compressed),
            version: Number(r.version) || 1,
            updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
          };
        });
    } catch (err: any) {
      console.error('[STORAGE_FAILURE] [student_photos readPhotosBatchForExport]:', err?.message || err);
      throw err;
    }
  }

  public async countPhotosAsync(): Promise<number> {
    const pool = this.getPoolOrThrow();
    const [rows]: any = await pool.query('SELECT COUNT(*) AS cnt FROM student_photos');
    return Number(rows?.[0]?.cnt || 0);
  }

  /**
   * Synchronously attaches `/api/user-photos/:studentId?v=version` URLs using ONLY
   * the lightweight in-memory metadata map (never reads `image_data`, never puts Base64 in JSON).
   */
  public attachVirtualPhotoUrls(students: any[]): any[] {
    if (!Array.isArray(students) || students.length === 0) return students;

    // Trigger non-blocking background refresh if stale
    if (Date.now() - this.metaCacheLoadedAt >= META_CACHE_TTL_MS && !this.metaRefreshInFlight) {
      void this.refreshMetaCache(false);
    }

    if (this.metaCache.size === 0) return students;

    return students.map((student) => {
      if (!student || !student.id) return student;
      const key = String(student.id);
      const meta = this.metaCache.get(key);
      if (!meta) return student;
      return {
        ...student,
        photoUrl: `/api/user-photos/${encodeURIComponent(key)}?v=${meta.version}`,
      };
    });
  }

  // ===================== BACKGROUND COMPRESSION (CONCURRENCY = 1) =====================

  private async resumePendingCompressionsAfterRestart(): Promise<void> {
    const pool = getMysqlPool();
    if (!pool || !this.tableExists) return;
    try {
      const [rows]: any = await pool.query(
        `SELECT student_id, version, size_bytes
         FROM student_photos
         WHERE compressed = 0 AND size_bytes > ?
         ORDER BY updated_at ASC`,
        [MAX_COMPRESSED_BYTES]
      );
      if (Array.isArray(rows) && rows.length > 0) {
        console.log(`[student_photos init] Found ${rows.length} uncompressed photos > 320 KB; queuing gradual compression.`);
        for (const r of rows) {
          this.enqueueCompression(String(r.student_id), Number(r.version) || 1);
        }
      }
    } catch (err: any) {
      console.error('[STORAGE_FAILURE] [student_photos resumePendingCompressions]:', err?.message || err);
    }
  }

  private enqueueCompression(studentId: string, version: number): void {
    this.compressionQueue = this.compressionQueue.filter((j) => j.studentId !== studentId);
    this.compressionQueue.push({ studentId, version });
    this.queuedIds.add(studentId);
    setImmediate(() => {
      this.processCompressionQueue().catch((err) => {
        console.error('[STORAGE_FAILURE] [student_photos processCompressionQueue]:', err?.message || err);
      });
    });
  }

  private async processCompressionQueue(): Promise<void> {
    if (this.isCompressing) return;
    this.isCompressing = true;

    try {
      while (this.compressionQueue.length > 0) {
        const job = this.compressionQueue.shift();
        if (!job) continue;
        this.queuedIds.delete(job.studentId);
        await this.compressOnePhotoSafe(job.studentId, job.version);
        if (this.compressionQueue.length > 0) {
          await new Promise((r) => setTimeout(r, COMPRESSION_RESUME_DELAY_MS));
        }
      }
    } finally {
      this.isCompressing = false;
    }
  }

  private async compressOnePhotoSafe(studentId: string, expectedVersion: number): Promise<void> {
    const pool = getMysqlPool();
    if (!pool) return;

    this.activeCompressingIds.add(studentId);
    try {
      const [rows]: any = await pool.query(
        `SELECT student_id, national_id, mime_type, image_data, size_bytes, original_size_bytes, version, compressed
         FROM student_photos
         WHERE student_id = ?
         LIMIT 1`,
        [studentId]
      );
      const row = rows?.[0];
      if (!row || !row.image_data) return;

      const liveVersion = Number(row.version) || 1;
      if (liveVersion !== expectedVersion) return; // Newer photo already uploaded
      if (Boolean(row.compressed)) return;

      const originalBuffer = Buffer.isBuffer(row.image_data) ? row.image_data : Buffer.from(row.image_data);
      // Images <= 320 KB NEVER enter sharp
      if (originalBuffer.length <= MAX_COMPRESSED_BYTES) return;

      const sharpMod: any = await import('sharp');
      const sharp = sharpMod.default || sharpMod;
      if (!this.sharpConfigured) {
        if (typeof sharp.concurrency === 'function') {
          sharp.concurrency(1); // Respect 0.25 vCPU container
        }
        this.sharpConfigured = true;
      }

      const compressedResult = await this.runBestQualityCompression(
        sharp,
        originalBuffer,
        MAX_COMPRESSED_BYTES
      );

      if (
        !compressedResult ||
        compressedResult.buffer.length === 0 ||
        compressedResult.buffer.length >= originalBuffer.length
      ) {
        this.failedCompressionErrors.set(
          studentId,
          'نسخه فشرده‌تر از فایل اصلی به دست نیامد؛ عکس اصلی حفظ شد.'
        );
        console.warn(
          `[STORAGE_FAILURE] [student_photos compress] No smaller result for student=${studentId}; keeping original (${originalBuffer.length} B).`
        );
        return;
      }

      const nextVersion = expectedVersion + 1;
      const nextEtag = computeEtag(compressedResult.buffer, nextVersion);

      // Atomic conditional update: discard if a newer photo arrived during compression
      const [updateRes]: any = await pool.query(
        `UPDATE student_photos
         SET mime_type = ?, image_data = ?, size_bytes = ?, compressed = 1, etag = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP
         WHERE student_id = ? AND version = ?`,
        [
          compressedResult.mimeType,
          compressedResult.buffer,
          compressedResult.buffer.length,
          nextEtag,
          studentId,
          expectedVersion,
        ]
      );

      if (!updateRes || Number(updateRes.affectedRows || 0) === 0) {
        console.log(
          `[student_photos compress] Discarded stale compressed output for student=${studentId} (expected v${expectedVersion}, newer version exists).`
        );
        return;
      }

      const nowIso = new Date().toISOString();
      const nationalId = String(row.national_id || '');
      const originalSize = Number(row.original_size_bytes ?? originalBuffer.length) || originalBuffer.length;
      const ext = mimeToExt(compressedResult.mimeType);

      this.failedCompressionErrors.delete(studentId);
      if (compressedResult.width || compressedResult.height) {
        this.lastKnownDims.set(studentId, {
          width: compressedResult.width,
          height: compressedResult.height,
        });
      }

      this.metaCache.set(studentId, {
        studentId,
        nationalId,
        mimeType: compressedResult.mimeType,
        ext,
        size: compressedResult.buffer.length,
        originalSize,
        compressed: true,
        etag: nextEtag,
        version: nextVersion,
        updatedAt: nowIso,
      });

      this.setLru(
        studentId,
        {
          studentId,
          nationalId,
          studentName: '',
          mimeType: compressedResult.mimeType,
          ext,
          size: compressedResult.buffer.length,
          originalSize,
          compressed: true,
          compressionStatus: 'compressed',
          width: compressedResult.width,
          height: compressedResult.height,
          etag: nextEtag,
          version: nextVersion,
          updatedAt: nowIso,
        },
        compressedResult.buffer
      );
      this.lastUpdatedAt = nowIso;
    } catch (err: any) {
      this.failedCompressionErrors.set(
        studentId,
        'فشرده‌سازی پشت‌صحنه ناموفق بود؛ عکس با حجم اصلی حفظ شد.'
      );
      console.error(
        `[STORAGE_FAILURE] [student_photos compress] Failed for student=${studentId}, keeping original intact:`,
        err?.message || err
      );
    } finally {
      this.activeCompressingIds.delete(studentId);
    }
  }

  /**
   * Descending mozjpeg portrait compression (max side 1600 px) to <= 320 KB.
   * Strips metadata (no `.withMetadata()`), respects EXIF via `.rotate()`,
   * enforces `limitInputPixels` and `failOn: 'none'`.
   */
  private async runBestQualityCompression(
    sharp: any,
    input: Buffer,
    targetBytes: number
  ): Promise<{ buffer: Buffer; mimeType: string; ext: string; width?: number; height?: number } | null> {
    const sharpOpts = { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'none' as const };
    const metadata = await sharp(input, sharpOpts).rotate().metadata();

    if (
      (metadata.width && metadata.width > MAX_INPUT_DIMENSION) ||
      (metadata.height && metadata.height > MAX_INPUT_DIMENSION)
    ) {
      throw new Error(`Image dimensions exceed safe limit (${metadata.width}x${metadata.height}).`);
    }

    const maxOrigDim = Math.max(metadata.width || 1600, metadata.height || 1600);

    const stages: Array<{ maxDim: number; format: 'jpeg' | 'webp'; qualities: number[] }> = [
      { maxDim: Math.min(maxOrigDim, 1600), format: 'jpeg', qualities: [85, 78, 70, 62] },
      { maxDim: Math.min(maxOrigDim, 1280), format: 'jpeg', qualities: [76, 68, 58, 48] },
      { maxDim: Math.min(maxOrigDim, 1024), format: 'webp', qualities: [78, 68, 58] },
      { maxDim: Math.min(maxOrigDim, 960), format: 'jpeg', qualities: [60, 50, 40] },
      { maxDim: Math.min(maxOrigDim, 720), format: 'webp', qualities: [65, 52, 42] },
    ];

    let bestAttempt: { buffer: Buffer; mimeType: string; ext: string; width?: number; height?: number } | null = null;

    for (const stage of stages) {
      for (const quality of stage.qualities) {
        let pipeline = sharp(input, sharpOpts)
          .rotate()
          .resize({
            width: stage.maxDim,
            height: stage.maxDim,
            fit: 'inside',
            withoutEnlargement: true,
          });

        if (stage.format === 'jpeg') {
          pipeline = pipeline.flatten({ background: '#ffffff' }).jpeg({
            quality,
            mozjpeg: true,
            progressive: true,
          });
        } else {
          pipeline = pipeline.webp({
            quality,
            effort: 4,
            smartSubsampling: true,
          });
        }

        const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });
        const candidate = {
          buffer: data as Buffer,
          mimeType: stage.format === 'jpeg' ? 'image/jpeg' : 'image/webp',
          ext: stage.format === 'jpeg' ? 'jpg' : 'webp',
          width: info?.width,
          height: info?.height,
        };

        if (!bestAttempt || candidate.buffer.length < bestAttempt.buffer.length) {
          bestAttempt = candidate;
        }
        if (candidate.buffer.length <= targetBytes) {
          return candidate;
        }
      }
    }

    return bestAttempt;
  }
}

export const userPhotoVault = new UserPhotoStore();
