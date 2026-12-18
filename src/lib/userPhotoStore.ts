import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';

/**
 * Single-File In-RAM Student Photo Vault
 * ---------------------------------------------------------------------------
 * - NEVER stores photos or photo metadata in MySQL or any database.
 * - Stores ALL uploaded student photos packed inside ONE single binary file
 *   in host RAM (`/dev/shm/hosoon_user_photos.pak` on Linux/Docker/Runflare,
 *   configurable via `PHOTO_STORE_FILE`).
 * - Falls back gracefully to OS temp dir (and pure in-memory Buffer if disk
 *   writes fail e.g. ENOSPC) without ever crashing the server.
 * - Enforces strictly ONE photo per student (uploading a new photo replaces
 *   and removes the old photo's bytes from the single packed file).
 * - Immediately persists the original photo for instant UX, then compresses
 *   photos > 320 KB in the background using sharp (mozjpeg / webp) with a
 *   version guard and 100% safe fallback to the original photo on any error.
 */

export const MAX_COMPRESSED_BYTES = 320 * 1024; // 320 KB
export const MAX_UPLOAD_RAW_BYTES = 15 * 1024 * 1024; // 15 MB per photo upload safety cap

const MAGIC_HEADER = Buffer.from('HSPH', 'ascii'); // Hosoon Student Photos v1
const FORMAT_VERSION = 1;
const HEADER_SIZE = 12; // 4 bytes magic + 4 bytes version + 4 bytes index length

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

interface PackedIndexEntry extends StoredPhotoMeta {
  offset: number;
  length: number;
}

interface PackedIndexFile {
  formatVersion: number;
  updatedAt: string;
  entries: Record<string, PackedIndexEntry>;
}

export type StorageMode = 'ram-shm' | 'tmp-fallback' | 'memory-only';

interface StorageLocation {
  filePath: string;
  mode: StorageMode;
  description: string;
}

const MIME_EXT_MAP: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/tiff': 'tiff',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/bmp': 'bmp',
};

const EXT_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  tiff: 'image/tiff',
  tif: 'image/tiff',
  heic: 'image/heic',
  heif: 'image/heif',
  bmp: 'image/bmp',
};

function resolveStorageLocation(): StorageLocation {
  const envPath = (process.env.PHOTO_STORE_FILE || '').trim();
  if (envPath) {
    const resolved = path.resolve(envPath);
    const dir = path.dirname(resolved);
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      const isShm = resolved.startsWith('/dev/shm' + path.sep);
      return {
        filePath: resolved,
        mode: isShm ? 'ram-shm' : 'tmp-fallback',
        description: isShm ? 'رم هاست (tmpfs /dev/shm)' : 'مسیر سفارشی فایل واحد',
      };
    } catch {
      // Fall through to default detection
    }
  }

  // Preferred: Linux shared-memory RAM filesystem (/dev/shm)
  try {
    if (fs.existsSync('/dev/shm')) {
      fs.accessSync('/dev/shm', fs.constants.W_OK);
      return {
        filePath: '/dev/shm/hosoon_user_photos.pak',
        mode: 'ram-shm',
        description: 'رم هاست (Linux tmpfs — /dev/shm/hosoon_user_photos.pak)',
      };
    }
  } catch {
    // Not writable / unavailable
  }

  // Secondary fallback: OS temp directory
  const tmpFile = path.join(os.tmpdir(), 'hosoon_user_photos.pak');
  try {
    fs.accessSync(os.tmpdir(), fs.constants.W_OK);
    return {
      filePath: tmpFile,
      mode: 'tmp-fallback',
      description: `فایل واحد موقت (${tmpFile})`,
    };
  } catch {
    return {
      filePath: 'memory://hosoon_user_photos.pak',
      mode: 'memory-only',
      description: 'رم داخلی پردازش سرور (In-Memory Buffer)',
    };
  }
}

/**
 * Detects real image mime type using file signature (magic bytes).
 * Rejects SVG/HTML/scripts to prevent stored XSS.
 */
export function detectImageMimeFromBuffer(buf: Buffer): { mimeType: string; ext: string } | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  // GIF: GIF87a / GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return { mimeType: 'image/gif', ext: 'gif' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  // BMP: BM
  if (buf[0] === 0x42 && buf[1] === 0x4d) {
    return { mimeType: 'image/bmp', ext: 'bmp' };
  }
  // TIFF: II*\0 or MM\0*
  if (
    (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
    (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
  ) {
    return { mimeType: 'image/tiff', ext: 'tiff' };
  }
  // AVIF / HEIC / HEIF (ISO BMFF ftyp box)
  if (buf.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12).toLowerCase();
    if (brand.startsWith('avi')) return { mimeType: 'image/avif', ext: 'avif' };
    if (brand.startsWith('hei') || brand.startsWith('hev') || brand.startsWith('mif') || brand.startsWith('msf')) {
      return { mimeType: 'image/heic', ext: 'heic' };
    }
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
  const base = path.basename(String(fileName || ''));
  const withoutExt = base.replace(/\.[^.]+$/, '');
  const normalized = normalizeDigitsForMatch(withoutExt);
  // Remove spaces and dashes often used in national ID filenames
  return normalized.replace(/[\s\-_]+/g, '');
}

export function sanitizeZipEntryName(raw: string, fallback: string): string {
  const cleaned = normalizeDigitsForMatch(raw)
    .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
}

class UserPhotoVault {
  private location: StorageLocation;
  private initialized = false;
  private index: PackedIndexFile = {
    formatVersion: FORMAT_VERSION,
    updatedAt: new Date().toISOString(),
    entries: {},
  };
  // In-memory fallback map ONLY used when file writes fail (e.g. ENOSPC / read-only FS)
  private memoryFallbackBlobs = new Map<string, Buffer>();
  private writeQueue: Promise<void> = Promise.resolve();
  private compressionQueue: Array<{ studentId: string; version: number }> = [];
  private isCompressing = false;
  private fileByteSize = 0;

  constructor() {
    this.location = resolveStorageLocation();
  }

  private ensureInitialized(): void {
    if (this.initialized) return;
    this.initialized = true;

    if (this.location.mode === 'memory-only') return;

    try {
      if (fs.existsSync(this.location.filePath)) {
        const stat = fs.statSync(this.location.filePath);
        if (stat.size >= HEADER_SIZE) {
          const fd = fs.openSync(this.location.filePath, 'r');
          try {
            const header = Buffer.alloc(HEADER_SIZE);
            fs.readSync(fd, header, 0, HEADER_SIZE, 0);
            const magic = header.subarray(0, 4);
            const ver = header.readUInt32LE(4);
            const idxLen = header.readUInt32LE(8);
            if (magic.equals(MAGIC_HEADER) && ver === FORMAT_VERSION && idxLen > 0 && idxLen < stat.size) {
              const idxBuf = Buffer.alloc(idxLen);
              fs.readSync(fd, idxBuf, 0, idxLen, HEADER_SIZE);
              const parsed = JSON.parse(idxBuf.toString('utf8')) as PackedIndexFile;
              if (parsed && typeof parsed.entries === 'object') {
                this.index = parsed;
                this.fileByteSize = stat.size;
              }
            }
          } finally {
            fs.closeSync(fd);
          }
        }
      }
    } catch (err: any) {
      console.warn('[UserPhotoVault] Could not read existing packed file, starting fresh:', err?.message || err);
      this.index = {
        formatVersion: FORMAT_VERSION,
        updatedAt: new Date().toISOString(),
        entries: {},
      };
      this.fileByteSize = 0;
    }

    // Resume any pending background compressions after a process restart (if file persisted in /dev/shm)
    for (const entry of Object.values(this.index.entries)) {
      if (entry.compressionStatus === 'pending' || entry.compressionStatus === 'compressing') {
        if (entry.size > MAX_COMPRESSED_BYTES) {
          entry.compressionStatus = 'pending';
          this.enqueueCompression(entry.studentId, entry.version);
        } else {
          entry.compressionStatus = 'not_needed';
        }
      }
    }
  }

  private enqueueWrite<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeQueue.then(fn, fn);
    this.writeQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  private readBlobSync(studentId: string): Buffer | null {
    const entry = this.index.entries[studentId];
    if (!entry) return null;

    if (this.location.mode === 'memory-only' || this.memoryFallbackBlobs.has(studentId)) {
      return this.memoryFallbackBlobs.get(studentId) || null;
    }

    try {
      if (!fs.existsSync(this.location.filePath)) return null;
      const fd = fs.openSync(this.location.filePath, 'r');
      try {
        const header = Buffer.alloc(HEADER_SIZE);
        fs.readSync(fd, header, 0, HEADER_SIZE, 0);
        const idxLen = header.readUInt32LE(8);
        const payloadStart = HEADER_SIZE + idxLen;
        const buf = Buffer.alloc(entry.length);
        const bytesRead = fs.readSync(fd, buf, 0, entry.length, payloadStart + entry.offset);
        if (bytesRead !== entry.length) return null;
        return buf;
      } finally {
        fs.closeSync(fd);
      }
    } catch (err: any) {
      console.warn('[UserPhotoVault] Read blob error:', err?.message || err);
      return this.memoryFallbackBlobs.get(studentId) || null;
    }
  }

  /**
   * Atomically rebuilds the single packed file containing ALL current photos.
   * Ensures removed or replaced photos leave zero orphaned bytes in RAM.
   */
  private async rebuildSinglePackFile(
    nextEntriesMap: Record<string, StoredPhotoMeta>,
    replacementBlob?: { studentId: string; buffer: Buffer }
  ): Promise<void> {
    const orderedIds = Object.keys(nextEntriesMap);
    const blobs: Buffer[] = [];
    const packedEntries: Record<string, PackedIndexEntry> = {};
    let currentOffset = 0;

    for (const id of orderedIds) {
      const meta = nextEntriesMap[id];
      const buf =
        replacementBlob && replacementBlob.studentId === id
          ? replacementBlob.buffer
          : this.readBlobSync(id);

      if (!buf || buf.length === 0) {
        continue;
      }

      packedEntries[id] = {
        ...meta,
        size: buf.length,
        offset: currentOffset,
        length: buf.length,
      };
      blobs.push(buf);
      currentOffset += buf.length;
    }

    const nextIndex: PackedIndexFile = {
      formatVersion: FORMAT_VERSION,
      updatedAt: new Date().toISOString(),
      entries: packedEntries,
    };

    if (this.location.mode === 'memory-only') {
      if (replacementBlob) {
        this.memoryFallbackBlobs.set(replacementBlob.studentId, replacementBlob.buffer);
      }
      for (const oldId of Array.from(this.memoryFallbackBlobs.keys())) {
        if (!packedEntries[oldId]) this.memoryFallbackBlobs.delete(oldId);
      }
      this.index = nextIndex;
      this.fileByteSize = currentOffset;
      return;
    }

    const idxBuffer = Buffer.from(JSON.stringify(nextIndex), 'utf8');
    const header = Buffer.alloc(HEADER_SIZE);
    MAGIC_HEADER.copy(header, 0);
    header.writeUInt32LE(FORMAT_VERSION, 4);
    header.writeUInt32LE(idxBuffer.length, 8);

    const tmpPath = `${this.location.filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;

    try {
      const fd = await fs.promises.open(tmpPath, 'w');
      try {
        await fd.write(header);
        await fd.write(idxBuffer);
        for (const blob of blobs) {
          await fd.write(blob);
        }
      } finally {
        await fd.close();
      }

      await fs.promises.rename(tmpPath, this.location.filePath);
      this.index = nextIndex;
      this.fileByteSize = HEADER_SIZE + idxBuffer.length + currentOffset;
      this.memoryFallbackBlobs.clear();
    } catch (err: any) {
      // Clean up temp file if created
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {}

      // If /dev/shm runs out of space (e.g. 64MB Docker default), try OS tmp dir once, otherwise keep in memory
      if (err?.code === 'ENOSPC' && this.location.mode === 'ram-shm') {
        console.warn('[UserPhotoVault] /dev/shm ran out of space, switching single-file store to temp fallback.');
        this.location = {
          filePath: path.join(os.tmpdir(), 'hosoon_user_photos.pak'),
          mode: 'tmp-fallback',
          description: `فایل واحد جایگزین (به‌دلیل محدودیت فضای /dev/shm): ${path.join(os.tmpdir(), 'hosoon_user_photos.pak')}`,
        };
        return this.rebuildSinglePackFile(nextEntriesMap, replacementBlob);
      }

      console.warn('[UserPhotoVault] Atomic file write failed, keeping photo safely in Node memory:', err?.message || err);
      this.location = {
        filePath: 'memory://hosoon_user_photos.pak',
        mode: 'memory-only',
        description: 'رم داخلی پردازش سرور (In-Memory Buffer)',
      };
      // Populate memoryFallbackBlobs from all blobs
      this.memoryFallbackBlobs.clear();
      let idx = 0;
      for (const id of Object.keys(packedEntries)) {
        this.memoryFallbackBlobs.set(id, blobs[idx++]);
      }
      this.index = nextIndex;
      this.fileByteSize = currentOffset;
    }
  }

  public getStatus() {
    this.ensureInitialized();
    const list = Object.values(this.index.entries)
      .map(({ offset: _o, length: _l, ...meta }) => meta)
      .sort((a, b) => (a.studentName || '').localeCompare(b.studentName || '', 'fa'));

    const totalBytes = list.reduce((sum, e) => sum + e.size, 0);
    const totalOriginalBytes = list.reduce((sum, e) => sum + e.originalSize, 0);
    const compressingCount = list.filter(
      (e) => e.compressionStatus === 'pending' || e.compressionStatus === 'compressing'
    ).length;
    const overLimitCount = list.filter((e) => e.size > MAX_COMPRESSED_BYTES).length;

    return {
      storagePath: this.location.filePath,
      storageMode: this.location.mode,
      storageDescription: this.location.description,
      maxBytes: MAX_COMPRESSED_BYTES,
      totalPhotos: list.length,
      totalBytes,
      totalOriginalBytes,
      packFileBytes: this.fileByteSize,
      compressingCount,
      overLimitCount,
      updatedAt: this.index.updatedAt,
      photos: list,
    };
  }

  public hasPhoto(studentId: string): boolean {
    this.ensureInitialized();
    return Boolean(studentId && Object.prototype.hasOwnProperty.call(this.index.entries, studentId));
  }

  public getMeta(studentId: string): StoredPhotoMeta | null {
    this.ensureInitialized();
    if (!studentId || !Object.prototype.hasOwnProperty.call(this.index.entries, studentId)) return null;
    const entry = this.index.entries[studentId];
    if (!entry) return null;
    const { offset: _o, length: _l, ...meta } = entry;
    return meta;
  }

  public getPhotoBuffer(studentId: string): { meta: StoredPhotoMeta; buffer: Buffer } | null {
    this.ensureInitialized();
    if (!studentId || !Object.prototype.hasOwnProperty.call(this.index.entries, studentId)) return null;
    const entry = this.index.entries[studentId];
    if (!entry) return null;
    const buf = this.readBlobSync(studentId);
    if (!buf) return null;
    const { offset: _o, length: _l, ...meta } = entry;
    return { meta, buffer: buf };
  }

  public getAllPhotosForExport(): Array<{ meta: StoredPhotoMeta; buffer: Buffer }> {
    this.ensureInitialized();
    const out: Array<{ meta: StoredPhotoMeta; buffer: Buffer }> = [];
    for (const entry of Object.values(this.index.entries)) {
      const buf = this.readBlobSync(entry.studentId);
      if (!buf) continue;
      const { offset: _o, length: _l, ...meta } = entry;
      out.push({ meta, buffer: buf });
    }
    return out;
  }

  /**
   * Immediately saves the original uploaded image (replacing any prior photo for this student).
   * If > 320 KB, queues non-blocking background compression via sharp.
   */
  public async savePhotoImmediate(params: {
    studentId: string;
    nationalId: string;
    studentName: string;
    grade?: string;
    originalFileName: string;
    buffer: Buffer;
    mimeType: string;
    ext: string;
  }): Promise<{ meta: StoredPhotoMeta; replacedPrevious: boolean }> {
    this.ensureInitialized();

    return this.enqueueWrite(async () => {
      const existing = Object.prototype.hasOwnProperty.call(this.index.entries, params.studentId)
        ? this.index.entries[params.studentId]
        : undefined;
      const replacedPrevious = Boolean(existing);
      const nextVersion = existing ? existing.version + 1 : 1;
      const needsCompression = params.buffer.length > MAX_COMPRESSED_BYTES;

      const meta: StoredPhotoMeta = {
        studentId: params.studentId,
        nationalId: params.nationalId,
        studentName: params.studentName,
        grade: params.grade,
        originalFileName: params.originalFileName,
        mimeType: params.mimeType,
        ext: params.ext,
        size: params.buffer.length,
        originalSize: params.buffer.length,
        compressed: false,
        compressionStatus: needsCompression ? 'pending' : 'not_needed',
        version: nextVersion,
        updatedAt: new Date().toISOString(),
      };

      const nextEntriesMap: Record<string, StoredPhotoMeta> = {};
      for (const [id, entry] of Object.entries(this.index.entries)) {
        const { offset: _o, length: _l, ...rest } = entry;
        nextEntriesMap[id] = rest;
      }
      nextEntriesMap[params.studentId] = meta;

      await this.rebuildSinglePackFile(nextEntriesMap, {
        studentId: params.studentId,
        buffer: params.buffer,
      });

      if (needsCompression) {
        this.enqueueCompression(params.studentId, nextVersion);
      }

      return { meta, replacedPrevious };
    });
  }

  public async deletePhoto(studentId: string): Promise<boolean> {
    this.ensureInitialized();
    return this.enqueueWrite(async () => {
      if (!studentId || !Object.prototype.hasOwnProperty.call(this.index.entries, studentId)) return false;

      const nextEntriesMap: Record<string, StoredPhotoMeta> = {};
      for (const [id, entry] of Object.entries(this.index.entries)) {
        if (id === studentId) continue;
        const { offset: _o, length: _l, ...rest } = entry;
        nextEntriesMap[id] = rest;
      }

      await this.rebuildSinglePackFile(nextEntriesMap);
      return true;
    });
  }

  /**
   * Attaches in-memory `/api/user-photos/image/:studentId?v=N` URLs to student objects
   * purely on the HTTP response payload (never persisted to the database).
   */
  public attachVirtualPhotoUrls(students: any[]): any[] {
    if (!Array.isArray(students) || students.length === 0) return students;
    this.ensureInitialized();
    const entries = this.index.entries;
    if (!entries || Object.keys(entries).length === 0) return students;

    return students.map((student) => {
      if (!student || !student.id) return student;
      const key = String(student.id);
      if (!Object.prototype.hasOwnProperty.call(entries, key)) return student;
      const meta = entries[key];
      if (!meta) return student;
      return {
        ...student,
        photoUrl: `/api/user-photos/image/${encodeURIComponent(key)}?v=${meta.version}`,
      };
    });
  }

  private enqueueCompression(studentId: string, version: number): void {
    // Drop any older queued job for the same studentId
    this.compressionQueue = this.compressionQueue.filter((j) => j.studentId !== studentId);
    this.compressionQueue.push({ studentId, version });
    setImmediate(() => {
      this.processCompressionQueue().catch(() => {});
    });
  }

  private async processCompressionQueue(): Promise<void> {
    if (this.isCompressing) return;
    this.isCompressing = true;

    try {
      while (this.compressionQueue.length > 0) {
        const job = this.compressionQueue.shift();
        if (!job) continue;
        await this.compressOnePhotoSafe(job.studentId, job.version);
      }
    } finally {
      this.isCompressing = false;
    }
  }

  private async compressOnePhotoSafe(studentId: string, expectedVersion: number): Promise<void> {
    // Check current entry still matches the expected version
    const current = this.index.entries[studentId];
    if (!current || current.version !== expectedVersion) return;
    if (current.size <= MAX_COMPRESSED_BYTES) return;

    // Mark as compressing
    await this.enqueueWrite(async () => {
      const live = this.index.entries[studentId];
      if (!live || live.version !== expectedVersion) return;
      live.compressionStatus = 'compressing';
    });

    const originalBuffer = this.readBlobSync(studentId);
    if (!originalBuffer || originalBuffer.length <= MAX_COMPRESSED_BYTES) return;

    try {
      const sharpMod: any = await import('sharp');
      const sharp = sharpMod.default || sharpMod;

      const compressedResult = await this.runBestQualityCompression(sharp, originalBuffer, MAX_COMPRESSED_BYTES);

      await this.enqueueWrite(async () => {
        const live = this.index.entries[studentId];
        // Version guard: never overwrite a newer photo uploaded while compressing!
        if (!live || live.version !== expectedVersion) return;

        if (
          compressedResult &&
          compressedResult.buffer.length > 0 &&
          compressedResult.buffer.length < originalBuffer.length
        ) {
          const nextEntriesMap: Record<string, StoredPhotoMeta> = {};
          for (const [id, entry] of Object.entries(this.index.entries)) {
            const { offset: _o, length: _l, ...rest } = entry;
            nextEntriesMap[id] = rest;
          }

          nextEntriesMap[studentId] = {
            ...nextEntriesMap[studentId],
            mimeType: compressedResult.mimeType,
            ext: compressedResult.ext,
            size: compressedResult.buffer.length,
            width: compressedResult.width,
            height: compressedResult.height,
            compressed: true,
            compressionStatus:
              compressedResult.buffer.length <= MAX_COMPRESSED_BYTES
                ? 'compressed'
                : 'failed_kept_original',
            compressionError:
              compressedResult.buffer.length <= MAX_COMPRESSED_BYTES
                ? undefined
                : 'حداکثر فشرده‌سازی انجام شد اما تصویر همچنان کمی بالاتر از ۳۲۰ کیلوبایت است.',
            version: live.version + 1,
            updatedAt: new Date().toISOString(),
          };

          await this.rebuildSinglePackFile(nextEntriesMap, {
            studentId,
            buffer: compressedResult.buffer,
          });
        } else {
          // Keep original intact
          const nextEntriesMap: Record<string, StoredPhotoMeta> = {};
          for (const [id, entry] of Object.entries(this.index.entries)) {
            const { offset: _o, length: _l, ...rest } = entry;
            nextEntriesMap[id] = rest;
          }
          nextEntriesMap[studentId] = {
            ...nextEntriesMap[studentId],
            compressionStatus: 'failed_kept_original',
            compressionError: 'نسخه فشرده‌تر از فایل اصلی به دست نیامد؛ نسخه اصلی حفظ شد.',
          };
          await this.rebuildSinglePackFile(nextEntriesMap);
        }
      });
    } catch (err: any) {
      console.warn(
        `[UserPhotoVault] Background compression failed for student "${studentId}", keeping original intact:`,
        err?.message || err
      );
      await this.enqueueWrite(async () => {
        const live = this.index.entries[studentId];
        if (!live || live.version !== expectedVersion) return;
        const nextEntriesMap: Record<string, StoredPhotoMeta> = {};
        for (const [id, entry] of Object.entries(this.index.entries)) {
          const { offset: _o, length: _l, ...rest } = entry;
          nextEntriesMap[id] = rest;
        }
        nextEntriesMap[studentId] = {
          ...nextEntriesMap[studentId],
          compressionStatus: 'failed_kept_original',
          compressionError: 'فشرده‌سازی پشت‌صحنه انجام نشد؛ عکس با حجم اصلی ذخیره شد.',
        };
        await this.rebuildSinglePackFile(nextEntriesMap);
      });
    }
  }

  /**
   * Professional portrait-aware compression targeting <= targetBytes (320 KB):
   * - Respects EXIF orientation
   * - Progressive mozjpeg first (universal compatibility), then smart WebP if needed
   * - Picks the FIRST (highest quality / highest resolution) result under targetBytes
   */
  private async runBestQualityCompression(
    sharp: any,
    input: Buffer,
    targetBytes: number
  ): Promise<{ buffer: Buffer; mimeType: string; ext: string; width?: number; height?: number } | null> {
    const metadata = await sharp(input).rotate().metadata();
    const maxOrigDim = Math.max(metadata.width || 1600, metadata.height || 1600);

    const stages: Array<{
      maxDim: number;
      format: 'jpeg' | 'webp';
      qualities: number[];
    }> = [
      { maxDim: Math.min(maxOrigDim, 1600), format: 'jpeg', qualities: [88, 82, 76, 70] },
      { maxDim: Math.min(maxOrigDim, 1280), format: 'jpeg', qualities: [80, 74, 68, 62] },
      { maxDim: Math.min(maxOrigDim, 1024), format: 'webp', qualities: [82, 74, 66] },
      { maxDim: Math.min(maxOrigDim, 960), format: 'jpeg', qualities: [68, 60, 52] },
      { maxDim: Math.min(maxOrigDim, 768), format: 'webp', qualities: [72, 62, 52] },
      { maxDim: Math.min(maxOrigDim, 640), format: 'jpeg', qualities: [56, 48, 40] },
      { maxDim: Math.min(maxOrigDim, 480), format: 'webp', qualities: [60, 48, 38] },
    ];

    let bestAttempt: { buffer: Buffer; mimeType: string; ext: string; width?: number; height?: number } | null = null;

    for (const stage of stages) {
      for (const quality of stage.qualities) {
        let pipeline = sharp(input)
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
            effort: 5,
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

export const userPhotoVault = new UserPhotoVault();
