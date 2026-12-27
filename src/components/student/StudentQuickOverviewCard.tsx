import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Loader2,
  Users,
  CheckCircle2,
  CalendarX2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AcademicHolidayItem,
  AttendanceSessionLog,
  AttendanceSettings,
  DiscussionGroup,
  Enrollment,
  Program,
  Student,
  StudyPeriod,
  WorkflowItem,
} from '../../types';
import { localDb } from '../../lib/localDb';
import {
  compareShamsi,
  dateToShamsi,
  getTodayShamsi,
  normalizeShamsiDateStr,
  toEnglishDigits,
} from '../../lib/jalali';
import {
  classifyAttendanceRecord,
  consolidateAttendanceLogs,
  isDateOfficialHoliday,
  resolveAttendanceRules,
} from '../../lib/attendanceRules';
import { cn, formatStudentDisplayName } from '../../lib/utils';
import {
  buildStudentCandidateIds,
  isProgramActiveAndValid,
  isStudentEnrolledInProgram,
} from '../study/studyUtils';

interface StudentQuickOverviewCardProps {
  student: Student;
  programs: Program[];
  enrollments: Enrollment[];
}

interface CompactWarningItem {
  id: string;
  dateShamsi: string;
  title: string;
  description: string;
  courseOrPeriodTitle: string;
  status: 'approved' | 'pending' | 'acknowledged' | 'rejected';
  issuerName?: string;
}

interface MainCourseAbsenceRow {
  programId: string;
  title: string;
  teacher?: string;
  heldSessions: number;
  absences: number;
  excused: number;
  lates: number;
}

interface CompactPartnerItem {
  key: string;
  name: string;
  isExternal?: boolean;
  courseTitles: string[];
}

function normalizePersianText(val?: string | null): string {
  return toEnglishDigits(String(val || ''))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function resolveCreatedDateShamsi(isoOrStr?: string): string {
  if (!isoOrStr) return getTodayShamsi();
  const eng = toEnglishDigits(String(isoOrStr).trim());
  if (/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}$/.test(eng)) {
    return normalizeShamsiDateStr(eng);
  }
  const d = new Date(isoOrStr);
  if (!Number.isNaN(d.getTime())) {
    return dateToShamsi(d);
  }
  return getTodayShamsi();
}

function groupMatchesProgram(group: DiscussionGroup, program: Program): boolean {
  const progId = String(program.id || '').trim();
  const progTitle = normalizePersianText(program.title);

  if (group.programId && String(group.programId).trim() === progId) return true;
  if (
    Array.isArray(group.programIds) &&
    group.programIds.some((id) => String(id || '').trim() === progId)
  ) {
    return true;
  }
  if (progTitle) {
    if (group.programTitle && normalizePersianText(group.programTitle) === progTitle) return true;
    if (
      Array.isArray(group.programTitles) &&
      group.programTitles.some((t) => normalizePersianText(t) === progTitle)
    ) {
      return true;
    }
  }
  return false;
}

export default function StudentQuickOverviewCard({
  student,
  programs,
  enrollments,
}: StudentQuickOverviewCardProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [openSection, setOpenSection] = useState<'none' | 'attendance_warnings' | 'study_warnings'>('none');

  const [workflowItems, setWorkflowItems] = useState<WorkflowItem[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceSessionLog[]>([]);
  const [attendanceSettings, setAttendanceSettings] = useState<AttendanceSettings | null>(null);
  const [academicHolidays, setAcademicHolidays] = useState<AcademicHolidayItem[]>([]);
  const [studyPeriods, setStudyPeriods] = useState<StudyPeriod[]>([]);
  const [discussionGroups, setDiscussionGroups] = useState<DiscussionGroup[]>([]);
  const [courseEnrollments, setCourseEnrollments] = useState<any[]>([]);
  const [allStudents, setAllStudents] = useState<Student[]>([]);

  useEffect(() => {
    let active = true;
    setOpenSection('none');

    const loadOverviewData = async () => {
      setLoading(true);
      setLoadError('');
      try {
        const [wfList, attLogs, attSets, holidays, periods, groups, cEnrolls, studs] =
          await Promise.all([
            localDb.getDocs<WorkflowItem>('workflow_items'),
            localDb.getDocs<AttendanceSessionLog>('attendance'),
            localDb.getDocs<AttendanceSettings>('attendance_settings'),
            localDb.getDocs<AcademicHolidayItem>('academic_holidays'),
            localDb.getDocs<StudyPeriod>('study_periods'),
            localDb.getDocs<DiscussionGroup>('discussion_groups'),
            localDb.getDocs<any>('course_enrollments'),
            localDb.getDocs<Student>('students'),
          ]);

        if (!active) return;
        setWorkflowItems(Array.isArray(wfList) ? wfList : []);
        setAttendanceLogs(Array.isArray(attLogs) ? attLogs : []);
        setAttendanceSettings(Array.isArray(attSets) && attSets.length > 0 ? attSets[0] : null);
        setAcademicHolidays(Array.isArray(holidays) ? holidays : []);
        setStudyPeriods(Array.isArray(periods) ? periods : []);
        setDiscussionGroups(Array.isArray(groups) ? groups : []);
        setCourseEnrollments(Array.isArray(cEnrolls) ? cEnrolls : []);
        setAllStudents(Array.isArray(studs) ? studs : []);
      } catch (err) {
        console.error('[STORAGE_FAILURE] Error loading StudentQuickOverviewCard data:', err);
        if (active) setLoadError('خطا در بارگذاری خلاصه وضعیت طلبه.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadOverviewData();
    return () => {
      active = false;
    };
  }, [student.id]);

  const overview = useMemo(() => {
    const candidateIds = buildStudentCandidateIds(student);
    const candidateIdsLower = new Set(
      Array.from(candidateIds).map((v) => toEnglishDigits(v).trim().toLowerCase()).filter(Boolean)
    );
    if (student.managementCenterCode) {
      candidateIdsLower.add(toEnglishDigits(String(student.managementCenterCode)).trim().toLowerCase());
    }
    const studentNameNorm = normalizePersianText(student.name);

    const matchesThisStudent = (
      rawId?: string | number | null,
      rawNat?: string | number | null,
      rawName?: string | null
    ): boolean => {
      const sId = rawId !== undefined && rawId !== null ? toEnglishDigits(String(rawId)).trim().toLowerCase() : '';
      const nat = rawNat !== undefined && rawNat !== null ? toEnglishDigits(String(rawNat)).trim().toLowerCase() : '';
      if (sId && candidateIdsLower.has(sId)) return true;
      if (nat && candidateIdsLower.has(nat)) return true;
      if (rawName && studentNameNorm && normalizePersianText(rawName) === studentNameNorm) return true;
      return false;
    };

    // 1. Attendance & Study warnings (aligned with StudentWarningsManagement deduplication)
    const periodById = new Map<string, StudyPeriod>();
    studyPeriods.forEach((p) => {
      if (p?.id) periodById.set(p.id, p);
    });

    const seenAttSessionKeys = new Set<string>();
    const seenStudyKeys = new Set<string>();
    const attendanceWarnings: CompactWarningItem[] = [];
    const studyWarnings: CompactWarningItem[] = [];

    workflowItems.forEach((w) => {
      if (!w || w.status === 'rejected') return;
      if (!matchesThisStudent(w.studentId, w.nationalId, w.studentName)) return;
      if (w.details?.isFormalNoticeLetter) return;

      const isStudyWarn =
        w.category === 'study_deficit_warning' ||
        (w.category !== 'unexcused_absence_warning' &&
          ((w.title && (w.title.includes('مطالعه') || w.title.includes('کسری'))) ||
            (w.description && w.description.includes('ساعت مطالعه'))));

      const isAttWarn =
        !isStudyWarn &&
        (w.category === 'unexcused_absence_warning' ||
          (w.title && w.title.includes('اخطار') && (w.title.includes('غیبت') || w.title.includes('حضور'))));

      if (isAttWarn) {
        const warnDate =
          normalizeShamsiDateStr(w.details?.date || w.details?.issuedDateShamsi || '') ||
          resolveCreatedDateShamsi(w.createdAt);
        const progRef = String(w.details?.programId || w.details?.programTitle || '').trim();
        const dedupKey = warnDate && progRef ? `sess_${progRef}_${warnDate}` : `wf_${w.id}`;
        if (seenAttSessionKeys.has(dedupKey)) return;
        seenAttSessionKeys.add(dedupKey);
        if (w.details?.programTitle && warnDate) {
          seenAttSessionKeys.add(`sess_${String(w.details.programTitle).trim()}_${warnDate}`);
        }
        attendanceWarnings.push({
          id: w.id,
          dateShamsi: warnDate,
          title: w.title,
          description: w.details?.reason || w.description || '',
          courseOrPeriodTitle: w.details?.programTitle || 'کلاس درسی',
          status: w.status,
          issuerName: w.approvedByName || w.createdByName,
        });
      } else if (isStudyWarn) {
        const linkedPeriodId = w.periodId || w.details?.periodId;
        const periodObj = linkedPeriodId ? periodById.get(linkedPeriodId) : undefined;
        const warnDate =
          normalizeShamsiDateStr(periodObj?.endDate || periodObj?.startDate || '') ||
          resolveCreatedDateShamsi(w.createdAt);
        const studyKey = linkedPeriodId ? `study_${linkedPeriodId}` : `wf_${w.id}`;
        if (seenStudyKeys.has(studyKey)) return;
        seenStudyKeys.add(studyKey);
        studyWarnings.push({
          id: w.id,
          dateShamsi: warnDate,
          title: w.title,
          description: w.description || '',
          courseOrPeriodTitle: w.periodTitle || w.details?.periodTitle || periodObj?.title || 'دوره مطالعاتی',
          status: w.status,
          issuerName: w.approvedByName || w.createdByName,
        });
      }
    });

    const activeProgramsMap = new Map<string, Program>();
    programs.forEach((p) => {
      if (isProgramActiveAndValid(p)) {
        activeProgramsMap.set(String(p.id), p);
      }
    });

    const consolidatedLogs = consolidateAttendanceLogs(attendanceLogs);
    const rules = resolveAttendanceRules(attendanceSettings);

    consolidatedLogs.forEach((rec) => {
      if (!rec || rec.isCancelled || !Array.isArray(rec.students)) return;
      const prog = activeProgramsMap.get(String(rec.programId));
      if (!prog) return;
      const recDateNorm = normalizeShamsiDateStr(rec.date);
      if (isDateOfficialHoliday(recDateNorm, prog.grade || rec.grade, academicHolidays)) return;

      rec.students.forEach((stItem) => {
        if (!stItem?.hasEducationalWarning) return;
        if (!matchesThisStudent(stItem.studentId, stItem.nationalId, stItem.studentName)) return;

        const byIdKey = `sess_${rec.programId}_${recDateNorm}`;
        const byTitleKey = `sess_${String(rec.programTitle || '').trim()}_${recDateNorm}`;
        if (seenAttSessionKeys.has(byIdKey) || seenAttSessionKeys.has(byTitleKey)) return;
        seenAttSessionKeys.add(byIdKey);

        attendanceWarnings.push({
          id: `att_log_${rec.id}_${student.id}`,
          dateShamsi: recDateNorm,
          title: `اخطار آموزشی جلسه ${rec.programTitle || prog.title}`,
          description: stItem.note || 'ثبت اخطار آموزشی در لیست حضور و غیاب کلاس',
          courseOrPeriodTitle: rec.programTitle || prog.title || 'کلاس درسی',
          status: 'approved',
          issuerName: stItem.warningRegisteredBy || rec.recordedByName,
        });
      });
    });

    attendanceWarnings.sort((a, b) => compareShamsi(b.dateShamsi, a.dateShamsi));
    studyWarnings.sort((a, b) => compareShamsi(b.dateShamsi, a.dateShamsi));

    // 2. Enrolled main courses absences & held sessions count
    const combinedEnrollments = [...(enrollments || []), ...(courseEnrollments || [])];
    const enrolledMainPrograms = programs
      .filter((p) => {
        if (!isProgramActiveAndValid(p)) return false;
        if (p.type && p.type !== 'اصلی') return false;
        return isStudentEnrolledInProgram(p, student, combinedEnrollments, candidateIds);
      })
      .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'fa'));

    const mainCourseStats: MainCourseAbsenceRow[] = enrolledMainPrograms.map((prog) => {
      const progIdStr = String(prog.id);
      const progTitleNorm = normalizePersianText(prog.title);

      let heldSessions = 0;
      let absences = 0;
      let excused = 0;
      let lates = 0;

      consolidatedLogs.forEach((log) => {
        if (!log || log.isCancelled) return;
        const matchProg =
          String(log.programId || '') === progIdStr ||
          (!log.programId && progTitleNorm && normalizePersianText(log.programTitle) === progTitleNorm);
        if (!matchProg) return;

        const normDate = normalizeShamsiDateStr(log.date);
        if (isDateOfficialHoliday(normDate, prog.grade || log.grade, academicHolidays)) return;

        heldSessions++;

        if (!Array.isArray(log.students)) return;
        const stRec = log.students.find((item) =>
          matchesThisStudent(item.studentId, item.nationalId, item.studentName)
        );
        if (!stRec) return;

        const classified = classifyAttendanceRecord(stRec, rules);
        if (classified.effectiveStatus === 'absent') absences++;
        else if (classified.effectiveStatus === 'excused') excused++;
        else if (classified.effectiveStatus === 'late') lates++;
      });

      return {
        programId: progIdStr,
        title: prog.title,
        teacher: prog.teacher,
        heldSessions,
        absences,
        excused,
        lates,
      };
    });

    // 3. Discussion partners (prefer personal ownerStudentId selections per main class)
    const studentById = new Map<string, Student>();
    allStudents.forEach((s) => {
      if (s?.id) studentById.set(String(s.id), s);
    });

    const partnerMap = new Map<string, CompactPartnerItem>();
    const notDiscussingTitles: string[] = [];

    const addPartner = (key: string, name: string, isExternal: boolean, courseTitle?: string) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      const existing = partnerMap.get(key);
      if (existing) {
        if (courseTitle && !existing.courseTitles.includes(courseTitle)) {
          existing.courseTitles.push(courseTitle);
        }
      } else {
        partnerMap.set(key, {
          key,
          name: cleanName,
          isExternal,
          courseTitles: courseTitle ? [courseTitle] : [],
        });
      }
    };

    const usedGroupIds = new Set<string>();
    const isRelevantGroup = (g: DiscussionGroup): boolean => {
      if (!g || (g as any).isDeleted === true) return false;
      const ownerLower = g.ownerStudentId
        ? toEnglishDigits(String(g.ownerStudentId)).trim().toLowerCase()
        : '';
      if (ownerLower && candidateIdsLower.has(ownerLower)) return true;
      if (Array.isArray(g.memberStudentIds)) {
        return g.memberStudentIds.some((id) =>
          candidateIdsLower.has(toEnglishDigits(String(id || '')).trim().toLowerCase())
        );
      }
      return false;
    };

    const relevantGroups = discussionGroups.filter(isRelevantGroup);

    const processGroup = (g: DiscussionGroup, courseTitle?: string) => {
      if (g.discussionStatus === 'not_discussing') {
        if (courseTitle && !notDiscussingTitles.includes(courseTitle)) {
          notDiscussingTitles.push(courseTitle);
        }
        return;
      }

      if (Array.isArray(g.memberStudentIds)) {
        g.memberStudentIds.forEach((pidRaw) => {
          const pid = String(pidRaw || '').trim();
          if (!pid) return;
          if (candidateIdsLower.has(toEnglishDigits(pid).toLowerCase())) return;
          const peer = studentById.get(pid);
          if (!peer) return;
          addPartner(`st_${peer.id}`, formatStudentDisplayName(peer, 'طلبه'), false, courseTitle);
        });
      }

      if (Array.isArray(g.externalMembers)) {
        g.externalMembers.forEach((ext) => {
          const cleanExt = String(ext || '').trim();
          if (!cleanExt) return;
          addPartner(`ext_${normalizePersianText(cleanExt)}`, cleanExt, true, courseTitle);
        });
      }
    };

    enrolledMainPrograms.forEach((prog) => {
      const matching = relevantGroups.filter((g) => groupMatchesProgram(g, prog));
      if (matching.length === 0) return;
      const personal = matching
        .filter((g) => g.ownerStudentId && candidateIdsLower.has(toEnglishDigits(String(g.ownerStudentId)).trim().toLowerCase()))
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      const legacy = matching
        .filter((g) => !g.ownerStudentId)
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      const chosen = personal[0] || legacy[0];
      if (chosen) {
        usedGroupIds.add(chosen.id);
        processGroup(chosen, prog.title);
      }
    });

    // Also include any remaining discussion groups not tied to a specific enrolled main course
    relevantGroups.forEach((g) => {
      if (usedGroupIds.has(g.id)) return;
      const label = g.programTitle || g.subject || g.title || undefined;
      processGroup(g, label);
    });

    const partners = Array.from(partnerMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'fa')
    );

    return {
      attendanceWarnings,
      studyWarnings,
      mainCourseStats,
      partners,
      notDiscussingTitles,
    };
  }, [
    student,
    workflowItems,
    attendanceLogs,
    attendanceSettings,
    academicHolidays,
    studyPeriods,
    discussionGroups,
    courseEnrollments,
    allStudents,
    programs,
    enrollments,
  ]);

  const activeWarningsList =
    openSection === 'attendance_warnings'
      ? overview.attendanceWarnings
      : openSection === 'study_warnings'
        ? overview.studyWarnings
        : [];

  return (
    <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-2xl space-y-3.5">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-2 h-4 bg-rose-600 rounded-full" />
          <h4 className="text-xs sm:text-sm font-black text-slate-800">خلاصه وضعیت آموزشی و مباحثه</h4>
        </div>
        <span className="text-[10px] font-bold text-slate-400">از ابتدای سال تا کنون</span>
      </div>

      {loading ? (
        <div className="py-5 flex items-center justify-center gap-2 text-xs font-bold text-slate-400">
          <Loader2 size={15} className="animate-spin text-indigo-500" />
          <span>در حال محاسبه آمار...</span>
        </div>
      ) : loadError ? (
        <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-bold">
          {loadError}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Row 1: Compact clickable Warning KPIs */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() =>
                setOpenSection((prev) =>
                  prev === 'attendance_warnings' ? 'none' : 'attendance_warnings'
                )
              }
              className={cn(
                'flex items-center justify-between px-3 py-2.5 rounded-xl border text-right transition-all cursor-pointer',
                overview.attendanceWarnings.length > 0
                  ? openSection === 'attendance_warnings'
                    ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                    : 'bg-rose-50 hover:bg-rose-100/80 text-rose-900 border-rose-200'
                  : openSection === 'attendance_warnings'
                    ? 'bg-slate-800 text-white border-slate-900'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              )}
              title="کلیک برای مشاهده جزئیات اخطارهای غیبت"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertOctagon
                  size={16}
                  className={cn(
                    'shrink-0',
                    openSection === 'attendance_warnings'
                      ? 'text-white'
                      : overview.attendanceWarnings.length > 0
                        ? 'text-rose-600'
                        : 'text-slate-400'
                  )}
                />
                <div className="min-w-0">
                  <div className="text-[10.5px] font-bold truncate opacity-90">اخطار غیبت</div>
                  <div className="text-sm font-black font-mono leading-tight">
                    {overview.attendanceWarnings.length.toLocaleString('fa-IR')}{' '}
                    <span className="text-[10px] font-vazir font-bold opacity-80">مورد</span>
                  </div>
                </div>
              </div>
              {openSection === 'attendance_warnings' ? (
                <ChevronUp size={14} className="shrink-0 opacity-85" />
              ) : (
                <ChevronDown size={14} className="shrink-0 opacity-60" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenSection((prev) =>
                  prev === 'study_warnings' ? 'none' : 'study_warnings'
                )
              }
              className={cn(
                'flex items-center justify-between px-3 py-2.5 rounded-xl border text-right transition-all cursor-pointer',
                overview.studyWarnings.length > 0
                  ? openSection === 'study_warnings'
                    ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                    : 'bg-amber-50 hover:bg-amber-100/80 text-amber-900 border-amber-200'
                  : openSection === 'study_warnings'
                    ? 'bg-slate-800 text-white border-slate-900'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
              )}
              title="کلیک برای مشاهده جزئیات اخطارهای مطالعه"
            >
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen
                  size={16}
                  className={cn(
                    'shrink-0',
                    openSection === 'study_warnings'
                      ? 'text-white'
                      : overview.studyWarnings.length > 0
                        ? 'text-amber-600'
                        : 'text-slate-400'
                  )}
                />
                <div className="min-w-0">
                  <div className="text-[10.5px] font-bold truncate opacity-90">اخطار مطالعه</div>
                  <div className="text-sm font-black font-mono leading-tight">
                    {overview.studyWarnings.length.toLocaleString('fa-IR')}{' '}
                    <span className="text-[10px] font-vazir font-bold opacity-80">مورد</span>
                  </div>
                </div>
              </div>
              {openSection === 'study_warnings' ? (
                <ChevronUp size={14} className="shrink-0 opacity-85" />
              ) : (
                <ChevronDown size={14} className="shrink-0 opacity-60" />
              )}
            </button>
          </div>

          {/* Expandable inline warnings list on click */}
          <AnimatePresence initial={false}>
            {openSection !== 'none' && (
              <motion.div
                key={openSection}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.16 }}
                className="overflow-hidden"
              >
                <div
                  className={cn(
                    'rounded-xl border p-2.5 space-y-1.5 max-h-40 overflow-y-auto text-[11px]',
                    openSection === 'attendance_warnings'
                      ? 'bg-rose-50/70 border-rose-200'
                      : 'bg-amber-50/70 border-amber-200'
                  )}
                >
                  {activeWarningsList.length === 0 ? (
                    <div className="flex items-center justify-center gap-1.5 py-2 text-emerald-700 font-bold">
                      <CheckCircle2 size={14} />
                      <span>
                        {openSection === 'attendance_warnings'
                          ? 'هیچ اخطار غیبتی ثبت نشده است.'
                          : 'هیچ اخطار مطالعه‌ای ثبت نشده است.'}
                      </span>
                    </div>
                  ) : (
                    activeWarningsList.map((w) => (
                      <div
                        key={w.id}
                        className="bg-white/95 rounded-lg border border-slate-200/80 px-2.5 py-1.5 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-black text-slate-800 truncate">{w.courseOrPeriodTitle}</div>
                          {w.description && (
                            <div className="text-[10px] text-slate-600 leading-4">{w.description}</div>
                          )}
                        </div>
                        <div className="shrink-0 text-left space-y-0.5">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                            {w.dateShamsi}
                          </span>
                          {w.status === 'pending' && (
                            <div className="text-[9px] font-bold text-amber-700">در انتظار تایید</div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Row 2: Main Courses Absences vs Held Sessions */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
              <span className="flex items-center gap-1.5">
                <CalendarX2 size={13} className="text-indigo-600" />
                <span>غیبت دروس اصلی</span>
              </span>
              <span className="text-[10px] text-slate-400">تعداد غیبت / جلسات برگزارشده</span>
            </div>

            {overview.mainCourseStats.length === 0 ? (
              <div className="px-3 py-2 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-[11px] text-slate-400 text-center">
                درس اصلی فعالی برای این طلبه ثبت نشده است.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden bg-slate-50/50">
                {overview.mainCourseStats.map((row) => (
                  <div
                    key={row.programId}
                    className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] hover:bg-white transition-colors"
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-bold text-slate-800">{row.title}</span>
                      {row.teacher && (
                        <span className="text-[10px] text-slate-400 mr-1.5">({row.teacher})</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 font-bold tabular-nums">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-md text-[10.5px] font-mono',
                          row.absences > 0
                            ? 'bg-rose-100 text-rose-800 border border-rose-200/80'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                        )}
                        title={
                          row.excused > 0 || row.lates > 0
                            ? `موجه: ${row.excused} | تاخیر: ${row.lates}`
                            : undefined
                        }
                      >
                        {row.absences.toLocaleString('fa-IR')} غیبت
                      </span>
                      <span className="text-[10.5px] text-slate-500 font-mono">
                        از {row.heldSessions.toLocaleString('fa-IR')} جلسه
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Row 3: Discussion Partners */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
              <Users size={13} className="text-purple-600" />
              <span>اعضای هم‌بحثی</span>
            </div>

            {overview.partners.length === 0 ? (
              <div className="px-3 py-1.5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-[11px] text-slate-400">
                {overview.notDiscussingTitles.length > 0
                  ? `عدم مباحثه ثبت‌شده (${overview.notDiscussingTitles.join('، ')})`
                  : 'هم‌بحثی‌ای برای این طلبه ثبت نشده است.'}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {overview.partners.map((partner) => (
                  <span
                    key={partner.key}
                    title={
                      partner.courseTitles.length > 0
                        ? `درس: ${partner.courseTitles.join('، ')}`
                        : undefined
                    }
                    className={cn(
                      'inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-bold',
                      partner.isExternal
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-purple-50 text-purple-900 border-purple-200'
                    )}
                  >
                    <span>{partner.name}</span>
                    {partner.isExternal && (
                      <span className="text-[9px] font-medium opacity-75">(خارجی)</span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
