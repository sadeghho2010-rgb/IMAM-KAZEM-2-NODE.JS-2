import {
  AcademicHolidayItem,
  AttendanceSessionLog,
  AttendanceSettings,
  CounselingSessionGrade,
  FinanceDestinationAccount,
  FinanceStudentOverride,
  FinanceTransferBucketKey,
  FinanceTransferBucketSummary,
  MealReservationPeriod,
  PeriodicStudyLog,
  Student,
  StudentClaimRecord,
  StudentFinancialProfile,
  StudentMealReservation,
  StudyDailyEntry,
  StudyPeriod,
  TuitionCalculationBreakdown,
  TuitionCalculationSettings
} from '../types';
import {
  dateToShamsi,
  getShamsi21To20Cycle,
  getTodayShamsi,
  normalizeShamsiDateStr
} from './jalali';
import {
  buildStudentCanonicalMatcher,
  classifyAttendanceRecord,
  computeLateConvertedAbsences,
  consolidateAttendanceLogs,
  isDateOfficialHoliday,
  resolveAttendanceRules
} from './attendanceRules';

export interface StudentLunchFallbackItem {
  id: string;
  studentId: string;
  monthlyMealsCount: number;
  mealPrice: number;
  subsidyDiscount?: number;
}

export interface TuitionAttendanceAggregate {
  present: number;
  directUnexcused: number;
  excused: number;
  rawLateCount: number;
  qualifyingLateCount: number;
  ignoredLateCount: number;
  lateMinutesTotal: number;
  lateConvertedAbsences: number;
  effectiveUnexcused: number;
  unspecified: number;
  warningCount: number;
  totalSessions: number;
}

export interface TuitionStudyPeriodInfo {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  mandatoryMinutes: number;
}

export interface TuitionStudyAggregate {
  byPeriodMinutes: Record<string, number>;
  totalMinutes: number;
  warningIssued: boolean;
}

export interface TuitionCounselingAggregate {
  countA: number;
  countB: number;
  countC: number;
  countD: number;
  countAbsence: number;
  total: number;
}

export interface TuitionMealAggregate {
  lunchCount: number;
  dinnerCount: number;
  kitchenAmount: number;
  source: 'reservations' | 'lunch_items' | 'none';
}

export interface TuitionDebtDetail {
  claimId: string;
  title: string;
  remainingBefore: number;
  monthlyScheduled: number;
  appliedThisCycle: number;
  remainingAfter: number;
  bucketKey: FinanceTransferBucketKey;
  destinationAccountId: string;
  destinationTitle: string;
  bankInfo?: string;
}

export interface TuitionRowComputed {
  student: Student;
  profile?: StudentFinancialProfile;
  override?: FinanceStudentOverride;
  hasOverride: boolean;
  overriddenFields: string[];
  // مقادیر اصلی خوانده‌شده از سامانه (فقط‌خواندنی)
  source: {
    isMarried: boolean;
    childrenCount: number;
    isRobed: boolean;
    livingStatus: 'پدری' | 'خوابگاه' | 'اجاره ای' | 'شخصی' | 'سایر';
    studyMinutes: number;
    studyByPeriodMinutes: Record<string, number>;
    unexcusedAbsences: number;
    excusedAbsences: number;
    rawLateCount: number;
    qualifyingLateCount: number;
    ignoredLateCount: number;
    lateMinutesTotal: number;
    lateConvertedAbsences: number;
    directUnexcusedAbsences: number;
    counselingA: number;
    counselingB: number;
    counselingC: number;
    counselingD: number;
    counselingAbsence: number;
    lunchCount: number;
    dinnerCount: number;
    kitchenAmount: number;
    loanTotalRemaining: number;
    loanMonthlyScheduled: number;
    hasVoluntaryFund: boolean;
    fundContributionMonthly: number;
    totalDebtRemaining: number;
    debtMonthlyScheduled: number;
  };
  // مقادیر موثر در محاسبه شهریه (پس از اعمال ویرایش‌های مستقل مالی)
  effective: {
    isMarried: boolean;
    childrenCount: number;
    isRobed: boolean;
    livingStatus: 'پدری' | 'خوابگاه' | 'اجاره ای' | 'شخصی' | 'سایر';
    studyMinutes: number;
    unexcusedAbsences: number;
    excusedAbsences: number;
    lateConvertedAbsences: number;
    counselingA: number;
    counselingB: number;
    counselingC: number;
    counselingD: number;
    lunchCount: number;
    dinnerCount: number;
    kitchenAmount: number;
    loanInstallment: number;
    hasVoluntaryFund: boolean;
    fundContribution: number;
    debtDeduction: number;
    debtRemainingAfter: number;
    manualAdjustmentAmount: number;
    manualAdjustmentReason: string;
    educationAdjustmentAmount: number;
    educationAdjustmentReason: string;
  };
  debts: TuitionDebtDetail[];
  breakdown: TuitionCalculationBreakdown;
}

const normalizePersian = (val?: string) =>
  String(val || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\s+/g, ' ').trim();

const normalizeGradeDate = (raw?: string): string => {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return normalizeShamsiDateStr(dateToShamsi(parsed));
    }
  }
  return normalizeShamsiDateStr(trimmed);
};

export function getDefaultTuitionCycle(offsetMonths = 0): {
  startDate: string;
  endDate: string;
  title: string;
} {
  const cycle = getShamsi21To20Cycle(getTodayShamsi(), offsetMonths);
  return {
    startDate: cycle.start,
    endDate: cycle.end,
    title: `شهریه ${cycle.title}`
  };
}

export function formatMinutesAsHours(mins: number): string {
  const safe = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0 && m === 0) return '۰';
  if (m === 0) return `${h.toLocaleString('fa-IR')} س`;
  if (h === 0) return `${m.toLocaleString('fa-IR')} د`;
  return `${h.toLocaleString('fa-IR')}:${String(m).padStart(2, '0').replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])}`;
}

export function formatToman(value: number): string {
  return Math.round(value || 0).toLocaleString('fa-IR');
}

export const BUCKET_LABELS: Record<FinanceTransferBucketKey, string> = {
  kitchen: 'مسئول رفاهی / آشپزخانه',
  qard_fund: 'صندوق قرض‌الحسنه',
  research: 'مسئول پژوهش',
  education: 'مسئول آموزش',
  cultural: 'امور فرهنگی',
  other: 'سایر حساب‌های مقصد'
};

/**
 * 1. Read-only Attendance & Late Aggregation using Finance's independent late rule.
 * NEVER modifies Education's attendance records or settings.
 */
export function aggregateAttendanceForTuition(
  students: Student[],
  attendanceLogs: AttendanceSessionLog[],
  educationAttendanceSettings: AttendanceSettings | null | undefined,
  academicHolidays: AcademicHolidayItem[],
  startDate: string,
  endDate: string,
  tuitionSettings: TuitionCalculationSettings
): Record<string, TuitionAttendanceAggregate> {
  const result: Record<string, TuitionAttendanceAggregate> = {};
  students.forEach(s => {
    result[s.id] = {
      present: 0,
      directUnexcused: 0,
      excused: 0,
      rawLateCount: 0,
      qualifyingLateCount: 0,
      ignoredLateCount: 0,
      lateMinutesTotal: 0,
      lateConvertedAbsences: 0,
      effectiveUnexcused: 0,
      unspecified: 0,
      warningCount: 0,
      totalSessions: 0
    };
  });

  const normStart = normalizeShamsiDateStr(startDate);
  const normEnd = normalizeShamsiDateStr(endDate);
  const matchStudentId = buildStudentCanonicalMatcher(students);
  const consolidated = consolidateAttendanceLogs(attendanceLogs || []);
  const eduRules = resolveAttendanceRules(educationAttendanceSettings);

  const useFinanceLateRule = tuitionSettings.financeLateRuleEnabled ?? true;
  const lateThreshold = Math.max(0, Number(tuitionSettings.financeLateThresholdMinutes ?? 5));
  const lateMode = tuitionSettings.financeLateRuleMode || 'direct_absence';
  const lateRatio = Math.max(1, Number(tuitionSettings.financeLateToAbsenceRatio ?? 3));

  consolidated.forEach(session => {
    if (session.isCancelled) return;
    const sDate = normalizeShamsiDateStr(session.date);
    if (!sDate) return;
    if (normStart && sDate < normStart) return;
    if (normEnd && sDate > normEnd) return;
    if (isDateOfficialHoliday(sDate, session.grade, academicHolidays)) return;

    if (!Array.isArray(session.students)) return;
    session.students.forEach(rec => {
      const canonicalId = matchStudentId(rec) || String(rec.studentId || '').trim();
      if (!canonicalId) return;
      if (!result[canonicalId]) {
        result[canonicalId] = {
          present: 0,
          directUnexcused: 0,
          excused: 0,
          rawLateCount: 0,
          qualifyingLateCount: 0,
          ignoredLateCount: 0,
          lateMinutesTotal: 0,
          lateConvertedAbsences: 0,
          effectiveUnexcused: 0,
          unspecified: 0,
          warningCount: 0,
          totalSessions: 0
        };
      }
      const entry = result[canonicalId];
      entry.totalSessions++;
      if (rec.hasEducationalWarning) entry.warningCount++;

      const rawStatus = String(rec.status || '');
      if (rawStatus === 'present') {
        entry.present++;
      } else if (rawStatus === 'absent' || rawStatus === 'absent_unexcused' || rawStatus === 'unexcused') {
        entry.directUnexcused++;
      } else if (rawStatus === 'excused' || rawStatus === 'absent_excused') {
        entry.excused++;
      } else if (rawStatus === 'late') {
        entry.rawLateCount++;
        const mins = Number(rec.lateMinutes || 0);
        entry.lateMinutesTotal += Math.max(0, mins);
        if (useFinanceLateRule) {
          // Strict rule requested: late > threshold counts; <= threshold has no tuition penalty.
          // If lateMinutes wasn't recorded at all (>0 check failed and undefined), treat as qualifying only when threshold === 0
          const hasExplicitMinutes = rec.lateMinutes !== undefined && rec.lateMinutes !== null && String(rec.lateMinutes).trim() !== '';
          if (hasExplicitMinutes) {
            if (mins > lateThreshold) {
              entry.qualifyingLateCount++;
            } else {
              entry.ignoredLateCount++;
            }
          } else {
            if (lateThreshold === 0) entry.qualifyingLateCount++;
            else entry.ignoredLateCount++;
          }
        } else {
          const classified = classifyAttendanceRecord(rec, eduRules);
          if (classified.effectiveStatus === 'absent') {
            entry.directUnexcused++;
          } else if (classified.effectiveStatus === 'late') {
            entry.qualifyingLateCount++;
          } else if (classified.ignoredLate) {
            entry.ignoredLateCount++;
          } else {
            entry.present++;
          }
        }
      } else {
        entry.unspecified++;
      }
    });
  });

  Object.values(result).forEach(entry => {
    if (useFinanceLateRule) {
      if (lateMode === 'direct_absence') {
        entry.lateConvertedAbsences = entry.qualifyingLateCount;
      } else {
        entry.lateConvertedAbsences = Math.floor(entry.qualifyingLateCount / lateRatio);
      }
    } else {
      entry.lateConvertedAbsences = computeLateConvertedAbsences(entry.qualifyingLateCount, eduRules);
    }
    entry.effectiveUnexcused = entry.directUnexcused + entry.lateConvertedAbsences;
  });

  return result;
}

/**
 * 2. Read-only Multi-Period Study Aggregation.
 * Shows exact breakdown for EVERY overlapping study period (e.g., 4 periods in a month) + total sum.
 * NEVER injects fake fallback hours (0 = 0!).
 */
export function aggregateStudyForTuition(
  students: Student[],
  studyPeriods: StudyPeriod[],
  studyDailyEntries: StudyDailyEntry[],
  studyLogs: PeriodicStudyLog[],
  startDate: string,
  endDate: string
): {
  periods: TuitionStudyPeriodInfo[];
  byStudent: Record<string, TuitionStudyAggregate>;
  totalMandatoryMinutes: number;
  averageMinutes: number;
} {
  const normStart = normalizeShamsiDateStr(startDate);
  const normEnd = normalizeShamsiDateStr(endDate);

  const periods: TuitionStudyPeriodInfo[] = (studyPeriods || [])
    .filter(p => {
      const pStart = normalizeShamsiDateStr(p.startDate);
      const pEnd = normalizeShamsiDateStr(p.endDate);
      if (!pStart && !pEnd) return false;
      return (!normEnd || !pStart || pStart <= normEnd) && (!normStart || !pEnd || pEnd >= normStart);
    })
    .sort((a, b) => normalizeShamsiDateStr(a.startDate).localeCompare(normalizeShamsiDateStr(b.startDate)))
    .map(p => ({
      id: p.id,
      title: p.title || `${p.startDate} تا ${p.endDate}`,
      startDate: normalizeShamsiDateStr(p.startDate),
      endDate: normalizeShamsiDateStr(p.endDate),
      mandatoryMinutes: Math.round((Number(p.mandatoryHours) || 0) * 60)
    }));

  const byStudent: Record<string, TuitionStudyAggregate> = {};
  students.forEach(s => {
    byStudent[s.id] = {
      byPeriodMinutes: {},
      totalMinutes: 0,
      warningIssued: false
    };
  });

  // Track whether a student has daily entries for a given period to prevent double-counting
  const dailyCovered = new Set<string>();

  if (periods.length > 0) {
    // Attribute daily entries to matching period(s)
    (studyDailyEntries || []).forEach(entry => {
      const eDate = normalizeShamsiDateStr(entry.entryDate);
      if (!eDate || !byStudent[entry.studentId]) return;
      const mins =
        Number(entry.totalMinutes || 0) ||
        Math.round(((Number(entry.studyHours) || 0) + (Number(entry.discussionHours) || 0)) * 60);
      if (mins <= 0) return;

      const matchedPeriod = periods.find(
        p => (!p.startDate || eDate >= p.startDate) && (!p.endDate || eDate <= p.endDate)
      );
      if (matchedPeriod) {
        dailyCovered.add(`${entry.studentId}::${matchedPeriod.id}`);
        byStudent[entry.studentId].byPeriodMinutes[matchedPeriod.id] =
          (byStudent[entry.studentId].byPeriodMinutes[matchedPeriod.id] || 0) + mins;
      }
    });

    // Fall back strictly to periodic_study_logs for (student, period) pairs without daily entries
    (studyLogs || []).forEach(log => {
      if (!byStudent[log.studentId]) return;
      const matchedPeriod = periods.find(p => p.id === log.periodId);
      if (!matchedPeriod) return;
      if ((log.warningsCount || 0) > 0) {
        byStudent[log.studentId].warningIssued = true;
      }
      if (dailyCovered.has(`${log.studentId}::${matchedPeriod.id}`)) return;
      const mins = Math.round(
        ((Number(log.studyHours) || 0) + (Number(log.discussionHours) || 0) || Number(log.hours) || 0) * 60
      );
      if (mins > 0) {
        byStudent[log.studentId].byPeriodMinutes[matchedPeriod.id] =
          (byStudent[log.studentId].byPeriodMinutes[matchedPeriod.id] || 0) + mins;
      }
    });
  } else {
    // No defined study periods overlapping this range: still capture raw daily entries within [startDate, endDate]
    (studyDailyEntries || []).forEach(entry => {
      const eDate = normalizeShamsiDateStr(entry.entryDate);
      if (!eDate || !byStudent[entry.studentId]) return;
      if (normStart && eDate < normStart) return;
      if (normEnd && eDate > normEnd) return;
      const mins =
        Number(entry.totalMinutes || 0) ||
        Math.round(((Number(entry.studyHours) || 0) + (Number(entry.discussionHours) || 0)) * 60);
      byStudent[entry.studentId].totalMinutes += Math.max(0, mins);
    });
  }

  // Sum per-period minutes into exact totalMinutes
  let sumAllStudents = 0;
  Object.values(byStudent).forEach(agg => {
    if (periods.length > 0) {
      agg.totalMinutes = periods.reduce((acc, p) => acc + (agg.byPeriodMinutes[p.id] || 0), 0);
    }
    sumAllStudents += agg.totalMinutes;
  });

  const totalMandatoryFromPeriods = periods.reduce((acc, p) => acc + p.mandatoryMinutes, 0);
  const totalMandatoryMinutes = totalMandatoryFromPeriods > 0 ? totalMandatoryFromPeriods : 40 * 60;
  const averageMinutes = students.length > 0 ? Math.round(sumAllStudents / students.length) : 0;

  return {
    periods,
    byStudent,
    totalMandatoryMinutes,
    averageMinutes
  };
}

/**
 * 3. Read-only Counseling Grade Counts (الف / ب / ج / د / غیبت).
 * Deduplicates per (student, course, date) and NEVER injects fake grades (0 = 0!).
 */
export function aggregateCounselingForTuition(
  students: Student[],
  counselingGrades: CounselingSessionGrade[],
  startDate: string,
  endDate: string
): Record<string, TuitionCounselingAggregate> {
  const result: Record<string, TuitionCounselingAggregate> = {};
  const byId = new Map<string, string>();
  const byCode = new Map<string, string>();
  const byNational = new Map<string, string>();
  const byName = new Map<string, string>();

  students.forEach(s => {
    result[s.id] = { countA: 0, countB: 0, countC: 0, countD: 0, countAbsence: 0, total: 0 };
    byId.set(String(s.id).trim(), s.id);
    if (s.studentCode) byCode.set(String(s.studentCode).trim().toLowerCase(), s.id);
    if (s.nationalId) byNational.set(String(s.nationalId).trim(), s.id);
    if (s.name) byName.set(normalizePersian(s.name), s.id);
  });

  const resolveId = (cg: CounselingSessionGrade): string => {
    const rawId = String(cg.studentId || (cg as any).student_id || '').trim();
    if (rawId && byId.has(rawId)) return byId.get(rawId)!;
    if (rawId && byCode.has(rawId.toLowerCase())) return byCode.get(rawId.toLowerCase())!;
    if (rawId && byNational.has(rawId)) return byNational.get(rawId)!;
    const rawCode = String((cg as any).studentCode || '').trim().toLowerCase();
    if (rawCode && byCode.has(rawCode)) return byCode.get(rawCode)!;
    const rawNat = String((cg as any).nationalId || '').trim();
    if (rawNat && byNational.has(rawNat)) return byNational.get(rawNat)!;
    const normName = normalizePersian(cg.studentName);
    if (normName && byName.has(normName)) return byName.get(normName)!;
    return rawId || normName;
  };

  const normStart = normalizeShamsiDateStr(startDate);
  const normEnd = normalizeShamsiDateStr(endDate);
  const dedupMap = new Map<string, { resolvedId: string; grade: CounselingSessionGrade }>();

  (counselingGrades || []).forEach(cg => {
    const rawDate = cg.sessionDate || (cg as any).date || (cg as any).session_date;
    const gDate = normalizeGradeDate(rawDate);
    if (!gDate) return;
    if (normStart && gDate < normStart) return;
    if (normEnd && gDate > normEnd) return;

    const resolvedId = resolveId(cg);
    if (!resolvedId) return;

    const dedupKey = `${resolvedId}::${normalizePersian(cg.courseTitle || '')}::${gDate}`;
    const existing = dedupMap.get(dedupKey);
    if (!existing) {
      dedupMap.set(dedupKey, { resolvedId, grade: cg });
    } else {
      const curVer = Number((cg as any).version || 0);
      const oldVer = Number((existing.grade as any).version || 0);
      const curTs = new Date(cg.updatedAt || cg.createdAt || 0).getTime();
      const oldTs = new Date(existing.grade.updatedAt || existing.grade.createdAt || 0).getTime();
      if (curVer > oldVer || (curVer === oldVer && curTs >= oldTs)) {
        dedupMap.set(dedupKey, { resolvedId, grade: cg });
      }
    }
  });

  dedupMap.forEach(({ resolvedId, grade: cg }) => {
    if (!result[resolvedId]) {
      result[resolvedId] = { countA: 0, countB: 0, countC: 0, countD: 0, countAbsence: 0, total: 0 };
    }
    const bucket = result[resolvedId];

    const recordToken = (rawVal: any) => {
      const token = normalizePersian(String(rawVal || ''));
      if (!token) return;
      bucket.total++;
      if (token === 'الف') bucket.countA++;
      else if (token === 'ب') bucket.countB++;
      else if (token === 'ج') bucket.countC++;
      else if (token === 'د') bucket.countD++;
      else if (token === 'غیبت' || token === 'عدم انجام تکلیف') bucket.countAbsence++;
    };

    recordToken(cg.participationScore || (cg as any).score);
    recordToken(cg.researchScore);
  });

  return result;
}

/**
 * 4. Read-only Meal Reservation Aggregation (Lunch & Dinner).
 */
export function aggregateMealsForTuition(
  students: Student[],
  mealPeriods: MealReservationPeriod[],
  mealReservations: StudentMealReservation[],
  lunchItems: StudentLunchFallbackItem[],
  startDate: string,
  endDate: string,
  settings: TuitionCalculationSettings
): Record<string, TuitionMealAggregate> {
  const result: Record<string, TuitionMealAggregate> = {};
  students.forEach(s => {
    result[s.id] = { lunchCount: 0, dinnerCount: 0, kitchenAmount: 0, source: 'none' };
  });

  const normStart = normalizeShamsiDateStr(startDate);
  const normEnd = normalizeShamsiDateStr(endDate);

  const relevantPeriodIds = new Set(
    (mealPeriods || [])
      .filter(mp => {
        const mpStart = normalizeShamsiDateStr(mp.startDate);
        const mpEnd = normalizeShamsiDateStr(mp.endDate);
        return (!normEnd || !mpStart || mpStart <= normEnd) && (!normStart || !mpEnd || mpEnd >= normStart);
      })
      .map(mp => mp.id)
  );

  const lunchPrice = Number(settings.lunchCostPerDay ?? settings.dailyLunchCost ?? 45000);
  const dinnerPrice = Number(settings.dinnerCostPerDay ?? settings.dailyDinnerCost ?? 30000);

  students.forEach(s => {
    const matching = (mealReservations || []).filter(
      mr => mr.studentId === s.id && (relevantPeriodIds.size === 0 ? false : relevantPeriodIds.has(mr.periodId))
    );

    if (matching.length > 0) {
      let lunchCount = 0;
      let dinnerCount = 0;
      let kitchenAmount = 0;
      matching.forEach(res => {
        lunchCount += Number(res.totalCalculatedLunches || 0);
        dinnerCount += Number(res.totalCalculatedDinners || 0);
        const resCost = Number(res.finalDeductionAmount ?? res.totalMealCost ?? 0);
        kitchenAmount += resCost > 0
          ? resCost
          : Number(res.totalCalculatedLunches || 0) * lunchPrice + Number(res.totalCalculatedDinners || 0) * dinnerPrice;
      });
      result[s.id] = { lunchCount, dinnerCount, kitchenAmount, source: 'reservations' };
    } else if (relevantPeriodIds.size === 0) {
      const li = (lunchItems || []).find(item => item.studentId === s.id);
      if (li && (li.monthlyMealsCount || 0) > 0) {
        const count = Number(li.monthlyMealsCount || 0);
        const price = Number(li.mealPrice || lunchPrice);
        const discount = Number(li.subsidyDiscount || 0);
        result[s.id] = {
          lunchCount: count,
          dinnerCount: 0,
          kitchenAmount: Math.max(0, count * price - discount),
          source: 'lunch_items'
        };
      }
    }
  });

  return result;
}

/**
 * 5. Explicit Destination Account Bucket Resolver (no fragile blind guessing).
 */
export function resolveDestinationBucket(
  accountId: string | undefined,
  claimTitle: string,
  destinationAccountTitle: string | undefined,
  destinationAccounts: FinanceDestinationAccount[],
  settings: TuitionCalculationSettings
): { bucketKey: FinanceTransferBucketKey; account?: FinanceDestinationAccount } {
  const matchedAccount = accountId
    ? destinationAccounts.find(a => a.id === accountId)
    : undefined;

  if (accountId) {
    if (settings.welfareAccountId && accountId === settings.welfareAccountId) {
      return { bucketKey: 'kitchen', account: matchedAccount };
    }
    if (settings.qardFundAccountId && accountId === settings.qardFundAccountId) {
      return { bucketKey: 'qard_fund', account: matchedAccount };
    }
    if (settings.researchAccountId && accountId === settings.researchAccountId) {
      return { bucketKey: 'research', account: matchedAccount };
    }
    if (settings.educationAccountId && accountId === settings.educationAccountId) {
      return { bucketKey: 'education', account: matchedAccount };
    }
    if (settings.culturalAccountId && accountId === settings.culturalAccountId) {
      return { bucketKey: 'cultural', account: matchedAccount };
    }
  }

  if (matchedAccount?.category === 'kitchen') return { bucketKey: 'kitchen', account: matchedAccount };
  if (matchedAccount?.category === 'qard_fund') return { bucketKey: 'qard_fund', account: matchedAccount };
  if (matchedAccount?.category === 'cultural') return { bucketKey: 'cultural', account: matchedAccount };

  const text = `${claimTitle || ''} ${destinationAccountTitle || ''} ${matchedAccount?.title || ''}`.toLowerCase();
  if (text.includes('پژوهش') || text.includes('مقاله') || text.includes('کتاب')) {
    return { bucketKey: 'research', account: matchedAccount };
  }
  if (text.includes('آموزش') || text.includes('آزمون') || text.includes('کلاس')) {
    return { bucketKey: 'education', account: matchedAccount };
  }
  if (text.includes('رفاه') || text.includes('ناهار') || text.includes('شام') || text.includes('آشپز') || text.includes('سلف')) {
    return { bucketKey: 'kitchen', account: matchedAccount };
  }
  if (text.includes('صندوق') || text.includes('وام') || text.includes('قرض')) {
    return { bucketKey: 'qard_fund', account: matchedAccount };
  }
  if (text.includes('فرهنگ') || text.includes('عتبات') || text.includes('اردو') || text.includes('کربلا') || text.includes('مشهد')) {
    return { bucketKey: 'cultural', account: matchedAccount };
  }

  return { bucketKey: 'other', account: matchedAccount };
}

export function resolveAccountForBucket(
  bucketKey: FinanceTransferBucketKey,
  destinationAccounts: FinanceDestinationAccount[],
  settings: TuitionCalculationSettings
): FinanceDestinationAccount | undefined {
  const idMap: Partial<Record<FinanceTransferBucketKey, string | undefined>> = {
    kitchen: settings.welfareAccountId,
    qard_fund: settings.qardFundAccountId,
    research: settings.researchAccountId,
    education: settings.educationAccountId,
    cultural: settings.culturalAccountId
  };
  const explicitId = idMap[bucketKey];
  if (explicitId) {
    const found = destinationAccounts.find(a => a.id === explicitId);
    if (found) return found;
  }
  if (bucketKey === 'kitchen') {
    return destinationAccounts.find(a => a.category === 'kitchen' || a.title.includes('رفاه') || a.title.includes('آشپز') || a.title.includes('سلف'));
  }
  if (bucketKey === 'qard_fund') {
    return destinationAccounts.find(a => a.category === 'qard_fund' || a.title.includes('صندوق') || a.title.includes('قرض'));
  }
  if (bucketKey === 'cultural') {
    return destinationAccounts.find(a => a.category === 'cultural' || a.title.includes('فرهنگ'));
  }
  if (bucketKey === 'research') {
    return destinationAccounts.find(a => a.title.includes('پژوهش'));
  }
  if (bucketKey === 'education') {
    return destinationAccounts.find(a => a.title.includes('آموزش'));
  }
  return undefined;
}

/**
 * 6. Master Pure Calculation Function per Student.
 * Keeps source snapshot intact alongside effective finance-overridden values.
 */
export function computeTuitionRow(params: {
  student: Student;
  profile?: StudentFinancialProfile;
  override?: FinanceStudentOverride;
  attendance: TuitionAttendanceAggregate;
  study: TuitionStudyAggregate;
  studyPeriods: TuitionStudyPeriodInfo[];
  totalMandatoryStudyMinutes: number;
  avgStudyMinutes: number;
  counseling: TuitionCounselingAggregate;
  meals: TuitionMealAggregate;
  loans: any[];
  claims: StudentClaimRecord[];
  destinationAccounts: FinanceDestinationAccount[];
  settings: TuitionCalculationSettings;
  periodTitle: string;
}): TuitionRowComputed {
  const {
    student,
    profile,
    override,
    attendance,
    study,
    studyPeriods,
    totalMandatoryStudyMinutes,
    avgStudyMinutes,
    counseling,
    meals,
    loans,
    claims,
    destinationAccounts,
    settings,
    periodTitle
  } = params;

  // Source snapshot (read-only values from live modules)
  const srcIsMarried = student.maritalStatus === 'متاهل' || Boolean(profile?.isMarried);
  const srcChildren = Number(student.childrenCount ?? profile?.childrenCount ?? 0);
  const srcIsRobed = student.tammomStatus === 'معمم' || Boolean(profile?.isRobed) || Boolean(profile?.isTammam);
  const srcLiving = (student.livingStatus || profile?.livingStatus || 'پدری') as 'پدری' | 'خوابگاه' | 'اجاره ای' | 'شخصی' | 'سایر';

  const activeLoans = (loans || []).filter(
    l => l.studentId === student.id && l.status === 'active' && Number(l.remainingBalance ?? l.remainingAmount ?? l.amount ?? 0) > 0
  );
  const srcLoanTotalRemaining = activeLoans.reduce(
    (sum, l) => sum + Number(l.remainingBalance ?? l.remainingAmount ?? l.amount ?? 0),
    0
  );
  const srcLoanMonthlyScheduled =
    activeLoans.reduce((sum, l) => sum + Number(l.monthlyInstallment || 0), 0) ||
    Number(profile?.activeLoanInstallment ?? profile?.monthlyLoanInstallment ?? 0);

  const srcFundAmount = Number(profile?.fundContributionMonthly ?? profile?.fundContribution ?? 0);
  const srcHasVoluntaryFund =
    profile?.hasVoluntaryFundContribution !== undefined
      ? Boolean(profile.hasVoluntaryFundContribution)
      : srcFundAmount > 0;

  const activeClaims = (claims || []).filter(
    c =>
      c.studentId === student.id &&
      c.status === 'active' &&
      Number(c.remainingAmount ?? c.totalDebtAmount ?? 0) > 0 &&
      (!settings.enabledClaimCategoryIds ||
        settings.enabledClaimCategoryIds.length === 0 ||
        settings.enabledClaimCategoryIds.includes(c.claimCategoryId))
  );

  const debts: TuitionDebtDetail[] = activeClaims.map(clm => {
    const remainingBefore = Math.max(0, Number(clm.remainingAmount ?? clm.totalDebtAmount ?? 0));
    const monthlyScheduled = Math.max(0, Number(clm.monthlyDeductionAmount || 0));
    const appliedThisCycle = settings.deductClaims !== false ? Math.min(monthlyScheduled, remainingBefore) : 0;
    const { bucketKey, account } = resolveDestinationBucket(
      clm.destinationAccountId,
      clm.claimTitle,
      clm.destinationAccountTitle,
      destinationAccounts,
      settings
    );
    return {
      claimId: clm.id,
      title: clm.claimTitle,
      remainingBefore,
      monthlyScheduled,
      appliedThisCycle,
      remainingAfter: Math.max(0, remainingBefore - appliedThisCycle),
      bucketKey,
      destinationAccountId: account?.id || clm.destinationAccountId || '',
      destinationTitle: account?.title || clm.destinationAccountTitle || BUCKET_LABELS[bucketKey],
      bankInfo: account?.shebaNumber || clm.destinationBankInfo
    };
  });

  const srcTotalDebtRemaining = debts.reduce((s, d) => s + d.remainingBefore, 0);
  const srcDebtMonthlyScheduled = debts.reduce((s, d) => s + d.appliedThisCycle, 0);

  // Track which fields Finance explicitly overrode
  const overriddenFields: string[] = [];
  if (override?.overrideIsMarried !== undefined) overriddenFields.push('تاهل');
  if (override?.overrideChildrenCount !== undefined) overriddenFields.push('اولاد');
  if (override?.overrideIsRobed !== undefined) overriddenFields.push('تلبس');
  if (override?.overrideLivingStatus !== undefined) overriddenFields.push('مسکن');
  if (override?.overrideStudyMinutes !== undefined) overriddenFields.push('مطالعه');
  if (override?.overrideStudyBonus !== undefined) overriddenFields.push('پاداش مطالعه');
  if (override?.overrideStudyPenalty !== undefined) overriddenFields.push('جریمه مطالعه');
  if (override?.overrideUnexcusedAbsences !== undefined) overriddenFields.push('غیبت غیرموجه');
  if (override?.overrideExcusedAbsences !== undefined) overriddenFields.push('غیبت موجه');
  if (override?.overrideEffectiveLateAbsences !== undefined) overriddenFields.push('تاخیر موثر');
  if (override?.ignoreAbsencePenalty) overriddenFields.push('معافیت غیبت');
  if (
    override?.overrideCounselingA !== undefined ||
    override?.overrideCounselingB !== undefined ||
    override?.overrideCounselingC !== undefined ||
    override?.overrideCounselingD !== undefined
  ) {
    overriddenFields.push('مشاوره');
  }
  if (override?.overrideLunchCount !== undefined) overriddenFields.push('ناهار');
  if (override?.overrideDinnerCount !== undefined) overriddenFields.push('شام');
  if (override?.overrideLoanInstallment !== undefined) overriddenFields.push('قسط وام');
  if (override?.overrideHasVoluntaryFund !== undefined || override?.overrideFundContribution !== undefined) {
    overriddenFields.push('قرض‌الحسنه');
  }
  if (override?.overrideDebtDeduction !== undefined) overriddenFields.push('کسر بدهی');
  if ((override?.manualAdjustmentAmount || 0) !== 0) overriddenFields.push('تعدیل دستی');
  if ((override?.educationAdjustmentAmount || 0) !== 0) overriddenFields.push('تعدیل آموزش');
  if (override?.overrideBaseTuition !== undefined) overriddenFields.push('شهریه پایه');

  // Effective values (finance overrides apply ONLY to calculation, never source DB)
  const effIsMarried = override?.overrideIsMarried ?? srcIsMarried;
  const effChildren = Math.max(0, Number(override?.overrideChildrenCount ?? srcChildren));
  const effIsRobed = override?.overrideIsRobed ?? srcIsRobed;
  const effLiving = override?.overrideLivingStatus ?? srcLiving;

  const effStudyMinutes = Math.max(0, Number(override?.overrideStudyMinutes ?? study.totalMinutes));
  const effLateConverted = Math.max(0, Number(override?.overrideEffectiveLateAbsences ?? attendance.lateConvertedAbsences));
  const effUnexcused =
    override?.overrideUnexcusedAbsences !== undefined
      ? Math.max(0, Number(override.overrideUnexcusedAbsences))
      : attendance.directUnexcused + effLateConverted;
  const effExcused = Math.max(0, Number(override?.overrideExcusedAbsences ?? attendance.excused));

  const effCounselA = Math.max(0, Number(override?.overrideCounselingA ?? counseling.countA));
  const effCounselB = Math.max(0, Number(override?.overrideCounselingB ?? counseling.countB));
  const effCounselC = Math.max(0, Number(override?.overrideCounselingC ?? counseling.countC));
  const effCounselD = Math.max(0, Number(override?.overrideCounselingD ?? counseling.countD));

  const lunchPrice = Number(settings.lunchCostPerDay ?? settings.dailyLunchCost ?? 45000);
  const dinnerPrice = Number(settings.dinnerCostPerDay ?? settings.dailyDinnerCost ?? 30000);

  const effLunchCount = Math.max(0, Number(override?.overrideLunchCount ?? meals.lunchCount));
  const effDinnerCount = Math.max(0, Number(override?.overrideDinnerCount ?? meals.dinnerCount));
  const mealsOverridden = override?.overrideLunchCount !== undefined || override?.overrideDinnerCount !== undefined;
  const effKitchenAmount = mealsOverridden
    ? Math.max(0, effLunchCount * lunchPrice + effDinnerCount * dinnerPrice)
    : meals.kitchenAmount;

  const effLoanInstallment =
    override?.overrideLoanInstallment !== undefined
      ? Math.max(0, Number(override.overrideLoanInstallment))
      : settings.deductActiveLoans !== false
      ? Math.min(srcLoanMonthlyScheduled, srcLoanTotalRemaining > 0 ? srcLoanTotalRemaining : srcLoanMonthlyScheduled)
      : 0;

  const effHasVoluntaryFund = override?.overrideHasVoluntaryFund ?? srcHasVoluntaryFund;
  const rawFundAmount =
    override?.overrideFundContribution !== undefined
      ? Math.max(0, Number(override.overrideFundContribution))
      : srcFundAmount > 0
      ? srcFundAmount
      : Number(settings.defaultFundContribution ?? 0);
  const effFundContribution =
    settings.deductFundContribution !== false && effHasVoluntaryFund ? rawFundAmount : 0;

  const effDebtDeduction =
    override?.overrideDebtDeduction !== undefined
      ? Math.min(Math.max(0, Number(override.overrideDebtDeduction)), srcTotalDebtRemaining)
      : srcDebtMonthlyScheduled;

  const effDebtRemainingAfter = Math.max(0, srcTotalDebtRemaining - effDebtDeduction);

  const manualAdjustmentAmount = Number(override?.manualAdjustmentAmount ?? profile?.manualAdjustmentAmount ?? 0);
  const manualAdjustmentReason = override?.manualAdjustmentReason ?? profile?.manualAdjustmentReason ?? '';
  const educationAdjustmentAmount = Number(override?.educationAdjustmentAmount ?? 0);
  const educationAdjustmentReason = override?.educationAdjustmentReason ?? '';

  // ===================== EARNINGS =====================
  let baseAmount = 0;
  if (override?.overrideBaseTuition !== undefined) {
    baseAmount = Math.max(0, Number(override.overrideBaseTuition));
  } else if (settings.isBaseTuitionEqualForMarried) {
    baseAmount = Number(settings.singleBaseTuition ?? settings.baseSingleTuition ?? 2000000);
  } else {
    baseAmount = effIsMarried
      ? Number(settings.marriedBaseTuition ?? settings.baseMarriedTuition ?? 3200000)
      : Number(settings.singleBaseTuition ?? settings.baseSingleTuition ?? 2000000);
  }

  let maritalBonus = 0;
  if (effIsMarried && settings.hasMarriageBonus) {
    if (settings.marriageBonusType === 'percentage') {
      maritalBonus = Math.round(baseAmount * (Number(settings.marriageBonusPercent ?? 25) / 100));
    } else {
      maritalBonus = Number(settings.marriageBonusAmount ?? 0);
    }
  }

  const childAllowanceTotal =
    settings.hasChildAllowance && effChildren > 0
      ? effChildren * Number(settings.childAllowancePerChild ?? settings.childAllowance ?? 350000)
      : 0;

  const turbanAllowance =
    settings.hasTurbanAllowance && effIsRobed
      ? Number(settings.turbanAllowance ?? settings.clericalHabitBonus ?? 500000)
      : 0;

  let housingAllowance = 0;
  if (settings.hasHousingAllowance) {
    if (effLiving === 'اجاره ای') {
      housingAllowance = Number(settings.housingAllowanceRented ?? settings.housingSubsidy ?? 600000);
    } else if (effLiving === 'خوابگاه') {
      housingAllowance = Number(settings.housingAllowanceDorm ?? 250000);
    }
  }

  // Study bonus / penalty
  const studyDiff = effStudyMinutes - totalMandatoryStudyMinutes;
  const bonusBaseMins = settings.studyBonusBase === 'average' ? avgStudyMinutes : totalMandatoryStudyMinutes;
  const bonusDiffMins = Math.max(0, effStudyMinutes - bonusBaseMins);

  let studyBonusAmount = 0;
  if (override?.overrideStudyBonus !== undefined) {
    studyBonusAmount = Math.max(0, Number(override.overrideStudyBonus));
  } else if (settings.studyBonusEnabled && bonusDiffMins > 0) {
    if (settings.studyBonusTiered && settings.studyBonusTiers && settings.studyBonusTiers.length > 0) {
      const sorted = [...settings.studyBonusTiers].sort((a, b) => a.minMinutes - b.minMinutes);
      for (const tier of sorted) {
        if (bonusDiffMins >= tier.minMinutes) studyBonusAmount += Number(tier.amount || 0);
      }
    } else {
      const threshold = Number(settings.studyBonusThresholdMinutes || 0);
      const effectiveBonusMins = Math.max(0, bonusDiffMins - threshold);
      if (effectiveBonusMins > 0) {
        if (settings.studyBonusCalculationType === 'fixed') {
          studyBonusAmount = Number(settings.studyBonusFixedAmount || 0);
        } else {
          const rate = Number(settings.studyBonusRatePerHour ?? settings.studyBonusPerHour ?? 30000);
          studyBonusAmount = Math.round((effectiveBonusMins / 60) * rate);
        }
      }
    }
  }

  const penaltyBaseMins = settings.studyPenaltyBase === 'average' ? avgStudyMinutes : totalMandatoryStudyMinutes;
  const deficitMinutes = Math.max(0, penaltyBaseMins - effStudyMinutes);

  let studyPenaltyAmount = 0;
  if (override?.overrideStudyPenalty !== undefined) {
    studyPenaltyAmount = Math.max(0, Number(override.overrideStudyPenalty));
  } else if (settings.studyPenaltyEnabled && deficitMinutes > 0) {
    if (settings.studyPenaltyTiered && settings.studyPenaltyTiers && settings.studyPenaltyTiers.length > 0) {
      const sorted = [...settings.studyPenaltyTiers].sort((a, b) => a.minMinutes - b.minMinutes);
      for (const tier of sorted) {
        if (deficitMinutes >= tier.minMinutes) studyPenaltyAmount += Number(tier.amount || 0);
      }
    } else if (settings.studyPenaltyCalculationType === 'fixed') {
      studyPenaltyAmount = Number(settings.studyPenaltyFixedAmount || 0);
    } else {
      const rate = Number(settings.studyPenaltyRatePerHour ?? settings.studyPenaltyPerHour ?? 25000);
      studyPenaltyAmount = Math.round((deficitMinutes / 60) * rate);
    }
  }

  // Absence penalty (includes effective late-converted absences)
  let absencePenaltyAmount = 0;
  if (settings.absenceDeductionEnabled && !override?.ignoreAbsencePenalty) {
    if (settings.absenceDeductionMode === 'both_different') {
      const uRate = Number(settings.absencePenaltyUnexcusedAmount ?? settings.absencePenaltyPerSession ?? 90000);
      const eRate = Number(settings.absencePenaltyExcusedAmount ?? 25000);
      absencePenaltyAmount = effUnexcused * uRate + effExcused * eRate;
    } else if (settings.absencePenaltyUnexcusedType === 'percentage') {
      absencePenaltyAmount = Math.round(baseAmount * (Number(settings.absencePenaltyUnexcusedPercent ?? 4) / 100) * effUnexcused);
    } else {
      const uRate = Number(settings.absencePenaltyUnexcusedAmount ?? settings.absencePenaltyPerSession ?? 90000);
      absencePenaltyAmount = effUnexcused * uRate;
    }
  }

  // Counseling bonus (A/B/C/D)
  const counselingNetRaw =
    effCounselA * Number(settings.counselingGradeABonus ?? 30000) +
    effCounselB * Number(settings.counselingGradeBBonus ?? 15000) +
    effCounselC * Number(settings.counselingGradeCBonus ?? 0) +
    effCounselD * Number(settings.counselingGradeDBonus ?? 0);
  const counselingBonusAmount = Math.max(0, counselingNetRaw);
  const counselingPenaltyAmount = counselingNetRaw < 0 ? Math.abs(counselingNetRaw) : 0;

  // General incentive
  let generalIncentiveAmount = 0;
  if (settings.enableGeneralIncentive) {
    if (settings.generalIncentiveType === 'percentage') {
      generalIncentiveAmount = Math.round(baseAmount * (Number(settings.generalIncentivePercent ?? 5) / 100));
    } else {
      generalIncentiveAmount = Number(settings.generalIncentiveAmount ?? 0);
    }
  }

  // ===================== TYPE 1 DEDUCTIONS (non-transferable) =====================
  const manualPos = manualAdjustmentAmount > 0 ? manualAdjustmentAmount : 0;
  const manualNeg = manualAdjustmentAmount < 0 ? Math.abs(manualAdjustmentAmount) : 0;
  const eduPos = educationAdjustmentAmount > 0 ? educationAdjustmentAmount : 0;
  const eduNeg = educationAdjustmentAmount < 0 ? Math.abs(educationAdjustmentAmount) : 0;

  const totalAdditions =
    maritalBonus +
    childAllowanceTotal +
    turbanAllowance +
    housingAllowance +
    studyBonusAmount +
    counselingBonusAmount +
    generalIncentiveAmount +
    manualPos +
    eduPos;

  const type1DeductionsTotal =
    studyPenaltyAmount + absencePenaltyAmount + counselingPenaltyAmount + manualNeg + eduNeg;

  const grossEarnedTuition = Math.max(0, baseAmount + totalAdditions - type1DeductionsTotal);

  // ===================== TYPE 2 DEDUCTIONS (transferable to destination accounts) =====================
  const bucketTotals: Record<FinanceTransferBucketKey, number> = {
    kitchen: effKitchenAmount,
    qard_fund: effLoanInstallment + effFundContribution,
    research: 0,
    education: 0,
    cultural: 0,
    other: 0
  };

  // Scale claim deductions cleanly if Finance overrode total debt deduction
  let claimsDeductionsList: NonNullable<TuitionCalculationBreakdown['claimsDeductions']> = [];
  if (override?.overrideDebtDeduction !== undefined) {
    let remainingToAllocate = effDebtDeduction;
    claimsDeductionsList = debts.map(d => {
      const alloc = Math.min(remainingToAllocate, d.remainingBefore);
      remainingToAllocate = Math.max(0, remainingToAllocate - alloc);
      bucketTotals[d.bucketKey] += alloc;
      return {
        claimId: d.claimId,
        title: d.title,
        amount: alloc,
        destinationAccountId: d.destinationAccountId,
        destinationTitle: d.destinationTitle,
        bankInfo: d.bankInfo
      };
    }).filter(x => x.amount > 0);
  } else {
    claimsDeductionsList = debts.map(d => {
      bucketTotals[d.bucketKey] += d.appliedThisCycle;
      return {
        claimId: d.claimId,
        title: d.title,
        amount: d.appliedThisCycle,
        destinationAccountId: d.destinationAccountId,
        destinationTitle: d.destinationTitle,
        bankInfo: d.bankInfo
      };
    }).filter(x => x.amount > 0);
  }

  const transferBuckets: FinanceTransferBucketSummary[] = (
    ['kitchen', 'qard_fund', 'research', 'education', 'cultural', 'other'] as FinanceTransferBucketKey[]
  )
    .map(key => {
      const acc = resolveAccountForBucket(key, destinationAccounts, settings);
      return {
        bucketKey: key,
        title: BUCKET_LABELS[key],
        accountId: acc?.id,
        accountHolder: acc?.accountHolder,
        bankName: acc?.bankName,
        sheba: acc?.shebaNumber || acc?.accountNumber,
        amount: Math.round(bucketTotals[key] || 0)
      };
    })
    .filter(b => b.amount > 0);

  const type2DeductionsTotal =
    bucketTotals.kitchen +
    bucketTotals.qard_fund +
    bucketTotals.research +
    bucketTotals.education +
    bucketTotals.cultural +
    bucketTotals.other;

  const netPayableTuition = Math.max(0, grossEarnedTuition - type2DeductionsTotal);

  const studyPeriodTotals = studyPeriods.map(p => ({
    periodId: p.id,
    title: p.title,
    minutes: study.byPeriodMinutes[p.id] || 0
  }));

  const breakdown: TuitionCalculationBreakdown = {
    studentId: student.id,
    studentName: student.name,
    nationalId: student.nationalId,
    instituteCode: student.instituteCode,
    phoneNumber: student.phoneNumber,
    grade: student.grade || '',
    periodTitle,
    maritalStatus: effIsMarried ? 'متاهل' : 'مجرد',
    childrenCount: effChildren,
    livingStatus: effLiving,
    isTammam: effIsRobed,
    bankAccount: student.bankAccount1 || profile?.bankAccount,
    bankSheba: student.bankSheba1 || profile?.bankSheba,
    tuitionCode: student.tuitionCode,
    baseTuition: baseAmount,
    baseAmount,
    maritalBonus,
    childAllowanceTotal,
    childAllowance: childAllowanceTotal,
    turbanAllowance,
    robedBonus: turbanAllowance,
    housingAllowance,
    studyMinutesTotal: effStudyMinutes,
    studyRequiredMinutes: totalMandatoryStudyMinutes,
    studyDiffMinutes: studyDiff,
    isAboveStudyRequired: studyDiff > 0,
    isAboveStudyAverage: effStudyMinutes >= avgStudyMinutes && effStudyMinutes > 0,
    studyWarningIssued: study.warningIssued,
    studyBonusAmount,
    studyBonus: studyBonusAmount,
    studyPenaltyAmount,
    studyPeriodTotals,
    totalPresentSessions: attendance.present,
    totalAbsentSessions: effUnexcused + effExcused,
    unexcusedAbsenceCount: effUnexcused,
    excusedAbsenceCount: effExcused,
    totalLateSessions: attendance.rawLateCount,
    lateMinutesTotal: attendance.lateMinutesTotal,
    lateThresholdMinutesUsed: settings.financeLateRuleEnabled === false ? undefined : Number(settings.financeLateThresholdMinutes ?? 5),
    lateConvertedToAbsenceCount: effLateConverted,
    totalUnspecifiedSessions: attendance.unspecified,
    totalEducationalWarnings: attendance.warningCount,
    absencePenaltyAmount,
    absenceDeduction: absencePenaltyAmount,
    counselingGradeACount: effCounselA,
    counselingGradeBCount: effCounselB,
    counselingGradeCCount: effCounselC,
    counselingGradeDCount: effCounselD,
    counselingBonusAmount,
    generalIncentiveAmount,
    generalIncentiveTitle: settings.generalIncentiveTitle,
    manualAdjustmentAmount,
    manualAdjustmentReason,
    educationAdjustmentAmount,
    educationAdjustmentReason,
    educationAdjustmentApplied: educationAdjustmentAmount !== 0,
    lunchDaysCount: effLunchCount,
    dinnerDaysCount: effDinnerCount,
    lunchDeductionAmount: effKitchenAmount,
    lunchDeduction: effKitchenAmount,
    kitchenTransferAmount: bucketTotals.kitchen,
    culturalTransferAmount: bucketTotals.cultural,
    researchTransferAmount: bucketTotals.research,
    educationTransferAmount: bucketTotals.education,
    qardFundTransferAmount: bucketTotals.qard_fund,
    otherTransferAmount: bucketTotals.other,
    transferBuckets,
    loanInstallmentDeduction: effLoanInstallment,
    loanDeduction: effLoanInstallment,
    voluntaryFundEnabled: effHasVoluntaryFund,
    fundContributionDeduction: effFundContribution,
    fundDeduction: effFundContribution,
    totalDebtRemaining: srcTotalDebtRemaining,
    debtRemainingAfterDeduction: effDebtRemainingAfter,
    claimsDeductions: claimsDeductionsList,
    claimsTotalDeduction: effDebtDeduction,
    type1DeductionsTotal,
    grossEarnedTuition,
    type2DeductionsTotal,
    totalAdditions,
    totalEarnings: baseAmount + totalAdditions,
    totalDeductions: type1DeductionsTotal + type2DeductionsTotal,
    hasFinanceOverride: overriddenFields.length > 0,
    netPayableTuition,
    netPayable: netPayableTuition
  };

  return {
    student,
    profile,
    override,
    hasOverride: overriddenFields.length > 0,
    overriddenFields,
    source: {
      isMarried: srcIsMarried,
      childrenCount: srcChildren,
      isRobed: srcIsRobed,
      livingStatus: srcLiving,
      studyMinutes: study.totalMinutes,
      studyByPeriodMinutes: study.byPeriodMinutes,
      unexcusedAbsences: attendance.effectiveUnexcused,
      excusedAbsences: attendance.excused,
      rawLateCount: attendance.rawLateCount,
      qualifyingLateCount: attendance.qualifyingLateCount,
      ignoredLateCount: attendance.ignoredLateCount,
      lateMinutesTotal: attendance.lateMinutesTotal,
      lateConvertedAbsences: attendance.lateConvertedAbsences,
      directUnexcusedAbsences: attendance.directUnexcused,
      counselingA: counseling.countA,
      counselingB: counseling.countB,
      counselingC: counseling.countC,
      counselingD: counseling.countD,
      counselingAbsence: counseling.countAbsence,
      lunchCount: meals.lunchCount,
      dinnerCount: meals.dinnerCount,
      kitchenAmount: meals.kitchenAmount,
      loanTotalRemaining: srcLoanTotalRemaining,
      loanMonthlyScheduled: srcLoanMonthlyScheduled,
      hasVoluntaryFund: srcHasVoluntaryFund,
      fundContributionMonthly: srcFundAmount,
      totalDebtRemaining: srcTotalDebtRemaining,
      debtMonthlyScheduled: srcDebtMonthlyScheduled
    },
    effective: {
      isMarried: effIsMarried,
      childrenCount: effChildren,
      isRobed: effIsRobed,
      livingStatus: effLiving,
      studyMinutes: effStudyMinutes,
      unexcusedAbsences: effUnexcused,
      excusedAbsences: effExcused,
      lateConvertedAbsences: effLateConverted,
      counselingA: effCounselA,
      counselingB: effCounselB,
      counselingC: effCounselC,
      counselingD: effCounselD,
      lunchCount: effLunchCount,
      dinnerCount: effDinnerCount,
      kitchenAmount: effKitchenAmount,
      loanInstallment: effLoanInstallment,
      hasVoluntaryFund: effHasVoluntaryFund,
      fundContribution: effFundContribution,
      debtDeduction: effDebtDeduction,
      debtRemainingAfter: effDebtRemainingAfter,
      manualAdjustmentAmount,
      manualAdjustmentReason,
      educationAdjustmentAmount,
      educationAdjustmentReason
    },
    debts,
    breakdown
  };
}
