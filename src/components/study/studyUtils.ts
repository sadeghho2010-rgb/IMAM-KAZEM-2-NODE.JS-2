import { Student, StudyPeriod, PeriodicStudyLog, CourseStudyDetail } from '../../types';
import { toEnglishDigits, shamsiToDate } from '../../lib/jalali';
import { formatStudentDisplayName } from '../../lib/utils';

export interface LogMetric {
  studyHours: number;
  discussionHours: number;
  totalHours: number;
  studyMinutes: number;
  discussionMinutes: number;
  totalMinutes: number;
  coreStudyMinutes: number;
  coreDiscussionMinutes: number;
  coreTotalMinutes: number;
  freeStudyMinutes: number;
  coursesBreakdown: CourseStudyDetail[];
}

export const STANDARD_SYSTEM_GRADES = ['پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰', 'پایه ۱۱'];

export function normalizeGradeLabel(rawGrade?: string | null): string {
  if (!rawGrade) return '';
  const trimmed = String(rawGrade).trim();
  if (!trimmed) return '';
  if (trimmed === 'همه پایه‌ها' || trimmed === 'همه') return trimmed;
  const eng = toEnglishDigits(trimmed);
  if (eng.includes('11')) return 'پایه ۱۱';
  if (eng.includes('10')) return 'پایه ۱۰';
  if (eng.includes('7')) return 'پایه ۷';
  if (eng.includes('8')) return 'پایه ۸';
  if (eng.includes('9')) return 'پایه ۹';
  const withoutDuplicatePrefix = trimmed.replace(/^(پایه\s*)+/, '').trim();
  return withoutDuplicatePrefix ? `پایه ${withoutDuplicatePrefix}` : trimmed;
}

export function getAllSystemGrades(students?: Student[]): string[] {
  const gradeSet = new Set<string>(STANDARD_SYSTEM_GRADES);
  if (Array.isArray(students)) {
    students.forEach(s => {
      if (s?.grade) {
        const norm = normalizeGradeLabel(s.grade);
        if (norm && norm !== 'همه پایه‌ها' && norm !== 'همه') {
          gradeSet.add(norm);
        }
      }
    });
  }
  return Array.from(gradeSet).sort((a, b) => {
    const numA = parseInt(toEnglishDigits(a).replace(/\D/g, ''), 10) || 99;
    const numB = parseInt(toEnglishDigits(b).replace(/\D/g, ''), 10) || 99;
    if (numA !== numB) return numA - numB;
    return a.localeCompare(b, 'fa');
  });
}

export function parseShamsiDateTime(
  dateRaw?: string | null,
  timeRaw?: string | null,
  defaultEndOfDay: boolean = false
): Date | null {
  if (!dateRaw || !String(dateRaw).trim()) return null;
  try {
    const dStr = toEnglishDigits(String(dateRaw)).trim();
    let dt: Date | null = null;
    if (dStr.includes('/') || dStr.includes('-')) {
      const normalized = dStr.replace(/-/g, '/');
      const parts = normalized.split('/');
      if (parts.length === 3 && parseInt(parts[0], 10) < 1700) {
        dt = shamsiToDate(normalized);
      } else {
        dt = new Date(dStr);
      }
    } else {
      dt = new Date(dStr);
    }
    if (!dt || isNaN(dt.getTime())) return null;

    const tStr = timeRaw ? toEnglishDigits(String(timeRaw)).trim() : '';
    if (tStr && /^\d{1,2}:\d{2}/.test(tStr)) {
      const [hh, mm] = tStr.split(':').map(n => parseInt(n, 10));
      if (!isNaN(hh) && !isNaN(mm) && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
        dt.setHours(hh, mm, defaultEndOfDay ? 59 : 0, defaultEndOfDay ? 999 : 0);
        return dt;
      }
    }

    if (defaultEndOfDay) {
      dt.setHours(23, 59, 59, 999);
    } else {
      dt.setHours(0, 0, 0, 0);
    }
    return dt;
  } catch {
    return null;
  }
}

export interface PeriodScheduleStatus {
  isClosed: boolean;
  isManualClosed: boolean;
  isAutoClosed: boolean;
  isScheduledFuture: boolean;
  openAt: Date | null;
  closeAt: Date | null;
  openLabel: string;
  closeLabel: string;
}

export function getPeriodScheduleStatus(
  period?: StudyPeriod | null,
  now: Date = new Date()
): PeriodScheduleStatus {
  if (!period) {
    return {
      isClosed: false,
      isManualClosed: false,
      isAutoClosed: false,
      isScheduledFuture: false,
      openAt: null,
      closeAt: null,
      openLabel: '',
      closeLabel: ''
    };
  }

  const openDateRaw = period.autoOpenDate || '';
  const openTimeRaw = period.autoOpenTime || '';
  const closeDateRaw = period.autoCloseDate || period.deadlineDate || '';
  const closeTimeRaw = period.autoCloseTime || '';

  const openAt = parseShamsiDateTime(openDateRaw, openTimeRaw, false);
  const closeAt = parseShamsiDateTime(closeDateRaw, closeTimeRaw, true);

  const openLabel = openDateRaw
    ? `${openDateRaw}${openTimeRaw ? ` ساعت ${openTimeRaw}` : ' ساعت 00:00'}`
    : '';
  const closeLabel = closeDateRaw
    ? `${closeDateRaw}${closeTimeRaw ? ` ساعت ${closeTimeRaw}` : ' ساعت 23:59'}`
    : '';

  if (
    period.isClosed === true ||
    (period as any).isClosed === 'true' ||
    period.status === 'closed' ||
    period.isActive === false ||
    (period as any).status === 'inactive' ||
    (period as any).status === 'locked'
  ) {
    return {
      isClosed: true,
      isManualClosed: true,
      isAutoClosed: false,
      isScheduledFuture: false,
      openAt,
      closeAt,
      openLabel,
      closeLabel
    };
  }

  const manualOpenedAtMs = period.manualOpenedAt ? new Date(period.manualOpenedAt).getTime() : 0;

  // Auto-close enforcement: locks automatically for ALL users once closeAt passes
  // unless an administrator explicitly clicked "Reopen" AFTER closeAt.
  if (closeAt && now.getTime() > closeAt.getTime()) {
    const reopenedAfterClose = period.manuallyOpened === true && manualOpenedAtMs > closeAt.getTime();
    if (!reopenedAfterClose) {
      return {
        isClosed: true,
        isManualClosed: false,
        isAutoClosed: true,
        isScheduledFuture: false,
        openAt,
        closeAt,
        openLabel,
        closeLabel
      };
    }
  }

  // Auto-open enforcement: keeps pre-scheduled periods locked until openAt arrives
  // unless an administrator explicitly clicked "Open Now" after scheduling.
  if (openAt && now.getTime() < openAt.getTime()) {
    const reopenedBeforeOpen = period.manuallyOpened === true && manualOpenedAtMs > 0;
    if (!reopenedBeforeOpen) {
      return {
        isClosed: true,
        isManualClosed: false,
        isAutoClosed: false,
        isScheduledFuture: true,
        openAt,
        closeAt,
        openLabel,
        closeLabel
      };
    }
  }

  return {
    isClosed: false,
    isManualClosed: false,
    isAutoClosed: false,
    isScheduledFuture: false,
    openAt,
    closeAt,
    openLabel,
    closeLabel
  };
}

export function isPeriodClosed(period?: StudyPeriod | null): boolean {
  return getPeriodScheduleStatus(period).isClosed;
}

export function isStudentExempt(period?: StudyPeriod | null, student?: Student | null, log?: PeriodicStudyLog | null): boolean {
  if (!period || !student) return false;
  if (log?.isExempt) return true;
  if (period.exemptStudentIds && period.exemptStudentIds.includes(student.id)) return true;
  if (student.grade && period.exemptGrades && period.exemptGrades.includes(student.grade)) return true;
  return false;
}

export function formatMinutesToHoursAndMinutes(minutes: number): string {
  const isNeg = minutes < 0;
  const absMin = Math.abs(Math.round(minutes));
  const h = Math.floor(absMin / 60);
  const m = absMin % 60;
  
  let res = '';
  if (h > 0 && m > 0) res = `${h} ساعت و ${m} دقیقه`;
  else if (h > 0) res = `${h} ساعت`;
  else res = `${m} دقیقه`;

  return isNeg ? `-${res}` : res;
}

export function getLogMetrics(log?: PeriodicStudyLog): LogMetric {
  if (!log) {
    return {
      studyHours: 0,
      discussionHours: 0,
      totalHours: 0,
      studyMinutes: 0,
      discussionMinutes: 0,
      totalMinutes: 0,
      coreStudyMinutes: 0,
      coreDiscussionMinutes: 0,
      coreTotalMinutes: 0,
      freeStudyMinutes: 0,
      coursesBreakdown: []
    };
  }

  const freeStudyMin = log.freeStudyMinutes !== undefined ? (Number(log.freeStudyMinutes) || 0) : 0;
  const coreStudyMin = log.coreStudyMinutes !== undefined ? (Number(log.coreStudyMinutes) || 0) : Math.round((Number(log.studyHours) || 0) * 60);
  const coreDiscMin = log.coreDiscussionMinutes !== undefined ? (Number(log.coreDiscussionMinutes) || 0) : Math.round((Number(log.discussionHours) || 0) * 60);
  const coreTotalMin = log.coreTotalMinutes !== undefined ? (Number(log.coreTotalMinutes) || 0) : (coreStudyMin + coreDiscMin);
  const totalMin = log.totalMinutes !== undefined ? (Number(log.totalMinutes) || 0) : (coreTotalMin + freeStudyMin);

  const sHours = Math.round((coreStudyMin / 60) * 100) / 100;
  const dHours = Math.round((coreDiscMin / 60) * 100) / 100;
  const tHours = Math.round((totalMin / 60) * 100) / 100;

  return {
    studyHours: sHours,
    discussionHours: dHours,
    totalHours: tHours,
    studyMinutes: coreStudyMin,
    discussionMinutes: coreDiscMin,
    totalMinutes: totalMin,
    coreStudyMinutes: coreStudyMin,
    coreDiscussionMinutes: coreDiscMin,
    coreTotalMinutes: coreTotalMin,
    freeStudyMinutes: freeStudyMin,
    coursesBreakdown: log.coursesBreakdown || []
  };
}

export interface StudyWarningDetail {
  isExempt: boolean;
  hasWarning: boolean;
  isCoreDeficit: boolean;
  isTotalDeficit: boolean;
  isCommended: boolean; // طلابی که هم حداقل درس اصلی و هم کل موظفی را رد کرده و عملکرد مازاد/تشویقی دارند
  warningType: 'none' | 'deficit_both' | 'deficit_core_only' | 'deficit_total_only' | 'exempt' | 'commended';
  statusLabel: string;
  shortBadge: string;
  badgeClass: string;
  coreDeficitMinutes: number;
  totalDeficitMinutes: number;
  coreSurplusMinutes: number;
  totalSurplusMinutes: number;
  mandatoryTotalMinutes: number;
  mandatoryCoreMinutes: number;
}

export type StudyWarningStatus = StudyWarningDetail;

export function getStudyWarningStatus(
  period: StudyPeriod,
  log?: PeriodicStudyLog,
  student?: Student
): StudyWarningDetail {
  const exempt = isStudentExempt(period, student, log);
  const mandatoryTotal = period.mandatoryMinutes || Math.round((period.mandatoryHours || 0) * 60);
  const mandatoryCore = period.mandatoryCoreMinutes ?? Math.round(mandatoryTotal * 0.75);

  if (exempt) {
    return {
      isExempt: true,
      hasWarning: false,
      isCoreDeficit: false,
      isTotalDeficit: false,
      isCommended: false,
      warningType: 'exempt',
      statusLabel: 'معاف از موظفی',
      shortBadge: '🛡️ معاف',
      badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
      coreDeficitMinutes: 0,
      totalDeficitMinutes: 0,
      coreSurplusMinutes: 0,
      totalSurplusMinutes: 0,
      mandatoryTotalMinutes: mandatoryTotal,
      mandatoryCoreMinutes: mandatoryCore
    };
  }

  const metrics = getLogMetrics(log);
  const coreMins = metrics.coreTotalMinutes;
  const totalMins = metrics.totalMinutes;

  const isCoreDeficit = coreMins < mandatoryCore;
  const isTotalDeficit = totalMins < mandatoryTotal;
  const coreDeficit = Math.max(0, mandatoryCore - coreMins);
  const totalDeficit = Math.max(0, mandatoryTotal - totalMins);

  const coreSurplus = Math.max(0, coreMins - mandatoryCore);
  const totalSurplus = Math.max(0, totalMins - mandatoryTotal);

  // No dual warning — a student either qualifies for a warning or does not
  if (isCoreDeficit && isTotalDeficit) {
    return {
      isExempt: false,
      hasWarning: true,
      isCoreDeficit: true,
      isTotalDeficit: true,
      isCommended: false,
      warningType: 'deficit_total_only',
      statusLabel: `مشمول اخطار (کسری دروس اصلی ${coreDeficit}د و کسری کل ${totalDeficit}د)`,
      shortBadge: 'مشمول اخطار',
      badgeClass: 'bg-rose-100 text-rose-900 border-rose-300 font-black',
      coreDeficitMinutes: coreDeficit,
      totalDeficitMinutes: totalDeficit,
      coreSurplusMinutes: 0,
      totalSurplusMinutes: 0,
      mandatoryTotalMinutes: mandatoryTotal,
      mandatoryCoreMinutes: mandatoryCore
    };
  }

  if (isCoreDeficit) {
    return {
      isExempt: false,
      hasWarning: true,
      isCoreDeficit: true,
      isTotalDeficit: false,
      isCommended: false,
      warningType: 'deficit_core_only',
      statusLabel: `اخطار کسری دروس اصلی (${coreDeficit} دقیقه کسری دروس اصلی)`,
      shortBadge: '🔴 اخطار دروس اصلی',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 font-bold',
      coreDeficitMinutes: coreDeficit,
      totalDeficitMinutes: 0,
      coreSurplusMinutes: 0,
      totalSurplusMinutes: totalSurplus,
      mandatoryTotalMinutes: mandatoryTotal,
      mandatoryCoreMinutes: mandatoryCore
    };
  }

  if (isTotalDeficit) {
    return {
      isExempt: false,
      hasWarning: true,
      isCoreDeficit: false,
      isTotalDeficit: true,
      isCommended: false,
      warningType: 'deficit_total_only',
      statusLabel: `اخطار کسری مجموع کل (${totalDeficit} دقیقه کسری کل)`,
      shortBadge: '🟠 اخطار مجموع کل',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 font-bold',
      coreDeficitMinutes: 0,
      totalDeficitMinutes: totalDeficit,
      coreSurplusMinutes: coreSurplus,
      totalSurplusMinutes: 0,
      mandatoryTotalMinutes: mandatoryTotal,
      mandatoryCoreMinutes: mandatoryCore
    };
  }

  // طلبه‌هایی که هر دو حداقل را گذرانده‌اند:
  // آیا مازاد دارد (مجموع کل بالای موظفی)؟ در این صورت مستحق تشویق است
  const isCommended = totalMins > mandatoryTotal && coreMins >= mandatoryCore;

  if (isCommended) {
    return {
      isExempt: false,
      hasWarning: false,
      isCoreDeficit: false,
      isTotalDeficit: false,
      isCommended: true,
      warningType: 'commended',
      statusLabel: `شایسته تشویق (مازاد کارکرد: +${totalSurplus} دقیقه کل | +${coreSurplus} دقیقه اصلی)`,
      shortBadge: '⭐ شایسته تشویق',
      badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 font-black shadow-2xs',
      coreDeficitMinutes: 0,
      totalDeficitMinutes: 0,
      coreSurplusMinutes: coreSurplus,
      totalSurplusMinutes: totalSurplus,
      mandatoryTotalMinutes: mandatoryTotal,
      mandatoryCoreMinutes: mandatoryCore
    };
  }

  return {
    isExempt: false,
    hasWarning: false,
    isCoreDeficit: false,
    isTotalDeficit: false,
    isCommended: false,
    warningType: 'none',
    statusLabel: 'تکمیل دقیق موظفی (فاقد اخطار)',
    shortBadge: '🟢 تکمیل موظفی',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 font-bold',
    coreDeficitMinutes: 0,
    totalDeficitMinutes: 0,
    coreSurplusMinutes: coreSurplus,
    totalSurplusMinutes: totalSurplus,
    mandatoryTotalMinutes: mandatoryTotal,
    mandatoryCoreMinutes: mandatoryCore
  };
}

export interface PeriodAverages {
  totalAvgHours: number;
  studyAvgHours: number;
  discussionAvgHours: number;
  totalAvgMinutes: number;
  studyAvgMinutes: number;
  discussionAvgMinutes: number;
  activeCount: number;
}

export function calculatePeriodAverages(periodId: string, allLogs: PeriodicStudyLog[], targetStudentIds?: string[]): PeriodAverages {
  let periodLogs = allLogs.filter(l => l.periodId === periodId);
  if (targetStudentIds) {
    periodLogs = periodLogs.filter(l => targetStudentIds.includes(l.studentId));
  }

  const activeLogs = periodLogs.filter(l => (l.hours || 0) > 0 || (l.studyHours || 0) > 0 || (l.discussionHours || 0) > 0);
  const count = activeLogs.length;

  if (count === 0) {
    return {
      totalAvgHours: 0,
      studyAvgHours: 0,
      discussionAvgHours: 0,
      totalAvgMinutes: 0,
      studyAvgMinutes: 0,
      discussionAvgMinutes: 0,
      activeCount: 0
    };
  }

  let sumTotal = 0;
  let sumStudy = 0;
  let sumDisc = 0;

  activeLogs.forEach(l => {
    const m = getLogMetrics(l);
    sumTotal += m.totalHours;
    sumStudy += m.studyHours;
    sumDisc += m.discussionHours;
  });

  const totAvgH = sumTotal / count;
  const sAvgH = sumStudy / count;
  const dAvgH = sumDisc / count;

  return {
    totalAvgHours: totAvgH,
    studyAvgHours: sAvgH,
    discussionAvgHours: dAvgH,
    totalAvgMinutes: Math.round(totAvgH * 60),
    studyAvgMinutes: Math.round(sAvgH * 60),
    discussionAvgMinutes: Math.round(dAvgH * 60),
    activeCount: count
  };
}

export function exportStudyStatsCSV(periods: StudyPeriod[], allLogs: PeriodicStudyLog[], students: Student[]) {
  if (periods.length === 0) {
    alert("هیچ دوره‌ای برای خروجی گرفتن وجود ندارد.");
    return;
  }
  
  let csvContent = "data:text/csv;charset=utf-8,\uFEFF";
  csvContent += "عنوان دوره,تاریخ شروع,تاریخ پایان,نام طلبه,پایه,دقیقه مطالعه,دقیقه مباحثه,مجموع دقایق,دقیقه موظفی,اختلاف مجموع با موظفی,اختلاف مجموع با میانگین,اختلاف مطالعه با میانگین,اختلاف مباحثه با میانگین,وضعیت موظفی,وضعیت میانگین\n";

  const sortedPeriods = [...periods].reverse();

  sortedPeriods.forEach(p => {
    const pLogs = allLogs.filter(l => l.periodId === p.id);
    const avg = calculatePeriodAverages(p.id, allLogs);
    const pMandatoryMinutes = Math.round((p.mandatoryHours || 0) * 60);

    students.forEach(student => {
      const log = pLogs.find(l => l.studentId === student.id);
      const metrics = getLogMetrics(log);

      const diffMandatory = metrics.totalMinutes - pMandatoryMinutes;
      const diffTotalAvg = metrics.totalMinutes - avg.totalAvgMinutes;
      const diffStudyAvg = metrics.studyMinutes - avg.studyAvgMinutes;
      const diffDiscAvg = metrics.discussionMinutes - avg.discussionAvgMinutes;

      const statusMandatory = metrics.totalMinutes >= pMandatoryMinutes 
        ? "موفق موظفی" 
        : metrics.totalMinutes === 0 
          ? "ثبت نشده" 
          : "کسری موظفی";

      const statusAvg = metrics.totalMinutes >= avg.totalAvgMinutes ? "بالای میانگین" : "زیر میانگین";

      const startDateFa = p.startDate ? new Date(p.startDate).toLocaleDateString('fa-IR') : '';
      const endDateFa = p.endDate ? new Date(p.endDate).toLocaleDateString('fa-IR') : '';

      csvContent += `"${p.title}","${startDateFa}","${endDateFa}","${formatStudentDisplayName(student, '')}","${student.grade || ''}",${metrics.studyMinutes},${metrics.discussionMinutes},${metrics.totalMinutes},${pMandatoryMinutes},${diffMandatory},${diffTotalAvg},${diffStudyAvg},${diffDiscAvg},"${statusMandatory}","${statusAvg}"\n`;
    });
  });

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `گزارش_جامع_مطالعات_و_مباحثات_طلاب.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// -------------------------------------------------------------
// Daily Granular Study Log Entries Helpers & Sync
// -------------------------------------------------------------
import { localDb } from '../../lib/localDb';
import { getTodayShamsi } from '../../lib/jalali';
import { StudyDailyEntry, Program } from '../../types';

export interface CoreCourseItem {
  id: string;
  title: string;
  subjectType: string;
}

export function isProgramActiveAndValid(p: any): boolean {
  if (!p || typeof p !== 'object') return false;
  if (
    p.status === 'deleted' ||
    p.status === 'inactive' ||
    p.isDeleted === true ||
    p.isDeleted === 'true' ||
    p.isActive === false ||
    p.isActive === 0
  ) {
    return false;
  }
  return true;
}

export function isCoreCurriculumProgram(p: any): boolean {
  if (!isProgramActiveAndValid(p)) return false;
  if (p.type && p.type !== 'اصلی') return false;
  const typeStr = (p.type || '').trim();
  const titleStr = (p.title || p.name || '').trim();
  if (!titleStr) return false;
  const isExcluded = [
    'مشاوره',
    'پژوهش',
    'دروس 5 شنبه',
    'دروس ۵ شنبه',
    'دروس پنج شنبه',
    'دروس پنج‌شنبه',
    'پنج شنبه',
    'پنج‌شنبه',
    'سایر'
  ].some(k => typeStr.includes(k) || titleStr.includes(k));
  return !isExcluded;
}

export function buildStudentCandidateIds(student?: Student | null, extraIds?: string[]): Set<string> {
  const ids = new Set<string>();
  if (student) {
    if (student.id) ids.add(String(student.id).trim());
    if ((student as any).studentId) ids.add(String((student as any).studentId).trim());
    if ((student as any).userId) ids.add(String((student as any).userId).trim());
    if (student.nationalId) ids.add(String(student.nationalId).trim());
    if (student.studentCode) ids.add(String(student.studentCode).trim());
  }
  if (Array.isArray(extraIds)) {
    extraIds.forEach(id => {
      if (id) ids.add(String(id).trim());
    });
  }
  return ids;
}

export function isStudentEnrolledInProgram(
  p: any,
  student?: Student | null,
  enrollments?: any[],
  candidateIds?: Set<string>
): boolean {
  if (!isProgramActiveAndValid(p)) return false;
  const studentIdsSet = candidateIds || buildStudentCandidateIds(student);
  const progId = String(p.id || '').trim();

  // 1. Check if student has an explicit removed/dropped status in enrollments for this program
  const progEnrollments = Array.isArray(enrollments) && progId
    ? enrollments.filter((e: any) => String(e?.programId || e?.program_id || e?.courseId || '').trim() === progId)
    : [];

  if (progEnrollments.length > 0 && studentIdsSet.size > 0) {
    const studentEnrollmentRecords = progEnrollments.filter((e: any) => {
      const eSid = String(e?.studentId || e?.student_id || '').trim();
      return eSid && studentIdsSet.has(eSid);
    });
    if (studentEnrollmentRecords.length > 0) {
      const hasActive = studentEnrollmentRecords.some(
        (e: any) =>
          e.status !== 'deleted' &&
          e.status !== 'removed' &&
          e.status !== 'dropped' &&
          e.status !== 'cancelled' &&
          e.status !== 'unenrolled' &&
          !e.isDeleted
      );
      if (!hasActive) return false;
    }
  }

  // 2. Check program.studentIds (Authoritative roster maintained by Programs.tsx when adding/removing students)
  const hasExplicitStudentIdsArray = Array.isArray(p.studentIds);
  const hasExplicitEnrollmentFlag = Boolean((p as any).hasExplicitEnrollment);

  if (hasExplicitStudentIdsArray && (hasExplicitEnrollmentFlag || p.studentIds.length > 0)) {
    if (studentIdsSet.size === 0) return false;
    const inStudentIds = p.studentIds.some((sid: any) => studentIdsSet.has(String(sid).trim()));
    const inRepIds =
      Array.isArray(p.representativeStudentIds) &&
      p.representativeStudentIds.some((sid: any) => studentIdsSet.has(String(sid).trim()));
    return inStudentIds || inRepIds;
  }

  // 3. If program.studentIds is empty and not explicitly locked, check active enrollments table for this program
  const activeProgEnrollments = progEnrollments.filter(
    (e: any) =>
      e.status !== 'deleted' &&
      e.status !== 'removed' &&
      e.status !== 'dropped' &&
      e.status !== 'cancelled' &&
      e.status !== 'unenrolled' &&
      !e.isDeleted
  );
  if (activeProgEnrollments.length > 0) {
    if (studentIdsSet.size === 0) return false;
    return activeProgEnrollments.some((e: any) => {
      const eSid = String(e?.studentId || e?.student_id || '').trim();
      return eSid && studentIdsSet.has(eSid);
    });
  }

  // 4. Only if the program has NO explicit student roster at all, match by normalized student grade
  const studentGrade = normalizeGradeLabel(student?.grade);
  const progGrade = normalizeGradeLabel(p.grade);
  if (!progGrade || progGrade === 'همه پایه‌ها' || progGrade === 'همه') return true;
  return Boolean(studentGrade && progGrade === studentGrade);
}

export function getStudentCoreCourses(
  student?: Student | null,
  programs?: Program[],
  enrollments?: any[]
): CoreCourseItem[] {
  const grade = normalizeGradeLabel(student?.grade) || 'پایه ۷';

  // 1. If programs array is provided, strictly filter active non-deleted programs where the student is enrolled
  if (Array.isArray(programs)) {
    const studentIdsSet = buildStudentCandidateIds(student);
    const studentProgs = programs.filter(
      p => isCoreCurriculumProgram(p) && isStudentEnrolledInProgram(p, student, enrollments, studentIdsSet)
    );

    if (studentProgs.length > 0) {
      const courseMap = new Map<string, CoreCourseItem>();
      studentProgs.forEach(p => {
        const cleanTitle = (p.title || (p as any).name || '').trim();
        if (cleanTitle && !courseMap.has(cleanTitle)) {
          let sType = 'سایر';
          if (/اصول|رسائل|کفایه|حلقه/i.test(cleanTitle)) sType = 'اصول';
          else if (/فقه|مکاسب|لمعه/i.test(cleanTitle)) sType = 'فقه';
          else if (/فلسفه|بدایه|نهایه/i.test(cleanTitle)) sType = 'فلسفه';

          courseMap.set(cleanTitle, {
            id: p.id || `c_${cleanTitle}`,
            title: cleanTitle,
            subjectType: sType
          });
        }
      });
      if (courseMap.size > 0) {
        return Array.from(courseMap.values());
      }
    }

    // If programs array was explicitly provided, never fall back to fake/deleted courses
    return [];
  }

  // 2. Fallback standard seminary courses per grade ONLY when programs array is not passed at all
  if (grade.includes('۷') || grade.includes('7')) {
    return [
      { id: 'c_usul_7', title: 'اصول {حلقه ثالثه}', subjectType: 'اصول' },
      { id: 'c_fiqh_7', title: 'فقه {مکاسب خیارات}', subjectType: 'فقه' },
      { id: 'c_phil_7', title: 'فلسفه {قسمت دوم نهایه}', subjectType: 'فلسفه' }
    ];
  }
  if (grade.includes('۸') || grade.includes('8')) {
    return [
      { id: 'c_usul_8', title: 'اصول {رسائل}', subjectType: 'اصول' },
      { id: 'c_fiqh_8', title: 'فقه {مکاسب بیع}', subjectType: 'فقه' },
      { id: 'c_phil_8', title: 'فلسفه {بدایة الحکمة}', subjectType: 'فلسفه' }
    ];
  }
  if (grade.includes('۹') || grade.includes('9')) {
    return [
      { id: 'c_usul_9', title: 'اصول {کفایه}', subjectType: 'اصول' },
      { id: 'c_fiqh_9', title: 'فقه {مکاسب خیارات}', subjectType: 'فقه' },
      { id: 'c_phil_9', title: 'فلسفه {نهایة الحکمة}', subjectType: 'فلسفه' }
    ];
  }
  return [
    { id: 'c_usul_10', title: 'اصول {کفایة الاصول جلد ۲}', subjectType: 'اصول' },
    { id: 'c_fiqh_10', title: 'فقه {مکاسب شروط و خیارات}', subjectType: 'فقه' },
    { id: 'c_phil_10', title: 'فلسفه {نهایة الحکمة - مرحله دوم}', subjectType: 'فلسفه' }
  ];
}

export interface StudentStudyComplianceStatus {
  isExempt: boolean;
  isMet: boolean;
  isWarning: boolean;
  deficitTotalMinutes: number;
  deficitCoreMinutes: number;
  warningType: 'none' | 'core_only' | 'total_only' | 'both';
  warningLabel: string;
}

export function evaluateStudentStudyCompliance(
  period: StudyPeriod,
  log?: PeriodicStudyLog | null,
  isExempt?: boolean
): StudentStudyComplianceStatus {
  if (isExempt) {
    return {
      isExempt: true,
      isMet: true,
      isWarning: false,
      deficitTotalMinutes: 0,
      deficitCoreMinutes: 0,
      warningType: 'none',
      warningLabel: 'معاف از موظفی'
    };
  }

  // Mandatory thresholds in minutes
  const mandatoryTotal = period.mandatoryMinutes ?? Math.round((period.mandatoryHours || 0) * 60);
  const mandatoryCore = period.mandatoryCoreMinutes ?? Math.round(mandatoryTotal * 0.75);

  const totalMin = log?.totalMinutes ?? (log ? Math.round((log.hours || 0) * 60) : 0);
  const coreMin = log?.coreTotalMinutes ?? (log ? Math.round(((log.studyHours || 0) + (log.discussionHours || 0)) * 60) : totalMin);

  const coreFailed = mandatoryCore > 0 && coreMin < mandatoryCore;
  const totalFailed = mandatoryTotal > 0 && totalMin < mandatoryTotal;

  const deficitCore = coreFailed ? (mandatoryCore - coreMin) : 0;
  const deficitTotal = totalFailed ? (mandatoryTotal - totalMin) : 0;

  if (coreFailed && totalFailed) {
    return {
      isExempt: false,
      isMet: false,
      isWarning: true,
      deficitTotalMinutes: deficitTotal,
      deficitCoreMinutes: deficitCore,
      warningType: 'both',
      warningLabel: 'مستحق اخطار: کسری دروس اصلی و مجموع کل'
    };
  }

  if (coreFailed && !totalFailed) {
    return {
      isExempt: false,
      isMet: false,
      isWarning: true,
      deficitTotalMinutes: 0,
      deficitCoreMinutes: deficitCore,
      warningType: 'core_only',
      warningLabel: 'مستحق اخطار: کسری دروس اصلی (با وجود تکمیل کل)'
    };
  }

  if (!coreFailed && totalFailed) {
    return {
      isExempt: false,
      isMet: false,
      isWarning: true,
      deficitTotalMinutes: deficitTotal,
      deficitCoreMinutes: 0,
      warningType: 'total_only',
      warningLabel: 'مستحق اخطار: کسری مجموع کل'
    };
  }

  return {
    isExempt: false,
    isMet: true,
    isWarning: false,
    deficitTotalMinutes: 0,
    deficitCoreMinutes: 0,
    warningType: 'none',
    warningLabel: 'رعایت کامل موظفی ✅'
  };
}

export async function addStudyDailyEntry(entry: {
  periodId: string;
  studentId: string;
  studyHours?: number;
  discussionHours?: number;
  coursesBreakdown?: CourseStudyDetail[];
  freeStudyMinutes?: number;
  totalMinutes?: number;
  coreTotalMinutes?: number;
  submittedBy?: string;
  note?: string;
}) {
  const breakdown = entry.coursesBreakdown || [];
  const freeMin = entry.freeStudyMinutes || 0;

  let coreStudyMin = 0;
  let coreDiscMin = 0;
  breakdown.forEach(c => {
    coreStudyMin += Number(c.studyMinutes) || 0;
    coreDiscMin += Number(c.discussionMinutes) || 0;
  });

  const coreTotalMin = entry.coreTotalMinutes ?? (coreStudyMin + coreDiscMin);
  const totalMin = entry.totalMinutes ?? (coreTotalMin + freeMin);

  const studyHours = Math.round((coreStudyMin / 60) * 100) / 100;
  const discussionHours = Math.round((coreDiscMin / 60) * 100) / 100;
  const totalHours = Math.round((totalMin / 60) * 100) / 100;

  const now = new Date();
  const todayShamsi = getTodayShamsi();
  const timeStr = now.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });

  const newEntryId = `entry_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const payloadToSave = {
    id: newEntryId,
    periodId: entry.periodId,
    studentId: entry.studentId,
    student_id: entry.studentId,
    nationalId: (entry as any).nationalId || '',
    studentName: (entry as any).studentName || '',
    userId: (entry as any).userId || '',
    studyHours,
    discussionHours,
    totalHours,
    totalMinutes: totalMin,
    coreTotalMinutes: coreTotalMin,
    freeStudyMinutes: freeMin,
    coursesBreakdown: breakdown,
    entryDate: todayShamsi,
    entryTime: timeStr,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    version: 1,
    submittedBy: entry.submittedBy || 'student',
    note: entry.note || ''
  };

  const createdDoc: StudyDailyEntry = {
    ...(payloadToSave as any),
    id: newEntryId
  };

  // Run entry persistence and aggregate period log update concurrently (~50% faster save!)
  await Promise.all([
    localDb.setDoc('study_daily_entries', createdDoc),
    syncAggregatePeriodicStudyLog(entry.periodId, entry.studentId, entry.submittedBy, createdDoc)
  ]);

  return createdDoc;
}

/**
 * Fast, single-roundtrip strict study registration with a 20-second server confirmation deadline.
 * Never claims success if server fails or takes >20s; throws a clear error for bright-red UI feedback.
 */
export async function addStudyDailyEntryStrict(
  entry: {
    id?: string;
    periodId: string;
    studentId: string;
    nationalId?: string;
    studentCode?: string;
    studentName?: string;
    userId?: string;
    entryDate?: string;
    freeStudyBookTitle?: string;
    studyHours?: number;
    discussionHours?: number;
    coursesBreakdown?: CourseStudyDetail[];
    freeStudyMinutes?: number;
    totalMinutes?: number;
    coreTotalMinutes?: number;
    submittedBy?: string;
    note?: string;
  },
  timeoutMs = 20000
): Promise<StudyDailyEntry> {
  const breakdown = entry.coursesBreakdown || [];
  const freeMin = entry.freeStudyMinutes || 0;

  let coreStudyMin = 0;
  let coreDiscMin = 0;
  breakdown.forEach(c => {
    coreStudyMin += Number(c.studyMinutes) || 0;
    coreDiscMin += Number(c.discussionMinutes) || 0;
  });

  const coreTotalMin = entry.coreTotalMinutes ?? (coreStudyMin + coreDiscMin);
  const totalMin = entry.totalMinutes ?? (coreTotalMin + freeMin);

  const studyHours = Math.round((coreStudyMin / 60) * 100) / 100;
  const discussionHours = Math.round((coreDiscMin / 60) * 100) / 100;
  const totalHours = Math.round((totalMin / 60) * 100) / 100;

  const now = new Date();
  const nowIso = now.toISOString();
  const todayShamsi = entry.entryDate || getTodayShamsi();
  const timeStr = now.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
  const newEntryId = entry.id || `entry_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const createdDoc: StudyDailyEntry = {
    id: newEntryId,
    periodId: entry.periodId,
    studentId: entry.studentId,
    student_id: entry.studentId,
    nationalId: entry.nationalId || '',
    studentCode: entry.studentCode || '',
    studentName: entry.studentName || '',
    userId: entry.userId || '',
    studyHours,
    discussionHours,
    totalHours,
    totalMinutes: totalMin,
    coreTotalMinutes: coreTotalMin,
    freeStudyMinutes: freeMin,
    freeStudyBookTitle: entry.freeStudyBookTitle,
    coursesBreakdown: breakdown,
    entryDate: todayShamsi,
    entryTime: timeStr,
    createdAt: nowIso,
    updatedAt: nowIso,
    version: 1,
    submittedBy: entry.submittedBy || 'student',
    note: entry.note || ''
  } as StudyDailyEntry;

  // Build aggregate payload in memory (~1ms) so both server writes execute in parallel within a single 20s window
  const targetStudentId = String(entry.studentId || '').trim();
  const [allEntries, allStudents, existingLogs] = await Promise.all([
    localDb.getLocalDocsSnapshot<StudyDailyEntry>('study_daily_entries'),
    localDb.getLocalDocsSnapshot<Student>('students'),
    localDb.getLocalDocsSnapshot<PeriodicStudyLog>('periodic_study_logs')
  ]);

  const studentObj = allStudents.find(s =>
    String(s.id).trim() === targetStudentId ||
    (s.nationalId && String(s.nationalId).trim() === targetStudentId) ||
    (s.studentCode && String(s.studentCode).trim() === targetStudentId)
  );
  const canonicalId = studentObj ? String(studentObj.id).trim() : targetStudentId;
  const canonicalNat = studentObj?.nationalId ? String(studentObj.nationalId).trim() : (entry.nationalId || '');
  const canonicalCode = studentObj?.studentCode ? String(studentObj.studentCode).trim() : (entry.studentCode || '');
  const canonicalName = studentObj?.name ? String(studentObj.name).trim() : (entry.studentName || '');

  const studentEntries = allEntries.filter(e => {
    const pMatch = String(e.periodId || (e as any).period_id || '').trim() === String(entry.periodId).trim();
    if (!pMatch) return false;
    const eStId = String(e.studentId || (e as any).student_id || '').trim();
    const eNat = String((e as any).nationalId || (e as any).nationalCode || '').trim();
    const eCode = String((e as any).studentCode || '').trim();
    const eUser = String((e as any).userId || '').trim();
    return (
      (targetStudentId && eStId === targetStudentId) ||
      (canonicalId && eStId === canonicalId) ||
      (canonicalNat && (eNat === canonicalNat || eStId === canonicalNat)) ||
      (canonicalCode && eCode === canonicalCode) ||
      (entry.userId && eUser === entry.userId)
    );
  });
  studentEntries.push(createdDoc);

  let totalMinutesSum = 0;
  let coreStudyMinutesSum = 0;
  let coreDiscussionMinutesSum = 0;
  let freeStudyMinutesSum = 0;
  const coursesAggMap = new Map<string, CourseStudyDetail>();

  studentEntries.forEach(e => {
    freeStudyMinutesSum += Number(e.freeStudyMinutes) || 0;
    if (Array.isArray(e.coursesBreakdown) && e.coursesBreakdown.length > 0) {
      e.coursesBreakdown.forEach(c => {
        const sMin = Number(c.studyMinutes) || 0;
        const dMin = Number(c.discussionMinutes) || 0;
        coreStudyMinutesSum += sMin;
        coreDiscussionMinutesSum += dMin;
        const rawTitle = (c.courseTitle || '').trim();
        const rawId = (c.courseId || '').trim();
        const key = rawId ? rawId.toLowerCase() : (rawTitle ? rawTitle.toLowerCase() : 'unknown_course');
        const existing = coursesAggMap.get(key) || {
          courseId: c.courseId || rawId || key,
          courseTitle: c.courseTitle || rawTitle || 'درس اصلی',
          studyMinutes: 0,
          discussionMinutes: 0
        };
        existing.studyMinutes += sMin;
        existing.discussionMinutes += dMin;
        coursesAggMap.set(key, existing);
      });
    } else {
      coreStudyMinutesSum += Math.round((Number(e.studyHours) || 0) * 60);
      coreDiscussionMinutesSum += Math.round((Number(e.discussionHours) || 0) * 60);
    }
  });

  const coreTotalMinutesSum = coreStudyMinutesSum + coreDiscussionMinutesSum;
  totalMinutesSum = coreTotalMinutesSum + freeStudyMinutesSum;

  const matchingLogs = existingLogs.filter(l => {
    const pMatch = String(l.periodId || (l as any).period_id || '').trim() === String(entry.periodId).trim();
    if (!pMatch) return false;
    const lStId = String(l.studentId || (l as any).student_id || '').trim();
    const lNat = String((l as any).nationalId || (l as any).nationalCode || '').trim();
    return (
      (targetStudentId && lStId === targetStudentId) ||
      (canonicalId && lStId === canonicalId) ||
      (canonicalNat && (lNat === canonicalNat || lStId === canonicalNat))
    );
  });

  const primaryLog = matchingLogs[0];
  const aggId = primaryLog?.id || `plog_${entry.periodId}_${canonicalId}_${Date.now()}`;
  const aggregateDoc: Record<string, any> & { id: string } = {
    id: aggId,
    periodId: String(entry.periodId).trim(),
    studentId: canonicalId,
    studentName: canonicalName || primaryLog?.studentName || '',
    studentCode: canonicalCode || primaryLog?.studentCode || '',
    nationalId: canonicalNat || primaryLog?.nationalId || '',
    grade: studentObj?.grade || primaryLog?.grade || '',
    hours: Math.round((totalMinutesSum / 60) * 100) / 100,
    totalMinutes: totalMinutesSum,
    studyHours: Math.round((coreStudyMinutesSum / 60) * 100) / 100,
    discussionHours: Math.round((coreDiscussionMinutesSum / 60) * 100) / 100,
    coreStudyMinutes: coreStudyMinutesSum,
    coreDiscussionMinutes: coreDiscussionMinutesSum,
    coreTotalMinutes: coreTotalMinutesSum,
    freeStudyMinutes: freeStudyMinutesSum,
    coursesBreakdown: Array.from(coursesAggMap.values()),
    submittedBy: (entry.submittedBy as any) || primaryLog?.submittedBy || 'student',
    createdAt: (primaryLog as any)?.createdAt || nowIso,
    lastModifiedAt: nowIso,
    updatedAt: nowIso,
    version: ((primaryLog as any)?.version || 0) + 1
  };

  type StudyStrictWriteResult = { success: boolean; item?: any; message?: string; timedOut?: boolean };
  type StudyRaceResult =
    | { timedOut: true }
    | { timedOut: false; entryRes: StudyStrictWriteResult; aggRes: StudyStrictWriteResult };

  // Race both parallel strict writes against the 20-second deadline
  const watchdogPromise = new Promise<StudyRaceResult>((resolve) => {
    setTimeout(() => resolve({ timedOut: true }), timeoutMs);
  });

  const parallelWritesPromise: Promise<StudyRaceResult> = Promise.all([
    localDb.setDocStrict('study_daily_entries', createdDoc, timeoutMs),
    localDb.setDocStrict('periodic_study_logs', aggregateDoc, timeoutMs)
  ]).then(([entryRes, aggRes]) => ({ timedOut: false, entryRes, aggRes }));

  const raceResult = await Promise.race([parallelWritesPromise, watchdogPromise]);

  if (raceResult.timedOut || !('entryRes' in raceResult)) {
    console.error('[STORAGE_FAILURE] Study save exceeded 20s deadline:', newEntryId);
    throw new Error('دیتای شما ثبت نشد! زمان انتظار (۲۰ ثانیه) به پایان رسید. لطفاً اتصال اینترنت را بررسی کرده و دوباره تلاش نمایید.');
  }

  if (!raceResult.entryRes.success || !raceResult.aggRes.success) {
    const reason = raceResult.entryRes.message || raceResult.aggRes.message || 'خطا در ثبت اطلاعات در سرور';
    console.error('[STORAGE_FAILURE] Study save rejected:', reason);
    throw new Error(`دیتای شما ثبت نشد! ${reason}`);
  }

  const confirmedEntry = (raceResult.entryRes.item as StudyDailyEntry) || createdDoc;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'study_daily_entries', id: confirmedEntry.id } }));
    window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'periodic_study_logs', id: aggId } }));
    try {
      localStorage.setItem('study_logs_updated_at', String(Date.now()));
    } catch (storageErr) {
      console.warn('[STUDY_CACHE_STAMP_WARNING]', storageErr);
    }
  }

  return confirmedEntry;
}

export async function updateStudyDailyEntry(
  entryId: string, 
  updated: { 
    studyHours?: number; 
    discussionHours?: number; 
    coursesBreakdown?: CourseStudyDetail[];
    freeStudyMinutes?: number;
    totalMinutes?: number;
    coreTotalMinutes?: number;
    note?: string 
  },
  periodId: string,
  studentId: string,
  submittedBy?: string
) {
  const breakdown = updated.coursesBreakdown || [];
  const freeMin = updated.freeStudyMinutes || 0;

  let coreStudyMin = 0;
  let coreDiscMin = 0;
  breakdown.forEach(c => {
    coreStudyMin += Number(c.studyMinutes) || 0;
    coreDiscMin += Number(c.discussionMinutes) || 0;
  });

  const coreTotalMin = updated.coreTotalMinutes ?? (coreStudyMin + coreDiscMin);
  const totalMin = updated.totalMinutes ?? (coreTotalMin + freeMin);

  const studyHours = Math.round((coreStudyMin / 60) * 100) / 100;
  const discussionHours = Math.round((coreDiscMin / 60) * 100) / 100;
  const totalHours = Math.round((totalMin / 60) * 100) / 100;
  const now = new Date();

  await localDb.updateDoc('study_daily_entries', entryId, {
    studyHours,
    discussionHours,
    totalHours,
    totalMinutes: totalMin,
    coreTotalMinutes: coreTotalMin,
    freeStudyMinutes: freeMin,
    coursesBreakdown: breakdown,
    note: updated.note || '',
    updatedAt: now.toISOString()
  });

  await syncAggregatePeriodicStudyLog(periodId, studentId, submittedBy);
}

export async function deleteStudyDailyEntry(entryId: string, periodId: string, studentId: string, submittedBy?: string) {
  await localDb.deleteDoc('study_daily_entries', entryId);
  await syncAggregatePeriodicStudyLog(periodId, studentId, submittedBy);
}

export async function syncAggregatePeriodicStudyLog(
  periodId: string, 
  studentId: string, 
  submittedBy?: string, 
  freshDoc?: StudyDailyEntry
) {
  const targetStudentId = String(studentId || '').trim();
  if (!periodId || !targetStudentId) return;

  // Read fast local IndexedDB snapshots without firing 4 concurrent GET storms during hot write paths
  const [allEntries, allStudents, existingLogs] = await Promise.all([
    localDb.getLocalDocsSnapshot<StudyDailyEntry>('study_daily_entries'),
    localDb.getLocalDocsSnapshot<Student>('students'),
    localDb.getLocalDocsSnapshot<PeriodicStudyLog>('periodic_study_logs')
  ]);

  let studentObj = allStudents.find(s =>
    String(s.id).trim() === targetStudentId ||
    (s.nationalId && String(s.nationalId).trim() === targetStudentId) ||
    (s.studentCode && String(s.studentCode).trim() === targetStudentId)
  );

  let matchedUser: any = null;
  if (!studentObj) {
    const allUsers = await localDb.getLocalDocsSnapshot<any>('system_users');
    matchedUser = allUsers.find((u: any) =>
      String(u.id || '').trim() === targetStudentId ||
      String(u.username || '').trim().toLowerCase() === targetStudentId.toLowerCase() ||
      String(u.linkedStudentId || '').trim() === targetStudentId
    );
    if (matchedUser) {
      studentObj = allStudents.find(s =>
        (matchedUser.linkedStudentId && String(s.id).trim() === String(matchedUser.linkedStudentId).trim()) ||
        (matchedUser.nationalId && String(s.nationalId).trim() === String(matchedUser.nationalId).trim()) ||
        (matchedUser.username && (String(s.nationalId).trim() === String(matchedUser.username).trim() || String(s.studentCode).trim() === String(matchedUser.username).trim()))
      );
    }
  }

  const canonicalId = studentObj ? String(studentObj.id).trim() : (matchedUser?.linkedStudentId || targetStudentId);
  const canonicalNat = studentObj?.nationalId ? String(studentObj.nationalId).trim() : (matchedUser?.nationalId || matchedUser?.username || '');
  const canonicalCode = studentObj?.studentCode ? String(studentObj.studentCode).trim() : (matchedUser?.username || '');
  const canonicalName = studentObj?.name ? String(studentObj.name).trim() : (matchedUser?.name || '');

  const studentEntries = allEntries.filter(e => {
    const pMatch = String(e.periodId || (e as any).period_id || '').trim() === String(periodId).trim();
    if (!pMatch) return false;

    const eStId = String(e.studentId || (e as any).student_id || '').trim();
    const eNat = String((e as any).nationalId || (e as any).nationalCode || '').trim();
    const eCode = String((e as any).studentCode || '').trim();
    const eUser = String((e as any).userId || '').trim();
    const eName = String((e as any).studentName || '').trim().toLowerCase();

    return (
      (targetStudentId && eStId === targetStudentId) ||
      (canonicalId && eStId === canonicalId) ||
      (matchedUser && eStId === matchedUser.id) ||
      (matchedUser?.linkedStudentId && eStId === matchedUser.linkedStudentId) ||
      (canonicalNat && eNat === canonicalNat) ||
      (canonicalNat && eStId === canonicalNat) ||
      (canonicalCode && eCode === canonicalCode) ||
      (targetStudentId && eUser === targetStudentId) ||
      (matchedUser && eUser === matchedUser.id) ||
      (canonicalName && eName && eName.toLowerCase() === canonicalName.toLowerCase())
    );
  });

  if (freshDoc && freshDoc.id && !studentEntries.some(e => e.id === freshDoc.id)) {
    const freshP = String(freshDoc.periodId || (freshDoc as any).period_id || '').trim();
    if (freshP === String(periodId).trim()) {
      studentEntries.push(freshDoc);
    }
  }

  // Defer retroactive legacy normalization non-blockingly so save latency stays minimal
  const entriesToNormalize = studentEntries.filter(
    entry => entry.id && entry.id !== freshDoc?.id && (entry.studentId !== canonicalId || (canonicalNat && entry.nationalId !== canonicalNat))
  );
  if (entriesToNormalize.length > 0 && typeof window !== 'undefined') {
    setTimeout(() => {
      entriesToNormalize.forEach(entry => {
        localDb.updateDoc('study_daily_entries', entry.id, {
          studentId: canonicalId,
          student_id: canonicalId,
          nationalId: canonicalNat || entry.nationalId || '',
          studentName: canonicalName || entry.studentName || ''
        }).catch((err) => {
          console.error('[STORAGE_FAILURE] Legacy study entry normalization failed:', entry.id, err);
        });
      });
    }, 150);
  }

  let totalMinutesSum = 0;
  let coreTotalMinutesSum = 0;
  let coreStudyMinutesSum = 0;
  let coreDiscussionMinutesSum = 0;
  let freeStudyMinutesSum = 0;

  // Aggregate breakdown by courseTitle (normalized)
  const coursesAggMap = new Map<string, CourseStudyDetail>();

  studentEntries.forEach(e => {
    const eFree = Number(e.freeStudyMinutes) || 0;
    freeStudyMinutesSum += eFree;

    if (Array.isArray(e.coursesBreakdown) && e.coursesBreakdown.length > 0) {
      e.coursesBreakdown.forEach(c => {
        const sMin = Number(c.studyMinutes) || 0;
        const dMin = Number(c.discussionMinutes) || 0;
        coreStudyMinutesSum += sMin;
        coreDiscussionMinutesSum += dMin;

        const rawTitle = (c.courseTitle || '').trim();
        const rawId = (c.courseId || '').trim();
        const key = rawId ? rawId.toLowerCase() : (rawTitle ? rawTitle.toLowerCase() : 'unknown_course');

        const existing = coursesAggMap.get(key) || {
          courseId: c.courseId || rawId || key,
          courseTitle: c.courseTitle || rawTitle || 'درس اصلی',
          studyMinutes: 0,
          discussionMinutes: 0
        };
        existing.studyMinutes += sMin;
        existing.discussionMinutes += dMin;
        coursesAggMap.set(key, existing);
      });
    } else {
      // Legacy fallback
      const legacyStudyMin = Math.round((Number(e.studyHours) || 0) * 60);
      const legacyDiscMin = Math.round((Number(e.discussionHours) || 0) * 60);
      coreStudyMinutesSum += legacyStudyMin;
      coreDiscussionMinutesSum += legacyDiscMin;
    }
  });

  coreTotalMinutesSum = coreStudyMinutesSum + coreDiscussionMinutesSum;
  totalMinutesSum = coreTotalMinutesSum + freeStudyMinutesSum;

  const totalSumHours = Math.round((totalMinutesSum / 60) * 100) / 100;
  const totalStudyHours = Math.round((coreStudyMinutesSum / 60) * 100) / 100;
  const totalDiscHours = Math.round((coreDiscussionMinutesSum / 60) * 100) / 100;

  const matchingLogs = existingLogs.filter(l => {
    const pMatch = String(l.periodId || (l as any).period_id || '').trim() === String(periodId).trim();
    if (!pMatch) return false;

    const lStId = String(l.studentId || (l as any).student_id || '').trim();
    const lNat = String((l as any).nationalId || (l as any).nationalCode || '').trim();
    const lName = String(l.studentName || '').trim().toLowerCase();

    return (
      (targetStudentId && lStId === targetStudentId) ||
      (canonicalId && lStId === canonicalId) ||
      (matchedUser && lStId === matchedUser.id) ||
      (matchedUser?.linkedStudentId && lStId === matchedUser.linkedStudentId) ||
      (canonicalNat && lNat === canonicalNat) ||
      (canonicalNat && lStId === canonicalNat) ||
      (canonicalName && lName && lName === canonicalName.toLowerCase())
    );
  });

  const nowIso = new Date().toISOString();
  const primaryLog = matchingLogs[0];
  const payload: Partial<PeriodicStudyLog> = {
    periodId: String(periodId).trim(),
    studentId: canonicalId,
    studentName: canonicalName || primaryLog?.studentName || '',
    studentCode: canonicalCode || primaryLog?.studentCode || '',
    nationalId: canonicalNat || primaryLog?.nationalId || '',
    grade: studentObj?.grade || primaryLog?.grade || '',
    hours: totalSumHours,
    totalMinutes: totalMinutesSum,
    studyHours: totalStudyHours,
    discussionHours: totalDiscHours,
    coreStudyMinutes: coreStudyMinutesSum,
    coreDiscussionMinutes: coreDiscussionMinutesSum,
    coreTotalMinutes: coreTotalMinutesSum,
    freeStudyMinutes: freeStudyMinutesSum,
    coursesBreakdown: Array.from(coursesAggMap.values()),
    submittedBy: (submittedBy as any) || primaryLog?.submittedBy || 'student',
    lastModifiedAt: nowIso,
    updatedAt: nowIso,
    version: ((primaryLog as any)?.version || 0) + 1
  };

  if (matchingLogs.length > 0 && primaryLog) {
    await localDb.updateDoc('periodic_study_logs', primaryLog.id, payload);

    // Clean up duplicate periodic study log documents if any exist
    if (matchingLogs.length > 1) {
      await Promise.all(
        matchingLogs.slice(1).map(dup =>
          localDb.deleteDoc('periodic_study_logs', dup.id).catch(err => {
            console.error('[STORAGE_FAILURE] Failed to delete duplicate periodic_study_logs:', dup.id, err);
          })
        )
      );
    }
  } else if (studentEntries.length > 0) {
    await localDb.addDoc('periodic_study_logs', payload);
  }

  // Flush sync queue in background without blocking UI event dispatch
  localDb.flushSyncQueue().catch((err) => {
    console.warn('[SYNC_QUEUE_FLUSH_WARN] study aggregate flush failed:', err);
  });

  // Broadcast change event to trigger localDb listeners and active UI subscribers
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'study_daily_entries' } }));
    window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'periodic_study_logs' } }));
    window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'study_periods' } }));
    window.dispatchEvent(new CustomEvent('collection_change_periodic_study_logs'));
    window.dispatchEvent(new CustomEvent('collection_change_study_daily_entries'));
    window.dispatchEvent(new CustomEvent('collection_change_study_periods'));
    try {
      localStorage.setItem('study_logs_updated_at', String(Date.now()));
      localStorage.setItem('study_periods_updated_at', String(Date.now()));
    } catch (e) {}
  }
}
