import crypto from 'crypto';
import { MysqlRepository } from './databaseAbstraction';
import { recordMonitoringEvent } from './monitoringService';
import { logAudit, flushAuditQueue } from './auditLogger';
import { logServerAudit, revokeAllUserSessions } from './serverAuth';

/**
 * 8-Digit Master Security PIN Service
 * ---------------------------------------------------------------------------
 * - Reads the master 8-digit PIN strictly from `process.env.MASTER_SECURITY_PIN`.
 * - Never exposes or logs the PIN value.
 * - Uses SHA-256 + crypto.timingSafeEqual for constant-time comparison.
 * - Enforces server-side 3-attempt lockout: on the 3rd wrong attempt, revokes
 *   all sessions for that user and records a critical alert in:
 *     1) `mon_events` (displayed in «لاگ‌ها و هشدارها» / LogViewer)
 *     2) `app_logs` (fallback store for LogViewer)
 *     3) `audit_logs` (displayed in «فعالیت‌های سایت»)
 * - Issues 20-minute HMAC-signed panel session cookies for login & recurring
 *   challenges, and 90-second server-side action permits for sensitive actions.
 */

export const MASTER_PIN_SESSION_DURATION_MS = 20 * 60 * 1000; // 20 minutes
export const MASTER_PIN_ACTION_PERMIT_MS = 90 * 1000; // 90 seconds
export const MASTER_PIN_MAX_ATTEMPTS = 3;
export const MASTER_PIN_COOKIE_NAME = 'master_pin_session';

export type MasterPinPurpose =
  | 'panel-login'
  | 'delete-student'
  | 'view-teachers-bank'
  | 'export-students-excel'
  | 'export-teachers'
  | 'enter-finance'
  | 'delete-class';

const PURPOSE_LABELS: Record<MasterPinPurpose, string> = {
  'panel-login': 'ورود / تمدید ۲۰ دقیقه‌ای پنل',
  'delete-student': 'حذف طلبه',
  'view-teachers-bank': 'مشاهده مشخصات اساتید (بانک اساتید)',
  'export-students-excel': 'خروجی اکسل طلاب',
  'export-teachers': 'خروجی مشخصات اساتید',
  'enter-finance': 'ورود به بخش مالی',
  'delete-class': 'حذف کلاس / برنامه درسی',
};

const CONFIG_COLLECTION = 'system_settings';
const CONFIG_DOC_ID = 'master_pin_config';

export interface MasterPinConfig {
  enabledUserIds: string[];
  updatedAt?: string;
  updatedBy?: string;
}

// Ephemeral fallback signing secret if JWT_SECRET is absent in dev
const EPHEMERAL_SIGN_KEY = crypto.randomBytes(32).toString('hex');
function getSigningKey(): string {
  const envKey = (process.env.MASTER_PIN_SESSION_SECRET || process.env.JWT_SECRET || '').trim();
  if (envKey && !envKey.startsWith('{{') && !envKey.startsWith('${{')) {
    return envKey;
  }
  return EPHEMERAL_SIGN_KEY;
}

function normalizeDigits(raw: string): string {
  if (!raw) return '';
  return String(raw)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim();
}

export function getConfiguredMasterPin(): string | null {
  const raw = normalizeDigits(process.env.MASTER_SECURITY_PIN || '');
  if (!raw || raw.startsWith('{{') || raw.startsWith('${{')) return null;
  if (!/^\d{8}$/.test(raw)) return null;
  return raw;
}

export function isMasterPinConfigured(): boolean {
  return getConfiguredMasterPin() !== null;
}

export function hasInvalidMasterPinFormat(): boolean {
  const raw = (process.env.MASTER_SECURITY_PIN || '').trim();
  if (!raw || raw.startsWith('{{') || raw.startsWith('${{')) return false;
  return !/^\d{8}$/.test(normalizeDigits(raw));
}

export function verifyMasterPinConstantTime(enteredRaw: string): boolean {
  const configured = getConfiguredMasterPin();
  if (!configured) return false;
  const entered = normalizeDigits(enteredRaw);
  if (!/^\d{8}$/.test(entered)) return false;

  const expectedHash = crypto.createHash('sha256').update(`hosoon_mpin:${configured}`).digest();
  const actualHash = crypto.createHash('sha256').update(`hosoon_mpin:${entered}`).digest();
  return crypto.timingSafeEqual(expectedHash, actualHash);
}

export function isSuperAdminUser(user: any): boolean {
  if (!user) return false;
  const role = String(user.role || '').toLowerCase();
  const username = String(user.username || '').trim().toUpperCase();
  return role === 'super_admin' || username === 'SADEGH';
}

// Config cache (15s TTL)
let cachedConfig: { data: MasterPinConfig; loadedAt: number } | null = null;

export async function getMasterPinConfig(): Promise<MasterPinConfig> {
  const now = Date.now();
  if (cachedConfig && now - cachedConfig.loadedAt < 15_000) {
    return cachedConfig.data;
  }

  try {
    const doc = await MysqlRepository.getDocument(CONFIG_COLLECTION, CONFIG_DOC_ID);
    const enabledUserIds: string[] = Array.isArray(doc?.enabledUserIds)
      ? Array.from(
          new Set<string>(
            doc.enabledUserIds
              .map((id: unknown) => String(id).trim())
              .filter((id: string): id is string => id.length > 0)
          )
        )
      : [];
    const data: MasterPinConfig = {
      enabledUserIds,
      updatedAt: doc?.updatedAt,
      updatedBy: doc?.updatedBy,
    };
    cachedConfig = { data, loadedAt: now };
    return data;
  } catch {
    return cachedConfig?.data || { enabledUserIds: [] };
  }
}

export async function setMasterPinUserEnabled(params: {
  targetUserId: string;
  enabled: boolean;
  actorUser: any;
}): Promise<MasterPinConfig> {
  const current = await getMasterPinConfig();
  const nextSet = new Set<string>(current.enabledUserIds);
  const cleanId = String(params.targetUserId || '').trim();
  if (params.enabled) {
    nextSet.add(cleanId);
  } else {
    nextSet.delete(cleanId);
  }

  const nextConfig: MasterPinConfig = {
    enabledUserIds: Array.from(nextSet),
    updatedAt: new Date().toISOString(),
    updatedBy: String(params.actorUser?.username || params.actorUser?.id || 'super_admin'),
  };

  await MysqlRepository.saveDocument(CONFIG_COLLECTION, CONFIG_DOC_ID, {
    id: CONFIG_DOC_ID,
    ...nextConfig,
  });

  cachedConfig = { data: nextConfig, loadedAt: Date.now() };
  return nextConfig;
}

export async function isMasterPinRequiredForUser(user: any): Promise<boolean> {
  if (!user) return false;
  if (isSuperAdminUser(user)) return true; // Requirement ز: ALWAYS required on super_admin entry
  const config = await getMasterPinConfig();
  const uid = String(user.id || user.userId || '').trim();
  const uname = String(user.username || '').trim();
  return config.enabledUserIds.includes(uid) || (Boolean(uname) && config.enabledUserIds.includes(uname));
}

// Per-user failed attempt tracking (in-memory + persisted in system_settings/pin_failed_attempts)
const FAILED_ATTEMPTS_DOC_ID = 'pin_failed_attempts';
const failedAttemptsMap = new Map<string, { count: number; updatedAt: number }>();
let failedAttemptsLoadedFromDb = false;

function getAttemptKey(user: any): string {
  return String(user?.id || user?.userId || user?.username || 'unknown').trim().toLowerCase();
}

async function ensureFailedAttemptsLoaded(): Promise<void> {
  if (failedAttemptsLoadedFromDb) return;
  failedAttemptsLoadedFromDb = true;
  try {
    const doc = await MysqlRepository.getDocument(CONFIG_COLLECTION, FAILED_ATTEMPTS_DOC_ID);
    const mapObj = doc?.attempts && typeof doc.attempts === 'object' ? doc.attempts : {};
    for (const [k, v] of Object.entries(mapObj)) {
      const entry = v as any;
      const count = Number(entry?.count) || 0;
      const updatedAt = Number(entry?.updatedAt) || Date.now();
      if (count > 0) {
        failedAttemptsMap.set(k, { count, updatedAt });
      }
    }
  } catch {}
}

function persistFailedAttemptsToDb(): void {
  const attempts: Record<string, { count: number; updatedAt: number }> = {};
  for (const [k, v] of failedAttemptsMap.entries()) {
    if (v.count > 0) {
      attempts[k] = v;
    }
  }
  void MysqlRepository.saveDocument(CONFIG_COLLECTION, FAILED_ATTEMPTS_DOC_ID, {
    id: FAILED_ATTEMPTS_DOC_ID,
    attempts,
    updatedAt: new Date().toISOString(),
  }).catch(() => {});
}

export async function getAttemptsRemainingAsync(user: any): Promise<number> {
  await ensureFailedAttemptsLoaded();
  return getAttemptsRemaining(user);
}

export function getAttemptsRemaining(user: any): number {
  const key = getAttemptKey(user);
  const entry = failedAttemptsMap.get(key);
  if (!entry) return MASTER_PIN_MAX_ATTEMPTS;
  return Math.max(0, MASTER_PIN_MAX_ATTEMPTS - entry.count);
}

export function resetFailedAttempts(user: any): void {
  const key = getAttemptKey(user);
  if (failedAttemptsMap.delete(key)) {
    persistFailedAttemptsToDb();
  }
}

export async function incrementFailedAttemptAsync(user: any): Promise<{ count: number; remaining: number; lockedOut: boolean }> {
  await ensureFailedAttemptsLoaded();
  return incrementFailedAttempt(user);
}

export function incrementFailedAttempt(user: any): { count: number; remaining: number; lockedOut: boolean } {
  const key = getAttemptKey(user);
  if (failedAttemptsMap.size > 5000) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [k, v] of failedAttemptsMap.entries()) {
      if (v.updatedAt < cutoff) failedAttemptsMap.delete(k);
    }
  }
  const prev = failedAttemptsMap.get(key)?.count || 0;
  const count = prev + 1;
  failedAttemptsMap.set(key, { count, updatedAt: Date.now() });
  const lockedOut = count >= MASTER_PIN_MAX_ATTEMPTS;
  if (lockedOut) {
    failedAttemptsMap.delete(key);
  }
  persistFailedAttemptsToDb();
  return {
    count,
    remaining: Math.max(0, MASTER_PIN_MAX_ATTEMPTS - count),
    lockedOut,
  };
}

// Signed 20-minute panel session cookie
export function signMasterPinSessionToken(userId: string): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + MASTER_PIN_SESSION_DURATION_MS;
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: expiresAt }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

export function verifyMasterPinSessionToken(token: string | undefined, expectedUserId: string): { valid: boolean; expiresAt?: number } {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };
  const [payload, sig] = parts;
  if (!payload || !sig) return { valid: false };

  const expectedSig = crypto.createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { valid: false };

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded || decoded.uid !== expectedUserId) return { valid: false };
    const exp = Number(decoded.exp) || 0;
    if (exp <= Date.now()) return { valid: false };
    return { valid: true, expiresAt: exp };
  } catch {
    return { valid: false };
  }
}

// Server-side short-lived action permits (90 seconds) for deletes & sensitive routes
const actionPermits = new Map<string, number>();

const SECTION_ACCESS_PURPOSES = new Set<MasterPinPurpose>([
  'enter-finance',
  'view-teachers-bank',
]);

export function grantActionPermit(userId: string, purpose: MasterPinPurpose, ttlMs?: number): void {
  if (!userId) return;
  if (actionPermits.size > 5000) {
    const now = Date.now();
    for (const [k, exp] of actionPermits.entries()) {
      if (exp <= now) actionPermits.delete(k);
    }
  }
  const effectiveTtl =
    ttlMs ??
    (SECTION_ACCESS_PURPOSES.has(purpose)
      ? MASTER_PIN_SESSION_DURATION_MS
      : MASTER_PIN_ACTION_PERMIT_MS);
  actionPermits.set(`${userId}:${purpose}`, Date.now() + effectiveTtl);
}

export function hasValidActionPermit(userId: string, purpose: MasterPinPurpose): boolean {
  if (!userId) return false;
  const key = `${userId}:${purpose}`;
  const exp = actionPermits.get(key);
  if (!exp) return false;
  if (exp <= Date.now()) {
    actionPermits.delete(key);
    return false;
  }
  return true;
}

export function clearUserMasterPinState(userId: string): void {
  if (!userId) return;
  for (const key of Array.from(actionPermits.keys())) {
    if (key.startsWith(`${userId}:`)) {
      actionPermits.delete(key);
    }
  }
}

/**
 * Reusable Express middleware protecting sensitive backend API routes
 * with the server-side 8-digit Master Security PIN permit.
 */
export function requireMasterPinMiddleware(
  purpose: MasterPinPurpose,
  options?: {
    allowStudentSelfRead?: boolean;
    allowTeacherSelfRead?: boolean;
  }
) {
  return async (req: any, res: any, next: any) => {
    try {
      const { verifyAccessToken } = await import('./serverAuth');
      let token: string | null = null;
      if (req.cookies) {
        token =
          req.cookies.auth_access_token ||
          req.cookies.auth_token ||
          req.cookies.access_token ||
          req.cookies.token ||
          null;
      }
      if (!token && req.headers?.authorization?.startsWith('Bearer ')) {
        token = req.headers.authorization.substring(7);
      }
      if (!token) {
        return res.status(401).json({
          success: false,
          message: 'احراز هویت الزامی است.',
        });
      }

      const verification = verifyAccessToken(token);
      if (!verification.valid || !verification.decoded) {
        return res.status(401).json({
          success: false,
          message: 'نشست کاربری معتبر نیست یا منقضی شده است.',
        });
      }

      const caller: any = verification.decoded;
      const role = String(caller.role || '').toLowerCase();
      const level = Number(caller.level) || 3;
      const callerId = String(caller.id || caller.userId || caller.username || '').trim();

      // Allow student self-service GET on their own tuition/loan records
      if (
        options?.allowStudentSelfRead &&
        req.method === 'GET' &&
        (role === 'student' || level === 3) &&
        role !== 'teacher'
      ) {
        const paramStudentId = String(req.params?.studentId || '').trim();
        const myIds = new Set(
          [caller.studentId, caller.id, caller.userId, caller.nationalId, caller.username]
            .filter(Boolean)
            .map((x: any) => String(x).trim())
        );
        if (paramStudentId && myIds.has(paramStudentId)) {
          return next();
        }
      }

      // Allow teachers to read their own profile/schedule
      if (options?.allowTeacherSelfRead && req.method === 'GET' && role === 'teacher') {
        const paramId = String(req.params?.id || '').trim();
        const myIds = new Set(
          [caller.teacherId, caller.linkedTeacherId, caller.id, caller.userId, caller.username]
            .filter(Boolean)
            .map((x: any) => String(x).trim())
        );
        if (paramId && myIds.has(paramId)) {
          return next();
        }
      }

      if (!isMasterPinConfigured()) {
        return res.status(403).json({
          success: false,
          code: 'MASTER_PIN_NOT_CONFIGURED',
          message:
            'برای دسترسی به این بخش، ابتدا باید متغیر محیطی MASTER_SECURITY_PIN (۸ رقمی) روی سرور تنظیم شود.',
        });
      }

      if (!callerId || !hasValidActionPermit(callerId, purpose)) {
        return res.status(403).json({
          success: false,
          code: 'MASTER_PIN_REQUIRED',
          purpose,
          message: `برای «${getPurposeLabel(purpose)}»، تایید پین کد امنیتی ۸ رقمی در سرور الزامی است.`,
        });
      }

      return next();
    } catch {
      return res.status(403).json({
        success: false,
        code: 'MASTER_PIN_REQUIRED',
        purpose,
        message: 'خطا در بررسی مجوز امنیتی پین کد ۸ رقمی.',
      });
    }
  };
}

/**
 * Records a critical security alert when a user fails the 8-digit Master PIN 3 times
 * and forces immediate logout by revoking all of that user's sessions.
 */
export async function handleThreeStrikeLockout(params: {
  user: any;
  purpose: MasterPinPurpose;
  ipAddress: string;
}): Promise<void> {
  const { user, purpose, ipAddress } = params;
  const userId = String(user?.id || user?.userId || '').trim();
  const username = String(user?.username || 'unknown').trim();
  const fullName = String(user?.fullName || user?.name || username).trim();
  const roleTitle = String(user?.roleTitle || user?.role || 'مسئول').trim();
  const purposeLabel = PURPOSE_LABELS[purpose] || purpose;

  const message = `هشدار امنیتی بحرانی: «${fullName}» (${username} - ${roleTitle}) پین کد امنیتی ۸ رقمی را ۳ بار متوالی اشتباه وارد کرد و از حساب کاربری خارج شد. [بخش: ${purposeLabel}] [IP: ${ipAddress}]`;

  // 1. Revoke all active server sessions & clear action permits
  if (userId) {
    try {
      revokeAllUserSessions(userId);
    } catch {}
    clearUserMasterPinState(userId);
  }
  if (username) {
    try {
      revokeAllUserSessions(username);
    } catch {}
  }

  // 2. Record in mon_events (primary source of LogViewer / «لاگ‌ها و هشدارها»)
  try {
    recordMonitoringEvent({
      eventType: 'failed_login',
      severity: 'critical',
      sectionName: 'پین کد امنیتی ۸ رقمی',
      routePath: '/api/master-pin/verify',
      statusCode: 403,
      userId: userId || username,
      userRole: roleTitle,
      displayName: `${fullName} (${username})`,
      shortMessage: message,
      metadata: {
        type: 'MASTER_PIN_3_STRIKES',
        username,
        fullName,
        roleTitle,
        purpose,
        purposeLabel,
        ipAddress,
        attempts: MASTER_PIN_MAX_ATTEMPTS,
      },
    });
  } catch (e) {
    console.warn('[MasterPin Alert] Failed recording mon_event:', e);
  }

  // 3. Record in app_logs collection (secondary fallback source in LogViewer)
  try {
    const logId = `mpin_alert_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    await MysqlRepository.saveDocument('app_logs', logId, {
      id: logId,
      level: 'critical',
      path: 'امنیت پین کد ۸ رقمی',
      message,
      user_name: `${fullName} (${username})`,
      user_role: roleTitle,
      trace_id: logId,
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    console.warn('[MasterPin Alert] Failed saving app_logs doc:', e);
  }

  // 4. Record IMMEDIATELY in audit_logs & server audit and flush before returning
  try {
    await logAudit({
      action: 'MASTER_PIN_LOCKOUT',
      collectionName: 'security',
      recordId: userId || username,
      userId: userId || username,
      userName: `${fullName} (${username})`,
      userRole: String(user?.role || ''),
      ipAddress,
      status: 'failed',
      errorMessage: message,
      details: { purpose, purposeLabel, attempts: MASTER_PIN_MAX_ATTEMPTS },
    });
    await flushAuditQueue();
  } catch {}

  try {
    await logServerAudit({
      userId: userId || username,
      username,
      action: 'ALERT_MASTER_PIN_3_STRIKES',
      entityType: 'security_alert',
      entityId: userId || username,
      description: message,
      ipAddress,
    });
  } catch {}

  console.warn(`[🚨 SECURITY ALERT] ${message}`);
}

export function getPurposeLabel(purpose: MasterPinPurpose): string {
  return PURPOSE_LABELS[purpose] || purpose;
}
