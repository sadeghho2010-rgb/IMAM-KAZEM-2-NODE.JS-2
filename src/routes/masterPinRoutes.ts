import { Router, Request, Response } from 'express';
import {
  verifyAccessToken,
  fetchUserByUsername,
  fetchAllUsersFromStorage,
  logServerAudit,
} from '../lib/serverAuth';
import {
  isMasterPinConfigured,
  hasInvalidMasterPinFormat,
  isSuperAdminUser,
  isMasterPinRequiredForUser,
  getMasterPinConfig,
  setMasterPinUserEnabled,
  verifyMasterPinConstantTime,
  verifyMasterPinSessionToken,
  signMasterPinSessionToken,
  incrementFailedAttemptAsync,
  resetFailedAttempts,
  getAttemptsRemainingAsync,
  grantActionPermit,
  handleThreeStrikeLockout,
  MASTER_PIN_COOKIE_NAME,
  MASTER_PIN_SESSION_DURATION_MS,
  MasterPinPurpose,
  getPurposeLabel,
} from '../lib/masterPinService';

const router = Router();

const VALID_PURPOSES = new Set<MasterPinPurpose>([
  'panel-login',
  'delete-student',
  'view-teachers-bank',
  'export-students-excel',
  'export-teachers',
  'enter-finance',
  'delete-class',
]);

function setNoStore(res: Response) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string') return forwarded.split(',')[0].trim();
  return req.socket.remoteAddress || '127.0.0.1';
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
  } catch {}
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
  } catch {
    return false;
  }
}

/**
 * GET /api/master-pin/status
 * Checks whether the 8-digit master PIN is configured in env, required for caller,
 * and whether the caller currently holds a valid 20-minute panel session cookie.
 */
router.get('/status', async (req: Request, res: Response) => {
  setNoStore(res);
  const caller = await resolveCallerUser(req);
  if (!caller || caller.isActive === false) {
    return res.status(401).json({ success: false, message: 'احراز هویت الزامی است.' });
  }

  const configured = isMasterPinConfigured();
  const invalidFormat = hasInvalidMasterPinFormat();
  const superAdmin = isSuperAdminUser(caller);
  const requiredForUser = await isMasterPinRequiredForUser(caller);
  const callerId = String(caller.id || caller.userId || caller.username || '').trim();

  const sessionToken = req.cookies?.[MASTER_PIN_COOKIE_NAME];
  const sessionCheck = verifyMasterPinSessionToken(sessionToken, callerId);

  return res.json({
    success: true,
    configured,
    invalidFormat,
    isSuperAdmin: superAdmin,
    requiredForUser,
    sessionValid: sessionCheck.valid,
    sessionExpiresAt: sessionCheck.expiresAt || null,
    sessionDurationMs: MASTER_PIN_SESSION_DURATION_MS,
    attemptsRemaining: await getAttemptsRemainingAsync(caller),
  });
});

/**
 * POST /api/master-pin/verify
 * Verifies the 8-digit Master Security PIN against process.env.MASTER_SECURITY_PIN.
 * Tracks 3 consecutive wrong attempts per user, logging out and recording a critical
 * alert in «لاگ‌ها و هشدارها» on the 3rd failure.
 */
router.post('/verify', async (req: Request, res: Response) => {
  setNoStore(res);
  const caller = await resolveCallerUser(req);
  if (!caller || caller.isActive === false) {
    return res.status(401).json({ success: false, message: 'احراز هویت الزامی است.' });
  }
  if (!verifySameOriginForCookieMutation(req)) {
    return res.status(403).json({ success: false, message: 'درخواست نامعتبر (عدم تطابق مبدا).' });
  }

  if (!isMasterPinConfigured()) {
    return res.status(503).json({
      success: false,
      configured: false,
      message: hasInvalidMasterPinFormat()
        ? 'فرمت متغیر محیطی MASTER_SECURITY_PIN نامعتبر است (باید دقیقاً ۸ رقم عددی باشد).'
        : 'متغیر محیطی MASTER_SECURITY_PIN هنوز روی سرور تنظیم نشده است.',
    });
  }

  const rawPurpose = String(req.body?.purpose || 'panel-login').trim() as MasterPinPurpose;
  const purpose: MasterPinPurpose = VALID_PURPOSES.has(rawPurpose) ? rawPurpose : 'panel-login';
  const pin = String(req.body?.pin || '');
  const callerId = String(caller.id || caller.userId || caller.username || '').trim();
  const ip = getClientIp(req);

  const isValid = verifyMasterPinConstantTime(pin);

  if (!isValid) {
    const attempt = await incrementFailedAttemptAsync(caller);
    if (attempt.lockedOut) {
      await handleThreeStrikeLockout({ user: caller, purpose, ipAddress: ip });

      const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
      res.clearCookie('auth_access_token', { path: '/', secure: isHttps, sameSite: 'strict', httpOnly: true });
      res.clearCookie('auth_refresh_token', { path: '/', secure: isHttps, sameSite: 'strict', httpOnly: true });
      res.clearCookie(MASTER_PIN_COOKIE_NAME, { path: '/', secure: isHttps, sameSite: 'strict', httpOnly: true });

      return res.status(403).json({
        success: false,
        lockedOut: true,
        attemptsUsed: attempt.count,
        attemptsRemaining: 0,
        message: 'به دلیل ۳ بار وارد کردن اشتباه پین کد امنیتی ۸ رقمی، از حساب کاربری خارج شدید و هشدار امنیتی در لاگ‌ها ثبت گردید.',
      });
    }

    return res.status(401).json({
      success: false,
      lockedOut: false,
      attemptsUsed: attempt.count,
      attemptsRemaining: attempt.remaining,
      message: `پین کد امنیتی نادرست است. (${attempt.remaining} تلاش باقی‌مانده)`,
    });
  }

  // Success!
  resetFailedAttempts(caller);
  grantActionPermit(callerId, purpose);

  const { token, expiresAt } = signMasterPinSessionToken(callerId);
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';

  // Refresh the 20-minute panel session cookie on panel-login verification
  if (purpose === 'panel-login') {
    res.cookie(MASTER_PIN_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: 'strict',
      maxAge: MASTER_PIN_SESSION_DURATION_MS,
      path: '/',
    });
  }

  void logServerAudit({
    userId: callerId,
    username: String(caller.username || ''),
    action: 'MASTER_PIN_VERIFIED',
    entityType: 'security',
    entityId: purpose,
    description: `تایید موفق پین کد ۸ رقمی توسط ${caller.name || caller.username} جهت: ${getPurposeLabel(purpose)}`,
    ipAddress: ip,
  }).catch(() => {});

  return res.json({
    success: true,
    purpose,
    sessionExpiresAt: purpose === 'panel-login' ? expiresAt : undefined,
    sessionDurationMs: MASTER_PIN_SESSION_DURATION_MS,
    message: 'پین کد امنیتی با موفقیت تایید شد.',
  });
});

/**
 * GET /api/master-pin/admin/users
 * Super Admin only: returns list of managers/staff with their master PIN toggle status.
 */
router.get('/admin/users', async (req: Request, res: Response) => {
  setNoStore(res);
  const caller = await resolveCallerUser(req);
  if (!caller || caller.isActive === false) {
    return res.status(401).json({ success: false, message: 'احراز هویت الزامی است.' });
  }
  if (!isSuperAdminUser(caller)) {
    return res.status(403).json({ success: false, message: 'فقط سوپر ادمین مجاز به مدیریت پین کد مسئولین است.' });
  }

  try {
    const [allUsers, config] = await Promise.all([
      fetchAllUsersFromStorage(),
      getMasterPinConfig(),
    ]);
    const enabledSet = new Set(config.enabledUserIds);

    const managers = (allUsers || [])
      .filter((u) => {
        const lvl = Number(u.level) || 3;
        const role = String(u.role || '');
        return lvl === 1 || lvl === 2 || role === 'teacher';
      })
      .map((u) => {
        const isSuper = isSuperAdminUser(u);
        return {
          id: String(u.id),
          username: String(u.username || ''),
          name: String(u.name || u.fullName || u.username || ''),
          role: String(u.role || ''),
          roleTitle: String(u.roleTitle || u.role || ''),
          level: Number(u.level) || 3,
          isActive: u.isActive !== false,
          isSuperAdmin: isSuper,
          masterPinRequired: isSuper || enabledSet.has(String(u.id)) || enabledSet.has(String(u.username || '')),
        };
      })
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, 'fa'));

    return res.json({
      success: true,
      configured: isMasterPinConfigured(),
      invalidFormat: hasInvalidMasterPinFormat(),
      users: managers,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'خطا در دریافت لیست مسئولین' });
  }
});

/**
 * POST /api/master-pin/admin/toggle-user
 * Super Admin only: enables or disables mandatory 8-digit Master PIN for a manager.
 */
router.post('/admin/toggle-user', async (req: Request, res: Response) => {
  setNoStore(res);
  const caller = await resolveCallerUser(req);
  if (!caller || caller.isActive === false) {
    return res.status(401).json({ success: false, message: 'احراز هویت الزامی است.' });
  }
  if (!isSuperAdminUser(caller)) {
    return res.status(403).json({ success: false, message: 'فقط سوپر ادمین مجاز به تغییر این تنظیم است.' });
  }
  if (!verifySameOriginForCookieMutation(req)) {
    return res.status(403).json({ success: false, message: 'درخواست نامعتبر (عدم تطابق مبدا).' });
  }

  const targetUserId = String(req.body?.userId || '').trim();
  const enabled = Boolean(req.body?.enabled);

  if (!targetUserId) {
    return res.status(400).json({ success: false, message: 'شناسه کاربر الزامی است.' });
  }

  try {
    const allUsers = await fetchAllUsersFromStorage();
    const target = (allUsers || []).find((u) => String(u.id) === targetUserId || String(u.username) === targetUserId);
    if (!target) {
      return res.status(404).json({ success: false, message: 'کاربر مورد نظر یافت نشد.' });
    }
    if (isSuperAdminUser(target) && !enabled) {
      return res.status(400).json({
        success: false,
        message: 'پین کد ۸ رقمی برای حساب سوپر ادمین همیشه فعال و الزامی است.',
      });
    }

    await setMasterPinUserEnabled({
      targetUserId: String(target.id),
      enabled,
      actorUser: caller,
    });

    void logServerAudit({
      userId: String(caller.id || caller.userId || ''),
      username: String(caller.username || ''),
      action: enabled ? 'MASTER_PIN_USER_ENABLED' : 'MASTER_PIN_USER_DISABLED',
      entityType: 'system_settings',
      entityId: String(target.id),
      description: `${enabled ? 'فعال‌سازی' : 'غیرفعال‌سازی'} پین کد امنیتی ۸ رقمی برای «${target.name || target.username}» توسط سوپر ادمین`,
      ipAddress: getClientIp(req),
    }).catch(() => {});

    return res.json({
      success: true,
      userId: String(target.id),
      enabled,
      message: enabled
        ? `پین کد ۸ رقمی برای «${target.name || target.username}» فعال شد.`
        : `پین کد ۸ رقمی برای «${target.name || target.username}» غیرفعال شد.`,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'خطا در ذخیره تنظیمات' });
  }
});

export default router;
