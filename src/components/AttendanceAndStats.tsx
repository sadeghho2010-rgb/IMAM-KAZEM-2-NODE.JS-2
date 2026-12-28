import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  CheckSquare, 
  Calendar as CalendarIcon, 
  Clock, 
  Users, 
  UserCheck, 
  AlertCircle, 
  CheckCircle2, 
  XCircle, 
  Clock3, 
  FileText, 
  Save, 
  BookOpen, 
  ChevronRight, 
  ChevronLeft, 
  GraduationCap, 
  ShieldAlert, 
  Sparkles,
  Info,
  RotateCcw,
  DoorOpen,
  UserX,
  SlidersHorizontal,
  HelpCircle,
  AlertTriangle,
  FileCheck2,
  Search,
  Filter,
  Download,
  CalendarDays,
  X,
  Check,
  Award,
  FileSpreadsheet,
  Printer,
  CalendarCheck,
  AlertOctagon,
  UserPlus,
  UserCheck2,
  Edit3,
  User,
  LayoutGrid,
  Layers,
  Building2,
  Copy,
  Phone,
  PhoneCall,
  BarChart3,
  PieChart,
  TrendingUp,
  Lock,
  Loader2,
  Settings,
  Rows3,
  ArrowUpLeft,
  ArrowDownAZ
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { cn, getProgramDays, getProgramRoomForDay, matchesGradeFilter, formatStudentDisplayName, compareStudentsByLastName } from '../lib/utils';
import { localDb } from '../lib/localDb';
import { emitSaveConfirmation } from '../lib/saveFeedback';
import { useAuth } from '../context/AuthContext';
import { ShamsiDatePicker } from './ShamsiDatePicker';
import { StudentAvatar } from './common/StudentAvatar';
import { 
  getTodayShamsi, 
  getShamsiDayOfWeekName, 
  parseShamsiDate, 
  formatShamsiDate,
  shamsiToDate,
  dateToShamsi,
  normalizeShamsiDateStr,
  compareShamsi,
  toEnglishDigits,
  getConsolidatedSessionLog
} from '../lib/jalali';
import {
  resolveAttendanceRules,
  classifyAttendanceRecord,
  computeLateConvertedAbsences
} from '../lib/attendanceRules';
import { motion, AnimatePresence } from 'motion/react';
import { 
  AttendanceStatus, 
  AttendanceSessionLog, 
  StudentAttendanceDetail, 
  AttendanceSettings, 
  WorkflowItem,
  AcademicHolidayItem,
  AcademicHolidayType,
  AcademicCalendarPeriod,
  Teacher,
  Program,
  StudentRequest
} from '../types';

const DEFAULT_CANCELLATION_TYPES: string[] = [
  'تعطیلی رسمی',
  'تعطیلی مناسبتی',
  'تعطیلی تبلیغی',
  'امتحانات و ارزیابی',
  'تعطیلی اضطراری / برودت هوا',
  'تعطیلی حوزوی',
  'کسالت استاد',
  'هماهنگی آموزش',
  'سایر موارد'
];
import { StudentSelfReportingModal } from './attendance/StudentSelfReportingModal';
import { useIsAdminMobile } from './admin/mobile/AdminMobileContext';
import {
  MobileSectionHeader,
  MobileHorizontalTabs,
  MobileTabOption,
} from './admin/mobile/MobileModulePrimitives';

export type AttendanceRecord = AttendanceSessionLog;
export type StudentAttendanceItem = StudentAttendanceDetail;

interface AttendanceAndStatsProps {
  initialStudentId?: string;
  initialSubTab?: 'record' | 'report' | 'class_status' | 'representatives_list' | 'leave_requests';
}

export default function AttendanceAndStats({ initialStudentId, initialSubTab }: AttendanceAndStatsProps = {}) {
  const { currentUser } = useAuth();
  const isAdminMobile = useIsAdminMobile();

  const [activeTab, setActiveTab] = useState<'record' | 'report' | 'class_status' | 'representatives_list' | 'leave_requests'>(() => {
    if (initialSubTab === 'report') {
      return 'report';
    }
    if (currentUser?.role === 'class_representative' || currentUser?.roleTitle?.includes('نماینده') || (currentUser as any)?.managedClassId) {
      return 'record';
    }
    if (currentUser?.level === 3 || currentUser?.role === 'student') {
      return 'report';
    }
    return initialSubTab || 'class_status';
  });

  // Leave Requests state for Attendance tab
  const [leaveRequestsList, setLeaveRequestsList] = useState<StudentRequest[]>([]);
  const [leaveTabSearchQuery, setLeaveTabSearchQuery] = useState<string>('');
  const [leaveTabStatusFilter, setLeaveTabStatusFilter] = useState<string>('all');

  // Class Status Overview filters
  const [classStatusGradeFilter, setClassStatusGradeFilter] = useState<string>('all');
  const [classStatusSearchQuery, setClassStatusSearchQuery] = useState<string>('');
  const [classStatusCategoryTab, setClassStatusCategoryTab] = useState<'all' | 'academic' | 'counseling'>('all');
  const [classStatusColorFilter, setClassStatusColorFilter] = useState<'all' | 'pending' | 'recorded' | 'substitute' | 'cancelled'>('all');
  const [attendanceMethodFilter, setAttendanceMethodFilter] = useState<'all' | 'representative' | 'self_reporting'>('all');
  const [rosterRecordMethodFilter, setRosterRecordMethodFilter] = useState<'all' | 'representative' | 'self_reporting'>('all');
  const [isStudentSelfReportingOpen, setIsStudentSelfReportingOpen] = useState<boolean>(false);
  const [isQuickAttendanceOpen, setIsQuickAttendanceOpen] = useState<boolean>(false);
  const [isCompactView, setIsCompactView] = useState<boolean>(() => {
    const saved = localStorage.getItem('attendance_compact_view_v2');
    return saved === null ? true : saved === 'true';
  });
  const [classStatusSortBy, setClassStatusSortBy] = useState<'alpha' | 'time'>(() => {
    const saved = localStorage.getItem('attendance_sort_by_v1');
    return saved === 'time' ? 'time' : 'alpha';
  });
  const [copiedRepKey, setCopiedRepKey] = useState<string | null>(null);
  const [copiedTeacherKey, setCopiedTeacherKey] = useState<string | null>(null);

  // Quick Class Status Card Change Modal
  const [quickStatusModal, setQuickStatusModal] = useState<{ prog: any; initialMode?: string } | null>(null);
  const [quickCancelReason, setQuickCancelReason] = useState<string>('تعطیلی با هماهنگی آموزش');
  const [quickCancelType, setQuickCancelType] = useState<string>('تعطیلی رسمی');
  const [quickCancelIsPaid, setQuickCancelIsPaid] = useState<boolean>(false);
  const [quickSubTeacherName, setQuickSubTeacherName] = useState<string>('');
  const [quickSubNotes, setQuickSubNotes] = useState<string>('');
  const [quickIsSubmitting, setQuickIsSubmitting] = useState(false);

  // Representatives tab state
  const [repSearchQuery, setRepSearchQuery] = useState<string>('');
  const [repNotesMap, setRepNotesMap] = useState<Record<string, string>>({});
  const [users, setUsers] = useState<any[]>([]);

  // Data states
  const [programs, setPrograms] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceSessionLog[]>([]);
  const [workflowItems, setWorkflowItems] = useState<WorkflowItem[]>([]);
  const [academicHolidays, setAcademicHolidays] = useState<AcademicHolidayItem[]>([]);
  const [academicHolidayTypes, setAcademicHolidayTypes] = useState<AcademicHolidayType[]>([]);
  const [academicPeriods, setAcademicPeriods] = useState<AcademicCalendarPeriod[]>([]);

  const cancellationTypeOptions = useMemo(() => {
    const names = new Set<string>(DEFAULT_CANCELLATION_TYPES);
    academicHolidayTypes.forEach(t => {
      if (t?.name?.trim()) names.add(t.name.trim());
    });
    return Array.from(names);
  }, [academicHolidayTypes]);
  const [settings, setSettings] = useState<AttendanceSettings>({
    id: 'default_attendance_settings',
    representativeEditWindowDays: 7,
    unspecifiedCountAs: 'unspecified',
    unexcusedWarningThreshold: 3,
    minLateMinutes: 4,
    maxLateAsAbsenceMinutes: 15,
    latesPerAbsence: 3
  });
  const attendanceRules = useMemo(() => resolveAttendanceRules(settings), [settings]);
  const [isLoading, setIsLoading] = useState(true);

  // Active selections for Record tab
  const [selectedDate, setSelectedDate] = useState<string>(getTodayShamsi());
  const [selectedProgramId, setSelectedProgramId] = useState<string>('');

  useEffect(() => {
    if (!quickStatusModal?.prog) return;
    const prog = quickStatusModal.prog;
    const normDate = normalizeShamsiDateStr(selectedDate);
    const existingLog = getConsolidatedSessionLog(attendanceRecords || [], prog.id, normDate, prog.title);
    if (existingLog?.isCancelled) {
      setQuickCancelType(existingLog.cancellationType || 'تعطیلی رسمی');
      setQuickCancelReason(existingLog.cancellationReason || 'تعطیلی با هماهنگی آموزش');
      setQuickCancelIsPaid(Boolean(existingLog.isPaidCancellation));
      return;
    }
    const matchedHol = (academicHolidays || []).find(h => {
      const hStart = normalizeShamsiDateStr(h.startDate || '');
      const hEnd = normalizeShamsiDateStr(h.endDate || h.startDate || '');
      if (!hStart || normDate < hStart || normDate > hEnd) return false;
      if (!h.grades || h.grades.length === 0 || h.grades.includes('all')) return true;
      if (!prog?.grade) return true;
      return h.grades.some(g => g === 'all' || g === prog.grade || prog.grade.includes(g) || g.includes(prog.grade));
    });
    if (matchedHol) {
      setQuickCancelType(matchedHol.typeName || 'تعطیلی رسمی');
      setQuickCancelReason(`تعطیلی تقویم آموزشی: ${matchedHol.title}`);
      setQuickCancelIsPaid(Boolean(matchedHol.isPaidHoliday));
      return;
    }
    setQuickCancelType('تعطیلی رسمی');
    setQuickCancelReason('تعطیلی با هماهنگی آموزش');
    setQuickCancelIsPaid(false);
  }, [quickStatusModal]);
  
  // Current session edit state
  const [isCancelled, setIsCancelled] = useState(false);
  const [cancellationReason, setCancellationReason] = useState('');
  const [cancellationType, setCancellationType] = useState<string>('تعطیلی رسمی');
  const [isPaidCancellation, setIsPaidCancellation] = useState<boolean>(false);
  const [hasSubstituteTeacher, setHasSubstituteTeacher] = useState(false);
  const [substituteTeacherId, setSubstituteTeacherId] = useState<string | undefined>(undefined);
  const [substituteTeacherName, setSubstituteTeacherName] = useState<string>('');
  const [substituteTeacherNotes, setSubstituteTeacherNotes] = useState<string>('');
  const [isSubstituteModalOpen, setIsSubstituteModalOpen] = useState(false);
  const [substituteTeacherSearch, setSubstituteTeacherSearch] = useState('');
  const [manualSubstituteName, setManualSubstituteName] = useState('');
  const [manualSubstituteNotes, setManualSubstituteNotes] = useState('');
  const [selectedTeacherFromList, setSelectedTeacherFromList] = useState<Teacher | null>(null);

  const [sessionNotes, setSessionNotes] = useState('');
  const [studentsAttendance, setStudentsAttendance] = useState<Record<string, AttendanceStatus>>({});
  const [studentNotes, setStudentNotes] = useState<Record<string, string>>({});
  const [studentLateMinutes, setStudentLateMinutes] = useState<Record<string, number>>({});
  const [studentWarnings, setStudentWarnings] = useState<Record<string, boolean>>({});
  const [studentExcused, setStudentExcused] = useState<Record<string, { isExcused: boolean; reason: string }>>({});
  const [isSavedRecently, setIsSavedRecently] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [educationBypassLock, setEducationBypassLock] = useState(false);

  // Modals & Settings
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [justifyingStudent, setJustifyingStudent] = useState<{ studentId: string; studentName: string } | null>(null);
  const [justificationReasonInput, setJustificationReasonInput] = useState('');

  // Educational Warning Modal state
  const [issuingWarningStudent, setIssuingWarningStudent] = useState<{
    student: any;
    absentCount: number;
    programTitle?: string;
  } | null>(null);
  const [warningReasonInput, setWarningReasonInput] = useState('');
  const [isIssuingWarning, setIsIssuingWarning] = useState(false);

  // Report filters
  const [reportGradeFilter, setReportGradeFilter] = useState<string>('all');
  const [reportProgramFilter, setReportProgramFilter] = useState<string>('all');
  const [reportSearchQuery, setReportSearchQuery] = useState<string>('');
  const [reportStartDate, setReportStartDate] = useState<string>('1403/07/01');
  const [reportEndDate, setReportEndDate] = useState<string>(getTodayShamsi());

  // Track students whose warning button is locked for the current date-range visit.
  // Changing the date range clears this lock so returning to the same range unlocks it again.
  const WARNING_RANGE_LOCK_KEY = 'attendance_warning_range_visit_lock_v1';
  const normalizedReportRangeKey = useMemo(() => {
    const startNorm = normalizeShamsiDateStr(reportStartDate || '');
    const endNorm = normalizeShamsiDateStr(reportEndDate || '');
    return `${startNorm}__${endNorm}`;
  }, [reportStartDate, reportEndDate]);

  const [lockedWarningStudentIds, setLockedWarningStudentIds] = useState<Record<string, boolean>>(() => {
    try {
      const initialKey = `${normalizeShamsiDateStr('1403/07/01')}__${normalizeShamsiDateStr(getTodayShamsi())}`;
      const raw = sessionStorage.getItem(WARNING_RANGE_LOCK_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (parsed && parsed.rangeKey === initialKey && Array.isArray(parsed.studentIds)) {
        const map: Record<string, boolean> = {};
        parsed.studentIds.forEach((sid: string) => {
          if (sid) map[String(sid)] = true;
        });
        return map;
      }
    } catch (storageErr) {
      console.warn('[WARNING_LOCK_READ_ERROR]', storageErr);
    }
    return {};
  });

  const prevReportRangeKeyRef = useRef<string>(normalizedReportRangeKey);
  useEffect(() => {
    if (prevReportRangeKeyRef.current !== normalizedReportRangeKey) {
      prevReportRangeKeyRef.current = normalizedReportRangeKey;
      setLockedWarningStudentIds({});
      try {
        sessionStorage.setItem(
          WARNING_RANGE_LOCK_KEY,
          JSON.stringify({ rangeKey: normalizedReportRangeKey, studentIds: [] })
        );
      } catch (storageErr) {
        console.warn('[WARNING_LOCK_RESET_ERROR]', storageErr);
      }
    }
  }, [normalizedReportRangeKey]);
  const [reportWarningOnlyFilter, setReportWarningOnlyFilter] = useState<boolean>(false);
  const [reportShowAllStudents, setReportShowAllStudents] = useState<boolean>(true); // default true: show all students by default!
  const [reportMethodFilter, setReportMethodFilter] = useState<'all' | 'representative' | 'self_reporting'>('all');
  const [reportSortBy, setReportSortBy] = useState<'absent' | 'class'>('absent');
  const [reportCourseCategory, setReportCourseCategory] = useState<'all' | 'academic' | 'counseling' | 'thursday'>('all');
  const [reportViewMode, setReportViewMode] = useState<'student' | 'class' | 'summary'>('student');
  const [showSummaryCourseBreakdown, setShowSummaryCourseBreakdown] = useState<boolean>(false);
  const [selectedStudentDrilldown, setSelectedStudentDrilldown] = useState<any | null>(null);
  const [editingSessionIdx, setEditingSessionIdx] = useState<number | null>(null);
  const [sessionEditDraft, setSessionEditDraft] = useState<{
    status: AttendanceStatus;
    note: string;
    excuseReason: string;
    lateMinutes: number;
  }>({
    status: 'present',
    note: '',
    excuseReason: '',
    lateMinutes: 10
  });
  const [isSavingSessionEdit, setIsSavingSessionEdit] = useState<boolean>(false);

  // Check roles
  const isSuperAdmin = currentUser?.level === 1 && currentUser?.role === 'super_admin';
  const isEducationManager = 
    currentUser?.role === 'education_manager' || 
    currentUser?.role === 'education_officer' || 
    currentUser?.username?.toUpperCase() === 'SHAH';
  const isGradeSupervisor = 
    !isSuperAdmin &&
    !isEducationManager &&
    (currentUser?.role === 'grade_mentor' || 
    currentUser?.role === 'grade_supervisor' || 
    currentUser?.role?.startsWith('grade_supervisor_') ||
    currentUser?.roleTitle?.includes('استاد پایه') ||
    currentUser?.roleTitle?.includes('مسئول پایه') ||
    ['ISJ', 'HO', 'SOL', 'ASADI'].includes(currentUser?.username?.toUpperCase() || ''));

  // Toast helper
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  // Safe Shamsi date comparison helper (handles / vs -, Persian vs English digits, padding)
  const isSameShamsiDate = (d1?: string, d2?: string): boolean => {
    if (!d1 || !d2) return false;
    if (d1 === d2) return true;
    const n1 = normalizeShamsiDateStr(d1);
    const n2 = normalizeShamsiDateStr(d2);
    if (n1 && n2 && n1 === n2) return true;
    const c1 = toEnglishDigits(d1).replace(/[\/\-]/g, '');
    const c2 = toEnglishDigits(d2).replace(/[\/\-]/g, '');
    return Boolean(c1 && c2 && c1 === c2);
  };

  // Safe Attendance session program matcher (handles ID types, snake_case vs camelCase, and ID prefixes or titles)
  const isAttendanceMatchProgram = (r: any, targetProgId: string, progTitle?: string): boolean => {
    if (!r || (!targetProgId && !progTitle)) return false;
    const p1 = String(r.programId || r.program_id || '').trim();
    const p2 = String(targetProgId || '').trim();
    if (p1 && p2 && (p1 === p2 || p1.toLowerCase() === p2.toLowerCase())) return true;
    if (r.id && typeof r.id === 'string' && p2 && (r.id.startsWith(`${p2}_`) || r.id === p2)) return true;
    if (progTitle && r.programTitle && String(r.programTitle).trim() === String(progTitle).trim()) return true;
    return false;
  };

  // Helper to resolve teacher name for cards and headers
  const getProgramTeacherName = (p: any): string => {
    if (!p) return 'تعیین نشده';
    if (p.teacherName && p.teacherName !== 'مشخص نشده' && p.teacherName.trim()) return p.teacherName.trim();
    if (p.teacher && p.teacher !== 'مشخص نشده' && p.teacher.trim()) {
      const matched = teachers.find(t => String(t.id) === String(p.teacher) || String(t.name).trim() === String(p.teacher).trim());
      if (matched && matched.name) return matched.name;
      return p.teacher.trim();
    }
    return 'تعیین نشده';
  };

  // Helper to resolve class representative name for cards and headers
  const getProgramRepName = (p: any): string => {
    if (!p) return 'تعیین نشده';

    const isValidRepStr = (str: any): boolean => {
      if (!str || typeof str !== 'string') return false;
      const trimmed = str.trim();
      if (!trimmed) return false;
      const invalidValues = ['مشخص نشده', 'تعیین نشده', 'بدون نماینده', 'نامشخص', '-', 'null', 'undefined'];
      return !invalidValues.includes(trimmed);
    };

    // 1. Direct array of names on program
    if (Array.isArray(p.representativeNames)) {
      const validArr = p.representativeNames.filter(isValidRepStr).map((s: string) => s.trim());
      if (validArr.length > 0) return Array.from(new Set(validArr)).join('، ');
    }

    // 2. Direct string fields on program
    if (isValidRepStr(p.customRepresentative)) return p.customRepresentative.trim();
    if (isValidRepStr(p.representativeName)) return p.representativeName.trim();
    if (isValidRepStr(p.classRepresentative)) return p.classRepresentative.trim();
    if (isValidRepStr(p.repName)) return p.repName.trim();

    // 3. Check representativeStudentIds, representativeStudentId, representativeId, representative
    const repIds: string[] = [];
    if (Array.isArray(p.representativeStudentIds)) {
      p.representativeStudentIds.forEach((id: any) => id && repIds.push(String(id).trim()));
    }
    if (p.representativeStudentId) repIds.push(String(p.representativeStudentId).trim());
    if (p.representativeId) repIds.push(String(p.representativeId).trim());
    if (isValidRepStr(p.representative)) {
      repIds.push(String(p.representative).trim());
    }

    if (repIds.length > 0) {
      const matchedNames: string[] = [];
      repIds.forEach(sid => {
        const st = students.find(s => 
          String(s.id) === String(sid) || 
          String(s.studentCode) === String(sid) || 
          String(s.nationalId) === String(sid)
        );
        if (st && st.name) {
          matchedNames.push(st.name);
          return;
        }

        const usr = users.find(u => 
          String(u.id) === String(sid) || 
          String(u.studentId) === String(sid) || 
          String(u.username) === String(sid)
        );
        if (usr && (usr.fullName || usr.name)) {
          matchedNames.push(usr.fullName || usr.name);
          return;
        }

        if (isValidRepStr(sid) && isNaN(Number(sid)) && sid.length > 2 && !sid.startsWith('id_') && !sid.startsWith('user_')) {
          matchedNames.push(sid);
        }
      });

      if (matchedNames.length > 0) {
        return Array.from(new Set(matchedNames)).join('، ');
      }
    }

    // 4. Check users collection where managedClassId === p.id or representativeProgramIds includes p.id
    const userReps = users.filter(u => 
      u.managedClassId === p.id || 
      (Array.isArray(u.representativeProgramIds) && u.representativeProgramIds.includes(p.id)) ||
      (u as any).classId === p.id
    );
    if (userReps.length > 0) {
      const names = userReps.map(u => {
        const st = students.find(s => String(s.id) === String(u.studentId || u.id) || s.nationalId === u.username);
        return st?.name || u.fullName || u.name || u.username;
      }).filter(isValidRepStr);
      if (names.length > 0) {
        return Array.from(new Set(names)).join('، ');
      }
    }

    // 5. Check students collection where managedClassId === p.id or representativeProgramIds includes p.id
    const studentReps = students.filter(s => 
      (s as any).managedClassId === p.id || 
      (Array.isArray((s as any).representativeProgramIds) && (s as any).representativeProgramIds.includes(p.id))
    );
    if (studentReps.length > 0) {
      const names = studentReps.map(s => s.name).filter(isValidRepStr);
      if (names.length > 0) {
        return Array.from(new Set(names)).join('، ');
      }
    }

    // 6. Check users with class_representative role or title matching program grade
    if (p.grade) {
      const gradeReps = users.filter(u => 
        (u.role === 'class_representative' || u.roleTitle?.includes('نماینده') || (u as any).isRepresentative) &&
        (u.grade === p.grade || u.gradeLabel === p.grade)
      );
      if (gradeReps.length > 0) {
        const names = gradeReps.map(u => {
          const st = students.find(s => String(s.id) === String(u.studentId || u.id) || s.nationalId === u.username);
          return st?.name || u.fullName || u.name;
        }).filter(isValidRepStr);
        if (names.length > 0) {
          return Array.from(new Set(names)).join('، ');
        }
      }
    }

    return 'بدون نماینده';
  };

  // Helper to resolve representative display name & mobile phone number for one-click copy
  const getProgramRepInfo = (p: any): { name: string; phone: string } => {
    const fallbackName = getProgramRepName(p);
    if (!p) return { name: fallbackName, phone: '' };

    const pickStudentPhone = (st: any): string => {
      if (!st) return '';
      return String(st.phoneNumber || st.mobile || st.phone || st.fatherMobile || st.fatherPhone || '').trim();
    };
    const pickUserPhone = (usr: any): string => {
      if (!usr) return '';
      return String(usr.phoneNumber || usr.mobile || usr.phone || '').trim();
    };
    const formatStName = (st: any): string => {
      if (!st) return '';
      return formatStudentDisplayName(st) || st.name || '';
    };

    const repIds: string[] = [];
    if (Array.isArray(p.representativeStudentIds)) {
      p.representativeStudentIds.forEach((id: any) => id && repIds.push(String(id).trim()));
    }
    if (p.representativeStudentId) repIds.push(String(p.representativeStudentId).trim());
    if (p.representativeId) repIds.push(String(p.representativeId).trim());
    if (p.representative && typeof p.representative === 'string' && p.representative.trim()) {
      repIds.push(p.representative.trim());
    }

    for (const sid of repIds) {
      const st = students.find(s =>
        String(s.id) === sid ||
        String(s.studentCode) === sid ||
        String(s.nationalId) === sid ||
        String(s.name || '').trim() === sid
      );
      if (st) {
        const linkedUsr = users.find(u => String(u.studentId) === String(st.id) || (st.nationalId && String(u.username) === String(st.nationalId)));
        return {
          name: formatStName(st) || fallbackName,
          phone: pickStudentPhone(st) || pickUserPhone(linkedUsr)
        };
      }
      const usr = users.find(u =>
        String(u.id) === sid ||
        String(u.studentId) === sid ||
        String(u.username) === sid ||
        String(u.fullName || u.name || '').trim() === sid
      );
      if (usr) {
        const linkedSt = students.find(s => String(s.id) === String(usr.studentId) || (usr.username && String(s.nationalId) === String(usr.username)));
        return {
          name: (linkedSt ? formatStName(linkedSt) : (usr.fullName || usr.name)) || fallbackName,
          phone: pickUserPhone(usr) || pickStudentPhone(linkedSt)
        };
      }
    }

    // Check users assigned to this program
    const userRep = users.find(u =>
      u.managedClassId === p.id ||
      (Array.isArray(u.representativeProgramIds) && u.representativeProgramIds.includes(p.id)) ||
      (u as any).classId === p.id
    );
    if (userRep) {
      const st = students.find(s => String(s.id) === String(userRep.studentId || userRep.id) || (userRep.username && s.nationalId === userRep.username));
      return {
        name: (st ? formatStName(st) : (userRep.fullName || userRep.name || userRep.username)) || fallbackName,
        phone: pickStudentPhone(st) || pickUserPhone(userRep)
      };
    }

    // Check students assigned to this program
    const studentRep = students.find(s =>
      (s as any).managedClassId === p.id ||
      (Array.isArray((s as any).representativeProgramIds) && (s as any).representativeProgramIds.includes(p.id))
    );
    if (studentRep) {
      return {
        name: formatStName(studentRep) || fallbackName,
        phone: pickStudentPhone(studentRep)
      };
    }

    // Match by resolved name string against students/users
    if (fallbackName && fallbackName !== 'بدون نماینده' && fallbackName !== 'تعیین نشده') {
      const firstToken = fallbackName.split('،')[0].trim();
      const matchedSt = students.find(s =>
        String(s.name || '').trim() === firstToken ||
        formatStName(s).trim() === firstToken
      );
      if (matchedSt) {
        const linkedUsr = users.find(u => String(u.studentId) === String(matchedSt.id) || (matchedSt.nationalId && String(u.username) === String(matchedSt.nationalId)));
        return {
          name: formatStName(matchedSt) || fallbackName,
          phone: pickStudentPhone(matchedSt) || pickUserPhone(linkedUsr)
        };
      }
      const matchedUsr = users.find(u =>
        String(u.fullName || u.name || '').trim() === firstToken
      );
      if (matchedUsr) {
        return {
          name: fallbackName,
          phone: pickUserPhone(matchedUsr)
        };
      }
    }

    // Grade-level representative fallback
    if (p.grade) {
      const gradeRep = users.find(u =>
        (u.role === 'class_representative' || u.roleTitle?.includes('نماینده') || (u as any).isRepresentative) &&
        (u.grade === p.grade || u.gradeLabel === p.grade)
      );
      if (gradeRep) {
        const st = students.find(s => String(s.id) === String(gradeRep.studentId || gradeRep.id) || (gradeRep.username && s.nationalId === gradeRep.username));
        return {
          name: (st ? formatStName(st) : (gradeRep.fullName || gradeRep.name)) || fallbackName,
          phone: pickStudentPhone(st) || pickUserPhone(gradeRep)
        };
      }
    }

    return { name: fallbackName, phone: '' };
  };

  const handleCopyRepPhone = (prog: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const { name, phone } = getProgramRepInfo(prog);
    if (!phone) {
      showToast(name === 'بدون نماینده' || name === 'تعیین نشده' ? 'نماینده‌ای برای این کلاس ثبت نشده است.' : `شماره همراهی برای «${name}» ثبت نشده است.`);
      return;
    }

    const doCopy = async () => {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(phone);
        } else {
          const ta = document.createElement('textarea');
          ta.value = phone;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        setCopiedRepKey(prog.id);
        setTimeout(() => setCopiedRepKey(prev => (prev === prog.id ? null : prev)), 1800);
        showToast(`شماره همراه ${name} (${phone}) کپی شد.`);
      } catch {
        showToast(`امکان کپی خودکار نبود — شماره: ${phone}`);
      }
    };
    void doCopy();
  };

  const getProgramTeacherInfo = (p: any): { name: string; phone: string } => {
    const name = getProgramTeacherName(p);
    if (!p) return { name, phone: '' };

    const stripTitles = (val: string) =>
      String(val || '')
        .replace(/حجت\s*الاسلام\s*(و\s*المسلمین)?/g, '')
        .replace(/آیت\s*الله/g, '')
        .replace(/استاد|آقای|شیخ|دکتر|حاج/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const pickPhone = (obj: any): string => {
      if (!obj) return '';
      return String(obj.phoneNumber || obj.mobile || obj.phone || obj.homePhone || '').trim();
    };

    const directPhone = pickPhone({
      phoneNumber: p.teacherPhone || p.teacherMobile || p.teacherPhoneNumber
    });
    if (directPhone) return { name, phone: directPhone };

    const targetId = p.teacherId || p.teacher_id || p.teacher;
    const normName = stripTitles(name);

    const matchedTeacher = teachers.find((t: any) => {
      if (targetId && (String(t.id) === String(targetId) || String(t.teacherCode) === String(targetId))) {
        return true;
      }
      const tFull = String(t.fullName || t.name || `${t.firstName || ''} ${t.lastName || ''}`).trim();
      if (tFull && name && tFull === name) return true;
      const normT = stripTitles(tFull);
      if (normT && normName && (normT === normName || (normName.length >= 4 && (normT.includes(normName) || normName.includes(normT))))) {
        return true;
      }
      return false;
    });

    if (matchedTeacher) {
      const ph = pickPhone(matchedTeacher);
      if (ph) return { name, phone: ph };
    }

    const matchedUser = users.find((u: any) => {
      if (targetId && String(u.id) === String(targetId)) return true;
      const uFull = String(u.fullName || u.name || '').trim();
      if (uFull && name && uFull === name) return true;
      const normU = stripTitles(uFull);
      return Boolean(normU && normName && normU === normName);
    });

    if (matchedUser) {
      const ph = pickPhone(matchedUser);
      if (ph) return { name, phone: ph };
    }

    return { name, phone: '' };
  };

  const getProgramTimeLabel = (p: any): string => {
    if (!p) return '';
    const toFa = (v: string) => v.replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    const cleanTime = (t: any) => {
      if (!t) return '';
      return String(t).trim().replace(/\s+/g, ' ');
    };
    const start = cleanTime(p.startTime || p.timeStart);
    const end = cleanTime(p.endTime || p.timeEnd);
    if (start && end) return toFa(`${start} – ${end}`);
    if (start) return toFa(start);
    const rawTime = cleanTime(p.time || p.timeSlot || p.scheduleTime);
    if (rawTime) return toFa(rawTime.replace(/\s*(تا|-)\s*/g, ' – '));
    return '';
  };

  const handleCopyTeacherPhone = (prog: any, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const { name, phone } = getProgramTeacherInfo(prog);
    if (!phone) {
      showToast(`شماره همراهی برای مدرس «${name}» ثبت نشده است.`);
      return;
    }

    const doCopy = async () => {
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(phone);
        } else {
          const ta = document.createElement('textarea');
          ta.value = phone;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        setCopiedTeacherKey(prog.id);
        setTimeout(() => setCopiedTeacherKey(prev => (prev === prog.id ? null : prev)), 1800);
        showToast(`شماره مدرس ${name} (${phone}) کپی شد.`);
      } catch {
        showToast(`امکان کپی خودکار نبود — شماره: ${phone}`);
      }
    };
    void doCopy();
  };

  const initialLoadDoneRef = React.useRef(false);

  // Load all initial data from localDb
  const loadData = async (isInitial = false) => {
    if (isInitial && !initialLoadDoneRef.current) {
      setIsLoading(true);
    }
    try {
      const [progs, studs, teaList, enrolls, atts, settList, hols, holTypes, periods, userList, notesList, reqList, wfList] = await Promise.all([
        localDb.getDocs('programs'),
        localDb.getDocs('students'),
        localDb.getDocs<Teacher>('teachers'),
        localDb.getDocs('enrollments'),
        localDb.getDocs<AttendanceSessionLog>('attendance'),
        localDb.getDocs<AttendanceSettings>('attendance_settings'),
        localDb.getDocs<AcademicHolidayItem>('academic_holidays'),
        localDb.getDocs<AcademicHolidayType>('academic_holiday_types'),
        localDb.getDocs<AcademicCalendarPeriod>('academic_calendar_periods'),
        localDb.getDocs('users'),
        localDb.getDocs('representative_notes'),
        localDb.getDocs<StudentRequest>('student_requests'),
        localDb.getDocs<WorkflowItem>('workflow_items')
      ]);

      const activeStudents = (studs || []).filter((s: any) => s.status !== 'deleted' && !s.isDeleted && !s.deletedAt);

      // Clean up and purge any orphan attendance records belonging to test classes previously deleted from the system
      const validProgramIds = new Set((progs || []).map((p: any) => p.id));
      const orphanAttendance = (atts || []).filter((r: any) => r.programId && !validProgramIds.has(r.programId));
      if (orphanAttendance.length > 0) {
        orphanAttendance.forEach((orphan: any) => {
          localDb.deleteDoc('attendance', orphan.id).catch(err => {
            console.warn('[STORAGE_FAILURE] Deleting orphan attendance record from deleted test class:', err);
          });
        });
      }
      const cleanAtts = (atts || []).filter((r: any) => !r.programId || validProgramIds.has(r.programId));

      const isDeepEqual = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);

      setPrograms(prev => isDeepEqual(prev, progs || []) ? prev : (progs || []));
      setStudents(prev => isDeepEqual(prev, activeStudents) ? prev : activeStudents);
      setTeachers(prev => isDeepEqual(prev, teaList || []) ? prev : (teaList || []));
      setEnrollments(prev => isDeepEqual(prev, enrolls || []) ? prev : (enrolls || []));
      setAttendanceRecords(prev => isDeepEqual(prev, cleanAtts) ? prev : cleanAtts);
      setAcademicHolidays(prev => isDeepEqual(prev, hols || []) ? prev : (hols || []));
      setAcademicHolidayTypes(prev => isDeepEqual(prev, holTypes || []) ? prev : (holTypes || []));
      setAcademicPeriods(prev => isDeepEqual(prev, periods || []) ? prev : (periods || []));
      setUsers(prev => isDeepEqual(prev, userList || []) ? prev : (userList || []));
      setWorkflowItems(prev => isDeepEqual(prev, wfList || []) ? prev : (wfList || []));

      if (Array.isArray(reqList)) {
        const leaves = reqList.filter(r => r.isLeaveRequest || r.category === 'درخواست مرخصی');
        setLeaveRequestsList(prev => isDeepEqual(prev, leaves) ? prev : leaves);
      }

      const notesMap: Record<string, string> = {};
      if (Array.isArray(notesList)) {
        notesList.forEach((n: any) => {
          if (n.repId) notesMap[n.repId] = n.noteText || n.note || '';
        });
      }
      setRepNotesMap(prev => isDeepEqual(prev, notesMap) ? prev : notesMap);

      if (settList && settList.length > 0) {
        const mergedSettings: AttendanceSettings = {
          minLateMinutes: 4,
          maxLateAsAbsenceMinutes: 15,
          latesPerAbsence: 3,
          ...settList[0]
        };
        setSettings(prev => isDeepEqual(prev, mergedSettings) ? prev : mergedSettings);
      }
    } catch (e) {
      console.error('Error loading attendance data:', e);
    } finally {
      initialLoadDoneRef.current = true;
      setIsLoading(false);
    }
  };

  useEffect(() => {
    localDb.syncCollectionFromCloud('student_requests', true)
      .catch(() => {})
      .finally(() => {
        loadData(true);
      });
    const unsub = localDb.subscribe(() => {
      loadData(false);
    });

    const handleDataEvent = async () => {
      try {
        await Promise.all([
          localDb.syncCollectionFromCloud('attendance', true),
          localDb.syncCollectionFromCloud('workflow_items', true),
          localDb.syncCollectionFromCloud('student_requests', true)
        ]);
      } catch (e) {
        console.warn('[STORAGE_FAILURE] Cloud sync in AttendanceAndStats failed:', e);
      }
      await loadData(false);
    };

    window.addEventListener('app_data_change', handleDataEvent);
    window.addEventListener('attendance_updated', handleDataEvent);
    window.addEventListener('workflow_items_updated', handleDataEvent);
    window.addEventListener('student_requests_updated', handleDataEvent);
    window.addEventListener('collection_change_attendance', handleDataEvent);
    window.addEventListener('collection_change_workflow_items', handleDataEvent);
    window.addEventListener('collection_change_student_requests', handleDataEvent);

    const isStudentOrRepLevel = Boolean(
      currentUser &&
      currentUser.role !== 'teacher' &&
      Number(currentUser.level) !== 1 &&
      Number(currentUser.level) !== 2 &&
      (Number(currentUser.level) === 3 || currentUser.role === 'student' || currentUser.role === 'class_representative')
    );

    // Fast sync polling (every 3 seconds) only for Education Manager / Admin / Teachers; Level 3 relies on SSE events
    const fastSyncTimer = isStudentOrRepLevel
      ? null
      : setInterval(async () => {
          try {
            await Promise.all([
              localDb.syncCollectionFromCloud('attendance', true),
              localDb.syncCollectionFromCloud('workflow_items', true),
              localDb.syncCollectionFromCloud('student_requests', false)
            ]);
            await loadData(false);
          } catch (e) {
            console.warn('[STORAGE_FAILURE] Fast sync polling error in AttendanceAndStats:', e);
          }
        }, 3000);

    return () => {
      unsub();
      window.removeEventListener('app_data_change', handleDataEvent);
      window.removeEventListener('attendance_updated', handleDataEvent);
      window.removeEventListener('workflow_items_updated', handleDataEvent);
      window.removeEventListener('student_requests_updated', handleDataEvent);
      window.removeEventListener('collection_change_attendance', handleDataEvent);
      window.removeEventListener('collection_change_workflow_items', handleDataEvent);
      window.removeEventListener('collection_change_student_requests', handleDataEvent);
      if (fastSyncTimer) clearInterval(fastSyncTimer);
    };
  }, []);

  // Force fresh cloud sync whenever switching directly into the Leave Requests tab in AttendanceAndStats
  useEffect(() => {
    if (activeTab === 'leave_requests') {
      localDb.syncCollectionFromCloud('student_requests', true)
        .then(() => loadData(false))
        .catch(() => {});
    }
  }, [activeTab]);

  // Save Settings
  const handleSaveSettings = async (newSettings: AttendanceSettings) => {
    setSettings(newSettings);
    await localDb.setDoc('attendance_settings', newSettings);
    showToast('تنظیمات حضور و غیاب با موفقیت ذخیره شد.');
    setIsSettingsOpen(false);
  };

  // Check which programs the current user is a representative of (immediate recognition)
  const representativePrograms = useMemo(() => {
    if (!currentUser) return [];
    
    // Only active programs are considered (inactive classes are excluded from daily workflow)
    const activeProgs = programs.filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted');

    // Admins or Education Managers or Grade Supervisors have broader access
    if (isSuperAdmin || isEducationManager || isGradeSupervisor) {
      if (isGradeSupervisor && currentUser.gradeLabel) {
        return activeProgs.filter(p => !p.grade || p.grade === currentUser.gradeLabel || p.grade === 'همه پایه‌ها');
      }
      return activeProgs;
    }

    // 0. Direct Link via managedClassId or representativeProgramIds
    if ((currentUser as any).managedClassId) {
      const direct = activeProgs.filter(p => p.id === (currentUser as any).managedClassId);
      if (direct.length > 0) return direct;
    }
    if (Array.isArray((currentUser as any).representativeProgramIds) && (currentUser as any).representativeProgramIds.length > 0) {
      const directList = activeProgs.filter(p => (currentUser as any).representativeProgramIds.includes(p.id));
      if (directList.length > 0) return directList;
    }

    const cleanStr = (raw?: string) => {
      if (!raw) return '';
      return raw
        .replace(/\(.*?\)/g, '')
        .replace(/^(طلبه|دانش‌پژوه|سید|آقای|استاد|حجت\s*الاسلام)\s+/gi, '')
        .trim()
        .toLowerCase();
    };

    const currentUserName = (currentUser.name || '').trim().toLowerCase();
    const currentStudentName = (currentUser.studentName || '').trim().toLowerCase();
    const currentCleanName = cleanStr(currentUser.name || currentUser.fullName || currentUser.studentName || '');
    const currentStudentId = currentUser.studentId || currentUser.linkedStudentId || '';
    const currentUserId = currentUser.id || '';
    const currentUsername = (currentUser.username || '').trim().toLowerCase();

    // Match student from students list
    const matchedStudent = students.find(s => {
      if (currentStudentId && s.id === currentStudentId) return true;
      if (currentUserId && s.id === currentUserId) return true;
      if (s.nationalId && (s.nationalId.toLowerCase() === currentUsername || s.nationalId.toLowerCase() === currentStudentId.toLowerCase())) return true;
      if (s.studentCode && (s.studentCode.toLowerCase() === currentUsername || s.studentCode.toLowerCase() === currentStudentId.toLowerCase())) return true;
      const sClean = cleanStr(s.name);
      if (sClean && currentCleanName && (sClean === currentCleanName || sClean.includes(currentCleanName) || currentCleanName.includes(sClean))) return true;
      return false;
    });

    const candidateIds = [
      currentStudentId,
      currentUserId,
      matchedStudent?.id,
      matchedStudent?.studentCode,
      matchedStudent?.nationalId,
      (currentUser as any).uid
    ].filter(Boolean) as string[];

    const candidateNames = [
      currentUserName,
      currentStudentName,
      currentCleanName,
      cleanStr(matchedStudent?.name),
      matchedStudent?.name?.trim().toLowerCase()
    ].filter(Boolean) as string[];

    const managedClassId = (currentUser as any)?.managedClassId;
    const repProgramIds = Array.isArray((currentUser as any)?.representativeProgramIds) 
      ? (currentUser as any).representativeProgramIds 
      : [];

    const matchedProgs = activeProgs.filter(p => {
      // 1. Direct ID match in representativeStudentIds (PRIMARY & AUTHORITATIVE)
      if (Array.isArray(p.representativeStudentIds) && p.representativeStudentIds.length > 0) {
        return p.representativeStudentIds.some(id => candidateIds.includes(String(id)));
      }
      // 2. Name match in representativeNames ONLY if representativeStudentIds is not set
      if (Array.isArray(p.representativeNames) && p.representativeNames.length > 0) {
        const hasNameMatch = p.representativeNames.some((repName: string) => {
          const clean = cleanStr(repName).replace(/\(.*?\)/g, '').trim();
          return candidateNames.some(c => c && clean === c);
        });
        if (hasNameMatch) return true;
      }
      // 3. Custom representative string match
      if (p.customRepresentative) {
        const clean = cleanStr(p.customRepresentative).replace(/\(.*?\)/g, '').trim();
        if (candidateNames.some(c => c && clean === c)) {
          return true;
        }
      }
      return false;
    });

    return matchedProgs;
  }, [currentUser, programs, students]);

  // Determine if the user is an active class representative vs ordinary student
  const isRepresentative = !isSuperAdmin && !isEducationManager && !isGradeSupervisor && representativePrograms.length > 0;

  const isOrdinaryStudent = !isSuperAdmin && !isEducationManager && !isGradeSupervisor && !isRepresentative;

  // Self-reporting programs for student (whether ordinary student or class representative participating in a self-reporting class)
  const studentSelfReportingPrograms = useMemo(() => {
    const isAnyStudent = (currentUser?.role === 'student' || currentUser?.level === 3 || currentUser?.role === 'class_representative' || isOrdinaryStudent);
    if (!isAnyStudent && !currentUser) return [];
    
    const loggedSid = currentUser?.studentId || currentUser?.linkedStudentId || currentUser?.id;
    const loggedUsername = currentUser?.username;
    const stObj = students.find(s => 
      String(s.id) === String(loggedSid) || 
      (loggedUsername && (s.nationalId === loggedUsername || s.studentCode === loggedUsername))
    );
    const studentGrade = stObj?.grade || currentUser?.gradeLabel || '';

    const isMatchingGrade = (pGrade?: string, sGrade?: string) => {
      if (!pGrade || pGrade === 'همه پایه‌ها' || pGrade === 'همه') return true;
      if (!sGrade) return true;
      const pNorm = String(pGrade).replace(/[0-9]/g, d => String.fromCharCode(d.charCodeAt(0) + 1728)).trim();
      const sNorm = String(sGrade).replace(/[0-9]/g, d => String.fromCharCode(d.charCodeAt(0) + 1728)).trim();
      if (pNorm === sNorm) return true;
      const digitsP = pNorm.match(/\d+/)?.[0];
      const digitsS = sNorm.match(/\d+/)?.[0];
      if (digitsP && digitsS && digitsP === digitsS) return true;
      return false;
    };
    
    return programs.filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted').filter(p => {
      if (p.attendanceType !== 'self_reporting') return false;

      const inEnroll = enrollments.some(e => String(e.programId) === String(p.id) && (
        String(e.studentId) === String(loggedSid) ||
        String(e.studentId) === String(loggedUsername)
      ));
      if (inEnroll) return true;

      const inArray = Array.isArray(p.studentIds) && (
        p.studentIds.includes(String(loggedSid)) ||
        p.studentIds.includes(String(loggedUsername))
      );
      if (inArray) return true;

      const hasExplicitList = Boolean((p as any).hasExplicitEnrollment) || (Array.isArray(p.studentIds) && p.studentIds.length > 0);
      if (!hasExplicitList || isMatchingGrade(p.grade, studentGrade)) {
        return isMatchingGrade(p.grade, studentGrade);
      }

      return false;
    });
  }, [isOrdinaryStudent, currentUser, programs, enrollments, students]);

  const canManageSettings = isSuperAdmin || isEducationManager || (isGradeSupervisor && settings.allowGradeProfessorSettingsEdit);
  const isSettingsReadOnly = isGradeSupervisor && !settings.allowGradeProfessorSettingsEdit;
  const isAttendanceReadOnlyForGradeSupervisor = isGradeSupervisor && !settings.allowGradeProfessorAttendanceEdit;

  // Enforce default tab access once on user role resolution
  const hasEnforcedInitialTabRef = React.useRef(false);
  const hasScrolledToInitialStudentRef = React.useRef(false);
  const lastAppliedReportStudentIdRef = React.useRef<string>('');

  useEffect(() => {
    if (!initialSubTab) return;
    if (initialSubTab === 'report') {
      setActiveTab('report');
      hasEnforcedInitialTabRef.current = true;
    } else if (!isOrdinaryStudent && !(isRepresentative && initialSubTab === 'class_status')) {
      setActiveTab(initialSubTab);
      hasEnforcedInitialTabRef.current = true;
    }
  }, [initialSubTab, isOrdinaryStudent, isRepresentative]);

  useEffect(() => {
    if (initialSubTab !== 'report' || !initialStudentId || students.length === 0) return;
    if (lastAppliedReportStudentIdRef.current === String(initialStudentId)) return;
    const targetStudent = students.find(s => String(s.id) === String(initialStudentId));
    if (targetStudent) {
      lastAppliedReportStudentIdRef.current = String(initialStudentId);
      setActiveTab('report');
      setReportShowAllStudents(true);
      setReportGradeFilter('all');
      setReportSearchQuery(targetStudent.name || '');
    }
  }, [initialSubTab, initialStudentId, students]);

  useEffect(() => {
    if (hasEnforcedInitialTabRef.current) return;
    if (initialSubTab === 'report') {
      hasEnforcedInitialTabRef.current = true;
      return;
    }
    if (isRepresentative) {
      if (activeTab === 'class_status') {
        setActiveTab('record');
        hasEnforcedInitialTabRef.current = true;
      }
    } else if (isOrdinaryStudent) {
      if (activeTab !== 'report' && activeTab !== 'leave_requests') {
        setActiveTab('report');
        hasEnforcedInitialTabRef.current = true;
      }
    }
  }, [isOrdinaryStudent, isRepresentative, initialSubTab]);

  // Continuously ensure ordinary students cannot stay on record tab
  useEffect(() => {
    if (isOrdinaryStudent && activeTab === 'record') {
      setActiveTab('report');
    }
  }, [isOrdinaryStudent, activeTab]);

  // Set default selected program strictly constrained to represented classes for class representatives or self-reporting for students
  useEffect(() => {
    if (isRepresentative) {
      if (representativePrograms.length > 0) {
        if (!selectedProgramId || !representativePrograms.some(p => p.id === selectedProgramId)) {
          setSelectedProgramId(representativePrograms[0].id);
        }
      } else {
        setSelectedProgramId('');
      }
      return;
    }

    if (isOrdinaryStudent) {
      if (studentSelfReportingPrograms.length > 0) {
        if (!selectedProgramId || !studentSelfReportingPrograms.some(p => p.id === selectedProgramId)) {
          setSelectedProgramId(studentSelfReportingPrograms[0].id);
        }
      } else if (!selectedProgramId && programs.length > 0) {
        setSelectedProgramId(programs[0].id);
      }
      return;
    }

    if (initialStudentId && programs.length > 0 && !hasScrolledToInitialStudentRef.current) {
      hasScrolledToInitialStudentRef.current = true;
      const progWithStudent = programs.find(p => {
        const inEnroll = enrollments.some(e => e.programId === p.id && String(e.studentId) === String(initialStudentId));
        const inArray = Array.isArray(p.studentIds) && p.studentIds.includes(initialStudentId);
        return inEnroll || inArray;
      });
      if (progWithStudent) {
        setSelectedProgramId(progWithStudent.id);
        if (activeTab === 'record') {
          setTimeout(() => {
            const el = document.getElementById(`attendance-student-${initialStudentId}`);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }, 500);
        }
        return;
      }
    }

    const activeProgs = programs.filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted');
    if (!selectedProgramId && activeProgs.length > 0) {
      setSelectedProgramId(activeProgs[0].id);
    }
  }, [isRepresentative, isOrdinaryStudent, representativePrograms, studentSelfReportingPrograms, programs, selectedProgramId, initialStudentId, activeTab]);

  // Get active selected program - strictly limited to represented classes for representatives
  const currentProgram = useMemo(() => {
    if (isRepresentative) {
      return representativePrograms.find(p => p.id === selectedProgramId) || null;
    }
    const activeProgs = programs.filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted');
    return activeProgs.find(p => p.id === selectedProgramId) || null;
  }, [programs, representativePrograms, selectedProgramId, isRepresentative]);

  // Get students enrolled in current program - ensures ALL members of the class are visible to the representative, BUT ordinary students ONLY see themselves
  const enrolledStudents = useMemo(() => {
    if (!selectedProgramId) return [];

    const activeStudents = students.filter(s => s.status !== 'deleted' && !s.isDeleted && !s.deletedAt);

    // If ordinary student, strictly return ONLY that logged-in student (cannot see other students or other classes)
    if (isOrdinaryStudent) {
      const loggedSid = currentUser?.studentId || currentUser?.linkedStudentId || currentUser?.id;
      const loggedUsername = currentUser?.username;
      
      const selfStudent = activeStudents.find(s => 
        String(s.id) === String(loggedSid) || 
        s.nationalId === loggedUsername || 
        s.studentCode === loggedUsername ||
        s.name === currentUser?.fullName ||
        s.name === currentUser?.name
      ) || {
        id: loggedSid || 'self-student',
        name: currentUser?.fullName || currentUser?.name || 'طلبه محترم',
        nationalId: loggedUsername || '',
        grade: currentProgram?.grade || 'عمومی'
      };

      return [selfStudent];
    }

    if (isRepresentative && !representativePrograms.some(p => p.id === selectedProgramId)) {
      return [];
    }

    const studentIdSet = new Set<string>();

    enrollments.forEach(e => {
      const pId = String(e.programId || e.program_id || '').trim();
      if (pId === String(selectedProgramId).trim()) {
        const sid = String(e.studentId || e.student_id || '').trim();
        if (sid) studentIdSet.add(sid);
      }
    });

    if (currentProgram && Array.isArray(currentProgram.studentIds)) {
      currentProgram.studentIds.forEach((sid: any) => {
        if (sid) studentIdSet.add(String(sid).trim());
      });
    }

    // Also include representative themselves if assigned in representativeStudentIds
    if (currentProgram && Array.isArray(currentProgram.representativeStudentIds)) {
      currentProgram.representativeStudentIds.forEach((sid: any) => {
        if (sid) studentIdSet.add(String(sid).trim());
      });
    }

    const matchedStudentsMap = new Map<string, any>();

    activeStudents.forEach(s => {
      const sId = String(s.id || '').trim();
      const sCode = String(s.studentCode || '').trim();
      const sNat = String(s.nationalId || s.nationalCode || '').trim();

      let isMatch = studentIdSet.has(sId) || (sCode && studentIdSet.has(sCode)) || (sNat && studentIdSet.has(sNat));
      if (!isMatch) {
        const sIdLower = sId.toLowerCase();
        for (const targetId of studentIdSet) {
          const tLower = targetId.toLowerCase();
          if (tLower === sIdLower || (sCode && tLower === sCode.toLowerCase()) || (sNat && tLower === sNat.toLowerCase())) {
            isMatch = true;
            break;
          }
        }
      }

      if (isMatch) {
        matchedStudentsMap.set(sId || sCode || sNat, s);
      }
    });

    let result = Array.from(matchedStudentsMap.values());

    // Only fallback to grade matching IF NO explicit enrollments or studentIds exist for this class
    const hasExplicitEnrollment = enrollments.some(e => String(e.programId || e.program_id) === String(selectedProgramId)) ||
      (currentProgram && Array.isArray(currentProgram.studentIds) && currentProgram.studentIds.length > 0) ||
      Boolean((currentProgram as any)?.hasExplicitEnrollment);

    if (!hasExplicitEnrollment && result.length === 0 && currentProgram?.grade && currentProgram.grade !== 'همه پایه‌ها') {
      result = activeStudents.filter(s => String(s.grade || '').trim() === String(currentProgram.grade).trim());
    }

    return result.sort((a, b) => compareStudentsByLastName(a, b));
  }, [selectedProgramId, enrollments, currentProgram, students, isRepresentative, isOrdinaryStudent, representativePrograms, currentUser]);

  // Current Attendance Session Log for selected course & date
  const currentSessionRecord = useMemo(() => {
    return getConsolidatedSessionLog(attendanceRecords, selectedProgramId, selectedDate, currentProgram?.title);
  }, [attendanceRecords, selectedProgramId, selectedDate, currentProgram]);

  // Filter enrolled students by recording method in roster (شیوه ثبت: همه / نماینده / خوداظهاری)
  const filteredRosterStudents = useMemo(() => {
    return enrolledStudents.filter(student => {
      if (rosterRecordMethodFilter === 'all') return true;
      const sessionDetail = currentSessionRecord?.students?.find(s => 
        String(s.studentId) === String(student.id) || (s.nationalId && s.nationalId === student.nationalId)
      );
      const isSelfReported = sessionDetail?.recordedMethod === 'self_reporting' || (
        currentProgram?.attendanceType === 'self_reporting' && Boolean(studentsAttendance[student.id] && studentsAttendance[student.id] !== 'unspecified')
      );

      if (rosterRecordMethodFilter === 'self_reporting') return isSelfReported;
      if (rosterRecordMethodFilter === 'representative') return !isSelfReported && Boolean(studentsAttendance[student.id] && studentsAttendance[student.id] !== 'unspecified');
      return true;
    });
  }, [enrolledStudents, rosterRecordMethodFilter, currentSessionRecord, currentProgram, studentsAttendance]);

  // Current Day of Week Name for selected date
  const dayOfWeekName = useMemo(() => {
    return getShamsiDayOfWeekName(selectedDate);
  }, [selectedDate]);

  // Helper to verify if holiday item applies to specific grade
  const isHolidayApplicableToGrade = (h: AcademicHolidayItem, progGrade?: string) => {
    if (!h.grades || h.grades.length === 0 || h.grades.includes('all')) return true;
    if (!progGrade) return true;
    return h.grades.some(g => g === 'all' || g === progGrade || progGrade.includes(g) || g.includes(progGrade));
  };

  // Check if selected date is an official school holiday according to Academic Calendar
  const currentHoliday = useMemo(() => {
    if (!selectedDate || academicHolidays.length === 0) return null;
    const progGrade = currentProgram?.grade;
    return academicHolidays.find(h => {
      const isDateMatch = (h.startDate && h.endDate) 
        ? (selectedDate >= h.startDate && selectedDate <= h.endDate) 
        : (h.startDate === selectedDate);
      if (!isDateMatch) return false;
      return isHolidayApplicableToGrade(h, progGrade);
    }) || null;
  }, [selectedDate, academicHolidays, currentProgram]);

  // Helper to check holiday for any given Shamsi date string and optional grade
  const getHolidayForDate = (dateStr: string, progGrade?: string) => {
    if (!dateStr || academicHolidays.length === 0) return null;
    return academicHolidays.find(h => {
      const isDateMatch = (h.startDate && h.endDate) 
        ? (dateStr >= h.startDate && dateStr <= h.endDate) 
        : (h.startDate === dateStr);
      if (!isDateMatch) return false;
      return isHolidayApplicableToGrade(h, progGrade);
    }) || null;
  };

  // Check if today is a scheduled day of week for current program
  const isScheduledDayForProgram = useMemo(() => {
    if (!currentProgram) return true;
    const progDays = getProgramDays(currentProgram);
    if (progDays && progDays.length > 0) {
      const norm = (s: string) => s.replace(/[\u200c\s]/g, '').trim().toLowerCase();
      const tNorm = norm(dayOfWeekName);
      return progDays.some(d => {
        const dNorm = norm(d);
        return dNorm === tNorm;
      });
    }
    const normDay = dayOfWeekName.replace(/[\u200c\s]/g, '').trim().toLowerCase();
    return normDay !== 'جمعه' && normDay !== 'پنجشنبه';
  }, [currentProgram, dayOfWeekName]);

  // Recent / Upcoming Class Sessions based on school schedule and calendar
  const recentProgramSessions = useMemo(() => {
    if (!currentProgram) return [];
    const sessions: Array<{
      date: string;
      dayOfWeek: string;
      isHoliday: boolean;
      holidayTitle?: string;
      record?: AttendanceSessionLog;
      status: 'recorded' | 'cancelled' | 'holiday' | 'pending';
      summary?: string;
    }> = [];

    try {
      const today = getTodayShamsi();
      const todayObj = shamsiToDate(today);

      for (let offset = -14; offset <= 3; offset++) {
        const d = new Date(todayObj);
        d.setDate(d.getDate() + offset);
        const dateStr = dateToShamsi(d);
        const dayName = getShamsiDayOfWeekName(dateStr);

        const isClassDay = Array.isArray(currentProgram.daysOfWeek) && currentProgram.daysOfWeek.length > 0
          ? currentProgram.daysOfWeek.includes(dayName as any)
          : (dayName !== 'جمعه' && dayName !== 'پنج‌شنبه');

        if (isClassDay) {
          const hol = getHolidayForDate(dateStr);
          const rec = attendanceRecords.find(r => r.programId === currentProgram.id && r.date === dateStr);

          let status: 'recorded' | 'cancelled' | 'holiday' | 'pending' = 'pending';
          let summary = '';

          if (rec) {
            if (rec.isCancelled) {
              status = 'cancelled';
              summary = rec.cancellationReason || 'عدم تشکیل کلاس';
            } else {
              status = 'recorded';
              const pCount = rec.students?.filter(s => s.status === 'present').length || 0;
              const aCount = rec.students?.filter(s => s.status === 'absent').length || 0;
              summary = `${pCount} حاضر، ${aCount} غایب` + (rec.hasSubstituteTeacher ? ` (استاد جایگزین: ${rec.substituteTeacherName || 'دارد'})` : '');
            }
          } else if (hol) {
            status = 'holiday';
            summary = `تعطیلی تقویم: ${hol.title}`;
          } else {
            status = 'pending';
            summary = 'در انتظار ثبت';
          }

          sessions.push({
            date: dateStr,
            dayOfWeek: dayName,
            isHoliday: !!hol,
            holidayTitle: hol?.title,
            record: rec,
            status,
            summary
          });
        }
      }
    } catch (err) {
      console.error('Error generating recent sessions:', err);
    }

    return sessions;
  }, [currentProgram, attendanceRecords, academicHolidays]);

  // Calculate if date is locked for representative
  const isDateLockedForRepresentative = useMemo(() => {
    if (isSuperAdmin || isEducationManager || educationBypassLock) return false;
    if (!isRepresentative) return false;

    try {
      const todayDate = shamsiToDate(getTodayShamsi());
      const recordDate = shamsiToDate(selectedDate);
      const diffTime = todayDate.getTime() - recordDate.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      const allowedDays = settings.representativeEditWindowDays || 7;
      return diffDays > allowedDays;
    } catch {
      return false;
    }
  }, [selectedDate, isSuperAdmin, isEducationManager, educationBypassLock, isRepresentative, settings]);

  // Track loaded selection key to prevent background DB updates from wiping unsaved form edits
  const loadedSelectionKeyRef = React.useRef<string>('');

  // Load or initialize attendance record when date or program changes
  useEffect(() => {
    if (!selectedProgramId || !selectedDate) return;

    const selectionKey = `${selectedProgramId}_${selectedDate}`;
    const selectionChanged = loadedSelectionKeyRef.current !== selectionKey;

    if (selectionChanged) {
      loadedSelectionKeyRef.current = selectionKey;

      const existingRecord = attendanceRecords.find(
        r => r.programId === selectedProgramId && r.date === selectedDate
      );

      if (existingRecord) {
        setIsCancelled(existingRecord.isCancelled || false);
        setCancellationReason(existingRecord.cancellationReason || '');
        setCancellationType(existingRecord.cancellationType || 'تعطیلی رسمی');
        setIsPaidCancellation(Boolean(existingRecord.isPaidCancellation));
        setHasSubstituteTeacher(existingRecord.hasSubstituteTeacher || false);
        setSubstituteTeacherId(existingRecord.substituteTeacherId);
        setSubstituteTeacherName(existingRecord.substituteTeacherName || '');
        setSubstituteTeacherNotes(existingRecord.substituteTeacherNotes || '');
        setSessionNotes(existingRecord.notes || '');

        const attMap: Record<string, AttendanceStatus> = {};
        const noteMap: Record<string, string> = {};
        const lateMap: Record<string, number> = {};
        const warnMap: Record<string, boolean> = {};
        const excMap: Record<string, { isExcused: boolean; reason: string }> = {};

        existingRecord.students?.forEach(item => {
          if (item.status) {
            attMap[item.studentId] = item.status;
          }
          if (item.note) noteMap[item.studentId] = item.note;
          if (item.lateMinutes) lateMap[item.studentId] = item.lateMinutes;
          if (item.hasEducationalWarning) warnMap[item.studentId] = true;
          if (item.isExcused) {
            excMap[item.studentId] = { isExcused: true, reason: item.excuseReason || '' };
          }
        });

        // Keep unrecorded students undefined (do NOT default to present)
        setStudentsAttendance(attMap);
        setStudentNotes(noteMap);
        setStudentLateMinutes(lateMap);
        setStudentWarnings(warnMap);
        setStudentExcused(excMap);
      } else {
        setIsCancelled(false);
        setCancellationReason('');
        setCancellationType('تعطیلی رسمی');
        setIsPaidCancellation(false);
        setHasSubstituteTeacher(false);
        setSubstituteTeacherId(undefined);
        setSubstituteTeacherName('');
        setSubstituteTeacherNotes('');
        setSessionNotes('');

        // Fresh session: start empty without pre-selecting present or absent
        setStudentsAttendance({});
        setStudentNotes({});
        setStudentLateMinutes({});
        setStudentWarnings({});
        setStudentExcused({});
      }
      setIsSavedRecently(false);
    }
  }, [selectedProgramId, selectedDate, attendanceRecords]);

  // Bulk actions
  const handleMarkAll = (status: AttendanceStatus) => {
    if (isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor) return;
    const updated: Record<string, AttendanceStatus> = {};
    enrolledStudents.forEach(s => {
      updated[s.id] = status;
    });
    setStudentsAttendance(updated);
  };

  const handleSetStudentStatus = (studentId: string, status: AttendanceStatus) => {
    if (isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor) return;
    const isPureRepresentative = isRepresentative && !isSuperAdmin && !isEducationManager && !isGradeSupervisor;
    setStudentsAttendance(prev => {
      const nextStatus: AttendanceStatus =
        isPureRepresentative && prev[studentId] === status ? 'unspecified' : status;
      if (nextStatus === 'late') {
        setStudentLateMinutes(lmPrev =>
          lmPrev[studentId] ? lmPrev : { ...lmPrev, [studentId]: Math.max(5, attendanceRules.minLateMinutes || 4) }
        );
      }
      return {
        ...prev,
        [studentId]: nextStatus
      };
    });
  };

  // Date Navigation
  const handleShiftDate = (days: number) => {
    try {
      const gDate = shamsiToDate(selectedDate);
      gDate.setDate(gDate.getDate() + days);
      const newShamsi = dateToShamsi(gDate);
      setSelectedDate(newShamsi);
    } catch (e) {
      console.error(e);
    }
  };

  // Save Attendance to Database
  const handleSaveAttendance = async () => {
    if (!currentProgram || !selectedDate) return;
    if (currentHoliday) {
      alert(`تاریخ ${selectedDate} در تقویم آموزشی به عنوان روز تعطیل («${currentHoliday.title}») ثبت شده است و امکان ایجاد یا ثبت حضور و غیاب برای این روز وجود ندارد.`);
      return;
    }
    if (isDateLockedForRepresentative) {
      alert("مهلت ثبت و ویرایش توسط نماینده کلاس به پایان رسیده است.");
      return;
    }
    if (isAttendanceReadOnlyForGradeSupervisor) {
      alert("ثبت و ویرایش حضور و غیاب توسط مسئول محترم آموزش برای اساتید پایه غیرفعال شده است (حالت فقط مشاهده).");
      return;
    }

    const isAuthorizedManager = isSuperAdmin || isEducationManager || isGradeSupervisor;
    const isProgramRep = isRepresentative && representativePrograms.some(p => String(p.id) === String(currentProgram.id));
    if (!isAuthorizedManager && !isProgramRep) {
      alert("شما دسترسی ثبت یا ویرایش حضور و غیاب برای این کلاس را ندارید. فقط نماینده منتخب همین درس یا مسئولین آموزش مجاز به ثبت هستند.");
      return;
    }

    setIsSaving(true);

    try {
      const normDate = normalizeShamsiDateStr(selectedDate);
      const cleanDate = toEnglishDigits(normDate).replace(/[\/\-]/g, '-');
      const targetCleanDigits = toEnglishDigits(normDate).replace(/[\/\-]/g, '');
      const recordId = `${currentProgram.id}_${cleanDate}`;
      const nowIso = new Date().toISOString();

      const existingSessionForSave = getConsolidatedSessionLog(attendanceRecords || [], currentProgram.id, normDate, currentProgram.title);
      const tablighStudentKeys = new Set<string>();
      (leaveRequestsList || []).forEach(req => {
        if (!req?.isLeaveRequest || !req?.leaveDetails?.selectedClasses) return;
        const matched = req.leaveDetails.selectedClasses.some(cls =>
          cls.status === 'tabligh' &&
          String(cls.programId) === String(currentProgram.id) &&
          toEnglishDigits(normalizeShamsiDateStr(cls.dateShamsi || '')).replace(/[\/\-]/g, '') === targetCleanDigits
        );
        if (matched) {
          if (req.studentId) tablighStudentKeys.add(String(req.studentId).trim());
          if (req.nationalCode) tablighStudentKeys.add(toEnglishDigits(String(req.nationalCode)).trim());
        }
      });

      const studentItems: StudentAttendanceDetail[] = enrolledStudents.map(s => {
        const prevEntry = existingSessionForSave?.students?.find(es =>
          String(es.studentId) === String(s.id) ||
          (s.nationalId && es.nationalId && String(es.nationalId) === String(s.nationalId))
        );
        const isTabligh =
          prevEntry?.isTablighLeave === true ||
          tablighStudentKeys.has(String(s.id).trim()) ||
          (s.nationalId ? tablighStudentKeys.has(toEnglishDigits(String(s.nationalId)).trim()) : false);

        return {
          studentId: s.id,
          studentName: s.name,
          nationalId: s.nationalId || '',
          status: studentsAttendance[s.id] || 'unspecified',
          note: studentNotes[s.id] || (isTabligh ? 'مرخصی تبلیغی (در آمار و غیبت‌ها حضور محاسبه می‌شود)' : ''),
          lateMinutes: studentsAttendance[s.id] === 'late' ? (studentLateMinutes[s.id] || undefined) : undefined,
          isExcused: isTabligh ? false : (studentExcused[s.id]?.isExcused || false),
          excuseReason: isTabligh ? 'مرخصی تبلیغی (در آمار حضور محسوب می‌شود)' : (studentExcused[s.id]?.reason || ''),
          isTablighLeave: isTabligh ? true : undefined,
          hasEducationalWarning: studentWarnings[s.id] || false,
          warningRegisteredBy: studentWarnings[s.id] ? (currentUser?.fullName || currentUser?.name || currentUser?.username) : undefined,
          warningRegisteredAt: studentWarnings[s.id] ? nowIso : undefined,
          recordedAt: nowIso,
          updatedAt: nowIso
        };
      });

      const newRecord: AttendanceSessionLog = {
        id: recordId,
        programId: currentProgram.id,
        programTitle: currentProgram.title,
        grade: currentProgram.grade || '',
        date: selectedDate,
        dayOfWeek: dayOfWeekName,
        isCancelled,
        cancellationReason: isCancelled ? cancellationReason : '',
        cancellationType: isCancelled ? cancellationType : undefined,
        isPaidCancellation: isCancelled ? isPaidCancellation : false,
        hasSubstituteTeacher,
        substituteTeacherId: hasSubstituteTeacher ? substituteTeacherId : undefined,
        substituteTeacherName: hasSubstituteTeacher ? substituteTeacherName : undefined,
        substituteTeacherNotes: hasSubstituteTeacher ? substituteTeacherNotes : undefined,
        notes: sessionNotes,
        recordedByUserId: currentUser?.id,
        recordedByName: currentUser?.fullName || currentUser?.name || currentUser?.username || 'نماینده کلاس',
        recordedAt: nowIso,
        updatedAt: nowIso,
        students: studentItems
      };

      await localDb.setDoc('attendance', recordId, newRecord);

      // Clean up any stale or duplicate logs for this exact class session in local database
      const allDbLogs = await localDb.getDocs<AttendanceSessionLog>('attendance');
      const duplicatesToDelete = allDbLogs.filter(l => {
        if (!l || l.id === recordId) return false;
        const p1 = String(l.programId || (l as any).program_id || '').trim();
        const p2 = String(currentProgram.id || '').trim();
        const isProgMatch = p1 === p2 || (l.id && l.id.startsWith(`${p2}_`)) || (l.programTitle && l.programTitle === currentProgram.title);
        if (!isProgMatch) return false;
        const lClean = toEnglishDigits(normalizeShamsiDateStr(l.date)).replace(/[\/\-]/g, '');
        return lClean === targetCleanDigits;
      });

      for (const dup of duplicatesToDelete) {
        if (dup.id) {
          try {
            await localDb.deleteDoc('attendance', dup.id);
          } catch (e) {}
        }
      }

      // Issue definitive educational warning immediately (no Workflow pending approval needed)
      let warningEmitted = false;
      for (const s of enrolledStudents) {
        if (studentWarnings[s.id]) {
          const issuerName = currentUser?.fullName || currentUser?.name || currentUser?.username || 'مسئول آموزش';
          const deterministicWarnId = `wf-att-warn-${s.id}-${currentProgram.id}-${cleanDate}`;
          const wfItem: WorkflowItem = {
            id: deterministicWarnId,
            type: 'report_notice',
            category: 'unexcused_absence_warning',
            title: `اخطار آموزشی حضور و غیاب: ${s.name}`,
            description: `اخطار آموزشی قطعی برای طلبه ${s.name} (${currentProgram.grade || ''}) در درس ${currentProgram.title} در تاریخ ${selectedDate} صادر و ثبت گردید.`,
            status: 'approved',
            grade: currentProgram.grade || 'عمومی',
            studentId: s.id,
            studentName: s.name,
            nationalId: s.nationalId,
            requiresEducationApproval: false,
            approvedByUserId: currentUser?.id,
            approvedByName: issuerName,
            approvedAt: nowIso,
            createdByUserId: currentUser?.id,
            createdByName: issuerName,
            createdAt: nowIso,
            updatedAt: nowIso,
            details: {
              programId: currentProgram.id,
              programTitle: currentProgram.title,
              date: normDate,
              issuedDateShamsi: normDate,
              reason: studentNotes[s.id] || 'غیبت غیرموجه در کلاس',
              definitive: true
            }
          };
          await localDb.setDoc('workflow_items', wfItem);
          setWorkflowItems(prev => [wfItem, ...prev.filter(w => w.id !== deterministicWarnId)]);
          warningEmitted = true;
        }
      }
      if (warningEmitted) {
        window.dispatchEvent(new CustomEvent('workflow_items_updated'));
      }

      setAttendanceRecords(prev => {
        const filtered = prev.filter(r => {
          if (r.id === recordId) return false;
          const p1 = String(r.programId || (r as any).program_id || '').trim();
          const p2 = String(currentProgram.id || '').trim();
          const isProgMatch = p1 === p2 || (r.id && r.id.startsWith(`${p2}_`)) || (r.programTitle && r.programTitle === currentProgram.title);
          if (!isProgMatch) return true;
          const lClean = toEnglishDigits(normalizeShamsiDateStr(r.date)).replace(/[\/\-]/g, '');
          return lClean !== targetCleanDigits;
        });
        return [newRecord, ...filtered];
      });

      window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'attendance', id: recordId } }));
      window.dispatchEvent(new CustomEvent('attendance_updated', { detail: { logId: recordId, programId: currentProgram.id, date: selectedDate } }));

      setIsSavedRecently(true);
      const saveMsg = isRepresentative
        ? `حضور و غیاب کلاس «${currentProgram.title}» (${selectedDate}) با موفقیت در دیتابیس ثبت نهایی شد.`
        : `حضور و غیاب کلاس «${currentProgram.title}» (${selectedDate}) با موفقیت در سیستم ثبت گردید.`;
      showToast(saveMsg);
      emitSaveConfirmation({
        variant: 'success',
        title: 'ثبت حضور و غیاب با موفقیت انجام شد',
        message: saveMsg,
        subtitle: warningEmitted
          ? 'تغییرات حضور و غیاب و اخطارهای صادره در سرور ذخیره گردید.'
          : 'اطلاعات حضور و غیاب با موفقیت در سرور ذخیره شد.'
      });
    } catch (err) {
      console.error('Error saving attendance:', err);
      emitSaveConfirmation({
        variant: 'error',
        title: 'خطا در ذخیره حضور و غیاب',
        message: 'خطا در ذخیره حضور و غیاب. لطفاً مجدداً تلاش کنید.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Absence Justification handler
  const handleConfirmJustification = () => {
    if (!justifyingStudent) return;
    const sid = justifyingStudent.studentId;
    setStudentExcused(prev => ({
      ...prev,
      [sid]: { isExcused: true, reason: justificationReasonInput }
    }));
    setStudentsAttendance(prev => ({
      ...prev,
      [sid]: 'excused'
    }));
    setJustifyingStudent(null);
    setJustificationReasonInput('');
    showToast(`غیبت طلبه ${formatStudentDisplayName(justifyingStudent.studentName, 'طلبه')} موجه گردید.`);
  };

  // Quick stats for current active session
  const activeSessionStats = useMemo(() => {
    const list = Object.values(studentsAttendance);
    return {
      present: list.filter(s => s === 'present').length,
      absent: list.filter(s => s === 'absent').length,
      late: list.filter(s => s === 'late').length,
      excused: list.filter(s => s === 'excused').length,
      unspecified: list.filter(s => s === 'unspecified').length,
    };
  }, [studentsAttendance]);

  // Quick status handlers for Class Status Cards
  const handleQuickMarkCancelled = async (
    prog: any,
    reason: string,
    cancelType?: string,
    isPaid?: boolean
  ) => {
    setQuickIsSubmitting(true);
    try {
      const recordId = `${prog.id}_${selectedDate.replace(/\//g, '-')}`;
      const existing = attendanceRecords.find(r => r.id === recordId);
      const resolvedType = cancelType?.trim() || 'تعطیلی رسمی';
      const resolvedPaid = Boolean(isPaid);
      const updatedRecord: AttendanceSessionLog = {
        ...(existing || {}),
        id: recordId,
        programId: prog.id,
        programTitle: prog.title,
        grade: prog.grade || '',
        date: selectedDate,
        dayOfWeek: dayOfWeekName,
        isCancelled: true,
        cancellationReason: reason?.trim() || resolvedType || 'عدم تشکیل جلسه با هماهنگی آموزش',
        cancellationType: resolvedType,
        isPaidCancellation: resolvedPaid,
        hasSubstituteTeacher: false,
        substituteTeacherName: undefined,
        substituteTeacherNotes: undefined,
        recordedByUserId: currentUser?.id,
        recordedByName: currentUser?.fullName || currentUser?.name || currentUser?.username || 'مسئول آموزش',
        recordedAt: new Date().toISOString(),
        students: existing?.students || []
      };
      await localDb.setDoc('attendance', updatedRecord);
      setAttendanceRecords(prev => [updatedRecord, ...prev.filter(r => r.id !== recordId)]);
      showToast(`وضعیت کلاس «${prog.title}» به تعطیل (${resolvedType}${resolvedPaid ? ' - با حق‌الزحمه' : ''}) تغییر یافت.`);
      setQuickStatusModal(null);
    } catch (err) {
      console.error(err);
      alert('خطا در تغییر وضعیت کلاس.');
    } finally {
      setQuickIsSubmitting(false);
    }
  };

  const handleQuickMarkAllPresent = async (prog: any) => {
    setQuickIsSubmitting(true);
    try {
      const recordId = `${prog.id}_${selectedDate.replace(/\//g, '-')}`;
      const existing = attendanceRecords.find(r => r.id === recordId);
      
      const pEnrolls = enrollments.filter(e => String(e.programId) === String(prog.id));
      const sidSet = new Set<string>();
      pEnrolls.forEach(e => sidSet.add(String(e.studentId)));
      if (Array.isArray(prog.studentIds)) prog.studentIds.forEach((s: any) => sidSet.add(String(s)));
      
      let targetStuds = students.filter(s => sidSet.has(String(s.id)));
      if (targetStuds.length === 0 && prog.grade) {
        targetStuds = students.filter(s => s.grade === prog.grade);
      }

      const studentItems: StudentAttendanceDetail[] = targetStuds.map(s => ({
        studentId: s.id,
        studentName: s.name,
        nationalId: s.nationalId || '',
        status: 'present',
        note: ''
      }));

      const updatedRecord: AttendanceSessionLog = {
        ...(existing || {}),
        id: recordId,
        programId: prog.id,
        programTitle: prog.title,
        grade: prog.grade || '',
        date: selectedDate,
        dayOfWeek: dayOfWeekName,
        isCancelled: false,
        cancellationReason: '',
        hasSubstituteTeacher: false,
        recordedByUserId: currentUser?.id,
        recordedByName: currentUser?.fullName || currentUser?.name || currentUser?.username || 'مسئول آموزش',
        recordedAt: new Date().toISOString(),
        students: studentItems
      };
      await localDb.setDoc('attendance', updatedRecord);
      setAttendanceRecords(prev => [updatedRecord, ...prev.filter(r => r.id !== recordId)]);
      const allPresentMsg = `حضور تمام طلاب در کلاس «${prog.title}» ثبت شد (سبز).`;
      showToast(allPresentMsg);
      emitSaveConfirmation({
        variant: 'success',
        title: 'ثبت حضور همگانی انجام شد',
        message: allPresentMsg
      });
      setQuickStatusModal(null);
    } catch (err) {
      console.error(err);
      emitSaveConfirmation({
        variant: 'error',
        title: 'خطا در ثبت حضور',
        message: 'خطا در ثبت حضور.'
      });
    } finally {
      setQuickIsSubmitting(false);
    }
  };

  const handleQuickMarkSubstitute = async (prog: any, subName: string, subNotes: string) => {
    if (!subName.trim()) {
      emitSaveConfirmation({
        variant: 'warning',
        title: 'نام استاد جایگزین وارد نشده است',
        message: 'لطفاً نام استاد جایگزین را وارد نمایید.'
      });
      return;
    }
    setQuickIsSubmitting(true);
    try {
      const recordId = `${prog.id}_${selectedDate.replace(/\//g, '-')}`;
      const existing = attendanceRecords.find(r => r.id === recordId);
      const updatedRecord: AttendanceSessionLog = {
        ...(existing || {}),
        id: recordId,
        programId: prog.id,
        programTitle: prog.title,
        grade: prog.grade || '',
        date: selectedDate,
        dayOfWeek: dayOfWeekName,
        isCancelled: false,
        cancellationReason: '',
        hasSubstituteTeacher: true,
        substituteTeacherName: subName.trim(),
        substituteTeacherNotes: subNotes.trim() || undefined,
        recordedByUserId: currentUser?.id,
        recordedByName: currentUser?.fullName || currentUser?.name || currentUser?.username || 'مسئول آموزش',
        recordedAt: new Date().toISOString(),
        students: existing?.students || []
      };
      await localDb.setDoc('attendance', updatedRecord);
      setAttendanceRecords(prev => [updatedRecord, ...prev.filter(r => r.id !== recordId)]);
      const subMsg = `استاد جایگزین برای کلاس «${prog.title}» با موفقیت ثبت شد (آبی).`;
      showToast(subMsg);
      emitSaveConfirmation({
        variant: 'success',
        title: 'ثبت استاد جایگزین انجام شد',
        message: subMsg
      });
      setQuickStatusModal(null);
    } catch (err) {
      console.error(err);
      emitSaveConfirmation({
        variant: 'error',
        title: 'خطا در ثبت استاد جایگزین',
        message: 'خطا در ثبت استاد جایگزین.'
      });
    } finally {
      setQuickIsSubmitting(false);
    }
  };

  const handleQuickResetStatus = async (prog: any) => {
    setQuickIsSubmitting(true);
    try {
      const recordId = `${prog.id}_${selectedDate.replace(/\//g, '-')}`;
      await localDb.deleteDoc('attendance', recordId);
      setAttendanceRecords(prev => prev.filter(r => r.id !== recordId));
      showToast(`وضعیت کلاس «${prog.title}» بازنشانی شد و به حالت ثبت‌نشده (قرمز) برگشت.`);
      setQuickStatusModal(null);
    } catch (err) {
      console.error(err);
      alert('خطا در بازنشانی وضعیت کلاس.');
    } finally {
      setQuickIsSubmitting(false);
    }
  };

  // =========================================================================
  // Report Analytics & Missing Attendance Detection
  // =========================================================================

  // Filtered attendance records for report tab
  const filteredReportRecords = useMemo(() => {
    return attendanceRecords.filter(r => {
      // Safe Delete & Orphan Filter: Exclude records belonging to deleted, inactive, or non-existent classes
      const prog = programs.find(p => p.id === r.programId);
      if (!prog || prog.isDeleted || prog.status === 'inactive' || prog.status === 'deleted') {
        return false;
      }

      if (reportGradeFilter !== 'all' && r.grade !== reportGradeFilter) return false;
      if (reportProgramFilter !== 'all' && r.programId !== reportProgramFilter) return false;
      if (reportStartDate && compareShamsi(normalizeShamsiDateStr(r.date), normalizeShamsiDateStr(reportStartDate)) < 0) return false;
      if (reportEndDate && compareShamsi(normalizeShamsiDateStr(r.date), normalizeShamsiDateStr(reportEndDate)) > 0) return false;

      // Course category filter: academic (دروس اصلی), counseling (دروس مشاوره), thursday (جلسات پنج‌شنبه)
      if (reportCourseCategory !== 'all') {
        const prog = programs.find(p => p.id === r.programId);
        const isCounseling = prog?.isCounseling || prog?.category === 'counseling' || prog?.type === 'counseling' || r.programTitle?.includes('مشاوره') || r.grade?.includes('مشاوره');
        const isThursday = r.dayOfWeek === 'پنج‌شنبه' || r.date?.includes('پنج‌شنبه') || (prog?.daysOfWeek && prog.daysOfWeek.includes('پنج‌شنبه'));

        if (reportCourseCategory === 'counseling' && !isCounseling) return false;
        if (reportCourseCategory === 'thursday' && !isThursday) return false;
        if (reportCourseCategory === 'academic' && (isCounseling || isThursday)) return false;
      }

      return true;
    });
  }, [attendanceRecords, reportGradeFilter, reportProgramFilter, reportStartDate, reportEndDate, reportCourseCategory, programs]);

  // Consolidate report records by programId and date so edits on the same day cleanly merge
  const consolidatedReportRecords = useMemo(() => {
    const consolidatedReportMap = new Map<string, AttendanceSessionLog>();
    filteredReportRecords.forEach(r => {
      const normDate = toEnglishDigits(normalizeShamsiDateStr(r.date)).replace(/[\/\-]/g, '-');
      const key = `${r.programId}_${normDate}`;
      const existing = consolidatedReportMap.get(key);
      if (!existing) {
        consolidatedReportMap.set(key, r);
      } else {
        const prog = programs.find(p => p.id === r.programId);
        const merged = getConsolidatedSessionLog([r, existing], r.programId, r.date, prog?.title);
        if (merged) consolidatedReportMap.set(key, merged);
      }
    });
    return Array.from(consolidatedReportMap.values());
  }, [filteredReportRecords, programs]);

  // Overall Report Metrics
  const overallReportMetrics = useMemo(() => {
    let totalSessions = consolidatedReportRecords.length;
    let heldSessions = 0;
    let cancelledSessions = 0; // Teacher absence / session cancelled
    let officialHolidaySessions = 0; // Educational calendar holidays

    let totalPresents = 0;
    let totalAbsents = 0;
    let totalLates = 0;
    let totalExcused = 0;
    let totalUnspecified = 0;
    let totalWarnings = 0;

    consolidatedReportRecords.forEach(r => {
      const prog = programs.find(p => p.id === r.programId);
      const isCalendarHoliday = Boolean(getHolidayForDate(r.date, prog?.grade));

      if (isCalendarHoliday) {
        officialHolidaySessions++;
      } else if (r.isCancelled) {
        cancelledSessions++;
      } else {
        heldSessions++;
      }

      // Do NOT count student absences or attendance stats on official educational holidays
      if (!r.isCancelled && !isCalendarHoliday && Array.isArray(r.students)) {
        r.students.forEach(s => {
          const classified = classifyAttendanceRecord(s, attendanceRules);
          if (classified.effectiveStatus === 'present') totalPresents++;
          else if (classified.effectiveStatus === 'absent') totalAbsents++;
          else if (classified.effectiveStatus === 'late') totalLates++;
          else if (classified.effectiveStatus === 'excused') totalExcused++;
          else totalUnspecified++;
          if (s.hasEducationalWarning) totalWarnings++;
        });
      }
    });

    return {
      totalSessions,
      heldSessions,
      cancelledSessions,
      officialHolidaySessions,
      totalPresents,
      totalAbsents,
      totalLates,
      totalExcused,
      totalUnspecified,
      totalWarnings
    };
  }, [consolidatedReportRecords, programs, academicHolidays, attendanceRules]);

  // Compute All-Time Absence Educational Warnings per Student (from start of year until now, deduplicated across attendance logs & workflow_items)
  const allTimeAbsenceWarningsByStudent = useMemo(() => {
    const countsByStudent: Record<string, number> = {};
    const seenSessionKeysByStudent: Record<string, Set<string>> = {};

    const studentLookupMap = new Map<string, string>();
    students.forEach(s => {
      if (s.id) studentLookupMap.set(String(s.id).trim(), s.id);
      if (s.nationalId) studentLookupMap.set(String(s.nationalId).trim(), s.id);
      if (s.studentCode) studentLookupMap.set(String(s.studentCode).trim().toUpperCase(), s.id);
    });

    const addWarning = (canonicalId: string, dedupKey?: string) => {
      if (!canonicalId) return;
      if (!seenSessionKeysByStudent[canonicalId]) {
        seenSessionKeysByStudent[canonicalId] = new Set<string>();
      }
      if (dedupKey) {
        if (seenSessionKeysByStudent[canonicalId].has(dedupKey)) return;
        seenSessionKeysByStudent[canonicalId].add(dedupKey);
      }
      countsByStudent[canonicalId] = (countsByStudent[canonicalId] || 0) + 1;
    };

    // 1. All non-rejected attendance educational warnings recorded in workflow_items (from start until now)
    workflowItems.forEach(w => {
      if (!w || w.status === 'rejected') return;
      if (w.details?.isFormalNoticeLetter) return;
      const isAttWarn =
        w.category === 'unexcused_absence_warning' ||
        (w.category !== 'study_deficit_warning' &&
          (w.title?.includes('اخطار') && (w.title?.includes('غیبت') || w.title?.includes('حضور'))));
      if (!isAttWarn) return;

      const rawId = String(w.studentId || '').trim();
      const rawNat = String(w.nationalId || '').trim();
      const matchedByName = !rawId && !rawNat && w.studentName
        ? students.find(s => s.name?.trim() === w.studentName?.trim())?.id
        : undefined;
      const canonicalId = (rawId && studentLookupMap.get(rawId)) || (rawNat && studentLookupMap.get(rawNat)) || matchedByName || rawId;
      if (!canonicalId) return;

      const warnDateNorm = normalizeShamsiDateStr(w.details?.date || '');
      const progRef = String(w.details?.programId || w.details?.programTitle || '').trim();
      const sessionKey = (warnDateNorm && progRef)
        ? `sess_${progRef}_${warnDateNorm}`
        : `wf_${w.id}`;
      addWarning(canonicalId, sessionKey);
    });

    // 2. Consolidate all attendance logs from start of year until now for session-level hasEducationalWarning flags
    const allLogsMap = new Map<string, AttendanceSessionLog>();
    attendanceRecords.forEach(r => {
      const prog = programs.find(p => p.id === r.programId);
      if (!prog || prog.isDeleted || prog.status === 'inactive' || prog.status === 'deleted') return;
      const normDate = toEnglishDigits(normalizeShamsiDateStr(r.date)).replace(/[\/\-]/g, '-');
      const key = `${r.programId}_${normDate}`;
      const existing = allLogsMap.get(key);
      if (!existing) {
        allLogsMap.set(key, r);
      } else {
        const merged = getConsolidatedSessionLog([r, existing], r.programId, r.date, prog?.title);
        if (merged) allLogsMap.set(key, merged);
      }
    });

    allLogsMap.forEach(rec => {
      const prog = programs.find(p => p.id === rec.programId);
      const isCalendarHoliday = Boolean(getHolidayForDate(rec.date, prog?.grade));
      if (rec.isCancelled || isCalendarHoliday || !Array.isArray(rec.students)) return;
      const recDateNorm = normalizeShamsiDateStr(rec.date);
      rec.students.forEach(stItem => {
        if (!stItem.hasEducationalWarning) return;
        const sid = String(stItem.studentId || '').trim();
        const nat = String(stItem.nationalId || '').trim();
        const canonicalId = studentLookupMap.get(sid) || (nat ? studentLookupMap.get(nat) : undefined) || sid;
        if (!canonicalId) return;

        // Deduplicate against workflow items matching same student & date (either by programId or programTitle)
        const existingSet = seenSessionKeysByStudent[canonicalId];
        const byIdKey = `sess_${rec.programId}_${recDateNorm}`;
        const byTitleKey = `sess_${String(rec.programTitle || '').trim()}_${recDateNorm}`;
        if (existingSet && (existingSet.has(byIdKey) || existingSet.has(byTitleKey))) {
          return;
        }
        addWarning(canonicalId, byIdKey);
      });
    });

    return countsByStudent;
  }, [workflowItems, attendanceRecords, programs, students, academicHolidays]);

  // Aggregated Per-Student Report Data
  const studentReportList = useMemo(() => {
    const isLevel3OrStudentOrRep = currentUser?.level === 3 || isOrdinaryStudent || isRepresentative;
    
    const currentStudentId = currentUser?.studentId || currentUser?.linkedStudentId || '';
    const currentStudentObj = students.find(s => 
      (currentStudentId && String(s.id) === String(currentStudentId)) ||
      (s.name && (s.name.trim() === currentUser?.name?.trim() || s.name.trim() === currentUser?.studentName?.trim())) ||
      (s.nationalId && currentUser?.username && s.nationalId.trim() === currentUser.username.trim())
    );

    const studentMap: Record<string, {
      student: any;
      heldSessionsEnrolled: number;
      presentCount: number;
      absentCount: number;
      lateCount: number;
      excusedCount: number;
      unspecifiedCount: number;
      warningCount: number;
      allTimeAbsenceWarningCount: number;
      history: { date: string; programTitle: string; status: AttendanceStatus | 'holiday'; isCancelled: boolean; note?: string; excuseReason?: string; hasWarning?: boolean }[];
    }> = {};

    // Map all student candidate identifiers (id, nationalId, studentCode) to student ID
    const studentLookupMap = new Map<string, string>();
    students.forEach(s => {
      if (s.id) studentLookupMap.set(String(s.id).trim(), s.id);
      if (s.nationalId) studentLookupMap.set(String(s.nationalId).trim(), s.id);
      if (s.studentCode) studentLookupMap.set(String(s.studentCode).trim().toUpperCase(), s.id);
    });

    // Initialize students matching filter
    students.forEach(s => {
      // STRICT PRIVACY RULE: Regular students AND class representatives ONLY see THEIR OWN report!
      if (isLevel3OrStudentOrRep) {
        if (currentStudentObj) {
          if (String(s.id) !== String(currentStudentObj.id)) return;
        } else {
          // If student profile not matched yet, match by name or username
          const nameMatch = s.name && currentUser?.name && s.name.trim() === currentUser.name.trim();
          const natMatch = s.nationalId && currentUser?.username && s.nationalId.trim() === currentUser.username.trim();
          if (!nameMatch && !natMatch) return;
        }
      }

      if (reportGradeFilter !== 'all' && s.grade !== reportGradeFilter) return;
      if (reportSearchQuery) {
        const rq = reportSearchQuery.toLowerCase();
        const rawMatch = s.name?.toLowerCase().includes(rq);
        const formattedMatch = formatStudentDisplayName(s).toLowerCase().includes(rq);
        const natMatch = s.nationalId?.includes(reportSearchQuery);
        if (!rawMatch && !formattedMatch && !natMatch) return;
      }

      studentMap[s.id] = {
        student: s,
        heldSessionsEnrolled: 0,
        presentCount: 0,
        absentCount: 0,
        lateCount: 0,
        excusedCount: 0,
        unspecifiedCount: 0,
        warningCount: 0,
        allTimeAbsenceWarningCount: allTimeAbsenceWarningsByStudent[s.id] || 0,
        history: []
      };
    });



    consolidatedReportRecords.forEach(rec => {
      const prog = programs.find(p => p.id === rec.programId);
      const isCalendarHoliday = Boolean(getHolidayForDate(rec.date, prog?.grade));

      if (Array.isArray(rec.students)) {
        rec.students.forEach(stItem => {
          const sid = String(stItem.studentId || '').trim();
          const nat = String(stItem.nationalId || '').trim();
          const canonicalId = studentLookupMap.get(sid) || (nat ? studentLookupMap.get(nat) : undefined);

          if (canonicalId && studentMap[canonicalId]) {
            const entry = studentMap[canonicalId];
            const classified = classifyAttendanceRecord(stItem, attendanceRules);
            if (!rec.isCancelled && !isCalendarHoliday) {
              entry.heldSessionsEnrolled++;
              if (classified.effectiveStatus === 'present') entry.presentCount++;
              else if (classified.effectiveStatus === 'absent') {
                entry.absentCount++;
                if (classified.lateConvertedToAbsence) {
                  (entry as any).lateOverLimitAsAbsenceCount = ((entry as any).lateOverLimitAsAbsenceCount || 0) + 1;
                }
              }
              else if (classified.effectiveStatus === 'late') {
                entry.lateCount++;
                (entry as any).totalLateMinutes = ((entry as any).totalLateMinutes || 0) + classified.countedLateMinutes;
              }
              else if (classified.effectiveStatus === 'excused') entry.excusedCount++;
              else entry.unspecifiedCount++;

              if (classified.ignoredLate) {
                (entry as any).ignoredLateCount = ((entry as any).ignoredLateCount || 0) + 1;
              }
              if (stItem.hasEducationalWarning) entry.warningCount++;
              if (stItem.recordedMethod === 'self_reporting' || (rec as any).attendanceType === 'self_reporting') {
                (entry as any).selfReportedCount = ((entry as any).selfReportedCount || 0) + 1;
              } else {
                (entry as any).representativeCount = ((entry as any).representativeCount || 0) + 1;
              }
            }
            entry.history.push({
              date: rec.date,
              programTitle: rec.programTitle,
              programId: rec.programId,
              logId: rec.id,
              studentId: canonicalId,
              nationalId: nat,
              lateMinutes: stItem.lateMinutes,
              status: isCalendarHoliday ? ('holiday' as any) : stItem.status,
              effectiveStatus: isCalendarHoliday ? ('holiday' as any) : classified.effectiveStatus,
              ignoredLate: classified.ignoredLate,
              lateConvertedToAbsence: classified.lateConvertedToAbsence,
              isCancelled: rec.isCancelled,
              isHoliday: isCalendarHoliday,
              note: isCalendarHoliday ? 'تعطیلی تقویم آموزشی' : stItem.note,
              excuseReason: stItem.excuseReason,
              isTablighLeave: isCalendarHoliday ? false : stItem.isTablighLeave === true,
              hasWarning: isCalendarHoliday ? false : stItem.hasEducationalWarning,
              recordedMethod: stItem.recordedMethod || (rec as any).attendanceType || 'representative'
            } as any);
          }
        });
      }
    });

    // Compute program title summary, tardiness-to-absence conversion, and course breakdown for each student
    Object.values(studentMap).forEach(entry => {
      const directAbsentCount = entry.absentCount;
      const lateConvertedAbsences = computeLateConvertedAbsences(entry.lateCount, attendanceRules);
      (entry as any).directAbsentCount = directAbsentCount;
      (entry as any).lateConvertedAbsences = lateConvertedAbsences;
      entry.absentCount = directAbsentCount + lateConvertedAbsences;

      const selfC = (entry as any).selfReportedCount || 0;
      const repC = (entry as any).representativeCount || 0;
      let method: 'representative' | 'self_reporting' | 'mixed' = 'representative';
      if (selfC > 0 && repC === 0) method = 'self_reporting';
      else if (selfC > 0 && repC > 0) method = 'mixed';
      else method = 'representative';
      (entry as any).recordingMethodSummary = method;

      const courseMap: Record<string, { absent: number; excused: number; late: number; present: number }> = {};
      entry.history.forEach(h => {
        if (h.isCancelled || (h as any).isHoliday) return;
        const pTitle = h.programTitle || 'درس عمومی';
        if (!courseMap[pTitle]) {
          courseMap[pTitle] = { absent: 0, excused: 0, late: 0, present: 0 };
        }
        const eff = (h as any).effectiveStatus || h.status;
        if (eff === 'absent') courseMap[pTitle].absent++;
        else if (eff === 'excused') courseMap[pTitle].excused++;
        else if (eff === 'late') courseMap[pTitle].late++;
        else if (eff === 'present') courseMap[pTitle].present++;
      });

      (entry as any).courseBreakdown = courseMap;

      // Summary string e.g. "اصول: ۲ غیبت | فقه: ۱ غیبت"
      const parts: string[] = [];
      Object.entries(courseMap).forEach(([pTitle, counts]) => {
        if (counts.absent > 0 || counts.excused > 0) {
          parts.push(`${pTitle}: ${counts.absent} غیبت${counts.excused > 0 ? ` (+${counts.excused} موجه)` : ''}`);
        }
      });
      if (lateConvertedAbsences > 0) {
        parts.push(`معادل تاخیرها: +${lateConvertedAbsences} غیبت`);
      }
      (entry as any).compactCourseSummary = parts.length > 0 ? parts.join(' | ') : 'بدون غیبت در دروس';

      const titles = Array.from(new Set(entry.history.map(h => h.programTitle).filter(Boolean)));
      if (titles.length > 0) {
        (entry as any).programTitleSummary = titles.join('، ');
      } else {
        const stProg = programs.find(p => Array.isArray((p as any).studentIds) && (p as any).studentIds.includes(entry.student.id));
        (entry as any).programTitleSummary = stProg?.title || entry.student.grade || 'کلاس عمومی';
      }
    });

    let list = Object.values(studentMap);

    // Default filter: show ONLY students who have absences ( غایبین ), unless reportShowAllStudents is true or user is viewing single student
    if (!reportShowAllStudents && !isOrdinaryStudent && list.length > 1) {
      list = list.filter(item => item.absentCount > 0 || item.excusedCount > 0);
    }

    if (reportMethodFilter !== 'all') {
      list = list.filter(item => {
        const method = (item as any).recordingMethodSummary;
        if (reportMethodFilter === 'self_reporting') return method === 'self_reporting' || method === 'mixed';
        if (reportMethodFilter === 'representative') return method === 'representative' || method === 'mixed';
        return true;
      });
    }

    if (reportWarningOnlyFilter) {
      const threshold = settings.unexcusedWarningThreshold || 3;
      list = list.filter(item => item.absentCount >= threshold || item.warningCount > 0 || item.allTimeAbsenceWarningCount > 0);
    }

    if (reportSortBy === 'class') {
      list.sort((a, b) => {
        const titleA = (a as any)?.programTitleSummary || '';
        const titleB = (b as any)?.programTitleSummary || '';
        const comp = String(titleA).localeCompare(String(titleB), 'fa');
        if (comp !== 0) return comp;
        return (b?.absentCount || 0) - (a?.absentCount || 0) || compareStudentsByLastName(a?.student, b?.student);
      });
    } else {
      list.sort((a, b) => (b?.absentCount || 0) - (a?.absentCount || 0) || compareStudentsByLastName(a?.student, b?.student));
    }

    return list;
  }, [students, consolidatedReportRecords, reportGradeFilter, reportSearchQuery, reportWarningOnlyFilter, reportShowAllStudents, reportMethodFilter, reportSortBy, settings, attendanceRules, programs, allTimeAbsenceWarningsByStudent]);

  // Grouped by Class Report Data (for reportViewMode === 'class')
  const classGroupedReportList = useMemo(() => {
    const classMap: Record<string, {
      programId: string;
      programTitle: string;
      teacherName: string;
      grade: string;
      attendanceType?: string;
      eligibleDatesSet: Set<string>;
      studentsMap: Record<string, {
        student: any;
        eligibleDaysCount: number;
        absentCount: number;
        excusedCount: number;
        lateCount: number;
        presentCount: number;
        warningCount: number;
        allTimeAbsenceWarningCount: number;
        history: any[];
      }>;
    }> = {};

    consolidatedReportRecords.forEach(rec => {
      if (rec.isCancelled) return;
      const progKey = rec.programId || rec.programTitle || 'عمومی';
      const matchingProg = programs.find(p => p.id === rec.programId);
      if (!matchingProg || matchingProg.isDeleted || matchingProg.status === 'inactive' || matchingProg.status === 'deleted') return;
      if (getHolidayForDate(rec.date, matchingProg?.grade)) return;
      const attType = matchingProg?.attendanceType || (rec as any).attendanceType || 'representative';
      if (reportMethodFilter === 'self_reporting' && attType !== 'self_reporting') return;
      if (reportMethodFilter === 'representative' && attType === 'self_reporting') return;

      if (!classMap[progKey]) {
        classMap[progKey] = {
          programId: rec.programId,
          programTitle: rec.programTitle || 'کلاس درسی',
          teacherName: matchingProg?.teacher || matchingProg?.teacherName || (rec as any).teacherName || 'استاد محترم',
          grade: rec.grade || matchingProg?.grade || 'عمومی',
          attendanceType: attType,
          eligibleDatesSet: new Set<string>(),
          studentsMap: {}
        };
      }

      const cEntry = classMap[progKey];
      const normRecDate = normalizeShamsiDateStr(rec.date);
      if (normRecDate) cEntry.eligibleDatesSet.add(normRecDate);

      if (Array.isArray(rec.students)) {
        rec.students.forEach(stItem => {
          const stObj = students.find(s => String(s.id) === String(stItem.studentId)) || {
            id: stItem.studentId,
            name: stItem.studentName || 'طلبه',
            nationalId: stItem.nationalId,
            grade: rec.grade
          };

          if (reportGradeFilter !== 'all' && stObj.grade !== reportGradeFilter) return;
          if (reportSearchQuery) {
            const rq = reportSearchQuery.toLowerCase();
            const rawName = (stObj.name || '').toLowerCase();
            const formattedName = formatStudentDisplayName(stObj, '').toLowerCase();
            if (!rawName.includes(rq) && !formattedName.includes(rq) && !stObj.nationalId?.includes(reportSearchQuery)) return;
          }

          if (!cEntry.studentsMap[stItem.studentId]) {
            cEntry.studentsMap[stItem.studentId] = {
              student: stObj,
              eligibleDaysCount: 0,
              absentCount: 0,
              excusedCount: 0,
              lateCount: 0,
              presentCount: 0,
              warningCount: 0,
              allTimeAbsenceWarningCount: allTimeAbsenceWarningsByStudent[stObj.id] || 0,
              history: []
            };
          }

          const stMapEntry = cEntry.studentsMap[stItem.studentId];
          stMapEntry.eligibleDaysCount++;
          const classified = classifyAttendanceRecord(stItem, attendanceRules);
          if (classified.effectiveStatus === 'absent') stMapEntry.absentCount++;
          else if (classified.effectiveStatus === 'excused') stMapEntry.excusedCount++;
          else if (classified.effectiveStatus === 'late') stMapEntry.lateCount++;
          else if (classified.effectiveStatus === 'present') stMapEntry.presentCount++;

          if (stItem.hasEducationalWarning) stMapEntry.warningCount++;

          stMapEntry.history.push({
            date: rec.date,
            programTitle: rec.programTitle,
            programId: rec.programId,
            logId: rec.id,
            studentId: stItem.studentId,
            status: stItem.status,
            effectiveStatus: classified.effectiveStatus,
            note: stItem.note,
            excuseReason: stItem.excuseReason,
            lateMinutes: stItem.lateMinutes
          });
        });
      }
    });

    return Object.values(classMap).map(cGroup => {
      let stList = Object.values(cGroup.studentsMap).map(stItem => {
        const directAbsentCount = stItem.absentCount;
        const lateConvertedAbsences = computeLateConvertedAbsences(stItem.lateCount, attendanceRules);
        return {
          ...stItem,
          directAbsentCount,
          lateConvertedAbsences,
          absentCount: directAbsentCount + lateConvertedAbsences
        };
      });
      if (!reportShowAllStudents) {
        stList = stList.filter(s => s.absentCount > 0 || s.excusedCount > 0);
      }
      stList.sort((a, b) => (b?.absentCount || 0) - (a?.absentCount || 0) || compareStudentsByLastName(a?.student, b?.student));
      return {
        ...cGroup,
        classEligibleDaysCount: cGroup.eligibleDatesSet.size,
        studentsList: stList
      };
    }).filter(cGroup => cGroup.studentsList.length > 0);
  }, [consolidatedReportRecords, programs, students, reportGradeFilter, reportSearchQuery, reportShowAllStudents, reportMethodFilter, academicHolidays, allTimeAbsenceWarningsByStudent, attendanceRules]);

  // Aggregated Representatives List for Education Manager
  const representativesList = useMemo(() => {
    const repMap = new Map<string, {
      id: string;
      name: string;
      studentCode?: string;
      nationalId?: string;
      mobile?: string;
      grade?: string;
      photoUrl?: string;
      managedClasses: Program[];
      totalSessionsExpected: number;
      recordedSessionsCount: number;
      commitmentPercent: number;
      isFormerRep?: boolean;
    }>();

    const resolveRepStudent = (rawRef: string) => {
      if (!rawRef) return null;
      const cleanKey = String(rawRef).trim();
      if (!cleanKey) return null;

      // 1. Direct ID / Code / National ID match in students
      let st = students.find(s => 
        String(s.id).toLowerCase() === cleanKey.toLowerCase() ||
        s.studentCode === cleanKey ||
        s.nationalId === cleanKey
      );
      if (st) return st;

      // 2. Exact or Partial Name match in students
      const cleanName = cleanKey.replace(/\(.*\)/g, '').trim().toLowerCase();
      if (cleanName) {
        st = students.find(s => {
          if (!s.name) return false;
          const sNameClean = s.name.trim().toLowerCase();
          return sNameClean === cleanName || sNameClean.includes(cleanName) || cleanName.includes(sNameClean);
        });
        if (st) return st;
      }

      // 3. User match in users list
      const u = users.find(usr => 
        String(usr.id).toLowerCase() === cleanKey.toLowerCase() ||
        usr.username === cleanKey ||
        usr.studentId === cleanKey ||
        usr.linkedStudentId === cleanKey ||
        (usr.fullName && usr.fullName.trim().toLowerCase().includes(cleanName))
      );
      if (u) {
        const uStId = u.studentId || u.linkedStudentId;
        if (uStId) {
          st = students.find(s => String(s.id) === String(uStId));
          if (st) return st;
        }
      }

      return null;
    };

    const activePrograms = programs.filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted');

    activePrograms.forEach(p => {
      const refs: string[] = [];
      if (Array.isArray(p.representativeStudentIds)) {
        p.representativeStudentIds.forEach(id => id && refs.push(String(id)));
      }
      if (Array.isArray(p.representativeNames)) {
        p.representativeNames.forEach(n => n && refs.push(String(n)));
      }
      const customRep = p.customRepresentative || (p as any).representative || (p as any).representativeName;
      if (customRep && typeof customRep === 'string') {
        refs.push(customRep);
      }

      refs.forEach(ref => {
        const st = resolveRepStudent(ref);
        const repKey = st ? st.id : ref.trim();
        let repName = st ? formatStudentDisplayName(st, st.name) : formatStudentDisplayName(ref.trim(), ref.trim());

        // Prevent showing raw IDs as name if student wasn't matched
        if (repName.startsWith('stu_') || repName.startsWith('rep_') || repName.startsWith('rec_')) {
          const uMatch = users.find(u => u.id === repName || u.studentId === repName || u.username === repName);
          repName = uMatch ? (uMatch.fullName || uMatch.name || uMatch.username) : 'نماینده کلاس';
        }

        const repMobile = st ? (st.fatherMobile || st.mobile || st.phone || '') : '';
        const repNatId = st?.nationalId;
        const repGrade = st?.grade || p.grade;

        const repPhoto = st?.photoUrl || (st as any)?.photo;

        if (!repMap.has(repKey)) {
          repMap.set(repKey, {
            id: repKey,
            name: repName,
            studentCode: st?.studentCode,
            nationalId: repNatId,
            mobile: repMobile,
            grade: repGrade,
            photoUrl: repPhoto,
            managedClasses: [p],
            totalSessionsExpected: 0,
            recordedSessionsCount: 0,
            commitmentPercent: 100,
            isFormerRep: Boolean(st && (st.isActive === false || st.status === 'inactive'))
          });
        } else {
          const item = repMap.get(repKey)!;
          if (!item.managedClasses.some(cp => cp.id === p.id)) {
            item.managedClasses.push(p);
          }
          if (!item.mobile && repMobile) item.mobile = repMobile;
          if (!item.photoUrl && repPhoto) item.photoUrl = repPhoto;
        }
      });
    });

    // Also check users with class_representative role or title
    users.forEach(u => {
      if (u.role === 'class_representative' || u.roleTitle?.includes('نماینده') || (u as any).isRepresentative) {
        const uId = u.studentId || u.linkedStudentId || u.id;
        const st = resolveRepStudent(uId) || students.find(s => String(s.id) === String(uId) || s.nationalId === u.username);
        const repKey = st?.id || uId;
        const repName = st?.name || u.fullName || u.name || u.username;
        const repMobile = u.phone || u.mobile || st?.fatherMobile || st?.mobile || '';

        const userProgs = activePrograms.filter(p => 
          (Array.isArray(p.representativeStudentIds) && (p.representativeStudentIds.includes(repKey) || p.representativeStudentIds.includes(u.studentId))) ||
          (Array.isArray(p.representativeNames) && p.representativeNames.includes(repName)) ||
          p.customRepresentative === repName ||
          p.id === u.managedClassId
        );

        const repPhoto = st?.photoUrl || (st as any)?.photo || (u as any)?.photoUrl;

        if (!repMap.has(repKey)) {
          repMap.set(repKey, {
            id: repKey,
            name: repName,
            studentCode: st?.studentCode,
            nationalId: st?.nationalId || u.username,
            mobile: repMobile,
            grade: st?.grade,
            photoUrl: repPhoto,
            managedClasses: userProgs,
            totalSessionsExpected: 0,
            recordedSessionsCount: 0,
            commitmentPercent: 100,
            isFormerRep: userProgs.length === 0 || Boolean(st && (st.isActive === false || st.status === 'inactive'))
          });
        } else {
          const item = repMap.get(repKey)!;
          if (!item.mobile && repMobile) item.mobile = repMobile;
          if (!item.photoUrl && repPhoto) item.photoUrl = repPhoto;
          userProgs.forEach(p => {
            if (!item.managedClasses.some(cp => cp.id === p.id)) {
              item.managedClasses.push(p);
            }
          });
        }
      }
    });

    // Calculate commitment metrics for each rep
    const list = Array.from(repMap.values());
    list.forEach(rep => {
      let expected = 0;
      let recorded = 0;

      rep.managedClasses.forEach(p => {
        const classAtts = attendanceRecords.filter(r => r.programId === p.id);
        recorded += classAtts.length;
        expected += Math.max(classAtts.length, 1);
      });

      rep.totalSessionsExpected = expected;
      rep.recordedSessionsCount = recorded;
      rep.commitmentPercent = expected > 0 ? Math.min(100, Math.round((recorded / expected) * 100)) : 100;
      if (rep.managedClasses.length === 0) {
        rep.isFormerRep = true;
      }
    });

    // Filter by repSearchQuery if provided
    let resultList = list;
    if (repSearchQuery.trim()) {
      const q = repSearchQuery.toLowerCase().trim();
      resultList = list.filter(r => 
        r.name.toLowerCase().includes(q) || 
        r.mobile?.includes(q) || 
        r.nationalId?.includes(q) ||
        r.managedClasses.some(p => p.title.toLowerCase().includes(q))
      );
    }

    return resultList.sort((a, b) => {
      if (a.isFormerRep !== b.isFormerRep) return a.isFormerRep ? 1 : -1;
      return (b?.commitmentPercent || 0) - (a?.commitmentPercent || 0) || compareStudentsByLastName(a?.name, b?.name);
    });
  }, [programs, students, users, attendanceRecords, repSearchQuery]);

  // Visual Analytics for Absence Reports
  const reportAnalytics = useMemo(() => {
    const gradeCounts: Record<string, { label: string; absent: number; excused: number; late: number; total: number }> = {
      '۷': { label: 'پایه ۷', absent: 0, excused: 0, late: 0, total: 0 },
      '۸': { label: 'پایه ۸', absent: 0, excused: 0, late: 0, total: 0 },
      '۹': { label: 'پایه ۹', absent: 0, excused: 0, late: 0, total: 0 },
      '۱۰': { label: 'پایه ۱۰', absent: 0, excused: 0, late: 0, total: 0 },
      'other': { label: 'سایر پایه‌ها', absent: 0, excused: 0, late: 0, total: 0 }
    };

    let totalSchoolAbsences = 0;
    let totalSchoolExcused = 0;
    let totalSchoolLates = 0;
    let totalSchoolPresents = 0;

    studentReportList.forEach(item => {
      const g = String(item.student?.grade || '');
      let gKey = 'other';
      if (g.includes('7') || g.includes('۷')) gKey = '۷';
      else if (g.includes('8') || g.includes('۸')) gKey = '۸';
      else if (g.includes('9') || g.includes('۹')) gKey = '۹';
      else if (g.includes('10') || g.includes('۱۰')) gKey = '۱۰';

      gradeCounts[gKey].absent += (item.absentCount || 0);
      gradeCounts[gKey].excused += (item.excusedCount || 0);
      gradeCounts[gKey].late += (item.lateCount || 0);
      gradeCounts[gKey].total += ((item.absentCount || 0) + (item.excusedCount || 0));

      totalSchoolAbsences += (item.absentCount || 0);
      totalSchoolExcused += (item.excusedCount || 0);
      totalSchoolLates += (item.lateCount || 0);
      totalSchoolPresents += (item.presentCount || 0);
    });

    const maxGradeAbsences = Math.max(1, ...Object.values(gradeCounts).map(g => g.absent));

    const courseAbsenceMap: Record<string, { title: string; teacher?: string; absent: number; excused: number }> = {};
    consolidatedReportRecords.forEach(rec => {
      if (rec.isCancelled) return;
      const prog = programs.find(p => p.id === rec.programId);
      const title = rec.programTitle || prog?.title || 'درس';
      if (!courseAbsenceMap[title]) {
        courseAbsenceMap[title] = { title, teacher: prog?.teacher, absent: 0, excused: 0 };
      }
      (rec.students || []).forEach(st => {
        if (st.isTablighLeave === true) return;
        if (st.status === 'absent') courseAbsenceMap[title].absent++;
        else if (st.status === 'excused') courseAbsenceMap[title].excused++;
      });
    });

    const topCourses = Object.values(courseAbsenceMap)
      .filter(c => c.absent > 0 || c.excused > 0)
      .sort((a, b) => b.absent - a.absent)
      .slice(0, 4);

    const totalSessionsAll = totalSchoolPresents + totalSchoolAbsences + totalSchoolExcused + totalSchoolLates;
    const presentRatio = totalSessionsAll > 0 ? Math.round((totalSchoolPresents / totalSessionsAll) * 100) : 100;
    const absentRatio = totalSessionsAll > 0 ? Math.round((totalSchoolAbsences / totalSessionsAll) * 100) : 0;
    const excusedRatio = totalSessionsAll > 0 ? Math.round((totalSchoolExcused / totalSessionsAll) * 100) : 0;
    const lateRatio = totalSessionsAll > 0 ? Math.round((totalSchoolLates / totalSessionsAll) * 100) : 0;

    return {
      gradeCounts,
      maxGradeAbsences,
      topCourses,
      totalSchoolAbsences,
      totalSchoolExcused,
      totalSchoolLates,
      totalSchoolPresents,
      presentRatio,
      absentRatio,
      excusedRatio,
      lateRatio
    };
  }, [studentReportList, consolidatedReportRecords, programs]);

  const handleSaveSessionEdit = async (sessionItem: any) => {
    if (!selectedStudentDrilldown || isSavingSessionEdit) return;
    setIsSavingSessionEdit(true);

    try {
      const studentId = String(selectedStudentDrilldown.student.id || '').trim();
      const studentName = String(selectedStudentDrilldown.student.name || '').trim();
      const studentNat = String(selectedStudentDrilldown.student.nationalId || '').trim();
      const progId = String(sessionItem.programId || '').trim();
      const sessionDate = String(sessionItem.date || '').trim();

      const allLogs = await localDb.getDocs<AttendanceSessionLog>('attendance');
      let targetLog = allLogs.find(l => 
        (sessionItem.logId && l.id === sessionItem.logId) ||
        (l.programId === progId && isSameShamsiDate(l.date, sessionDate))
      );

      const nowIso = new Date().toISOString();

      if (!targetLog) {
        const cleanDateStr = toEnglishDigits(sessionDate).replace(/-/g, '/');
        const cleanDate = cleanDateStr.replace(/\//g, '-');
        const logId = `${progId}_${cleanDate}`;
        const dayOfWeek = getShamsiDayOfWeekName(cleanDateStr);

        targetLog = {
          id: logId,
          programId: progId,
          programTitle: sessionItem.programTitle || 'درس حوزوی',
          grade: selectedStudentDrilldown.student.grade || '',
          date: cleanDateStr,
          dayOfWeek,
          isCancelled: false,
          recordedByName: currentUser?.name || 'مسئول آموزش',
          recordedAt: nowIso,
          students: []
        } as any;
      }

      const currentStudents = [...(targetLog.students || [])];
      const sIdx = currentStudents.findIndex(s => 
        (s.studentId && String(s.studentId).trim() === studentId) ||
        (studentNat && s.nationalId && String(s.nationalId).trim() === studentNat) ||
        (s.studentName && s.studentName.trim() === studentName)
      );

      const updatedDetail: StudentAttendanceDetail = {
        studentId,
        studentName,
        nationalId: studentNat,
        status: sessionEditDraft.status,
        note: sessionEditDraft.note.trim(),
        excuseReason: sessionEditDraft.status === 'excused' ? (sessionEditDraft.excuseReason.trim() || sessionEditDraft.note.trim()) : undefined,
        lateMinutes: sessionEditDraft.status === 'late' ? sessionEditDraft.lateMinutes : undefined,
        updatedAt: nowIso
      };

      if (sIdx >= 0) {
        currentStudents[sIdx] = {
          ...currentStudents[sIdx],
          ...updatedDetail
        };
      } else {
        currentStudents.push(updatedDetail);
      }

      const updatedLog: AttendanceSessionLog = {
        ...targetLog,
        students: currentStudents,
        presentCount: currentStudents.filter(s => s.status === 'present').length,
        absentCount: currentStudents.filter(s => s.status === 'absent').length,
        lateCount: currentStudents.filter(s => s.status === 'late').length,
        updatedAt: nowIso
      };

      await localDb.setDoc('attendance', updatedLog.id, updatedLog);

      setAttendanceRecords(prev => {
        const withoutOld = prev.filter(l => l.id !== updatedLog.id && !(l.programId === progId && isSameShamsiDate(l.date, sessionDate)));
        return [updatedLog, ...withoutOld];
      });

      setSelectedStudentDrilldown((prev: any) => {
        if (!prev) return null;
        const newHistory = prev.history.map((h: any) => {
          if ((h.logId && h.logId === sessionItem.logId) || (h.programId === progId && isSameShamsiDate(h.date, sessionDate))) {
            return {
              ...h,
              status: sessionEditDraft.status,
              note: sessionEditDraft.note.trim(),
              excuseReason: sessionEditDraft.status === 'excused' ? (sessionEditDraft.excuseReason.trim() || sessionEditDraft.note.trim()) : undefined,
              lateMinutes: sessionEditDraft.status === 'late' ? sessionEditDraft.lateMinutes : undefined
            };
          }
          return h;
        });

        const newAbsent = newHistory.filter((h: any) => !h.isTablighLeave && h.status === 'absent').length;
        const newExcused = newHistory.filter((h: any) => !h.isTablighLeave && h.status === 'excused').length;
        const newLate = newHistory.filter((h: any) => !h.isTablighLeave && h.status === 'late').length;

        return {
          ...prev,
          absentCount: newAbsent,
          excusedCount: newExcused,
          lateCount: newLate,
          history: newHistory
        };
      });

      setEditingSessionIdx(null);
      const editSessionMsg = `جلسه «${sessionItem.programTitle}» در تاریخ ${sessionDate} با موفقیت ویرایش شد.`;
      showToast(editSessionMsg);
      emitSaveConfirmation({
        variant: 'success',
        title: 'ویرایش حضور و غیاب جلسه ثبت شد',
        message: editSessionMsg
      });

      window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'attendance', id: updatedLog.id } }));
      window.dispatchEvent(new CustomEvent('attendance_updated', { detail: { logId: updatedLog.id, programId: progId, date: sessionDate } }));
    } catch (err: any) {
      console.error('Error saving session edit:', err);
      emitSaveConfirmation({
        variant: 'error',
        title: 'خطا در ویرایش جلسه',
        message: 'خطا در ذخیره‌سازی تغییرات جلسه: ' + (err?.message || 'لطفاً دوباره امتحان کنید')
      });
    } finally {
      setIsSavingSessionEdit(false);
    }
  };

  // Handler to save Education Manager note for a representative
  const handleSaveRepNote = async (repId: string, text: string) => {
    setRepNotesMap(prev => ({ ...prev, [repId]: text }));
    try {
      const existing = await localDb.getDocs<any>('representative_notes');
      const match = existing.find(n => n.repId === repId || n.id === repId);
      if (match) {
        await localDb.updateDoc('representative_notes', match.id, { noteText: text, updatedAt: new Date().toISOString() });
      } else {
        await localDb.addDoc('representative_notes', { id: repId, repId, noteText: text, updatedAt: new Date().toISOString() });
      }
      showToast('توضیحات مسئول آموزش با موفقیت در دیتابیس ثبت گردید.');
    } catch (err) {
      console.warn('Error saving representative note:', err);
    }
  };

  // 4 Primary Metrics for Student / Overall Panel
  const studentMetrics = useMemo(() => {
    const isLevel3OrStudent = currentUser?.level === 3 || isOrdinaryStudent;

    if (isLevel3OrStudent && studentReportList.length > 0) {
      const myItem = studentReportList[0];
      return {
        heldSessions: myItem.heldSessionsEnrolled,
        presents: myItem.presentCount,
        absents: myItem.absentCount,
        excused: myItem.excusedCount,
        totalAbsences: myItem.absentCount + myItem.excusedCount,
        lates: myItem.lateCount,
        warnings: myItem.warningCount,
      };
    }

    return {
      heldSessions: overallReportMetrics.heldSessions,
      presents: overallReportMetrics.totalPresents,
      absents: overallReportMetrics.totalAbsents,
      excused: overallReportMetrics.totalExcused,
      totalAbsences: overallReportMetrics.totalAbsents + overallReportMetrics.totalExcused,
      lates: overallReportMetrics.totalLates,
      warnings: overallReportMetrics.totalWarnings,
    };
  }, [currentUser, isOrdinaryStudent, studentReportList, overallReportMetrics]);

  // Handler to issue educational warning (Definitive & Immediate without Workflow Pending Approval)
  const handleConfirmIssueWarning = async () => {
    if (!issuingWarningStudent || isIssuingWarning) return;
    const s = issuingWarningStudent.student;

    if (lockedWarningStudentIds[s.id]) {
      emitSaveConfirmation({
        variant: 'warning',
        title: 'صدور اخطار در این بازه قفل است',
        message: `برای ${s.name} در بازه زمانی فعلی قبلاً اخطار ثبت شده است. برای صدور مجدد باید بازه زمانی را تغییر داده و دوباره برگردید.`,
        durationMs: 6000,
      });
      return;
    }

    const progTitle = issuingWarningStudent.programTitle || 'دروس مدرسه';
    const reason = warningReasonInput.trim() || `ثبت اخطار آموزشی برای طلبه ${s.name} (${s.grade || 'عمومی'}) به علت داشتن ${issuingWarningStudent.absentCount} جلسه غیبت غیرموجه در درس ${progTitle}.`;
    const nowIso = new Date().toISOString();
    const todayShamsi = getTodayShamsi();
    const issuerName = currentUser?.fullName || currentUser?.name || currentUser?.roleTitle || 'مسئول آموزش';

    setIsIssuingWarning(true);
    try {
      const wfItem: WorkflowItem & { version?: number } = {
        id: `wf_warn_${s.id}_${Date.now()}`,
        type: 'report_notice',
        category: 'unexcused_absence_warning',
        title: `اخطار آموزشی غیبت غیرموجه: ${s.name}`,
        description: reason,
        status: 'approved',
        grade: s.grade || 'عمومی',
        studentId: s.id,
        studentName: s.name,
        nationalId: s.nationalId,
        requiresEducationApproval: false,
        approvedByUserId: currentUser?.id,
        approvedByName: issuerName,
        approvedAt: nowIso,
        createdByUserId: currentUser?.id,
        createdByName: issuerName,
        createdAt: nowIso,
        updatedAt: nowIso,
        version: 1,
        details: {
          absentCount: issuingWarningStudent.absentCount,
          programTitle: progTitle,
          date: todayShamsi,
          issuedDateShamsi: todayShamsi,
          periodStart: reportStartDate,
          periodEnd: reportEndDate,
          reason,
          definitive: true
        }
      };

      const writeRes = await localDb.setDocStrict('workflow_items', wfItem, 20000);
      if (!writeRes.success) {
        const failReason = writeRes.message || 'خطا در برقراری ارتباط با سرور';
        console.error('[STORAGE_FAILURE] Strict warning save rejected:', failReason);
        emitSaveConfirmation({
          variant: 'error',
          title: 'دیتای شما ثبت نشد',
          message: `ثبت اخطار آموزشی برای ${s.name} ناموفق بود: ${failReason}`,
          durationMs: 7000,
        });
        return;
      }

      const confirmedItem = (writeRes.item as WorkflowItem) || wfItem;
      const refreshedList = await localDb.getDocs<WorkflowItem>('workflow_items');
      const hasConfirmed = refreshedList?.some((it) => it.id === confirmedItem.id);
      setWorkflowItems(
        refreshedList && refreshedList.length > 0
          ? (hasConfirmed ? refreshedList : [confirmedItem, ...refreshedList])
          : [confirmedItem, ...workflowItems]
      );

      // Lock the issue-warning button for this student in the current date-range visit
      setLockedWarningStudentIds((prev) => {
        const next = { ...prev, [s.id]: true };
        try {
          sessionStorage.setItem(
            WARNING_RANGE_LOCK_KEY,
            JSON.stringify({
              rangeKey: normalizedReportRangeKey,
              studentIds: Object.keys(next).filter((k) => next[k]),
            })
          );
        } catch (storageErr) {
          console.warn('[WARNING_LOCK_WRITE_ERROR]', storageErr);
        }
        return next;
      });

      window.dispatchEvent(new CustomEvent('workflow_items_updated'));
      window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'workflow_items', id: confirmedItem.id } }));

      setIssuingWarningStudent(null);
      setWarningReasonInput('');

      // Show explicit red popup confirmation: «اخطار ثبت شد»
      emitSaveConfirmation({
        variant: 'error',
        title: 'اخطار ثبت شد',
        message: `اخطار آموزشی غیبت برای ${s.name} در بازه ${reportStartDate} تا ${reportEndDate} به صورت قطعی ثبت شد.`,
        subtitle: 'دکمه صدور اخطار برای این بازه زمانی قفل شد؛ برای صدور مجدد، بازه زمانی را تغییر داده و دوباره به این بازه برگردید.',
        durationMs: 7000,
      });
    } catch (err: any) {
      console.error('[STORAGE_FAILURE] Error creating definitive warning item:', err);
      emitSaveConfirmation({
        variant: 'error',
        title: 'دیتای شما ثبت نشد',
        message: err?.message || 'خطا در صدور و ثبت قطعی اخطار آموزشی.',
        durationMs: 7000,
      });
    } finally {
      setIsIssuingWarning(false);
    }
  };

  // Handler to export report to Excel
  const handleExportReportToExcel = () => {
    try {
      let rows: any[] = [];

      if (reportViewMode === 'class') {
        // Export by class groups
        let rowIdx = 1;
        classGroupedReportList.forEach(cGroup => {
          cGroup.studentsList.forEach(stItem => {
            rows.push({
              'ردیف': rowIdx++,
              'نام کلاس / درس': cGroup.programTitle,
              'استاد مربوطه': cGroup.teacherName,
              'پایه': cGroup.grade,
              'تعداد روزهای مشمول': stItem.eligibleDaysCount,
              'نام خانوادگی و نام طلبه': formatStudentDisplayName(stItem.student, stItem.student.name),
              'کد ملی': stItem.student.nationalId || '',
              'غیبت غیرموجه (موثر)': stItem.absentCount,
              'غیبت معادل تاخیر': (stItem as any).lateConvertedAbsences || 0,
              'غیبت موجه': stItem.excusedCount,
              'تاخیر': stItem.lateCount,
              'تعداد اخطارها (بازه)': stItem.warningCount,
              'اخطارهای آموزشی غیبت از ابتدا تا کنون': stItem.allTimeAbsenceWarningCount
            });
          });
        });
      } else if (reportViewMode === 'summary') {
        // Export concise aggregated summary per student
        rows = studentReportList.map((item, idx) => {
          const row: Record<string, any> = {
            'ردیف': idx + 1,
            'نام خانوادگی و نام طلبه': formatStudentDisplayName(item.student, item.student.name),
            'کد ملی': item.student.nationalId || '',
            'پایه تحصیلی': item.student.grade || '',
          };
          if (showSummaryCourseBreakdown) {
            row['خلاصه غیبت‌ها به تفکیک دروس'] = (item as any).compactCourseSummary || 'بدون غیبت';
          }
          row['مجموع غیبت غیرموجه (موثر)'] = item.absentCount;
          row['غیبت معادل تاخیر'] = (item as any).lateConvertedAbsences || 0;
          row['مجموع غیبت موجه'] = item.excusedCount;
          row['کل تاخیرها'] = item.lateCount;
          row['اخطارهای بازه'] = item.warningCount;
          row['اخطارهای آموزشی غیبت از ابتدا تا کنون'] = item.allTimeAbsenceWarningCount;
          return row;
        });
      } else {
        // Export full per-student list
        rows = studentReportList.map((item, idx) => ({
          'ردیف': idx + 1,
          'نام خانوادگی و نام طلبه': formatStudentDisplayName(item.student, item.student.name),
          'کد ملی': item.student.nationalId || '',
          'پایه تحصیلی': item.student.grade || '',
          'کلاس / درس مربوطه': (item as any).programTitleSummary || 'عمومی',
          'تعداد جلسات برگزار شده': item.heldSessionsEnrolled,
          'تعداد حضور': item.presentCount,
          'غیبت غیرموجه (موثر)': item.absentCount,
          'غیبت معادل تاخیر': (item as any).lateConvertedAbsences || 0,
          'غیبت موجه': item.excusedCount,
          'تاخیر در ورود': item.lateCount,
          'نامشخص': item.unspecifiedCount,
          'اخطارهای بازه': item.warningCount,
          'اخطارهای آموزشی غیبت از ابتدا تا کنون': item.allTimeAbsenceWarningCount,
          'درصد حضور': item.heldSessionsEnrolled > 0 ? `${Math.round((item.presentCount / item.heldSessionsEnrolled) * 100)}%` : '۰%'
        }));
      }

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'آمار حضور و غیاب');
      const catTag = reportCourseCategory === 'academic' ? 'دروس_اصلی' : reportCourseCategory === 'counseling' ? 'مشاوره' : reportCourseCategory === 'thursday' ? 'پنجشنبه' : 'تجمیعی';
      const fileName = `گزارش_غیبت_طلاب_${catTag}_${selectedDate.replace(/\//g, '-')}.xlsx`;
      XLSX.writeFile(workbook, fileName);
      showToast('فایل اکسل گزارش با موفقیت دریافت شد.');
    } catch (err) {
      console.error('Export error:', err);
      showToast('خطا در ایجاد فایل اکسل.');
    }
  };

  if (isLoading) {
    return (
      <div className="p-10 flex flex-col items-center justify-center space-y-3 font-vazir" dir="rtl">
        <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs text-slate-500 font-bold">در حال بارگذاری سیستم حضور و غیاب...</p>
      </div>
    );
  }

  return (
    <div
      className="p-3 sm:p-5 lg:p-6 max-w-[1480px] mx-auto space-y-5 font-vazir rounded-3xl bg-gradient-to-b from-slate-100/95 via-slate-100/75 to-indigo-50/40 min-h-[calc(100vh-5rem)]"
      dir="rtl"
    >
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-6 left-1/2 transform -translate-x-1/2 z-50 bg-slate-900 text-white px-5 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold border border-slate-700"
          >
            <CheckCircle2 size={16} className="text-emerald-400" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header Banner - Modern, Compact, High-Positioned */}
      {isAdminMobile && !isOrdinaryStudent ? (
        <div className="space-y-2.5" dir="rtl">
          <MobileSectionHeader
            title={isRepresentative ? 'ثبت حضور و غیاب کلاس' : 'سامانه حضور و غیاب'}
            subtitle={
              isRepresentative
                ? 'ثبت سریع حضور، غیبت و تاخیر طلاب'
                : 'پایش کلاس‌ها، ثبت جلسات، گزارش‌های غیبت و مرخصی'
            }
            icon={<CheckSquare size={20} />}
            variant="indigo"
            primaryAction={
              isRepresentative
                ? {
                    id: 'quick-att',
                    label: 'ثبت سریع حضور و غیاب (۱ کلیک)',
                    icon: <Sparkles size={15} />,
                    tone: 'emerald',
                    onClick: () => setIsQuickAttendanceOpen(true),
                  }
                : undefined
            }
            secondaryActions={
              canManageSettings
                ? [
                    {
                      id: 'att-settings',
                      label: 'تنظیمات مهلت و گزارش‌ها',
                      icon: <SlidersHorizontal size={14} />,
                      tone: 'default',
                      onClick: () => setIsSettingsOpen(true),
                    },
                  ]
                : []
            }
            secondaryLabel="تنظیمات"
          />

          <MobileHorizontalTabs
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as any)}
            tabs={(() => {
              const items: MobileTabOption[] = [];
              if (!isRepresentative) {
                items.push({ id: 'class_status', label: 'وضعیت کلاس‌ها', icon: <LayoutGrid size={14} />, tone: 'emerald' });
              }
              items.push({
                id: 'record',
                label: isRepresentative ? 'ثبت حضور و غیاب' : 'ثبت و ویرایش جلسه',
                icon: <CheckSquare size={14} />,
                tone: 'indigo',
              });
              items.push({
                id: 'report',
                label: isRepresentative ? 'آمار غیبت من' : 'گزارش‌ها و آمار',
                icon: <FileCheck2 size={14} />,
                tone: 'slate',
              });
              if (!isRepresentative) {
                items.push({
                  id: 'representatives_list',
                  label: 'لیست نمایندگان',
                  icon: <Users size={14} />,
                  tone: 'indigo',
                });
              }
              items.push({
                id: 'leave_requests',
                label: 'مرخصی‌ها',
                icon: <CalendarCheck size={14} />,
                badge: leaveRequestsList.filter((r) => r.status === 'pending').length || undefined,
                tone: 'amber',
              });
              return items;
            })()}
          />
        </div>
      ) : (
      <div className="relative rounded-[26px] border border-slate-800/80 bg-gradient-to-bl from-[#0B1224] via-[#101E3A] to-[#172554] text-white shadow-[0_22px_50px_-24px_rgba(15,23,42,0.68)] overflow-hidden">
        {/* Crisp Architectural Geometric Backdrop Pattern (SVG, zero murky glow) */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="att-hero-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(148,163,184,0.35)" strokeWidth="0.7" />
              <circle cx="32" cy="32" r="1.2" fill="rgba(129,140,248,0.6)" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#att-hero-grid)" />
        </svg>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -left-16 h-64 w-64 rounded-full bg-indigo-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-12 h-56 w-56 rounded-full bg-emerald-500/15 blur-3xl"
        />

        {/* Band 1: Executive Title Deck + Live Daily Progress Graphic + Settings Control */}
        <div className="relative px-5 sm:px-7 pt-5 pb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="relative h-12 w-12 rounded-2xl bg-gradient-to-br from-emerald-400 via-teal-500 to-indigo-600 p-[1.5px] shadow-lg shadow-indigo-950/50 shrink-0">
              <div className="h-full w-full rounded-[14px] bg-[#0F1A33] flex items-center justify-center">
                <CheckSquare size={22} className="text-emerald-300" />
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-base sm:text-xl font-black tracking-tight text-white">
                  {isRepresentative
                    ? 'ثبت حضور و غیاب کلاس'
                    : isOrdinaryStudent
                    ? 'کارنامه حضور و غیاب من'
                    : 'حضور و غیاب و پایش کلاس‌ها'}
                </h1>
                {isRepresentative && (
                  <span className="text-[11px] font-bold text-emerald-300">
                    · پنل نماینده کلاس
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-[12.5px] mt-1 font-medium text-slate-300/85 truncate">
                {isRepresentative
                  ? 'ثبت و ویرایش وضعیت حضور، غیبت و تاخیر طلاب کلاس تحت نمایندگی شما'
                  : isOrdinaryStudent
                  ? 'مشاهده وضعیت حضور، تاخیرها، غیبت‌های موجه و غیرموجه شما در دوره‌های آموزشی'
                  : 'مدیریت زنده جلسات روزانه، پایش لحظه‌ای وضعیت ثبت کلاس‌ها، گزارش‌ها و درخواست‌های مرخصی'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap shrink-0">
            {/* Live Daily Completion SVG Gauge (for Managers/Staff) */}
            {!isOrdinaryStudent && !isRepresentative && (() => {
              const dayName = getShamsiDayOfWeekName(selectedDate);
              const hol = getHolidayForDate(selectedDate);
              const activeToday = programs
                .filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted')
                .filter(p => {
                  const days = getProgramDays(p);
                  if (days && days.length > 0) return days.includes(dayName);
                  if (Array.isArray(p.daysOfWeek) && p.daysOfWeek.length > 0) return p.daysOfWeek.includes(dayName as any);
                  return dayName !== 'جمعه' && dayName !== 'پنج‌شنبه';
                });
              const totalToday = activeToday.length;
              const doneToday = activeToday.filter(p => {
                const rec = getConsolidatedSessionLog(attendanceRecords, p.id, selectedDate, p.title);
                return Boolean(rec) || Boolean(hol);
              }).length;
              const pct = totalToday > 0 ? Math.round((doneToday / totalToday) * 100) : 0;
              const ringR = 17;
              const ringC = 2 * Math.PI * ringR;
              const ringOffset = ringC - (pct / 100) * ringC;

              return (
                <div className="flex items-center gap-2.5 pl-3.5 pr-2 py-1.5 rounded-2xl bg-white/[0.07] border border-white/10 backdrop-blur-md">
                  <div className="relative h-10 w-10 shrink-0">
                    <svg viewBox="0 0 42 42" className="h-10 w-10 -rotate-90">
                      <circle cx="21" cy="21" r={ringR} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="4" />
                      <motion.circle
                        cx="21"
                        cy="21"
                        r={ringR}
                        fill="none"
                        stroke={pct >= 90 ? '#34d399' : pct >= 50 ? '#38bdf8' : '#fb7185'}
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray={ringC}
                        initial={{ strokeDashoffset: ringC }}
                        animate={{ strokeDashoffset: ringOffset }}
                        transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </svg>
                    <span className="absolute inset-0 flex items-center justify-center text-[10px] font-mono tabular-nums font-black text-white">
                      {pct}٪
                    </span>
                  </div>
                  <div className="text-right leading-tight">
                    <div className="text-[11px] font-black text-white font-mono tabular-nums">
                      {doneToday} از {totalToday} کلاس
                    </div>
                    <div className="text-[10px] font-medium text-slate-300/80">
                      {dayName} · {selectedDate}
                    </div>
                  </div>
                </div>
              );
            })()}

            {isOrdinaryStudent && studentSelfReportingPrograms.length > 0 && (
              <button
                type="button"
                onClick={() => setIsStudentSelfReportingOpen(true)}
                className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-black shadow-lg shadow-emerald-950/30 flex items-center gap-2 transition-all cursor-pointer active:scale-[0.97]"
              >
                <Sparkles size={15} />
                <span>ثبت خوداظهاری حضور و غیاب</span>
              </button>
            )}

            {!isOrdinaryStudent && isRepresentative && (
              <button
                type="button"
                onClick={() => setIsQuickAttendanceOpen(true)}
                className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-black shadow-lg shadow-emerald-950/30 flex items-center gap-2 transition-all cursor-pointer active:scale-[0.97]"
              >
                <Sparkles size={14} />
                <span>ثبت سریع (۱ کلیک)</span>
              </button>
            )}

            {!isOrdinaryStudent && canManageSettings && (
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="group inline-flex items-center gap-2.5 pl-4 pr-2 py-1.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/15 backdrop-blur-md shadow-sm transition-all duration-200 cursor-pointer active:scale-[0.97]"
                title="تنظیمات مهلت ویرایش، ضوابط تاخیر و گزارش‌ها"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/25 ring-1 ring-indigo-300/30 group-hover:bg-indigo-400/35 transition-colors">
                  <Settings size={15} className="text-indigo-200 group-hover:text-white transition-transform duration-500 group-hover:rotate-90" />
                </span>
                <span className="text-xs font-bold tracking-tight whitespace-nowrap">تنظیمات بخش</span>
              </button>
            )}
          </div>
        </div>

        {/* Band 2: Floating Segmented Navigation Rail with Spring Motion */}
        {!isOrdinaryStudent && (
          <div className="relative px-3 sm:px-5 pb-4 pt-1">
            <nav
              aria-label="ناوبری بخش حضور و غیاب"
              className="p-1.5 rounded-2xl bg-white/[0.07] border border-white/10 backdrop-blur-md flex items-center gap-1.5 overflow-x-auto scrollbar-thin"
            >
              {(() => {
                const pendingLeaveCount = leaveRequestsList.filter(r => r.status === 'pending').length;
                const navItems = [
                  !isRepresentative && {
                    id: 'class_status' as const,
                    label: 'وضعیت کلاس‌ها',
                    icon: LayoutGrid,
                    accentBg: 'bg-emerald-50 text-emerald-700',
                    dotColor: 'bg-emerald-500'
                  },
                  {
                    id: 'record' as const,
                    label: isRepresentative ? 'ثبت حضور و غیاب' : 'ثبت و ویرایش جلسه',
                    icon: CheckSquare,
                    accentBg: 'bg-indigo-50 text-indigo-700',
                    dotColor: 'bg-indigo-500'
                  },
                  {
                    id: 'report' as const,
                    label: isRepresentative ? 'آمار غیبت من' : 'گزارش‌ها و آمار غیبت',
                    icon: FileCheck2,
                    accentBg: 'bg-sky-50 text-sky-700',
                    dotColor: 'bg-sky-500'
                  },
                  !isRepresentative && {
                    id: 'representatives_list' as const,
                    label: 'لیست نمایندگان',
                    icon: Users,
                    accentBg: 'bg-violet-50 text-violet-700',
                    dotColor: 'bg-violet-500'
                  },
                  {
                    id: 'leave_requests' as const,
                    label: 'درخواست‌های مرخصی',
                    icon: CalendarCheck,
                    accentBg: 'bg-amber-50 text-amber-700',
                    dotColor: 'bg-amber-500',
                    badge: pendingLeaveCount > 0 ? pendingLeaveCount : undefined
                  }
                ].filter(Boolean) as Array<{
                  id: 'class_status' | 'record' | 'report' | 'representatives_list' | 'leave_requests';
                  label: string;
                  icon: any;
                  accentBg: string;
                  dotColor: string;
                  badge?: number;
                }>;

                return navItems.map(item => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className={cn(
                        "relative flex-1 min-w-[148px] px-3.5 py-2.5 rounded-xl text-xs sm:text-[13px] transition-colors duration-150 cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white/60",
                        isActive
                          ? "text-slate-950 font-black"
                          : "text-slate-200/85 hover:text-white hover:bg-white/[0.08] font-semibold"
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="attendanceActiveNavPill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-white shadow-[0_8px_22px_-8px_rgba(15,23,42,0.55)]"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={cn(
                          "relative z-10 flex h-7 w-7 items-center justify-center rounded-lg transition-colors shrink-0",
                          isActive ? item.accentBg : "bg-white/10 text-slate-300"
                        )}
                      >
                        <Icon size={15} />
                      </span>
                      <span className="relative z-10">{item.label}</span>
                      {typeof item.badge === 'number' && (
                        <span className="relative z-10 inline-flex items-center justify-center min-w-[19px] h-[19px] px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-black font-mono tabular-nums shadow-sm">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                });
              })()}
            </nav>
          </div>
        )}
      </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: CLASSROOM ATTENDANCE OVERVIEW (وضعیت کلاس‌ها) */}
      {/* ===================================================================== */}
      {activeTab === 'class_status' && !isOrdinaryStudent && !isRepresentative && (() => {
        // Date helpers
        const getOffsetShamsiDate = (offsetDays: number) => {
          try {
            const todayStr = getTodayShamsi();
            const dt = shamsiToDate(todayStr);
            dt.setDate(dt.getDate() + offsetDays);
            return dateToShamsi(dt);
          } catch {
            return getTodayShamsi();
          }
        };

        const handlePrevDay = () => {
          try {
            const dt = shamsiToDate(selectedDate);
            dt.setDate(dt.getDate() - 1);
            setSelectedDate(dateToShamsi(dt));
          } catch {}
        };

        const handleNextDay = () => {
          try {
            const dt = shamsiToDate(selectedDate);
            dt.setDate(dt.getDate() + 1);
            setSelectedDate(dateToShamsi(dt));
          } catch {}
        };

        // Get day of week name
        const currentDayName = getShamsiDayOfWeekName(selectedDate);

        // Filter programs scheduled for currentDayName (Class Representatives only see their own assigned classes)
        const availablePrograms = isRepresentative 
          ? representativePrograms 
          : programs.filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted');
        const scheduledOnDate = availablePrograms.filter(p => {
          const days = getProgramDays(p);
          if (days && days.length > 0) {
            return days.includes(currentDayName);
          }
          if (Array.isArray(p.daysOfWeek) && p.daysOfWeek.length > 0) {
            return p.daysOfWeek.includes(currentDayName as any);
          }
          // Fallback: Saturday to Wednesday
          return currentDayName !== 'جمعه' && currentDayName !== 'پنج‌شنبه';
        });

        // Crisp status beacon lamp (light-mode executive colors, zero pink/charcoal)
        const renderStatusLamp = (
          statusKey: 'recorded' | 'substitute' | 'cancelled' | 'holiday' | 'pending',
          size: 'sm' | 'md' = 'md'
        ) => {
          const dim = size === 'sm' ? 'h-2 w-2' : 'h-2.5 w-2.5';
          const core =
            statusKey === 'recorded'
              ? 'bg-emerald-600'
              : statusKey === 'substitute'
              ? 'bg-sky-600'
              : statusKey === 'cancelled' || statusKey === 'holiday'
              ? 'bg-amber-500'
              : 'bg-red-600';
          const ring =
            statusKey === 'pending'
              ? 'bg-red-500/55 animate-ping motion-reduce:animate-none'
              : '';

          return (
            <span className={cn('relative inline-flex shrink-0 items-center justify-center', dim)} aria-hidden="true">
              {ring && <span className={cn('absolute inline-flex h-full w-full rounded-full', ring)} />}
              <span className={cn('relative inline-flex h-full w-full rounded-full', core)} />
            </span>
          );
        };

        // Light Swiss-Executive status tokens — pure white body, crisp colored right rail (RTL), zero charcoal/pink
        const getStatusCardData = (prog: any) => {
          const hol = getHolidayForDate(selectedDate);
          const rec = getConsolidatedSessionLog(attendanceRecords, prog.id, selectedDate, prog.title);

          if (rec) {
            if (rec.isCancelled) {
              const paidTag = rec.isPaidCancellation ? ' · با حق‌الزحمه' : '';
              const typePrefix = rec.cancellationType ? `${rec.cancellationType}: ` : '';
              return {
                statusKey: 'cancelled' as const,
                badgeText: rec.isPaidCancellation ? 'تعطیل · با حق‌الزحمه' : 'تعطیل',
                shortLabel: 'تعطیل',
                statusText: 'text-amber-800',
                railBorder: 'border-r-amber-500',
                cardBorder: 'border-slate-200/95 hover:border-amber-300 hover:shadow-[0_12px_28px_-14px_rgba(217,119,6,0.28)]',
                iconTile: 'bg-amber-50 text-amber-700 border-amber-200/80',
                ringStroke: '#d97706',
                description: `${typePrefix}${rec.cancellationReason || 'عدم تشکیل جلسه'}${paidTag}`,
                isPaid: Boolean(rec.isPaidCancellation),
                presentCount: 0,
                absentCount: 0,
                lateCount: 0,
                totalCount: 0,
                substituteName: '',
                notes: ''
              };
            }

            if (rec.hasSubstituteTeacher) {
              return {
                statusKey: 'substitute' as const,
                badgeText: 'استاد جایگزین',
                shortLabel: 'جایگزین',
                statusText: 'text-sky-800',
                railBorder: 'border-r-sky-600',
                cardBorder: 'border-slate-200/95 hover:border-sky-300 hover:shadow-[0_12px_28px_-14px_rgba(2,132,199,0.26)]',
                iconTile: 'bg-sky-50 text-sky-700 border-sky-200/80',
                ringStroke: '#0284c7',
                substituteName: rec.substituteTeacherName || 'تعیین نشده',
                notes: rec.substituteTeacherNotes || '',
                description: '',
                isPaid: false,
                presentCount: 0,
                absentCount: 0,
                lateCount: 0,
                totalCount: 0
              };
            }

            const presentCount = rec.students && rec.students.length > 0
              ? rec.students.filter((s: any) => s.status === 'present').length
              : (rec.presentCount !== undefined ? Number(rec.presentCount) : 0);
            const absentCount = rec.students && rec.students.length > 0
              ? rec.students.filter((s: any) => s.status === 'absent').length
              : (rec.absentCount !== undefined ? Number(rec.absentCount) : 0);
            const lateCount = rec.students && rec.students.length > 0
              ? rec.students.filter((s: any) => s.status === 'late').length
              : (rec.lateCount !== undefined ? Number(rec.lateCount) : 0);
            const totalCount = rec.students?.length || (presentCount + absentCount + lateCount);

            return {
              statusKey: 'recorded' as const,
              badgeText: 'ثبت‌شده',
              shortLabel: 'ثبت‌شده',
              statusText: 'text-emerald-800',
              railBorder: 'border-r-emerald-600',
              cardBorder: 'border-slate-200/95 hover:border-emerald-300 hover:shadow-[0_12px_28px_-14px_rgba(5,150,105,0.24)]',
              iconTile: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
              ringStroke: '#059669',
              presentCount,
              absentCount,
              lateCount,
              totalCount,
              description: '',
              isPaid: false,
              substituteName: '',
              notes: ''
            };
          }

          if (hol) {
            return {
              statusKey: 'holiday' as const,
              badgeText: hol.isPaidHoliday ? 'تعطیل · با حق‌الزحمه' : 'تعطیل تقویمی',
              shortLabel: 'تعطیل',
              statusText: 'text-amber-800',
              railBorder: 'border-r-amber-500',
              cardBorder: 'border-slate-200/95 hover:border-amber-300 hover:shadow-[0_12px_28px_-14px_rgba(217,119,6,0.28)]',
              iconTile: 'bg-amber-50 text-amber-700 border-amber-200/80',
              ringStroke: '#d97706',
              description: hol.title,
              isPaid: Boolean(hol.isPaidHoliday),
              presentCount: 0,
              absentCount: 0,
              lateCount: 0,
              totalCount: 0,
              substituteName: '',
              notes: ''
            };
          }

          return {
            statusKey: 'pending' as const,
            badgeText: 'در انتظار ثبت',
            shortLabel: 'ثبت‌نشده',
            statusText: 'text-red-700',
            railBorder: 'border-r-red-600',
            cardBorder: 'border-slate-200/95 hover:border-red-300 hover:shadow-[0_12px_28px_-14px_rgba(220,38,38,0.22)]',
            iconTile: 'bg-slate-50 text-red-700 border-slate-200',
            ringStroke: '#dc2626',
            description: '',
            isPaid: false,
            presentCount: 0,
            absentCount: 0,
            lateCount: 0,
            totalCount: 0,
            substituteName: '',
            notes: ''
          };
        };

        // Base scheduled programs on this date filtered by grade and search query (before color filter)
        const basePrograms = scheduledOnDate.filter(p => {
          if (classStatusGradeFilter !== 'all' && !matchesGradeFilter(p.grade, classStatusGradeFilter)) {
            return false;
          }
          if (classStatusSearchQuery.trim()) {
            const q = classStatusSearchQuery.toLowerCase().trim();
            const matchTitle = p.title?.toLowerCase().includes(q);
            const matchTeacher = p.teacherName?.toLowerCase().includes(q);
            const resolvedRoom = getProgramRoomForDay(p, currentDayName);
            const matchRoom =
              resolvedRoom.toLowerCase().includes(q) ||
              p.classroomTitle?.toLowerCase().includes(q) ||
              p.location?.toLowerCase().includes(q) ||
              p.madrasRoom?.toLowerCase().includes(q) ||
              p.classroom?.toLowerCase().includes(q);
            if (!matchTitle && !matchTeacher && !matchRoom) return false;
          }
          return true;
        });

        // Accurate stats metrics calculated across all matching classes in this day
        let totalRec = 0;
        let totalSub = 0;
        let totalCanc = 0;
        let totalPend = 0;

        basePrograms.forEach(p => {
          const st = getStatusCardData(p);
          if (st.statusKey === 'recorded') totalRec++;
          else if (st.statusKey === 'substitute') totalSub++;
          else if (st.statusKey === 'cancelled' || st.statusKey === 'holiday') totalCanc++;
          else if (st.statusKey === 'pending') totalPend++;
        });

        // Apply Card Color / Status Filter & Attendance Method Filter
        const filteredPrograms = basePrograms.filter(p => {
          if (attendanceMethodFilter === 'self_reporting' && p.attendanceType !== 'self_reporting') {
            return false;
          }
          if (attendanceMethodFilter === 'representative' && p.attendanceType === 'self_reporting') {
            return false;
          }

          if (classStatusColorFilter === 'all') return true;
          const st = getStatusCardData(p);
          if (classStatusColorFilter === 'recorded') return st.statusKey === 'recorded';
          if (classStatusColorFilter === 'substitute') return st.statusKey === 'substitute';
          if (classStatusColorFilter === 'cancelled') return st.statusKey === 'cancelled' || st.statusKey === 'holiday';
          if (classStatusColorFilter === 'pending') return st.statusKey === 'pending';
          return true;
        });

        // Separate Self-Reporting, Regular Academic, and Regular Counseling programs (اصلاح ۳)
        const isSelfReportingProg = (p: any) => p.attendanceType === 'self_reporting' || Boolean((p as any).isSelfReporting);

        const selfReportingProgs = filteredPrograms.filter(isSelfReportingProg);

        const academicProgs = filteredPrograms.filter(p => 
          !isSelfReportingProg(p) &&
          !p.isCounseling && 
          p.category !== 'counseling' && 
          p.type !== 'counseling' && 
          !p.title?.includes('مشاوره') && 
          !p.grade?.includes('مشاوره')
        );

        const counselingProgs = filteredPrograms.filter(p => 
          !isSelfReportingProg(p) &&
          (p.isCounseling || 
          p.category === 'counseling' || 
          p.type === 'counseling' || 
          p.title?.includes('مشاوره') || 
          p.grade?.includes('مشاوره'))
        );

        // Grade options extracted dynamically
        const gradeOptions = Array.from(new Set(programs.map(p => p.grade).filter(Boolean))).sort();

        return (
          <div className="space-y-4">
            {/* Elevated Operational Command Deck */}
            <div className="bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200/90 shadow-[0_8px_24px_-16px_rgba(15,23,42,0.18)] overflow-hidden">
              {/* Row 1: Date Controls & Tactile Status Filter Matrix */}
              <div className="px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                {/* Date Navigator */}
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 pl-2.5 border-l border-slate-200">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11.5px] font-black whitespace-nowrap">
                      {currentDayName}
                    </span>
                    <button
                      type="button"
                      onClick={handlePrevDay}
                      className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-950 transition-colors flex items-center justify-center cursor-pointer"
                      title="روز قبل"
                    >
                      <ChevronRight size={16} />
                    </button>
                    <div className="w-36 sm:w-40">
                      <ShamsiDatePicker
                        value={selectedDate}
                        onChange={(d) => setSelectedDate(d)}
                        label=""
                        placeholder="انتخاب تاریخ"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleNextDay}
                      className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-950 transition-colors flex items-center justify-center cursor-pointer"
                      title="روز بعد"
                    >
                      <ChevronLeft size={16} />
                    </button>
                  </div>

                  {/* Quick Jump Buttons */}
                  <div className="flex items-center gap-1 overflow-x-auto scrollbar-thin">
                    {[
                      { label: 'امروز', date: getTodayShamsi() },
                      { label: 'دیروز', date: getOffsetShamsiDate(-1) },
                      { label: 'پریروز', date: getOffsetShamsiDate(-2) },
                      { label: '۳ روز قبل', date: getOffsetShamsiDate(-3) },
                      { label: 'هفته قبل', date: getOffsetShamsiDate(-7) }
                    ].map(item => {
                      const isSel = item.date === selectedDate;
                      return (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => setSelectedDate(item.date)}
                          className={cn(
                            "px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer",
                            isSel
                              ? "bg-indigo-600 text-white shadow-sm shadow-indigo-500/25"
                              : "bg-slate-100/80 text-slate-600 hover:bg-slate-200/80 hover:text-slate-950"
                          )}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Tactile Status Filter Tiles */}
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-thin shrink-0">
                  {[
                    { key: 'all' as const, label: 'همه', count: basePrograms.length, dot: null, idleClass: 'bg-slate-100 text-slate-800 border-slate-300/80 hover:bg-slate-200/80', activeClass: 'bg-slate-950 text-white border-slate-950 shadow-sm' },
                    { key: 'recorded' as const, label: 'ثبت‌شده', count: totalRec, dot: 'bg-emerald-600', idleClass: 'bg-white text-emerald-900 border-slate-300/80 hover:border-emerald-600 hover:bg-emerald-50/50', activeClass: 'bg-emerald-700 text-white border-emerald-700 shadow-sm' },
                    { key: 'substitute' as const, label: 'جایگزین', count: totalSub, dot: 'bg-sky-600', idleClass: 'bg-white text-sky-900 border-slate-300/80 hover:border-sky-600 hover:bg-sky-50/50', activeClass: 'bg-sky-700 text-white border-sky-700 shadow-sm' },
                    { key: 'cancelled' as const, label: 'تعطیل', count: totalCanc, dot: 'bg-amber-600', idleClass: 'bg-white text-amber-900 border-slate-300/80 hover:border-amber-600 hover:bg-amber-50/50', activeClass: 'bg-amber-600 text-white border-amber-600 shadow-sm' },
                    { key: 'pending' as const, label: 'ثبت‌نشده', count: totalPend, dot: 'bg-red-700', idleClass: 'bg-white text-red-900 border-slate-300/80 hover:border-red-700 hover:bg-red-50/50', activeClass: 'bg-red-800 text-white border-red-800 shadow-sm' }
                  ].map(chip => {
                    const isActive = classStatusColorFilter === chip.key;
                    return (
                      <motion.button
                        key={chip.key}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => setClassStatusColorFilter(chip.key === 'all' ? 'all' : (isActive ? 'all' : chip.key))}
                        className={cn(
                          "px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0",
                          isActive ? chip.activeClass : chip.idleClass
                        )}
                      >
                        {chip.dot && !isActive && <span className={cn('h-2 w-2 rounded-full shrink-0', chip.dot)} aria-hidden="true" />}
                        <span>{chip.label}</span>
                        <span
                          className={cn(
                            "font-mono tabular-nums font-black px-1.5 py-0.5 rounded text-[10px] leading-none",
                            isActive ? "bg-white/20 text-white" : "bg-slate-100 text-slate-900"
                          )}
                        >
                          {chip.count}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Animated Full-Width Daily Status Distribution Bar */}
              {basePrograms.length > 0 && (
                <div className="h-1.5 w-full bg-slate-200 flex overflow-hidden" aria-hidden="true">
                  {totalRec > 0 && (
                    <motion.div
                      className="h-full bg-emerald-600 origin-right"
                      initial={{ width: 0 }}
                      animate={{ width: `${(totalRec / basePrograms.length) * 100}%` }}
                      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                    />
                  )}
                  {totalSub > 0 && (
                    <motion.div
                      className="h-full bg-sky-600 origin-right"
                      initial={{ width: 0 }}
                      animate={{ width: `${(totalSub / basePrograms.length) * 100}%` }}
                      transition={{ duration: 0.5, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
                    />
                  )}
                  {totalCanc > 0 && (
                    <motion.div
                      className="h-full bg-amber-500 origin-right"
                      initial={{ width: 0 }}
                      animate={{ width: `${(totalCanc / basePrograms.length) * 100}%` }}
                      transition={{ duration: 0.5, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
                    />
                  )}
                  {totalPend > 0 && (
                    <motion.div
                      className="h-full bg-red-700 origin-right"
                      initial={{ width: 0 }}
                      animate={{ width: `${(totalPend / basePrograms.length) * 100}%` }}
                      transition={{ duration: 0.5, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
                    />
                  )}
                </div>
              )}

              {/* Row 2: Search, Select Filters, Animated Category & Density Switchers */}
              <div className="px-4 py-2.5 bg-slate-50/90 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 flex-wrap flex-1">
                  <div className="relative min-w-[200px] flex-1 max-w-sm">
                    <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={classStatusSearchQuery}
                      onChange={(e) => setClassStatusSearchQuery(e.target.value)}
                      placeholder="جستجوی درس، استاد یا مدرس..."
                      className="w-full pl-8 pr-9 py-1.5 bg-white border border-slate-200/90 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
                    />
                    {classStatusSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setClassStatusSearchQuery('')}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>

                  <select
                    value={classStatusGradeFilter}
                    onChange={(e) => setClassStatusGradeFilter(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200/90 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="all">همه پایه‌ها</option>
                    {gradeOptions.map(g => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                  </select>

                  <select
                    value={attendanceMethodFilter}
                    onChange={(e) => setAttendanceMethodFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 bg-white border border-slate-200/90 rounded-xl text-xs font-bold text-slate-700 focus:outline-none focus:border-indigo-500 cursor-pointer"
                  >
                    <option value="all">همه روش‌های ثبت</option>
                    <option value="representative">دارای نماینده</option>
                    <option value="self_reporting">خوداظهاری</option>
                  </select>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {/* Animated Category Segmented Control */}
                  <div className="p-1 bg-slate-200/80 rounded-xl inline-flex items-center gap-0.5">
                    {[
                      { key: 'all' as const, label: 'همه', count: filteredPrograms.length },
                      { key: 'academic' as const, label: 'درسی', count: academicProgs.length },
                      { key: 'counseling' as const, label: 'مشاوره', count: counselingProgs.length }
                    ].map(tab => {
                      const isActive = classStatusCategoryTab === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setClassStatusCategoryTab(tab.key)}
                          className={cn(
                            "relative px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1",
                            isActive ? "text-slate-950" : "text-slate-600 hover:text-slate-900"
                          )}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="classStatusCategoryPill"
                              transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                              className="absolute inset-0 rounded-lg bg-white shadow-xs"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10">{tab.label}</span>
                          <span className="relative z-10 font-mono tabular-nums text-[10px] opacity-65">{tab.count}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Animated Sort Order Switcher (Default: Persian Alphabetical) */}
                  <div className="p-1 bg-slate-200/80 rounded-xl inline-flex items-center gap-0.5" role="group" aria-label="ترتیب نمایش کلاس‌ها">
                    {[
                      { key: 'alpha' as const, label: 'الفبا', icon: ArrowDownAZ, title: 'مرتب‌سازی بر اساس حروف الفبا' },
                      { key: 'time' as const, label: 'ساعت', icon: Clock, title: 'مرتب‌سازی بر اساس ساعت برگزاری' }
                    ].map(opt => {
                      const OptIcon = opt.icon;
                      const isActive = classStatusSortBy === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setClassStatusSortBy(opt.key);
                            localStorage.setItem('attendance_sort_by_v1', opt.key);
                          }}
                          className={cn(
                            "relative px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap",
                            isActive ? "text-white" : "text-slate-600 hover:text-slate-900"
                          )}
                          title={opt.title}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="classStatusSortPill"
                              transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                              className="absolute inset-0 rounded-lg bg-blue-600 shadow-xs"
                              aria-hidden="true"
                            />
                          )}
                          <OptIcon size={12} className="relative z-10" />
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Animated Dual-Mode View Density Switcher (Defaults to Compact) */}
                  <div className="p-1 bg-slate-200/80 rounded-xl inline-flex items-center gap-0.5" role="group" aria-label="تراکم نمایش کارت‌ها">
                    {[
                      { key: true, label: 'متراکم', icon: LayoutGrid, title: 'نمای متراکم (پیش‌فرض)' },
                      { key: false, label: 'گسترده', icon: Rows3, title: 'نمای گسترده با جزئیات بیشتر' }
                    ].map(opt => {
                      const OptIcon = opt.icon;
                      const isActive = isCompactView === opt.key;
                      return (
                        <button
                          key={String(opt.key)}
                          type="button"
                          onClick={() => {
                            setIsCompactView(opt.key);
                            localStorage.setItem('attendance_compact_view_v2', String(opt.key));
                          }}
                          className={cn(
                            "relative px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap",
                            isActive ? "text-white" : "text-slate-600 hover:text-slate-900"
                          )}
                          title={opt.title}
                        >
                          {isActive && (
                            <motion.span
                              layoutId="classStatusDensityPill"
                              transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                              className="absolute inset-0 rounded-lg bg-blue-600 shadow-xs"
                              aria-hidden="true"
                            />
                          )}
                          <OptIcon size={12} className="relative z-10" />
                          <span className="relative z-10">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Empty State */}
            {filteredPrograms.length === 0 && (
              <div className="bg-white rounded-2xl p-12 border border-slate-200/85 text-center space-y-2.5">
                <CalendarIcon size={36} className="mx-auto text-slate-300" />
                <h3 className="text-sm font-black text-slate-900">هیچ کلاسی برای نمایش در این روز وجود ندارد</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  طبق برنامه هفتگی، برای روز «{currentDayName}» ({selectedDate}) با فیلترهای فعلی کلاسی ثبت نشده است.
                </p>
              </div>
            )}

            {/* Sculpted Graphical Class Status Cards with Animated Gauges & Staggered Motion */}
            {(() => {
              const renderMiniRingGauge = (pct: number, strokeColor: string, size = 34) => {
                const sw = size >= 44 ? 4.5 : 3.5;
                const r = (size - sw * 2) / 2;
                const c = 2 * Math.PI * r;
                const offset = c - (Math.max(0, Math.min(100, pct)) / 100) * c;
                return (
                  <div className="relative shrink-0" style={{ width: size, height: size }}>
                    <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90">
                      <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={r}
                        fill="none"
                        stroke="rgba(15,23,42,0.08)"
                        strokeWidth={sw}
                      />
                      <motion.circle
                        cx={size / 2}
                        cy={size / 2}
                        r={r}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={sw}
                        strokeLinecap="round"
                        strokeDasharray={c}
                        initial={{ strokeDashoffset: c }}
                        animate={{ strokeDashoffset: offset }}
                        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </svg>
                    <span
                      className={cn(
                        "absolute inset-0 flex items-center justify-center font-mono tabular-nums font-black text-slate-900 leading-none",
                        size >= 44 ? "text-[11px]" : "text-[9px]"
                      )}
                    >
                      {pct}٪
                    </span>
                  </div>
                );
              };

              const renderStatusGraphicBadge = (
                statusKey: 'recorded' | 'substitute' | 'cancelled' | 'holiday' | 'pending',
                iconTileClass: string,
                size: 'sm' | 'md' = 'sm'
              ) => {
                const box = size === 'sm' ? 'h-9 w-9 rounded-lg' : 'h-12 w-12 rounded-xl';
                const iconSize = size === 'sm' ? 16 : 20;
                const IconComp =
                  statusKey === 'substitute'
                    ? UserCheck2
                    : statusKey === 'cancelled' || statusKey === 'holiday'
                    ? CalendarCheck
                    : statusKey === 'pending'
                    ? Clock3
                    : CheckCircle2;

                return (
                  <div className={cn("border flex items-center justify-center shrink-0 shadow-xs", box, iconTileClass)}>
                    <IconComp size={iconSize} strokeWidth={2.2} />
                  </div>
                );
              };

              const renderClassStatusCard = (
                prog: any,
                kind: 'academic' | 'counseling' | 'self_reporting',
                animIndex: number
              ) => {
                const st = getStatusCardData(prog);
                const totalAtt = st.presentCount + st.absentCount + st.lateCount;
                const presenceRate = totalAtt > 0 ? Math.round((st.presentCount / totalAtt) * 100) : 0;
                const presentPct = totalAtt > 0 ? (st.presentCount / totalAtt) * 100 : 0;
                const latePct = totalAtt > 0 ? (st.lateCount / totalAtt) * 100 : 0;
                const absentPct = totalAtt > 0 ? (st.absentCount / totalAtt) * 100 : 0;
                const teacherLabel = kind === 'counseling' ? 'مشاور' : 'استاد';
                const teacherInfo = getProgramTeacherInfo(prog);
                const timeLabel = getProgramTimeLabel(prog);
                const gradeLabel = prog.grade || (kind === 'counseling' ? 'مشاوره' : kind === 'self_reporting' ? 'خوداظهاری' : 'عمومی');
                const rawRoom =
                  getProgramRoomForDay(prog, currentDayName) ||
                  prog.classroomTitle ||
                  prog.location ||
                  prog.madrasRoom ||
                  prog.classroom ||
                  '';
                const cleanRoom = String(rawRoom).trim().replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
                const roomLabel = cleanRoom
                  ? (/^(کلاس|مدرس|مَدرَس|اتاق|سالن|تالار|حسینیه)/.test(cleanRoom)
                      ? cleanRoom
                      : `کلاس ${cleanRoom}`)
                  : '';
                const repInfo = kind === 'self_reporting' ? { name: '', phone: '' } : getProgramRepInfo(prog);
                const isRepCopied = copiedRepKey === prog.id;
                const isTeacherCopied = copiedTeacherKey === prog.id;
                const staggerDelay = Math.min(animIndex * 0.022, 0.22);

                const openRecord = () => {
                  setSelectedProgramId(prog.id);
                  setActiveTab('record');
                };

                // COMPACT MODE (DEFAULT) — Light Swiss-Executive Architectural Card (zero charcoal, zero pink)
                if (isCompactView) {
                  return (
                    <motion.div
                      key={`${selectedDate}-${prog.id}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={{ y: -2 }}
                      whileTap={{ scale: 0.99 }}
                      transition={{
                        duration: 0.22,
                        delay: staggerDelay,
                        ease: [0.16, 1, 0.3, 1],
                        y: { type: 'spring', stiffness: 460, damping: 32 }
                      }}
                      role="button"
                      tabIndex={0}
                      onClick={openRecord}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRecord(); } }}
                      className={cn(
                        "group relative rounded-xl bg-white border border-r-[4px] overflow-hidden flex flex-col justify-between text-right cursor-pointer shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_-6px_rgba(15,23,42,0.08)] transition-[border-color,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
                        st.cardBorder,
                        st.railBorder
                      )}
                    >
                      <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                        {/* Row 1: Light Status Indicator + Time Chip */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {renderStatusLamp(st.statusKey, 'sm')}
                            <span className={cn("text-[10.5px] font-black truncate tracking-tight", st.statusText)}>
                              {st.shortLabel}
                            </span>
                            {st.isPaid && (
                              <span className="text-[9px] font-black text-emerald-700 shrink-0" title="با حق‌الزحمه">
                                · حق‌الزحمه
                              </span>
                            )}
                          </div>
                          <span
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100/90 border border-slate-200/75 text-[10px] font-mono tabular-nums font-bold text-slate-700 shrink-0 whitespace-nowrap"
                            title={timeLabel ? `ساعت برگزاری: ${timeLabel}` : 'ساعت برگزاری ثبت نشده'}
                          >
                            <Clock size={9.5} className="text-slate-500 shrink-0" />
                            <span>{timeLabel || 'نامشخص'}</span>
                          </span>
                        </div>

                        {/* Row 2: Course Title + Classroom Room + Gauge/Status Icon */}
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1 space-y-1">
                            <h4
                              className="text-[13px] font-black text-slate-900 group-hover:text-blue-700 transition-colors line-clamp-1 leading-snug"
                              title={prog.title}
                            >
                              {prog.title}
                            </h4>
                            <div
                              className={cn(
                                "inline-flex items-center gap-1 text-[10.5px] max-w-full",
                                roomLabel ? "text-slate-600 font-bold" : "text-slate-400 font-medium"
                              )}
                              title={roomLabel ? `محل برگزاری: ${roomLabel}` : 'شماره کلاس ثبت نشده است'}
                            >
                              <Building2 size={10.5} className={cn("shrink-0", roomLabel ? "text-blue-600/80" : "text-slate-300")} />
                              <span className="truncate">{roomLabel || 'شماره کلاس نامشخص'}</span>
                            </div>
                          </div>

                          {st.statusKey === 'recorded'
                            ? renderMiniRingGauge(presenceRate, st.ringStroke, 38)
                            : renderStatusGraphicBadge(st.statusKey, st.iconTile, 'sm')}
                        </div>

                        {/* Row 3: Telemetry / Status Strip */}
                        <div>
                          {st.statusKey === 'recorded' && (
                            <div className="rounded-lg bg-slate-50/90 border border-slate-100 px-2 py-1.5 space-y-1.5">
                              <div className="h-1.5 w-full rounded-full bg-slate-200/90 overflow-hidden flex">
                                {presentPct > 0 && (
                                  <motion.div
                                    className="h-full bg-emerald-600 origin-right"
                                    initial={{ scaleX: 0 }}
                                    animate={{ scaleX: 1 }}
                                    transition={{ duration: 0.45, delay: staggerDelay + 0.06, ease: [0.16, 1, 0.3, 1] }}
                                    style={{ width: `${presentPct}%` }}
                                  />
                                )}
                                {latePct > 0 && (
                                  <motion.div
                                    className="h-full bg-amber-500 origin-right"
                                    initial={{ scaleX: 0 }}
                                    animate={{ scaleX: 1 }}
                                    transition={{ duration: 0.45, delay: staggerDelay + 0.11, ease: [0.16, 1, 0.3, 1] }}
                                    style={{ width: `${latePct}%` }}
                                  />
                                )}
                                {absentPct > 0 && (
                                  <motion.div
                                    className="h-full bg-red-600 origin-right"
                                    initial={{ scaleX: 0 }}
                                    animate={{ scaleX: 1 }}
                                    transition={{ duration: 0.45, delay: staggerDelay + 0.16, ease: [0.16, 1, 0.3, 1] }}
                                    style={{ width: `${absentPct}%` }}
                                  />
                                )}
                              </div>
                              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                                <span className="text-emerald-700 font-black">{st.presentCount}<span className="font-vazir font-medium text-slate-500"> ح</span></span>
                                <span className={cn("font-black", st.absentCount > 0 ? "text-red-700" : "text-slate-400")}>{st.absentCount}<span className="font-vazir font-medium text-slate-500"> غ</span></span>
                                <span className={cn("font-black", st.lateCount > 0 ? "text-amber-700" : "text-slate-400")}>{st.lateCount}<span className="font-vazir font-medium text-slate-500"> ت</span></span>
                              </div>
                            </div>
                          )}

                          {st.statusKey === 'substitute' && (
                            <div className="rounded-lg bg-sky-50/80 border border-sky-200/70 px-2.5 py-1.5 text-[10.5px] font-bold text-sky-900 truncate" title={`جایگزین: ${st.substituteName}`}>
                              جایگزین: {st.substituteName}
                            </div>
                          )}

                          {(st.statusKey === 'cancelled' || st.statusKey === 'holiday') && (
                            <div className="rounded-lg bg-amber-50/80 border border-amber-200/70 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-900 truncate" title={st.description}>
                              {st.description}
                            </div>
                          )}

                          {st.statusKey === 'pending' && (
                            <div className="rounded-lg bg-slate-50 border border-slate-200/90 group-hover:border-blue-600 group-hover:bg-blue-600 transition-all duration-150 px-2.5 py-1.5 text-[10.5px] font-black text-slate-700 group-hover:text-white flex items-center justify-between">
                              <span>{kind === 'self_reporting' ? 'منتظر خوداظهاری' : 'ثبت حضور و غیاب'}</span>
                              <ArrowUpLeft size={12} className="transition-transform duration-150 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5" />
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Row 4: Clean Light Directory Footer (Teacher + Phone | Rep Copy + Quick Status) */}
                      <div className="px-3 py-2 bg-slate-50/65 border-t border-slate-100 space-y-1.5">
                        {/* Teacher + clickable phone */}
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[10.5px] font-bold text-slate-800 truncate min-w-0" title={`${teacherLabel}: ${teacherInfo.name}`}>
                            {teacherInfo.name}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleCopyTeacherPhone(prog, e)}
                            title={teacherInfo.phone ? `کلیک برای کپی شماره مدرس: ${teacherInfo.phone}` : 'شماره همراهی برای مدرس ثبت نشده است'}
                            className={cn(
                              "inline-flex items-center gap-1 shrink-0 text-[9.5px] font-mono tabular-nums font-bold rounded px-1.5 py-0.5 transition-colors cursor-pointer",
                              isTeacherCopied
                                ? "bg-emerald-100 text-emerald-800"
                                : teacherInfo.phone
                                ? "bg-white border border-slate-200/85 text-slate-600 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50/60"
                                : "text-slate-400 font-vazir font-medium"
                            )}
                          >
                            {isTeacherCopied ? (
                              <>
                                <Check size={9.5} className="shrink-0 text-emerald-700" />
                                <span className="font-vazir">کپی شد</span>
                              </>
                            ) : (
                              <>
                                <Phone size={9} className="shrink-0 opacity-65" />
                                <span dir="ltr">{teacherInfo.phone || 'بدون شماره'}</span>
                              </>
                            )}
                          </button>
                        </div>

                        {/* Rep (copy phone) + Quick Status */}
                        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-200/55">
                          {kind !== 'self_reporting' ? (
                            <button
                              type="button"
                              onClick={(e) => handleCopyRepPhone(prog, e)}
                              title={repInfo.phone ? `کلیک برای کپی شماره نماینده: ${repInfo.phone}` : 'شماره همراهی برای نماینده ثبت نشده است'}
                              className={cn(
                                "min-w-0 inline-flex items-center gap-1 text-[10px] font-semibold transition-colors cursor-pointer rounded px-1 -mr-1 py-0.5",
                                isRepCopied
                                  ? "text-emerald-800 bg-emerald-100"
                                  : repInfo.phone
                                  ? "text-slate-600 hover:text-blue-700 hover:bg-blue-50/70"
                                  : "text-slate-400"
                              )}
                            >
                              {isRepCopied ? (
                                <>
                                  <Check size={10} className="shrink-0 text-emerald-700" />
                                  <span className="truncate">کپی شد</span>
                                </>
                              ) : (
                                <>
                                  <User size={9.5} className="shrink-0 text-slate-400" />
                                  <span className="truncate">{repInfo.name}</span>
                                  {repInfo.phone && (
                                    <Copy size={8.5} className="shrink-0 text-slate-400 group-hover:text-blue-600 transition-colors" />
                                  )}
                                </>
                              )}
                            </button>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-700 truncate">خوداظهاری</span>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setQuickStatusModal({ prog, initialMode: st.statusKey });
                            }}
                            className="h-6 w-6 rounded-md bg-white hover:bg-blue-600 text-slate-500 hover:text-white border border-slate-200/90 hover:border-blue-600 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
                            title="تغییر سریع وضعیت"
                            aria-label="تغییر سریع وضعیت"
                          >
                            <SlidersHorizontal size={11} />
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  );
                }

                // EXPANDED MODE — Light Swiss-Executive Dossier Card (zero charcoal, zero pink)
                return (
                  <motion.div
                    key={`${selectedDate}-${prog.id}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    whileHover={{ y: -2 }}
                    transition={{
                      duration: 0.24,
                      delay: staggerDelay,
                      ease: [0.16, 1, 0.3, 1],
                      y: { type: 'spring', stiffness: 420, damping: 32 }
                    }}
                    className={cn(
                      "group relative rounded-2xl bg-white border border-r-[4px] overflow-hidden flex flex-col justify-between shadow-[0_2px_6px_-2px_rgba(15,23,42,0.06),0_10px_24px_-14px_rgba(15,23,42,0.12)] transition-[border-color,box-shadow] duration-200",
                      st.cardBorder,
                      st.railBorder
                    )}
                  >
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
                      {/* Row 1: Light Status Label + Crisp Time Chip */}
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                        <div className="flex items-center gap-2 min-w-0">
                          {renderStatusLamp(st.statusKey, 'md')}
                          <span className={cn("text-[11.5px] font-black truncate", st.statusText)}>
                            {st.badgeText}
                          </span>
                        </div>
                        <span
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 text-[11px] font-mono tabular-nums font-bold text-slate-700 shrink-0 whitespace-nowrap"
                          title={timeLabel ? `ساعت برگزاری: ${timeLabel}` : 'ساعت برگزاری ثبت نشده'}
                        >
                          <Clock size={11.5} className="text-slate-500 shrink-0" />
                          <span>{timeLabel || 'ساعت نامشخص'}</span>
                        </span>
                      </div>

                      {/* Row 2: Title + Grade/Room + Attendance Gauge */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <h4 className="text-[15px] font-black text-slate-900 leading-snug line-clamp-1 group-hover:text-blue-700 transition-colors" title={prog.title}>
                            {prog.title}
                          </h4>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-slate-500 truncate">
                              {gradeLabel}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] max-w-full",
                                roomLabel
                                  ? "bg-blue-50/60 border-blue-200/75 text-blue-900 font-bold"
                                  : "bg-slate-50 border-slate-200/70 text-slate-400 font-medium"
                              )}
                              title={roomLabel ? `محل برگزاری: ${roomLabel}` : 'شماره کلاس برگزاری ثبت نشده است'}
                            >
                              <Building2 size={11} className={cn("shrink-0", roomLabel ? "text-blue-600" : "text-slate-400")} />
                              <span className="truncate">{roomLabel || 'شماره کلاس ثبت نشده'}</span>
                            </span>
                          </div>
                        </div>

                        {st.statusKey === 'recorded'
                          ? renderMiniRingGauge(presenceRate, st.ringStroke, 48)
                          : renderStatusGraphicBadge(st.statusKey, st.iconTile, 'md')}
                      </div>

                      {/* Row 3: Structured Teacher & Representative Contact Block */}
                      <div className="rounded-xl bg-slate-50/80 border border-slate-200/75 divide-y divide-slate-200/60 text-xs">
                        {/* Teacher row with phone */}
                        <div className="px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-slate-800 font-bold truncate" title={`${teacherLabel}: ${teacherInfo.name}`}>
                            <span className="text-slate-500 font-medium">{teacherLabel}: </span>
                            {teacherInfo.name}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => handleCopyTeacherPhone(prog, e)}
                            title={teacherInfo.phone ? `کلیک برای کپی شماره مدرس: ${teacherInfo.phone}` : 'شماره همراهی ثبت نشده'}
                            className={cn(
                              "inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono tabular-nums text-[11px] font-bold transition-colors cursor-pointer shrink-0",
                              isTeacherCopied
                                ? "bg-emerald-100 text-emerald-800"
                                : teacherInfo.phone
                                ? "bg-white border border-slate-200 text-slate-700 hover:bg-blue-600 hover:text-white hover:border-blue-600"
                                : "text-slate-400 font-vazir font-medium"
                            )}
                          >
                            {isTeacherCopied ? (
                              <>
                                <Check size={11} className="shrink-0" />
                                <span className="font-vazir">کپی شد</span>
                              </>
                            ) : (
                              <>
                                <Phone size={10.5} className="shrink-0 opacity-70" />
                                <span dir="ltr">{teacherInfo.phone || 'ثبت‌نشده'}</span>
                              </>
                            )}
                          </button>
                        </div>

                        {/* Representative row */}
                        {kind !== 'self_reporting' && (
                          <div className="px-3 py-2 flex items-center justify-between gap-2">
                            <span className="text-slate-700 font-semibold truncate">
                              <span className="text-slate-500 font-medium">نماینده: </span>
                              {repInfo.name}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => handleCopyRepPhone(prog, e)}
                              title={repInfo.phone ? `کلیک برای کپی شماره نماینده: ${repInfo.phone}` : 'شماره همراهی ثبت نشده'}
                              className={cn(
                                "inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono tabular-nums text-[11px] font-bold transition-colors cursor-pointer shrink-0",
                                isRepCopied
                                  ? "bg-emerald-100 text-emerald-800"
                                  : repInfo.phone
                                  ? "bg-white border border-slate-200 text-slate-700 hover:bg-blue-600 hover:text-white hover:border-blue-600"
                                  : "text-slate-400 font-vazir font-medium"
                              )}
                            >
                              {isRepCopied ? (
                                <>
                                  <Check size={11} className="shrink-0" />
                                  <span className="font-vazir">کپی شد</span>
                                </>
                              ) : (
                                <>
                                  <Copy size={10.5} className="shrink-0 opacity-70" />
                                  <span dir="ltr">{repInfo.phone || 'ثبت‌نشده'}</span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Row 4: Telemetry Zone */}
                      <div>
                        {st.statusKey === 'recorded' && (
                          <div className="space-y-2">
                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="rounded-lg bg-emerald-50/60 border border-emerald-200/70 py-1.5">
                                <div className="text-sm font-mono tabular-nums font-black text-emerald-700">{st.presentCount}</div>
                                <div className="text-[10px] font-bold text-slate-600">حاضر</div>
                              </div>
                              <div className="rounded-lg bg-slate-50 border border-slate-200/80 py-1.5">
                                <div className={cn("text-sm font-mono tabular-nums font-black", st.absentCount > 0 ? "text-red-700" : "text-slate-400")}>{st.absentCount}</div>
                                <div className="text-[10px] font-bold text-slate-600">غایب</div>
                              </div>
                              <div className="rounded-lg bg-slate-50 border border-slate-200/80 py-1.5">
                                <div className={cn("text-sm font-mono tabular-nums font-black", st.lateCount > 0 ? "text-amber-700" : "text-slate-400")}>{st.lateCount}</div>
                                <div className="text-[10px] font-bold text-slate-600">تاخیر</div>
                              </div>
                            </div>
                            <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden flex">
                              {presentPct > 0 && (
                                <motion.div
                                  className="h-full bg-emerald-600 origin-right"
                                  initial={{ scaleX: 0 }}
                                  animate={{ scaleX: 1 }}
                                  transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                                  style={{ width: `${presentPct}%` }}
                                />
                              )}
                              {latePct > 0 && (
                                <motion.div
                                  className="h-full bg-amber-500 origin-right"
                                  initial={{ scaleX: 0 }}
                                  animate={{ scaleX: 1 }}
                                  transition={{ duration: 0.5, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                                  style={{ width: `${latePct}%` }}
                                />
                              )}
                              {absentPct > 0 && (
                                <motion.div
                                  className="h-full bg-red-600 origin-right"
                                  initial={{ scaleX: 0 }}
                                  animate={{ scaleX: 1 }}
                                  transition={{ duration: 0.5, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
                                  style={{ width: `${absentPct}%` }}
                                />
                              )}
                            </div>
                          </div>
                        )}

                        {st.statusKey === 'substitute' && (
                          <div className="py-2 px-3 rounded-lg bg-sky-50/80 border border-sky-200/80 text-sky-900 text-xs font-bold truncate" title={st.notes || st.substituteName}>
                            استاد جایگزین: {st.substituteName}
                          </div>
                        )}

                        {(st.statusKey === 'cancelled' || st.statusKey === 'holiday') && (
                          <div className="py-2 px-3 rounded-lg bg-amber-50/80 border border-amber-200/80 text-amber-900 text-xs font-bold truncate" title={st.description}>
                            {st.description}
                          </div>
                        )}

                        {st.statusKey === 'pending' && (
                          <div className="py-2 px-3 rounded-lg bg-slate-50 border border-slate-200/90 text-slate-700 text-xs font-bold flex items-center justify-between gap-2">
                            <span>{kind === 'self_reporting' ? 'در انتظار ثبت خوداظهاری طلاب' : 'در انتظار ثبت حضور و غیاب جلسه'}</span>
                            <span className="h-2 w-2 rounded-full bg-red-600 shrink-0" aria-hidden="true" />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Light Executive Footer Action Bar */}
                    <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={openRecord}
                        className="flex-1 py-2 px-3 rounded-lg text-xs font-black bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                      >
                        <CheckSquare size={13} className="shrink-0" />
                        <span>{kind === 'self_reporting' ? 'مشاهده و مدیریت' : 'ثبت و ویرایش جلسه'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setQuickStatusModal({ prog, initialMode: st.statusKey })}
                        className="py-2 px-3 rounded-lg text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200/95 transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] shrink-0"
                        title="تغییر سریع وضعیت"
                      >
                        <SlidersHorizontal size={13} className="shrink-0" />
                        <span>وضعیت</span>
                      </button>
                    </div>
                  </motion.div>
                );
              };

              const gridClasses = isCompactView
                ? "grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3"
                : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4";

              const toEnglishDigits = (val: string) =>
                val
                  .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
                  .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632));

              const toPersianDigits = (val: number | string) =>
                String(val).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

              const getGradeBadgeTone = (sortOrder: number) => {
                if (sortOrder === 7) return 'bg-gradient-to-l from-indigo-700 to-blue-600 text-white shadow-indigo-500/20';
                if (sortOrder === 8) return 'bg-gradient-to-l from-teal-700 to-emerald-600 text-white shadow-teal-500/20';
                if (sortOrder === 9) return 'bg-gradient-to-l from-sky-700 to-cyan-600 text-white shadow-sky-500/20';
                if (sortOrder === 10) return 'bg-gradient-to-l from-violet-700 to-purple-600 text-white shadow-violet-500/20';
                if (sortOrder === 11) return 'bg-gradient-to-l from-blue-800 to-indigo-700 text-white shadow-blue-500/20';
                if (sortOrder === 12) return 'bg-gradient-to-l from-amber-700 to-orange-600 text-white shadow-amber-500/20';
                return 'bg-indigo-700 text-white shadow-indigo-500/15';
              };

              const resolveGradeGroup = (rawGrade: string | undefined, kind: 'academic' | 'counseling' | 'self_reporting') => {
                const raw = String(rawGrade || '').trim();
                const fallback = kind === 'counseling' ? 'مشاوره' : kind === 'self_reporting' ? 'خوداظهاری' : 'عمومی';
                if (!raw) {
                  return { key: `txt:${fallback}`, label: fallback, sortOrder: 999, isNumeric: false };
                }

                const eng = toEnglishDigits(raw);
                const digitMatch = eng.match(/\d+/);
                if (digitMatch) {
                  const num = Number(digitMatch[0]);
                  if (Number.isFinite(num) && num >= 1 && num <= 20) {
                    return {
                      key: `num:${num}`,
                      label: `پایه ${toPersianDigits(num)}`,
                      sortOrder: num,
                      isNumeric: true
                    };
                  }
                }

                const wordGrades: Array<[string, number]> = [
                  ['دوازدهم', 12],
                  ['یازدهم', 11],
                  ['دهم', 10],
                  ['نهم', 9],
                  ['هشتم', 8],
                  ['هفتم', 7],
                  ['ششم', 6],
                  ['پنجم', 5],
                  ['چهارم', 4],
                  ['سوم', 3],
                  ['دوم', 2],
                  ['اول', 1]
                ];
                for (const [word, num] of wordGrades) {
                  if (raw.includes(word)) {
                    return {
                      key: `num:${num}`,
                      label: `پایه ${toPersianDigits(num)}`,
                      sortOrder: num,
                      isNumeric: true
                    };
                  }
                }

                return { key: `txt:${raw}`, label: raw, sortOrder: 500, isNumeric: false };
              };

              const getProgramStartMinutes = (p: any): number => {
                if (!p) return Number.POSITIVE_INFINITY;
                const raw = String(p.startTime || p.timeStart || p.time || p.timeSlot || p.scheduleTime || '').trim();
                if (!raw) return Number.POSITIVE_INFINITY;
                const eng = toEnglishDigits(raw);
                const m = eng.match(/(\d{1,2})\s*[:：.]\s*(\d{2})/);
                if (m) {
                  const h = Number(m[1]);
                  const min = Number(m[2]);
                  if (Number.isFinite(h) && Number.isFinite(min)) return h * 60 + min;
                }
                const hOnly = eng.match(/(\d{1,2})/);
                if (hOnly) {
                  const h = Number(hOnly[1]);
                  if (Number.isFinite(h) && h >= 0 && h <= 23) return h * 60;
                }
                return Number.POSITIVE_INFINITY;
              };

              const sortProgramsList = (items: any[]) => {
                return [...items].sort((a, b) => {
                  if (classStatusSortBy === 'time') {
                    const ta = getProgramStartMinutes(a);
                    const tb = getProgramStartMinutes(b);
                    if (ta !== tb) return ta - tb;
                  }
                  return String(a.title || '').trim().localeCompare(String(b.title || '').trim(), 'fa');
                });
              };

              const groupProgramsByGrade = (list: any[], kind: 'academic' | 'counseling' | 'self_reporting') => {
                const map = new Map<string, { key: string; label: string; sortOrder: number; isNumeric: boolean; items: any[] }>();
                list.forEach(prog => {
                  const info = resolveGradeGroup(prog.grade, kind);
                  const existing = map.get(info.key);
                  if (existing) {
                    existing.items.push(prog);
                  } else {
                    map.set(info.key, { ...info, items: [prog] });
                  }
                });
                return Array.from(map.values())
                  .map(group => ({ ...group, items: sortProgramsList(group.items) }))
                  .sort((a, b) => {
                    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
                    return a.label.localeCompare(b.label, 'fa');
                  });
              };

              const renderGradeGroupedCards = (list: any[], kind: 'academic' | 'counseling' | 'self_reporting') => {
                const groups = groupProgramsByGrade(list, kind);
                let runningIndex = 0;

                return (
                  <div className="space-y-4">
                    {groups.map((group) => {
                      let gRec = 0;
                      let gSub = 0;
                      let gCanc = 0;
                      let gPend = 0;
                      group.items.forEach(p => {
                        const st = getStatusCardData(p);
                        if (st.statusKey === 'recorded') gRec++;
                        else if (st.statusKey === 'substitute') gSub++;
                        else if (st.statusKey === 'cancelled' || st.statusKey === 'holiday') gCanc++;
                        else if (st.statusKey === 'pending') gPend++;
                      });
                      const gDone = gRec + gSub + gCanc;
                      const gPct = group.items.length > 0 ? Math.round((gDone / group.items.length) * 100) : 0;

                      const summaryItems = [
                        gRec > 0 ? { key: 'rec', count: gRec, label: 'ثبت‌شده', cls: 'text-emerald-700' } : null,
                        gSub > 0 ? { key: 'sub', count: gSub, label: 'جایگزین', cls: 'text-sky-700' } : null,
                        gCanc > 0 ? { key: 'canc', count: gCanc, label: 'تعطیل', cls: 'text-amber-700' } : null,
                        gPend > 0 ? { key: 'pend', count: gPend, label: 'ثبت‌نشده', cls: 'text-red-700' } : null
                      ].filter(Boolean) as Array<{ key: string; count: number; label: string; cls: string }>;

                      return (
                        <div
                          key={group.key}
                          className="rounded-2xl bg-slate-200/55 border border-slate-300/75 p-3 sm:p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-2.5 shrink-0">
                              <h4
                                className={cn(
                                  "px-3 py-1.5 rounded-lg text-xs font-black whitespace-nowrap leading-none shadow-sm",
                                  group.isNumeric
                                    ? getGradeBadgeTone(group.sortOrder)
                                    : "bg-indigo-700 text-white"
                                )}
                              >
                                {group.label}
                              </h4>
                              <span className="text-[11px] font-bold text-slate-600 font-mono tabular-nums whitespace-nowrap">
                                {toPersianDigits(group.items.length)} کلاس
                              </span>
                            </div>

                            {/* Grade Completion Mini Bar */}
                            <div className="hidden md:flex items-center gap-2.5 flex-1 max-w-xs mx-2">
                              <div className="h-2 flex-1 rounded-sm bg-slate-300/80 overflow-hidden">
                                <motion.div
                                  className={cn(
                                    "h-full origin-right",
                                    gPct === 100
                                      ? "bg-emerald-600"
                                      : gPct >= 50
                                      ? "bg-sky-600"
                                      : "bg-red-700"
                                  )}
                                  initial={{ scaleX: 0 }}
                                  animate={{ scaleX: gPct / 100 }}
                                  transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                                />
                              </div>
                              <span className="text-[11px] font-mono tabular-nums font-black text-slate-700 w-9 text-left">
                                {toPersianDigits(gPct)}٪
                              </span>
                            </div>

                            {summaryItems.length > 0 && (
                              <div className="flex items-center gap-2 text-[11px] font-bold shrink-0 whitespace-nowrap">
                                {summaryItems.map((item, idx) => (
                                  <React.Fragment key={item.key}>
                                    {idx > 0 && (
                                      <span aria-hidden="true" className="text-slate-300">·</span>
                                    )}
                                    <span className={cn("font-mono tabular-nums", item.cls)}>
                                      {toPersianDigits(item.count)}
                                      <span className="font-vazir font-medium text-slate-600 hidden sm:inline"> {item.label}</span>
                                    </span>
                                  </React.Fragment>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className={gridClasses}>
                            {group.items.map(prog => {
                              const idx = runningIndex++;
                              return renderClassStatusCard(prog, kind, idx);
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              };

              return (
                <div className="space-y-6 pt-1">
                  {/* SECTION 1: ACADEMIC CLASSES */}
                  {(classStatusCategoryTab === 'all' || classStatusCategoryTab === 'academic') && academicProgs.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-2">
                          <span className="h-7 w-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                            <BookOpen size={14} />
                          </span>
                          <h3 className="text-sm font-black text-slate-900">کلاس‌های درسی و آموزشی اصلی</h3>
                          <span className="text-xs text-slate-500 font-bold font-mono tabular-nums">· {toPersianDigits(academicProgs.length)}</span>
                        </div>
                        {isCompactView && (
                          <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
                            کلیک روی نام نماینده = کپی شماره همراه
                          </span>
                        )}
                      </div>
                      {renderGradeGroupedCards(academicProgs, 'academic')}
                    </section>
                  )}

                  {/* SECTION 2: COUNSELING CLASSES */}
                  {(classStatusCategoryTab === 'all' || classStatusCategoryTab === 'counseling') && counselingProgs.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <div className="flex items-center gap-2">
                          <span className="h-7 w-7 rounded-lg bg-violet-600 text-white flex items-center justify-center shadow-xs">
                            <Users size={14} />
                          </span>
                          <h3 className="text-sm font-black text-slate-900">کلاس‌ها و جلسات مشاوره و تربیتی</h3>
                          <span className="text-xs text-slate-500 font-bold font-mono tabular-nums">· {toPersianDigits(counselingProgs.length)}</span>
                        </div>
                      </div>
                      {renderGradeGroupedCards(counselingProgs, 'counseling')}
                    </section>
                  )}

                  {/* SECTION 3: SELF-REPORTING CLASSES */}
                  {selfReportingProgs.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between px-1 gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="h-7 w-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                            <UserCheck size={14} />
                          </span>
                          <h3 className="text-sm font-black text-slate-900">کلاس‌های خوداظهاری طلاب</h3>
                          <span className="text-xs text-slate-500 font-bold font-mono tabular-nums">· {toPersianDigits(selfReportingProgs.length)}</span>
                        </div>
                        <span className="text-[11px] text-slate-500 font-medium">
                          ثبت مستقیم از پنل شخصی هر طلبه
                        </span>
                      </div>
                      {renderGradeGroupedCards(selfReportingProgs, 'self_reporting')}
                    </section>
                  )}
                </div>
              );
            })()}
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* TAB 1: RECORD ATTENDANCE (ثبت و ویرایش جلسه) */}
      {/* ===================================================================== */}
      {activeTab === 'record' && (
        <div className="space-y-6">
          {/* Notice if representative has no linked class */}
          {isRepresentative && representativePrograms.length === 0 && (
            <div className="p-5 bg-amber-50 border border-amber-200 rounded-3xl flex items-center gap-3 text-amber-950 text-xs">
              <AlertCircle size={24} className="text-amber-600 shrink-0" />
              <div>
                <h4 className="font-black text-sm">حساب شما به عنوان نماینده کلاس فعال است</h4>
                <p className="text-amber-800 text-xs mt-0.5">
                  کلاس درسی در سیستم به عنوان کلاس تحت نمایندگی شما ثبت نشده است. لطفاً از مدیر یا مسئول پایه درخواست فرمایید شما را در بخش برنامه هفتگی به عنوان نماینده کلاس تعیین نمایند.
                </p>
              </div>
            </div>
          )}
          {/* Warning Banner if locked for Representative */}
          {isDateLockedForRepresentative && (
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-3 text-amber-900 text-xs font-bold">
              <ShieldAlert size={20} className="text-amber-600 shrink-0" />
              <div>
                <span>مهلت ویرایش توسط نماینده کلاس ({settings.representativeEditWindowDays || 7} روز) برای این تاریخ به پایان رسیده است.</span>
                <span className="block text-[11px] text-amber-700 font-medium mt-0.5">
                  اطلاعات این جلسه فقط خواندنی است. در صورت نیاز به تغییر، با مسئول آموزش هماهنگ فرمایید.
                </span>
              </div>
            </div>
          )}

          {/* Fast-Track Dedicated Representative Header Banner */}
          {isRepresentative && representativePrograms.length > 0 && (
            <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 text-white rounded-3xl shadow-md border border-emerald-400/30 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center shrink-0 border border-white/30 shadow-xs">
                    <CheckSquare size={22} className="text-white" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-400/30 text-emerald-100 text-[10px] font-black border border-emerald-300/40">
                        دسترسی مستقیم نماینده کلاس
                      </span>
                      <h3 className="text-sm sm:text-base font-black text-white">
                        ثبت سریع حضور و غیاب: «{currentProgram?.title || 'کلاس تحت نمایندگی'}»
                      </h3>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-emerald-100/90 font-medium mt-1 flex-wrap">
                      {currentProgram?.grade && <span>پایه {currentProgram.grade}</span>}
                      {currentProgram?.teacher && <span>• استاد: {currentProgram.teacher}</span>}
                      {(currentProgram?.madrasRoom || currentProgram?.classroom) && <span>• مَدرَس: {currentProgram.madrasRoom || currentProgram.classroom}</span>}
                      <span>• تعداد کل اعضای کلاس: {enrolledStudents.length} نفر</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={() => handleMarkAll('present')}
                    disabled={isCancelled || isDateLockedForRepresentative}
                    className="px-3.5 py-2 bg-white hover:bg-emerald-50 text-emerald-800 rounded-xl text-xs font-black transition-all shadow-xs active:scale-95 cursor-pointer flex items-center gap-1.5"
                    title="ثبت حضور کلیه طلاب کلاس با ۱ کلیک"
                  >
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    <span>حضور همه طلاب</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAttendance}
                    disabled={isSaving || !currentProgram || isDateLockedForRepresentative}
                    className={cn(
                      "px-4 py-2 rounded-xl text-xs font-black transition-all shadow-md active:scale-95 cursor-pointer flex items-center gap-1.5",
                      isSavedRecently 
                        ? "bg-emerald-400 text-emerald-950" 
                        : "bg-amber-400 hover:bg-amber-300 text-slate-900"
                    )}
                  >
                    <Save size={15} />
                    <span>{isSaving ? 'در حال ثبت...' : isSavedRecently ? 'ثبت شد ✓' : 'ثبت نهایی'}</span>
                  </button>
                </div>
              </div>

              {/* If representative manages multiple classes, provide 1-tap quick pills */}
              {representativePrograms.length > 1 && (
                <div className="pt-2 border-t border-white/20 flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
                  <span className="text-[11px] font-bold text-emerald-100 shrink-0">کلاس‌های تحت نمایندگی:</span>
                  {representativePrograms.map(p => {
                    const isSelected = p.id === selectedProgramId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedProgramId(p.id)}
                        className={cn(
                          "px-3 py-1.5 rounded-xl text-xs font-black transition-all shrink-0 cursor-pointer",
                          isSelected 
                            ? "bg-white text-emerald-900 shadow-xs" 
                            : "bg-white/15 text-white hover:bg-white/25"
                        )}
                      >
                        {p.title} {p.grade ? `(${p.grade})` : ''}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Top Controls: Program Selector & Date Picker */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 1. Class Program Selector */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <BookOpen size={15} className="text-indigo-600" />
                  <span>{isRepresentative ? 'کلاس تحت نمایندگی شما:' : 'انتخاب کلاس درس:'}</span>
                </label>
                {isRepresentative && (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    منحصراً کلاس‌های تحت نمایندگی ({representativePrograms.length})
                  </span>
                )}
              </div>
              {isRepresentative ? (
                <div className="space-y-1.5 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {representativePrograms.length === 0 ? (
                      <div className="p-3 bg-amber-50 text-amber-800 rounded-xl text-xs font-bold border border-amber-200 text-center col-span-2">
                        هیچ کلاسی تحت نمایندگی شما یافت نشد.
                      </div>
                    ) : (
                      representativePrograms.map(p => {
                        const isSelected = p.id === selectedProgramId;
                        return (
                          <div
                            key={p.id}
                            onClick={() => setSelectedProgramId(p.id)}
                            className={cn(
                              "p-2.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 shadow-2xs select-none active:scale-[0.98]",
                              isSelected
                                ? "bg-gradient-to-r from-emerald-600 to-teal-700 text-white border-emerald-400 shadow-md ring-2 ring-emerald-500/40"
                                : "bg-white hover:bg-slate-50 text-slate-800 border-slate-200"
                            )}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-black truncate">{p.title || p.name}</span>
                                <span className={cn(
                                  "text-[9px] px-1.5 py-0.2 rounded-full font-bold",
                                  isSelected ? "bg-white/20 text-white" : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                )}>
                                  {p.grade || 'عمومی'}
                                </span>
                              </div>
                              <p className={cn(
                                "text-[10px] truncate font-medium",
                                isSelected ? "text-emerald-100" : "text-slate-500"
                              )}>
                                استاد: {getProgramTeacherName(p)} {p.madrasRoom ? `• مَدرَس ${p.madrasRoom}` : ''}
                              </p>
                            </div>
                            <div className={cn(
                              "w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0",
                              isSelected ? "bg-white text-emerald-800 shadow-2xs" : "bg-slate-100 text-slate-400"
                            )}>
                              {isSelected ? <CheckSquare size={14} /> : <BookOpen size={13} />}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : (
                <select
                  value={selectedProgramId}
                  onChange={(e) => setSelectedProgramId(e.target.value)}
                  className="w-full p-2.5 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none transition-all text-slate-800 cursor-pointer"
                >
                  {isOrdinaryStudent ? (
                    studentSelfReportingPrograms.length === 0 ? (
                      <option value="" disabled>هیچ کلاس خوداظهاری برای شما فعال نشده است</option>
                    ) : (
                      studentSelfReportingPrograms.map(p => {
                        const titleStr = p.title || p.name || 'کلاس بدون عنوان';
                        const gradeStr = p.grade ? ` (${p.grade})` : '';
                        return (
                          <option key={p.id} value={p.id}>
                            {titleStr}{gradeStr} (کلاس خوداظهاری)
                          </option>
                        );
                      })
                    )
                  ) : (
                    programs.filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted').map(p => {
                      const titleStr = p.title || p.name || 'کلاس بدون عنوان';
                      const gradeStr = p.grade ? ` (${p.grade})` : '';
                      const teacherStr = (p.teacher || p.teacherName) ? ` - استاد ${p.teacher || p.teacherName}` : '';
                      return (
                        <option key={p.id} value={p.id}>
                          {titleStr}{gradeStr}{teacherStr}
                        </option>
                      );
                    })
                  )}
                </select>
              )}

              {currentProgram && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                  {currentProgram.grade && (
                    <span className="bg-indigo-50 text-indigo-700 font-bold px-2 py-0.5 rounded-md border border-indigo-100">
                      {currentProgram.grade}
                    </span>
                  )}
                  {(currentProgram.teacher || currentProgram.teacherName) && (
                    <span className="bg-slate-100 text-slate-700 font-medium px-2 py-0.5 rounded-md">
                      استاد: {currentProgram.teacher || currentProgram.teacherName}
                    </span>
                  )}
                  {(currentProgram.madrasRoom || currentProgram.classroom) && (
                    <span className="bg-slate-100 text-slate-700 font-medium px-2 py-0.5 rounded-md flex items-center gap-1">
                      <DoorOpen size={12} className="text-indigo-600" />
                      <span>مَدرَس: {currentProgram.madrasRoom || currentProgram.classroom}</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* 2. Date Selector */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <CalendarIcon size={15} className="text-indigo-600" />
                  <span>تاریخ جلسه ({dayOfWeekName}):</span>
                </label>
                <button
                  type="button"
                  onClick={() => setSelectedDate(getTodayShamsi())}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline decoration-indigo-300 cursor-pointer"
                >
                  امروز
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleShiftDate(-1)}
                  className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-all"
                  title="روز قبل"
                >
                  <ChevronRight size={16} />
                </button>

                <div className="flex-1">
                  <ShamsiDatePicker
                    value={selectedDate}
                    onChange={(d) => setSelectedDate(d)}
                    placeholder="انتخاب تاریخ..."
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleShiftDate(1)}
                  className="p-2 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-all"
                  title="روز بعد"
                >
                  <ChevronLeft size={16} />
                </button>
              </div>
            </div>
          </div>

          {/* Academic Calendar Holiday Alert Banner */}
          {currentHoliday && (
            <div className="p-4 bg-amber-50/90 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 shadow-xs">
              <div className="flex items-start gap-3">
                <div className="p-2 bg-amber-100 text-amber-700 rounded-xl shrink-0">
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <div className="text-xs font-black">
                    📌 تقویم آموزشی مدرسه: این تاریخ به عنوان «{currentHoliday.title}» ({currentHoliday.typeName || 'تعطیل رسمی'}) در تقویم آموزشی ثبت شده است.
                  </div>
                  {currentHoliday.description && (
                    <div className="text-[11px] text-amber-800 mt-0.5">{currentHoliday.description}</div>
                  )}
                </div>
              </div>
              {!isCancelled && !isDateLockedForRepresentative && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCancelled(true);
                    setCancellationType(currentHoliday.typeName || 'تعطیلی رسمی');
                    setCancellationReason(`تعطیلی تقویم آموزشی: ${currentHoliday.title}`);
                    setIsPaidCancellation(Boolean(currentHoliday.isPaidHoliday));
                  }}
                  className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer flex items-center gap-1.5"
                >
                  <UserX size={14} />
                  <span>ثبت عدم تشکیل کلاس به دلیل تعطیلی</span>
                </button>
              )}
            </div>
          )}

          {/* Program Schedule Day notice */}
          {!isScheduledDayForProgram && currentProgram?.daysOfWeek && currentProgram.daysOfWeek.length > 0 && dayOfWeekName !== 'جمعه' && (
            <div className="p-3.5 bg-blue-50/80 border border-blue-200 rounded-2xl flex items-center gap-2.5 text-blue-900 text-xs font-medium">
              <Info size={16} className="text-blue-600 shrink-0" />
              <span>
                توجه: روز {dayOfWeekName} جزو روزهای مصوب هفتگی برگزاری این کلاس نیست (روزهای مصوب: {currentProgram.daysOfWeek.join('، ')}).
              </span>
            </div>
          )}

          {/* Recent Scheduled Sessions Timeline Strip */}
          {recentProgramSessions.length > 0 && (
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                  <CalendarCheck size={16} className="text-indigo-600" />
                  <span>جلسات درسی این کلاس طبق تقویم و برنامه هفتگی:</span>
                </span>
                <span className="text-[11px] text-slate-400 font-bold">
                  (جهت انتخاب سریع تاریخ روی هر جلسه کلیک فرمایید)
                </span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-thin">
                {recentProgramSessions.map(sess => {
                  const isSelected = sess.date === selectedDate;
                  return (
                    <button
                      key={sess.date}
                      type="button"
                      onClick={() => setSelectedDate(sess.date)}
                      className={cn(
                        "flex flex-col items-center justify-center p-2 rounded-xl border text-center transition-all min-w-[110px] shrink-0 cursor-pointer",
                        isSelected 
                          ? "bg-indigo-50 border-indigo-500 shadow-xs ring-2 ring-indigo-400/40"
                          : sess.status === 'recorded'
                            ? "bg-emerald-50/50 hover:bg-emerald-50 border-emerald-200 text-emerald-900"
                            : sess.status === 'cancelled'
                              ? "bg-rose-50/50 hover:bg-rose-50 border-rose-200 text-rose-900"
                              : sess.status === 'holiday'
                                ? "bg-amber-50/50 hover:bg-amber-50 border-amber-200 text-amber-900"
                                : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
                      )}
                    >
                      <span className="text-[10px] text-slate-500 font-bold">{sess.dayOfWeek}</span>
                      <span className="text-xs font-black font-mono mt-0.5">{sess.date.slice(5)}</span>
                      <div className="mt-1 flex flex-col items-center gap-0.5">
                        {sess.status === 'recorded' && (
                          <span className="px-1.5 py-0.5 bg-emerald-100 text-emerald-800 rounded-md text-[9px] font-bold">
                            ثبت شد
                          </span>
                        )}
                        {sess.record?.hasSubstituteTeacher && (
                          <span className="px-1 py-0.2 bg-amber-100 text-amber-900 border border-amber-300 rounded text-[8px] font-black">
                            استاد جایگزین
                          </span>
                        )}
                        {sess.status === 'cancelled' && (
                          <span className="px-1.5 py-0.5 bg-rose-100 text-rose-800 rounded-md text-[9px] font-bold">
                            عدم تشکیل
                          </span>
                        )}
                        {sess.status === 'holiday' && (
                          <span className="px-1.5 py-0.5 bg-amber-100 text-amber-800 rounded-md text-[9px] font-bold">
                            تعطیل تقویم
                          </span>
                        )}
                        {sess.status === 'pending' && (
                          <span className="px-1.5 py-0.5 bg-slate-200 text-slate-700 rounded-md text-[9px] font-bold">
                            ثبت نشده
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Unrecorded Attendance Notice Banner */}
          {!attendanceRecords.some(r => r.programId === selectedProgramId && r.date === selectedDate) && !isCancelled && !currentHoliday && (
            <div className="p-4 bg-rose-50 border-2 border-rose-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-rose-950 shadow-xs animate-pulse">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-rose-600 text-white rounded-xl shrink-0">
                  <AlertCircle size={20} />
                </div>
                <div>
                  <div className="text-xs font-black flex items-center gap-1.5">
                    <span>⚠️ عدم انجام حضور و غیاب برای این جلسه:</span>
                    <span className="text-rose-700 bg-rose-100 px-2 py-0.5 rounded-lg border border-rose-200">وضعیت: هنوز ثبت نهایی نشده است</span>
                  </div>
                  <div className="text-[11px] text-rose-800 mt-0.5 font-medium">
                    {isRepresentative 
                      ? 'نماینده محترم، لطفاً وضعیت حضور، غیبت یا تاخیر طلاب را تعیین کرده و دکمه «ثبت نهایی حضور و غیاب» را بفشارید.'
                      : 'این جلسه توسط نماینده کلاس یا استاد هنوز ثبت نهایی نشده است و در گزارش‌های آموزشی به عنوان «عدم ثبت» مشخص می‌شود.'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Informational banner for Grade Supervisor when in View-Only mode */}
          {isAttendanceReadOnlyForGradeSupervisor && (
            <div className="p-3.5 bg-amber-50/90 border border-amber-200 rounded-2xl flex items-center gap-2.5 text-xs text-amber-950 font-bold shadow-2xs">
              <AlertCircle size={18} className="text-amber-600 shrink-0" />
              <span>حالت فقط مشاهده: ثبت و ویرایش جلسات حضور و غیاب توسط مسئول محترم آموزش برای اساتید پایه غیرفعال شده است. شما می‌توانید اطلاعات، آمار، کارنامه و گزارش‌ها را مشاهده فرمایید.</span>
            </div>
          )}

          {/* Education Manager Special Toolbar */}
          {(isEducationManager || isSuperAdmin) && (
            <div className="p-3.5 bg-indigo-50/70 border border-indigo-100 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <GraduationCap size={18} className="text-indigo-700" />
                <span className="font-black text-indigo-950">پنل مدیریت آموزش فعال است:</span>
                <span className="text-indigo-700 text-[11px]">امکان اصلاح، ثبت دستی و موجه‌سازی برای کلیه جلسات</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleMarkAll('present')}
                  disabled={isCancelled}
                  className="px-3 py-1 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl font-bold transition-all shadow-2xs cursor-pointer flex items-center gap-1 text-[11px]"
                >
                  <UserCheck size={13} />
                  <span>ثبت همه به عنوان حاضر</span>
                </button>
              </div>
            </div>
          )}

          {/* Class Status Controls: Class Cancellation & Substitute Teacher */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 1. Class Cancellation Toggle (اعلام عدم تشکیل کلاس) */}
            <div className={cn(
              "p-4 sm:p-5 rounded-2xl border transition-all space-y-3 flex flex-col justify-between",
              isCancelled 
                ? "bg-rose-50/90 border-rose-200 shadow-xs" 
                : "bg-white border-slate-200 shadow-xs"
            )}>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                      onClick={() => {
                        const nextCancelled = !isCancelled;
                        setIsCancelled(nextCancelled);
                        if (nextCancelled && hasSubstituteTeacher) {
                          setHasSubstituteTeacher(false);
                          setSubstituteTeacherId(undefined);
                          setSubstituteTeacherName('');
                          setSubstituteTeacherNotes('');
                        }
                      }}
                      className={cn(
                        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                        isCancelled ? "bg-rose-600" : "bg-slate-200",
                        (isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor) && "opacity-50 cursor-not-allowed"
                      )}
                    >
                      <span
                        className={cn(
                          "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out",
                          isCancelled ? "-translate-x-5" : "translate-x-0"
                        )}
                      />
                    </button>
                    <div>
                      <h4 className={cn("text-xs font-black", isCancelled ? "text-rose-900" : "text-slate-800")}>
                        اعلام عدم برگزاری کلاس (تعطیلی / لغو)
                      </h4>
                      <p className="text-[11px] text-slate-500 font-medium">
                        در صورت تعطیلی رسمی، عدم تشکیل یا لغو کامل جلسه
                      </p>
                    </div>
                  </div>

                  {isCancelled && (
                    <span className="px-2.5 py-1 bg-rose-100 text-rose-800 rounded-full text-[11px] font-black border border-rose-200 flex items-center gap-1 shrink-0">
                      <UserX size={13} />
                      <span>کلاس لغو شد</span>
                    </span>
                  )}
                </div>

                {isCancelled && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }} 
                    animate={{ opacity: 1, height: 'auto' }}
                    className="pt-2 border-t border-rose-200/80 space-y-2.5"
                  >
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-rose-900">
                        نوع تعطیلی:
                      </label>
                      <select
                        disabled={isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                        value={cancellationType}
                        onChange={(e) => setCancellationType(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-rose-300 rounded-xl bg-white outline-none focus:ring-2 focus:ring-rose-500 font-bold text-slate-800 cursor-pointer disabled:opacity-60"
                      >
                        {cancellationTypeOptions.map(opt => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>

                    <label className={cn(
                      "flex items-center gap-2.5 p-2.5 rounded-xl border transition-all select-none",
                      isPaidCancellation
                        ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                        : "bg-white border-rose-200 text-slate-700",
                      (isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor) ? "opacity-60 cursor-not-allowed" : "cursor-pointer hover:bg-emerald-50/50"
                    )}>
                      <input
                        type="checkbox"
                        disabled={isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                        checked={isPaidCancellation}
                        onChange={(e) => setIsPaidCancellation(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer"
                      />
                      <div className="space-y-0.5">
                        <span className="block text-xs font-black">به همراه حق‌الزحمه</span>
                        <span className="block text-[10.5px] font-medium opacity-80">
                          این تعطیلی (مناسبتی یا غیرمناسبتی) در محاسبه حق‌الزحمه استاد لحاظ شود
                        </span>
                      </div>
                    </label>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-rose-900">
                        علت / توضیح عدم برگزاری کلاس:
                      </label>
                      <input
                        type="text"
                        disabled={isDateLockedForRepresentative}
                        placeholder="مثلاً: تعطیلی رسمی، مراسم، فوق‌برنامه..."
                        className="w-full px-3.5 py-2 text-xs border border-rose-300 rounded-xl bg-white outline-none focus:ring-2 focus:ring-rose-500 font-medium text-slate-800"
                        value={cancellationReason}
                        onChange={(e) => setCancellationReason(e.target.value)}
                      />
                    </div>
                  </motion.div>
                )}
              </div>
            </div>

            {/* 2. Substitute Teacher (حضور استاد جایگزین) */}
            <div className={cn(
              "p-4 sm:p-5 rounded-2xl border transition-all space-y-3 flex flex-col justify-between",
              hasSubstituteTeacher 
                ? "bg-amber-50/90 border-amber-300 shadow-xs" 
                : "bg-white border-slate-200 shadow-xs"
            )}>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={isDateLockedForRepresentative || isCancelled}
                      onClick={() => {
                        if (isCancelled) return;
                        if (isEducationManager || isSuperAdmin) {
                          // Open modal directly for education manager
                          setIsSubstituteModalOpen(true);
                        } else {
                          // Class representative toggle
                          const nextState = !hasSubstituteTeacher;
                          setHasSubstituteTeacher(nextState);
                          if (!nextState) {
                            setSubstituteTeacherId(undefined);
                            setSubstituteTeacherName('');
                            setSubstituteTeacherNotes('');
                          }
                        }
                      }}
                      className={cn(
                        "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                        hasSubstituteTeacher ? "bg-amber-600" : "bg-slate-200",
                        (isDateLockedForRepresentative || isCancelled || isAttendanceReadOnlyForGradeSupervisor) && "opacity-50 cursor-not-allowed"
                      )}
                    >
                      <span
                        className={cn(
                          "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out",
                          hasSubstituteTeacher ? "-translate-x-5" : "translate-x-0"
                        )}
                      />
                    </button>
                    <div>
                      <h4 className={cn("text-xs font-black", hasSubstituteTeacher ? "text-amber-950" : "text-slate-800")}>
                        حضور استاد جایگزین
                      </h4>
                      <p className="text-[11px] text-slate-500 font-medium">
                        در صورت حضور استاد دیگر به جای استاد اصلی کلاس
                      </p>
                    </div>
                  </div>

                  {hasSubstituteTeacher && (
                    <span className="px-2.5 py-1 bg-amber-100 text-amber-900 rounded-full text-[11px] font-black border border-amber-300 flex items-center gap-1 shrink-0">
                      <UserCheck2 size={13} />
                      <span>استاد جایگزین حاضر</span>
                    </span>
                  )}
                </div>

                {hasSubstituteTeacher && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }} 
                    animate={{ opacity: 1, height: 'auto' }}
                    className="pt-2 border-t border-amber-200/80 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs">
                        <span className="text-slate-500 font-medium ml-1">استاد حاضر شده:</span>
                        <span className="font-black text-amber-900">
                          {substituteTeacherName ? substituteTeacherName : 'استاد جایگزین (ثبت شده توسط نماینده)'}
                        </span>
                        {substituteTeacherNotes && (
                          <p className="text-[11px] text-amber-800 mt-0.5">
                            توضیحات: {substituteTeacherNotes}
                          </p>
                        )}
                      </div>

                      {(isEducationManager || isSuperAdmin) && (
                        <button
                          type="button"
                          onClick={() => setIsSubstituteModalOpen(true)}
                          className="px-2.5 py-1 bg-white hover:bg-amber-100/60 text-amber-900 border border-amber-300 rounded-lg text-[11px] font-bold flex items-center gap-1 shadow-2xs transition-colors shrink-0"
                        >
                          <Edit3 size={12} />
                          <span>انتخاب / ویرایش استاد</span>
                        </button>
                      )}
                    </div>
                  </motion.div>
                )}
              </div>
            </div>
          </div>

          {/* Main Attendance Marking Section */}
          {!isCancelled ? (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-4">
              {/* Section Toolbar and Stats */}
              <div className="bg-slate-50/90 p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="flex flex-col">
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <Users className="text-indigo-600" size={18} />
                      <span>لیست طلاب درس: «{currentProgram?.title}» ({enrolledStudents.length} نفر)</span>
                    </h3>
                    <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium mt-0.5">
                      <span>{currentProgram?.grade ? `پایه ${currentProgram.grade}` : ''}</span>
                      {currentProgram?.teacherName && <span>• استاد: {currentProgram.teacherName}</span>}
                      {currentProgram?.madrasRoom && <span>• مَدرَس: {currentProgram.madrasRoom}</span>}
                    </div>
                  </div>

                  {/* Status Counters */}
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <span className="px-2.5 py-1 bg-emerald-100/80 text-emerald-900 font-black rounded-lg border border-emerald-200">
                      {activeSessionStats.present} حاضر
                    </span>
                    <span className="px-2.5 py-1 bg-rose-100/80 text-rose-900 font-black rounded-lg border border-rose-200">
                      {activeSessionStats.absent} غایب
                    </span>
                    <span className="px-2.5 py-1 bg-amber-100/80 text-amber-900 font-black rounded-lg border border-amber-200">
                      {activeSessionStats.late} تاخیر
                    </span>
                    <span className="px-2.5 py-1 bg-indigo-100 text-indigo-800 font-bold rounded-lg border border-indigo-200">
                      {activeSessionStats.excused} موجه
                    </span>
                    {activeSessionStats.unspecified > 0 && (
                      <span className="px-2.5 py-1 bg-amber-100/90 text-amber-900 font-bold rounded-lg border border-amber-300">
                        {activeSessionStats.unspecified} نامشخص / تعیین‌نشده
                      </span>
                    )}
                  </div>
                </div>

                {/* Quick Bulk Actions & Top Save Button */}
                <div className="flex items-center gap-2 flex-wrap justify-end">
                  {!isDateLockedForRepresentative && !isAttendanceReadOnlyForGradeSupervisor && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-slate-400">تیک همگانی:</span>
                      <button
                        type="button"
                        onClick={() => handleMarkAll('present')}
                        className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer flex items-center gap-1"
                      >
                        <CheckCircle2 size={13} className="text-emerald-600" />
                        <span>حضور همه</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMarkAll('absent')}
                        className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer flex items-center gap-1"
                      >
                        <XCircle size={13} className="text-rose-600" />
                        <span>غیبت همه</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentsAttendance({})}
                        className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                        title="ریست وضعیت همه طلاب به نامشخص"
                      >
                        <span>پاکسازی تیک‌ها</span>
                      </button>
                    </div>
                  )}

                  {/* Filter by Method of Recording (شیوه ثبت: همه / نماینده / خوداظهاری) */}
                  <div className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 shadow-2xs">
                    <span className="text-[11px] font-bold text-slate-500">شیوه ثبت:</span>
                    <select
                      value={rosterRecordMethodFilter}
                      onChange={(e) => setRosterRecordMethodFilter(e.target.value as any)}
                      className="text-xs font-black bg-white border border-slate-200 rounded-lg px-2 py-1 text-slate-800 outline-none cursor-pointer"
                    >
                      <option value="all">همه طلاب ({enrolledStudents.length} نفر)</option>
                      <option value="representative">👤 ثبت توسط نماینده</option>
                      <option value="self_reporting">✍️ خوداظهاری توسط طلبه</option>
                    </select>
                  </div>

                  {/* Top Final Save Button */}
                  <button
                    type="button"
                    onClick={handleSaveAttendance}
                    disabled={isSaving || !currentProgram || isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                    className={cn(
                      "px-4 py-2 rounded-xl font-black text-xs transition-all shadow-sm cursor-pointer flex items-center gap-1.5 shrink-0",
                      isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor
                        ? "bg-slate-200 text-slate-500 cursor-not-allowed shadow-none"
                        : isSavedRecently 
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-200" 
                          : "bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white shadow-indigo-200"
                    )}
                  >
                    <Save size={15} />
                    <span>
                      {isAttendanceReadOnlyForGradeSupervisor
                        ? 'حالت فقط مشاهده'
                        : isSaving 
                          ? 'در حال ثبت...' 
                          : 'ثبت نهایی حضور و غیاب'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Student Roster Table */}
              {enrolledStudents.length === 0 ? (
                <div className="p-10 text-center space-y-2">
                  <AlertCircle size={36} className="text-slate-300 mx-auto" />
                  <p className="text-xs font-bold text-slate-600">هیچ طلبه‌ای برای این کلاس ثبت‌نام نشده است.</p>
                </div>
              ) : filteredRosterStudents.length === 0 ? (
                <div className="p-10 text-center space-y-2 bg-slate-50/50 rounded-2xl m-4 border border-dashed border-slate-200">
                  <AlertCircle size={32} className="text-slate-400 mx-auto" />
                  <p className="text-xs font-bold text-slate-600">طلبه‌ای با شیوه ثبت انتخابی یافت نشد.</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 px-3 sm:px-5">
                  {filteredRosterStudents.map((student, index) => {
                    const currentStatus = studentsAttendance[student.id]; // undefined if not chosen yet
                    const studentNote = studentNotes[student.id] || '';
                    const hasWarning = !!studentWarnings[student.id];
                    const isExc = studentExcused[student.id]?.isExcused;
                    const isHighlighted = initialStudentId && String(student.id) === String(initialStudentId);

                    const sessionDetail = currentSessionRecord?.students?.find(s => 
                      String(s.studentId) === String(student.id) || (s.nationalId && s.nationalId === student.nationalId)
                    );
                    const isSelf = sessionDetail?.recordedMethod === 'self_reporting' || (
                      currentProgram?.attendanceType === 'self_reporting' && Boolean(currentStatus && currentStatus !== 'unspecified')
                    );

                    return (
                      <div 
                        key={student.id}
                        id={`attendance-student-${student.id}`}
                        className={cn(
                          "py-3 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-2 rounded-xl transition-all duration-300",
                          isHighlighted 
                            ? "bg-amber-50/90 ring-2 ring-amber-400 shadow-sm" 
                            : !currentStatus
                              ? "bg-slate-50/40 hover:bg-slate-50/80"
                              : "hover:bg-slate-50/80"
                        )}
                      >
                        {/* Student Info */}
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-500 font-mono text-[11px] flex items-center justify-center font-bold">
                            {index + 1}
                          </span>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-black text-slate-900">{formatStudentDisplayName(student, student.name)}</span>
                              {student.grade && (
                                <span className="text-[10px] bg-indigo-50 text-indigo-700 px-1.5 py-0.2 rounded border border-indigo-100">
                                  {student.grade}
                                </span>
                              )}
                              {(!currentStatus || currentStatus === 'unspecified') && (isSuperAdmin || isEducationManager || isGradeSupervisor) && (
                                <span className="text-[10px] bg-amber-50 text-amber-800 font-bold px-1.5 py-0.2 rounded border border-amber-200">
                                  تعیین‌نشده (نامشخص)
                                </span>
                              )}
                              {hasWarning && (
                                <span className="text-[10px] bg-rose-100 text-rose-800 font-black px-1.5 py-0.2 rounded border border-rose-200 flex items-center gap-0.5">
                                  <AlertTriangle size={10} />
                                  <span>اخطار آموزشی</span>
                                </span>
                              )}
                              {/* شیوه ثبت badge (نماینده یا خوداظهاری) */}
                              {currentStatus && currentStatus !== 'unspecified' ? (
                                isSelf ? (
                                  <span className="text-[10px] bg-emerald-100 text-emerald-800 font-black px-2 py-0.5 rounded-md border border-emerald-300 flex items-center gap-1 shadow-2xs">
                                    <Sparkles size={11} className="text-emerald-700" />
                                    <span>شیوه ثبت: خوداظهاری</span>
                                  </span>
                                ) : (
                                  <span className="text-[10px] bg-indigo-50 text-indigo-800 font-bold px-2 py-0.5 rounded-md border border-indigo-200 flex items-center gap-1">
                                    <UserCheck size={11} className="text-indigo-600" />
                                    <span>شیوه ثبت: نماینده</span>
                                  </span>
                                )
                              ) : (isSuperAdmin || isEducationManager || isGradeSupervisor) ? (
                                <span className="text-[10px] bg-slate-100 text-slate-400 font-medium px-1.5 py-0.2 rounded border border-slate-200">
                                  شیوه ثبت: ثبت‌نشده
                                </span>
                              ) : null}
                            </div>
                            {student.nationalId && (
                              <span className="text-[10px] text-slate-400 font-mono">کد ملی: {student.nationalId}</span>
                            )}
                          </div>
                        </div>

                        {/* Interactive Status Buttons & Individual Note */}
                        <div className={cn("flex items-center gap-2 flex-wrap", isAdminMobile && "w-full")}>
                          {/* Status Options - Role Aware */}
                          <div className={cn(
                            "rounded-xl p-1 bg-slate-100/90 border border-slate-200",
                            isAdminMobile ? "grid grid-cols-3 sm:grid-cols-5 w-full gap-1" : "inline-flex"
                          )}>
                            {/* 1. Present */}
                            <button
                              type="button"
                              disabled={isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                              onClick={() => handleSetStudentStatus(student.id, 'present')}
                              className={cn(
                                "px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer",
                                isAdminMobile && "min-h-[38px]",
                                currentStatus === 'present'
                                  ? "bg-emerald-600 text-white shadow-xs scale-102"
                                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60",
                                (isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor) && "opacity-60 cursor-not-allowed"
                              )}
                            >
                              <CheckCircle2 size={12} />
                              <span>حاضر</span>
                            </button>

                            {/* 2. Absent */}
                            <button
                              type="button"
                              disabled={isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                              onClick={() => handleSetStudentStatus(student.id, 'absent')}
                              className={cn(
                                "px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer",
                                isAdminMobile && "min-h-[38px]",
                                currentStatus === 'absent'
                                  ? "bg-rose-600 text-white shadow-xs scale-102"
                                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60",
                                (isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor) && "opacity-60 cursor-not-allowed"
                              )}
                            >
                              <XCircle size={12} />
                              <span>غایب</span>
                            </button>

                            {/* 3. Late */}
                            <button
                              type="button"
                              disabled={isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                              onClick={() => handleSetStudentStatus(student.id, 'late')}
                              className={cn(
                                "px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer",
                                isAdminMobile && "min-h-[38px]",
                                currentStatus === 'late'
                                  ? "bg-amber-500 text-white shadow-xs scale-102"
                                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60",
                                (isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor) && "opacity-60 cursor-not-allowed"
                              )}
                            >
                              <Clock3 size={12} />
                              <span>تاخیر</span>
                            </button>

                            {/* 4. Excused - ONLY for Education Manager & Super Admin (and Grade Supervisor if editable) */}
                            {(isSuperAdmin || isEducationManager || (isGradeSupervisor && !isAttendanceReadOnlyForGradeSupervisor)) && (
                              <button
                                type="button"
                                disabled={isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                                onClick={() => handleSetStudentStatus(student.id, 'excused')}
                                className={cn(
                                  "px-2.5 py-1 rounded-lg text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer",
                                  isAdminMobile && "min-h-[38px]",
                                  currentStatus === 'excused'
                                    ? "bg-indigo-600 text-white shadow-xs scale-102"
                                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                                )}
                              >
                                <span>موجه</span>
                              </button>
                            )}

                            {/* 5. Unspecified - ONLY for Education Manager & Super Admin */}
                            {(isSuperAdmin || isEducationManager || (isGradeSupervisor && !isAttendanceReadOnlyForGradeSupervisor)) && (
                              <button
                                type="button"
                                disabled={isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                                onClick={() => handleSetStudentStatus(student.id, 'unspecified')}
                                className={cn(
                                  "px-2 py-1 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer",
                                  isAdminMobile && "min-h-[38px]",
                                  currentStatus === 'unspecified'
                                    ? "bg-slate-700 text-white shadow-xs"
                                    : "text-slate-500 hover:text-slate-800"
                                )}
                              >
                                <span>نامشخص</span>
                              </button>
                            )}
                          </div>

                          {/* Inline Late Minutes Control when status === 'late' */}
                          {currentStatus === 'late' && (() => {
                            const lm = studentLateMinutes[student.id] ?? Math.max(5, attendanceRules.minLateMinutes || 4);
                            const isBelowMin = attendanceRules.minLateMinutes > 0 && lm < attendanceRules.minLateMinutes;
                            const isOverMax = attendanceRules.maxLateAsAbsenceMinutes > 0 && lm > attendanceRules.maxLateAsAbsenceMinutes;
                            return (
                              <div className="flex items-center gap-1 bg-amber-50 px-2 py-1 rounded-xl border border-amber-200 text-[10px] font-bold text-amber-900 flex-wrap">
                                <span>مدت:</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={180}
                                  disabled={isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                                  value={lm}
                                  onChange={(e) => {
                                    const val = parseInt(e.target.value, 10);
                                    const capped = isNaN(val) ? 1 : Math.max(1, Math.min(180, val));
                                    setStudentLateMinutes(prev => ({ ...prev, [student.id]: capped }));
                                  }}
                                  className="w-12 px-1 py-0.5 bg-white border border-amber-300 rounded text-center font-mono font-bold text-[11px] text-amber-950 focus:outline-none focus:ring-1 focus:ring-amber-500"
                                />
                                <span className="text-[9.5px] text-amber-700">دقیقه</span>
                                {isBelowMin && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-200 text-[9.5px]">
                                    زیر {attendanceRules.minLateMinutes} دقیقه (بی‌اثر)
                                  </span>
                                )}
                                {isOverMax && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200 text-[9.5px]">
                                    بالای {attendanceRules.maxLateAsAbsenceMinutes} دقیقه (غیبت)
                                  </span>
                                )}
                              </div>
                            );
                          })()}

                          {/* Badge for unrecorded status - Visible for Education Manager / Admins / Supervisors (hidden from Representative) */}
                          {(!currentStatus || currentStatus === 'unspecified') && (isSuperAdmin || isEducationManager || isGradeSupervisor) && (
                            <span className="px-2 py-0.5 bg-amber-50 text-amber-800 text-[10px] font-bold rounded-lg border border-amber-200">
                              نامشخص
                            </span>
                          )}

                          {/* Justify Absence Button for Admins & Supervisors */}
                          {(isSuperAdmin || isEducationManager || (isGradeSupervisor && !isAttendanceReadOnlyForGradeSupervisor)) && (
                            <button
                              type="button"
                              onClick={() => {
                                setJustifyingStudent({ studentId: student.id, studentName: student.name });
                                setJustificationReasonInput(studentExcused[student.id]?.reason || '');
                              }}
                              className={cn(
                                "px-2 py-1 text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg border border-indigo-200 transition-colors cursor-pointer",
                                isAdminMobile && "min-h-[36px] px-3"
                              )}
                              title="موجه کردن غیبت با ذکر دلیل"
                            >
                              {isExc ? 'ویرایش موجهی' : 'موجه‌سازی'}
                            </button>
                          )}

                          {/* Educational Warning Checkbox for Admins & Supervisors */}
                          {(isSuperAdmin || isEducationManager || isGradeSupervisor) && (
                            <label className={cn(
                              "flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50/80 px-2 py-1 rounded-lg border border-rose-200 cursor-pointer",
                              isAdminMobile && "min-h-[36px] px-3"
                            )}>
                              <input
                                type="checkbox"
                                checked={hasWarning}
                                onChange={(e) => setStudentWarnings({ ...studentWarnings, [student.id]: e.target.checked })}
                                className="w-3.5 h-3.5 accent-rose-600 rounded cursor-pointer"
                              />
                              <span>اخطار آموزشی</span>
                            </label>
                          )}

                          {/* Optional note input for this student */}
                          <input
                            type="text"
                            disabled={isDateLockedForRepresentative}
                            placeholder="توضیح غیبت / علت..."
                            className={cn(
                              "px-2.5 py-1 text-[11px] border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-indigo-400 bg-white",
                              isAdminMobile ? "w-full min-h-[38px]" : "w-32 sm:w-40"
                            )}
                            value={studentNote}
                            onChange={(e) => setStudentNotes({ ...studentNotes, [student.id]: e.target.value })}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-rose-50/50 p-8 rounded-2xl border border-rose-200 text-center space-y-2">
              <UserX size={40} className="text-rose-400 mx-auto" />
              <h4 className="text-sm font-black text-rose-900">کلاس در تاریخ {selectedDate} لغو شده است</h4>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {cancellationType && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-rose-100 text-rose-900 border border-rose-200 text-[11px] font-bold">
                    نوع: {cancellationType}
                  </span>
                )}
                <span className={cn(
                  "px-2.5 py-0.5 rounded-lg text-[11px] font-black border",
                  isPaidCancellation
                    ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                    : "bg-slate-100 text-slate-700 border-slate-200"
                )}>
                  {isPaidCancellation ? 'به همراه حق‌الزحمه' : 'بدون حق‌الزحمه'}
                </span>
              </div>
              <p className="text-xs text-rose-700 font-medium">
                علت ثبت‌شده: {cancellationReason || 'بدون درج علت مشخص'}
              </p>
            </div>
          )}

          {/* Session Notes & Save Button */}
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <FileText size={16} className="text-indigo-600" />
                <span>توضیحات و گزارش برگزاری جلسه:</span>
              </span>
              <span className="text-[10px] text-slate-400 font-normal">
                (مباحث تدریس‌شده، تذکرات استاد، گزارش غیبت‌ها و موارد انضباطی)
              </span>
            </label>
            <textarea
              rows={3}
              disabled={isDateLockedForRepresentative}
              placeholder="توضیحات و نکات مربوط به این جلسه را بنویسید..."
              className="w-full p-3.5 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50 focus:bg-white transition-all resize-y font-medium text-slate-800 leading-relaxed"
              value={sessionNotes}
              onChange={(e) => setSessionNotes(e.target.value)}
            />

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <span className="text-[11px] text-slate-400 font-medium">
                ثبت‌کننده: {currentUser?.fullName || currentUser?.name || currentUser?.username}
              </span>
              <button
                type="button"
                onClick={handleSaveAttendance}
                disabled={isSaving || !currentProgram || isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor}
                className={cn(
                  "w-full sm:w-auto px-8 py-2.5 rounded-xl font-black text-xs transition-all shadow-md cursor-pointer flex items-center justify-center gap-2",
                  isDateLockedForRepresentative || isAttendanceReadOnlyForGradeSupervisor
                    ? "bg-slate-300 text-slate-500 cursor-not-allowed shadow-none"
                    : isSavedRecently 
                      ? "bg-emerald-600 text-white shadow-emerald-200" 
                      : "bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white shadow-indigo-200"
                )}
              >
                <Save size={16} />
                <span>
                  {isAttendanceReadOnlyForGradeSupervisor 
                    ? 'حالت فقط مشاهده (ویرایش محدود شده توسط آموزش)' 
                    : isSaving 
                      ? 'در حال ثبت...' 
                      : 'ثبت نهایی حضور و غیاب و توضیحات'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: COMPREHENSIVE REPORTS (گزارش‌ها و آمار غیبت) */}
      {/* ===================================================================== */}
      {activeTab === 'report' && (
        <div className="space-y-6">
          {/* Active Date Range Indicator Banner */}
          <div className="bg-indigo-50 border border-indigo-200/80 rounded-2xl p-3 px-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs font-bold text-indigo-950 shadow-2xs">
            <div className="flex items-center gap-2 flex-wrap">
              <CalendarIcon size={16} className="text-indigo-600 shrink-0" />
              <span>آمار و شاخص‌های آموزشی مربوط به بازه زمانی:</span>
              <span className="bg-white px-2.5 py-0.5 rounded-lg border border-indigo-200 text-indigo-700 font-mono font-black">
                {reportStartDate} تا {reportEndDate}
              </span>
            </div>
            <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setReportStartDate('1403/07/01');
                  setReportEndDate(getTodayShamsi());
                  showToast('بازه گزارش از ابتدای سال تحصیلی (۱ مهر) تا امروز تنظیم شد.');
                }}
                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-slate-950 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                title="مشاهده آمار کامل از اول مهر تا امروز"
              >
                <CalendarIcon size={13} />
                <span>از ابتدای سال تحصیلی</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const today = getTodayShamsi();
                  setReportStartDate(today);
                  setReportEndDate(today);
                  showToast('بازه آمار به «امروز» تغییر یافت.');
                }}
                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
              >
                <CalendarIcon size={13} />
                <span>امروز</span>
              </button>
            </div>
          </div>

          {/* Filters Bar */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            {/* Top Toolbar: Course Categories & View Mode Selectors for Level 2 Officials */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              {/* Category Selector (اصلی، مشاوره، پنج‌شنبه، تجمیعی) */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                <span className="text-xs font-black text-slate-800 shrink-0 flex items-center gap-1 ml-1">
                  <Layers size={14} className="text-indigo-600" />
                  <span>نوع درس:</span>
                </span>
                <button
                  type="button"
                  onClick={() => setReportCourseCategory('all')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 border",
                    reportCourseCategory === 'all'
                      ? "bg-slate-900 text-white border-slate-900 shadow-2xs"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
                  )}
                >
                  همه دروس (تجمیعی)
                </button>
                <button
                  type="button"
                  onClick={() => setReportCourseCategory('academic')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 border",
                    reportCourseCategory === 'academic'
                      ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                      : "bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200"
                  )}
                >
                  دروس اصلی (فقه و اصول)
                </button>
                <button
                  type="button"
                  onClick={() => setReportCourseCategory('counseling')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 border",
                    reportCourseCategory === 'counseling'
                      ? "bg-purple-600 text-white border-purple-600 shadow-2xs"
                      : "bg-purple-50 hover:bg-purple-100 text-purple-800 border-purple-200"
                  )}
                >
                  دروس مشاوره و تهذیب
                </button>
                <button
                  type="button"
                  onClick={() => setReportCourseCategory('thursday')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 border",
                    reportCourseCategory === 'thursday'
                      ? "bg-amber-600 text-white border-amber-600 shadow-2xs"
                      : "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200"
                  )}
                >
                  جلسات پنج‌شنبه‌ها
                </button>
              </div>

              {/* View Mode Selector (بر اساس طلبه، به ترتیب کلاس، تجمیعی خلاصه) */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                <span className="text-xs font-black text-slate-800 shrink-0 flex items-center gap-1 ml-1">
                  <SlidersHorizontal size={14} className="text-indigo-600" />
                  <span>چیدمان:</span>
                </span>
                <button
                  type="button"
                  onClick={() => setReportViewMode('student')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 border flex items-center gap-1",
                    reportViewMode === 'student'
                      ? "bg-indigo-700 text-white border-indigo-700 shadow-2xs"
                      : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                  )}
                  title="نمایش غیبت‌های هر طلبه کنار هم"
                >
                  <User size={13} />
                  <span>بر اساس طلبه</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportViewMode('class')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 border flex items-center gap-1",
                    reportViewMode === 'class'
                      ? "bg-emerald-700 text-white border-emerald-700 shadow-2xs"
                      : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                  )}
                  title="به ترتیب کلاس‌ها (مثلاً اول اصول استاد احمدی، سپس فقه و ...)"
                >
                  <BookOpen size={13} />
                  <span>تفکیک به ترتیب کلاس‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportViewMode('summary')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 border flex items-center gap-1",
                    reportViewMode === 'summary'
                      ? "bg-teal-700 text-white border-teal-700 shadow-2xs"
                      : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                  )}
                  title="یک سطر برای هر طلبه همراه با خلاصه غیبت در تمامی کلاس‌ها"
                >
                  <Layers size={13} />
                  <span>تجمیعی مختصر</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                <Filter size={15} className="text-indigo-600" />
                <span>فیلترهای گزارش حضور و غیاب:</span>
              </div>
              <span className="text-[11px] text-slate-500 font-medium">
                تعداد طلاب یافته شده: {studentReportList.length} نفر
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Search */}
              <div className="relative">
                <Search size={14} className="absolute right-3 top-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="جستجوی نام طلبه یا کد ملی..."
                  value={reportSearchQuery}
                  onChange={(e) => setReportSearchQuery(e.target.value)}
                  className="w-full pr-8 pl-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
                />
              </div>

              {/* Grade Filter */}
              <div>
                <select
                  value={reportGradeFilter}
                  onChange={(e) => setReportGradeFilter(e.target.value)}
                  className="w-full p-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                >
                  <option value="all">همه پایه‌های تحصیلی</option>
                  <option value="پایه ۷">پایه ۷</option>
                  <option value="پایه ۸">پایه ۸</option>
                  <option value="پایه ۹">پایه ۹</option>
                  <option value="پایه ۱۰">پایه ۱۰</option>
                  <option value="پایه ۱۱">پایه ۱۱</option>
                </select>
              </div>

              {/* Program Filter */}
              <div>
                <select
                  value={reportProgramFilter}
                  onChange={(e) => setReportProgramFilter(e.target.value)}
                  className="w-full p-2 text-xs font-bold border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                >
                  {isRepresentative ? (
                    <>
                      {representativePrograms.length > 1 && <option value="all">همه کلاس‌های تحت نمایندگی شما</option>}
                      {representativePrograms.map(p => (
                        <option key={p.id} value={p.id}>{p.title} {p.grade ? `(${p.grade})` : ''}</option>
                      ))}
                    </>
                  ) : (
                    <>
                      <option value="all">همه کلاس‌های درسی</option>
                      {programs
                        .filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted')
                        .map(p => (
                          <option key={p.id} value={p.id}>{p.title} {p.grade ? `(${p.grade})` : ''}</option>
                        ))}
                    </>
                  )}
                </select>
              </div>

              {/* Start Date & End Date Filter with Today Button */}
              <div className="col-span-1 sm:col-span-2 flex items-center gap-1.5">
                <div className="flex-1">
                  <ShamsiDatePicker
                    value={reportStartDate}
                    onChange={(d) => setReportStartDate(d)}
                    placeholder="از تاریخ..."
                  />
                </div>
                <span className="text-xs font-bold text-slate-400 shrink-0">تا</span>
                <div className="flex-1">
                  <ShamsiDatePicker
                    value={reportEndDate}
                    onChange={(d) => setReportEndDate(d)}
                    placeholder="تا تاریخ..."
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const today = getTodayShamsi();
                    setReportStartDate(today);
                    setReportEndDate(today);
                    showToast('بازه زمانی به «امروز» تغییر یافت.');
                  }}
                  className="px-2.5 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl text-xs font-black transition-all cursor-pointer shrink-0 shadow-2xs flex items-center gap-1"
                  title="تنظیم بازه زمانی به تاریخ امروز"
                >
                  <CalendarIcon size={14} />
                  <span>امروز</span>
                </button>
              </div>
            </div>
          </div>

          {/* Student Analytics Table / View Modes */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-xs font-black text-slate-800 flex items-center gap-2">
                <Users size={16} className="text-indigo-600" />
                <span>
                  {reportViewMode === 'class' 
                    ? 'گزارش غیبت‌ها به تفکیک و به ترتیب کلاس‌ها' 
                    : reportViewMode === 'summary' 
                    ? 'جدول تجمیعی خلاصه غیبت طلاب در تمامی کلاس‌ها' 
                    : 'جدول آماری وضعیت حضور و غیاب طلاب'}
                </span>
              </h3>

              <div className="flex items-center gap-2 flex-wrap">
                {/* Default view toggle: Absents only vs All students */}
                <button
                  type="button"
                  onClick={() => setReportShowAllStudents(!reportShowAllStudents)}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer",
                    reportShowAllStudents
                      ? "bg-indigo-600 text-white border-indigo-700 shadow-xs"
                      : "bg-white hover:bg-indigo-50 text-indigo-700 border-indigo-200"
                  )}
                  title="تغییر حالت نمایش بین همه طلاب و فقط غایبین"
                >
                  <Users size={14} />
                  <span>{reportShowAllStudents ? 'نمایش همه طلاب (پیش‌فرض)' : 'نمایش فقط غایبین'}</span>
                </button>

                {/* Filter by Registration Method (شیوه ثبت: نماینده / خوداظهاری) */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500">شیوه ثبت:</span>
                  <select
                    value={reportMethodFilter}
                    onChange={(e) => setReportMethodFilter(e.target.value as any)}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-800 outline-none cursor-pointer"
                  >
                    <option value="all">همه شیوه‌ها</option>
                    <option value="representative">👥 نماینده</option>
                    <option value="self_reporting">✨ خوداظهاری</option>
                  </select>
                </div>

                {/* Sort selector */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-500">مرتب‌سازی:</span>
                  <select
                    value={reportSortBy}
                    onChange={(e) => setReportSortBy(e.target.value as 'absent' | 'class')}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-800 outline-none cursor-pointer"
                  >
                    <option value="absent">بر اساس غیبت</option>
                    <option value="class">بر اساس نام کلاس / درس</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => setReportWarningOnlyFilter(!reportWarningOnlyFilter)}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5 cursor-pointer",
                    reportWarningOnlyFilter
                      ? "bg-rose-600 text-white border-rose-700 shadow-xs"
                      : "bg-white hover:bg-rose-50 text-rose-700 border-rose-200"
                  )}
                >
                  <AlertOctagon size={14} />
                  <span>فقط مشمولین اخطار</span>
                </button>
                {reportViewMode === 'summary' && (
                  <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-teal-200 bg-teal-50/70 text-teal-800 cursor-pointer select-none hover:bg-teal-100/70 transition-colors">
                    <input
                      type="checkbox"
                      checked={showSummaryCourseBreakdown}
                      onChange={(e) => setShowSummaryCourseBreakdown(e.target.checked)}
                      className="w-3.5 h-3.5 accent-teal-700 rounded cursor-pointer"
                    />
                    <span>نمایش خلاصه غیبت‌ها به تفکیک دروس</span>
                  </label>
                )}
                <button
                  type="button"
                  onClick={handleExportReportToExcel}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <FileSpreadsheet size={14} />
                  <span>خروجی اکسل (Excel)</span>
                </button>
              </div>
            </div>

            {/* Active Tardiness & Conversion Rules Banner */}
            <div className="px-4 py-2 bg-amber-50/70 border-b border-amber-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 flex-wrap text-amber-950 font-bold">
                <Clock3 size={14} className="text-amber-600 shrink-0" />
                <span>ضوابط فعال تاخیر در این گزارش:</span>
                <span className="px-2 py-0.5 rounded-lg bg-white border border-amber-200 text-emerald-800 font-bold">
                  {attendanceRules.minLateMinutes > 0
                    ? `تاخیر زیر ${attendanceRules.minLateMinutes} دقیقه بی‌اثر`
                    : 'همه تاخیرها محاسبه می‌شود'}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-white border border-amber-200 text-rose-800 font-bold">
                  {attendanceRules.maxLateAsAbsenceMinutes > 0
                    ? `تاخیر بالای ${attendanceRules.maxLateAsAbsenceMinutes} دقیقه = غیبت`
                    : 'تبدیل تاخیر طولانی به غیبت غیرفعال'}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-white border border-amber-200 text-indigo-800 font-bold">
                  {attendanceRules.latesPerAbsence > 0
                    ? `هر ${attendanceRules.latesPerAbsence} تاخیر = ۱ غیبت در گزارش بازه‌ای`
                    : 'تبدیل تجمع تاخیر به غیبت غیرفعال'}
                </span>
              </div>
              {(isSuperAdmin || isEducationManager) && (
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="text-[11px] font-bold text-indigo-700 hover:text-indigo-900 underline cursor-pointer"
                >
                  تغییر ضوابط در تنظیمات
                </button>
              )}
            </div>

            {/* VIEW MODE 1: CLASS GROUPED (به ترتیب کلاس‌ها - مثلاً ابتدا اصول استاد احمدی، سپس فقه و ...) */}
            {reportViewMode === 'class' ? (
              <div className="p-4 space-y-6">
                {classGroupedReportList.length === 0 ? (
                  <div className="text-center py-10 space-y-2 text-slate-500">
                    <BookOpen size={32} className="mx-auto text-slate-300" />
                    <p className="text-xs font-bold">هیچ کلاسی با غایبین طبق فیلترهای انتخابی یافت نشد.</p>
                  </div>
                ) : (
                  classGroupedReportList.map(cGroup => (
                    <div key={cGroup.programId} className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs bg-white space-y-0">
                      {/* Class Group Banner Header */}
                      <div className="bg-gradient-to-r from-indigo-600 via-indigo-700 to-blue-700 text-white p-3 px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <BookOpen size={16} className="text-amber-400 shrink-0" />
                          <span className="font-black text-xs sm:text-sm">کلاس: «{cGroup.programTitle}»</span>
                          {cGroup.grade && (
                            <span className="bg-white/10 text-indigo-200 px-2 py-0.5 rounded-lg text-[10px] font-bold border border-white/10">
                              پایه {cGroup.grade}
                            </span>
                          )}
                          {cGroup.teacherName && (
                            <span className="text-[11px] text-slate-300 font-medium">
                              • استاد: {cGroup.teacherName}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
                          <span className="text-[11px] font-bold bg-emerald-400/20 text-emerald-200 px-2.5 py-0.5 rounded-full border border-emerald-300/30">
                            تعداد روزهای مشمول: {cGroup.classEligibleDaysCount} روز
                          </span>
                          <span className="text-[11px] font-bold bg-amber-400/20 text-amber-300 px-2.5 py-0.5 rounded-full border border-amber-400/30">
                            تعداد طلاب: {cGroup.studentsList.length} نفر
                          </span>
                        </div>
                      </div>

                      {/* Class Student Sub-table */}
                      <div className="overflow-x-auto">
                        <table className="w-full text-right text-xs">
                          <thead>
                            <tr className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 text-[11px]">
                              <th className="p-2.5">ردیف</th>
                              <th className="p-2.5">نام و نام خانوادگی طلبه</th>
                              <th className="p-2.5 text-center text-slate-700">تعداد روزهای مشمول</th>
                              <th className="p-2.5 text-center text-rose-700">غیبت غیرموجه</th>
                              <th className="p-2.5 text-center text-indigo-700">غیبت موجه</th>
                              <th className="p-2.5 text-center text-amber-700">تاخیر</th>
                              <th className="p-2.5 text-center text-rose-800">اخطارهای آموزشی غیبت از ابتدا تا کنون</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {cGroup.studentsList.map((stItem, idx) => (
                              <tr key={stItem.student.id} className="hover:bg-slate-50/80 transition-colors">
                                <td className="p-2.5 font-mono text-slate-400 font-bold">{idx + 1}</td>
                                <td className="p-2.5 font-black text-slate-900">{formatStudentDisplayName(stItem.student, stItem.student.name)}</td>
                                <td className="p-2.5 text-center font-mono font-bold text-slate-700">
                                  <span className="px-2 py-0.5 bg-slate-100 text-slate-800 rounded-md border border-slate-200">
                                    {stItem.eligibleDaysCount} روز
                                  </span>
                                </td>
                                <td className="p-2.5 text-center font-mono font-black text-rose-600">
                                  {stItem.absentCount > 0 ? (
                                    <div className="inline-flex flex-col items-center gap-0.5">
                                      <span className="px-2 py-0.5 bg-rose-100 text-rose-800 rounded-md">
                                        {stItem.absentCount} جلسه
                                      </span>
                                      {(stItem as any).lateConvertedAbsences > 0 && (
                                        <span className="text-[9.5px] font-bold text-amber-700">
                                          (+{(stItem as any).lateConvertedAbsences} از تاخیر)
                                        </span>
                                      )}
                                    </div>
                                  ) : '0'}
                                </td>
                                <td className="p-2.5 text-center font-mono font-bold text-indigo-700">
                                  {stItem.excusedCount > 0 ? `${stItem.excusedCount} جلسه` : '0'}
                                </td>
                                <td className="p-2.5 text-center font-mono font-bold text-amber-700">
                                  {stItem.lateCount > 0 ? `${stItem.lateCount} مورد` : '0'}
                                </td>
                                <td className="p-2.5 text-center font-mono font-black text-rose-800">
                                  {stItem.allTimeAbsenceWarningCount > 0 ? (
                                    <span className="px-2 py-0.5 bg-rose-600 text-white rounded-md text-[10px]">
                                      {stItem.allTimeAbsenceWarningCount} اخطار
                                    </span>
                                  ) : '---'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : reportViewMode === 'summary' ? (
              /* VIEW MODE 2: AGGREGATED CONCISE SUMMARY (یک سطر برای هر طلبه؛ ستون تفکیک دروس فقط با تیک فعال‌سازی) */
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="bg-slate-100/80 text-slate-700 font-black border-b border-slate-200">
                      <th className="p-3">ردیف</th>
                      <th className="p-3">نام طلبه</th>
                      <th className="p-3">پایه</th>
                      <th className="p-3 text-center">شیوه ثبت</th>
                      {showSummaryCourseBreakdown && (
                        <th className="p-3">خلاصه غیبت‌ها به تفکیک دروس</th>
                      )}
                      <th className="p-3 text-center text-rose-700">کل غیرموجه</th>
                      <th className="p-3 text-center text-indigo-700">کل موجه</th>
                      <th className="p-3 text-center text-amber-700">تاخیرها</th>
                      <th className="p-3 text-center text-rose-800">اخطارهای آموزشی غیبت از ابتدا تا کنون</th>
                      <th className="p-3 text-center">جزئیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentReportList.map((item, idx) => {
                      const isOverThreshold = item.absentCount >= (settings.unexcusedWarningThreshold || 3);
                      return (
                        <tr key={item.student.id} className={cn(
                          "transition-colors",
                          isOverThreshold ? "bg-rose-50/40 hover:bg-rose-50/70" : "hover:bg-slate-50/80"
                        )}>
                          <td className="p-3 font-mono text-slate-400 font-bold">{idx + 1}</td>
                          <td className="p-3 font-black text-slate-900">{formatStudentDisplayName(item.student, item.student.name)}</td>
                          <td className="p-3 text-slate-600 font-bold">{item.student.grade || '---'}</td>
                          <td className="p-3 text-center">
                            {(item as any).recordingMethodSummary === 'self_reporting' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                                <Sparkles size={11} className="text-emerald-700" />
                                <span>خوداظهاری</span>
                              </span>
                            ) : (item as any).recordingMethodSummary === 'mixed' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                <span>ترکیبی</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                                <UserCheck size={11} className="text-indigo-600" />
                                <span>نماینده</span>
                              </span>
                            )}
                          </td>
                          {showSummaryCourseBreakdown && (
                            <td className="p-3">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {Object.entries((item as any).courseBreakdown || {}).length === 0 ? (
                                  <span className="text-[11px] text-slate-400 font-medium">بدون غیبت</span>
                                ) : (
                                  Object.entries((item as any).courseBreakdown || {}).map(([pTitle, counts]: [string, any]) => {
                                    if (counts.absent === 0 && counts.excused === 0) return null;
                                    return (
                                      <span key={pTitle} className="px-2 py-1 rounded-lg text-[10.5px] font-bold bg-slate-100 text-slate-800 border border-slate-200 flex items-center gap-1">
                                        <span>{pTitle}:</span>
                                        <span className="font-mono text-rose-700 font-black">{counts.absent} غیرموجه</span>
                                        {counts.excused > 0 && <span className="font-mono text-indigo-700 font-bold">(+{counts.excused} موجه)</span>}
                                      </span>
                                    );
                                  })
                                )}
                              </div>
                            </td>
                          )}
                          <td className="p-3 text-center font-mono font-black text-rose-600">
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <span>{item.absentCount}</span>
                              {(item as any).lateConvertedAbsences > 0 && (
                                <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                                  شامل +{(item as any).lateConvertedAbsences} از تاخیر
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-center font-mono font-bold text-indigo-700">{item.excusedCount}</td>
                          <td className="p-3 text-center font-mono font-bold text-amber-700">{item.lateCount}</td>
                          <td className="p-3 text-center font-mono font-black text-rose-800">
                            {item.allTimeAbsenceWarningCount > 0 ? (
                              <span className="px-2 py-0.5 bg-rose-600 text-white rounded-md">
                                {item.allTimeAbsenceWarningCount} اخطار
                              </span>
                            ) : '---'}
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedStudentDrilldown(item)}
                                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg font-bold text-[11px] border border-indigo-200 transition-colors cursor-pointer"
                              >
                                ریز جلسات
                              </button>
                              {(isEducationManager || isSuperAdmin || isGradeSupervisor) && (() => {
                                const isWarningLockedInRange = Boolean(lockedWarningStudentIds[item.student.id]);
                                return (
                                  <button
                                    type="button"
                                    disabled={isWarningLockedInRange}
                                    onClick={() => {
                                      if (isWarningLockedInRange) return;
                                      setIssuingWarningStudent({
                                        student: item.student,
                                        absentCount: item.absentCount,
                                        programTitle: reportProgramFilter !== 'all' ? programs.find(p => p.id === reportProgramFilter)?.title : 'دروس مدرسه'
                                      });
                                      setWarningReasonInput(`اخطار آموزشی به دلیل ${item.absentCount} جلسه غیبت غیرموجه در درس.`);
                                    }}
                                    className={cn(
                                      "px-2 py-1 rounded-lg font-bold text-[11px] border transition-colors flex items-center gap-1",
                                      isWarningLockedInRange
                                        ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-75"
                                        : "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 cursor-pointer"
                                    )}
                                    title={
                                      isWarningLockedInRange
                                        ? "اخطار در این بازه ثبت شد؛ برای صدور مجدد، بازه زمانی را تغییر دهید و سپس به این بازه برگردید."
                                        : "صدور اخطار آموزشی رسمی"
                                    }
                                  >
                                    {isWarningLockedInRange ? <Lock size={11} /> : <AlertTriangle size={11} />}
                                    <span>{isWarningLockedInRange ? 'اخطار ثبت شد' : 'صدور اخطار'}</span>
                                  </button>
                                );
                              })()}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              /* VIEW MODE 3: DEFAULT PER-STUDENT LIST (بر اساس هر طلبه) */
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="bg-slate-100/80 text-slate-700 font-black border-b border-slate-200">
                      <th className="p-3">ردیف</th>
                      <th className="p-3">نام طلبه</th>
                      <th className="p-3">پایه</th>
                      <th className="p-3">کلاس / درس</th>
                      <th className="p-3 text-center">شیوه ثبت</th>
                      <th className="p-3 text-center">جلسات مشمول</th>
                      <th className="p-3 text-center text-emerald-800">حاضر</th>
                      <th className="p-3 text-center text-rose-700">غیبت غیرموجه</th>
                      <th className="p-3 text-center text-indigo-700">غیبت موجه</th>
                      <th className="p-3 text-center text-amber-700">تاخیر</th>
                      <th className="p-3 text-center text-rose-800">اخطارهای آموزشی غیبت از ابتدا تا کنون</th>
                      <th className="p-3 text-center">عملیات و جزئیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {studentReportList.map((item, idx) => {
                      const isOverThreshold = item.absentCount >= (settings.unexcusedWarningThreshold || 3);
                      return (
                        <tr key={item.student.id} className={cn(
                          "transition-colors",
                          isOverThreshold ? "bg-rose-50/40 hover:bg-rose-50/70" : "hover:bg-slate-50/80"
                        )}>
                          <td className="p-3 font-mono text-slate-400 font-bold">{idx + 1}</td>
                          <td className="p-3 font-black text-slate-900">
                            <div className="flex items-center gap-1.5">
                              <span>{formatStudentDisplayName(item.student, item.student.name)}</span>
                              {isOverThreshold && (
                                <span className="px-1.5 py-0.5 bg-rose-100 text-rose-800 text-[10px] font-black rounded-md border border-rose-200">
                                  مشمول اخطار
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-slate-600 font-bold">{item.student.grade || '---'}</td>
                          <td className="p-3 text-indigo-900 font-bold">
                            <span className="bg-indigo-50/80 text-indigo-800 px-2 py-0.5 rounded-lg border border-indigo-100 text-[11px]">
                              {(item as any).programTitleSummary || 'عمومی'}
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            {(item as any).recordingMethodSummary === 'self_reporting' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                                <Sparkles size={11} className="text-emerald-700" />
                                <span>خوداظهاری</span>
                              </span>
                            ) : (item as any).recordingMethodSummary === 'mixed' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                                <Users size={11} className="text-amber-700" />
                                <span>ترکیبی</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                                <UserCheck size={11} className="text-indigo-600" />
                                <span>نماینده</span>
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-center font-mono font-bold">{item.heldSessionsEnrolled}</td>
                          <td className="p-3 text-center font-mono font-black text-emerald-700">{item.presentCount}</td>
                          <td className="p-3 text-center font-mono font-black text-rose-600">
                            {item.absentCount > 0 ? (
                              <div className="inline-flex flex-col items-center gap-0.5">
                                <span className="px-2 py-0.5 bg-rose-100 text-rose-800 rounded-md">
                                  {item.absentCount}
                                </span>
                                {(item as any).lateConvertedAbsences > 0 && (
                                  <span className="text-[9.5px] font-bold text-amber-700 whitespace-nowrap">
                                    (+{(item as any).lateConvertedAbsences} از تاخیر)
                                  </span>
                                )}
                              </div>
                            ) : '0'}
                          </td>
                          <td className="p-3 text-center font-mono font-bold text-indigo-700">{item.excusedCount}</td>
                          <td className="p-3 text-center font-mono font-bold text-amber-700">{item.lateCount}</td>
                          <td className="p-3 text-center font-mono font-black text-rose-800">
                            {item.allTimeAbsenceWarningCount > 0 ? (
                              <span className="px-2 py-0.5 bg-rose-600 text-white rounded-md" title={`تعداد اخطار ثبت شده در بازه: ${item.warningCount}`}>
                                {item.allTimeAbsenceWarningCount} اخطار
                              </span>
                            ) : '---'}
                          </td>
                          <td className="p-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedStudentDrilldown(item)}
                                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg font-bold text-[11px] border border-indigo-200 transition-colors cursor-pointer"
                              >
                                ریز جلسات
                              </button>

                              {(isEducationManager || isSuperAdmin || isGradeSupervisor) && (() => {
                                const isWarningLockedInRange = Boolean(lockedWarningStudentIds[item.student.id]);
                                return (
                                  <button
                                    type="button"
                                    disabled={isWarningLockedInRange}
                                    onClick={() => {
                                      if (isWarningLockedInRange) return;
                                      setIssuingWarningStudent({
                                        student: item.student,
                                        absentCount: item.absentCount,
                                        programTitle: reportProgramFilter !== 'all' ? programs.find(p => p.id === reportProgramFilter)?.title : 'دروس مدرسه'
                                      });
                                      setWarningReasonInput(`اخطار آموزشی به دلیل ${item.absentCount} جلسه غیبت غیرموجه در درس.`);
                                    }}
                                    className={cn(
                                      "px-2 py-1 rounded-lg font-bold text-[11px] border transition-colors flex items-center gap-1",
                                      isWarningLockedInRange
                                        ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-75"
                                        : "bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200 cursor-pointer"
                                    )}
                                    title={
                                      isWarningLockedInRange
                                        ? "اخطار در این بازه ثبت شد؛ برای صدور مجدد، بازه زمانی را تغییر دهید و سپس به این بازه برگردید."
                                        : "صدور اخطار آموزشی رسمی"
                                    }
                                  >
                                    {isWarningLockedInRange ? <Lock size={11} /> : <AlertTriangle size={11} />}
                                    <span>{isWarningLockedInRange ? 'اخطار ثبت شد' : 'صدور اخطار'}</span>
                                  </button>
                                );
                              })()}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Bottom Analytics & KPI Summary Section */}
          <div className="pt-6 border-t border-slate-200 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <BarChart3 size={20} className="text-indigo-600" />
                <span>خلاصه شاخص‌ها و تحلیل گرافیکی غیبت‌ها</span>
              </h3>
              <span className="text-[11px] font-bold text-slate-500">
                بر اساس داده‌های بازه زمانی انتخاب‌شده
              </span>
            </div>

            {/* 1. The 4 KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
              {/* Card 1 */}
              <div className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-indigo-700 to-blue-700 text-white p-4 rounded-2xl border border-indigo-400/40 shadow-lg shadow-indigo-600/20 group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-white/10 rounded-full blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-bold text-indigo-100 block">کل جلسات تشکیل شده</span>
                    <div className="text-2xl font-black font-mono text-white mt-1 flex items-baseline gap-1">
                      <span>{studentMetrics.heldSessions}</span>
                      <span className="text-[10px] text-indigo-200 font-medium font-vazir">جلسه</span>
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center text-white shadow-inner">
                    <BookOpen size={20} />
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-white/20 flex items-center justify-between text-[10px] text-indigo-100">
                  <span>وضعیت حضور: {studentMetrics.presents} جلسه حاضر</span>
                  <span className="font-mono text-emerald-200 font-bold">
                    {reportAnalytics.presentRatio}%
                  </span>
                </div>
              </div>

              {/* Card 2 */}
              <div className="relative overflow-hidden bg-gradient-to-br from-rose-500 via-rose-600 to-red-600 text-white p-4 rounded-2xl border border-rose-400/40 shadow-lg shadow-rose-600/20 group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-white/10 rounded-full blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-bold text-rose-100 block">غیبت‌ها (کل غیرموجه و موجه)</span>
                    <div className="text-2xl font-black font-mono text-white mt-1 flex items-baseline gap-1">
                      <span>{studentMetrics.totalAbsences}</span>
                      <span className="text-[10px] text-rose-200 font-medium font-vazir">جلسه</span>
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center text-white shadow-inner">
                    <UserX size={20} />
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-white/20 flex items-center justify-between text-[10px] text-rose-100">
                  <span>غیرموجه: <strong className="text-white font-mono">{studentMetrics.absents}</strong></span>
                  <span>موجه: <strong className="text-rose-100 font-mono">{studentMetrics.excused}</strong></span>
                </div>
              </div>

              {/* Card 3 */}
              <div className="relative overflow-hidden bg-gradient-to-br from-amber-500 via-amber-600 to-orange-600 text-white p-4 rounded-2xl border border-amber-400/40 shadow-lg shadow-amber-600/20 group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-white/10 rounded-full blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-bold text-amber-100 block">تأخیرها</span>
                    <div className="text-2xl font-black font-mono text-white mt-1 flex items-baseline gap-1">
                      <span>{studentMetrics.lates}</span>
                      <span className="text-[10px] text-amber-200 font-medium font-vazir">مورد</span>
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center text-white shadow-inner">
                    <Clock3 size={20} />
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-white/20 flex items-center justify-between text-[10px] text-amber-100">
                  <span>ثبت تاخیر ورود</span>
                  <span className="font-mono text-white font-bold">{studentMetrics.lates > 0 ? 'کسر انضباط' : 'بدون تاخیر'}</span>
                </div>
              </div>

              {/* Card 4 */}
              <div className="relative overflow-hidden bg-gradient-to-br from-purple-600 via-purple-700 to-violet-700 text-white p-4 rounded-2xl border border-purple-400/40 shadow-lg shadow-purple-600/20 group">
                <div className="absolute top-0 right-0 w-24 h-24 bg-white/10 rounded-full blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-bold text-purple-100 block">اخطارهای آموزشی</span>
                    <div className="text-2xl font-black font-mono text-white mt-1 flex items-baseline gap-1">
                      <span>{studentMetrics.warnings}</span>
                      <span className="text-[10px] text-purple-200 font-medium font-vazir">اخطار</span>
                    </div>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center text-white shadow-inner">
                    <AlertTriangle size={20} />
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-white/20 flex items-center justify-between text-[10px] text-purple-100">
                  <span>اخطارهای قطعی</span>
                  <span className={cn("font-bold font-mono", studentMetrics.warnings > 0 ? "text-amber-300" : "text-emerald-200")}>
                    {studentMetrics.warnings > 0 ? 'نیازمند پیگیری' : 'پاک'}
                  </span>
                </div>
              </div>
            </div>

            {/* 2. Visual Graphs & Breakdown Row */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Visual Graph 1: Absence Distribution by Grade */}
              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <BarChart3 size={18} className="text-indigo-600" />
                    <h4 className="text-xs font-black text-slate-800">توزیع غیبت‌ها بر حسب پایه تحصیلی</h4>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">غیبت غیرموجه</span>
                </div>

                <div className="space-y-3">
                  {['۷', '۸', '۹', '۱۰'].map(gKey => {
                    const gData = reportAnalytics.gradeCounts[gKey];
                    const pct = Math.round((gData.absent / reportAnalytics.maxGradeAbsences) * 100);
                    return (
                      <div key={gKey} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-slate-700">{gData.label}</span>
                          <span className="font-mono font-black text-rose-600 text-[11px]">
                            {gData.absent} غیبت {gData.excused > 0 && <span className="text-indigo-600 font-bold text-[10px]">(+{gData.excused} موجه)</span>}
                          </span>
                        </div>
                        <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden flex">
                          <div 
                            className="bg-gradient-to-r from-rose-500 to-rose-600 h-full rounded-full transition-all duration-500" 
                            style={{ width: `${Math.max(gData.absent > 0 ? 8 : 0, pct)}%` }} 
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Visual Graph 2: School Attendance Ratio Gauge */}
              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <PieChart size={18} className="text-teal-600" />
                    <h4 className="text-xs font-black text-slate-800">نسبت ترکیبی کل حضور و غیبت</h4>
                  </div>
                  <span className="text-[10px] font-bold text-teal-700 font-mono">{reportAnalytics.presentRatio}٪ سلامت حضور</span>
                </div>

                {/* Progress Bar Stack */}
                <div className="space-y-3">
                  <div className="w-full bg-slate-100 h-4 rounded-full overflow-hidden flex p-0.5 border border-slate-200/80">
                    <div className="bg-emerald-500 h-full rounded-l-md transition-all" style={{ width: `${reportAnalytics.presentRatio}%` }} title={`حاضر: ${reportAnalytics.presentRatio}%`} />
                    <div className="bg-rose-500 h-full transition-all" style={{ width: `${reportAnalytics.absentRatio}%` }} title={`غایب: ${reportAnalytics.absentRatio}%`} />
                    <div className="bg-indigo-500 h-full transition-all" style={{ width: `${reportAnalytics.excusedRatio}%` }} title={`موجه: ${reportAnalytics.excusedRatio}%`} />
                    <div className="bg-amber-500 h-full rounded-r-md transition-all" style={{ width: `${reportAnalytics.lateRatio}%` }} title={`تاخیر: ${reportAnalytics.lateRatio}%`} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
                      <span className="text-emerald-900 font-bold text-[11px]">حاضر:</span>
                      <span className="font-mono font-black text-emerald-700">{reportAnalytics.presentRatio}٪</span>
                    </div>
                    <div className="p-2 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between">
                      <span className="text-rose-900 font-bold text-[11px]">غایب غیرموجه:</span>
                      <span className="font-mono font-black text-rose-700">{reportAnalytics.absentRatio}٪</span>
                    </div>
                    <div className="p-2 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between">
                      <span className="text-indigo-900 font-bold text-[11px]">غایب موجه:</span>
                      <span className="font-mono font-black text-indigo-700">{reportAnalytics.excusedRatio}٪</span>
                    </div>
                    <div className="p-2 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between">
                      <span className="text-amber-900 font-bold text-[11px]">با تاخیر:</span>
                      <span className="font-mono font-black text-amber-700">{reportAnalytics.lateRatio}٪</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Visual Graph 3: Top Absent Classes */}
              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <TrendingUp size={18} className="text-rose-600" />
                    <h4 className="text-xs font-black text-slate-800">بیشترین غیبت‌ها به تفکیک دروس</h4>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400">۴ درس اول</span>
                </div>

                <div className="space-y-2">
                  {reportAnalytics.topCourses.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-6">بدون غیبت ثبت‌شده در دروس</p>
                  ) : (
                    reportAnalytics.topCourses.map((c, cIdx) => (
                      <div key={cIdx} className="p-2.5 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-black text-slate-900 truncate text-[11px]">{c.title}</div>
                          {c.teacher && <div className="text-[10px] text-slate-500 font-medium">استاد: {c.teacher}</div>}
                        </div>
                        <span className="px-2.5 py-1 bg-rose-100 text-rose-800 rounded-xl font-mono font-black text-[11px] shrink-0 border border-rose-200">
                          {c.absent} غیبت
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: REPRESENTATIVES LIST (لیست نمایندگان کلاس‌ها) */}
      {/* ===================================================================== */}
      {activeTab === 'representatives_list' && !isOrdinaryStudent && !isRepresentative && (
        <div className="space-y-6 font-vazir">
          {/* Summary Metric Cards Header */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-gradient-to-br from-indigo-600 via-indigo-700 to-blue-700 text-white rounded-2xl border border-indigo-400/40 shadow-md">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-indigo-100 block">تعداد کل نمایندگان فعال</span>
                  <div className="text-2xl font-black font-mono text-white mt-1">
                    {representativesList.length} <span className="text-xs font-vazir text-indigo-200">نفر</span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center text-white">
                  <Users size={20} />
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-white/20 text-[10.5px] text-indigo-100">
                <span>دارای دسترسی ثبت حضور و غیاب کلاس‌ها</span>
              </div>
            </div>

            <div className="p-4 bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-700 text-white rounded-2xl border border-emerald-400/40 shadow-md">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-emerald-100 block">نمایندگان با تعهد بالای ۹۰٪</span>
                  <div className="text-2xl font-black font-mono text-white mt-1">
                    {representativesList.filter(r => r.commitmentPercent >= 90).length} <span className="text-xs font-vazir text-emerald-200">نفر</span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center text-white">
                  <CheckCircle2 size={20} />
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-white/20 text-[10.5px] text-emerald-100">
                <span>ثبت به‌موقع حضور و غیاب در مهلت مقرر</span>
              </div>
            </div>

            <div className="p-4 bg-gradient-to-br from-purple-600 via-purple-700 to-violet-700 text-white rounded-2xl border border-purple-400/40 shadow-md">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-purple-100 block">میانگین شاخص تعهد کل نمایندگان</span>
                  <div className="text-2xl font-black font-mono text-white mt-1">
                    {representativesList.length > 0 
                      ? `${Math.round(representativesList.reduce((acc, r) => acc + r.commitmentPercent, 0) / representativesList.length)}٪`
                      : '۱۰۰٪'}
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center text-white">
                  <Award size={20} />
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-white/20 text-[10.5px] text-purple-100">
                <span>نسبت جلسات ثبت‌شده به جلسات برگزار شده</span>
              </div>
            </div>
          </div>

          {/* Search & Toolbar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search size={15} className="absolute right-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="جستجوی نام نماینده، شماره همراه یا عنوان کلاس..."
                value={repSearchQuery}
                onChange={(e) => setRepSearchQuery(e.target.value)}
                className="w-full pr-9 pl-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-none font-bold"
              />
            </div>
            <span className="text-xs text-slate-500 font-bold self-end sm:self-center">
              نمایش {representativesList.length} نماینده کلاس
            </span>
          </div>

          {/* Active vs Former Representatives Sections */}
          {representativesList.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 border border-slate-200 text-center space-y-3">
              <Users size={48} className="mx-auto text-slate-300" />
              <h3 className="text-base font-black text-slate-800">هیچ نماینده‌ای یافت نشد</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                می‌توانید در بخش «برنامه‌های درسی»، با ویرایش مشخصات هر کلاس، نماینده کلاس مربوطه را تعیین نمایید.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Active Representatives Section */}
              <div className="space-y-3">
                <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                  <UserCheck size={16} className="text-indigo-600" />
                  <span>نمایندگان فعال کلاس‌ها ({representativesList.filter(r => !r.isFormerRep).length} نفر)</span>
                </h3>

                {representativesList.filter(r => !r.isFormerRep).length === 0 ? (
                  <div className="bg-white rounded-2xl p-6 border border-slate-200 text-center text-slate-500 text-xs font-bold">
                    هیچ نماینده فعالی یافت نشد.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {representativesList.filter(r => !r.isFormerRep).map(rep => {
                      const noteVal = repNotesMap[rep.id] || '';
                      return (
                        <div key={rep.id} className="bg-white rounded-xl p-3 border border-slate-200 shadow-2xs space-y-2.5 hover:border-indigo-300 transition-all text-xs">
                          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
                            {/* Rep Info */}
                            <div className="flex items-center gap-2 min-w-0">
                              <StudentAvatar
                                photoUrl={rep.photoUrl}
                                name={rep.name}
                                className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-100 font-black text-indigo-700 text-xs"
                                fallback={<UserCheck size={16} />}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <h3 className="text-xs font-black text-slate-900 truncate">{rep.name}</h3>
                                  {rep.grade && (
                                    <span className="px-1.5 py-0.2 bg-slate-100 text-slate-700 text-[9.5px] font-bold rounded border border-slate-200">
                                      {rep.grade}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 text-[10.5px] text-slate-500 font-medium mt-0.5 flex-wrap">
                                  {rep.mobile ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(rep.mobile || '');
                                        showToast(`شماره همراه ${rep.name} (${rep.mobile}) کپی شد.`);
                                      }}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 rounded text-[10px] font-bold border border-emerald-200 transition-all cursor-pointer"
                                      title="کپی شماره همراه"
                                    >
                                      <PhoneCall size={10} className="text-emerald-600" />
                                      <span className="font-mono dir-ltr">{rep.mobile}</span>
                                      <Copy size={10} className="text-emerald-600 ml-0.5" />
                                    </button>
                                  ) : (
                                    <span className="text-slate-400 text-[10px]">بدون شماره</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Commitment Rating Badge */}
                            <div className="shrink-0 text-left">
                              <span className={cn(
                                "px-2 py-0.5 rounded text-[10px] font-black border font-mono inline-block",
                                rep.commitmentPercent >= 90 
                                  ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                                  : rep.commitmentPercent >= 70
                                  ? "bg-amber-100 text-amber-900 border-amber-300"
                                  : "bg-rose-100 text-rose-800 border-rose-300"
                              )}>
                                {rep.commitmentPercent}٪ تعهد
                              </span>
                              <span className="text-[9.5px] text-slate-500 font-bold font-mono block mt-0.5">
                                ({rep.recordedSessionsCount} از {rep.totalSessionsExpected})
                              </span>
                            </div>
                          </div>

                          {/* Compact Managed Classes List */}
                          <div className="space-y-1">
                            <div className="text-[10.5px] font-bold text-slate-700 flex items-center gap-1">
                              <BookOpen size={12} className="text-indigo-600" />
                              <span>کلاس‌های فعال تحت نمایندگی ({rep.managedClasses.length}):</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              {rep.managedClasses.map(p => (
                                <span
                                  key={p.id}
                                  className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-900 text-[10px] font-bold border border-indigo-100 inline-flex items-center gap-1"
                                >
                                  <span>{p.title}</span>
                                  {p.grade && <span className="text-indigo-600 text-[9px]">({p.grade})</span>}
                                </span>
                              ))}
                            </div>
                          </div>

                          {/* Education Manager Editable Notes Area */}
                          <div className="pt-1.5 border-t border-slate-100 flex items-center gap-1.5">
                            <input
                              type="text"
                              placeholder="یادداشت مسئول آموزش..."
                              className="flex-1 px-2 py-1 text-[11px] border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-indigo-500 bg-slate-50/80 focus:bg-white font-medium text-slate-800"
                              value={noteVal}
                              onChange={(e) => setRepNotesMap({ ...repNotesMap, [rep.id]: e.target.value })}
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveRepNote(rep.id, repNotesMap[rep.id] || '')}
                              className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10.5px] font-black transition-all shadow-2xs cursor-pointer flex items-center gap-1 shrink-0"
                            >
                              <Save size={11} />
                              <span>ذخیره</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Former / Inactive Representatives Section */}
              {representativesList.some(r => r.isFormerRep) && (
                <div className="space-y-3 pt-6 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs sm:text-sm font-black text-slate-700 flex items-center gap-2">
                      <UserX size={16} className="text-amber-600" />
                      <span>نمایندگان سابق و غیرفعال ({representativesList.filter(r => r.isFormerRep).length} نفر)</span>
                    </h3>
                    <span className="text-[10px] text-amber-900 bg-amber-100/80 px-2 py-0.5 rounded-md border border-amber-300 font-black">
                      سوابق مسئولیت / غیرفعال
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {representativesList.filter(r => r.isFormerRep).map(rep => {
                      const noteVal = repNotesMap[rep.id] || '';
                      return (
                        <div key={rep.id} className="bg-slate-50/90 rounded-xl p-3 border border-slate-200/90 shadow-2xs space-y-2.5 hover:border-amber-300 transition-all text-xs opacity-90">
                          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <StudentAvatar
                                photoUrl={rep.photoUrl}
                                name={rep.name}
                                className="w-8 h-8 rounded-lg bg-amber-100/70 border border-amber-200 font-black text-amber-800 text-xs"
                                fallback={<UserX size={16} />}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <h3 className="text-xs font-black text-slate-800 truncate">{rep.name}</h3>
                                  <span className="px-1.5 py-0.2 bg-amber-100 text-amber-900 text-[9px] font-black rounded border border-amber-300">
                                    نماینده سابق
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 text-[10.5px] text-slate-500 font-medium mt-0.5 flex-wrap">
                                  {rep.mobile ? (
                                    <span className="font-mono dir-ltr text-[10px] text-slate-600">{rep.mobile}</span>
                                  ) : (
                                    <span className="text-slate-400 text-[10px]">بدون شماره</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 text-left">
                              <span className="px-2 py-0.5 rounded text-[10px] font-black bg-slate-200 text-slate-700 border border-slate-300 font-mono inline-block">
                                غیرفعال / سابق
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="text-[10.5px] font-bold text-slate-600 flex items-center gap-1">
                              <BookOpen size={12} className="text-slate-500" />
                              <span>کلاس‌های قبلی / سوابق ({rep.managedClasses.length}):</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1">
                              {rep.managedClasses.length > 0 ? (
                                rep.managedClasses.map(p => (
                                  <span
                                    key={p.id}
                                    className="px-2 py-0.5 rounded bg-slate-200/70 text-slate-800 text-[10px] font-bold border border-slate-300 inline-flex items-center gap-1"
                                  >
                                    <span>{p.title}</span>
                                  </span>
                                ))
                              ) : (
                                <span className="text-[10px] text-slate-400 italic">بدون کلاس فعال در حال حاضر</span>
                              )}
                            </div>
                          </div>

                          <div className="pt-1.5 border-t border-slate-200 flex items-center gap-1.5">
                            <input
                              type="text"
                              placeholder="یادداشت مسئول آموزش..."
                              className="flex-1 px-2 py-1 text-[11px] border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-amber-500 bg-white font-medium text-slate-800"
                              value={noteVal}
                              onChange={(e) => setRepNotesMap({ ...repNotesMap, [rep.id]: e.target.value })}
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveRepNote(rep.id, repNotesMap[rep.id] || '')}
                              className="px-2.5 py-1 bg-amber-700 hover:bg-amber-800 text-white rounded-lg text-[10.5px] font-black transition-all shadow-2xs cursor-pointer flex items-center gap-1 shrink-0"
                            >
                              <Save size={11} />
                              <span>ذخیره</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: LEAVE REQUESTS (درخواست‌های مرخصی) */}
      {/* ===================================================================== */}
      {activeTab === 'leave_requests' && (
        <div className="space-y-6 font-vazir">
          {/* Header Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-gradient-to-br from-amber-600 via-orange-600 to-amber-700 text-white rounded-2xl border border-amber-400/40 shadow-md">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-amber-100 block">کل درخواست‌های مرخصی</span>
                  <div className="text-2xl font-black font-mono text-white mt-1">
                    {leaveRequestsList.length} <span className="text-xs font-vazir text-amber-200">مورد</span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
                  <CalendarCheck size={20} className="text-white" />
                </div>
              </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 block">در انتظار بررسی آموزش</span>
                  <div className="text-2xl font-black font-mono text-amber-600 mt-1">
                    {leaveRequestsList.filter(r => r.status === 'pending').length} <span className="text-xs font-vazir text-slate-400">مورد</span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
                  <Clock size={20} />
                </div>
              </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 block">تأییدشده و ثبت موجه</span>
                  <div className="text-2xl font-black font-mono text-emerald-600 mt-1">
                    {leaveRequestsList.filter(r => r.status === 'resolved').length} <span className="text-xs font-vazir text-slate-400">مورد</span>
                  </div>
                </div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                  <CheckCircle2 size={20} />
                </div>
              </div>
            </div>
          </div>

          {/* Search and Filters */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col md:flex-row items-center gap-3">
            <div className="relative flex-1 w-full">
              <Search size={16} className="absolute right-3.5 top-3 text-slate-400" />
              <input
                type="text"
                value={leaveTabSearchQuery}
                onChange={(e) => setLeaveTabSearchQuery(e.target.value)}
                placeholder="جستجوی نام طلبه، پایه، یا علت مرخصی..."
                className="w-full pr-10 pl-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:border-amber-500 outline-none"
              />
            </div>

            <select
              value={leaveTabStatusFilter}
              onChange={(e) => setLeaveTabStatusFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none cursor-pointer"
            >
              <option value="all">همه وضعیت‌ها</option>
              <option value="pending">🟡 در انتظار بررسی آموزش</option>
              <option value="resolved">🟢 تأییدشده (موجه)</option>
              <option value="rejected">🔴 مخالفت‌شده (غیرموجه)</option>
            </select>
          </div>

          {/* Leave Requests Cards */}
          {leaveRequestsList.length === 0 ? (
            <div className="bg-white rounded-3xl p-16 text-center text-slate-400 border border-slate-200 flex flex-col items-center gap-2">
              <CalendarCheck size={40} className="text-slate-300" />
              <p className="text-sm font-bold text-slate-700">هیچ درخواست مرخصی ثبت نشده است.</p>
              <p className="text-xs text-slate-400">طلاب می‌توانند از پنل درخواست‌ها، فرم مرخصی هفتگی را تکمیل نمایند.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {leaveRequestsList
                .filter(r => {
                  if (leaveTabStatusFilter !== 'all' && r.status !== leaveTabStatusFilter) return false;
                  if (leaveTabSearchQuery.trim()) {
                    const q = leaveTabSearchQuery.toLowerCase();
                    return (r.studentName || '').toLowerCase().includes(q) ||
                           (r.grade || '').toLowerCase().includes(q) ||
                           (r.description || '').toLowerCase().includes(q);
                  }
                  return true;
                })
                .map((leaveReq) => (
                  <div key={leaveReq.id} className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-xs space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        <span className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 font-bold flex items-center justify-center text-xs shrink-0">
                          <CalendarCheck size={18} />
                        </span>
                        <div>
                          <h3 className="text-sm font-black text-slate-900">{formatStudentDisplayName(leaveReq.studentName, 'طلبه')} ({leaveReq.grade || 'نامشخص'})</h3>
                          <span className="text-[11px] text-slate-500 font-mono">
                            تاریخ ثبت: {new Date(leaveReq.createdAt).toLocaleDateString('fa-IR')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={cn(
                          "px-2.5 py-1 rounded-full text-xs font-black flex items-center gap-1.5",
                          leaveReq.status === 'resolved' ? "bg-emerald-100 text-emerald-800 border border-emerald-300" :
                          leaveReq.status === 'rejected' ? "bg-rose-100 text-rose-800 border border-rose-300" :
                          "bg-amber-100 text-amber-800 border border-amber-300"
                        )}>
                          {leaveReq.status === 'resolved' ? <CheckCircle2 size={13} /> : leaveReq.status === 'rejected' ? <XCircle size={13} /> : <Clock size={13} />}
                          <span>{leaveReq.status === 'resolved' ? 'تأییدشده و ثبت موجه' : leaveReq.status === 'rejected' ? 'مخالفت‌شده (غیرموجه)' : 'در انتظار بررسی آموزش'}</span>
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-slate-700 bg-amber-50/50 p-3 rounded-xl border border-amber-100 leading-relaxed">
                      <strong className="text-amber-950 block mb-1">علت غیبت:</strong>
                      <p className="whitespace-pre-line">{leaveReq.leaveDetails?.absenceReason || leaveReq.description}</p>
                    </div>

                    {/* Classes requested for leave breakdown */}
                    {leaveReq.leaveDetails?.selectedClasses && (
                      <div className="space-y-2 pt-1">
                        <span className="text-xs font-bold text-slate-800 block">ریز جلسات کلاس‌های انتخابی جهت مرخصی:</span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                          {leaveReq.leaveDetails.selectedClasses.map((cls, cIdx) => (
                            <div
                              key={cIdx}
                              className={cn(
                                "p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2",
                                cls.status === 'approved' ? "bg-emerald-50 border-emerald-300 text-emerald-950" :
                                cls.status === 'tabligh' ? "bg-violet-50 border-violet-300 text-violet-950" :
                                cls.status === 'rejected' ? "bg-rose-50 border-rose-300 text-rose-950" :
                                "bg-slate-50 border-slate-200 text-slate-800"
                              )}
                            >
                              <div>
                                <span className="font-bold block">{cls.dayOfWeek} ({cls.dateShamsi})</span>
                                <span className="text-[10px] text-slate-500">{cls.programTitle}</span>
                              </div>
                              <span className={cn(
                                "text-[10px] font-black px-2 py-0.5 rounded shrink-0",
                                cls.status === 'approved' ? "bg-emerald-200 text-emerald-900" :
                                cls.status === 'tabligh' ? "bg-violet-200 text-violet-900" :
                                cls.status === 'rejected' ? "bg-rose-200 text-rose-900" :
                                "bg-amber-100 text-amber-900"
                              )}>
                                {cls.status === 'approved' ? '🟢 قبول (موجه)' : cls.status === 'tabligh' ? '🟣 مرخصی تبلیغی (حضور)' : cls.status === 'rejected' ? '🔴 رد (غیرموجه)' : '🟡 در انتظار بررسی'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* Modal 1: Attendance Settings Modal */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {isSettingsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs font-vazir" dir="rtl">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col p-6 shadow-2xl border border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal size={18} className="text-indigo-600" />
                  <h3 className="text-sm font-black text-slate-900">تنظیمات حضور و غیاب</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-4 text-xs overflow-y-auto pl-1 flex-1">
                {isGradeSupervisor && (
                  <div className="p-3 bg-amber-50 rounded-2xl border border-amber-200 text-amber-800 text-[11px] font-bold">
                    {settings.allowGradeProfessorSettingsEdit 
                      ? '✓ شما به عنوان استاد پایه دسترسی ویرایش به تنظیمات حضور و غیاب را دارید.' 
                      : '🔒 شما به عنوان استاد پایه فقط مجاز به مشاهده تنظیمات حضور و غیاب هستید.'}
                  </div>
                )}

                <fieldset disabled={isSettingsReadOnly} className="space-y-4">
                  {/* 1. Class Representative Settings Section */}
                  <div className="p-3.5 bg-indigo-50/70 rounded-2xl border border-indigo-100 space-y-2">
                    <h4 className="font-black text-indigo-950 text-xs flex items-center gap-1.5">
                      <UserCheck size={15} className="text-indigo-600" />
                      <span>تنظیمات ثبت حضور و غیاب توسط نماینده کلاس:</span>
                    </h4>
                    <div>
                      <label className="block font-bold text-slate-800 text-[11px] mb-1">
                        مهلت ثبت و ویرایش توسط نماینده کلاس (روز):
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={settings.representativeEditWindowDays}
                        onChange={(e) => setSettings({ ...settings, representativeEditWindowDays: parseInt(e.target.value) || 7 })}
                        className="w-full p-2 border border-indigo-200 rounded-xl bg-white font-mono font-bold text-xs"
                      />
                      <p className="text-[10px] text-slate-500 mt-1">
                        نماینده کلاس تا این تعداد روز فرصت ثبت و ویرایش دارد. پس از آن تنها مسئول آموزش مجاز خواهد بود.
                      </p>
                    </div>
                  </div>

                  {/* 2. Isolated Student Self-Reporting Settings Section */}
                  <div className="p-3.5 bg-emerald-50/70 rounded-2xl border border-emerald-200 space-y-2.5">
                    <h4 className="font-black text-emerald-950 text-xs flex items-center gap-1.5">
                      <CheckCircle2 size={15} className="text-emerald-600" />
                      <span>تنظیمات حضور و غیاب خوداظهاری طلاب (منفک از نماینده):</span>
                    </h4>
                    <div>
                      <label className="block font-bold text-slate-800 text-[11px] mb-1">
                        مهلت ثبت خوداظهاری توسط خود طلبه (روز):
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={(settings as any).studentSelfReportingWindowDays || 3}
                        onChange={(e) => setSettings({ ...settings, studentSelfReportingWindowDays: parseInt(e.target.value) || 3 } as any)}
                        className="w-full p-2 border border-emerald-200 rounded-xl bg-white font-mono font-bold text-xs"
                      />
                      <p className="text-[10px] text-slate-500 mt-1">
                        طلبه برای کلاس‌های دارای نوع «خوداظهاری» تا این تعداد روز پس از جلسه فرصت اعلام دارد.
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-emerald-200/60">
                      <span className="text-[11px] font-bold text-emerald-900">امکان ویرایش ثبت خوداظهاری طلبه در مهلت مقرر:</span>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={(settings as any).allowStudentSelfReportingEdit ?? true}
                          onChange={(e) => setSettings({ ...settings, allowStudentSelfReportingEdit: e.target.checked } as any)}
                          className="sr-only peer"
                        />
                        <div className="w-8 h-4 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
                      </label>
                    </div>

                    <div className="pt-2 border-t border-emerald-200/60">
                      <label className="block font-bold text-emerald-950 text-[11px] mb-1">
                        نحوه محاسبه «عدم ثبت خوداظهاری» توسط طلبه در آمار (منفک از نماینده):
                      </label>
                      <select
                        value={settings.unrecordedSelfReportingAs || 'absent'}
                        onChange={(e) => setSettings({ ...settings, unrecordedSelfReportingAs: e.target.value as any })}
                        className="w-full p-2 border border-emerald-200 rounded-xl bg-white font-bold text-xs"
                      >
                        <option value="absent">به عنوان «غیبت غیرموجه» محاسبه شود (پیش‌فرض)</option>
                        <option value="present">به عنوان «حضور» محاسبه شود</option>
                        <option value="unspecified">به عنوان «وضعیت نامشخص» درج شود</option>
                        <option value="late">به عنوان «تاخیر» محاسبه شود</option>
                      </select>
                      <p className="text-[10px] text-slate-500 mt-1">
                        چنانچه طلبه در مهلت خوداظهاری وضعیتی اعلام نکند، سیستم این حالت را ثبت می‌کند.
                      </p>
                    </div>
                  </div>

                  {/* Tardiness & Conversion Rules Card */}
                  <div className="p-3.5 bg-amber-50/70 rounded-2xl border border-amber-200 space-y-3">
                    <div className="flex items-center gap-1.5 font-black text-amber-950 text-xs">
                      <Clock3 size={15} className="text-amber-600" />
                      <span>ضوابط محاسبه تاخیر و تبدیل به غیبت</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-amber-950 text-[11px] mb-1">
                          حداقل دقیقه برای ثبت تاخیر (دقیقه):
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={60}
                          value={settings.minLateMinutes ?? 4}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            setSettings({ ...settings, minLateMinutes: isNaN(v) ? 0 : Math.max(0, Math.min(60, v)) });
                          }}
                          className="w-full p-2 border border-amber-200 rounded-xl bg-white font-mono font-bold text-xs"
                        />
                        <p className="text-[10px] text-slate-600 mt-1 leading-relaxed">
                          تاخیر کمتر از این عدد اصلاً تاخیر حساب نمی‌شود (مثلاً زیر ۴ دقیقه).
                        </p>
                      </div>

                      <div>
                        <label className="block font-bold text-amber-950 text-[11px] mb-1">
                          سقف تاخیر قبل از غیبت (دقیقه):
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={180}
                          value={settings.maxLateAsAbsenceMinutes ?? 15}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            setSettings({ ...settings, maxLateAsAbsenceMinutes: isNaN(v) ? 0 : Math.max(0, Math.min(180, v)) });
                          }}
                          className="w-full p-2 border border-amber-200 rounded-xl bg-white font-mono font-bold text-xs"
                        />
                        <p className="text-[10px] text-slate-600 mt-1 leading-relaxed">
                          تاخیر بیشتر از این عدد غیبت غیرموجه محسوب می‌شود (عدد ۰ = غیرفعال).
                        </p>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-amber-200/70">
                      <label className="block font-bold text-amber-950 text-[11px] mb-1">
                        تعداد تاخیر معادل ۱ غیبت در گزارش تجمیعی بازه‌ای:
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={settings.latesPerAbsence ?? 3}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          setSettings({ ...settings, latesPerAbsence: isNaN(v) ? 0 : Math.max(0, Math.min(30, v)) });
                        }}
                        className="w-full p-2 border border-amber-200 rounded-xl bg-white font-mono font-bold text-xs"
                      />
                      <p className="text-[10px] text-slate-600 mt-1 leading-relaxed">
                        در گزارش‌های تجمیعی بازه زمانی و محاسبات مالی، هر چند تاخیر معتبر معادل یک غیبت غیرموجه لحاظ شود (عدد ۰ = غیرفعال).
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      حد نصاب غیبت غیرموجه برای اخطار آموزشی (جلسه):
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={settings.unexcusedWarningThreshold || 3}
                      onChange={(e) => setSettings({ ...settings, unexcusedWarningThreshold: parseInt(e.target.value) || 3 })}
                      className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50 font-mono font-bold"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      طلابی که به این تعداد غیبت غیرموجه برسند در گزارش به عنوان مشمول اخطار آموزشی مشخص می‌شوند.
                    </p>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      نحوه محاسبه وضعیت «نامشخص» در آمار و گزارش‌ها:
                    </label>
                    <select
                      value={settings.unspecifiedCountAs}
                      onChange={(e) => setSettings({ ...settings, unspecifiedCountAs: e.target.value as any })}
                      className="w-full p-2.5 border border-slate-200 rounded-xl bg-slate-50 font-bold"
                    >
                      <option value="unspecified">جداگانه به عنوان نامشخص درج شود</option>
                      <option value="absent">به عنوان غیبت محاسبه شود</option>
                      <option value="present">به عنوان حضور محاسبه شود</option>
                      <option value="late">به عنوان تاخیر محاسبه شود</option>
                    </select>
                  </div>

                  {/* Option for Education Manager / Admin to control Grade Professor Attendance Edit permission */}
                  {(isSuperAdmin || isEducationManager) && (
                    <div className="p-3 bg-purple-50/70 rounded-2xl border border-purple-200 flex items-center justify-between">
                      <div className="pl-2">
                        <div className="font-bold text-purple-900 text-xs">مجوز ثبت و ویرایش جلسات حضور و غیاب توسط اساتید پایه:</div>
                        <p className="text-[10px] text-purple-700 font-medium leading-relaxed mt-0.5">
                          در صورت فعال بودن، اساتید پایه می‌توانند حضور و غیاب کلاس‌های پایه خود را ثبت، ویرایش و موجه نمایند. در غیر این صورت، این بخش برای اساتید پایه فقط قابل مشاهده خواهد بود.
                        </p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={settings.allowGradeProfessorAttendanceEdit || false}
                          onChange={(e) => setSettings({ ...settings, allowGradeProfessorAttendanceEdit: e.target.checked })}
                          className="sr-only peer"
                        />
                        <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-purple-600"></div>
                      </label>
                    </div>
                  )}

                  {/* Option for Education Manager / Admin to control Grade Professor Settings Edit permissions */}
                  {(isSuperAdmin || isEducationManager) && (
                    <div className="p-3 bg-indigo-50/50 rounded-2xl border border-indigo-100 flex items-center justify-between">
                      <div className="pl-2">
                        <div className="font-bold text-indigo-900 text-xs">دسترسی اساتید پایه به تغییر همین صفحه تنظیمات:</div>
                        <p className="text-[10px] text-indigo-700 font-medium leading-relaxed mt-0.5">
                          اساتید پایه بتوانند تنظیمات حضور غیاب را تغییر دهند (در غیر این صورت فقط مشاهده می‌کنند).
                        </p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={settings.allowGradeProfessorSettingsEdit || false}
                          onChange={(e) => setSettings({ ...settings, allowGradeProfessorSettingsEdit: e.target.checked })}
                          className="sr-only peer"
                        />
                        <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:right-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  )}
                </fieldset>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                {isSettingsReadOnly ? (
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(false)}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white cursor-pointer"
                  >
                    بستن صفحه تنظیمات
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      انصراف
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveSettings(settings)}
                      className="px-5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                    >
                      ذخیره تنظیمات
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* Modal 2: Absence Justification Modal */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {justifyingStudent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs font-vazir" dir="rtl">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <span>موجه‌سازی غیبت طلبه {formatStudentDisplayName(justifyingStudent.studentName, 'طلبه')}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setJustifyingStudent(null)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-800">علت یا مستندات موجه بودن غیبت:</label>
                <textarea
                  rows={3}
                  placeholder="مثلاً: ارائه گواهی پزشکی، مرخصی تحصیلی مصوب، هماهنگی قبلی با مسئول آموزش..."
                  value={justificationReasonInput}
                  onChange={(e) => setJustificationReasonInput(e.target.value)}
                  className="w-full p-3 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setJustifyingStudent(null)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-xl font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={handleConfirmJustification}
                  className="px-4 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer"
                >
                  تایید و موجه کردن غیبت
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* Modal 3: Student History Drilldown Modal */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {selectedStudentDrilldown && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs font-vazir" dir="rtl">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[88vh] flex flex-col"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-black text-slate-900">
                      ریز جلسات و ویرایش وضعیت: {formatStudentDisplayName(selectedStudentDrilldown.student, selectedStudentDrilldown.student.name)}
                    </h3>
                    {selectedStudentDrilldown.student.grade && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                        پایه {selectedStudentDrilldown.student.grade}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-1">
                    <span>کل غیبت‌ها: <strong className="text-rose-600 font-mono font-bold">{selectedStudentDrilldown.absentCount || 0}</strong></span>
                    <span>•</span>
                    <span>موجه: <strong className="text-indigo-600 font-mono font-bold">{selectedStudentDrilldown.excusedCount || 0}</strong></span>
                    <span>•</span>
                    <span>تاخیر: <strong className="text-amber-600 font-mono font-bold">{selectedStudentDrilldown.lateCount || 0}</strong></span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudentDrilldown(null);
                    setEditingSessionIdx(null);
                  }}
                  className="p-1 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 space-y-2.5 pr-1">
                {selectedStudentDrilldown.history.length === 0 ? (
                  <div className="text-center py-8 text-slate-400 space-y-1">
                    <Info size={28} className="mx-auto text-slate-300" />
                    <p className="text-xs font-bold">رکوردی برای این طلبه در این بازه تاریخی یافت نشد.</p>
                  </div>
                ) : (
                  selectedStudentDrilldown.history.map((h: any, i: number) => {
                    const isEditing = editingSessionIdx === i;
                    return (
                      <div 
                        key={i} 
                        className={cn(
                          "p-3 rounded-2xl border transition-all text-xs space-y-2",
                          isEditing ? "bg-indigo-50/60 border-indigo-300 shadow-xs" : "bg-slate-50 hover:bg-slate-100/70 border-slate-200"
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <div className="font-black text-slate-800 text-xs sm:text-sm">{h.programTitle || 'درس'}</div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono">
                              <span>تاریخ: {h.date}</span>
                              {h.lateMinutes ? <span>• {h.lateMinutes} دقیقه تاخیر</span> : null}
                            </div>
                            {h.excuseReason && !isEditing && (
                              <div className="text-[11px] text-indigo-800 font-bold bg-indigo-100/60 px-2 py-0.5 rounded-lg inline-block mt-1">
                                علت موجهی: {h.excuseReason}
                              </div>
                            )}
                            {h.note && !isEditing && (
                              <div className="text-[11px] text-slate-600 bg-white/70 px-2 py-0.5 rounded-lg inline-block border border-slate-200/60 mt-1">
                                توضیحات: {h.note}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {h.isCancelled ? (
                              <span className="px-2 py-0.5 bg-rose-50 text-rose-700 text-[10.5px] font-bold rounded-lg border border-rose-200">کلاس لغو شد</span>
                            ) : h.status === 'present' ? (
                              <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10.5px] font-bold rounded-lg border border-emerald-300">حاضر</span>
                            ) : h.status === 'absent' ? (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="px-2.5 py-0.5 bg-rose-100 text-rose-800 text-[10.5px] font-black rounded-lg border border-rose-300">غایب</span>
                                {h.isTablighLeave && (
                                  <span className="px-2 py-0.5 bg-violet-100 text-violet-800 text-[10px] font-black rounded-lg border border-violet-300">مرخصی تبلیغی (حضور)</span>
                                )}
                              </div>
                            ) : h.status === 'excused' ? (
                              <span className="px-2.5 py-0.5 bg-indigo-100 text-indigo-800 text-[10.5px] font-bold rounded-lg border border-indigo-300">موجه</span>
                            ) : h.status === 'late' ? (
                              <span className="px-2.5 py-0.5 bg-amber-100 text-amber-800 text-[10.5px] font-bold rounded-lg border border-amber-300">تاخیر</span>
                            ) : (
                              <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 text-[10.5px] font-bold rounded-lg border border-slate-200">نامشخص</span>
                            )}
                            {h.isTablighLeave && h.status !== 'absent' && (
                              <span className="px-2 py-0.5 bg-violet-100 text-violet-800 text-[10px] font-black rounded-lg border border-violet-300">مرخصی تبلیغی (حضور)</span>
                            )}

                            {!isEditing && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSessionIdx(i);
                                  setSessionEditDraft({
                                    status: h.status || 'present',
                                    note: h.note || '',
                                    excuseReason: h.excuseReason || '',
                                    lateMinutes: h.lateMinutes || 10
                                  });
                                }}
                                className="px-2 py-1 bg-white hover:bg-indigo-600 hover:text-white text-indigo-700 border border-indigo-200 rounded-lg text-[10.5px] font-bold transition-all cursor-pointer shadow-2xs flex items-center gap-1"
                              >
                                <Edit3 size={11} />
                                <span>ویرایش</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Inline Editing Controls */}
                        {isEditing && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            className="pt-2 border-t border-indigo-200/80 space-y-2.5 text-xs"
                          >
                            <div className="space-y-1">
                              <label className="text-[11px] font-bold text-slate-700">تغییر وضعیت حضور:</label>
                              <div className="grid grid-cols-4 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSessionEditDraft(prev => ({ ...prev, status: 'present' }))}
                                  className={cn(
                                    "py-1.5 rounded-xl text-center font-bold text-xs border transition-all cursor-pointer",
                                    sessionEditDraft.status === 'present'
                                      ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                                      : "bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50"
                                  )}
                                >
                                  حاضر
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSessionEditDraft(prev => ({ ...prev, status: 'absent' }))}
                                  className={cn(
                                    "py-1.5 rounded-xl text-center font-bold text-xs border transition-all cursor-pointer",
                                    sessionEditDraft.status === 'absent'
                                      ? "bg-rose-600 text-white border-rose-600 shadow-2xs"
                                      : "bg-white text-rose-800 border-rose-200 hover:bg-rose-50"
                                  )}
                                >
                                  غایب
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSessionEditDraft(prev => ({ ...prev, status: 'late' }))}
                                  className={cn(
                                    "py-1.5 rounded-xl text-center font-bold text-xs border transition-all cursor-pointer",
                                    sessionEditDraft.status === 'late'
                                      ? "bg-amber-500 text-white border-amber-500 shadow-2xs"
                                      : "bg-white text-amber-800 border-amber-200 hover:bg-amber-50"
                                  )}
                                >
                                  با تاخیر
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSessionEditDraft(prev => ({ ...prev, status: 'excused' }))}
                                  className={cn(
                                    "py-1.5 rounded-xl text-center font-bold text-xs border transition-all cursor-pointer",
                                    sessionEditDraft.status === 'excused'
                                      ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                                      : "bg-white text-indigo-800 border-indigo-200 hover:bg-indigo-50"
                                  )}
                                >
                                  موجه
                                </button>
                              </div>
                            </div>

                            {sessionEditDraft.status === 'late' && (
                              <div className="flex items-center justify-between bg-amber-50 p-2 rounded-xl border border-amber-200 text-[11px]">
                                <span className="font-bold text-amber-900">دقایق تاخیر:</span>
                                <div className="flex items-center gap-1">
                                  {[5, 10, 15].map(m => (
                                    <button
                                      key={m}
                                      type="button"
                                      onClick={() => setSessionEditDraft(prev => ({ ...prev, lateMinutes: m }))}
                                      className={cn(
                                        "px-2 py-0.5 rounded-lg font-mono font-bold cursor-pointer border",
                                        sessionEditDraft.lateMinutes === m ? "bg-amber-600 text-white border-amber-600" : "bg-white text-amber-900 border-amber-300"
                                      )}
                                    >
                                      {m}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="text-[10.5px] font-bold text-slate-700 block mb-0.5">علت موجهی (در صورت موجه):</label>
                                <input
                                  type="text"
                                  value={sessionEditDraft.excuseReason}
                                  onChange={(e) => setSessionEditDraft(prev => ({ ...prev, excuseReason: e.target.value }))}
                                  placeholder="علت غیبت موجه (بیماری، مرخصی و...)"
                                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
                                />
                              </div>
                              <div>
                                <label className="text-[10.5px] font-bold text-slate-700 block mb-0.5">توضیحات و یادداشت جلسه:</label>
                                <input
                                  type="text"
                                  value={sessionEditDraft.note}
                                  onChange={(e) => setSessionEditDraft(prev => ({ ...prev, note: e.target.value }))}
                                  placeholder="توضیحات اضافی..."
                                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-xl outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingSessionIdx(null)}
                                className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer transition-colors"
                              >
                                انصراف
                              </button>
                              <button
                                type="button"
                                disabled={isSavingSessionEdit}
                                onClick={() => handleSaveSessionEdit(h)}
                                className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
                              >
                                <Check size={13} />
                                <span>{isSavingSessionEdit ? 'در حال ثبت...' : 'ذخیره وضعیت این جلسه'}</span>
                              </button>
                            </div>
                          </motion.div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudentDrilldown(null);
                    setEditingSessionIdx(null);
                  }}
                  className="px-5 py-2 text-xs bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold cursor-pointer transition-colors"
                >
                  بستن پنجره
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* Modal 4: Issue Educational Warning Modal */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {issuingWarningStudent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs font-vazir" dir="rtl">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-rose-200 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-rose-100">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-rose-100 text-rose-700 rounded-xl">
                    <AlertOctagon size={18} />
                  </div>
                  <h3 className="text-sm font-black text-rose-950">صدور اخطار آموزشی غیبت غیرموجه</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIssuingWarningStudent(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 bg-rose-50/80 border border-rose-200 rounded-2xl space-y-1">
                  <div className="font-bold text-rose-900">نام طلبه: {formatStudentDisplayName(issuingWarningStudent.student, issuingWarningStudent.student.name)}</div>
                  <div className="text-[11px] text-rose-700">
                    تعداد غیبت غیرموجه: <strong className="font-black text-rose-950 font-mono">{issuingWarningStudent.absentCount} جلسه</strong> (حد نصاب اخطار: {settings.unexcusedWarningThreshold || 3} جلسه)
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    متن و علت صدور اخطار آموزشی:
                  </label>
                  <textarea
                    rows={3}
                    value={warningReasonInput}
                    onChange={(e) => setWarningReasonInput(e.target.value)}
                    className="w-full p-3 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white text-xs outline-none resize-none font-medium leading-relaxed"
                    placeholder="توضیحات و علت اخطار..."
                  />
                  <p className="text-[11px] text-emerald-700 font-bold mt-1.5 flex items-center gap-1">
                    <CheckCircle2 size={13} className="shrink-0" />
                    <span>با کلیک روی دکمه زیر، اخطار آموزشی به صورت قطعی و فوری ثبت می‌گردد و نیازی به تایید در جریان کار و کارتابل ندارد.</span>
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isIssuingWarning}
                  onClick={() => setIssuingWarningStudent(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  disabled={isIssuingWarning || Boolean(lockedWarningStudentIds[issuingWarningStudent.student.id])}
                  onClick={handleConfirmIssueWarning}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  {isIssuingWarning ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>در حال ثبت در سرور...</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle size={14} />
                      <span>تایید و صدور قطعی اخطار</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* Modal 5: Substitute Teacher Selection Modal (انتخاب یا درج استاد جایگزین) */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {isSubstituteModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs font-vazir" dir="rtl">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-amber-200 space-y-4 max-h-[90vh] flex flex-col"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-amber-100 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-amber-100 text-amber-800 rounded-xl">
                    <UserPlus size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-amber-950">ثبت حضور استاد جایگزین</h3>
                    <p className="text-[11px] text-amber-800">
                      انتخاب از بانک اساتید یا درج دستی نام استاد جایگزین
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSubstituteModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="space-y-4 text-xs overflow-y-auto flex-1 pr-1">
                {/* Search in Teacher Bank */}
                <div className="space-y-2">
                  <label className="block font-bold text-slate-800">
                    جستجو و انتخاب از بانک اساتید:
                  </label>
                  <div className="relative">
                    <Search className="absolute right-3 top-2.5 text-slate-400" size={14} />
                    <input
                      type="text"
                      placeholder="نام استاد، کد، یا تخصص..."
                      value={substituteTeacherSearch}
                      onChange={(e) => setSubstituteTeacherSearch(e.target.value)}
                      className="w-full pr-8 pl-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white text-xs outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  {/* Teachers list */}
                  <div className="border border-slate-200 rounded-xl p-2 max-h-40 overflow-y-auto space-y-1.5 bg-slate-50/50">
                    {teachers.filter(t => {
                      if (!substituteTeacherSearch.trim()) return true;
                      const q = substituteTeacherSearch.toLowerCase();
                      return (
                        t.fullName?.toLowerCase().includes(q) ||
                        t.subjectSpecialty?.toLowerCase().includes(q) ||
                        t.teacherCode?.toLowerCase().includes(q) ||
                        t.phone?.includes(q)
                      );
                    }).length === 0 ? (
                      <p className="text-[11px] text-slate-400 text-center py-3">
                        استادی با این مشخصات در بانک اساتید یافت نشد. می‌توانید از کادر زیر نام استاد را دستی وارد کنید.
                      </p>
                    ) : (
                      teachers
                        .filter(t => {
                          if (!substituteTeacherSearch.trim()) return true;
                          const q = substituteTeacherSearch.toLowerCase();
                          return (
                            t.fullName?.toLowerCase().includes(q) ||
                            t.subjectSpecialty?.toLowerCase().includes(q) ||
                            t.teacherCode?.toLowerCase().includes(q) ||
                            t.phone?.includes(q)
                          );
                        })
                        .map(t => {
                          const isSelected = selectedTeacherFromList?.id === t.id || (substituteTeacherId === t.id && !selectedTeacherFromList && !manualSubstituteName);
                          return (
                            <div
                              key={t.id}
                              onClick={() => {
                                setSelectedTeacherFromList(t);
                                setManualSubstituteName('');
                              }}
                              className={cn(
                                "p-2 rounded-lg border flex items-center justify-between cursor-pointer transition-all text-xs",
                                isSelected 
                                  ? "bg-amber-100/80 border-amber-300 text-amber-950 font-bold shadow-2xs" 
                                  : "bg-white border-slate-200 hover:bg-slate-100 text-slate-700"
                              )}
                            >
                              <div className="flex items-center gap-2">
                                <User size={14} className={isSelected ? "text-amber-700" : "text-slate-400"} />
                                <div>
                                  <div className="font-bold">{t.fullName}</div>
                                  {t.subjectSpecialty && (
                                    <div className="text-[10px] text-slate-400">{t.subjectSpecialty}</div>
                                  )}
                                </div>
                              </div>
                              {isSelected && (
                                <Check size={14} className="text-amber-700 font-black shrink-0" />
                              )}
                            </div>
                          );
                        })
                    )}
                  </div>
                </div>

                {/* Manual entry fallback */}
                <div className="pt-2 border-t border-slate-150 space-y-2">
                  <label className="block font-bold text-slate-800">
                    یا درج دستی نام استاد (در صورتی که در بانک اساتید نباشد):
                  </label>
                  <input
                    type="text"
                    placeholder="مثلاً: حجت‌الاسلام والمسلمین حسینی..."
                    value={manualSubstituteName}
                    onChange={(e) => {
                      setManualSubstituteName(e.target.value);
                      if (e.target.value) {
                        setSelectedTeacherFromList(null);
                      }
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white text-xs outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {/* Notes */}
                <div className="space-y-1">
                  <label className="block font-bold text-slate-800">
                    توضیحات و علت جایگزینی (اختیاری):
                  </label>
                  <input
                    type="text"
                    placeholder="مثلاً: به جای استاد اصلی به دلیل کسالت..."
                    value={manualSubstituteNotes}
                    onChange={(e) => setManualSubstituteNotes(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white text-xs outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {/* Information banner */}
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed">
                  <p className="font-bold flex items-center gap-1 mb-0.5">
                    <Info size={13} className="text-amber-700" />
                    <span>محاسبه حق‌الزحمه:</span>
                  </p>
                  با ثبت استاد جایگزین، حق‌الزحمه تدریس این جلسه برای استاد حاضر ثبت و محاسبه خواهد شد.
                </div>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 shrink-0">
                {hasSubstituteTeacher && (
                  <button
                    type="button"
                    onClick={() => {
                      setHasSubstituteTeacher(false);
                      setSubstituteTeacherId(undefined);
                      setSubstituteTeacherName('');
                      setSubstituteTeacherNotes('');
                      setSelectedTeacherFromList(null);
                      setManualSubstituteName('');
                      setManualSubstituteNotes('');
                      setIsSubstituteModalOpen(false);
                      showToast("وضعیت استاد جایگزین لغو گردید.");
                    }}
                    className="px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                  >
                    حذف استاد جایگزین
                  </button>
                )}
                
                <div className="flex items-center gap-2 mr-auto">
                  <button
                    type="button"
                    onClick={() => setIsSubstituteModalOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const finalName = selectedTeacherFromList?.fullName || manualSubstituteName.trim();
                      if (!finalName && !hasSubstituteTeacher) {
                        alert("لطفاً یک استاد از لیست انتخاب کنید یا نام استاد را دستی وارد فرمایید.");
                        return;
                      }

                      setHasSubstituteTeacher(true);
                      setSubstituteTeacherId(selectedTeacherFromList?.id || undefined);
                      setSubstituteTeacherName(finalName || 'استاد جایگزین');
                      setSubstituteTeacherNotes(manualSubstituteNotes);
                      setIsSubstituteModalOpen(false);
                      showToast(`استاد جایگزین (${finalName}) برای این جلسه تعیین شد.`);
                    }}
                    className="px-5 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white cursor-pointer flex items-center gap-1.5 shadow-xs"
                  >
                    <Check size={14} />
                    <span>ثبت و تایید استاد جایگزین</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* Modal 6: Quick Class Status Change Modal (پایش کارتی و تغییر مستقیم وضعیت کارت) */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {quickStatusModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs font-vazir" dir="rtl">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                    <SlidersHorizontal size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      تغییر وضعیت کارت: {quickStatusModal.prog.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                      تاریخ جلسه: {selectedDate} • پایه: {quickStatusModal.prog.grade || 'عمومی'} • استاد: {getProgramTeacherName(quickStatusModal.prog)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickStatusModal(null)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-xl cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Status Action Options */}
              <div className="space-y-3">
                <p className="text-xs font-bold text-slate-700">
                  یکی از وضعیت‌های زیر را برای کارت این کلاس در تاریخ امروز اعمال کنید:
                </p>

                {/* Option 1: Mark Cancelled (Brown/Cream) */}
                <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/50 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#5C4027] flex items-center gap-1.5">
                      <XCircle size={15} />
                      <span>اعلام عدم تشکیل / تعطیلی جلسه (کارت کرمی)</span>
                    </span>
                    <button
                      type="button"
                      disabled={quickIsSubmitting}
                      onClick={() => handleQuickMarkCancelled(quickStatusModal.prog, quickCancelReason, quickCancelType, quickCancelIsPaid)}
                      className="px-3.5 py-1.5 bg-[#5C4027] hover:bg-[#47311D] text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs disabled:opacity-50 shrink-0"
                    >
                      ثبت تعطیلی
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={quickCancelType}
                      onChange={(e) => setQuickCancelType(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-amber-200 rounded-xl bg-white focus:outline-none focus:ring-1 focus:ring-amber-500 font-bold text-slate-800 cursor-pointer"
                    >
                      {cancellationTypeOptions.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                    <label className={cn(
                      "flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer select-none transition-all",
                      quickCancelIsPaid
                        ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                        : "bg-white border-amber-200 text-slate-700 hover:bg-emerald-50/40"
                    )}>
                      <input
                        type="checkbox"
                        checked={quickCancelIsPaid}
                        onChange={(e) => setQuickCancelIsPaid(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 accent-emerald-600 cursor-pointer"
                      />
                      <span>به همراه حق‌الزحمه</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    value={quickCancelReason}
                    onChange={(e) => setQuickCancelReason(e.target.value)}
                    placeholder="علت عدم تشکیل (مثلاً کسالت استاد، تعطیلی رسمی، هماهنگی قبلی)..."
                    className="w-full px-3 py-2 text-xs border border-amber-200 rounded-xl bg-white focus:outline-none focus:ring-1 focus:ring-amber-500 font-medium"
                  />
                </div>

                {/* Option 2: Mark All Present (Green) */}
                <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/50 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-black text-emerald-900 flex items-center gap-1.5">
                      <CheckCircle2 size={15} className="text-emerald-600" />
                      <span>ثبت سریع حضور کامل تمام طلاب (کارت سبز)</span>
                    </span>
                    <p className="text-[10.5px] text-emerald-700 font-medium mt-0.5">
                      ثبت حضور ۱۰۰٪ برای کلیه طلاب کلاس بدون نیاز به علامت‌زدن تک‌تک
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={quickIsSubmitting}
                    onClick={() => handleQuickMarkAllPresent(quickStatusModal.prog)}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs disabled:opacity-50 shrink-0"
                  >
                    ثبت حضور همه
                  </button>
                </div>

                {/* Option 3: Substitute Teacher (Blue) */}
                <div className="p-3.5 rounded-2xl border border-blue-200 bg-blue-50/50 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-blue-900 flex items-center gap-1.5">
                      <UserCheck2 size={15} className="text-blue-600" />
                      <span>ثبت استاد جایگزین (کارت آبی)</span>
                    </span>
                    <button
                      type="button"
                      disabled={quickIsSubmitting}
                      onClick={() => handleQuickMarkSubstitute(quickStatusModal.prog, quickSubTeacherName, quickSubNotes)}
                      className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs disabled:opacity-50"
                    >
                      ثبت جایگزین
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={quickSubTeacherName}
                      onChange={(e) => setQuickSubTeacherName(e.target.value)}
                      placeholder="نام استاد جایگزین..."
                      className="w-full px-3 py-1.5 text-xs border border-blue-200 rounded-xl bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium"
                    />
                    <input
                      type="text"
                      value={quickSubNotes}
                      onChange={(e) => setQuickSubNotes(e.target.value)}
                      placeholder="توضیحات (اختیاری)..."
                      className="w-full px-3 py-1.5 text-xs border border-blue-200 rounded-xl bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-medium"
                    />
                  </div>
                </div>

                {/* Option 4: Reset back to Pending (Red) */}
                <div className="p-3.5 rounded-2xl border border-rose-200 bg-rose-50/50 flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-black text-rose-900 flex items-center gap-1.5">
                      <AlertCircle size={15} className="text-rose-600" />
                      <span>بازنشانی به حالت انجام‌نشده (کارت قرمز)</span>
                    </span>
                    <p className="text-[10.5px] text-rose-700 font-medium mt-0.5">
                      پاکسازی اطلاعات ثبت‌شده امروز و بازگرداندن کارت به وضعیت معوق
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={quickIsSubmitting}
                    onClick={() => handleQuickResetStatus(quickStatusModal.prog)}
                    className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-xs disabled:opacity-50 shrink-0"
                  >
                    بازنشانی به قرمز
                  </button>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    const progId = quickStatusModal.prog.id;
                    setQuickStatusModal(null);
                    setSelectedProgramId(progId);
                    setActiveTab('record');
                  }}
                  className="text-xs font-black text-indigo-700 hover:text-indigo-900 flex items-center gap-1 cursor-pointer"
                >
                  <CheckSquare size={13} />
                  <span>ورود به فرم کامل حضور و غیاب دستی</span>
                </button>

                <button
                  type="button"
                  onClick={() => setQuickStatusModal(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  بستن
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* Modal 7: Quick Representative Attendance Modal (اصلاح ۱ - دسترسی سریع نماینده) */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {isQuickAttendanceOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs font-vazir" dir="rtl">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] flex flex-col"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 flex items-center justify-center font-bold">
                    <Sparkles size={20} className="text-emerald-600" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      ثبت سریع حضور و غیاب (پنل نماینده کلاس)
                    </h3>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                      ثبت سریع و مستقیم آمار جلسه با ۱ لمس برای کلاس‌های تحت نمایندگی شما
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsQuickAttendanceOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-xl cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Class & Date Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 shrink-0 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">تاریخ جلسه:</label>
                  <input
                    type="text"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-full p-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-700">کلاس‌های تحت نمایندگی شما (کلاس مورد نظر را انتخاب کنید):</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[140px] overflow-y-auto p-0.5">
                    {representativePrograms.length === 0 ? (
                      <div className="p-2.5 bg-amber-50 text-amber-800 text-xs font-bold rounded-xl border border-amber-200 text-center col-span-2">
                        هیچ کلاسی تحت نمایندگی شما یافت نشد.
                      </div>
                    ) : (
                      representativePrograms.map(p => {
                        const isSelected = p.id === selectedProgramId;
                        return (
                          <div
                            key={p.id}
                            onClick={() => setSelectedProgramId(p.id)}
                            className={cn(
                              "p-2 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 shadow-2xs select-none active:scale-[0.98]",
                              isSelected
                                ? "bg-gradient-to-r from-emerald-600 to-teal-700 text-white border-emerald-400 ring-2 ring-emerald-500/40 shadow-xs"
                                : "bg-white hover:bg-slate-100 text-slate-800 border-slate-200"
                            )}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1">
                                <span className="text-xs font-black truncate">{p.title}</span>
                                <span className={cn(
                                  "text-[8.5px] px-1.5 py-0.2 rounded-full font-bold",
                                  isSelected ? "bg-white/20 text-white" : "bg-indigo-50 text-indigo-700 border border-indigo-200"
                                )}>
                                  {p.grade || 'عمومی'}
                                </span>
                              </div>
                              <p className={cn(
                                "text-[9.5px] truncate font-medium",
                                isSelected ? "text-emerald-100" : "text-slate-500"
                              )}>
                                استاد: {getProgramTeacherName(p)}
                              </p>
                            </div>
                            <div className={cn(
                              "w-5 h-5 rounded-md flex items-center justify-center font-bold text-xs shrink-0",
                              isSelected ? "bg-white text-emerald-800" : "bg-slate-100 text-slate-400"
                            )}>
                              {isSelected ? '✓' : '•'}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              {/* Quick action bar */}
              <div className="flex items-center justify-between gap-2 shrink-0 bg-indigo-50/70 p-2.5 rounded-xl border border-indigo-100">
                <span className="text-xs font-bold text-indigo-950">
                  تعداد طلاب عضو این کلاس: <b className="text-indigo-700">{enrolledStudents.length} نفر</b>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const allPres: Record<string, AttendanceStatus> = {};
                    enrolledStudents.forEach(s => { allPres[s.id] = 'present'; });
                    setStudentsAttendance(allPres);
                  }}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-extrabold shadow-2xs transition-all cursor-pointer flex items-center gap-1"
                >
                  <CheckSquare size={13} />
                  <span>تعیین همه به‌عنوان حاضر</span>
                </button>
              </div>

              {/* Students List for Representative */}
              <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[340px]">
                {enrolledStudents.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 font-medium">
                    هیچ طلابی برای این کلاس ثبت نشده است.
                  </div>
                ) : (
                  enrolledStudents.map((st, idx) => {
                    const rawStatus = studentsAttendance[st.id];
                    const curStatus = rawStatus && rawStatus !== 'unspecified' ? rawStatus : undefined;
                    const lm = studentLateMinutes[st.id] ?? Math.max(5, attendanceRules.minLateMinutes || 4);
                    return (
                      <div key={st.id} className="p-2.5 bg-white border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50/80 transition-all shadow-2xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-bold text-slate-400 w-5 text-center">{idx + 1}</span>
                          <span className="text-xs font-bold text-slate-800 truncate">{formatStudentDisplayName(st, st.name)}</span>
                          {st.studentCode && <span className="text-[10px] text-slate-400 font-mono">({st.studentCode})</span>}
                        </div>
                        <div className="flex items-center gap-1 shrink-0 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleSetStudentStatus(st.id, 'present')}
                            className={cn(
                              "px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                              curStatus === 'present' ? "bg-emerald-600 text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            )}
                          >
                            حاضر
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetStudentStatus(st.id, 'absent')}
                            className={cn(
                              "px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                              curStatus === 'absent' ? "bg-rose-600 text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            )}
                          >
                            غایب
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetStudentStatus(st.id, 'late')}
                            className={cn(
                              "px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer",
                              curStatus === 'late' ? "bg-amber-500 text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                            )}
                          >
                            تاخیر
                          </button>
                          {curStatus === 'late' && (
                            <div className="flex items-center gap-1 bg-amber-50 px-1.5 py-0.5 rounded-lg border border-amber-200 text-[10px] font-bold text-amber-900">
                              <input
                                type="number"
                                min={1}
                                max={180}
                                value={lm}
                                onChange={(e) => {
                                  const val = parseInt(e.target.value, 10);
                                  const capped = isNaN(val) ? 1 : Math.max(1, Math.min(180, val));
                                  setStudentLateMinutes(prev => ({ ...prev, [st.id]: capped }));
                                }}
                                className="w-11 px-1 py-0.5 bg-white border border-amber-300 rounded text-center font-mono font-bold text-[11px] text-amber-950"
                              />
                              <span>دقیقه</span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Modal Submit Footer */}
              <div className="pt-3 border-t border-slate-100 shrink-0 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setIsQuickAttendanceOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await handleSaveAttendance();
                    setIsQuickAttendanceOpen(false);
                  }}
                  disabled={isSaving || !currentProgram}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md transition-all cursor-pointer flex items-center gap-2 active:scale-95"
                >
                  <CheckSquare size={16} />
                  <span>ثبت نهایی آمار جلسه (۱ کلیک)</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Student Self-Reporting Attendance Modal */}
      <StudentSelfReportingModal
        isOpen={isStudentSelfReportingOpen}
        onClose={() => setIsStudentSelfReportingOpen(false)}
        currentUser={currentUser}
        studentObj={students.find(s => 
          String(s.id) === String(currentUser?.studentId || currentUser?.linkedStudentId || currentUser?.id) || 
          (currentUser?.username && (s.nationalId === currentUser.username || s.studentCode === currentUser.username)) ||
          (currentUser?.name && s.name?.includes(currentUser.name))
        )}
        programs={programs}
        enrollments={enrollments}
        onAttendanceSaved={() => loadData()}
      />
    </div>
  );
}
