import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useAuth } from '../../context/AuthContext';
import {
  Clock,
  LogOut,
  ChevronLeft,
  Info,
} from 'lucide-react';
import { cn, formatStudentDisplayName, getProgramDays } from '../../lib/utils';
import { localDb } from '../../lib/localDb';
import {
  Program,
  StudentRequest,
  StudyPeriod,
  StudyDailyEntry,
  AttendanceSessionLog,
  Student,
} from '../../types';
import {
  getTodayShamsi,
  getShamsiDayOfWeek,
  getShamsiDayOfWeekName,
  subtractDaysShamsi,
  shamsiToDate,
  dateToShamsi,
  normalizeShamsiDateStr,
  compareShamsi,
  toEnglishDigits,
} from '../../lib/jalali';
import { StudentSelfReportingModal } from '../attendance/StudentSelfReportingModal';
import { AnimatedRingGauge } from './mobile/AnimatedRingGauge';
import { StudentAvatar } from '../common/StudentAvatar';
import {
  GlyphHome,
  GlyphStudyBook,
  GlyphAttendanceCheck,
  GlyphScheduleGrid,
  GlyphStudyOrbit,
  GlyphRequestPaperPlane,
  GlyphSelfReportSpark,
  GlyphRepShieldCrown,
  GlyphReportCard,
  GlyphDiningBowl,
  GlyphWalletVault,
  GlyphDiscussionGroup,
  GlyphCourseSelect,
  GlyphGraduationScroll,
  GlyphResearchQuill,
  GlyphCalendarTimeline,
  GlyphPersonalTasks,
  GlyphSecurityKey,
  MobileGlyphProps,
} from './mobile/StudentMobileIcons';
import {
  isProgramActiveAndValid,
  isStudentEnrolledInProgram,
  buildStudentCandidateIds,
  isPeriodClosed,
  formatMinutesToHoursAndMinutes,
} from '../study/studyUtils';

interface StudentMobilePanelProps {
  onNavigateTab: (tab: string, studentId?: string) => void;
  onSwitchToDesktopView?: () => void;
  isInsideShell?: boolean;
}

function parseProgramTimeRangeMinutes(timeStr?: string): { start: number; end: number } | null {
  if (!timeStr) return null;
  const eng = toEnglishDigits(timeStr);
  const matches = eng.match(/\d{1,2}[:：]\d{1,2}/g);
  if (!matches || matches.length === 0) return null;
  const toMin = (t: string) => {
    const [hStr, mStr] = t.replace('：', ':').split(':');
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    return Number.isNaN(h) || Number.isNaN(m) ? null : h * 60 + m;
  };
  const s = toMin(matches[0]);
  if (s === null) return null;
  const e = matches.length > 1 ? toMin(matches[1]) ?? s + 60 : s + 60;
  return { start: s, end: e };
}

export const StudentMobilePanel: React.FC<StudentMobilePanelProps> = ({
  onNavigateTab,
  onSwitchToDesktopView,
  isInsideShell = false,
}) => {
  const { currentUser, logout, isTabAllowed } = useAuth();
  const prefersReducedMotion = useReducedMotion();

  const [todayPrograms, setTodayPrograms] = useState<Program[]>([]);
  const [allProgramsList, setAllProgramsList] = useState<Program[]>([]);
  const [enrollmentsList, setEnrollmentsList] = useState<any[]>([]);
  const [matchedStudent, setMatchedStudent] = useState<Student | null>(null);
  const [selfReportingCount, setSelfReportingCount] = useState(0);
  const [isSelfReportingModalOpen, setIsSelfReportingModalOpen] = useState(false);
  const [noticeModal, setNoticeModal] = useState<{ title: string; message: string; subtext: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [myRequestsCount, setMyRequestsCount] = useState(0);

  // Live overview KPI metrics
  const [studyMinutes, setStudyMinutes] = useState(0);
  const [studyMandatoryMinutes, setStudyMandatoryMinutes] = useState(800);
  const [activePeriodTitle, setActivePeriodTitle] = useState('');
  const [attendanceRate, setAttendanceRate] = useState(100);
  const [attendanceSessionsCount, setAttendanceSessionsCount] = useState(0);

  const [hasRepProgram, setHasRepProgram] = useState(false);
  const [myRepProgramTitle, setMyRepProgramTitle] = useState('');

  const initialLoadDoneRef = React.useRef(false);

  const todayShamsi = useMemo(() => getTodayShamsi(), []);
  const todayDayName = useMemo(() => getShamsiDayOfWeekName(todayShamsi), [todayShamsi]);

  const processStudentData = (
    allProgs: Program[],
    allReqs: StudentRequest[],
    allStudents: Student[],
    courseEnrs: any[],
    legacyEnrs: any[],
    allPeriods: StudyPeriod[],
    allDailyEntries: StudyDailyEntry[],
    allAttendance: AttendanceSessionLog[]
  ) => {
    const combinedEnrollments = [...(courseEnrs || []), ...(legacyEnrs || [])];
    const activeProgs = (allProgs || []).filter(isProgramActiveAndValid);
    setAllProgramsList(activeProgs);
    setEnrollmentsList(combinedEnrollments);

    const cName = (currentUser?.name || currentUser?.fullName || '').trim().toLowerCase();
    const sId = currentUser?.studentId || currentUser?.linkedStudentId || currentUser?.id;
    const uName = (currentUser?.username || '').trim().toLowerCase();

    const matchedSt = (allStudents || []).find(
      (s) =>
        (sId && String(s.id) === String(sId)) ||
        (uName && (s.nationalId?.toLowerCase() === uName || s.studentCode?.toLowerCase() === uName)) ||
        (cName && s.name?.toLowerCase().includes(cName))
    );
    setMatchedStudent(matchedSt || null);

    const candidateIdSet = buildStudentCandidateIds(
      matchedSt || null,
      [sId, currentUser?.id, currentUser?.linkedStudentId, currentUser?.username].filter(Boolean) as string[]
    );
    const candidateIdsLower = Array.from(candidateIdSet).map((x) => x.toLowerCase().trim());
    const candidateNames = [cName, matchedSt?.name?.toLowerCase()].filter(Boolean) as string[];

    const myActiveCourses = activeProgs.filter((p) =>
      isStudentEnrolledInProgram(p, matchedSt || null, combinedEnrollments, candidateIdSet)
    );
    const myCourseIdSet = new Set(myActiveCourses.map((p) => String(p.id)));

    const normDay = (d: string) => d.replace(/[\u200c\s]/g, '').trim();
    const todayNorm = normDay(todayDayName);
    const filteredToday = myActiveCourses
      .filter((p) => getProgramDays(p).some((d) => normDay(d) === todayNorm))
      .sort((a, b) => {
        const rA = parseProgramTimeRangeMinutes(a.time);
        const rB = parseProgramTimeRangeMinutes(b.time);
        return (rA?.start ?? 9999) - (rB?.start ?? 9999);
      });
    setTodayPrograms(filteredToday);

    const repProg = activeProgs.find((p) => {
      const repIds = Array.isArray((p as any).representativeStudentIds)
        ? (p as any).representativeStudentIds.map((x: any) => String(x).toLowerCase().trim())
        : [];
      if (repIds.some((id: string) => candidateIdsLower.includes(id))) return true;
      const repNames = Array.isArray((p as any).representativeNames)
        ? (p as any).representativeNames
            .map((n: string) => n.replace(/\(.*?\)/g, '').trim().toLowerCase())
            .filter(Boolean)
        : [];
      if (repNames.some((rn: string) => candidateNames.some((cn) => cn.includes(rn) || rn.includes(cn)))) {
        return true;
      }
      if (p.customRepresentative) {
        const cust = String(p.customRepresentative).replace(/\(.*?\)/g, '').trim().toLowerCase();
        return candidateNames.some((cn) => cn.includes(cust) || cust.includes(cn));
      }
      return false;
    });
    setHasRepProgram(Boolean(repProg));
    setMyRepProgramTitle(repProg ? repProg.title || 'کلاس درس' : '');

    const selfProgs = myActiveCourses.filter((p) => p.attendanceType === 'self_reporting');
    setSelfReportingCount(selfProgs.length);

    if (Array.isArray(allReqs)) {
      const myReqs = allReqs.filter(
        (r) =>
          (r.studentId && candidateIdsLower.includes(String(r.studentId).toLowerCase().trim())) ||
          ((r as any).nationalId &&
            (String((r as any).nationalId).toLowerCase() === uName ||
              (matchedSt && String((r as any).nationalId).toLowerCase() === String(matchedSt.nationalId).toLowerCase())))
      );
      setMyRequestsCount(myReqs.filter((r) => r.status === 'pending').length);
    }

    const validPeriods = (allPeriods || [])
      .filter((p) => p && p.id && p.status !== 'deleted' && !(p as any).isDeleted && !(p as any).deletedAt)
      .sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime());
    const openPeriod = validPeriods.find((p) => !isPeriodClosed(p)) || validPeriods[0];

    if (openPeriod) {
      setActivePeriodTitle(openPeriod.title || 'دوره جاری');
      const mandMin = openPeriod.mandatoryMinutes || Math.round((openPeriod.mandatoryHours || 0) * 60) || 800;
      setStudyMandatoryMinutes(mandMin);

      const myEntries = (allDailyEntries || []).filter((e) => {
        if (e.periodId !== openPeriod.id) return false;
        const eIds = [e.studentId, (e as any).student_id, (e as any).userId, (e as any).nationalId, (e as any).studentCode]
          .filter(Boolean)
          .map((x) => String(x).toLowerCase().trim());
        return candidateIdsLower.some((cid) => eIds.includes(cid));
      });

      let periodMin = 0;
      myEntries.forEach((entry) => {
        if (typeof entry.totalMinutes === 'number' && entry.totalMinutes > 0) {
          periodMin += entry.totalMinutes;
        } else {
          let core = 0;
          if (Array.isArray(entry.coursesBreakdown)) {
            entry.coursesBreakdown.forEach((c) => {
              core += (c.studyMinutes || 0) + (c.discussionMinutes || 0);
            });
          } else {
            core += Math.round(((entry.studyHours || 0) + (entry.discussionHours || 0)) * 60);
          }
          periodMin += core + (entry.freeStudyMinutes || 0);
        }
      });
      setStudyMinutes(periodMin);
    } else {
      setActivePeriodTitle('');
      setStudyMinutes(0);
    }

    // Current Shamsi week range (Saturday -> Friday) for weekly attendance KPI
    const dayIdx = getShamsiDayOfWeek(todayShamsi); // 0 = Saturday .. 6 = Friday
    const weekStart = dayIdx > 0 ? subtractDaysShamsi(todayShamsi, dayIdx) : normalizeShamsiDateStr(todayShamsi);
    const weekStartDate = shamsiToDate(weekStart);
    const weekEndDate = new Date(weekStartDate.getTime() + 6 * 86400000);
    const weekEnd = normalizeShamsiDateStr(dateToShamsi(weekEndDate));

    let presentOrLate = 0;
    let totalAtt = 0;
    (allAttendance || []).forEach((rec) => {
      if ((rec as any).isCancelled) return;
      if (rec.programId && !myCourseIdSet.has(String(rec.programId))) return;
      const normRecDate = normalizeShamsiDateStr(rec.date);
      if (!normRecDate || compareShamsi(normRecDate, weekStart) < 0 || compareShamsi(normRecDate, weekEnd) > 0) {
        return;
      }
      const detail = rec.students?.find(
        (st) =>
          candidateIdsLower.includes(String(st.studentId).toLowerCase().trim()) ||
          (matchedSt?.name && st.studentName?.toLowerCase().includes(matchedSt.name.toLowerCase()))
      );
      if (detail) {
        totalAtt++;
        if (detail.status === 'present' || detail.status === 'late') {
          presentOrLate++;
        }
      }
    });
    setAttendanceSessionsCount(totalAtt);
    setAttendanceRate(totalAtt > 0 ? Math.round((presentOrLate / totalAtt) * 100) : 100);
  };

  useEffect(() => {
    let mounted = true;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;

    Promise.all([
      localDb.getLocalDocsSnapshot<Program>('programs'),
      localDb.getLocalDocsSnapshot<StudentRequest>('student_requests'),
      localDb.getLocalDocsSnapshot<Student>('students'),
      localDb.getLocalDocsSnapshot<any>('course_enrollments'),
      localDb.getLocalDocsSnapshot<any>('enrollments'),
      localDb.getLocalDocsSnapshot<StudyPeriod>('study_periods'),
      localDb.getLocalDocsSnapshot<StudyDailyEntry>('study_daily_entries'),
      localDb.getLocalDocsSnapshot<AttendanceSessionLog>('attendance'),
    ]).then(([pg, rq, st, ce, le, pr, dl, at]) => {
      if (!mounted) return;
      if ((pg && pg.length > 0) || (at && at.length > 0)) {
        processStudentData(pg, rq, st, ce, le, pr, dl, at);
        initialLoadDoneRef.current = true;
        setIsLoading(false);
      }
    }).catch((err) => {
      console.warn('[StudentMobilePanel] Snapshot preload warning:', err);
    });

    loadStudentData(true);

    const handleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        if (mounted) loadStudentData(false);
      }, 150);
    };
    const unsub = localDb.subscribe(handleRefresh);
    const handleStorage = (e: StorageEvent) => {
      if (
        e.key === 'programs_updated_at' ||
        e.key === 'study_periods_updated_at' ||
        e.key === 'study_logs_updated_at'
      ) {
        handleRefresh();
      }
    };

    window.addEventListener('collection_change_programs', handleRefresh);
    window.addEventListener('collection_change_study_periods', handleRefresh);
    window.addEventListener('collection_change_study_daily_entries', handleRefresh);
    window.addEventListener('collection_change_periodic_study_logs', handleRefresh);
    window.addEventListener('attendance_updated', handleRefresh);
    window.addEventListener('app_data_change', handleRefresh);
    window.addEventListener('storage', handleStorage);

    return () => {
      mounted = false;
      if (refreshTimer) clearTimeout(refreshTimer);
      unsub();
      window.removeEventListener('collection_change_programs', handleRefresh);
      window.removeEventListener('collection_change_study_periods', handleRefresh);
      window.removeEventListener('collection_change_study_daily_entries', handleRefresh);
      window.removeEventListener('collection_change_periodic_study_logs', handleRefresh);
      window.removeEventListener('attendance_updated', handleRefresh);
      window.removeEventListener('app_data_change', handleRefresh);
      window.removeEventListener('storage', handleStorage);
    };
  }, [currentUser, todayDayName, todayShamsi]);

  const loadStudentData = async (isInitial = false) => {
    try {
      if (isInitial && !initialLoadDoneRef.current) {
        setIsLoading(true);
      }

      const [
        allProgs,
        allReqs,
        allStudents,
        courseEnrs,
        legacyEnrs,
        allPeriods,
        allDailyEntries,
        allAttendance,
      ] = await Promise.all([
        localDb.getDocs<Program>('programs'),
        localDb.getDocs<StudentRequest>('student_requests'),
        localDb.getDocs<Student>('students'),
        localDb.getDocs<any>('course_enrollments'),
        localDb.getDocs<any>('enrollments'),
        localDb.getDocs<StudyPeriod>('study_periods'),
        localDb.getDocs<StudyDailyEntry>('study_daily_entries'),
        localDb.getDocs<AttendanceSessionLog>('attendance'),
      ]);

      processStudentData(
        allProgs,
        allReqs,
        allStudents,
        courseEnrs,
        legacyEnrs,
        allPeriods,
        allDailyEntries,
        allAttendance
      );
    } catch (e) {
      console.warn('Error loading mobile student data:', e);
    } finally {
      initialLoadDoneRef.current = true;
      setIsLoading(false);
    }
  };

  const displayName = (currentUser?.name || currentUser?.fullName || currentUser?.username || 'دانش‌پژوه')
    .split('(')[0]
    .trim();

  const studyPct = studyMandatoryMinutes > 0 ? Math.min(100, Math.round((studyMinutes / studyMandatoryMinutes) * 100)) : 0;

  const secondaryServices = useMemo(() => {
    const items: Array<{
      tab: string;
      title: string;
      subtitle: string;
      icon: React.FC<MobileGlyphProps>;
      iconBg: string;
    }> = [
      {
        tab: 'my-performance',
        title: 'گزارش عملکرد من',
        subtitle: 'غیبت، مشاوره، اخطارها، مطالعه، تغذیه و آزمون',
        icon: GlyphReportCard,
        iconBg: 'bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-700 border-indigo-200/90',
      },
      {
        tab: 'student-portal',
        title: 'کارنامه علمی',
        subtitle: 'نمرات و پرونده تحصیلی',
        icon: GlyphReportCard,
        iconBg: 'bg-gradient-to-br from-amber-50 to-orange-50 text-amber-700 border-amber-200/90',
      },
      {
        tab: 'student-schedule',
        title: 'برنامه هفتگی',
        subtitle: 'ساعات دروس و اساتید',
        icon: GlyphScheduleGrid,
        iconBg: 'bg-gradient-to-br from-sky-50 to-indigo-50 text-sky-700 border-sky-200/90',
      },
      {
        tab: 'student-meals',
        title: 'رزرو ناهار و شام',
        subtitle: 'سلف و وعده‌های غذایی',
        icon: GlyphDiningBowl,
        iconBg: 'bg-gradient-to-br from-orange-50 to-amber-50 text-orange-700 border-orange-200/90',
      },
      {
        tab: 'student-payments',
        title: 'پرداختی‌ها و مالی',
        subtitle: 'شهریه و کمک‌هزینه',
        icon: GlyphWalletVault,
        iconBg: 'bg-gradient-to-br from-teal-50 to-emerald-50 text-teal-700 border-teal-200/90',
      },
      {
        tab: 'discussion',
        title: 'گروه مباحثه',
        subtitle: 'هم‌مباحثه‌ای‌ها و پایش',
        icon: GlyphDiscussionGroup,
        iconBg: 'bg-gradient-to-br from-indigo-50 to-violet-50 text-indigo-700 border-indigo-200/90',
      },
      {
        tab: 'course-selection',
        title: 'انتخاب واحد',
        subtitle: 'ثبت دروس دوره جدید',
        icon: GlyphCourseSelect,
        iconBg: 'bg-gradient-to-br from-lime-50 to-emerald-50 text-lime-700 border-lime-200/90',
      },
      {
        tab: 'passed-courses',
        title: 'دروس گذرانده',
        subtitle: 'کارنامه دروس گذرانده',
        icon: GlyphGraduationScroll,
        iconBg: 'bg-gradient-to-br from-emerald-50 to-teal-50 text-emerald-700 border-emerald-200/90',
      },
      {
        tab: 'research',
        title: 'پژوهش و مقالات',
        subtitle: 'مقالات و ارزیابی علمی',
        icon: GlyphResearchQuill,
        iconBg: 'bg-gradient-to-br from-fuchsia-50 to-purple-50 text-fuchsia-700 border-fuchsia-200/90',
      },
      {
        tab: 'academic-calendar',
        title: 'تقویم آموزشی',
        subtitle: 'تعطیلات و مناسبت‌ها',
        icon: GlyphCalendarTimeline,
        iconBg: 'bg-gradient-to-br from-blue-50 to-cyan-50 text-blue-700 border-blue-200/90',
      },
      {
        tab: 'todos',
        title: 'کارهای شخصی',
        subtitle: 'فهرست پیگیری و یادداشت',
        icon: GlyphPersonalTasks,
        iconBg: 'bg-gradient-to-br from-slate-100 to-slate-50 text-slate-700 border-slate-200/90',
      },
    ];
    return items.filter((it) => isTabAllowed(it.tab));
  }, [isTabAllowed]);

  const nowMinutes = useMemo(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }, [todayPrograms]);

  return (
    <div
      className={cn(
        'font-vazir text-right text-slate-800 space-y-4',
        !isInsideShell && 'min-h-screen bg-slate-50 pb-24 p-3'
      )}
      dir="rtl"
    >
      {/* Fallback Header ONLY when rendered standalone outside StudentMobileShell */}
      {!isInsideShell && (
        <div className="bg-slate-950 text-white px-3.5 py-3 rounded-2xl flex items-center justify-between gap-2 shadow-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <StudentAvatar
              photoUrl={matchedStudent?.photoUrl || (currentUser as any)?.photoUrl}
              name={formatStudentDisplayName(matchedStudent || displayName, 'دانش‌پژوه')}
              className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-teal-500 font-black text-sm"
              fallback={formatStudentDisplayName(matchedStudent || displayName, 'ط')[0] || 'ط'}
            />
            <div className="min-w-0">
              <div className="text-xs font-black truncate">{formatStudentDisplayName(matchedStudent || displayName, 'دانش‌پژوه')}</div>
              <div className="text-[10px] text-slate-300 truncate">
                {currentUser?.gradeLabel || 'سطح ۳'} · {todayDayName} {todayShamsi}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {onSwitchToDesktopView && (
              <button
                type="button"
                onClick={onSwitchToDesktopView}
                className="px-2.5 py-1.5 bg-white/10 text-white rounded-xl text-[10px] font-black cursor-pointer"
              >
                نمای لپ‌تاپ
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="p-2 bg-rose-500/20 text-rose-200 rounded-xl cursor-pointer"
              aria-label="خروج"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      )}

      {/* 1. Luminous Live Academic Overview Hero Card */}
      <motion.section
        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white p-4 shadow-[0_14px_34px_-12px_rgba(30,27,75,0.55)] border border-indigo-400/25"
      >
        {/* Ambient radial highlight inside hero */}
        <div
          className="pointer-events-none absolute -top-16 -left-12 w-44 h-44 rounded-full opacity-35 student-microwave-ripple"
          style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.45) 0%, transparent 70%)' }}
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between gap-2 mb-3.5">
          <div className="min-w-0">
            <div className="text-[10px] text-cyan-200/90 font-bold tracking-tight">
              {hasRepProgram ? `نماینده کلاس · ${myRepProgramTitle}` : `${currentUser?.gradeLabel || 'طلبه'} · ${todayDayName}`}
            </div>
            <h2 className="text-[15px] font-black text-white truncate mt-0.5">
              وضعیت آموزشی {activePeriodTitle ? `· ${activePeriodTitle}` : 'دوره جاری'}
            </h2>
          </div>

          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
            onClick={() => onNavigateTab('security-pin-settings')}
            className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[10.5px] font-bold text-slate-100 flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <GlyphSecurityKey size={15} className="text-amber-300" />
            <span>پین امنیتی</span>
          </motion.button>
        </div>

        {/* Two Live SVG Circular Rings */}
        <div className="relative z-10 grid grid-cols-2 gap-2.5 pt-3 border-t border-white/10">
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            onClick={() => isTabAllowed('stats') && onNavigateTab('stats')}
            className="p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/10 border border-white/10 text-right transition-colors cursor-pointer"
          >
            <AnimatedRingGauge
              percentage={studyPct}
              size={54}
              strokeWidth={5.5}
              progressClassName={studyPct >= 100 ? 'text-emerald-400' : 'text-cyan-400'}
              label="مطالعه دوره"
              valueText={`${studyMinutes} دقیقه`}
              subText={`از ${studyMandatoryMinutes} د موظفی`}
            />
          </motion.button>

          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            onClick={() => isTabAllowed('attendance') && onNavigateTab('attendance')}
            className="p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/10 border border-white/10 text-right transition-colors cursor-pointer"
          >
            <AnimatedRingGauge
              percentage={attendanceRate}
              size={54}
              strokeWidth={5.5}
              progressClassName={attendanceRate >= 85 ? 'text-emerald-400' : 'text-amber-400'}
              label="حضور هفته جاری"
              valueText={`${attendanceRate}٪`}
              subText={attendanceSessionsCount > 0 ? `از ${attendanceSessionsCount} جلسه این هفته` : 'جلسه‌ای در این هفته ثبت نشده'}
            />
          </motion.button>
        </div>

        {/* Direct Attendance / Representative Quick Strip */}
        {isTabAllowed('attendance') && (
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
            onClick={() => onNavigateTab(hasRepProgram && isTabAllowed('rep-attendance') ? 'rep-attendance' : 'attendance')}
            className={cn(
              'relative z-10 mt-3 w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-right transition-all cursor-pointer border',
              hasRepProgram
                ? 'bg-emerald-500/20 hover:bg-emerald-500/25 border-emerald-400/35 text-emerald-100'
                : 'bg-white/10 hover:bg-white/15 border-white/15 text-slate-100'
            )}
          >
            <div className="min-w-0">
              <div className="text-xs font-black truncate">
                {hasRepProgram
                  ? `ثبت سریع حضور کلاس «${myRepProgramTitle}»`
                  : 'مشاهده کارنامه حضور و غیاب من'}
              </div>
              <div className="text-[10px] opacity-80 truncate">
                {hasRepProgram ? 'ثبت حاضر و غایب اعضا با یک لمس' : 'جزئیات جلسات، تاخیرها و خوداظهاری'}
              </div>
            </div>
            <ChevronLeft size={16} className="shrink-0 opacity-85" />
          </motion.button>
        )}
        {/* Featured Read-Only Personal Performance Report Banner */}
        {isTabAllowed('my-performance') && (
          <motion.button
            type="button"
            whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
            onClick={() => onNavigateTab('my-performance')}
            className="relative z-10 mt-2.5 w-full min-h-[48px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-right transition-all cursor-pointer border bg-gradient-to-l from-indigo-500/30 via-violet-500/25 to-fuchsia-500/20 hover:from-indigo-500/40 hover:to-fuchsia-500/30 border-indigo-300/40 text-white shadow-sm"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-black truncate">گزارش عملکرد من</span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-white/15 text-indigo-100 border border-white/20 shrink-0">
                  فقط مشاهده
                </span>
              </div>
              <div className="text-[10px] text-indigo-100/85 truncate mt-0.5">
                غیبت و تأخیر، مشاوره، اخطارهای قطعی، مطالعه، ناهار و شام، آزمون شفاهی
              </div>
            </div>
            <ChevronLeft size={16} className="shrink-0 text-indigo-100" />
          </motion.button>
        )}
      </motion.section>

      {/* 2. Four Core Micro-Wave Cards with Electric Sweep Light Beams */}
      <section aria-label="سامانه‌های اصلی و پرکاربرد" className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-black text-slate-900">سامانه‌های اصلی</h2>
          <span className="text-[10px] text-slate-400 font-bold">دسترسی فوری</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {isTabAllowed('stats') && (
            <motion.button
              type="button"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, delay: prefersReducedMotion ? 0 : 0.04 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={() => onNavigateTab('stats')}
              className="relative overflow-hidden rounded-[22px] p-3.5 text-white text-right shadow-[0_10px_24px_-8px_rgba(2,62,138,0.45)] border border-cyan-300/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] student-card-wave-study flex flex-col justify-between min-h-[118px] cursor-pointer"
            >
              {/* Micro-wave fluid highlight & Diagonal Electric Sweep */}
              <div
                className="pointer-events-none absolute -bottom-8 -left-8 w-28 h-28 rounded-full student-microwave-ripple"
                style={{ background: 'radial-gradient(circle, rgba(103,232,249,0.38) 0%, transparent 70%)' }}
                aria-hidden="true"
              />
              {!prefersReducedMotion && (
                <div className="student-electric-beam student-electric-beam-delay-1" aria-hidden="true" />
              )}

              <div className="relative z-10 flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center border border-white/25 shadow-xs">
                  <GlyphStudyOrbit size={21} className="text-cyan-100" />
                </div>
                <span className="text-[10.5px] font-black text-cyan-100 tabular-nums">
                  {studyMinutes > 0 ? formatMinutesToHoursAndMinutes(studyMinutes) : 'ثبت روزانه'}
                </span>
              </div>
              <div className="relative z-10 pt-2.5 space-y-0.5">
                <h3 className="text-xs font-black text-white truncate">ساعت مطالعه من</h3>
                <p className="text-[10px] text-cyan-100/85 font-medium truncate">ثبت مطالعه و مباحثه دروس</p>
              </div>
            </motion.button>
          )}

          {isTabAllowed('student-requests') && (
            <motion.button
              type="button"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, delay: prefersReducedMotion ? 0 : 0.08 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={() => onNavigateTab('student-requests')}
              className="relative overflow-hidden rounded-[22px] p-3.5 text-white text-right shadow-[0_10px_24px_-8px_rgba(4,120,87,0.45)] border border-emerald-300/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] student-card-wave-requests flex flex-col justify-between min-h-[118px] cursor-pointer"
            >
              <div
                className="pointer-events-none absolute -bottom-8 -left-8 w-28 h-28 rounded-full student-microwave-ripple"
                style={{ background: 'radial-gradient(circle, rgba(110,231,183,0.35) 0%, transparent 70%)', animationDelay: '1.5s' }}
                aria-hidden="true"
              />
              {!prefersReducedMotion && (
                <div className="student-electric-beam student-electric-beam-delay-2" aria-hidden="true" />
              )}

              <div className="relative z-10 flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center border border-white/25 shadow-xs">
                  <GlyphRequestPaperPlane size={20} className="text-emerald-100" />
                </div>
                <span
                  className={cn(
                    'text-[10px] font-black tabular-nums',
                    myRequestsCount > 0 ? 'px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950' : 'text-emerald-100'
                  )}
                >
                  {myRequestsCount > 0 ? `${myRequestsCount} جاری` : 'کارتابل'}
                </span>
              </div>
              <div className="relative z-10 pt-2.5 space-y-0.5">
                <h3 className="text-xs font-black text-white truncate">ثبت تقاضا و درخواست</h3>
                <p className="text-[10px] text-emerald-100/85 font-medium truncate">مرخصی، گواهی و رفاهی</p>
              </div>
            </motion.button>
          )}

          {isTabAllowed('self-reporting') && (
            <motion.button
              type="button"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, delay: prefersReducedMotion ? 0 : 0.12 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={() => onNavigateTab('self-reporting')}
              className="relative overflow-hidden rounded-[22px] p-3.5 text-white text-right shadow-[0_10px_24px_-8px_rgba(13,148,136,0.45)] border border-teal-300/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] student-card-wave-selfreport flex flex-col justify-between min-h-[118px] cursor-pointer"
            >
              <div
                className="pointer-events-none absolute -bottom-8 -left-8 w-28 h-28 rounded-full student-microwave-ripple"
                style={{ background: 'radial-gradient(circle, rgba(45,212,191,0.38) 0%, transparent 70%)', animationDelay: '3s' }}
                aria-hidden="true"
              />
              {!prefersReducedMotion && (
                <div className="student-electric-beam student-electric-beam-delay-3" aria-hidden="true" />
              )}

              <div className="relative z-10 flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center border border-white/25 shadow-xs">
                  <GlyphSelfReportSpark size={21} className="text-teal-100" />
                </div>
                <span className="text-[10.5px] font-black text-teal-100 tabular-nums">
                  {selfReportingCount > 0 ? `${selfReportingCount} درس` : 'خوداظهاری'}
                </span>
              </div>
              <div className="relative z-10 pt-2.5 space-y-0.5">
                <h3 className="text-xs font-black text-white truncate">ثبت خوداظهاری</h3>
                <p className="text-[10px] text-teal-100/85 font-medium truncate">اعلام آنلاین حضور جلسه</p>
              </div>
            </motion.button>
          )}

          {isTabAllowed('rep-attendance') && (
            <motion.button
              type="button"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, delay: prefersReducedMotion ? 0 : 0.16 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
              onClick={() => {
                if (!hasRepProgram) {
                  setNoticeModal({
                    title: 'ویژه نمایندگان کلاس',
                    message: 'شما در حال حاضر به عنوان نماینده کلاسی در برنامه‌های فعال ثبت نشده‌اید.',
                    subtext: 'ثبت حضور و غیاب کل کلاس فقط توسط نماینده منتخب درس یا مسئولین آموزش انجام می‌شود.',
                  });
                  return;
                }
                onNavigateTab('rep-attendance');
              }}
              className={cn(
                'relative overflow-hidden rounded-[22px] p-3.5 text-white text-right shadow-[0_10px_24px_-8px_rgba(67,56,202,0.45)] border shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] student-card-wave-rep flex flex-col justify-between min-h-[118px] cursor-pointer',
                hasRepProgram ? 'border-indigo-300/35' : 'border-slate-500/30 opacity-85'
              )}
            >
              <div
                className="pointer-events-none absolute -bottom-8 -left-8 w-28 h-28 rounded-full student-microwave-ripple"
                style={{ background: 'radial-gradient(circle, rgba(167,139,250,0.38) 0%, transparent 70%)', animationDelay: '4.5s' }}
                aria-hidden="true"
              />
              {!prefersReducedMotion && (
                <div className="student-electric-beam student-electric-beam-delay-4" aria-hidden="true" />
              )}

              <div className="relative z-10 flex items-center justify-between">
                <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center border border-white/25 shadow-xs">
                  <GlyphRepShieldCrown size={21} className="text-indigo-100" />
                </div>
                <span className="text-[10.5px] font-black text-indigo-100">
                  {hasRepProgram ? 'نماینده' : 'محدود'}
                </span>
              </div>
              <div className="relative z-10 pt-2.5 space-y-0.5">
                <h3 className="text-xs font-black text-white truncate">ثبت حضور نماینده</h3>
                <p className="text-[10px] text-indigo-100/85 font-medium truncate">
                  {hasRepProgram ? myRepProgramTitle : 'مخصوص نماینده منتخب'}
                </p>
              </div>
            </motion.button>
          )}
        </div>
      </section>

      {/* 3. Today's Classes Live Timeline */}
      <section className="bg-white rounded-[26px] p-4 border border-slate-200/90 shadow-2xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-indigo-50 text-indigo-700 border border-indigo-100 flex items-center justify-center shrink-0">
              <Clock size={17} />
            </div>
            <div>
              <h3 className="text-xs font-black text-slate-900">کلاس‌های امروز · {todayDayName}</h3>
              <p className="text-[10px] text-slate-400 font-medium tabular-nums">
                {todayPrograms.length} کلاس فعال در برنامه شما
              </p>
            </div>
          </div>

          {isTabAllowed('student-schedule') && (
            <button
              type="button"
              onClick={() => onNavigateTab('student-schedule')}
              className="min-h-[38px] px-3 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-black flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>برنامه هفتگی</span>
              <ChevronLeft size={13} />
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="py-5 text-center text-xs text-slate-400 font-bold">در حال بارگذاری کلاس‌ها...</div>
        ) : todayPrograms.length === 0 ? (
          <div className="py-5 text-center text-xs text-slate-400 font-medium bg-slate-50 rounded-2xl border border-slate-100">
            امروز کلاسی در برنامه فعال شما ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-2">
            {todayPrograms.map((p) => {
              const range = parseProgramTimeRangeMinutes(p.time);
              const isLive = range ? nowMinutes >= range.start && nowMinutes <= range.end : false;
              const isUpcoming = range ? nowMinutes < range.start : false;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => isTabAllowed('student-schedule') && onNavigateTab('student-schedule')}
                  className={cn(
                    'w-full text-right p-3 rounded-2xl border transition-all flex items-center justify-between gap-2.5 cursor-pointer active:scale-[0.985]',
                    isLive
                      ? 'bg-indigo-50/75 border-indigo-300 shadow-2xs'
                      : 'bg-slate-50/80 border-slate-200/80 hover:border-indigo-200'
                  )}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-black text-slate-900 truncate">{p.title}</span>
                      {isLive && (
                        <span className="text-[9.5px] font-black text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded-md shrink-0">
                          در حال برگزاری
                        </span>
                      )}
                      {!isLive && isUpcoming && (
                        <span className="text-[9.5px] font-bold text-emerald-700 shrink-0">در پیش</span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-slate-500 font-medium truncate">
                      <span>استاد {p.teacher || 'تعیین‌نشده'}</span>
                      {p.madrasRoom && (
                        <>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="text-indigo-700 font-bold">مَدرَس {p.madrasRoom}</span>
                        </>
                      )}
                    </div>
                  </div>

                  <span className="text-[11px] font-mono font-black text-indigo-700 bg-white px-2.5 py-1.5 rounded-xl border border-indigo-200/90 tabular-nums shrink-0">
                    {p.time || 'نامشخص'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. All Enabled Student Services Grid */}
      {secondaryServices.length > 0 && (
        <section className="space-y-2.5 pb-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-black text-slate-900">امور آموزشی، کارنامه و رفاهی</h2>
            <span className="text-[10px] text-slate-400 font-bold tabular-nums">{secondaryServices.length} بخش فعال</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {secondaryServices.map((srv, idx) => {
              const Icon = srv.icon;
              return (
                <motion.button
                  key={srv.tab}
                  type="button"
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.2, delay: prefersReducedMotion ? 0 : idx * 0.025 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                  onClick={() => onNavigateTab(srv.tab)}
                  className="min-h-[70px] p-3 bg-white hover:bg-slate-50/90 rounded-[22px] border border-slate-200/90 shadow-2xs text-right flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <div className={cn('w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0', srv.iconBg)}>
                    <Icon size={19} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-black text-slate-900 truncate">{srv.title}</div>
                    <div className="text-[9.5px] text-slate-500 font-medium truncate mt-0.5">{srv.subtitle}</div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </section>
      )}

      {/* Fallback Bottom Nav ONLY if standalone outside StudentMobileShell */}
      {!isInsideShell && (
        <div className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-md border-t border-slate-200 py-2 px-3 z-40 flex items-center justify-around">
          <button
            type="button"
            onClick={() => onNavigateTab('dashboard')}
            className="min-h-[44px] flex flex-col items-center justify-center text-indigo-600 text-[10px] font-black cursor-pointer"
          >
            <GlyphHome size={18} active />
            <span>پیشخوان</span>
          </button>
          {isTabAllowed('stats') && (
            <button
              type="button"
              onClick={() => onNavigateTab('stats')}
              className="min-h-[44px] flex flex-col items-center justify-center text-slate-600 text-[10px] font-bold cursor-pointer"
            >
              <GlyphStudyBook size={18} />
              <span>مطالعه</span>
            </button>
          )}
          {isTabAllowed('attendance') && (
            <button
              type="button"
              onClick={() => onNavigateTab('attendance')}
              className="min-h-[44px] flex flex-col items-center justify-center text-slate-600 text-[10px] font-bold cursor-pointer"
            >
              <GlyphAttendanceCheck size={18} />
              <span>حضور</span>
            </button>
          )}
          {isTabAllowed('student-schedule') && (
            <button
              type="button"
              onClick={() => onNavigateTab('student-schedule')}
              className="min-h-[44px] flex flex-col items-center justify-center text-slate-600 text-[10px] font-bold cursor-pointer"
            >
              <GlyphScheduleGrid size={18} />
              <span>کلاس‌ها</span>
            </button>
          )}
        </div>
      )}

      {/* Animated In-App Notice Modal (Replaces window.alert) */}
      <AnimatePresence>
        {noticeModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setNoticeModal(null)}
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            />
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 10 }}
              transition={{ duration: 0.18 }}
              className="relative z-10 bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 text-center space-y-4"
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
                <Info size={24} />
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-black text-slate-900">{noticeModal.title}</h3>
                <p className="text-xs font-bold text-slate-800 leading-relaxed bg-amber-50/80 p-3 rounded-2xl border border-amber-200/80">
                  {noticeModal.message}
                </p>
                <p className="text-[11px] text-slate-500 font-medium leading-relaxed">{noticeModal.subtext}</p>
              </div>
              <button
                type="button"
                onClick={() => setNoticeModal(null)}
                className="w-full min-h-[44px] py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black cursor-pointer active:scale-95 transition-all"
              >
                متوجه شدم
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Student Self-Reporting Modal */}
      <StudentSelfReportingModal
        isOpen={isSelfReportingModalOpen}
        onClose={() => setIsSelfReportingModalOpen(false)}
        currentUser={currentUser}
        studentObj={matchedStudent}
        programs={allProgramsList}
        enrollments={enrollmentsList}
        onAttendanceSaved={() => loadStudentData(false)}
      />
    </div>
  );
};
