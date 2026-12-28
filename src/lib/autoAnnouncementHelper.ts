import {
  Announcement,
  MealReservationPeriod,
  StudyPeriod
} from '../types';
import {
  dateToShamsi,
  normalizeShamsiDateStr,
  shamsiToDate,
  toEnglishDigits
} from './jalali';

export const AUTO_STUDY_PERIOD_PREFIX = 'auto_study_period_';
export const AUTO_MEAL_PERIOD_PREFIX = 'auto_meal_period_';

export function getStudyPeriodAnnouncementId(periodId: string): string {
  return `${AUTO_STUDY_PERIOD_PREFIX}${String(periodId).trim()}`;
}

export function getMealPeriodAnnouncementId(periodId: string): string {
  return `${AUTO_MEAL_PERIOD_PREFIX}${String(periodId).trim()}`;
}

const ROLE_TITLE_KEYWORDS = [
  'مسئول',
  'مسول',
  'مدیریت',
  'مدیر',
  'معاون',
  'واحد',
  'سامانه',
  'دبیرخانه',
  'اداره',
  'آموزش',
  'تغذیه',
  'مالی'
];

function looksLikeRoleTitle(value?: string | null): boolean {
  const clean = String(value || '').trim();
  if (!clean) return false;
  return ROLE_TITLE_KEYWORDS.some(keyword => clean.includes(keyword));
}

function mapRoleKeyOrUsernameToLabel(role?: string | null, username?: string | null): string | null {
  const r = String(role || '').toLowerCase().trim();
  const u = String(username || '').toUpperCase().trim();

  if (r === 'education_manager' || r === 'education_officer' || u === 'SHAH' || u === 'SHAHPOORI') {
    return 'مسئول آموزش';
  }
  if (r === 'school_manager' || r === 'manager_principal' || u === 'RAHNAMA') {
    return 'مدیر مدرسه';
  }
  if (r === 'finance_manager' || r === 'accountant' || r.includes('finance')) {
    return 'مسئول مالی';
  }
  if (r === 'dormitory_manager' || r.includes('dorm')) {
    return 'مسئول خوابگاه';
  }
  if (r === 'study_supervisor' || r.includes('study')) {
    return 'مسئول مطالعات';
  }
  if (r.startsWith('grade_supervisor')) {
    return 'مسئول پایه';
  }
  if (r === 'super_admin' || u === 'SADEGH') {
    return 'مدیریت سامانه';
  }
  return null;
}

/**
 * Resolves the official institutional role title (never a personal name) for automatic announcements.
 */
export function resolveAnnouncementIssuerRole(
  actorUser?: any,
  kind?: 'study_period' | 'meal_period'
): string {
  const mappedRole = mapRoleKeyOrUsernameToLabel(actorUser?.role, actorUser?.username);
  if (mappedRole && mappedRole !== 'مدیریت سامانه') {
    return mappedRole;
  }
  if (kind === 'meal_period') return 'مسئول تغذیه';
  if (kind === 'study_period') return 'مسئول آموزش';

  const rawRoleTitle = String(actorUser?.roleTitle || '').trim();
  if (rawRoleTitle && looksLikeRoleTitle(rawRoleTitle)) {
    return rawRoleTitle;
  }
  return mappedRole || 'مسئول آموزش';
}

/**
 * Returns the issuer label shown at the bottom of an announcement.
 * For automatic announcements, strictly returns the role title (never a personal name),
 * even for previously stored records that contain a staff member's name.
 */
export function getAnnouncementDisplaySender(item?: Partial<Announcement> | null): string {
  if (!item) return 'مسئول آموزش';
  const idStr = String(item.id || '');
  const isAutoStudy =
    item.autoSourceType === 'study_period' || idStr.startsWith(AUTO_STUDY_PERIOD_PREFIX);
  const isAutoMeal =
    item.autoSourceType === 'meal_period' || idStr.startsWith(AUTO_MEAL_PERIOD_PREFIX);

  if (isAutoStudy || isAutoMeal) {
    const rawName = String(item.createdByName || '').trim();
    const mappedByUsername = mapRoleKeyOrUsernameToLabel(undefined, item.createdBy);
    if (mappedByUsername && mappedByUsername !== 'مدیریت سامانه') {
      return mappedByUsername;
    }
    if (rawName && looksLikeRoleTitle(rawName)) {
      return rawName.replace(/\s*\(خودکار\)\s*/g, '').trim();
    }
    if (isAutoMeal) return 'مسئول تغذیه';
    return 'مسئول آموزش';
  }

  return String(item.createdByName || '').trim() || 'مسئول آموزش';
}

/**
 * Shared authorization check matching backend RBAC in serverDataApi.ts:
 * Strictly non-read-only Super Admin (excluding school_manager/RAHNAMA) and Education Officer.
 */
export function canUserManageAnnouncements(user: any): boolean {
  if (!user) return false;
  if (user.isReadOnly === true || user.canEdit === false) return false;
  const uName = String(user.username || '').toUpperCase().trim();
  const role = String(user.role || '').trim();
  const level = Number(user.level) || 0;
  if (role === 'school_manager' || role === 'manager_principal' || uName === 'RAHNAMA') {
    return false;
  }
  return (
    role === 'super_admin' ||
    uName === 'SADEGH' ||
    (level === 1 && role !== 'school_manager') ||
    role === 'education_manager' ||
    role === 'education_officer' ||
    uName === 'SHAH' ||
    uName === 'SHAHPOORI'
  );
}

function formatReadableShamsiDate(raw?: string | null): string {
  if (!raw) return '';
  const str = String(raw).trim();
  if (!str) return '';
  const eng = toEnglishDigits(str);
  if (/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}$/.test(eng)) {
    return normalizeShamsiDateStr(eng);
  }
  const parsed = new Date(str);
  if (!isNaN(parsed.getTime())) {
    try {
      return parsed.toLocaleDateString('fa-IR');
    } catch {
      return dateToShamsi(parsed);
    }
  }
  return str;
}

/**
 * Evaluates whether a StudyPeriod is currently open for registration.
 * Mirrors logic in src/components/study/studyUtils.ts (isPeriodClosed).
 */
export function isStudyPeriodCurrentlyOpen(period?: Partial<StudyPeriod> | null): boolean {
  if (!period) return false;
  if ((period as any).isDeleted === true || (period as any).status === 'deleted') {
    return false;
  }
  if (
    period.isClosed === true ||
    (period as any).isClosed === 'true' ||
    period.status === 'closed' ||
    period.isActive === false ||
    (period as any).status === 'inactive' ||
    (period as any).status === 'locked'
  ) {
    return false;
  }

  const parseDT = (dateRaw?: string, timeRaw?: string, endOfDay = false): Date | null => {
    if (!dateRaw || !String(dateRaw).trim()) return null;
    try {
      const dStr = toEnglishDigits(String(dateRaw)).trim();
      let dt: Date | null = null;
      if (dStr.includes('/') || dStr.includes('-')) {
        const norm = dStr.replace(/-/g, '/');
        const parts = norm.split('/');
        if (parts.length === 3 && parseInt(parts[0], 10) < 1700) {
          dt = shamsiToDate(norm);
        } else {
          dt = new Date(dStr);
        }
      } else {
        dt = new Date(dStr);
      }
      if (!dt || isNaN(dt.getTime())) return null;
      if (timeRaw && /^\d{1,2}:\d{2}/.test(toEnglishDigits(String(timeRaw)).trim())) {
        const [hh, mm] = toEnglishDigits(String(timeRaw)).trim().split(':').map(n => parseInt(n, 10));
        if (!isNaN(hh) && !isNaN(mm)) {
          dt.setHours(hh, mm, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
          return dt;
        }
      }
      if (endOfDay) dt.setHours(23, 59, 59, 999);
      else dt.setHours(0, 0, 0, 0);
      return dt;
    } catch {
      return null;
    }
  };

  const now = new Date();
  const manualOpenedAtMs = period.manualOpenedAt ? new Date(period.manualOpenedAt).getTime() : 0;
  const closeAt = parseDT(period.autoCloseDate || period.deadlineDate, period.autoCloseTime, true);
  if (closeAt && now.getTime() > closeAt.getTime()) {
    const reopenedAfterClose = (period as any).manuallyOpened === true && manualOpenedAtMs > closeAt.getTime();
    if (!reopenedAfterClose) return false;
  }
  const openAt = parseDT(period.autoOpenDate, period.autoOpenTime, false);
  if (openAt && now.getTime() < openAt.getTime()) {
    const reopenedBeforeOpen = (period as any).manuallyOpened === true && manualOpenedAtMs > 0;
    if (!reopenedBeforeOpen) return false;
  }
  return true;
}

/**
 * Evaluates whether a MealReservationPeriod is currently open for reservation.
 * Mirrors logic in src/components/finance/LunchManagement.tsx (getPeriodStatusInfo).
 */
export function isMealPeriodCurrentlyOpen(period?: Partial<MealReservationPeriod> | null): boolean {
  if (!period) return false;
  if ((period as any).isDeleted === true || (period as any).status === 'deleted') {
    return false;
  }
  if (period.isManuallyClosed === true || period.status !== 'open') {
    return false;
  }
  if (period.deadlineDate) {
    const todayShamsi = normalizeShamsiDateStr(dateToShamsi(new Date()));
    const normDeadline = normalizeShamsiDateStr(period.deadlineDate);
    if (/^\d{4}\/\d{2}\/\d{2}$/.test(normDeadline) && todayShamsi > normDeadline) {
      return false;
    }
  }
  return true;
}

export function buildDefaultStudyPeriodAnnouncementContent(period: Partial<StudyPeriod>): {
  title: string;
  message: string;
} {
  const periodTitle = String(period.title || 'دوره جدید').trim();
  const startLabel = formatReadableShamsiDate(period.startDate);
  const endLabel = formatReadableShamsiDate(period.endDate);
  const deadlineLabel = formatReadableShamsiDate(period.deadlineDate);

  const lines: string[] = [
    `به اطلاع تمامی کاربران گرامی می‌رساند دوره ثبت مطالعه «${periodTitle}» هم‌اکنون باز شده است.`
  ];
  if (startLabel && endLabel) {
    lines.push(`بازه مطالعاتی: ${startLabel} تا ${endLabel}`);
  }
  if (deadlineLabel) {
    lines.push(`مهلت ثبت گزارش مطالعه: تا پایان ${deadlineLabel}`);
  }
  lines.push('لطفاً در بازه زمانی مقرر نسبت به ثبت ساعات مطالعه در سامانه اقدام فرمایید.');

  return {
    title: `آغاز ثبت مطالعه: ${periodTitle}`,
    message: lines.join('\n')
  };
}

export function buildDefaultMealPeriodAnnouncementContent(period: Partial<MealReservationPeriod>): {
  title: string;
  message: string;
} {
  const periodTitle = String(period.title || 'دوره جدید').trim();
  const hasLunch = period.enableLunch !== false;
  const hasDinner = period.enableDinner !== false;
  const mealTypeLabel =
    hasLunch && hasDinner ? 'نهار و شام' : hasLunch ? 'نهار' : hasDinner ? 'شام' : 'غذا';

  const startLabel = formatReadableShamsiDate(period.startDate);
  const endLabel = formatReadableShamsiDate(period.endDate);
  const deadlineLabel = formatReadableShamsiDate(period.deadlineDate);

  const lines: string[] = [
    `به اطلاع تمامی کاربران گرامی می‌رساند سامانه رزرو ${mealTypeLabel} برای «${periodTitle}» هم‌اکنون باز شد.`
  ];
  if (startLabel && endLabel) {
    lines.push(`بازه زمانی دوره: ${startLabel} تا ${endLabel}`);
  }
  if (deadlineLabel) {
    lines.push(`مهلت نهایی ثبت یا تغییر رزرو: تا پایان ${deadlineLabel}`);
  }
  lines.push('لطفاً در مهلت تعیین‌شده نسبت به ثبت رزرو وعده‌های خود اقدام فرمایید.');

  return {
    title: `آغاز رزرو ${mealTypeLabel}: ${periodTitle}`,
    message: lines.join('\n')
  };
}

export interface AutoAnnouncementTransitionResult {
  action: 'upsert' | 'delete' | 'noop';
  id: string;
  announcement?: Announcement;
}

/**
 * Computes whether a period change (study_periods or finance_meal_periods) should create,
 * update, deactivate, or delete an automatic announcement, while strictly honoring
 * Education Officer / Super Admin edits (isCustomized) and manual deactivations (manuallyDeactivated).
 */
export function computePeriodAutoAnnouncementUpdate(params: {
  kind: 'study_period' | 'meal_period';
  period: any;
  previousPeriod?: any;
  existingAnnouncement?: Announcement | null;
  actorUser?: any;
  nowIso?: string;
}): AutoAnnouncementTransitionResult {
  const { kind, period, previousPeriod, existingAnnouncement, actorUser } = params;
  const nowIso = params.nowIso || new Date().toISOString();
  const periodId = String(period?.id || previousPeriod?.id || '').trim();
  const annId =
    kind === 'study_period'
      ? getStudyPeriodAnnouncementId(periodId)
      : getMealPeriodAnnouncementId(periodId);

  if (!periodId) {
    return { action: 'noop', id: annId };
  }

  // Period was deleted or soft-deleted
  if (!period || period.isDeleted === true || period.status === 'deleted') {
    if (existingAnnouncement) {
      return { action: 'delete', id: annId };
    }
    return { action: 'noop', id: annId };
  }

  const wasOpen =
    kind === 'study_period'
      ? isStudyPeriodCurrentlyOpen(previousPeriod)
      : isMealPeriodCurrentlyOpen(previousPeriod);
  const isNowOpen =
    kind === 'study_period'
      ? isStudyPeriodCurrentlyOpen(period)
      : isMealPeriodCurrentlyOpen(period);

  const defaultContent =
    kind === 'study_period'
      ? buildDefaultStudyPeriodAnnouncementContent(period)
      : buildDefaultMealPeriodAnnouncementContent(period);

  const actorUsername = String(
    actorUser?.username || period?.createdBy || 'system'
  );
  const actorRoleLabel = resolveAnnouncementIssuerRole(actorUser, kind);

  // 1. Newly created open period OR explicit closed -> open transition
  if (!wasOpen && isNowOpen) {
    if (!existingAnnouncement) {
      return {
        action: 'upsert',
        id: annId,
        announcement: {
          id: annId,
          title: defaultContent.title,
          message: defaultContent.message,
          priority: 'important',
          targetAudience: 'all',
          isActive: true,
          autoSourceType: kind,
          sourcePeriodId: periodId,
          isCustomized: false,
          manuallyDeactivated: false,
          createdAt: nowIso,
          createdBy: actorUsername,
          createdByName: actorRoleLabel,
          updated_at: nowIso,
          version: 1
        }
      };
    }

    // If Education Officer / Super Admin manually deactivated this announcement, respect their decision
    if (existingAnnouncement.manuallyDeactivated === true) {
      return { action: 'noop', id: annId };
    }

    const nextVersion = (Number(existingAnnouncement.version) || 0) + 1;
    const keepCustom = existingAnnouncement.isCustomized === true;
    const normalizedSender = looksLikeRoleTitle(existingAnnouncement.createdByName)
      ? existingAnnouncement.createdByName
      : actorRoleLabel;
    return {
      action: 'upsert',
      id: annId,
      announcement: {
        ...existingAnnouncement,
        id: annId,
        title: keepCustom ? existingAnnouncement.title : defaultContent.title,
        message: keepCustom ? existingAnnouncement.message : defaultContent.message,
        targetAudience: keepCustom ? existingAnnouncement.targetAudience : 'all',
        createdByName: normalizedSender,
        isActive: true,
        autoSourceType: kind,
        sourcePeriodId: periodId,
        manuallyDeactivated: false,
        updated_at: nowIso,
        version: nextVersion
      }
    };
  }

  // 2. Period was already open and remains open (e.g., deadline/hours/price edited)
  if (wasOpen && isNowOpen) {
    if (!existingAnnouncement) {
      // Do not resurrect if admin deleted it
      return { action: 'noop', id: annId };
    }
    if (
      existingAnnouncement.isCustomized === true ||
      existingAnnouncement.manuallyDeactivated === true ||
      existingAnnouncement.isActive === false
    ) {
      return { action: 'noop', id: annId };
    }
    if (
      existingAnnouncement.title !== defaultContent.title ||
      existingAnnouncement.message !== defaultContent.message
    ) {
      const nextVersion = (Number(existingAnnouncement.version) || 0) + 1;
      return {
        action: 'upsert',
        id: annId,
        announcement: {
          ...existingAnnouncement,
          title: defaultContent.title,
          message: defaultContent.message,
          updated_at: nowIso,
          version: nextVersion
        }
      };
    }
    return { action: 'noop', id: annId };
  }

  // 3. Open -> Closed transition: deactivate announcement (preserve custom text & manuallyDeactivated flag)
  if (wasOpen && !isNowOpen) {
    if (existingAnnouncement && existingAnnouncement.isActive !== false) {
      const nextVersion = (Number(existingAnnouncement.version) || 0) + 1;
      return {
        action: 'upsert',
        id: annId,
        announcement: {
          ...existingAnnouncement,
          isActive: false,
          updated_at: nowIso,
          version: nextVersion
        }
      };
    }
  }

  return { action: 'noop', id: annId };
}
