import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Calendar as CalendarIcon, 
  Plus, 
  Trash2, 
  Edit2, 
  Edit3,
  Download, 
  Upload, 
  CheckCircle2, 
  XCircle, 
  Sparkles, 
  Settings, 
  CalendarDays, 
  Filter, 
  Printer, 
  FileSpreadsheet, 
  ChevronRight, 
  ChevronLeft, 
  Info,
  Layers,
  Check,
  Tag,
  BookOpen,
  FileText,
  Eye,
  X,
  ShieldCheck,
  Lock,
  UserCheck,
  GraduationCap
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { motion, AnimatePresence } from 'motion/react';
import * as XLSX from 'xlsx';
import { localDb } from '../lib/localDb';
import { 
  AcademicCalendarPeriod, 
  AcademicHolidayItem, 
  AcademicHolidayType,
  AcademicSubPeriod,
  AcademicWeeklyProgram,
  AcademicCalendarExportPackage,
  ThursdayMode,
  ThursdayOverride,
  ThursdayRangeSetting,
  WeekDayName,
  Student
} from '../types';
import { 
  getTodayShamsi, 
  parseShamsiDate, 
  formatShamsiDate, 
  getShamsiDayOfWeek, 
  getShamsiDayOfWeekName, 
  getShamsiMonthName, 
  getDaysInShamsiMonth, 
  generateShamsiDateRange, 
  compareShamsi,
  isDateBetween,
  toPersianDigits,
  toEnglishDigits,
  SHAMSI_MONTH_NAMES,
  SHAMSI_WEEKDAY_NAMES
} from '../lib/jalali';
import { cn } from '../lib/utils';
import { exportElementToPdf } from '../lib/pdfExport';
import { ShamsiDatePicker } from './ShamsiDatePicker';
import { StudentMobileCalendar, MobileCalendarDayDetail } from './student/mobile/StudentMobileCalendar';
import { useIsAdminMobile } from './admin/mobile/AdminMobileContext';
import { MobileSectionHeader } from './admin/mobile/MobileModulePrimitives';

// System Default Holiday Types with color presets
const DEFAULT_HOLIDAY_TYPES: AcademicHolidayType[] = [
  { id: 'type-official', name: 'تعطیلی رسمی', color: 'rose', isSystemDefault: true },
  { id: 'type-occasion', name: 'تعطیلی مناسبتی', color: 'purple', isSystemDefault: true },
  { id: 'type-tablighi', name: 'تعطیلی تبلیغی', color: 'sky', isSystemDefault: true },
  { id: 'type-exams', name: 'امتحانات و ارزیابی', color: 'amber', isSystemDefault: true },
  { id: 'type-emergency', name: 'تعطیلی اضطراری / برودت هوا', color: 'emerald', isSystemDefault: true },
  { id: 'type-hawza', name: 'تعطیلی حوزوی', color: 'indigo', isSystemDefault: true },
];

// Color mapping helper
const COLOR_MAP: Record<string, { bg: string; text: string; border: string; badge: string }> = {
  rose: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200', badge: 'bg-rose-500 text-white' },
  purple: { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200', badge: 'bg-purple-500 text-white' },
  sky: { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200', badge: 'bg-sky-500 text-white' },
  amber: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', badge: 'bg-amber-500 text-white' },
  emerald: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', badge: 'bg-emerald-500 text-white' },
  indigo: { bg: 'bg-indigo-50', text: 'text-indigo-700', border: 'border-indigo-200', badge: 'bg-indigo-500 text-white' },
  violet: { bg: 'bg-violet-50', text: 'text-violet-800', border: 'border-violet-200', badge: 'bg-violet-600 text-white' },
  fuchsia: { bg: 'bg-fuchsia-50', text: 'text-fuchsia-800', border: 'border-fuchsia-200', badge: 'bg-fuchsia-600 text-white' },
  slate: { bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300', badge: 'bg-slate-600 text-white' },
};

const ALL_SYSTEM_GRADES = ['پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰'];

export default function AcademicCalendar() {
  // Auth Context & Role Detection
  const { currentUser } = useAuth();
  const isAdminMobile = useIsAdminMobile();

  // State
  const [students, setStudents] = useState<Student[]>([]);

  // RBAC: Exclusive Edit Permissions: Only Level 1 Super Admin or Level 2 Education Manager / Officer can edit calendar
  const isCalendarEditor = useMemo(() => {
    if (!currentUser) return false;
    if (currentUser.isReadOnly) return false;
    if (currentUser.level === 1 && currentUser.role === 'super_admin') return true;
    if (currentUser.level === 2) {
      return (
        currentUser.role === 'education_manager' ||
        currentUser.role === 'education_officer' ||
        currentUser.username?.toUpperCase() === 'SHAH'
      );
    }
    return false;
  }, [currentUser]);

  // Detected grade for grade mentors or students (e.g. 'پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰')
  const userAssignedGrade = useMemo(() => {
    if (!currentUser) return null;
    // Super admins and Education managers see all grades
    if (
      (currentUser.level === 1 && currentUser.role === 'super_admin') ||
      currentUser.role === 'education_manager' ||
      currentUser.role === 'education_officer' ||
      currentUser.username?.toUpperCase() === 'SHAH'
    ) {
      return null;
    }

    // Level 3 Students / Class Representatives: Match with database student profile
    if (currentUser.level === 3) {
      const matched = students.find(s => 
        (currentUser.studentId && s.id === currentUser.studentId) ||
        (currentUser.nationalId && s.nationalId === currentUser.nationalId) ||
        (currentUser.studentName && s.name?.trim() === currentUser.studentName?.trim()) ||
        (s.name && currentUser.name && s.name.includes(currentUser.name.replace('طلبه', '').replace('(نماینده کلاس)', '').trim()))
      );
      if (matched && matched.grade) {
        const gStr = matched.grade.trim();
        if (gStr.includes('۷') || gStr.includes('7')) return 'پایه ۷';
        if (gStr.includes('۸') || gStr.includes('8')) return 'پایه ۸';
        if (gStr.includes('۹') || gStr.includes('9')) return 'پایه ۹';
        if (gStr.includes('۱۰') || gStr.includes('10')) return 'پایه ۱۰';
        return gStr;
      }
    }

    if (currentUser.scope === 'grade_7' || currentUser.mentorId === 'hayati' || currentUser.gradeLabel?.includes('پایه ۷') || currentUser.gradeLabel?.includes('پایه 7') || currentUser.gradeLabel?.includes('۷') || currentUser.gradeLabel?.includes('7')) {
      return 'پایه ۷';
    }
    if (currentUser.scope === 'grade_8' || currentUser.mentorId === 'hosseini' || currentUser.gradeLabel?.includes('پایه ۸') || currentUser.gradeLabel?.includes('پایه 8') || currentUser.gradeLabel?.includes('۸') || currentUser.gradeLabel?.includes('8')) {
      return 'پایه ۸';
    }
    if (currentUser.scope === 'grade_9' || currentUser.mentorId === 'soleimani' || currentUser.gradeLabel?.includes('پایه ۹') || currentUser.gradeLabel?.includes('پایه 9') || currentUser.gradeLabel?.includes('۹') || currentUser.gradeLabel?.includes('9')) {
      return 'پایه ۹';
    }
    if (currentUser.scope === 'grade_10' || currentUser.mentorId === 'asadi' || currentUser.gradeLabel?.includes('پایه ۱۰') || currentUser.gradeLabel?.includes('پایه 10') || currentUser.gradeLabel?.includes('۱۰') || currentUser.gradeLabel?.includes('10')) {
      return 'پایه ۱۰';
    }
    if (currentUser.gradeLabel && currentUser.gradeLabel.includes('پایه')) {
      return currentUser.gradeLabel;
    }
    return null;
  }, [currentUser, students]);

  // Interactive Grade View Filter for Admins / Education Officers
  const [gradeViewFilter, setGradeViewFilter] = useState<string>('all');

  // State
  const [periods, setPeriods] = useState<AcademicCalendarPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [holidays, setHolidays] = useState<AcademicHolidayItem[]>([]);
  const [subPeriods, setSubPeriods] = useState<AcademicSubPeriod[]>([]);
  const [holidayTypes, setHolidayTypes] = useState<AcademicHolidayType[]>(DEFAULT_HOLIDAY_TYPES);
  const [loading, setLoading] = useState(true);

  // Active Main View Tab
  const [activeTab, setActiveTab] = useState<'calendar' | 'sub_periods' | 'thursdays' | 'holidays_list' | 'stats_tables' | 'study_days' | 'recurring_programs'>('calendar');

  // Weekly Programs State
  const [weeklyPrograms, setWeeklyPrograms] = useState<AcademicWeeklyProgram[]>([]);
  const [showWeeklyProgramModal, setShowWeeklyProgramModal] = useState(false);
  const [editingWeeklyProgram, setEditingWeeklyProgram] = useState<AcademicWeeklyProgram | null>(null);
  const [selectedProgramForDetails, setSelectedProgramForDetails] = useState<AcademicWeeklyProgram | null>(null);

  // Read-only day details modal for students / non-editors
  const [readOnlyDayModal, setReadOnlyDayModal] = useState<{
    dateStr: string;
    dayName: string;
    isHoliday: boolean;
    isSubPeriod: boolean;
    isStudyDay: boolean;
    isSpecialAcademicDay: boolean;
    isWeekend: boolean;
    thursdayMode?: ThursdayMode;
    thursdayTitle?: string;
    holidayInfo?: { holiday: AcademicHolidayItem; type: AcademicHolidayType | undefined };
    subPeriodInfo?: AcademicSubPeriod;
  } | null>(null);

  const [weeklyProgramForm, setWeeklyProgramForm] = useState<{
    title: string;
    scheduleType: 'recurring' | 'custom_dates';
    dayOfWeek: string;
    daysOfWeek: WeekDayName[];
    specificDates: string[];
    newCustomDateInput: string;
    startDate: string;
    endDate: string;
    time: string;
    locationOrTeacher: string;
    description: string;
    color: string;
    isPublic: boolean;
    targetGrades: string[];
    grade: string;
  }>({
    title: 'کارگاه مهارتی / جلسه علمی',
    scheduleType: 'recurring',
    dayOfWeek: 'دوشنبه',
    daysOfWeek: ['دوشنبه'],
    specificDates: [],
    newCustomDateInput: getTodayShamsi(),
    startDate: '1405/06/15',
    endDate: '1406/03/20',
    time: '10:00 تا 11:30',
    locationOrTeacher: 'سالن همایش / استاد مربوطه',
    description: 'برنامه آموزشی یا پژوهشی دوره',
    color: 'purple',
    isPublic: true,
    targetGrades: ['پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰'],
    grade: 'عمومی'
  });

  // Custom Delete Confirmation Dialog State
  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{
    isOpen: boolean;
    type: 'weekly_program' | 'sub_period' | 'period' | 'holiday';
    id: string;
    title: string;
  } | null>(null);

  // Selected Month for Calendar Grid view
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number>(0);

  // Filter for holiday category tables
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');

  // Modals
  const [showPeriodModal, setShowPeriodModal] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<AcademicCalendarPeriod | null>(null);

  const [showHolidayModal, setShowHolidayModal] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<AcademicHolidayItem | null>(null);

  // Sub-period Modal State
  const [showSubPeriodModal, setShowSubPeriodModal] = useState(false);
  const [editingSubPeriod, setEditingSubPeriod] = useState<AcademicSubPeriod | null>(null);

  // Thursday Quick Override Modal State
  const [showThursdayModal, setShowThursdayModal] = useState(false);
  const [selectedThursdayDate, setSelectedThursdayDate] = useState<string>('');
  const [thursdayForm, setThursdayForm] = useState<{ mode: ThursdayMode; title: string; description: string }>({
    mode: 'special_program',
    title: '',
    description: ''
  });

  // Thursday Range Rules Inline Form State
  const [showInlineThursdayForm, setShowInlineThursdayForm] = useState(false);
  const [editingThursdayRange, setEditingThursdayRange] = useState<ThursdayRangeSetting | null>(null);
  const [thursdayRangeForm, setThursdayRangeForm] = useState<{
    startDate: string;
    endDate: string;
    mode: ThursdayMode;
    title: string;
  }>({
    startDate: getTodayShamsi(),
    endDate: getTodayShamsi(),
    mode: 'special_program',
    title: ''
  });

  const [showTypesModal, setShowTypesModal] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeColor, setNewTypeColor] = useState('indigo');

  const [showImportExportModal, setShowImportExportModal] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  // PDF Preview & Export State
  const pdfTemplateRef = useRef<HTMLDivElement>(null);
  const initialLoadDoneRef = useRef(false);
  const [showPdfPreviewModal, setShowPdfPreviewModal] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const handleExportHolidaysPdf = async () => {
    if (!pdfTemplateRef.current) return;
    setIsGeneratingPdf(true);
    try {
      await exportElementToPdf({
        element: pdfTemplateRef.current,
        filename: `جدول_تعطیلات_${selectedPeriod?.title ? selectedPeriod.title.replace(/\s+/g, '_') : 'دوره'}_${getTodayShamsi().replace(/\//g, '-')}.pdf`,
        orientation: 'landscape',
        marginMM: 8
      });
      showToast("فایل PDF جدول تعطیلات با موفقیت تولید و دانلود شد.");
    } catch (err) {
      console.error("PDF Export Error:", err);
      showToast("خطا در تولید فایل PDF. لطفا مجددا تلاش کنید.");
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Form States for Period Modal
  const [periodForm, setPeriodForm] = useState({
    title: '',
    startDate: '1405/06/15',
    endDate: '1406/03/20',
    description: '',
    includeThursdayAsStudyDay: true,
    defaultThursdayMode: 'special_program' as ThursdayMode,
    includeFridayAsStudyDay: false
  });

  // Form States for Holiday Modal
  const [holidayForm, setHolidayForm] = useState<{
    title: string;
    typeId: string;
    startDate: string;
    endDate: string;
    description: string;
    grades: string[];
    isPaidHoliday: boolean;
  }>({
    title: '',
    typeId: '',
    startDate: getTodayShamsi(),
    endDate: getTodayShamsi(),
    description: '',
    grades: ['all'],
    isPaidHoliday: false
  });

  // Form States for Sub-period Modal (هفته پژوهش، کارگاه‌ها و...)
  const [subPeriodForm, setSubPeriodForm] = useState<{
    title: string;
    startDate: string;
    endDate: string;
    isAcademicPresence: boolean;
    isStandardClassDay: boolean;
    description: string;
    color: string;
    isPublic: boolean;
    targetGrades: string[];
    grade: string;
  }>({
    title: 'هفته پژوهش',
    startDate: getTodayShamsi(),
    endDate: getTodayShamsi(),
    isAcademicPresence: true,
    isStandardClassDay: false,
    description: '',
    color: 'violet',
    isPublic: true,
    targetGrades: ['پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰'],
    grade: 'عمومی'
  });

  // Load Initial Data (only show full-page spinner on initial mount so background sync never jumps scroll on mobile)
  useEffect(() => {
    loadAllData(true);
    const unsub = localDb.subscribe(() => {
      loadAllData(false);
    });
    return () => unsub();
  }, []);

  const loadAllData = async (isInitial = false) => {
    if (isInitial || !initialLoadDoneRef.current) {
      setLoading(true);
    }
    try {
      const storedPeriods = await localDb.getDocs<AcademicCalendarPeriod>('academic_calendar_periods');
      const storedHolidays = await localDb.getDocs<AcademicHolidayItem>('academic_holidays');
      const storedTypes = await localDb.getDocs<AcademicHolidayType>('academic_holiday_types');
      const storedSubPeriods = await localDb.getDocs<AcademicSubPeriod>('academic_sub_periods');
      const storedWeeklyPrograms = await localDb.getDocs<AcademicWeeklyProgram>('academic_weekly_programs');
      const storedStudents = await localDb.getDocs<Student>('students');
      setStudents(storedStudents || []);

      let currentTypes = storedTypes;
      if (storedTypes.length === 0) {
        // Initialize default types
        for (const t of DEFAULT_HOLIDAY_TYPES) {
          await localDb.setDoc('academic_holiday_types', t);
        }
        currentTypes = DEFAULT_HOLIDAY_TYPES;
      }
      setHolidayTypes(currentTypes);

      if (storedPeriods.length > 0) {
        setPeriods(storedPeriods);
        // Select active period or first period
        if (!selectedPeriodId || !storedPeriods.some(p => p.id === selectedPeriodId)) {
          setSelectedPeriodId(storedPeriods[0].id);
        }
      } else {
        // Create default initial sample period for 1405-1406 if database is brand new
        const samplePeriod: AcademicCalendarPeriod = {
          id: 'period-1405-1406',
          title: 'سال تحصیلی ۱۴۰۵ - ۱۴۰۶',
          startDate: '1405/06/15',
          endDate: '1406/03/20',
          description: 'دوره عمومی آموزش و تدریس حوزه علمیه',
          includeThursdayAsStudyDay: true,
          includeFridayAsStudyDay: false,
          createdAt: new Date().toISOString()
        };
        await localDb.setDoc('academic_calendar_periods', samplePeriod);
        setPeriods([samplePeriod]);
        setSelectedPeriodId(samplePeriod.id);

        // Add standard initial sample holidays (strictly within the academic year range)
        const sampleHolidays: AcademicHolidayItem[] = [
          {
            id: 'h-2',
            periodId: 'period-1405-1406',
            title: 'تعطیلات نوروز و عید مبعث',
            typeId: 'type-official',
            typeName: 'تعطیلی رسمی',
            startDate: '1406/01/01',
            endDate: '1406/01/13',
            description: 'تعطیلات رسمی سال جدید',
            createdAt: new Date().toISOString()
          }
        ];
        for (const h of sampleHolidays) {
          await localDb.setDoc('academic_holidays', h);
        }
        setHolidays(sampleHolidays);

        // Add standard initial sample sub-period for "هفته پژوهش"
        const sampleSubPeriod: AcademicSubPeriod = {
          id: 'sp-1',
          periodId: 'period-1405-1406',
          title: 'هفته پژوهش و کارگاه‌های تخصصی',
          startDate: '1405/09/20',
          endDate: '1405/09/26',
          isAcademicPresence: true, // حضور تحصیلی محسوب می‌شود
          isStandardClassDay: false, // غیردرسی (تدریس کتاب اصلی انجام نمی‌شود)
          description: 'برگزاری کارگاه‌های مقاله‌نویسی، مهارتی و نمایشگاه دستاوردهای پژوهشی طلاب',
          color: 'violet',
          createdAt: new Date().toISOString()
        };
        await localDb.setDoc('academic_sub_periods', sampleSubPeriod);
        setSubPeriods([sampleSubPeriod]);
      }

      setHolidays(storedHolidays);
      setSubPeriods(storedSubPeriods);

      if (storedWeeklyPrograms.length > 0) {
        setWeeklyPrograms(storedWeeklyPrograms);
      } else {
        const sampleWeeklyProgram: AcademicWeeklyProgram = {
          id: 'wp-1',
          periodId: 'period-1405-1406',
          title: 'کارگاه روش تحقیق و نگارش مقاله',
          dayOfWeek: 'دوشنبه',
          startDate: '1405/06/15',
          endDate: '1406/03/20',
          time: '۱۰:۰۰ تا ۱۱:۳۰',
          locationOrTeacher: 'سالن همایش / استاد پژوهش',
          description: 'کارگاه مهارتی پژوهشی دوشنبه‌های هر هفته حوزه علمیه',
          color: 'purple',
          customCancelledDates: [],
          createdAt: new Date().toISOString()
        };
        await localDb.setDoc('academic_weekly_programs', sampleWeeklyProgram);
        setWeeklyPrograms([sampleWeeklyProgram]);
      }
    } catch (err) {
      console.error("Error loading academic calendar data:", err);
    } finally {
      initialLoadDoneRef.current = true;
      setLoading(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  // Currently Selected Period Object
  const selectedPeriod = useMemo(() => {
    return periods.find(p => p.id === selectedPeriodId) || null;
  }, [periods, selectedPeriodId]);

  // Holidays belonging to current period and overlapping with active period range
  const periodHolidays = useMemo(() => {
    if (!selectedPeriod) return [];
    return holidays.filter(h => {
      if (h.periodId !== selectedPeriod.id) return false;
      const hEnd = h.endDate || h.startDate;
      return compareShamsi(h.startDate, selectedPeriod.endDate) <= 0 &&
             compareShamsi(hEnd, selectedPeriod.startDate) >= 0;
    });
  }, [holidays, selectedPeriod]);

  // Helper function to verify visibility of special course / weekly program for the current user
  const isItemVisibleForActiveUser = (item: { targetGrades?: string[]; grade?: string; isPublic?: boolean }, specificGradeFilter?: string) => {
    // Check if item is public / general
    const isPublic = item.isPublic !== false && (
      !item.targetGrades ||
      item.targetGrades.length === 0 ||
      item.targetGrades.includes('all') ||
      item.targetGrades.includes('عمومی') ||
      item.grade === 'عمومی' ||
      !item.grade
    );

    // If current logged in user has a specific assigned grade (Grade Mentor or Student)
    if (userAssignedGrade) {
      if (isPublic) return true;
      if (item.targetGrades && item.targetGrades.includes(userAssignedGrade)) return true;
      if (item.grade === userAssignedGrade) return true;
      return false;
    }

    // If viewing with a specific grade filter (for Education officer / Admin)
    if (specificGradeFilter && specificGradeFilter !== 'all') {
      if (specificGradeFilter === 'public') {
        return isPublic;
      }
      const matchesTarget = (item.targetGrades && item.targetGrades.includes(specificGradeFilter)) || item.grade === specificGradeFilter;
      if (matchesTarget) return true;
      if (isPublic) return true; // public items apply to all grades
      return false;
    }

    return true;
  };

  // Sub-periods belonging to current period (هفته پژوهش، کارگاه‌ها و...)
  const periodSubPeriods = useMemo(() => {
    if (!selectedPeriodId) return [];
    const list = subPeriods.filter(sp => sp.periodId === selectedPeriodId);
    return list.filter(sp => isItemVisibleForActiveUser(sp, gradeViewFilter));
  }, [subPeriods, selectedPeriodId, userAssignedGrade, gradeViewFilter]);

  // Weekly programs belonging to current period
  const periodWeeklyPrograms = useMemo(() => {
    if (!selectedPeriodId) return [];
    const list = weeklyPrograms.filter(wp => wp.periodId === selectedPeriodId);
    return list.filter(wp => isItemVisibleForActiveUser(wp, gradeViewFilter));
  }, [weeklyPrograms, selectedPeriodId, userAssignedGrade, gradeViewFilter]);

  // Period Date Range Array
  const periodDateList = useMemo(() => {
    if (!selectedPeriod) return [];
    return generateShamsiDateRange(selectedPeriod.startDate, selectedPeriod.endDate);
  }, [selectedPeriod]);

  // Map each Shamsi date string to its holiday info if exists
  const holidayDateMap = useMemo(() => {
    const map = new Map<string, { holiday: AcademicHolidayItem; type: AcademicHolidayType | undefined }>();
    for (const h of periodHolidays) {
      const type = holidayTypes.find(t => t.id === h.typeId || t.name === h.typeName);
      const dates = generateShamsiDateRange(h.startDate, h.endDate || h.startDate);
      for (const d of dates) {
        map.set(d, { holiday: h, type });
      }
    }
    return map;
  }, [periodHolidays, holidayTypes]);

  // Map each Shamsi date string to its sub-period info (e.g. هفته پژوهش) if exists
  const subPeriodDateMap = useMemo(() => {
    const map = new Map<string, AcademicSubPeriod>();
    for (const sp of periodSubPeriods) {
      const dates = generateShamsiDateRange(sp.startDate, sp.endDate || sp.startDate);
      for (const d of dates) {
        map.set(d, sp);
      }
    }
    return map;
  }, [periodSubPeriods]);

  // Session Statistics Calculation Helper for a Weekly Program
  const getWeeklyProgramStats = (wp: AcademicWeeklyProgram) => {
    let matchedDates: string[] = [];

    if (wp.scheduleType === 'custom_dates') {
      matchedDates = (wp.specificDates || []).slice().sort(compareShamsi);
    } else {
      const start = wp.startDate || selectedPeriod?.startDate || '1405/06/15';
      const end = wp.endDate || selectedPeriod?.endDate || '1406/03/20';
      const dates = generateShamsiDateRange(start, end);

      const targetDays: string[] = wp.daysOfWeek && wp.daysOfWeek.length > 0
        ? wp.daysOfWeek
        : (wp.dayOfWeek ? wp.dayOfWeek.split('، ') : ['دوشنبه']);

      matchedDates = dates.filter(d => targetDays.includes(getShamsiDayOfWeekName(d)));
    }

    const customOffSet = new Set(wp.customCancelledDates || []);

    const sessionsList = matchedDates.map((dateStr, idx) => {
      const dayName = getShamsiDayOfWeekName(dateStr);
      const holidayInfo = holidayDateMap.get(dateStr);
      const isHoliday = !!holidayInfo;
      const isCustomCancelled = customOffSet.has(dateStr);
      const isCancelled = isHoliday || isCustomCancelled;

      let cancellationReason = '';
      if (isHoliday) {
        cancellationReason = `${holidayInfo.holiday.typeName}: ${holidayInfo.holiday.title}`;
      } else if (isCustomCancelled) {
        cancellationReason = 'تعطیلی سفارشی / لغو جلسه';
      }

      return {
        sessionIndex: idx + 1,
        dateStr,
        dayName,
        isCancelled,
        cancellationReason,
        isHoliday,
        isCustomCancelled,
        holidayInfo
      };
    });

    const totalPotentialSessions = sessionsList.length;
    const cancelledSessionsCount = sessionsList.filter(s => s.isCancelled).length;
    const heldSessionsCount = totalPotentialSessions - cancelledSessionsCount;
    const heldRate = totalPotentialSessions > 0 ? Math.round((heldSessionsCount / totalPotentialSessions) * 100) : 0;

    return {
      wp,
      totalPotentialSessions,
      cancelledSessionsCount,
      heldSessionsCount,
      heldRate,
      sessionsList
    };
  };

  // Aggregate stats across all active weekly programs
  const aggregateWeeklyProgramsStats = useMemo(() => {
    let totalPotential = 0;
    let totalHeld = 0;
    let totalCancelled = 0;

    for (const wp of periodWeeklyPrograms) {
      const stats = getWeeklyProgramStats(wp);
      totalPotential += stats.totalPotentialSessions;
      totalHeld += stats.heldSessionsCount;
      totalCancelled += stats.cancelledSessionsCount;
    }

    const avgHeldRate = totalPotential > 0 ? Math.round((totalHeld / totalPotential) * 100) : 0;

    return {
      totalPrograms: periodWeeklyPrograms.length,
      totalPotential,
      totalHeld,
      totalCancelled,
      avgHeldRate
    };
  }, [periodWeeklyPrograms, holidayDateMap, selectedPeriod]);

  // Map dates to weekly programs for calendar grid display
  const dateWeeklyProgramMap = useMemo(() => {
    const map = new Map<string, AcademicWeeklyProgram[]>();
    for (const wp of periodWeeklyPrograms) {
      const stats = getWeeklyProgramStats(wp);
      for (const sess of stats.sessionsList) {
        if (!map.has(sess.dateStr)) {
          map.set(sess.dateStr, []);
        }
        map.get(sess.dateStr)!.push(wp);
      }
    }
    return map;
  }, [periodWeeklyPrograms, holidayDateMap, selectedPeriod]);

  // Sub-period CRUD Handlers
  const handleOpenAddSubPeriod = (defaultDate?: string) => {
    setEditingSubPeriod(null);
    setSubPeriodForm({
      title: 'دوره ویژه مهارتی / کارگاه',
      startDate: defaultDate || selectedPeriod?.startDate || getTodayShamsi(),
      endDate: defaultDate || selectedPeriod?.startDate || getTodayShamsi(),
      isAcademicPresence: true,
      isStandardClassDay: false,
      description: 'برگزاری کارگاه‌های مهارتی، اردوها، همایش‌های علمی یا هفته پژوهش',
      color: 'violet',
      isPublic: true,
      targetGrades: ['پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰'],
      grade: 'عمومی'
    });
    setShowSubPeriodModal(true);
  };

  const handleOpenEditSubPeriod = (sp: AcademicSubPeriod) => {
    setEditingSubPeriod(sp);
    setSubPeriodForm({
      title: sp.title,
      startDate: sp.startDate,
      endDate: sp.endDate,
      isAcademicPresence: sp.isAcademicPresence !== false,
      isStandardClassDay: sp.isStandardClassDay === true,
      description: sp.description || '',
      color: sp.color || 'violet',
      isPublic: sp.isPublic !== false,
      targetGrades: sp.targetGrades && sp.targetGrades.length > 0 ? sp.targetGrades : (sp.grade && sp.grade !== 'عمومی' ? [sp.grade] : ['پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰']),
      grade: sp.grade || (sp.isPublic !== false ? 'عمومی' : (sp.targetGrades?.[0] || 'عمومی'))
    });
    setShowSubPeriodModal(true);
  };

  const handleToggleSubPeriodGrade = (grade: string) => {
    const current = new Set(subPeriodForm.targetGrades || []);
    if (current.has(grade)) {
      if (current.size === 1) {
        showToast("حداقل یک پایه باید انتخاب شده باشد یا گزینه عمومی فعال شود.");
        return;
      }
      current.delete(grade);
    } else {
      current.add(grade);
    }
    const updatedGrades = ALL_SYSTEM_GRADES.filter(g => current.has(g));
    const isAllSelected = updatedGrades.length === ALL_SYSTEM_GRADES.length;
    setSubPeriodForm(prev => ({
      ...prev,
      targetGrades: updatedGrades,
      isPublic: isAllSelected,
      grade: isAllSelected ? 'عمومی' : updatedGrades.join('، ')
    }));
  };

  const handleSetSubPeriodPublic = (isPublic: boolean) => {
    if (isPublic) {
      setSubPeriodForm(prev => ({
        ...prev,
        isPublic: true,
        targetGrades: ALL_SYSTEM_GRADES,
        grade: 'عمومی'
      }));
    } else {
      setSubPeriodForm(prev => ({
        ...prev,
        isPublic: false,
        targetGrades: ['پایه ۷'],
        grade: 'پایه ۷'
      }));
    }
  };

  const handleSaveSubPeriod = async (e: React.FormEvent) => {
    if (!isCalendarEditor) return;
    e.preventDefault();
    if (!selectedPeriodId) return;

    if (!subPeriodForm.title.trim()) {
      alert("لطفا عنوان دوره یا برنامه ویژه را وارد کنید.");
      return;
    }

    try {
      if (editingSubPeriod) {
        const updated: AcademicSubPeriod = {
          ...editingSubPeriod,
          title: subPeriodForm.title.trim(),
          startDate: subPeriodForm.startDate,
          endDate: subPeriodForm.endDate || subPeriodForm.startDate,
          isAcademicPresence: subPeriodForm.isAcademicPresence,
          isStandardClassDay: subPeriodForm.isStandardClassDay,
          description: subPeriodForm.description.trim(),
          color: subPeriodForm.color,
          isPublic: subPeriodForm.isPublic,
          targetGrades: subPeriodForm.targetGrades,
          grade: subPeriodForm.isPublic ? 'عمومی' : (subPeriodForm.targetGrades.join('، ') || 'عمومی'),
          updatedAt: new Date().toISOString()
        };
        await localDb.setDoc('academic_sub_periods', updated);
        setSubPeriods(prev => prev.map(sp => sp.id === updated.id ? updated : sp));
        showToast("دوره ویژه با موفقیت به‌روزرسانی شد.");
      } else {
        const newSp: AcademicSubPeriod = {
          id: `sp-${Date.now()}`,
          periodId: selectedPeriodId,
          title: subPeriodForm.title.trim(),
          startDate: subPeriodForm.startDate,
          endDate: subPeriodForm.endDate || subPeriodForm.startDate,
          isAcademicPresence: subPeriodForm.isAcademicPresence,
          isStandardClassDay: subPeriodForm.isStandardClassDay,
          description: subPeriodForm.description.trim(),
          color: subPeriodForm.color,
          isPublic: subPeriodForm.isPublic,
          targetGrades: subPeriodForm.targetGrades,
          grade: subPeriodForm.isPublic ? 'عمومی' : (subPeriodForm.targetGrades.join('، ') || 'عمومی'),
          createdAt: new Date().toISOString()
        };
        await localDb.setDoc('academic_sub_periods', newSp);
        setSubPeriods(prev => [...prev, newSp]);
        showToast("دوره ویژه جدید با موفقیت اضافه شد.");
      }
      setShowSubPeriodModal(false);
    } catch (err) {
      console.error("Error saving sub-period:", err);
      alert("خطا در ذخیره اطلاعات دوره ویژه.");
    }
  };

  // Weekly Program CRUD Handlers
  const handleOpenNewWeeklyProgram = () => {
    setEditingWeeklyProgram(null);
    setWeeklyProgramForm({
      title: 'کارگاه آموزشی / جلسه علمی',
      scheduleType: 'recurring',
      dayOfWeek: 'دوشنبه',
      daysOfWeek: ['دوشنبه'],
      specificDates: [],
      newCustomDateInput: getTodayShamsi(),
      startDate: selectedPeriod?.startDate || '1405/06/15',
      endDate: selectedPeriod?.endDate || '1406/03/20',
      time: '10:00 تا 11:30',
      locationOrTeacher: 'سالن همایش / استاد مربوطه',
      description: 'برنامه آموزشی یا پژوهشی دوره',
      color: 'purple',
      isPublic: true,
      targetGrades: ['پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰'],
      grade: 'عمومی'
    });
    setShowWeeklyProgramModal(true);
  };

  const handleOpenEditWeeklyProgram = (wp: AcademicWeeklyProgram) => {
    setEditingWeeklyProgram(wp);
    const parsedDays: WeekDayName[] = wp.daysOfWeek && wp.daysOfWeek.length > 0
      ? wp.daysOfWeek
      : (wp.dayOfWeek ? (wp.dayOfWeek.split('، ') as WeekDayName[]) : ['دوشنبه']);

    setWeeklyProgramForm({
      title: wp.title,
      scheduleType: wp.scheduleType || 'recurring',
      dayOfWeek: wp.dayOfWeek || 'دوشنبه',
      daysOfWeek: parsedDays,
      specificDates: wp.specificDates || [],
      newCustomDateInput: getTodayShamsi(),
      startDate: wp.startDate || selectedPeriod?.startDate || '1405/06/15',
      endDate: wp.endDate || selectedPeriod?.endDate || '1406/03/20',
      time: wp.time || '',
      locationOrTeacher: wp.locationOrTeacher || '',
      description: wp.description || '',
      color: wp.color || 'purple',
      isPublic: wp.isPublic !== false,
      targetGrades: wp.targetGrades && wp.targetGrades.length > 0 ? wp.targetGrades : (wp.grade && wp.grade !== 'عمومی' ? [wp.grade] : ['پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰']),
      grade: wp.grade || (wp.isPublic !== false ? 'عمومی' : (wp.targetGrades?.[0] || 'عمومی'))
    });
    setShowWeeklyProgramModal(true);
  };

  const handleToggleDayOfWeekSelection = (day: WeekDayName) => {
    const current = new Set(weeklyProgramForm.daysOfWeek);
    if (current.has(day)) {
      if (current.size === 1) {
        showToast("حداقل باید یک روز از هفته انتخاب شده باشد.");
        return;
      }
      current.delete(day);
    } else {
      current.add(day);
    }
    const ALL_DAYS: WeekDayName[] = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];
    const sortedDays = ALL_DAYS.filter(d => current.has(d));
    setWeeklyProgramForm({
      ...weeklyProgramForm,
      daysOfWeek: sortedDays
    });
  };

  const handleAddCustomDateToProgram = () => {
    const dateToAdd = weeklyProgramForm.newCustomDateInput.trim();
    if (!dateToAdd) return;
    if (weeklyProgramForm.specificDates.includes(dateToAdd)) {
      showToast("این تاریخ قبلا اضافه شده است.");
      return;
    }
    const updated = [...weeklyProgramForm.specificDates, dateToAdd].sort(compareShamsi);
    setWeeklyProgramForm({
      ...weeklyProgramForm,
      specificDates: updated
    });
    showToast(`تاریخ ${dateToAdd} اضافه شد.`);
  };

  const handleRemoveCustomDateFromProgram = (dateStr: string) => {
    setWeeklyProgramForm({
      ...weeklyProgramForm,
      specificDates: weeklyProgramForm.specificDates.filter(d => d !== dateStr)
    });
  };

  const handleToggleWeeklyProgramGrade = (grade: string) => {
    const current = new Set(weeklyProgramForm.targetGrades || []);
    if (current.has(grade)) {
      if (current.size === 1) {
        showToast("حداقل یک پایه باید انتخاب شده باشد یا گزینه عمومی فعال شود.");
        return;
      }
      current.delete(grade);
    } else {
      current.add(grade);
    }
    const updatedGrades = ALL_SYSTEM_GRADES.filter(g => current.has(g));
    const isAllSelected = updatedGrades.length === ALL_SYSTEM_GRADES.length;
    setWeeklyProgramForm(prev => ({
      ...prev,
      targetGrades: updatedGrades,
      isPublic: isAllSelected,
      grade: isAllSelected ? 'عمومی' : updatedGrades.join('، ')
    }));
  };

  const handleSetWeeklyProgramPublic = (isPublic: boolean) => {
    if (isPublic) {
      setWeeklyProgramForm(prev => ({
        ...prev,
        isPublic: true,
        targetGrades: ALL_SYSTEM_GRADES,
        grade: 'عمومی'
      }));
    } else {
      setWeeklyProgramForm(prev => ({
        ...prev,
        isPublic: false,
        targetGrades: ['پایه ۷'],
        grade: 'پایه ۷'
      }));
    }
  };

  const handleSaveWeeklyProgram = async (e: React.FormEvent) => {
    if (!isCalendarEditor) return;
    e.preventDefault();
    if (!selectedPeriodId || !weeklyProgramForm.title.trim()) return;

    if (weeklyProgramForm.scheduleType === 'recurring' && weeklyProgramForm.daysOfWeek.length === 0) {
      alert("لطفاً حداقل یک روز از روزهای هفته را انتخاب کنید.");
      return;
    }

    if (weeklyProgramForm.scheduleType === 'custom_dates' && weeklyProgramForm.specificDates.length === 0) {
      alert("لطفاً حداقل یک تاریخ سفارشی برای برگزاری این برنامه وارد کنید.");
      return;
    }

    const dayOfWeekDisplay = weeklyProgramForm.scheduleType === 'custom_dates'
      ? `${weeklyProgramForm.specificDates.length} جلسه با تاریخ مشخص`
      : weeklyProgramForm.daysOfWeek.join('، ');

    try {
      if (editingWeeklyProgram) {
        const updated: AcademicWeeklyProgram = {
          ...editingWeeklyProgram,
          title: weeklyProgramForm.title.trim(),
          scheduleType: weeklyProgramForm.scheduleType,
          dayOfWeek: dayOfWeekDisplay,
          daysOfWeek: weeklyProgramForm.daysOfWeek,
          specificDates: weeklyProgramForm.specificDates,
          startDate: weeklyProgramForm.startDate,
          endDate: weeklyProgramForm.endDate,
          time: weeklyProgramForm.time.trim() || undefined,
          locationOrTeacher: weeklyProgramForm.locationOrTeacher.trim() || undefined,
          description: weeklyProgramForm.description.trim() || undefined,
          color: weeklyProgramForm.color,
          isPublic: weeklyProgramForm.isPublic,
          targetGrades: weeklyProgramForm.targetGrades,
          grade: weeklyProgramForm.isPublic ? 'عمومی' : (weeklyProgramForm.targetGrades.join('، ') || 'عمومی'),
          updatedAt: new Date().toISOString()
        };
        await localDb.updateDoc('academic_weekly_programs', editingWeeklyProgram.id, updated);
        setWeeklyPrograms(prev => prev.map(wp => wp.id === editingWeeklyProgram.id ? updated : wp));
        if (selectedProgramForDetails && selectedProgramForDetails.id === editingWeeklyProgram.id) {
          setSelectedProgramForDetails(updated);
        }
        showToast("برنامه با موفقیت به‌روزرسانی شد.");
      } else {
        const newWp: AcademicWeeklyProgram = {
          id: `wp-${Date.now()}`,
          periodId: selectedPeriodId,
          title: weeklyProgramForm.title.trim(),
          scheduleType: weeklyProgramForm.scheduleType,
          dayOfWeek: dayOfWeekDisplay,
          daysOfWeek: weeklyProgramForm.daysOfWeek,
          specificDates: weeklyProgramForm.specificDates,
          startDate: weeklyProgramForm.startDate || selectedPeriod?.startDate || '1405/06/15',
          endDate: weeklyProgramForm.endDate || selectedPeriod?.endDate || '1406/03/20',
          time: weeklyProgramForm.time.trim() || undefined,
          locationOrTeacher: weeklyProgramForm.locationOrTeacher.trim() || undefined,
          description: weeklyProgramForm.description.trim() || undefined,
          color: weeklyProgramForm.color,
          isPublic: weeklyProgramForm.isPublic,
          targetGrades: weeklyProgramForm.targetGrades,
          grade: weeklyProgramForm.isPublic ? 'عمومی' : (weeklyProgramForm.targetGrades.join('، ') || 'عمومی'),
          customCancelledDates: [],
          createdAt: new Date().toISOString()
        };
        await localDb.setDoc('academic_weekly_programs', newWp);
        setWeeklyPrograms(prev => [...prev, newWp]);
        showToast("برنامه جدید با موفقیت ثبت شد.");
      }
      setShowWeeklyProgramModal(false);
    } catch (err) {
      console.error("Error saving weekly program:", err);
      alert("خطا در ثبت برنامه.");
    }
  };

  const handleToggleSessionCancellation = async (programId: string, dateStr: string) => {
    if (!isCalendarEditor) return;
    const wp = weeklyPrograms.find(p => p.id === programId);
    if (!wp) return;

    const customOff = new Set(wp.customCancelledDates || []);
    if (customOff.has(dateStr)) {
      customOff.delete(dateStr);
    } else {
      customOff.add(dateStr);
    }

    const updated: AcademicWeeklyProgram = {
      ...wp,
      customCancelledDates: Array.from(customOff),
      updatedAt: new Date().toISOString()
    };

    await localDb.updateDoc('academic_weekly_programs', programId, updated);
    setWeeklyPrograms(prev => prev.map(p => p.id === programId ? updated : p));
    if (selectedProgramForDetails && selectedProgramForDetails.id === programId) {
      setSelectedProgramForDetails(updated);
    }
    showToast(`وضعیت جلسه ${dateStr} به روز شد.`);
  };

  // Safe Deletion Modals Handlers
  const handleOpenDeleteWeeklyProgram = (id: string, title: string) => {
    setDeleteConfirmModal({
      isOpen: true,
      type: 'weekly_program',
      id,
      title
    });
  };

  const handleOpenDeleteSubPeriod = (id: string, title: string) => {
    setDeleteConfirmModal({
      isOpen: true,
      type: 'sub_period',
      id,
      title
    });
  };

  const handleConfirmDeleteModal = async () => {
    if (!deleteConfirmModal) return;
    const { type, id, title } = deleteConfirmModal;
    try {
      if (type === 'weekly_program') {
        await localDb.deleteDoc('academic_weekly_programs', id);
        setWeeklyPrograms(prev => prev.filter(wp => wp.id !== id));
        if (selectedProgramForDetails?.id === id) {
          setSelectedProgramForDetails(null);
        }
        showToast(`برنامه «${title}» با موفقیت حذف گردید.`);
      } else if (type === 'sub_period') {
        await localDb.deleteDoc('academic_sub_periods', id);
        setSubPeriods(prev => prev.filter(sp => sp.id !== id));
        showToast(`دوره ویژه «${title}» حذف گردید.`);
      } else if (type === 'period') {
        await handleDeletePeriod(id);
      } else if (type === 'holiday') {
        await handleDeleteHoliday(id);
      }
    } catch (err) {
      console.error("Error executing deletion:", err);
      showToast("خطا در انجام عملیات حذف.");
    } finally {
      setDeleteConfirmModal(null);
    }
  };

  // Comprehensive Date Classification for the Period
  const dateAnalysis = useMemo(() => {
    if (!selectedPeriod || periodDateList.length === 0) {
      return {
        totalDays: 0,
        studyDays: 0,
        specialAcademicDays: 0,
        totalAcademicPresenceDays: 0,
        weekendDays: 0,
        holidayDaysCount: 0,
        thursdayTotalCount: 0,
        thursdaySpecialCount: 0,
        thursdayMainClassCount: 0,
        thursdayOffCount: 0,
        thursdayHolidayCount: 0,
        typeBreakdown: {} as Record<string, number>,
        dayDetailsList: []
      };
    }

    let standardStudyDays = 0;
    let specialAcademicDays = 0;
    let weekendDays = 0;
    let holidayDaysCount = 0;

    let thursdayTotalCount = 0;
    let thursdaySpecialCount = 0;
    let thursdayMainClassCount = 0;
    let thursdayOffCount = 0;
    let thursdayHolidayCount = 0;

    const typeBreakdown: Record<string, number> = {};

    const defaultThuMode: ThursdayMode = selectedPeriod.defaultThursdayMode || (selectedPeriod.includeThursdayAsStudyDay ? 'main_class' : 'special_program');

    const dayDetailsList = periodDateList.map(dateStr => {
      const dayOfWeek = getShamsiDayOfWeek(dateStr); // 0=Sat ... 5=Thu, 6=Fri
      const dayName = getShamsiDayOfWeekName(dateStr);
      const isThu = dayOfWeek === 5;
      const isFri = dayOfWeek === 6;

      const holidayInfo = holidayDateMap.get(dateStr);
      const subPeriodInfo = subPeriodDateMap.get(dateStr);

      let isHoliday = false;
      let isSubPeriod = false;
      let isStudyDay = false; // standard textbook class day
      let isSpecialAcademicDay = false; // special event like research week or Thursday special program
      let isWeekend = false;

      let thursdayMode: ThursdayMode | undefined = undefined;
      let thursdayTitle: string | undefined = undefined;

      if (isThu) {
        thursdayTotalCount++;
        const override = selectedPeriod.thursdayOverrides?.[dateStr];
        if (override) {
          thursdayMode = override.mode;
          thursdayTitle = override.title || (
            override.mode === 'main_class' ? 'استثنای تک‌روزه: درس اصلی' :
            override.mode === 'special_program' ? 'استثنای تک‌روزه: برنامه ویژه' : 'استثنای تک‌روزه: تعطیل'
          );
        } else {
          // Check Thursday range rules
          const matchingRange = (selectedPeriod.thursdayRanges || []).find(r => 
            isDateBetween(dateStr, r.startDate, r.endDate)
          );
          if (matchingRange) {
            thursdayMode = matchingRange.mode;
            const rTitle = matchingRange.title ? ` (${matchingRange.title})` : '';
            thursdayTitle = matchingRange.mode === 'main_class' ? `قانون بازه‌ای: درس اصلی${rTitle}` :
                            matchingRange.mode === 'special_program' ? `قانون بازه‌ای: برنامه ویژه${rTitle}` :
                            `قانون بازه‌ای: تعطیل${rTitle}`;
          } else {
            thursdayMode = selectedPeriod.defaultThursdayMode || 'off';
            thursdayTitle = 'رویه عمومی سال تحصیلی';
          }
        }
      }

      if (holidayInfo) {
        // Registered holiday overrides everything
        isHoliday = true;
        holidayDaysCount++;
        if (isThu) thursdayHolidayCount++;
        const tName = holidayInfo.holiday.typeName || 'سایر';
        typeBreakdown[tName] = (typeBreakdown[tName] || 0) + 1;
      } else if (subPeriodInfo) {
        // Special sub-period (e.g. کارگاه‌ها، آیین‌ها)
        isSubPeriod = true;
        if (subPeriodInfo.isStandardClassDay) {
          isStudyDay = true;
          standardStudyDays++;
        } else {
          isSpecialAcademicDay = true;
          specialAcademicDays++;
        }
      } else {
        // Normal days
        if (isFri) {
          if (selectedPeriod.includeFridayAsStudyDay) {
            isStudyDay = true;
            standardStudyDays++;
          } else {
            isWeekend = true;
            weekendDays++;
          }
        } else if (isThu) {
          if (thursdayMode === 'main_class') {
            isStudyDay = true;
            standardStudyDays++;
            thursdayMainClassCount++;
          } else if (thursdayMode === 'special_program') {
            isSpecialAcademicDay = true;
            specialAcademicDays++;
            thursdaySpecialCount++;
          } else {
            isWeekend = true;
            weekendDays++;
            thursdayOffCount++;
          }
        } else {
          // Saturday to Wednesday normal study days
          isStudyDay = true;
          standardStudyDays++;
        }
      }

      return {
        dateStr,
        dayOfWeek,
        dayName,
        isThu,
        isFri,
        isHoliday,
        isSubPeriod,
        isStudyDay,
        isSpecialAcademicDay,
        isWeekend,
        thursdayMode,
        thursdayTitle,
        holidayInfo,
        subPeriodInfo
      };
    });

    return {
      totalDays: periodDateList.length,
      studyDays: standardStudyDays,
      specialAcademicDays,
      totalAcademicPresenceDays: standardStudyDays + specialAcademicDays,
      weekendDays,
      holidayDaysCount,
      thursdayTotalCount,
      thursdaySpecialCount,
      thursdayMainClassCount,
      thursdayOffCount,
      thursdayHolidayCount,
      typeBreakdown,
      dayDetailsList
    };
  }, [selectedPeriod, periodDateList, holidayDateMap, subPeriodDateMap]);

  // Group days by Shamsi Months for Month View
  const periodMonthsGrouped = useMemo(() => {
    if (!selectedPeriod || dateAnalysis.dayDetailsList.length === 0) return [];
    
    const monthsMap = new Map<string, typeof dateAnalysis.dayDetailsList>();
    for (const item of dateAnalysis.dayDetailsList) {
      const p = parseShamsiDate(item.dateStr);
      const monthKey = `${p.year}/${String(p.month).padStart(2, '0')}`;
      if (!monthsMap.has(monthKey)) {
        monthsMap.set(monthKey, []);
      }
      monthsMap.get(monthKey)!.push(item);
    }

    const result = Array.from(monthsMap.entries()).map(([key, days]) => {
      const [yearStr, monthStr] = key.split('/');
      const year = parseInt(yearStr, 10);
      const month = parseInt(monthStr, 10);
      return {
        key,
        year,
        month,
        monthName: getShamsiMonthName(month),
        title: `${getShamsiMonthName(month)} ${year}`,
        days
      };
    });

    return result;
  }, [selectedPeriod, dateAnalysis]);

  // --- Handlers for Period Management ---
  const handleOpenNewPeriod = () => {
    setEditingPeriod(null);
    setPeriodForm({
      title: 'سال تحصیلی ۱۴۰۵ - ۱۴۰۶',
      startDate: '1405/06/15',
      endDate: '1406/03/20',
      description: '',
      includeThursdayAsStudyDay: true,
      defaultThursdayMode: 'special_program',
      includeFridayAsStudyDay: false
    });
    setShowPeriodModal(true);
  };

  const handleOpenEditPeriod = (period: AcademicCalendarPeriod) => {
    setEditingPeriod(period);
    setPeriodForm({
      title: period.title,
      startDate: period.startDate,
      endDate: period.endDate,
      description: period.description || '',
      includeThursdayAsStudyDay: period.includeThursdayAsStudyDay ?? true,
      defaultThursdayMode: period.defaultThursdayMode || (period.includeThursdayAsStudyDay ? 'main_class' : 'special_program'),
      includeFridayAsStudyDay: period.includeFridayAsStudyDay ?? false
    });
    setShowPeriodModal(true);
  };

  const handleSavePeriod = async (e: React.FormEvent) => {
    if (!isCalendarEditor) return;
    e.preventDefault();
    if (!periodForm.title.trim() || !periodForm.startDate || !periodForm.endDate) {
      alert("لطفا عنوان، تاریخ شروع و پایان دوره را تکمیل کنید.");
      return;
    }

    try {
      if (editingPeriod) {
        const updated: AcademicCalendarPeriod = {
          ...editingPeriod,
          title: periodForm.title.trim(),
          startDate: periodForm.startDate.trim(),
          endDate: periodForm.endDate.trim(),
          description: periodForm.description.trim(),
          includeThursdayAsStudyDay: periodForm.defaultThursdayMode === 'main_class',
          defaultThursdayMode: periodForm.defaultThursdayMode,
          includeFridayAsStudyDay: periodForm.includeFridayAsStudyDay,
          updatedAt: new Date().toISOString()
        };
        await localDb.updateDoc('academic_calendar_periods', editingPeriod.id, updated);
        setPeriods(periods.map(p => p.id === editingPeriod.id ? updated : p));
        showToast("دوره آموزشی با موفقیت ویرایش شد.");
      } else {
        const newPeriod: AcademicCalendarPeriod = {
          id: `period-${Date.now()}`,
          title: periodForm.title.trim(),
          startDate: periodForm.startDate.trim(),
          endDate: periodForm.endDate.trim(),
          description: periodForm.description.trim(),
          includeThursdayAsStudyDay: periodForm.defaultThursdayMode === 'main_class',
          defaultThursdayMode: periodForm.defaultThursdayMode,
          includeFridayAsStudyDay: periodForm.includeFridayAsStudyDay,
          createdAt: new Date().toISOString()
        };
        await localDb.setDoc('academic_calendar_periods', newPeriod);
        setPeriods([...periods, newPeriod]);
        setSelectedPeriodId(newPeriod.id);
        showToast("دوره آموزشی جدید با موفقیت ایجاد شد.");
      }
      setShowPeriodModal(false);
    } catch (err) {
      console.error("Error saving period:", err);
      alert("خطا در ذخیره دوره آموزشی.");
    }
  };

  // Thursday Management Handlers
  const handleOpenThursdayModal = (dateStr: string) => {
    setSelectedThursdayDate(dateStr);
    const existing = selectedPeriod?.thursdayOverrides?.[dateStr];
    const defaultMode = selectedPeriod?.defaultThursdayMode || (selectedPeriod?.includeThursdayAsStudyDay ? 'main_class' : 'special_program');
    setThursdayForm({
      mode: existing?.mode || defaultMode,
      title: existing?.title || '',
      description: existing?.description || ''
    });
    setShowThursdayModal(true);
  };

  const handleSaveThursdayOverride = async (e: React.FormEvent) => {
    if (!isCalendarEditor) return;
    e.preventDefault();
    if (!selectedPeriod || !selectedThursdayDate) return;

    const existingOverrides = selectedPeriod.thursdayOverrides || {};
    const updatedOverrides = {
      ...existingOverrides,
      [selectedThursdayDate]: {
        dateStr: selectedThursdayDate,
        mode: thursdayForm.mode,
        title: thursdayForm.title.trim() || undefined,
        description: thursdayForm.description.trim() || undefined
      }
    };

    const updatedPeriod: AcademicCalendarPeriod = {
      ...selectedPeriod,
      thursdayOverrides: updatedOverrides,
      updatedAt: new Date().toISOString()
    };

    await localDb.updateDoc('academic_calendar_periods', selectedPeriod.id, updatedPeriod);
    setPeriods(periods.map(p => p.id === selectedPeriod.id ? updatedPeriod : p));
    setShowThursdayModal(false);
    showToast(`برنامه پنج‌شنبه ${selectedThursdayDate} با موفقیت ذخیره شد.`);
  };

  const handleSetThursdayOverride = async (dateStr: string, mode: ThursdayMode, title?: string) => {
    if (!isCalendarEditor) return;
    if (!selectedPeriod) return;
    const existingOverrides = selectedPeriod.thursdayOverrides || {};
    const updatedOverrides = {
      ...existingOverrides,
      [dateStr]: {
        dateStr,
        mode,
        title,
        description: existingOverrides[dateStr]?.description
      }
    };

    const updatedPeriod: AcademicCalendarPeriod = {
      ...selectedPeriod,
      thursdayOverrides: updatedOverrides,
      updatedAt: new Date().toISOString()
    };

    await localDb.updateDoc('academic_calendar_periods', selectedPeriod.id, updatedPeriod);
    setPeriods(periods.map(p => p.id === selectedPeriod.id ? updatedPeriod : p));
    showToast(`وضعیت پنج‌شنبه ${dateStr} به‌روزرسانی شد.`);
  };

  const handleBatchSetThursdays = async (mode: ThursdayMode) => {
    if (!isCalendarEditor) return;
    if (!selectedPeriod) return;
    const thuList = dateAnalysis.dayDetailsList.filter(d => d.isThu);
    const updatedOverrides: Record<string, ThursdayOverride> = { ...(selectedPeriod.thursdayOverrides || {}) };
    for (const thu of thuList) {
      updatedOverrides[thu.dateStr] = {
        dateStr: thu.dateStr,
        mode
      };
    }
    const updatedPeriod: AcademicCalendarPeriod = {
      ...selectedPeriod,
      defaultThursdayMode: mode,
      includeThursdayAsStudyDay: mode === 'main_class',
      thursdayOverrides: updatedOverrides,
      updatedAt: new Date().toISOString()
    };
    await localDb.updateDoc('academic_calendar_periods', selectedPeriod.id, updatedPeriod);
    setPeriods(periods.map(p => p.id === selectedPeriod.id ? updatedPeriod : p));
    showToast(`وضعیت تمام پنج‌شنبه‌ها به «${mode === 'special_program' ? 'برنامه ویژه' : mode === 'main_class' ? 'درس اصلی' : 'تعطیل'}» تغییر یافت.`);
  };

  const handleSetDefaultThursdayMode = async (mode: ThursdayMode) => {
    if (!isCalendarEditor) return;
    if (!selectedPeriod) return;
    const updatedPeriod: AcademicCalendarPeriod = {
      ...selectedPeriod,
      defaultThursdayMode: mode,
      includeThursdayAsStudyDay: mode === 'main_class',
      updatedAt: new Date().toISOString()
    };
    await localDb.updateDoc('academic_calendar_periods', selectedPeriod.id, updatedPeriod);
    setPeriods(periods.map(p => p.id === selectedPeriod.id ? updatedPeriod : p));
    showToast("رویه پیش‌فرض پنج‌شنبه‌های سال تحصیلی به‌روزرسانی شد.");
  };

  // Thursday Range Rules CRUD Handlers
  const handleOpenAddThursdayRange = (presetStartDate?: string) => {
    setEditingThursdayRange(null);
    setThursdayRangeForm({
      startDate: presetStartDate || selectedPeriod?.startDate || getTodayShamsi(),
      endDate: selectedPeriod?.endDate || presetStartDate || getTodayShamsi(),
      mode: 'special_program',
      title: 'برنامه بازه‌ای پنج‌شنبه‌ها'
    });
    setShowInlineThursdayForm(true);
  };

  const handleOpenEditThursdayRange = (r: ThursdayRangeSetting) => {
    setEditingThursdayRange(r);
    setThursdayRangeForm({
      startDate: r.startDate,
      endDate: r.endDate,
      mode: r.mode,
      title: r.title || ''
    });
    setShowInlineThursdayForm(true);
  };

  const handleSaveThursdayRange = async (e: React.FormEvent) => {
    if (!isCalendarEditor) return;
    e.preventDefault();
    if (!selectedPeriod) return;

    if (!thursdayRangeForm.startDate.trim() || !thursdayRangeForm.endDate.trim()) {
      alert("لطفاً هر دو تاریخ شروع و پایان بازه را وارد کنید.");
      return;
    }

    if (compareShamsi(thursdayRangeForm.startDate, thursdayRangeForm.endDate) > 0) {
      alert("تاریخ شروع بازه نمی‌تواند بعد از تاریخ پایان باشد.");
      return;
    }

    try {
      const currentRanges = selectedPeriod.thursdayRanges || [];
      let updatedRanges: ThursdayRangeSetting[] = [];

      if (editingThursdayRange) {
        updatedRanges = currentRanges.map(r => r.id === editingThursdayRange.id ? {
          ...r,
          startDate: thursdayRangeForm.startDate.trim(),
          endDate: thursdayRangeForm.endDate.trim(),
          mode: thursdayRangeForm.mode,
          title: thursdayRangeForm.title.trim() || undefined
        } : r);
      } else {
        const newRange: ThursdayRangeSetting = {
          id: `tr-${Date.now()}`,
          startDate: thursdayRangeForm.startDate.trim(),
          endDate: thursdayRangeForm.endDate.trim(),
          mode: thursdayRangeForm.mode,
          title: thursdayRangeForm.title.trim() || undefined
        };
        updatedRanges = [...currentRanges, newRange];
      }

      const updatedPeriod: AcademicCalendarPeriod = {
        ...selectedPeriod,
        thursdayRanges: updatedRanges,
        updatedAt: new Date().toISOString()
      };

      await localDb.setDoc('academic_calendar_periods', updatedPeriod);
      setPeriods(prev => prev.map(p => p.id === updatedPeriod.id ? updatedPeriod : p));
      setShowInlineThursdayForm(false);
      showToast("قانون بازه‌ای پنج‌شنبه‌ها با موفقیت ذخیره شد.");
    } catch (err) {
      console.error("Error saving thursday range:", err);
      alert("خطا در ذخیره قانون بازه‌ای.");
    }
  };

  const handleDeleteThursdayRange = async (rangeId: string) => {
    if (!isCalendarEditor) return;
    if (!selectedPeriod) return;
    const currentRanges = selectedPeriod.thursdayRanges || [];
    const updatedRanges = currentRanges.filter(r => r.id !== rangeId);

    const updatedPeriod: AcademicCalendarPeriod = {
      ...selectedPeriod,
      thursdayRanges: updatedRanges,
      updatedAt: new Date().toISOString()
    };

    await localDb.setDoc('academic_calendar_periods', updatedPeriod);
    setPeriods(prev => prev.map(p => p.id === updatedPeriod.id ? updatedPeriod : p));
    showToast("قانون بازه‌ای پنج‌شنبه حذف گردید.");
  };

  const handleDeletePeriod = async (periodId: string) => {
    if (!isCalendarEditor) return;
    try {
      await localDb.deleteDoc('academic_calendar_periods', periodId);
      // delete associated holidays
      const toDeleteHolidays = holidays.filter(h => h.periodId === periodId);
      for (const h of toDeleteHolidays) {
        await localDb.deleteDoc('academic_holidays', h.id);
      }

      const updatedPeriods = periods.filter(p => p.id !== periodId);
      setPeriods(updatedPeriods);
      setHolidays(holidays.filter(h => h.periodId !== periodId));

      if (selectedPeriodId === periodId) {
        setSelectedPeriodId(updatedPeriods[0]?.id || '');
      }
      showToast("دوره آموزشی با موفقیت حذف گردید.");
    } catch (err) {
      console.error("Error deleting period:", err);
    }
  };

  // --- Handlers for Toggle Settings on Period ---
  const handleToggleThursday = async (val: boolean) => {
    if (!isCalendarEditor) return;
    if (!selectedPeriod) return;
    const updated = { ...selectedPeriod, includeThursdayAsStudyDay: val };
    await localDb.updateDoc('academic_calendar_periods', selectedPeriod.id, updated);
    setPeriods(periods.map(p => p.id === selectedPeriod.id ? updated : p));
    showToast(val ? "پنج‌شنبه‌ها به عنوان روز درسی محاسبه شدند." : "پنج‌شنبه‌ها به عنوان تعطیلی آخر هفته لحاظ شدند.");
  };

  const handleToggleFriday = async (val: boolean) => {
    if (!isCalendarEditor) return;
    if (!selectedPeriod) return;
    const updated = { ...selectedPeriod, includeFridayAsStudyDay: val };
    await localDb.updateDoc('academic_calendar_periods', selectedPeriod.id, updated);
    setPeriods(periods.map(p => p.id === selectedPeriod.id ? updated : p));
    showToast(val ? "جمعه‌ها به عنوان روز درسی محاسبه شدند." : "جمعه‌ها به عنوان تعطیلی لحاظ شدند.");
  };

  // --- Handlers for Holiday Management ---
  const handleOpenAddHoliday = (presetDate?: string) => {
    if (!selectedPeriodId) {
      alert("لطفا ابتدا یک دوره آموزشی انتخاب یا تعریف کنید.");
      return;
    }
    setEditingHoliday(null);
    const defaultType = holidayTypes[0]?.id || '';
    const initialDate = presetDate || (selectedPeriod ? selectedPeriod.startDate : getTodayShamsi());
    setHolidayForm({
      title: '',
      typeId: defaultType,
      startDate: initialDate,
      endDate: initialDate,
      description: '',
      grades: ['all'],
      isPaidHoliday: false
    });
    setShowHolidayModal(true);
  };

  const handleOpenEditHoliday = (h: AcademicHolidayItem) => {
    setEditingHoliday(h);
    setHolidayForm({
      title: h.title,
      typeId: h.typeId,
      startDate: h.startDate,
      endDate: h.endDate || h.startDate,
      description: h.description || '',
      grades: h.grades && h.grades.length > 0 ? h.grades : ['all'],
      isPaidHoliday: Boolean(h.isPaidHoliday)
    });
    setShowHolidayModal(true);
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    if (!isCalendarEditor) return;
    e.preventDefault();
    if (!holidayForm.title.trim() || !holidayForm.startDate) {
      alert("لطفا عنوان و تاریخ تعطیلی را وارد کنید.");
      return;
    }

    const typeObj = holidayTypes.find(t => t.id === holidayForm.typeId);
    const typeName = typeObj ? typeObj.name : 'تعطیلی عمومی';

    try {
      if (editingHoliday) {
        const updated: AcademicHolidayItem = {
          ...editingHoliday,
          title: holidayForm.title.trim(),
          typeId: holidayForm.typeId,
          typeName,
          startDate: holidayForm.startDate.trim(),
          endDate: (holidayForm.endDate || holidayForm.startDate).trim(),
          grades: holidayForm.grades,
          isPaidHoliday: Boolean(holidayForm.isPaidHoliday),
          description: holidayForm.description.trim(),
          updatedAt: new Date().toISOString()
        };
        await localDb.updateDoc('academic_holidays', editingHoliday.id, updated);
        setHolidays(holidays.map(h => h.id === editingHoliday.id ? updated : h));
        showToast("تعطیلی با موفقیت ویرایش شد.");
      } else {
        const newHoliday: AcademicHolidayItem = {
          id: `h-${Date.now()}`,
          periodId: selectedPeriodId,
          title: holidayForm.title.trim(),
          typeId: holidayForm.typeId,
          typeName,
          startDate: holidayForm.startDate.trim(),
          endDate: (holidayForm.endDate || holidayForm.startDate).trim(),
          grades: holidayForm.grades,
          isPaidHoliday: Boolean(holidayForm.isPaidHoliday),
          description: holidayForm.description.trim(),
          createdAt: new Date().toISOString()
        };
        await localDb.setDoc('academic_holidays', newHoliday);
        setHolidays([...holidays, newHoliday]);
        showToast("تعطیلی جدید ثبت شد.");
      }
      setShowHolidayModal(false);
    } catch (err) {
      console.error("Error saving holiday:", err);
      alert("خطا در ثبت تعطیلی.");
    }
  };

  const handleDeleteHoliday = async (holidayId: string) => {
    if (!isCalendarEditor) return;
    try {
      await localDb.deleteDoc('academic_holidays', holidayId);
      setHolidays(holidays.filter(h => h.id !== holidayId));
      showToast("تعطیلی با موفقیت حذف شد.");
    } catch (err) {
      console.error("Error deleting holiday:", err);
    }
  };

  // --- Handlers for Holiday Types ---
  const handleAddHolidayType = async (e: React.FormEvent) => {
    if (!isCalendarEditor) return;
    e.preventDefault();
    if (!newTypeName.trim()) return;

    const newType: AcademicHolidayType = {
      id: `type-${Date.now()}`,
      name: newTypeName.trim(),
      color: newTypeColor,
      isSystemDefault: false
    };

    try {
      await localDb.setDoc('academic_holiday_types', newType);
      setHolidayTypes([...holidayTypes, newType]);
      setNewTypeName('');
      showToast(`نوع تعطیلی جدید «${newType.name}» اضافه شد.`);
    } catch (err) {
      console.error("Error adding holiday type:", err);
    }
  };

  const handleDeleteHolidayType = async (typeId: string, typeName: string) => {
    if (!isCalendarEditor) return;
    try {
      await localDb.deleteDoc('academic_holiday_types', typeId);
      setHolidayTypes(holidayTypes.filter(t => t.id !== typeId));
      showToast(`نوع تعطیلی «${typeName}» حذف شد.`);
    } catch (err) {
      console.error("Error deleting holiday type:", err);
    }
  };

  // --- IMPORT & EXPORT HANDLERS (GUARANTEED MATCH) ---
  const handleExportData = () => {
    const exportData: AcademicCalendarExportPackage = {
      _meta: {
        system: 'TOLAB_ACADEMIC_CALENDAR',
        version: '1.2',
        exportDate: new Date().toISOString(),
        totalPeriods: periods.length,
        totalHolidays: holidays.length,
        totalHolidayTypes: holidayTypes.length,
        totalSubPeriods: subPeriods.length,
        totalWeeklyPrograms: weeklyPrograms.length
      },
      periods,
      holidays,
      holidayTypes,
      subPeriods,
      weeklyPrograms
    };

    const jsonString = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `academic_calendar_backup_${getTodayShamsi().replace(/\//g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("فایل خروجی تقویم آموزشی با موفقیت دانلود شد.");
  };

  const handleImportData = async (overwriteMode: 'replace' | 'merge') => {
    if (!isCalendarEditor) return;
    if (!importJsonText.trim()) {
      alert("لطفا محتوای فایل JSON را وارد یا بارگذاری کنید.");
      return;
    }

    try {
      const parsed = JSON.parse(importJsonText) as AcademicCalendarExportPackage;
      if (!parsed._meta || parsed._meta.system !== 'TOLAB_ACADEMIC_CALENDAR' || !Array.isArray(parsed.periods)) {
        alert("فایل وارد شده ساختار معتبر تقویم آموزشی حوزه علمیه را ندارد.");
        return;
      }

      if (overwriteMode === 'replace') {
        // Clear existing collections
        for (const p of periods) await localDb.deleteDoc('academic_calendar_periods', p.id);
        for (const h of holidays) await localDb.deleteDoc('academic_holidays', h.id);
        for (const t of holidayTypes) await localDb.deleteDoc('academic_holiday_types', t.id);
        for (const sp of subPeriods) await localDb.deleteDoc('academic_sub_periods', sp.id);
        for (const wp of weeklyPrograms) await localDb.deleteDoc('academic_weekly_programs', wp.id);

        // Insert imported items
        for (const p of parsed.periods) await localDb.setDoc('academic_calendar_periods', p);
        for (const h of parsed.holidays) await localDb.setDoc('academic_holidays', h);
        for (const t of (parsed.holidayTypes || DEFAULT_HOLIDAY_TYPES)) await localDb.setDoc('academic_holiday_types', t);
        for (const sp of (parsed.subPeriods || [])) await localDb.setDoc('academic_sub_periods', sp);
        for (const wp of (parsed.weeklyPrograms || [])) await localDb.setDoc('academic_weekly_programs', wp);

        setPeriods(parsed.periods);
        setHolidays(parsed.holidays);
        setHolidayTypes(parsed.holidayTypes || DEFAULT_HOLIDAY_TYPES);
        setSubPeriods(parsed.subPeriods || []);
        setWeeklyPrograms(parsed.weeklyPrograms || []);
        if (parsed.periods.length > 0) setSelectedPeriodId(parsed.periods[0].id);
        showToast("اطلاعات تقویم آموزشی با موفقیت جایگزین گردید.");
      } else {
        // Merge mode
        for (const p of parsed.periods) await localDb.setDoc('academic_calendar_periods', p);
        for (const h of parsed.holidays) await localDb.setDoc('academic_holidays', h);
        for (const t of (parsed.holidayTypes || [])) await localDb.setDoc('academic_holiday_types', t);
        for (const sp of (parsed.subPeriods || [])) await localDb.setDoc('academic_sub_periods', sp);
        for (const wp of (parsed.weeklyPrograms || [])) await localDb.setDoc('academic_weekly_programs', wp);

        await loadAllData();
        showToast("اطلاعات پشتیبان با موفقیت ترکیب شدند.");
      }
      setShowImportExportModal(false);
      setImportJsonText('');
    } catch (err) {
      console.error("Error importing data:", err);
      alert("خطا در پردازش فایل پشتیبان JSON.");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setImportJsonText(text);
    };
    reader.readAsText(file);
  };

  // Export to Excel handler (Accessible to all users with tailored grade filtering)
  const handleExportToExcel = () => {
    if (!selectedPeriod) return;

    const audienceLabel = userAssignedGrade
      ? `${userAssignedGrade} (${currentUser?.studentName || currentUser?.name || 'کاربر'})`
      : (gradeViewFilter !== 'all' ? `پایه ${gradeViewFilter}` : 'تمامی پایه‌ها (کل سیستم)');

    const summarySheetData = [
      { 'شاخص': 'عنوان دوره تحصیلی', 'مقدار': selectedPeriod.title },
      { 'شاخص': 'مخاطب و پایه تقویم', 'مقدار': audienceLabel },
      { 'شاخص': 'تاریخ شروع دوره', 'مقدار': selectedPeriod.startDate },
      { 'شاخص': 'تاریخ پایان دوره', 'مقدار': selectedPeriod.endDate },
      { 'شاخص': 'مجموع کل روزهای دوره', 'مقدار': dateAnalysis.totalDays },
      { 'شاخص': 'تعداد روزهای درسی اصلی (کتاب)', 'مقدار': dateAnalysis.studyDays },
      { 'شاخص': 'روزهای دوره‌های ویژه (هفته پژوهش و...)', 'مقدار': dateAnalysis.specialAcademicDays },
      { 'شاخص': 'مجموع روزهای حضور تحصیلی (درسی + ویژه)', 'مقدار': dateAnalysis.totalAcademicPresenceDays },
      { 'شاخص': 'روزهای تعطیل رسمی و مناسبتی', 'مقدار': dateAnalysis.holidayDaysCount },
      { 'شاخص': 'تعطیلات آخر هفته (پنج‌شنبه/جمعه)', 'مقدار': dateAnalysis.weekendDays },
      { 'شاخص': 'وضعیت درسی پنج‌شنبه‌ها', 'مقدار': selectedPeriod.includeThursdayAsStudyDay ? 'روز درسی' : 'تعطیل' },
      { 'شاخص': 'تاریخ دریافت گزارش', 'مقدار': getTodayShamsi() },
    ];

    const subPeriodsSheetData = periodSubPeriods.map((sp, i) => ({
      'ردیف': i + 1,
      'عنوان دوره ویژه': sp.title,
      'مخاطبان': sp.isPublic !== false ? 'عمومی (تمامی پایه‌ها)' : (sp.targetGrades?.join('، ') || sp.grade || 'پایه خاص'),
      'تاریخ شروع': sp.startDate,
      'تاریخ پایان': sp.endDate || sp.startDate,
      'مدت (روز)': generateShamsiDateRange(sp.startDate, sp.endDate || sp.startDate).length,
      'حضور تحصیلی محسوب می‌شود': sp.isAcademicPresence ? 'بله' : 'خیر',
      'تدریس کتاب اصلی': sp.isStandardClassDay ? 'دارد' : 'غیردرسی',
      'توضیحات': sp.description || ''
    }));

    const weeklyProgramsSheetData = periodWeeklyPrograms.map((wp, i) => {
      const stats = getWeeklyProgramStats(wp);
      return {
        'ردیف': i + 1,
        'عنوان برنامه / کارگاه': wp.title,
        'مخاطبان': wp.isPublic !== false ? 'عمومی (تمامی پایه‌ها)' : (wp.targetGrades?.join('، ') || wp.grade || 'پایه خاص'),
        'روزهای برگزاری': wp.scheduleType === 'custom_dates' ? `${wp.specificDates?.length || 0} جلسه اختصاصی` : (wp.daysOfWeek?.join('، ') || wp.dayOfWeek || '---'),
        'ساعت برگزاری': wp.time || '---',
        'مدرس / مکان': wp.locationOrTeacher || '---',
        'بازه اجرا': `${wp.startDate || selectedPeriod.startDate} تا ${wp.endDate || selectedPeriod.endDate}`,
        'کل جلسات بالقوه': stats.totalPotentialSessions,
        'جلسات برگزارشده': stats.heldSessionsCount,
        'جلسات لغو/تعطیل‌شده': stats.cancelledSessionsCount,
        'درصد برگزاری': `${stats.heldRate}%`,
        'توضیحات': wp.description || ''
      };
    });

    const holidaysSheetData = periodHolidays.map((h, i) => ({
      'ردیف': i + 1,
      'عنوان تعطیلی': h.title,
      'نوع تعطیلی': h.typeName,
      'تاریخ شروع': h.startDate,
      'تاریخ پایان': h.endDate || h.startDate,
      'روزهای هفته': `${getShamsiDayOfWeekName(h.startDate)} الی ${getShamsiDayOfWeekName(h.endDate || h.startDate)}`,
      'مدت (روز)': generateShamsiDateRange(h.startDate, h.endDate || h.startDate).length,
      'حق‌الزحمه اساتید': h.isPaidHoliday ? 'با حق‌الزحمه' : 'بدون حق‌الزحمه',
      'توضیحات': h.description || ''
    }));

    const studyDaysSheetData = dateAnalysis.dayDetailsList
      .filter(d => d.isStudyDay || d.isSpecialAcademicDay)
      .map((d, i) => ({
        'ردیف': i + 1,
        'تاریخ شمسی': d.dateStr,
        'روز هفته': d.dayName,
        'وضعیت': d.isSpecialAcademicDay ? `دوره ویژه: ${d.subPeriodInfo?.title || 'برنامه ویژه'}` : 'روز درسی اصلی'
      }));

    const wb = XLSX.utils.book_new();
    const wsSummary = XLSX.utils.json_to_sheet(summarySheetData);
    const wsSubPeriods = XLSX.utils.json_to_sheet(subPeriodsSheetData);
    const wsWeeklyPrograms = XLSX.utils.json_to_sheet(weeklyProgramsSheetData);
    const wsHolidays = XLSX.utils.json_to_sheet(holidaysSheetData);
    const wsStudyDays = XLSX.utils.json_to_sheet(studyDaysSheetData);

    XLSX.utils.book_append_sheet(wb, wsSummary, 'خلاصه آمار');
    XLSX.utils.book_append_sheet(wb, wsSubPeriods, 'دوره‌های ویژه');
    XLSX.utils.book_append_sheet(wb, wsWeeklyPrograms, 'برنامه‌های هفتگی و کارگاه‌ها');
    XLSX.utils.book_append_sheet(wb, wsHolidays, 'جدول تعطیلات');
    XLSX.utils.book_append_sheet(wb, wsStudyDays, 'ایام حضور تحصیلی');

    const filePrefix = userAssignedGrade ? `${userAssignedGrade.replace(/\s+/g, '_')}_` : '';
    XLSX.writeFile(wb, `تقویم_آموزشی_${filePrefix}${selectedPeriod.title.replace(/\s+/g, '_')}.xlsx`);
    showToast("فایل اکسل تقویم آموزشی با موفقیت دانلود شد.");
  };

  // Loading state
  if (loading) {
    return (
      <div className="flex items-center justify-center p-12 text-slate-400">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-xs font-bold">در حال بارگذاری تقویم آموزشی...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" dir="rtl">
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-20 left-1/2 transform -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold border border-slate-700"
          >
            <CheckCircle2 size={16} className="text-emerald-400" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- MOBILE-ONLY ACADEMIC CALENDAR VIEW (below md) --- */}
      <div className="md:hidden space-y-3">
        {isAdminMobile && isCalendarEditor && (
          <MobileSectionHeader
            title="تقویم آموزشی (پنل مدیریت)"
            subtitle={selectedPeriod ? `${selectedPeriod.title} (${selectedPeriod.startDate} تا ${selectedPeriod.endDate})` : 'مدیریت دوره‌ها و تعطیلات سالنامه'}
            variant="indigo"
            icon={<CalendarIcon size={18} />}
            primaryAction={{
              id: 'add-holiday',
              label: 'ثبت تعطیلی جدید',
              icon: <Plus size={15} />,
              tone: 'emerald',
              onClick: () => handleOpenAddHoliday()
            }}
            secondaryActions={[
              {
                id: 'new-period',
                label: 'ایجاد دوره جدید',
                icon: <Plus size={14} />,
                tone: 'indigo',
                onClick: handleOpenNewPeriod
              },
              ...(selectedPeriod
                ? [{
                    id: 'edit-period',
                    label: 'ویرایش دوره فعال',
                    icon: <Edit2 size={14} />,
                    onClick: () => handleOpenEditPeriod(selectedPeriod)
                  }]
                : []),
              {
                id: 'import-backup',
                label: 'بارگذاری پشتیبان',
                icon: <Upload size={14} />,
                onClick: () => setShowImportExportModal(true)
              },
              {
                id: 'export-excel',
                label: 'خروجی اکسل تقویم',
                icon: <FileSpreadsheet size={14} />,
                tone: 'emerald',
                onClick: handleExportToExcel
              },
              ...(selectedPeriod && periods.length > 1
                ? [{
                    id: 'delete-period',
                    label: 'حذف دوره فعلی',
                    icon: <Trash2 size={14} />,
                    tone: 'rose' as const,
                    onClick: () => handleDeletePeriod(selectedPeriod.id)
                  }]
                : [])
            ]}
          />
        )}
        <StudentMobileCalendar
          periods={periods}
          selectedPeriodId={selectedPeriodId}
          onSelectPeriod={setSelectedPeriodId}
          selectedPeriod={selectedPeriod}
          periodDateList={periodDateList}
          periodMonthsGrouped={periodMonthsGrouped}
          selectedMonthIndex={selectedMonthIndex}
          onSelectMonthIndex={setSelectedMonthIndex}
          dateAnalysis={dateAnalysis}
          periodHolidays={periodHolidays}
          holidayTypes={holidayTypes}
          periodSubPeriods={periodSubPeriods}
          periodWeeklyPrograms={periodWeeklyPrograms}
          getWeeklyProgramStats={getWeeklyProgramStats}
          dateWeeklyProgramMap={dateWeeklyProgramMap}
          userAssignedGrade={userAssignedGrade}
          isStudentUser={currentUser?.level === 3}
          isCalendarEditor={isCalendarEditor}
          onSelectDay={(dayItem: MobileCalendarDayDetail) => {
            if (isCalendarEditor) {
              if (dayItem.holidayInfo) {
                handleOpenEditHoliday(dayItem.holidayInfo.holiday);
              } else if (dayItem.subPeriodInfo) {
                handleOpenEditSubPeriod(dayItem.subPeriodInfo);
              } else if (dayItem.isThu) {
                handleOpenThursdayModal(dayItem.dateStr);
              } else {
                handleOpenAddHoliday(dayItem.dateStr);
              }
            } else {
              setReadOnlyDayModal(dayItem);
            }
          }}
          onOpenPdfPreview={() => setShowPdfPreviewModal(true)}
          onExportBackup={currentUser?.level !== 3 ? handleExportData : undefined}
        />
      </div>

      {/* --- DESKTOP / LAPTOP ACADEMIC CALENDAR VIEW (md and up - preserved untouched) --- */}
      <div className="hidden md:block space-y-6">
      {/* Main Top Header Banner */}
      <div className="bg-gradient-to-r from-indigo-900 via-indigo-800 to-slate-900 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute -left-10 -bottom-10 w-48 h-48 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none"></div>
        
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-indigo-300 text-xs font-bold flex-wrap">
              <CalendarIcon size={18} />
              <span>سامانه هوشمند مدیریت برنامه‌ریزی حوزه علمیه</span>
              {isCalendarEditor ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] flex items-center gap-1 font-bold">
                  <ShieldCheck size={12} />
                  مسئول آموزش (دسترسی کامل ویرایش)
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30 text-[10px] flex items-center gap-1 font-bold">
                  <Eye size={12} />
                  {userAssignedGrade ? `مشاهده برنامه ${userAssignedGrade}` : 'حالت مشاهده و خروجی تقویم'}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white">تقویم آموزشی و سالنامه تحصیلی</h1>
            <p className="text-xs text-indigo-200/80 max-w-xl">
              تعریف دوره تحصیلی، برنامه‌ریزی تعطیلات رسمی، مناسبتی و تبلیغی، محاسبه هوشمند روزهای درسی و استخراج گزارش‌های آماری.
            </p>
          </div>

          {/* Active Period Selector & Quick Actions */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="bg-white/10 backdrop-blur-md p-1.5 rounded-2xl border border-white/20 flex items-center gap-2">
              <span className="text-[11px] text-indigo-200 font-bold px-2 hidden sm:inline">دوره فعال:</span>
              <select
                value={selectedPeriodId}
                onChange={(e) => {
                  setSelectedPeriodId(e.target.value);
                  setSelectedMonthIndex(0);
                }}
                className="bg-slate-900/90 text-white text-xs font-bold py-2 px-3 rounded-xl border border-indigo-400/30 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              >
                {periods.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.startDate} تا {p.endDate})
                  </option>
                ))}
              </select>
            </div>

            {isCalendarEditor && (
              <button
                onClick={handleOpenNewPeriod}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95 shrink-0"
              >
                <Plus size={16} />
                <span>ایجاد دوره جدید</span>
              </button>
            )}

            {currentUser?.level !== 3 && (
              <button
                onClick={handleExportData}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md transition-all shrink-0 border border-emerald-400/30 active:scale-95"
                title="خروجی گرفتن از فایل پشتیبان اختصاصی تقویم آموزشی جهت ارائه به سایر کاربران"
              >
                <Download size={15} />
                <span>پشتیبان‌گیری تقویم (خروجی JSON)</span>
              </button>
            )}

            {isCalendarEditor && (
              <button
                onClick={() => setShowImportExportModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold rounded-xl shadow-md transition-all shrink-0 border border-indigo-500/30 active:scale-95"
                title="بارگذاری فایل پشتیبان تقویم آموزشی"
              >
                <Upload size={15} />
                <span>بارگذاری پشتیبان تقویم</span>
              </button>
            )}

            <button
              onClick={() => setShowPdfPreviewModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-md transition-all shrink-0 border border-rose-400/30"
              title="خروجی PDF جدول تعطیلات"
            >
              <FileText size={15} />
              <span>خروجی PDF تعطیلات</span>
            </button>
          </div>
        </div>

        {/* Selected Period Quick Summary Banner */}
        {selectedPeriod && (
          <div className="mt-5 pt-4 border-t border-indigo-700/50 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex items-center gap-1.5 text-indigo-100 font-bold">
                <CalendarDays size={15} className="text-emerald-400" />
                <span>بازه زمانی: {selectedPeriod.startDate} الی {selectedPeriod.endDate}</span>
              </div>
              <span className="text-indigo-400 hidden sm:inline">•</span>
              <div className="flex items-center gap-2 text-indigo-200">
                <span>وضعیت پنج‌شنبه‌ها:</span>
                <span className={cn("px-2 py-0.5 rounded-md text-[10px] font-bold border", selectedPeriod.includeThursdayAsStudyDay ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" : "bg-rose-500/20 text-rose-300 border-rose-500/30")}>
                  {selectedPeriod.includeThursdayAsStudyDay ? 'روز درسی' : 'تعطیل آخر هفته'}
                </span>
              </div>
            </div>

            {isCalendarEditor && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleOpenEditPeriod(selectedPeriod)}
                  className="px-2.5 py-1 bg-white/10 hover:bg-white/20 text-indigo-100 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1"
                >
                  <Edit2 size={12} />
                  <span>ویرایش دوره</span>
                </button>
                {periods.length > 1 && (
                  <button
                    onClick={() => handleDeletePeriod(selectedPeriod.id)}
                    className="px-2 py-1 bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1"
                  >
                    <Trash2 size={12} />
                    <span>حذف</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Interactive Gantt-Style Timeline Bar with Needle Pin for "Today" */}
        {selectedPeriod && periodDateList.length > 0 && (() => {
          const todayStr = getTodayShamsi();
          const totalDays = periodDateList.length;
          const todayIdx = periodDateList.indexOf(todayStr);
          let percent = 0;
          if (todayIdx >= 0) {
            percent = Math.round(((todayIdx + 1) / totalDays) * 100);
          } else if (compareShamsi(todayStr, selectedPeriod.startDate) > 0) {
            percent = 100;
          }

          return (
            <div className="mt-4 pt-3.5 border-t border-indigo-700/50 space-y-2">
              <div className="flex items-center justify-between text-[11px] text-indigo-200 flex-wrap gap-2">
                <span className="font-bold flex items-center gap-1.5">
                  <CalendarDays size={14} className="text-amber-400" />
                  <span>خط زمانی پیشرفت سال تحصیلی (Gantt Progress Timeline)</span>
                </span>
                <span className="font-black text-amber-300">
                  {percent}٪ سپری‌شده ({todayIdx >= 0 ? `${todayIdx + 1} از ${totalDays} روز` : compareShamsi(todayStr, selectedPeriod.startDate) < 0 ? 'قبل از شروع دوره' : 'دوره به پایان رسیده'})
                </span>
              </div>

              {/* Progress Track */}
              <div className="relative w-full h-3.5 bg-slate-950/60 rounded-full overflow-visible border border-white/20 p-0.5 shadow-inner">
                {/* Fill bar */}
                <div 
                  className="h-full rounded-full bg-gradient-to-l from-amber-400 via-emerald-400 to-indigo-500 transition-all duration-700 shadow-xs"
                  style={{ width: `${percent}%` }}
                />

                {/* Needle Pin for "Today" */}
                {todayIdx >= 0 && (
                  <div 
                    className="absolute top-1/2 -translate-y-1/2 z-20 flex flex-col items-center"
                    style={{ right: `${percent}%`, transform: 'translate(50%, -50%)' }}
                    title={`امروز: ${todayStr} (روز ${todayIdx + 1})`}
                  >
                    <div className="w-3.5 h-3.5 rounded-full bg-rose-500 ring-2 ring-white shadow-md animate-pulse" />
                    <div className="absolute -bottom-5 px-1.5 py-0.2 bg-rose-600 text-white text-[8.5px] font-black rounded-md whitespace-nowrap shadow-xs">
                      امروز ({todayStr.slice(5)})
                    </div>
                  </div>
                )}
              </div>

              {/* Milestones labels */}
              <div className="flex items-center justify-between text-[10px] text-indigo-300/80 font-bold pt-1.5">
                <span>شروع دوره: {selectedPeriod.startDate}</span>
                <span>پایان دوره: {selectedPeriod.endDate}</span>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Main Tabs Navigation */}
      <div className="bg-white rounded-2xl p-2 border border-slate-200 shadow-xs flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={() => setActiveTab('calendar')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all",
              activeTab === 'calendar'
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-100"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <CalendarIcon size={16} />
            <span>تقویم ماهانه</span>
          </button>

          <button
            onClick={() => setActiveTab('sub_periods')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all",
              activeTab === 'sub_periods'
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-100"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <Sparkles size={16} />
            <span>دوره‌ها و هفته‌های ویژه ({periodSubPeriods.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('thursdays')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all",
              activeTab === 'thursdays'
                ? "bg-amber-600 text-white shadow-md shadow-amber-100"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <CalendarIcon size={16} />
            <span>برنامه پنج‌شنبه‌ها ({dateAnalysis.thursdayTotalCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('holidays_list')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all",
              activeTab === 'holidays_list'
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-100"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <Layers size={16} />
            <span>تعطیلات ({periodHolidays.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('stats_tables')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all",
              activeTab === 'stats_tables'
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-100"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <Filter size={16} />
            <span>جدول تعطیلات و آمار</span>
          </button>

          <button
            onClick={() => setActiveTab('study_days')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all",
              activeTab === 'study_days'
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-100"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <BookOpen size={16} />
            <span>روزهای درسی ({dateAnalysis.studyDays})</span>
          </button>

          <button
            onClick={() => setActiveTab('recurring_programs')}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all",
              activeTab === 'recurring_programs'
                ? "bg-purple-600 text-white shadow-md shadow-purple-100"
                : "text-slate-600 hover:bg-slate-100"
            )}
          >
            <BookOpen size={16} />
            <span>برنامه‌های هفتگی ({periodWeeklyPrograms.length})</span>
          </button>
        </div>

        {/* Secondary controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowTypesModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors"
          >
            <Tag size={14} className="text-indigo-600" />
            <span>انواع تعطیلات ({holidayTypes.length})</span>
          </button>

          <button
            onClick={handleExportToExcel}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold rounded-xl border border-emerald-200 transition-colors"
            title="دانلود جدول کامل اکسل"
          >
            <FileSpreadsheet size={14} />
            <span className="hidden sm:inline">خروجی Excel</span>
          </button>
        </div>
      </div>

      {/* Overview Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-1">
          <span className="text-[10px] font-bold text-slate-400 block">کل روزهای دوره</span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-black text-slate-800">{dateAnalysis.totalDays}</span>
            <span className="text-[10px] text-slate-500 font-bold">روز</span>
          </div>
        </div>

        <div className="bg-indigo-50/80 p-4 rounded-2xl border border-indigo-200 shadow-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-indigo-900 block">مجموع روزهای تحصیلی</span>
            <span className="text-[9px] bg-indigo-200/80 text-indigo-900 px-1.5 py-0.5 rounded font-black">حضور</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-black text-indigo-800">{dateAnalysis.totalAcademicPresenceDays}</span>
            <span className="text-[10px] text-indigo-700 font-bold">روز تحصیلی</span>
          </div>
          <span className="text-[9px] text-indigo-600/90 font-medium block">
            ({dateAnalysis.totalDays} کل - {dateAnalysis.holidayDaysCount + dateAnalysis.weekendDays} تعطیلات)
          </span>
        </div>

        <div className="bg-emerald-50/70 p-4 rounded-2xl border border-emerald-200 shadow-xs space-y-1">
          <span className="text-[10px] font-bold text-emerald-800 block">روزهای درسی اصلی (کتاب)</span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-black text-emerald-700">{dateAnalysis.studyDays}</span>
            <span className="text-[10px] text-emerald-600 font-bold">روز کلاس</span>
          </div>
        </div>

        <div className="bg-violet-50/80 p-4 rounded-2xl border border-violet-200 shadow-xs space-y-2">
          <span className="text-[10px] font-bold text-violet-900 block">دوره‌های ویژه</span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-black text-violet-800">{dateAnalysis.specialAcademicDays}</span>
            <span className="text-[10px] text-violet-700 font-bold">روز حضور غیردرسی</span>
          </div>

          {/* Detailed breakdown of special periods and days count */}
          <div className="pt-2 border-t border-violet-200/60 space-y-1 text-[10px]">
            {periodSubPeriods.map(sp => {
              const daysCount = generateShamsiDateRange(sp.startDate, sp.endDate || sp.startDate).length;
              return (
                <div key={sp.id} className="flex items-center justify-between font-bold text-violet-950">
                  <span className="truncate max-w-[120px]" title={sp.title}>• {sp.title}</span>
                  <span className="bg-violet-200/80 px-1.5 py-0.5 rounded text-violet-900 font-black">{daysCount} روز</span>
                </div>
              );
            })}
            {dateAnalysis.thursdaySpecialCount > 0 && (
              <div className="flex items-center justify-between font-bold text-violet-950">
                <span className="truncate max-w-[120px]">• پنج‌شنبه‌های ویژه</span>
                <span className="bg-violet-200/80 px-1.5 py-0.5 rounded text-violet-900 font-black">{dateAnalysis.thursdaySpecialCount} روز</span>
              </div>
            )}
            {periodSubPeriods.length === 0 && dateAnalysis.thursdaySpecialCount === 0 && (
              <span className="text-violet-500 font-medium block text-[9px]">دوره ویژه‌ای ثبت نشده</span>
            )}
          </div>
        </div>

        <div className="bg-rose-50/70 p-4 rounded-2xl border border-rose-200 shadow-xs space-y-1">
          <span className="text-[10px] font-bold text-rose-800 block">روزهای تعطیل رسمی و مناسبتی</span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-black text-rose-700">{dateAnalysis.holidayDaysCount}</span>
            <span className="text-[10px] text-rose-600 font-bold">روز تعطیل</span>
          </div>
        </div>

        <div className="bg-amber-50/70 p-4 rounded-2xl border border-amber-200 shadow-xs space-y-1 col-span-2 sm:col-span-1">
          <span className="text-[10px] font-bold text-amber-800 block">تعطیلات آخر هفته</span>
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-black text-amber-700">{dateAnalysis.weekendDays}</span>
            <span className="text-[10px] text-amber-600 font-bold">روز</span>
          </div>
        </div>
      </div>

      {/* TAB 1: MONTHLY CALENDAR GRID VIEW */}
      {activeTab === 'calendar' && (
        <div className="space-y-4">
          {/* Calendar Controls & Month Switcher */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-700">ماه مورد نظر:</span>
              <div className="flex items-center gap-1">
                <button
                  disabled={selectedMonthIndex === 0}
                  onClick={() => setSelectedMonthIndex(prev => Math.max(0, prev - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-30 hover:bg-slate-100 transition-colors"
                >
                  <ChevronRight size={18} />
                </button>
                <select
                  value={selectedMonthIndex}
                  onChange={(e) => setSelectedMonthIndex(Number(e.target.value))}
                  className="bg-slate-50 font-black text-slate-800 text-xs py-1.5 px-3 rounded-xl border border-slate-200 focus:outline-none"
                >
                  {periodMonthsGrouped.map((m, idx) => (
                    <option key={m.key} value={idx}>
                      {m.title} ({m.days.length} روز)
                    </option>
                  ))}
                </select>
                <button
                  disabled={selectedMonthIndex === periodMonthsGrouped.length - 1}
                  onClick={() => setSelectedMonthIndex(prev => Math.min(periodMonthsGrouped.length - 1, prev + 1))}
                  className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-30 hover:bg-slate-100 transition-colors"
                >
                  <ChevronLeft size={18} />
                </button>
              </div>
            </div>

            {/* Quick Thursday / Friday Toggles */}
            {selectedPeriod && (
              <div className="flex items-center gap-4 flex-wrap bg-slate-50 p-2 rounded-xl border border-slate-200 text-xs">
                <label className={cn("flex items-center gap-2", isCalendarEditor ? "cursor-pointer" : "cursor-not-allowed opacity-80")}>
                  <input
                    type="checkbox"
                    disabled={!isCalendarEditor}
                    checked={selectedPeriod.includeThursdayAsStudyDay}
                    onChange={(e) => handleToggleThursday(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500"
                  />
                  <span className="font-bold text-slate-700">پنج‌شنبه‌ها روز درسی باشند</span>
                </label>

                <label className={cn("flex items-center gap-2", isCalendarEditor ? "cursor-pointer" : "cursor-not-allowed opacity-80")}>
                  <input
                    type="checkbox"
                    disabled={!isCalendarEditor}
                    checked={selectedPeriod.includeFridayAsStudyDay}
                    onChange={(e) => handleToggleFriday(e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded focus:ring-indigo-500"
                  />
                  <span className="font-bold text-slate-700">جمعه‌ها روز درسی باشند</span>
                </label>
              </div>
            )}

            {isCalendarEditor && (
              <button
                onClick={() => handleOpenAddHoliday()}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-all shadow-sm"
              >
                <Plus size={15} />
                <span>ثبت تعطیلی جدید</span>
              </button>
            )}
          </div>

          {/* Month Calendar Grid */}
          {periodMonthsGrouped[selectedMonthIndex] ? (
            <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                  <CalendarDays className="text-indigo-600" size={20} />
                  <span>تقویم {periodMonthsGrouped[selectedMonthIndex].title}</span>
                </h3>

                {/* Legend Badges */}
                <div className="flex items-center gap-3 flex-wrap text-[11px] font-bold">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-md bg-emerald-500"></span>
                    <span className="text-slate-600">روز درسی اصلی (کتاب)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-md bg-violet-600"></span>
                    <span className="text-slate-600">دوره ویژه تحصیلی (هفته پژوهش)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-md bg-rose-500"></span>
                    <span className="text-slate-600">تعطیلی مناسبتی / رسمی</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-md bg-slate-300"></span>
                    <span className="text-slate-600">آخر هفته</span>
                  </div>
                </div>
              </div>

              {/* Day Headers (شنبه تا جمعه) */}
              <div className="grid grid-cols-7 gap-2 text-center text-xs font-black text-slate-500 bg-slate-50 p-2 rounded-xl">
                {SHAMSI_WEEKDAY_NAMES.map((name, i) => (
                  <div key={name} className={cn(i === 6 ? "text-rose-600" : i === 5 ? "text-amber-600" : "")}>
                    {name}
                  </div>
                ))}
              </div>

              {/* Calendar Cells */}
              <div className="grid grid-cols-7 gap-2">
                {/* Offset empty slots for the first day of the month */}
                {(() => {
                  const firstDay = periodMonthsGrouped[selectedMonthIndex].days[0];
                  const offset = firstDay ? firstDay.dayOfWeek : 0;
                  return Array.from({ length: offset }).map((_, i) => (
                    <div key={`empty-${i}`} className="min-h-24 bg-slate-50/40 rounded-xl border border-dashed border-slate-100"></div>
                  ));
                })()}

                {periodMonthsGrouped[selectedMonthIndex].days.map(dayItem => {
                  const dayParts = parseShamsiDate(dayItem.dateStr);
                  const colorConfig = dayItem.holidayInfo?.type 
                    ? (COLOR_MAP[dayItem.holidayInfo.type.color] || COLOR_MAP.rose)
                    : null;
                  const subPeriodColor = dayItem.subPeriodInfo?.color ? (COLOR_MAP[dayItem.subPeriodInfo.color] || COLOR_MAP.violet) : COLOR_MAP.violet;

                  const isThuSpecial = dayItem.isThu && dayItem.thursdayMode === 'special_program' && !dayItem.isHoliday && !dayItem.isSubPeriod;
                  const isThuMain = dayItem.isThu && dayItem.thursdayMode === 'main_class' && !dayItem.isHoliday && !dayItem.isSubPeriod;

                  return (
                    <div
                      key={dayItem.dateStr}
                      onClick={() => {
                        if (isCalendarEditor) {
                          if (dayItem.holidayInfo) {
                            handleOpenEditHoliday(dayItem.holidayInfo.holiday);
                          } else if (dayItem.subPeriodInfo) {
                            handleOpenEditSubPeriod(dayItem.subPeriodInfo);
                          } else if (dayItem.isThu) {
                            handleOpenThursdayModal(dayItem.dateStr);
                          } else {
                            handleOpenAddHoliday(dayItem.dateStr);
                          }
                        } else {
                          setReadOnlyDayModal(dayItem);
                        }
                      }}
                      className={cn(
                        "min-h-24 p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between group relative overflow-hidden",
                        dayItem.isHoliday
                          ? `${colorConfig?.bg || 'bg-rose-50'} ${colorConfig?.border || 'border-rose-200'} hover:shadow-md`
                          : dayItem.isSubPeriod
                          ? `${subPeriodColor.bg} ${subPeriodColor.border} hover:shadow-md`
                          : isThuSpecial
                          ? "bg-amber-50/80 border-amber-300 hover:border-amber-400 hover:shadow-sm"
                          : isThuMain
                          ? "bg-emerald-50/70 border-emerald-300 hover:border-emerald-400 hover:shadow-sm"
                          : dayItem.isWeekend
                          ? "bg-slate-50 border-slate-200 text-slate-400 hover:border-slate-300"
                          : "bg-white border-slate-200 hover:border-emerald-400 hover:shadow-sm"
                      )}
                    >
                      {/* Day Number Header */}
                      <div className="flex items-center justify-between">
                        <span className={cn(
                          "w-6 h-6 rounded-lg text-xs font-black flex items-center justify-center",
                          dayItem.isHoliday
                            ? colorConfig?.badge || "bg-rose-600 text-white"
                            : dayItem.isSubPeriod
                            ? subPeriodColor.badge || "bg-violet-600 text-white"
                            : isThuSpecial
                            ? "bg-amber-600 text-white"
                            : isThuMain
                            ? "bg-emerald-600 text-white"
                            : dayItem.isWeekend
                            ? "bg-slate-200 text-slate-600"
                            : "bg-emerald-100 text-emerald-800"
                        )}>
                          {dayParts.day}
                        </span>

                        <span className="text-[9px] font-bold opacity-60">
                          {dayItem.dayName}
                        </span>
                      </div>

                      {/* Day Label / Holiday Badge / Sub-Period Badge / Thursday Status */}
                      <div className="mt-1">
                        {dayItem.isHoliday && dayItem.holidayInfo ? (
                          <div className="space-y-0.5">
                            <span className={cn("text-[10px] font-black line-clamp-2 block leading-tight", colorConfig?.text || "text-rose-800")}>
                              {dayItem.holidayInfo.holiday.title}
                            </span>
                            <span className="text-[9px] opacity-75 font-bold block">
                              ({dayItem.holidayInfo.holiday.typeName})
                            </span>
                          </div>
                        ) : dayItem.isSubPeriod && dayItem.subPeriodInfo ? (
                          <div className="space-y-0.5">
                            <span className={cn("text-[10px] font-black line-clamp-2 block leading-tight", subPeriodColor.text)}>
                              {dayItem.subPeriodInfo.title}
                            </span>
                            <span className="text-[8px] font-bold block opacity-80">
                              {dayItem.subPeriodInfo.isAcademicPresence ? 'حضور تحصیلی (غیردرسی)' : 'برنامه ویژه'}
                            </span>
                          </div>
                        ) : isThuSpecial ? (
                          <div className="space-y-0.5">
                            <span className="text-[10px] font-black text-amber-900 line-clamp-2 block leading-tight">
                              {dayItem.thursdayTitle || 'برنامه ویژه ۵شنبه'}
                            </span>
                            <span className="text-[8px] font-bold text-amber-700 block">
                              دروس غیرکتابی (حضور)
                            </span>
                          </div>
                        ) : isThuMain ? (
                          <div className="space-y-0.5">
                            <span className="text-[10px] font-black text-emerald-900 line-clamp-2 block leading-tight">
                              {dayItem.thursdayTitle || 'درس اصلی (کتاب)'}
                            </span>
                            <span className="text-[8px] font-bold text-emerald-700 block">
                              تدریس سرفصل‌ها
                            </span>
                          </div>
                        ) : dayItem.isWeekend ? (
                          <span className="text-[10px] font-bold text-slate-400">آخر هفته</span>
                        ) : (
                          <span className="text-[10px] font-bold text-emerald-600 flex items-center gap-1">
                            <Check size={11} />
                            روز درسی اصلی
                          </span>
                        )}
                      </div>

                      {/* Recurring / Weekly Program Badge */}
                      {dateWeeklyProgramMap.has(dayItem.dateStr) && (
                        <div className="mt-1 space-y-0.5">
                          {dateWeeklyProgramMap.get(dayItem.dateStr)!.map(wp => {
                            const isOff = (wp.customCancelledDates || []).includes(dayItem.dateStr) || dayItem.isHoliday;
                            return (
                              <div
                                key={wp.id}
                                className={cn(
                                  "text-[8px] font-bold px-1.5 py-0.5 rounded flex items-center justify-between gap-1",
                                  isOff
                                    ? "bg-slate-200 text-slate-600 line-through decoration-rose-500"
                                    : "bg-purple-100 text-purple-900 border border-purple-200"
                                )}
                              >
                                <span className="truncate">{wp.title}</span>
                                <span className="shrink-0 text-[7px]">{isOff ? 'لغو' : 'برنامه'}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Hover action indicator */}
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity text-[9px] text-slate-400 font-bold text-left pt-1">
                        {dayItem.isHoliday ? 'ویرایش تعطیلی' : dayItem.isSubPeriod ? 'ویرایش دوره ویژه' : dayItem.isThu ? 'تنظیم ۵شنبه' : '+ تعطیلی'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="p-8 bg-white rounded-2xl border border-slate-200 text-center text-slate-400 text-xs">
              ماهی برای این دوره تعریف نشده است.
            </div>
          )}
        </div>
      )}

      {/* TAB SUB_PERIODS: MANAGING SPECIAL ACADEMIC EVENTS / RESEARCH WEEKS */}
      {activeTab === 'sub_periods' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-6">
          <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                <Sparkles className="text-violet-600" size={20} />
                <span>دوره‌ها و هفته‌های ویژه بین سال تحصیلی</span>
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                تعریف برنامه‌هایی نظیر هفته پژوهش، کارگاه‌های مهارتی، اردوهای علمی یا امتحانات که جزء ایام حضور و فعالیت تحصیلی طلاب است.
              </p>
            </div>

            {isCalendarEditor ? (
              <button
                onClick={() => handleOpenAddSubPeriod()}
                className="flex items-center gap-1.5 px-4 py-2.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl shadow-md transition-all active:scale-95"
              >
                <Plus size={16} />
                <span>افزودن دوره ویژه جدید (هفته پژوهش...)</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold">
                <GraduationCap size={16} className="text-amber-600" />
                <span>فیلتر نمایش: دوره‌های عمومی + دوره‌های اختصاصی {userAssignedGrade || 'پایه شما'}</span>
              </div>
            )}
          </div>

          {/* Grade Filter Bar for Education Officer / Super Admin */}
          {isCalendarEditor && (
            <div className="flex items-center justify-between flex-wrap gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <Filter size={15} className="text-violet-600" />
                <span>فیلتر پایه‌های تحصیلی:</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'all', label: 'همه پایه‌ها' },
                  { id: 'public', label: 'دوره‌های عمومی' },
                  { id: 'پایه ۷', label: 'پایه ۷' },
                  { id: 'پایه ۸', label: 'پایه ۸' },
                  { id: 'پایه ۹', label: 'پایه ۹' },
                  { id: 'پایه ۱۰', label: 'پایه ۱۰' }
                ].map(gf => (
                  <button
                    key={gf.id}
                    onClick={() => setGradeViewFilter(gf.id)}
                    className={cn(
                      "px-3 py-1.5 rounded-xl text-xs font-bold transition-all",
                      gradeViewFilter === gf.id
                        ? "bg-violet-600 text-white shadow-xs"
                        : "bg-white text-slate-600 hover:bg-slate-200 border border-slate-200"
                    )}
                  >
                    {gf.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sub-periods List Grid */}
          {periodSubPeriods.length === 0 ? (
            <div className="p-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-3">
              <Sparkles size={36} className="mx-auto text-violet-300" />
              <p className="text-xs font-bold text-slate-600">هنوز هیچ دوره یا هفته ویژه‌ای برای این سال تحصیلی ثبت نشده است.</p>
              <p className="text-[11px] text-slate-400">می‌توانید برنامه‌هایی مانند هفته پژوهش، مسابقات قرآن و عترت یا کارگاه‌های مهارتی را ثبت کنید.</p>
              {isCalendarEditor && (
                <button
                  onClick={() => handleOpenAddSubPeriod()}
                  className="px-4 py-2 bg-violet-600 text-white text-xs font-bold rounded-xl hover:bg-violet-700 transition-colors"
                >
                  ایجاد اولین دوره ویژه
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {periodSubPeriods.map(sp => {
                const daysCount = generateShamsiDateRange(sp.startDate, sp.endDate || sp.startDate).length;
                const colorConfig = COLOR_MAP[sp.color || 'violet'] || COLOR_MAP.violet;
                const isItemPublic = sp.isPublic !== false && (!sp.targetGrades || sp.targetGrades.length === 0 || sp.targetGrades.includes('all') || sp.grade === 'عمومی');

                return (
                  <div key={sp.id} className={cn("p-5 rounded-2xl border shadow-xs space-y-4 flex flex-col justify-between transition-all hover:shadow-md", colorConfig.bg, colorConfig.border)}>
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap mb-1">
                            <span className={cn("px-2.5 py-0.5 rounded-md text-[10px] font-black border inline-block", colorConfig.bg, colorConfig.text, colorConfig.border)}>
                              برنامه تحصیلی ویژه
                            </span>
                            {isItemPublic ? (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                عمومی (تمامی پایه‌ها)
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-purple-900 border border-purple-200">
                                مخصوص: {sp.targetGrades && sp.targetGrades.length > 0 ? sp.targetGrades.join('، ') : (sp.grade || 'پایه‌های خاص')}
                              </span>
                            )}
                          </div>
                          <h4 className="text-sm font-black text-slate-900">{sp.title}</h4>
                        </div>

                        {isCalendarEditor && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => handleOpenEditSubPeriod(sp)}
                              className="p-1.5 text-slate-500 hover:text-violet-700 hover:bg-white rounded-lg transition-colors"
                              title="ویرایش دوره ویژه"
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              onClick={() => handleOpenDeleteSubPeriod(sp.id, sp.title)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-white rounded-lg transition-colors"
                              title="حذف دوره ویژه"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed">
                        {sp.description || 'توضیحات بیشتری ثبت نشده است.'}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-slate-200/80 space-y-2 text-xs">
                      <div className="flex items-center justify-between font-bold text-slate-700">
                        <span>بازه زمانی:</span>
                        <span className="text-slate-900 font-black">{sp.startDate} الی {sp.endDate || sp.startDate}</span>
                      </div>

                      <div className="flex items-center justify-between font-bold text-slate-700">
                        <span>مدت دوره:</span>
                        <span className="text-violet-800 font-black">{daysCount} روز تحصیلی</span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                        <span className={cn(
                          "px-2.5 py-1 rounded-lg text-[10px] font-bold border",
                          sp.isAcademicPresence ? "bg-emerald-100/90 text-emerald-800 border-emerald-200" : "bg-slate-100 text-slate-600 border-slate-200"
                        )}>
                          {sp.isAcademicPresence ? '✓ حضور تحصیلی طلاب محسوب می‌شود' : '✕ عدم محاسبه حضور تحصیلی'}
                        </span>

                        <span className={cn(
                          "px-2.5 py-1 rounded-lg text-[10px] font-bold border",
                          sp.isStandardClassDay ? "bg-sky-100 text-sky-800 border-sky-200" : "bg-purple-100 text-purple-800 border-purple-200"
                        )}>
                          {sp.isStandardClassDay ? 'تدریس سرفصل و کتاب اصلی' : 'غیردرسی (بدون تدریس کتاب اصلی)'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB THURSDAYS: MANAGING THURSDAY PROGRAM OVERRIDES & POLICIES */}
      {activeTab === 'thursdays' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-6">
          <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                <CalendarIcon className="text-amber-600" size={20} />
                <span>مدیریت برنامه و تنظیمات اختصاصی پنج‌شنبه‌ها</span>
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                تعیین بازه‌های زمانی مختلف دوره جهت برگزاری «درس اصلی»، «برنامه ویژه» یا «تعطیل» به همراه استثنائات تک‌روزه.
              </p>
            </div>

            {/* Quick Batch Policy Actions */}
            {isCalendarEditor ? (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-600">اقدام سریع:</span>
                <button
                  onClick={() => handleBatchSetThursdays('special_program')}
                  className="px-3 py-1.5 bg-amber-100 text-amber-900 hover:bg-amber-200 text-xs font-bold rounded-xl border border-amber-300 transition-colors"
                >
                  🟪 همه برنامه ویژه
                </button>
                <button
                  onClick={() => handleBatchSetThursdays('main_class')}
                  className="px-3 py-1.5 bg-emerald-100 text-emerald-900 hover:bg-emerald-200 text-xs font-bold rounded-xl border border-emerald-300 transition-colors"
                >
                  📘 همه درس اصلی
                </button>
                <button
                  onClick={() => handleBatchSetThursdays('off')}
                  className="px-3 py-1.5 bg-slate-100 text-slate-800 hover:bg-slate-200 text-xs font-bold rounded-xl border border-slate-300 transition-colors"
                >
                  ⚪ همه تعطیل
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold">
                <Eye size={15} />
                <span>مشاهده برنامه پنج‌شنبه‌ها</span>
              </div>
            )}
          </div>

          {/* Thursday Range-Based Rules Section */}
          <div className="bg-gradient-to-r from-amber-50/80 via-orange-50/50 to-amber-50/80 rounded-2xl p-4 sm:p-5 border border-amber-200/80 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3 border-b border-amber-200/60 pb-3">
              <div className="space-y-0.5">
                <h4 className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                  <Sparkles size={16} className="text-amber-600" />
                  <span>تنظیمات و قوانین بازه‌ای پنج‌شنبه‌ها در دوره فعال</span>
                </h4>
                <p className="text-[11px] text-amber-800/80 font-medium leading-relaxed">
                  تعیین وضعیت پنج‌شنبه‌ها (برنامه ویژه، درس اصلی، یا تعطیل) در بازه‌های زمانی مختلف نیم‌سال.
                </p>
              </div>

              {isCalendarEditor && (
                <button
                  type="button"
                  onClick={() => {
                    if (showInlineThursdayForm) {
                      setShowInlineThursdayForm(false);
                    } else {
                      handleOpenAddThursdayRange();
                    }
                  }}
                  className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>{showInlineThursdayForm ? 'بستن فرم' : 'افزودن بازه جدید برای پنج‌شنبه‌ها'}</span>
                </button>
              )}
            </div>

            {/* INLINE FORM FOR THURSDAY RANGE RULE */}
            {showInlineThursdayForm && (
              <form onSubmit={handleSaveThursdayRange} className="bg-white rounded-2xl p-4 sm:p-5 border-2 border-amber-400 shadow-md space-y-4 text-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <span className="font-black text-slate-800 text-xs flex items-center gap-1.5">
                    <Sparkles size={15} className="text-amber-600" />
                    <span>{editingThursdayRange ? 'ویرایش قانون بازه‌ای پنج‌شنبه‌ها' : 'ثبت قانون بازه‌ای جدید برای پنج‌شنبه‌ها'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowInlineThursdayForm(false)}
                    className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition-colors"
                  >
                    <XCircle size={18} />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-1">
                    <label className="block font-bold text-slate-700 mb-1">عنوان بازه (اختیاری)</label>
                    <input
                      type="text"
                      value={thursdayRangeForm.title}
                      onChange={(e) => setThursdayRangeForm({ ...thursdayRangeForm, title: e.target.value })}
                      placeholder="مثلا: پنج‌شنبه‌های نیم‌سال اول"
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div>
                    <ShamsiDatePicker
                      label="از تاریخ (شمسی) *"
                      required
                      value={thursdayRangeForm.startDate}
                      onChange={(d) => setThursdayRangeForm({ ...thursdayRangeForm, startDate: d })}
                    />
                  </div>

                  <div>
                    <ShamsiDatePicker
                      label="تا تاریخ (شمسی) *"
                      required
                      value={thursdayRangeForm.endDate}
                      onChange={(d) => setThursdayRangeForm({ ...thursdayRangeForm, endDate: d })}
                    />
                  </div>
                </div>

                <div className="space-y-2 bg-amber-50/80 p-3.5 rounded-xl border border-amber-200/90">
                  <span className="font-bold text-amber-950 block text-xs mb-1">وضعیت پنج‌شنبه‌ها در این بازه زمانی *</span>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className={cn(
                      "flex items-start gap-2 cursor-pointer p-2.5 rounded-xl border transition-all text-xs",
                      thursdayRangeForm.mode === 'special_program' ? "bg-amber-100/90 border-amber-400 text-amber-950 font-bold" : "bg-white border-slate-200 text-slate-700 hover:bg-amber-50"
                    )}>
                      <input
                        type="radio"
                        name="inlineRangeThuMode"
                        value="special_program"
                        checked={thursdayRangeForm.mode === 'special_program'}
                        onChange={() => setThursdayRangeForm({ ...thursdayRangeForm, mode: 'special_program' })}
                        className="w-4 h-4 text-amber-600 focus:ring-amber-500 mt-0.5"
                      />
                      <div>
                        <span className="font-bold block">🟪 برنامه ویژه</span>
                        <span className="text-[10px] opacity-80">غیر درسی (حضور تحصیلی دارد)</span>
                      </div>
                    </label>

                    <label className={cn(
                      "flex items-start gap-2 cursor-pointer p-2.5 rounded-xl border transition-all text-xs",
                      thursdayRangeForm.mode === 'main_class' ? "bg-emerald-100/90 border-emerald-400 text-emerald-950 font-bold" : "bg-white border-slate-200 text-slate-700 hover:bg-emerald-50"
                    )}>
                      <input
                        type="radio"
                        name="inlineRangeThuMode"
                        value="main_class"
                        checked={thursdayRangeForm.mode === 'main_class'}
                        onChange={() => setThursdayRangeForm({ ...thursdayRangeForm, mode: 'main_class' })}
                        className="w-4 h-4 text-emerald-600 focus:ring-emerald-500 mt-0.5"
                      />
                      <div>
                        <span className="font-bold block">📘 برنامه درسی اصلی</span>
                        <span className="text-[10px] opacity-80">تدریس کتب درسی</span>
                      </div>
                    </label>

                    <label className={cn(
                      "flex items-start gap-2 cursor-pointer p-2.5 rounded-xl border transition-all text-xs",
                      thursdayRangeForm.mode === 'off' ? "bg-slate-200 border-slate-400 text-slate-900 font-bold" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                    )}>
                      <input
                        type="radio"
                        name="inlineRangeThuMode"
                        value="off"
                        checked={thursdayRangeForm.mode === 'off'}
                        onChange={() => setThursdayRangeForm({ ...thursdayRangeForm, mode: 'off' })}
                        className="w-4 h-4 text-slate-600 focus:ring-slate-500 mt-0.5"
                      />
                      <div>
                        <span className="font-bold block">⚪ تعطیل کامل</span>
                        <span className="text-[10px] opacity-80">آخر هفته تعطیل</span>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowInlineThursdayForm(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl shadow-xs cursor-pointer"
                  >
                    تایید و ثبت قانون پنج‌شنبه‌ها
                  </button>
                </div>
              </form>
            )}

            {/* Active Thursday Ranges Cards */}
            {(selectedPeriod?.thursdayRanges || []).length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                {(selectedPeriod?.thursdayRanges || []).map(r => (
                  <div key={r.id} className="p-3 bg-white rounded-xl border border-amber-200/90 flex items-center justify-between gap-3 shadow-2xs">
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-800">{r.title || 'قانون بازه‌ای پنج‌شنبه‌ها'}</span>
                        {r.mode === 'main_class' ? (
                          <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold rounded-md text-[10px]">📘 درس اصلی</span>
                        ) : r.mode === 'special_program' ? (
                          <span className="px-2 py-0.5 bg-amber-100 text-amber-800 font-bold rounded-md text-[10px]">🟪 برنامه ویژه</span>
                        ) : (
                          <span className="px-2 py-0.5 bg-slate-100 text-slate-700 font-bold rounded-md text-[10px]">⚪ تعطیل</span>
                        )}
                      </div>
                      <div className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                        <span>از {r.startDate} تا {r.endDate}</span>
                      </div>
                    </div>

                    {isCalendarEditor && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => handleOpenEditThursdayRange(r)}
                          className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors"
                          title="ویرایش این بازه"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={() => handleDeleteThursdayRange(r.id)}
                          className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          title="حذف این بازه"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3.5 bg-white/80 rounded-xl border border-dashed border-amber-300 text-center text-xs text-amber-900/70 font-medium">
                هنوز قانون بازه‌ای برای پنج‌شنبه‌ها تعریف نشده است. (در حال حاضر رویه پیش‌فرض «{selectedPeriod?.defaultThursdayMode === 'main_class' ? 'درس اصلی' : selectedPeriod?.defaultThursdayMode === 'special_program' ? 'برنامه ویژه' : 'تعطیل'}» اعمال می‌شود)
              </div>
            )}
          </div>

          {/* Thursday Stats Breakdown */}
          {(() => {
            const thuList = dateAnalysis.dayDetailsList.filter(d => d.isThu);
            const totalThu = thuList.length;
            const specialThu = thuList.filter(d => d.thursdayMode === 'special_program' && !d.isHoliday && !d.isSubPeriod).length;
            const mainThu = thuList.filter(d => d.thursdayMode === 'main_class' && !d.isHoliday && !d.isSubPeriod).length;
            const holidayThu = thuList.filter(d => d.isHoliday).length;
            const subPeriodThu = thuList.filter(d => d.isSubPeriod && !d.isHoliday).length;
            const offThu = thuList.filter(d => d.thursdayMode === 'off' && !d.isHoliday && !d.isSubPeriod).length;

            return (
              <div className="space-y-6">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 block">کل پنج‌شنبه‌های دوره</span>
                    <span className="text-lg font-black text-slate-800">{totalThu} پنج‌شنبه</span>
                  </div>

                  <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 space-y-1">
                    <span className="text-[10px] font-bold text-amber-800 block">برنامه ویژه هفتگی (غیرکتابی)</span>
                    <span className="text-lg font-black text-amber-900">{specialThu} روز</span>
                  </div>

                  <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 space-y-1">
                    <span className="text-[10px] font-bold text-emerald-800 block">درس اصلی کامل (کتاب)</span>
                    <span className="text-lg font-black text-emerald-900">{mainThu} روز</span>
                  </div>

                  <div className="p-3.5 bg-rose-50 rounded-2xl border border-rose-200 space-y-1">
                    <span className="text-[10px] font-bold text-rose-800 block">تعطیلات مناسبتی / رسمی</span>
                    <span className="text-lg font-black text-rose-900">{holidayThu} روز</span>
                  </div>

                  <div className="p-3.5 bg-purple-50 rounded-2xl border border-purple-200 space-y-1">
                    <span className="text-[10px] font-bold text-purple-800 block">تعطیل یا در دوره ویژه</span>
                    <span className="text-lg font-black text-purple-900">{subPeriodThu + offThu} روز</span>
                  </div>
                </div>

                {/* Table of Thursdays */}
                <div className="overflow-x-auto max-h-[550px] overflow-y-auto">
                  <table className="w-full text-right border-collapse">
                    <thead className="sticky top-0 bg-slate-900 text-white text-xs font-black z-10">
                      <tr>
                        <th className="p-3">ردیف</th>
                        <th className="p-3">تاریخ شمسی</th>
                        <th className="p-3">ماه تحصیلی</th>
                        <th className="p-3">وضعیت پنج‌شنبه</th>
                        <th className="p-3">عنوان / توضیحات برنامه</th>
                        {isCalendarEditor && <th className="p-3 text-center">تغییر وضعیت و ویرایش</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {thuList.map((d, index) => {
                        const dateParts = parseShamsiDate(d.dateStr);
                        const isOverride = !!selectedPeriod?.thursdayOverrides?.[d.dateStr];

                        return (
                          <tr key={d.dateStr} className="hover:bg-slate-50 transition-colors">
                            <td className="p-3 font-bold text-slate-400">{index + 1}</td>
                            <td className="p-3 font-bold text-slate-800">{d.dateStr}</td>
                            <td className="p-3 text-slate-600">{getShamsiMonthName(dateParts.month)} {dateParts.year}</td>
                            <td className="p-3">
                              <div className="space-y-1">
                                {d.isHoliday ? (
                                  <span className="px-2.5 py-1 bg-rose-100 text-rose-800 font-bold rounded-lg border border-rose-200 inline-block">
                                    🔴 تعطیل ({d.holidayInfo?.holiday.title})
                                  </span>
                                ) : d.isSubPeriod ? (
                                  <span className="px-2.5 py-1 bg-purple-100 text-purple-800 font-bold rounded-lg border border-purple-200 inline-block">
                                    🟣 دوره ویژه: {d.subPeriodInfo?.title}
                                  </span>
                                ) : d.thursdayMode === 'special_program' ? (
                                  <span className="px-2.5 py-1 bg-amber-100 text-amber-900 font-bold rounded-lg border border-amber-300 inline-block">
                                    🟪 برنامه ویژه (دروس غیرکتابی)
                                  </span>
                                ) : d.thursdayMode === 'main_class' ? (
                                  <span className="px-2.5 py-1 bg-emerald-100 text-emerald-900 font-bold rounded-lg border border-emerald-300 inline-block">
                                    📘 درس اصلی (تدریس کتاب)
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 bg-slate-100 text-slate-700 font-bold rounded-lg border border-slate-300 inline-block">
                                    ⚪ تعطیل هفته
                                  </span>
                                )}
                                {isOverride && (
                                  <span className="mr-2 text-[9px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded-full font-bold">
                                    سفارشی تک‌روزه
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3 text-slate-700 font-medium">
                              {d.thursdayTitle?.includes('قانون بازه‌ای') ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-bold text-xs">
                                  <Sparkles size={13} className="text-amber-600 shrink-0" />
                                  <span>{d.thursdayTitle}</span>
                                </span>
                              ) : d.thursdayTitle?.includes('استثنای تک‌روزه') ? (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-900 border border-indigo-200 font-bold text-xs">
                                  <span>✏️ {d.thursdayTitle}</span>
                                </span>
                              ) : (
                                <span className="text-slate-600 text-xs">{d.thursdayTitle || 'رویه عمومی سال تحصیلی'}</span>
                              )}
                            </td>
                            {isCalendarEditor && (
                              <td className="p-3">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    onClick={() => handleSetThursdayOverride(d.dateStr, 'special_program', 'برنامه ویژه')}
                                    className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[10px] font-bold rounded-md border border-amber-200"
                                    title="تنظیم به برنامه ویژه"
                                  >
                                    برنامه ویژه
                                  </button>
                                  <button
                                    onClick={() => handleSetThursdayOverride(d.dateStr, 'main_class', 'درس اصلی')}
                                    className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-md border border-emerald-200"
                                    title="تنظیم به درس اصلی"
                                  >
                                    درس اصلی
                                  </button>
                                  <button
                                    onClick={() => handleSetThursdayOverride(d.dateStr, 'off')}
                                    className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold rounded-md border border-slate-200"
                                    title="تنظیم به تعطیل"
                                  >
                                    تعطیل
                                  </button>
                                  <button
                                    onClick={() => handleOpenThursdayModal(d.dateStr)}
                                    className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md"
                                    title="جزئیات و عنوان اختصاصی"
                                  >
                                    <Edit3 size={14} />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 2: REGISTER & MANAGE HOLIDAYS LIST */}
      {activeTab === 'holidays_list' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-black text-slate-800">لیست تمامی تعطیلات ثبت‌شده دوره</h3>
              <p className="text-xs text-slate-400">ثبت تعطیلات مناسبتی، تبلیغی، رسمی و حوزوی مربوط به دوره انتخاب‌شده</p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowPdfPreviewModal(true)}
                className="flex items-center gap-1.5 px-3.5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all"
              >
                <FileText size={16} />
                <span>خروجی PDF جدول تعطیلات</span>
              </button>

              {isCalendarEditor && (
                <button
                  onClick={() => handleOpenAddHoliday()}
                  className="flex items-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-sm transition-all"
                >
                  <Plus size={16} />
                  <span>افزودن تعطیلی جدید</span>
                </button>
              )}
            </div>
          </div>

          {periodHolidays.length === 0 ? (
            <div className="p-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-3">
              <CalendarIcon size={36} className="mx-auto text-slate-300" />
              <p className="text-xs font-bold text-slate-500">هیچ تعطیلی خاصی برای این دوره ثبت نشده است.</p>
              {isCalendarEditor && (
                <button
                  onClick={() => handleOpenAddHoliday()}
                  className="px-4 py-2 bg-indigo-600 text-white text-xs font-bold rounded-xl hover:bg-indigo-700 transition-colors"
                >
                  ثبت اولین تعطیلی
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs font-black">
                    <th className="p-3">ردیف</th>
                    <th className="p-3">عنوان تعطیلی</th>
                    <th className="p-3">نوع تعطیلی</th>
                    <th className="p-3">تاریخ شروع</th>
                    <th className="p-3">تاریخ پایان</th>
                    <th className="p-3">مدت (روز)</th>
                    <th className="p-3">توضیحات</th>
                    {isCalendarEditor && <th className="p-3 text-left">عملیات</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {periodHolidays.map((h, idx) => {
                    const daysCount = generateShamsiDateRange(h.startDate, h.endDate || h.startDate).length;
                    const typeObj = holidayTypes.find(t => t.id === h.typeId || t.name === h.typeName);
                    const colorConfig = typeObj ? (COLOR_MAP[typeObj.color] || COLOR_MAP.rose) : COLOR_MAP.rose;

                    return (
                      <tr key={h.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="p-3 font-bold text-slate-400">{idx + 1}</td>
                        <td className="p-3 font-bold text-slate-800">{h.title}</td>
                        <td className="p-3">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className={cn("px-2.5 py-1 rounded-lg text-[10px] font-bold border inline-block", colorConfig.bg, colorConfig.text, colorConfig.border)}>
                              {h.typeName}
                            </span>
                            {h.isPaidHoliday && (
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200 inline-block">
                                با حق‌الزحمه
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 font-bold text-slate-700">{h.startDate} ({getShamsiDayOfWeekName(h.startDate)})</td>
                        <td className="p-3 font-bold text-slate-700">{h.endDate || h.startDate} ({getShamsiDayOfWeekName(h.endDate || h.startDate)})</td>
                        <td className="p-3 font-black text-indigo-700">{daysCount} روز</td>
                        <td className="p-3 text-slate-500 max-w-xs truncate">{h.description || '---'}</td>
                        {isCalendarEditor && (
                          <td className="p-3 text-left">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => handleOpenEditHoliday(h)}
                                className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                                title="ویرایش"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                onClick={() => handleDeleteHoliday(h.id)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                title="حذف"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: HOLIDAYS BREAKDOWN & GROUPED TABLES */}
      {activeTab === 'stats_tables' && (
        <div className="space-y-6">
          {/* Category Breakdown Stat Cards */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                <Tag className="text-indigo-600" size={18} />
                <span>تعداد روزهای تعطیلی تفکیک‌شده بر اساس نوع تعطیلی</span>
              </h3>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {holidayTypes.map(type => {
                const count = dateAnalysis.typeBreakdown[type.name] || 0;
                const colorConfig = COLOR_MAP[type.color] || COLOR_MAP.indigo;

                return (
                  <div key={type.id} className={cn("p-3.5 rounded-2xl border space-y-1.5", colorConfig.bg, colorConfig.border)}>
                    <span className={cn("text-[11px] font-bold block truncate", colorConfig.text)}>
                      {type.name}
                    </span>
                    <div className="flex items-baseline gap-1">
                      <span className={cn("text-xl font-black", colorConfig.text)}>{count}</span>
                      <span className="text-[10px] opacity-75 font-bold">روز</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Grouped / Filterable Holidays Table */}
          <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-black text-slate-800">جدول تعطیلات به تفکیک نوع</h3>
                <p className="text-xs text-slate-400">مشاهده همزمان همه تعطیلات یا فیلتر کردن بر اساس نوع مشخص (مناسبتی، تبلیغی و...)</p>
              </div>

              {/* Filter Pills & PDF Button */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => setShowPdfPreviewModal(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition-all shadow-xs shrink-0"
                >
                  <FileText size={15} />
                  <span>دانلود PDF تعطیلات</span>
                </button>

                <button
                  onClick={() => setSelectedCategoryFilter('all')}
                  className={cn(
                    "px-3 py-1.5 rounded-xl text-xs font-bold transition-all",
                    selectedCategoryFilter === 'all'
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  )}
                >
                  همه تعطیلات ({periodHolidays.length})
                </button>

                {holidayTypes.map(type => {
                  const filteredCount = periodHolidays.filter(h => h.typeId === type.id || h.typeName === type.name).length;
                  return (
                    <button
                      key={type.id}
                      onClick={() => setSelectedCategoryFilter(type.id)}
                      className={cn(
                        "px-3 py-1.5 rounded-xl text-xs font-bold transition-all border",
                        selectedCategoryFilter === type.id
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      )}
                    >
                      {type.name} ({filteredCount})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Filtered Table */}
            {(() => {
              const displayHolidays = selectedCategoryFilter === 'all'
                ? periodHolidays
                : periodHolidays.filter(h => h.typeId === selectedCategoryFilter || h.typeName === holidayTypes.find(t => t.id === selectedCategoryFilter)?.name);

              if (displayHolidays.length === 0) {
                return (
                  <div className="p-8 text-center text-slate-400 text-xs font-bold">
                    هیچ تعطیلی با نوع انتخابی یافت نشد.
                  </div>
                );
              }

              return (
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-xs font-black">
                        <th className="p-3">ردیف</th>
                        <th className="p-3">عنوان تعطیلی</th>
                        <th className="p-3">نوع تعطیلی</th>
                        <th className="p-3">تاریخ شروع</th>
                        <th className="p-3">تاریخ پایان</th>
                        <th className="p-3">روزهای هفته</th>
                        <th className="p-3">تعداد روز</th>
                        <th className="p-3">توضیحات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {displayHolidays.map((h, i) => {
                        const days = generateShamsiDateRange(h.startDate, h.endDate || h.startDate).length;
                        const typeObj = holidayTypes.find(t => t.id === h.typeId || t.name === h.typeName);
                        const colorConfig = typeObj ? (COLOR_MAP[typeObj.color] || COLOR_MAP.indigo) : COLOR_MAP.indigo;

                        return (
                          <tr key={h.id} className="hover:bg-slate-50/60 transition-colors">
                            <td className="p-3 font-bold text-slate-400">{i + 1}</td>
                            <td className="p-3 font-bold text-slate-800">{h.title}</td>
                            <td className="p-3">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className={cn("px-2.5 py-1 rounded-lg text-[10px] font-bold border inline-block", colorConfig.bg, colorConfig.text, colorConfig.border)}>
                                  {h.typeName}
                                </span>
                                {h.isPaidHoliday && (
                                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200 inline-block">
                                    با حق‌الزحمه
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="p-3 font-bold text-slate-700">{h.startDate}</td>
                            <td className="p-3 font-bold text-slate-700">{h.endDate || h.startDate}</td>
                            <td className="p-3 text-slate-600">
                              {getShamsiDayOfWeekName(h.startDate)} تا {getShamsiDayOfWeekName(h.endDate || h.startDate)}
                            </td>
                            <td className="p-3 font-black text-indigo-700">{days} روز</td>
                            <td className="p-3 text-slate-500 max-w-xs truncate">{h.description || '---'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 4: FULL STUDY DAYS SCHEDULE TABLE */}
      {activeTab === 'study_days' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-black text-slate-800">لیست و جدول تمامی روزهای درسی دوره</h3>
              <p className="text-xs text-slate-400">
                مجموع {dateAnalysis.studyDays} روز درسی (بدون احتساب تعطیلات و آخر هفته‌ها)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleExportToExcel}
                className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
              >
                <FileSpreadsheet size={15} />
                <span>دانلود اکسل روزهای درسی</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-right border-collapse">
              <thead className="sticky top-0 bg-slate-900 text-white text-xs font-black z-10">
                <tr>
                  <th className="p-3">شماره روز درسی</th>
                  <th className="p-3">تاریخ شمسی</th>
                  <th className="p-3">روز هفته</th>
                  <th className="p-3">ماه تحصیلی</th>
                  <th className="p-3">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {(() => {
                  let studyCounter = 0;
                  return dateAnalysis.dayDetailsList.map(item => {
                    if (!item.isStudyDay) return null;
                    studyCounter++;
                    const dateParts = parseShamsiDate(item.dateStr);

                    return (
                      <tr key={item.dateStr} className="hover:bg-emerald-50/40 transition-colors">
                        <td className="p-3 font-black text-emerald-700">روز {studyCounter}</td>
                        <td className="p-3 font-bold text-slate-800">{item.dateStr}</td>
                        <td className="p-3 font-bold text-slate-700">{item.dayName}</td>
                        <td className="p-3 text-slate-600">{getShamsiMonthName(dateParts.month)} {dateParts.year}</td>
                        <td className="p-3">
                          <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full border border-emerald-200">
                            روز درسی فعال
                          </span>
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --- TAB VIEW: RECURRING / WEEKLY PROGRAMS --- */}
      {activeTab === 'recurring_programs' && (
        <div className="space-y-6">
          {/* Header & Description */}
          <div className="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 rounded-3xl p-6 text-white shadow-lg relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-2 relative z-10">
              <div className="flex items-center gap-2 text-purple-300 text-xs font-bold">
                <BookOpen size={18} />
                <span>برنامه‌های هفتگی و کارگاه‌های مهارتی</span>
              </div>
              <h2 className="text-xl font-black">مدیریت و آمار برنامه‌های تکرارشونده هفتگی</h2>
              <p className="text-xs text-purple-200/80 max-w-2xl leading-relaxed">
                برنامه‌های آموزشی، مهارتی، کارگاهی یا جلسات علمی که به صورت دوره‌ای یا در تاریخ‌های خاص برگزار می‌شوند. وجود این برنامه‌ها هیچ کسر یا خللی در آمار روزهای درسی کتاب‌های اصلی ایجاد نمی‌کند.
              </p>
            </div>

            {isCalendarEditor ? (
              <button
                onClick={handleOpenNewWeeklyProgram}
                className="flex items-center gap-2 px-5 py-3 bg-purple-500 hover:bg-purple-600 text-white text-xs font-bold rounded-2xl shadow-lg transition-all active:scale-95 shrink-0 self-start md:self-center"
              >
                <Plus size={16} />
                <span>افزودن برنامه هفتگی جدید</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-purple-800/60 border border-purple-400/40 rounded-2xl text-xs font-bold text-purple-100 shrink-0 self-start md:self-center">
                <GraduationCap size={16} className="text-purple-300" />
                <span>فیلتر نمایش: برنامه‌های عمومی + اختصاصی {userAssignedGrade || 'پایه شما'}</span>
              </div>
            )}
          </div>

          {/* Grade Filter Bar for Education Officer / Super Admin */}
          {isCalendarEditor && (
            <div className="flex items-center justify-between flex-wrap gap-3 bg-white p-4 rounded-2xl border border-slate-200">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <Filter size={15} className="text-purple-600" />
                <span>فیلتر پایه‌های تحصیلی برنامه‌ها:</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { id: 'all', label: 'همه پایه‌ها' },
                  { id: 'public', label: 'برنامه‌های عمومی' },
                  { id: 'پایه ۷', label: 'پایه ۷' },
                  { id: 'پایه ۸', label: 'پایه ۸' },
                  { id: 'پایه ۹', label: 'پایه ۹' },
                  { id: 'پایه ۱۰', label: 'پایه ۱۰' }
                ].map(gf => (
                  <button
                    key={gf.id}
                    onClick={() => setGradeViewFilter(gf.id)}
                    className={cn(
                      "px-3 py-1.5 rounded-xl text-xs font-bold transition-all",
                      gradeViewFilter === gf.id
                        ? "bg-purple-600 text-white shadow-xs"
                        : "bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200"
                    )}
                  >
                    {gf.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Aggregated KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-slate-500 block">برنامه‌های تعریف‌شده</span>
              <span className="text-xl font-black text-purple-700">{aggregateWeeklyProgramsStats.totalPrograms} عنوان</span>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs space-y-1">
              <span className="text-[11px] font-bold text-slate-500 block">کل جلسات بالقوه</span>
              <span className="text-xl font-black text-slate-800">{aggregateWeeklyProgramsStats.totalPotential} جلسه</span>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-emerald-200 shadow-2xs space-y-1 bg-emerald-50/30">
              <span className="text-[11px] font-bold text-emerald-700 block">جلسات برگزارشده</span>
              <span className="text-xl font-black text-emerald-700">{aggregateWeeklyProgramsStats.totalHeld} جلسه</span>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-rose-200 shadow-2xs space-y-1 bg-rose-50/30">
              <span className="text-[11px] font-bold text-rose-700 block">جلسات تعطیل‌شده</span>
              <span className="text-xl font-black text-rose-700">{aggregateWeeklyProgramsStats.totalCancelled} جلسه</span>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-indigo-200 shadow-2xs space-y-1 bg-indigo-50/30 col-span-2 sm:col-span-1">
              <span className="text-[11px] font-bold text-indigo-700 block">نرخ برگزاری</span>
              <span className="text-xl font-black text-indigo-700">٪{aggregateWeeklyProgramsStats.avgHeldRate}</span>
            </div>
          </div>

          {/* Programs List Cards */}
          {periodWeeklyPrograms.length === 0 ? (
            <div className="p-10 bg-white rounded-3xl border border-dashed border-slate-300 text-center space-y-3">
              <BookOpen size={40} className="mx-auto text-slate-300" />
              <h3 className="text-sm font-bold text-slate-700">هنوز هیچ برنامه هفتگی برای این دوره ثبت نشده است.</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                می‌توانید کارگاه‌های پژوهشی، نشست‌های علمی یا برنامه‌های هفتگی مانند «دوشنبه‌های پژوهشی» را ثبت کنید تا آمار دقیق جلسات برگزارشده و تعطیل‌شده آن محاسبه گردد.
              </p>
              {isCalendarEditor && (
                <button
                  onClick={handleOpenNewWeeklyProgram}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors"
                >
                  + ثبت اولین برنامه هفتگی
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {periodWeeklyPrograms.map(wp => {
                const stats = getWeeklyProgramStats(wp);
                const isSelected = selectedProgramForDetails?.id === wp.id;
                const isItemPublic = wp.isPublic !== false && (!wp.targetGrades || wp.targetGrades.length === 0 || wp.targetGrades.includes('all') || wp.grade === 'عمومی');

                return (
                  <div
                    key={wp.id}
                    className={cn(
                      "bg-white rounded-3xl p-5 border transition-all space-y-4 shadow-2xs",
                      isSelected ? "border-purple-500 ring-2 ring-purple-100" : "border-slate-200 hover:border-purple-300"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-1 bg-purple-100 text-purple-800 text-[11px] font-black rounded-lg border border-purple-200">
                            {wp.dayOfWeek}ها
                          </span>
                          {isItemPublic ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                              عمومی (تمامی پایه‌ها)
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-100 text-purple-900 border border-purple-200">
                              مخصوص: {wp.targetGrades && wp.targetGrades.length > 0 ? wp.targetGrades.join('، ') : (wp.grade || 'پایه‌های خاص')}
                            </span>
                          )}
                          <h3 className="text-base font-black text-slate-800">{wp.title}</h3>
                        </div>
                        {wp.description && (
                          <p className="text-xs text-slate-500 line-clamp-2">{wp.description}</p>
                        )}
                      </div>

                      {isCalendarEditor && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleOpenEditWeeklyProgram(wp)}
                            className="p-2 hover:bg-slate-100 text-slate-600 rounded-xl transition-colors"
                            title="ویرایش"
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            onClick={() => handleOpenDeleteWeeklyProgram(wp.id, wp.title)}
                            className="p-2 hover:bg-rose-50 text-rose-600 rounded-xl transition-colors"
                            title="حذف"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Program Metadata info */}
                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 p-3 rounded-2xl border border-slate-100">
                      <div>
                        <span className="text-[10px] text-slate-400 font-bold block">بازه زمانی:</span>
                        <span className="font-bold text-slate-700">{wp.startDate} الی {wp.endDate}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 font-bold block">زمان / مدرس / مکان:</span>
                        <span className="font-bold text-slate-700">{wp.time || '---'} {wp.locationOrTeacher ? `(${wp.locationOrTeacher})` : ''}</span>
                      </div>
                    </div>

                    {/* Quick Stats Progress Bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span className="text-slate-600">آمار حضور و برگزاری:</span>
                        <span className="text-purple-700 font-black">
                          {stats.heldSessionsCount} از {stats.totalPotentialSessions} جلسه برگزارشده (٪{stats.heldRate})
                        </span>
                      </div>
                      <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden flex">
                        <div
                          style={{ width: `${stats.heldRate}%` }}
                          className="bg-emerald-500 h-full rounded-full transition-all"
                        />
                        <div
                          style={{ width: `${100 - stats.heldRate}%` }}
                          className="bg-rose-300 h-full transition-all"
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-400 font-bold pt-0.5">
                        <span className="text-emerald-600">برگزارشده: {stats.heldSessionsCount} جلسه</span>
                        <span className="text-rose-500">تعطیل/لغو شده: {stats.cancelledSessionsCount} جلسه</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                      <button
                        onClick={() => setSelectedProgramForDetails(isSelected ? null : wp)}
                        className={cn(
                          "px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5",
                          isSelected
                            ? "bg-purple-600 text-white shadow-xs"
                            : "bg-purple-50 text-purple-700 hover:bg-purple-100"
                        )}
                      >
                        <Filter size={14} />
                        <span>{isSelected ? 'بستن ریز جلسات' : 'مشاهده آمار و تقویم ریز جلسات'}</span>
                      </button>

                      <span className="text-[10px] text-slate-400 font-bold">
                        {wp.customCancelledDates?.length || 0} لغو سفارشی
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Detailed Session Breakdown Table for Selected Program */}
          {selectedProgramForDetails && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white rounded-3xl border border-purple-200 shadow-lg p-6 space-y-4"
            >
              {(() => {
                const stats = getWeeklyProgramStats(selectedProgramForDetails);

                return (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 bg-purple-600 text-white text-xs font-black rounded-lg">
                            {selectedProgramForDetails.dayOfWeek}ها
                          </span>
                          <h3 className="text-lg font-black text-slate-800">
                            تقویم و آمار تفکیکی جلسات «{selectedProgramForDetails.title}»
                          </h3>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          در این بخش می‌توانید لیست تمام روزهای {selectedProgramForDetails.dayOfWeek} بازه زمانی را مشاهده کرده و جلسات تعطیل‌شده را بررسی یا به صورت دستی تغییر دهید.
                        </p>
                      </div>

                      <div className="flex items-center gap-2 self-start sm:self-center">
                        {isCalendarEditor && (
                          <>
                            <button
                              onClick={() => handleOpenEditWeeklyProgram(selectedProgramForDetails)}
                              className="px-3 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-800 text-xs font-bold rounded-xl border border-purple-200 transition-colors flex items-center gap-1"
                            >
                              <Edit3 size={14} />
                              <span>ویرایش</span>
                            </button>
                            <button
                              onClick={() => handleOpenDeleteWeeklyProgram(selectedProgramForDetails.id, selectedProgramForDetails.title)}
                              className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold rounded-xl border border-rose-200 transition-colors flex items-center gap-1"
                            >
                              <Trash2 size={14} />
                              <span>حذف کامل</span>
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => setSelectedProgramForDetails(null)}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold rounded-xl transition-colors"
                        >
                          بستن
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-2xl border border-slate-200">
                      <table className="w-full text-right border-collapse">
                        <thead>
                          <tr className="bg-slate-900 text-white text-xs font-black">
                            <th className="p-3">شماره جلسه</th>
                            <th className="p-3">تاریخ جلسه (شمسی)</th>
                            <th className="p-3">روز هفته</th>
                            <th className="p-3">وضعیت برگزاری</th>
                            <th className="p-3">علت لغو / تعطیلی</th>
                            {isCalendarEditor && <th className="p-3">تغییر وضعیت دستی</th>}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {stats.sessionsList.map(sess => (
                            <tr
                              key={sess.dateStr}
                              className={cn(
                                "transition-colors",
                                sess.isCancelled ? "bg-rose-50/40" : "hover:bg-slate-50"
                              )}
                            >
                              <td className="p-3 font-black text-slate-500">جلسه {sess.sessionIndex}</td>
                              <td className="p-3 font-bold text-slate-800">{sess.dateStr}</td>
                              <td className="p-3 font-bold text-purple-700">{sess.dayName}</td>
                              <td className="p-3">
                                {sess.isCancelled ? (
                                  <span className="px-2.5 py-1 bg-rose-100 text-rose-800 text-[10px] font-bold rounded-lg border border-rose-200 inline-block">
                                    تعطیل / لغو شده
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-lg border border-emerald-200 inline-block">
                                    برگزار می‌گردد
                                  </span>
                                )}
                              </td>
                              <td className="p-3 text-slate-600">
                                {sess.cancellationReason || '---'}
                              </td>
                              {isCalendarEditor && (
                                <td className="p-3">
                                  <button
                                    onClick={() => handleToggleSessionCancellation(selectedProgramForDetails.id, sess.dateStr)}
                                    className={cn(
                                      "px-3 py-1 rounded-lg text-[10px] font-bold transition-all border",
                                      sess.isCustomCancelled
                                        ? "bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700"
                                        : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200"
                                    )}
                                  >
                                    {sess.isCustomCancelled ? 'فعال‌سازی مجدد جلسه' : 'لغو دستی این جلسه'}
                                  </button>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                );
              })()}
            </motion.div>
          )}
        </div>
      )}
      </div>

      {/* --- MODAL 1: ADD / EDIT PERIOD MODAL --- */}
      <AnimatePresence>
        {showPeriodModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 max-w-lg w-full border border-slate-200 shadow-2xl space-y-5 my-auto"
              dir="rtl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-black text-slate-800">
                  {editingPeriod ? 'ویرایش دوره تحصیلی' : 'تعریف دوره تحصیلی جدید'}
                </h3>
                <button onClick={() => setShowPeriodModal(false)} className="text-slate-400 hover:text-slate-600">
                  <XCircle size={22} />
                </button>
              </div>

              <form onSubmit={handleSavePeriod} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">عنوان دوره تحصیلی *</label>
                  <input
                    type="text"
                    required
                    value={periodForm.title}
                    onChange={(e) => setPeriodForm({ ...periodForm, title: e.target.value })}
                    placeholder="مثلا: سال تحصیلی ۱۴۰۵ - ۱۴۰۶"
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <ShamsiDatePicker
                      label="تاریخ شروع (شمسی)"
                      required
                      value={periodForm.startDate}
                      onChange={(dateStr) => setPeriodForm({ ...periodForm, startDate: dateStr })}
                      placeholder="1405/06/15"
                    />
                  </div>

                  <div>
                    <ShamsiDatePicker
                      label="تاریخ پایان (شمسی)"
                      required
                      value={periodForm.endDate}
                      onChange={(dateStr) => setPeriodForm({ ...periodForm, endDate: dateStr })}
                      placeholder="1406/03/20"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 bg-amber-50/70 p-3.5 rounded-2xl border border-amber-200/80">
                  <span className="font-bold text-amber-950 block text-xs mb-1">رویه عمومی پنج‌شنبه‌های این سال تحصیلی:</span>

                  <label className="flex items-start gap-2 cursor-pointer text-xs">
                    <input
                      type="radio"
                      name="defaultThu"
                      value="special_program"
                      checked={periodForm.defaultThursdayMode === 'special_program'}
                      onChange={() => setPeriodForm({ ...periodForm, defaultThursdayMode: 'special_program', includeThursdayAsStudyDay: false })}
                      className="w-4 h-4 text-amber-600 focus:ring-amber-500 mt-0.5"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block">🟪 برنامه ویژه پنج‌شنبه‌ها (دروس غیرکتابی)</span>
                      <span className="text-[10px] text-slate-500">اخلاق، مهارتی، تجوید، مباحثه (حضور تحصیلی دارد اما درس اصلی نیست)</span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2 cursor-pointer text-xs">
                    <input
                      type="radio"
                      name="defaultThu"
                      value="main_class"
                      checked={periodForm.defaultThursdayMode === 'main_class'}
                      onChange={() => setPeriodForm({ ...periodForm, defaultThursdayMode: 'main_class', includeThursdayAsStudyDay: true })}
                      className="w-4 h-4 text-emerald-600 focus:ring-emerald-500 mt-0.5"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block">📘 روز درسی اصلی کامل (تدریس کتاب)</span>
                      <span className="text-[10px] text-slate-500">تدریس سرفصل‌های کتب درسی همانند سایر روزهای هفته</span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2 cursor-pointer text-xs">
                    <input
                      type="radio"
                      name="defaultThu"
                      value="off"
                      checked={periodForm.defaultThursdayMode === 'off'}
                      onChange={() => setPeriodForm({ ...periodForm, defaultThursdayMode: 'off', includeThursdayAsStudyDay: false })}
                      className="w-4 h-4 text-slate-600 focus:ring-slate-500 mt-0.5"
                    />
                    <div>
                      <span className="font-bold text-slate-800 block">⚪ تعطیل کامل (آخر هفته)</span>
                      <span className="text-[10px] text-slate-500">پنج‌شنبه‌ها تعطیل و بدون برنامه تحصیلی خواهد بود</span>
                    </div>
                  </label>

                  <div className="pt-2 border-t border-amber-200/50">
                    <label className="flex items-center gap-2 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={periodForm.includeFridayAsStudyDay}
                        onChange={(e) => setPeriodForm({ ...periodForm, includeFridayAsStudyDay: e.target.checked })}
                        className="w-4 h-4 text-indigo-600 rounded"
                      />
                      <span className="font-bold text-slate-700">جمعه‌ها روز درسی محاسبه شوند</span>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">توضیحات تکمیلی</label>
                  <textarea
                    rows={2}
                    value={periodForm.description}
                    onChange={(e) => setPeriodForm({ ...periodForm, description: e.target.value })}
                    placeholder="توضیحات یا یادداشت‌های مربوط به این دوره تحصیلی..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowPeriodModal(false)}
                    className="px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 shadow-md"
                  >
                    ذخیره دوره
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 2: ADD / EDIT HOLIDAY MODAL --- */}
      <AnimatePresence>
        {showHolidayModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 max-w-lg w-full border border-slate-200 shadow-2xl space-y-5 my-auto"
              dir="rtl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-black text-slate-800">
                  {editingHoliday ? 'ویرایش تعطیلی' : 'ثبت تعطیلی جدید در تقویم'}
                </h3>
                <button onClick={() => setShowHolidayModal(false)} className="text-slate-400 hover:text-slate-600">
                  <XCircle size={22} />
                </button>
              </div>

              <form onSubmit={handleSaveHoliday} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">عنوان تعطیلی *</label>
                  <input
                    type="text"
                    required
                    value={holidayForm.title}
                    onChange={(e) => setHolidayForm({ ...holidayForm, title: e.target.value })}
                    placeholder="مثلا: تاسوعا و عاشورای حسینی، عید مبعث، تعطیلات تبلیغی و..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">نوع تعطیلی *</label>
                  <select
                    value={holidayForm.typeId}
                    onChange={(e) => setHolidayForm({ ...holidayForm, typeId: e.target.value })}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {holidayTypes.map(type => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                </div>

                <label className={cn(
                  "flex items-start gap-2.5 p-3 rounded-xl border transition-all cursor-pointer select-none",
                  holidayForm.isPaidHoliday
                    ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                    : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                )}>
                  <input
                    type="checkbox"
                    checked={Boolean(holidayForm.isPaidHoliday)}
                    onChange={(e) => setHolidayForm({ ...holidayForm, isPaidHoliday: e.target.checked })}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer accent-emerald-600"
                  />
                  <div className="space-y-0.5">
                    <span className="block text-xs font-black">
                      به همراه حق‌الزحمه اساتید
                    </span>
                    <span className="block text-[10.5px] font-medium opacity-80">
                      در صورت فعال بودن، این تعطیلی (صرف‌نظر از عنوان یا مناسبتی بودن) در محاسبه حق‌الزحمه اساتید لحاظ می‌شود.
                    </span>
                  </div>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <ShamsiDatePicker
                      label="تاریخ شروع (شمسی)"
                      required
                      value={holidayForm.startDate}
                      onChange={(dateStr) => setHolidayForm({ ...holidayForm, startDate: dateStr })}
                      placeholder="1405/04/15"
                    />
                  </div>

                  <div>
                    <ShamsiDatePicker
                      label="تاریخ پایان (شمسی)"
                      value={holidayForm.endDate}
                      onChange={(dateStr) => setHolidayForm({ ...holidayForm, endDate: dateStr })}
                      placeholder="همان روز یا تاریخ پایان"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    پایه‌های مشمول تعطیلی
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setHolidayForm({ ...holidayForm, grades: ['all'] })}
                      className={cn(
                        "px-3 py-1.5 rounded-xl font-bold text-xs border transition-all cursor-pointer",
                        (!holidayForm.grades || holidayForm.grades.length === 0 || holidayForm.grades.includes('all'))
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      )}
                    >
                      همگانی (تمام پایه‌ها)
                    </button>
                    {['پایه ۷', 'پایه ۸', 'پایه ۹', 'پایه ۱۰'].map(grd => {
                      const isSelected = holidayForm.grades && !holidayForm.grades.includes('all') && holidayForm.grades.includes(grd);
                      return (
                        <button
                          key={grd}
                          type="button"
                          onClick={() => {
                            let nextGrades: string[] = [];
                            if (!holidayForm.grades || holidayForm.grades.includes('all')) {
                              nextGrades = [grd];
                            } else if (holidayForm.grades.includes(grd)) {
                              nextGrades = holidayForm.grades.filter(g => g !== grd);
                              if (nextGrades.length === 0) nextGrades = ['all'];
                            } else {
                              nextGrades = [...holidayForm.grades, grd];
                            }
                            setHolidayForm({ ...holidayForm, grades: nextGrades });
                          }}
                          className={cn(
                            "px-3 py-1.5 rounded-xl font-bold text-xs border transition-all cursor-pointer",
                            isSelected
                              ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          )}
                        >
                          اختصاصی {grd}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-slate-500 font-medium mt-1">
                    در صورتی که تعطیلی فقط برای پایه خاصی باشد، حضور و غیاب و ساعات تدریس فقط برای آن پایه متوقف می‌شود.
                  </p>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">توضیحات</label>
                  <textarea
                    rows={2}
                    value={holidayForm.description}
                    onChange={(e) => setHolidayForm({ ...holidayForm, description: e.target.value })}
                    placeholder="جزئیات و توضیحات مربوط به این تعطیلی..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowHolidayModal(false)}
                    className="px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-indigo-600 text-white font-bold rounded-xl hover:bg-indigo-700 shadow-md"
                  >
                    ذخیره تعطیلی
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 2.5: SUB-PERIOD MODAL (هفته پژوهش، کارگاه‌ها و...) --- */}
      <AnimatePresence>
        {showSubPeriodModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 max-w-lg w-full border border-slate-200 shadow-2xl space-y-5 my-auto"
              dir="rtl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                  <Sparkles className="text-violet-600" size={20} />
                  <span>{editingSubPeriod ? 'ویرایش دوره تحصیلی ویژه' : 'ثبت دوره / برنامه تحصیلی ویژه (هفته پژوهش...)'}</span>
                </h3>
                <button onClick={() => setShowSubPeriodModal(false)} className="text-slate-400 hover:text-slate-600">
                  <XCircle size={22} />
                </button>
              </div>

              <form onSubmit={handleSaveSubPeriod} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">عنوان برنامه / دوره ویژه *</label>
                  <input
                    type="text"
                    required
                    value={subPeriodForm.title}
                    onChange={(e) => setSubPeriodForm({ ...subPeriodForm, title: e.target.value })}
                    placeholder="مثلا: هفته پژوهش، کارگاه‌های مهارتی، هفته کتابخوانی، اردو علمی"
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <ShamsiDatePicker
                      label="تاریخ شروع (شمسی)"
                      required
                      value={subPeriodForm.startDate}
                      onChange={(dateStr) => setSubPeriodForm({ ...subPeriodForm, startDate: dateStr })}
                      placeholder="1405/09/20"
                    />
                  </div>

                  <div>
                    <ShamsiDatePicker
                      label="تاریخ پایان (شمسی)"
                      value={subPeriodForm.endDate}
                      onChange={(dateStr) => setSubPeriodForm({ ...subPeriodForm, endDate: dateStr })}
                      placeholder="همان روز یا تاریخ پایان"
                    />
                  </div>
                </div>

                {/* Academic Properties Toggles */}
                <div className="p-3.5 bg-violet-50/70 rounded-2xl border border-violet-200/80 space-y-3">
                  <span className="font-black text-violet-900 block text-xs">مشخصات آموزشی و حضور طلاب:</span>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={subPeriodForm.isAcademicPresence}
                      onChange={(e) => setSubPeriodForm({ ...subPeriodForm, isAcademicPresence: e.target.checked })}
                      className="w-4 h-4 text-violet-600 rounded focus:ring-violet-500"
                    />
                    <span className="font-bold text-slate-800">این مدت به عنوان «حضور تحصیلی طلاب» محاسبه شود</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={subPeriodForm.isStandardClassDay}
                      onChange={(e) => setSubPeriodForm({ ...subPeriodForm, isStandardClassDay: e.target.checked })}
                      className="w-4 h-4 text-violet-600 rounded focus:ring-violet-500"
                    />
                    <span className="font-bold text-slate-800">سرفصل و کتب اصلی در این مدت تدریس می‌شود (روز درسی کامل)</span>
                  </label>
                  <p className="text-[10px] text-slate-500 pr-6">
                    نکته: برای برنامه‌هایی مانند «هفته پژوهش»، معمولا این گزینه‌ غیرفعال است تا مشخص شود کتب اصلی تدریس نمی‌شوند اما حضور طلاب الزامی است.
                  </p>
                </div>

                {/* Related Grade Box / باکس پایه تحصیلی مربوطه */}
                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      <GraduationCap size={16} className="text-violet-600" />
                      <span>پایه تحصیلی مربوطه (مخاطبان دوره ویژه) *</span>
                    </label>
                    <span className={cn(
                      "text-[10px] font-bold px-2.5 py-0.5 rounded-full border",
                      subPeriodForm.isPublic
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-violet-50 text-violet-700 border-violet-200"
                    )}>
                      {subPeriodForm.isPublic ? '🌐 عمومی (همه پایه‌ها)' : `🎯 اختصاصی (${subPeriodForm.targetGrades.join('، ')})`}
                    </span>
                  </div>

                  {/* Public vs Specific Grade Mode */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetSubPeriodPublic(true)}
                      className={cn(
                        "py-2 px-3 rounded-xl font-bold text-xs transition-all border flex items-center justify-center gap-1.5",
                        subPeriodForm.isPublic
                          ? "bg-violet-600 text-white border-violet-700 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      )}
                    >
                      <span>🌐 عمومی (تمام پایه‌ها)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetSubPeriodPublic(false)}
                      className={cn(
                        "py-2 px-3 rounded-xl font-bold text-xs transition-all border flex items-center justify-center gap-1.5",
                        !subPeriodForm.isPublic
                          ? "bg-violet-600 text-white border-violet-700 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      )}
                    >
                      <span>🎯 مخصوص پایه‌های انتخابی</span>
                    </button>
                  </div>

                  {/* Multi-select Grade Badges */}
                  {!subPeriodForm.isPublic && (
                    <div className="space-y-1.5 pt-1.5 border-t border-slate-200/80">
                      <span className="text-[11px] font-bold text-slate-600 block">انتخاب پایه‌های مجاز برای این دوره:</span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {ALL_SYSTEM_GRADES.map(grade => {
                          const isSelected = subPeriodForm.targetGrades.includes(grade);
                          return (
                            <button
                              key={grade}
                              type="button"
                              onClick={() => handleToggleSubPeriodGrade(grade)}
                              className={cn(
                                "py-2 px-2.5 rounded-xl font-bold text-xs transition-all border flex items-center justify-between",
                                isSelected
                                  ? "bg-violet-100 text-violet-900 border-violet-300 ring-2 ring-violet-400/50 font-black"
                                  : "bg-white text-slate-500 border-slate-200 hover:bg-slate-100"
                              )}
                            >
                              <span>{grade}</span>
                              <span className={cn(
                                "w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-black",
                                isSelected ? "bg-violet-600 text-white" : "bg-slate-200 text-transparent"
                              )}>
                                ✓
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-1">
                        نکته: فقط طلاب و مسئولین پایه‌های انتخاب‌شده این دوره ویژه را در تقویم آموزشی خود خواهند دید.
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">رنگ شاخص در تقویم (پیش‌نمایش)</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {[
                      { id: 'violet', label: 'بنفش', bgHex: 'bg-violet-600', ringColor: 'ring-violet-500' },
                      { id: 'indigo', label: 'نیلی', bgHex: 'bg-indigo-600', ringColor: 'ring-indigo-500' },
                      { id: 'sky', label: 'آبی روشن', bgHex: 'bg-sky-500', ringColor: 'ring-sky-500' },
                      { id: 'emerald', label: 'زمردی', bgHex: 'bg-emerald-600', ringColor: 'ring-emerald-500' },
                      { id: 'amber', label: 'کهربایی', bgHex: 'bg-amber-500', ringColor: 'ring-amber-500' },
                      { id: 'fuchsia', label: 'ارغوانی', bgHex: 'bg-fuchsia-600', ringColor: 'ring-fuchsia-500' },
                    ].map(c => {
                      const isSelected = subPeriodForm.color === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSubPeriodForm({ ...subPeriodForm, color: c.id })}
                          className={cn(
                            "flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-all text-right",
                            isSelected
                              ? "border-violet-600 bg-violet-50 text-violet-950 shadow-xs ring-2 ring-violet-400"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          )}
                        >
                          <span className={cn("w-4 h-4 rounded-md shrink-0 shadow-xs border border-black/10", c.bgHex)} />
                          <span className="truncate flex-1">{c.label}</span>
                          {isSelected && <span className="text-[11px] font-black text-violet-700">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">توضیحات و اهداف دوره</label>
                  <textarea
                    rows={2}
                    value={subPeriodForm.description}
                    onChange={(e) => setSubPeriodForm({ ...subPeriodForm, description: e.target.value })}
                    placeholder="توضیحات مربوط به برنامه‌ها، همایش‌ها یا کارگاه‌های این هفته..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowSubPeriodModal(false)}
                    className="px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-violet-600 text-white font-bold rounded-xl hover:bg-violet-700 shadow-md"
                  >
                    ذخیره دوره ویژه
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 3: MANAGE HOLIDAY TYPES MODAL --- */}
      <AnimatePresence>
        {showTypesModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 max-w-lg w-full border border-slate-200 shadow-2xl space-y-5 my-auto"
              dir="rtl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                  <Tag className="text-indigo-600" size={18} />
                  <span>مدیریت انواع تعطیلات مجموعه‌</span>
                </h3>
                <button onClick={() => setShowTypesModal(false)} className="text-slate-400 hover:text-slate-600">
                  <XCircle size={22} />
                </button>
              </div>

              {/* Add New Type Form */}
              <form onSubmit={handleAddHolidayType} className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <span className="font-bold text-slate-800 block">افزودن نوع تعطیلی جدید:</span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={newTypeName}
                    onChange={(e) => setNewTypeName(e.target.value)}
                    placeholder="عنوان نوع تعطیلی جدید (مثلا: اردو زیارتی)"
                    className="flex-1 p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />

                  <select
                    value={newTypeColor}
                    onChange={(e) => setNewTypeColor(e.target.value)}
                    className="p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none"
                  >
                    <option value="rose">قرمز (Rose)</option>
                    <option value="purple">بنفش (Purple)</option>
                    <option value="sky">آبی (Sky)</option>
                    <option value="amber">نارنجی (Amber)</option>
                    <option value="emerald">سبز (Emerald)</option>
                    <option value="indigo">نیلی (Indigo)</option>
                  </select>

                  <button
                    type="submit"
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shrink-0"
                  >
                    افزودن
                  </button>
                </div>
              </form>

              {/* Existing Holiday Types List */}
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                <span className="text-xs font-bold text-slate-500 block">انواع تعطیلات فعال:</span>
                {holidayTypes.map(t => {
                  const colorConfig = COLOR_MAP[t.color] || COLOR_MAP.indigo;
                  return (
                    <div key={t.id} className="p-3 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2">
                        <span className={cn("px-2.5 py-1 rounded-lg text-[10px] font-bold border", colorConfig.bg, colorConfig.text, colorConfig.border)}>
                          {t.name}
                        </span>
                        {t.isSystemDefault && (
                          <span className="text-[9px] text-slate-400 font-bold">(پیش‌فرض سیستم)</span>
                        )}
                      </div>

                      {!t.isSystemDefault && (
                        <button
                          onClick={() => handleDeleteHolidayType(t.id, t.name)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          title="حذف این نوع تعطیلی"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowTypesModal(false)}
                  className="px-5 py-2.5 bg-indigo-600 text-white font-bold text-xs rounded-xl hover:bg-indigo-700 shadow-md"
                >
                  تایید و بستن
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>



      {/* --- MODAL 4: IMPORT / EXPORT BACKUP MODAL (GUARANTEED MATCH) --- */}
      <AnimatePresence>
        {showImportExportModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 max-w-xl w-full border border-slate-200 shadow-2xl space-y-6 my-auto"
              dir="rtl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                  <Download className="text-indigo-600" size={20} />
                  <span>ورودی و خروجی داده‌های تقویم آموزشی</span>
                </h3>
                <button onClick={() => setShowImportExportModal(false)} className="text-slate-400 hover:text-slate-600">
                  <XCircle size={22} />
                </button>
              </div>

              {/* Section 1: Export */}
              <div className="p-4 bg-indigo-50/70 rounded-2xl border border-indigo-200 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-black text-indigo-900 text-sm">۱. خروجی گرفتن و پشتیبان‌گیری اختصاصی تقویم</span>
                  <span className="text-[10px] bg-indigo-200 text-indigo-800 font-bold px-2 py-0.5 rounded-full">فرمت JSON</span>
                </div>
                <p className="text-slate-600 leading-relaxed font-medium">
                  دانلود فایل پشتیبان کامل شامل تمامی دوره‌های تحصیلی، تعطیلات رسمی و مناسبتی، دوره‌های ویژه و برنامه‌های هفتگی پژوهشی. شما می‌توانید این فایل را دریافت کرده و به سایر کاربران یا همکاران بدهید تا در نرم‌افزار خود بارگذاری کنند.
                </p>
                <button
                  onClick={handleExportData}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
                >
                  <Download size={16} />
                  <span>دانلود فایل خروجی تقویم (.json)</span>
                </button>
              </div>

              {/* Section 2: Import */}
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-800 text-sm">۲. بارگذاری فایل پشتیبان تقویم (ورودی اطلاعات)</span>
                  <span className="text-[10px] bg-slate-200 text-slate-700 font-bold px-2 py-0.5 rounded-full">پشتیبانی کامل</span>
                </div>
                <p className="text-slate-500 leading-relaxed">
                  فایل JSON پشتیبان دریافتی از سایر کاربران را از سیستم انتخاب کرده یا کدهای آن را در کادر زیر قرار دهید.
                </p>

                <div className="flex items-center gap-2">
                  <label className="flex-1 py-2 px-3 bg-white border border-slate-300 rounded-xl cursor-pointer text-slate-700 font-bold text-center hover:bg-slate-100 transition-colors flex items-center justify-center gap-2">
                    <Upload size={15} className="text-indigo-600" />
                    <span>انتخاب فایل JSON از سیستم</span>
                    <input type="file" accept=".json" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>

                <textarea
                  rows={4}
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  placeholder="یا کدهای JSON خروجی گرفته شده را مستقیم اینجا وارد کنید..."
                  className="w-full p-3 bg-white border border-slate-200 rounded-xl font-mono text-[10px] text-slate-700 dir-ltr focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    onClick={() => handleImportData('merge')}
                    className="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition-colors shadow-xs"
                  >
                    ادغام با داده‌های موجود
                  </button>
                  <button
                    onClick={() => handleImportData('replace')}
                    className="py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl transition-colors shadow-xs"
                  >
                    جایگزینی کامل دیتای تقویم
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 5: HOLIDAYS PDF PREVIEW & EXPORT MODAL --- */}
      <AnimatePresence>
        {showPdfPreviewModal && (
          <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-slate-100 rounded-3xl p-4 sm:p-6 max-w-5xl w-full border border-slate-300 shadow-2xl space-y-4 sm:space-y-5 max-h-[92vh] flex flex-col my-auto"
              dir="rtl"
            >
              {/* Modal Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 bg-white -mx-4 sm:-mx-6 -mt-4 sm:-mt-6 p-4 sm:p-6 rounded-t-3xl">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-slate-800 flex items-center gap-2">
                    <FileText className="text-rose-600 shrink-0" size={20} />
                    <span>پیش‌نمایش سند PDF رسمی جدول تعطیلات</span>
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-500">
                    فرمت مرتب، رسمی و شکیل جهت چاپ یا خروجی فایل PDF
                  </p>
                </div>

                <div className="flex items-center flex-wrap gap-2">
                  <button
                    onClick={() => window.print()}
                    className="hidden sm:flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors"
                  >
                    <Printer size={15} />
                    <span>چاپ مرورگر</span>
                  </button>

                  <button
                    onClick={handleExportHolidaysPdf}
                    disabled={isGeneratingPdf}
                    className="flex items-center gap-1.5 px-4 py-2.5 sm:py-2 bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 text-white text-xs font-bold rounded-xl shadow-md transition-all"
                  >
                    {isGeneratingPdf ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        <span>در حال تولید PDF...</span>
                      </>
                    ) : (
                      <>
                        <Download size={15} />
                        <span>دانلود فایل PDF</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => setShowPdfPreviewModal(false)}
                    className="p-2 text-slate-400 hover:text-slate-600 rounded-xl transition-colors"
                    aria-label="بستن پیش‌نمایش PDF"
                  >
                    <XCircle size={22} />
                  </button>
                </div>
              </div>

              {/* Printable Document Container Scrollable Preview */}
              <div className="overflow-y-auto flex-1 p-2 bg-slate-200/60 rounded-2xl border border-slate-300/60">
                <div 
                  ref={pdfTemplateRef}
                  className="bg-white p-8 text-slate-800 space-y-6 rounded-xl shadow-md mx-auto print:shadow-none print:p-0"
                  style={{ width: '980px', backgroundColor: '#ffffff' }}
                >
                  {/* Document Header */}
                  <div className="border-b-2 border-slate-900 pb-4 flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-indigo-900 font-black text-sm">
                        <BookOpen size={18} className="text-indigo-700" />
                        <span>حوزه علمیه — معاونت آموزش و برنامه‌ریزی تحصیلی</span>
                      </div>
                      <h2 className="text-xl font-black text-slate-900">جدول جامع تعطیلات سالنامه آموزشی</h2>
                      <div className="text-xs font-bold text-slate-700">
                        عنوان دوره: <span className="text-indigo-900 font-black">{selectedPeriod?.title || '---'}</span>
                      </div>
                    </div>

                    <div className="text-left space-y-1 text-[11px] font-bold text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <div>بازه زمانی دوره: <span className="text-slate-900 font-black">{selectedPeriod?.startDate} الی {selectedPeriod?.endDate}</span></div>
                      <div>تاریخ صدور گزارش: <span className="text-slate-900 font-black">{getTodayShamsi()}</span></div>
                      <div>وضعیت ۵شنبه‌ها: <span className="text-slate-900 font-black">{selectedPeriod?.includeThursdayAsStudyDay ? 'روز درسی' : 'تعطیل آخر هفته'}</span></div>
                    </div>
                  </div>

                  {/* Summary Metric Strip */}
                  <div className="grid grid-cols-6 gap-2 bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-center text-xs">
                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 font-bold block">کل ایام دوره</span>
                      <span className="text-sm font-black text-slate-900">{dateAnalysis.totalDays} روز</span>
                    </div>

                    <div className="bg-indigo-50 p-2 rounded-lg border border-indigo-200">
                      <span className="text-[10px] text-indigo-700 font-bold block">مجموع روزهای تحصیلی</span>
                      <span className="text-sm font-black text-indigo-900">{dateAnalysis.totalAcademicPresenceDays} روز</span>
                    </div>

                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 font-bold block">تدریس کتاب اصلی</span>
                      <span className="text-sm font-black text-emerald-700">{dateAnalysis.studyDays} روز</span>
                    </div>

                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 font-bold block">برنامه و دوره‌های ویژه</span>
                      <span className="text-sm font-black text-violet-800">{dateAnalysis.specialAcademicDays} روز</span>
                    </div>

                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 font-bold block">تعطیلات مناسبتی</span>
                      <span className="text-sm font-black text-rose-700">{dateAnalysis.holidayDaysCount} روز</span>
                    </div>

                    <div className="bg-white p-2 rounded-lg border border-slate-200">
                      <span className="text-[10px] text-slate-500 font-bold block">تعطیلات آخر هفته</span>
                      <span className="text-sm font-black text-amber-700">{dateAnalysis.weekendDays} روز</span>
                    </div>
                  </div>

                  {/* Special Sub-Periods Table (If exists) */}
                  {periodSubPeriods.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-black text-slate-800 border-r-4 border-violet-600 pr-2">
                        دوره‌ها و هفته‌های ویژه بین سال تحصیلی (هفته پژوهش، کارگاه‌ها و...)
                      </h4>
                      <table className="w-full text-right border-collapse border border-slate-300 text-xs">
                        <thead>
                          <tr className="bg-violet-900 text-white font-black">
                            <th className="p-2 border border-violet-800 text-center w-10">ردیف</th>
                            <th className="p-2 border border-violet-800">عنوان دوره / هفته ویژه</th>
                            <th className="p-2 border border-violet-800 text-center w-24">تاریخ شروع</th>
                            <th className="p-2 border border-violet-800 text-center w-24">تاریخ پایان</th>
                            <th className="p-2 border border-violet-800 text-center w-20">مدت</th>
                            <th className="p-2 border border-violet-800 text-center w-36">وضعیت حضور تحصیلی</th>
                            <th className="p-2 border border-violet-800">توضیحات و اهداف</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {periodSubPeriods.map((sp, i) => {
                            const daysCount = generateShamsiDateRange(sp.startDate, sp.endDate || sp.startDate).length;
                            return (
                              <tr key={sp.id} className={i % 2 === 0 ? 'bg-violet-50/30' : 'bg-white'}>
                                <td className="p-2 border border-slate-200 text-center font-bold text-slate-500">{i + 1}</td>
                                <td className="p-2 border border-slate-200 font-black text-violet-950">{sp.title}</td>
                                <td className="p-2 border border-slate-200 text-center font-bold text-slate-800">{sp.startDate}</td>
                                <td className="p-2 border border-slate-200 text-center font-bold text-slate-800">{sp.endDate || sp.startDate}</td>
                                <td className="p-2 border border-slate-200 text-center font-black text-violet-800">{daysCount} روز</td>
                                <td className="p-2 border border-slate-200 text-center font-bold text-[10px]">
                                  {sp.isAcademicPresence ? (
                                    <span className="text-emerald-800 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">حضور تحصیلی (غیردرسی)</span>
                                  ) : (
                                    <span className="text-slate-500">عدم حضور</span>
                                  )}
                                </td>
                                <td className="p-2 border border-slate-200 text-slate-600 text-[11px]">{sp.description || '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Holidays Table */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-black text-slate-800 border-r-4 border-indigo-600 pr-2">
                      جدول تفصیلی کلیه تعطیلات ثبت‌شده در سالنامه
                    </h4>

                    {periodHolidays.length === 0 ? (
                      <div className="p-8 text-center text-slate-400 font-bold text-xs bg-slate-50 rounded-xl border border-dashed border-slate-200">
                        هیچ تعطیلی مشخصی برای این دوره ثبت نشده است.
                      </div>
                    ) : (
                      <table className="w-full text-right border-collapse border border-slate-300 text-xs">
                        <thead>
                          <tr className="bg-slate-900 text-white font-black">
                            <th className="p-2 border border-slate-700 text-center w-10">ردیف</th>
                            <th className="p-2 border border-slate-700">عنوان تعطیلی</th>
                            <th className="p-2 border border-slate-700 w-28">نوع تعطیلی</th>
                            <th className="p-2 border border-slate-700 text-center w-24">تاریخ شروع</th>
                            <th className="p-2 border border-slate-700 text-center w-24">تاریخ پایان</th>
                            <th className="p-2 border border-slate-700 text-center w-32">ایام هفته</th>
                            <th className="p-2 border border-slate-700 text-center w-16">مدت</th>
                            <th className="p-2 border border-slate-700">توضیحات و ملاحظات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {periodHolidays.map((h, i) => {
                            const daysCount = generateShamsiDateRange(h.startDate, h.endDate || h.startDate).length;
                            const typeObj = holidayTypes.find(t => t.id === h.typeId || t.name === h.typeName);
                            const colorConfig = typeObj ? (COLOR_MAP[typeObj.color] || COLOR_MAP.rose) : COLOR_MAP.rose;

                            return (
                              <tr key={h.id} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                                <td className="p-2 border border-slate-200 text-center font-bold text-slate-500">{i + 1}</td>
                                <td className="p-2 border border-slate-200 font-black text-slate-900">{h.title}</td>
                                <td className="p-2 border border-slate-200">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span className={cn("px-2 py-0.5 rounded text-[10px] font-bold border inline-block", colorConfig.bg, colorConfig.text, colorConfig.border)}>
                                      {h.typeName}
                                    </span>
                                    {h.isPaidHoliday && (
                                      <span className="px-1.5 py-0.5 rounded text-[9.5px] font-black bg-emerald-100 text-emerald-800 border border-emerald-200 inline-block">
                                        با حق‌الزحمه
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="p-2 border border-slate-200 text-center font-bold text-slate-800">{h.startDate}</td>
                                <td className="p-2 border border-slate-200 text-center font-bold text-slate-800">{h.endDate || h.startDate}</td>
                                <td className="p-2 border border-slate-200 text-center font-bold text-slate-700">
                                  {getShamsiDayOfWeekName(h.startDate)} تا {getShamsiDayOfWeekName(h.endDate || h.startDate)}
                                </td>
                                <td className="p-2 border border-slate-200 text-center font-black text-indigo-900">{daysCount} روز</td>
                                <td className="p-2 border border-slate-200 text-slate-600 text-[11px]">{h.description || '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>

                  {/* Types Breakdown Bar */}
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1.5 text-xs">
                    <span className="font-black text-slate-800 block">تفکیک روزهای تعطیلی به نسبت دسته‌بندی:</span>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {holidayTypes.map(type => {
                        const count = dateAnalysis.typeBreakdown[type.name] || 0;
                        if (count === 0) return null;
                        return (
                          <div key={type.id} className="bg-white px-2.5 py-1 rounded-lg border border-slate-200 font-bold flex items-center gap-1">
                            <span className="text-slate-600">{type.name}:</span>
                            <span className="text-indigo-900 font-black">{count} روز</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Signatures & Seal */}
                  <div className="pt-6 border-t border-slate-200 grid grid-cols-2 gap-8 text-center text-xs font-bold text-slate-700">
                    <div className="space-y-6">
                      <div>واحد برنامه‌ریزی و تقویم آموزشی</div>
                      <div className="text-slate-400 font-normal">امضا و تاریخ: ...........................................</div>
                    </div>

                    <div className="space-y-6">
                      <div>مدیریت و معاونت آموزش حوزه</div>
                      <div className="text-slate-400 font-normal">محل مهر و امضاء: ...........................................</div>
                    </div>
                  </div>

                  {/* Footer note */}
                  <div className="text-center text-[9px] text-slate-400 pt-2 border-t border-slate-100">
                    این فایل به عنوان سند رسمی سالنامه و تقویم آموزشی صادره از سیستم نرم‌افزاری ارائه گردیده است.
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 6: THURSDAY SINGLE DAY OVERRIDE MODAL --- */}
      <AnimatePresence>
        {showThursdayModal && selectedThursdayDate && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 max-w-md w-full border border-slate-200 shadow-2xl space-y-5 my-auto"
              dir="rtl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                  <CalendarIcon className="text-amber-600" size={18} />
                  <span>تنظیم برنامه پنج‌شنبه {selectedThursdayDate}</span>
                </h3>
                <button onClick={() => setShowThursdayModal(false)} className="text-slate-400 hover:text-slate-600">
                  <XCircle size={22} />
                </button>
              </div>

              {/* Quick Action Shortcuts */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setShowThursdayModal(false);
                    handleOpenAddHoliday(selectedThursdayDate);
                  }}
                  className="p-2.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus size={14} className="text-rose-600" />
                  <span>ثبت تعطیلی برای این روز</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowThursdayModal(false);
                    handleOpenAddThursdayRange(selectedThursdayDate);
                  }}
                  className="p-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Sparkles size={14} className="text-indigo-600" />
                  <span>تنظیم بازه‌ای پنج‌شنبه‌ها</span>
                </button>
              </div>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-slate-200"></div>
                <span className="flex-shrink mx-3 text-[10px] font-bold text-slate-400">یا تغییر وضعیت تک‌روزه این پنج‌شنبه</span>
                <div className="flex-grow border-t border-slate-200"></div>
              </div>

              <form onSubmit={handleSaveThursdayOverride} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-2">نوع و وضعیت برنامه پنج‌شنبه *</label>
                  <div className="space-y-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="radio"
                        name="thuModalMode"
                        value="special_program"
                        checked={thursdayForm.mode === 'special_program'}
                        onChange={() => setThursdayForm({ ...thursdayForm, mode: 'special_program' })}
                        className="w-4 h-4 text-amber-600 focus:ring-amber-500"
                      />
                      <div>
                        <span className="font-bold text-amber-950 block">🟪 برنامه ویژه هفتگی (دروس غیرکتابی)</span>
                        <span className="text-[10px] text-slate-500">اخلاق، تجوید، کارگاه مهارتی (حضور تحصیلی دارد)</span>
                      </div>
                    </label>

                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="radio"
                        name="thuModalMode"
                        value="main_class"
                        checked={thursdayForm.mode === 'main_class'}
                        onChange={() => setThursdayForm({ ...thursdayForm, mode: 'main_class' })}
                        className="w-4 h-4 text-emerald-600 focus:ring-emerald-500"
                      />
                      <div>
                        <span className="font-bold text-emerald-950 block">📘 کلاس درس اصلی (تدریس کتاب)</span>
                        <span className="text-[10px] text-slate-500">تدریس کتب درسی و سرفصل‌ها</span>
                      </div>
                    </label>

                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="radio"
                        name="thuModalMode"
                        value="off"
                        checked={thursdayForm.mode === 'off'}
                        onChange={() => setThursdayForm({ ...thursdayForm, mode: 'off' })}
                        className="w-4 h-4 text-slate-600 focus:ring-slate-500"
                      />
                      <div>
                        <span className="font-bold text-slate-800 block">⚪ تعطیل کامل هفته</span>
                        <span className="text-[10px] text-slate-500">بدون کلاس و بدون برنامه ویژه</span>
                      </div>
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">عنوان برنامه اختصاصی (اختیاری)</label>
                  <input
                    type="text"
                    value={thursdayForm.title}
                    onChange={(e) => setThursdayForm({ ...thursdayForm, title: e.target.value })}
                    placeholder="مثلا: جلسه اخلاق / کارگاه پژوهشی"
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">توضیحات (اختیاری)</label>
                  <textarea
                    rows={2}
                    value={thursdayForm.description}
                    onChange={(e) => setThursdayForm({ ...thursdayForm, description: e.target.value })}
                    placeholder="توضیحات استاد، سرفصل‌ها یا مکان برگزاری..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowThursdayModal(false)}
                    className="px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-amber-600 text-white font-bold rounded-xl hover:bg-amber-700 shadow-md"
                  >
                    ذخیره برنامه ۵شنبه
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* --- MODAL 7: ADD / EDIT WEEKLY PROGRAM MODAL --- */}
      <AnimatePresence>
        {showWeeklyProgramModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 max-w-xl w-full border border-slate-200 shadow-2xl space-y-5 my-auto max-h-[90vh] overflow-y-auto"
              dir="rtl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-purple-100 text-purple-700 rounded-xl">
                    <BookOpen size={18} />
                  </div>
                  <h3 className="text-base font-black text-slate-800">
                    {editingWeeklyProgram ? 'ویرایش برنامه و کارگاه آموزشی' : 'ثبت برنامه جدید'}
                  </h3>
                </div>
                <button
                  onClick={() => setShowWeeklyProgramModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveWeeklyProgram} className="space-y-4 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">عنوان برنامه / کارگاه (الزامی) *</label>
                  <input
                    type="text"
                    required
                    value={weeklyProgramForm.title}
                    onChange={(e) => setWeeklyProgramForm({ ...weeklyProgramForm, title: e.target.value })}
                    placeholder="مثال: کارگاه روش تحقیق، جلسه اخلاق، نشریه علمی، همایش"
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                {/* Schedule Type Segmented Buttons */}
                <div className="space-y-1.5">
                  <label className="block font-bold text-slate-700">نوع زمان‌بندی و برگزاری برنامه</label>
                  <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-2xl">
                    <button
                      type="button"
                      onClick={() => setWeeklyProgramForm({ ...weeklyProgramForm, scheduleType: 'recurring' })}
                      className={cn(
                        "py-2.5 px-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5",
                        weeklyProgramForm.scheduleType === 'recurring'
                          ? "bg-white text-purple-800 shadow-xs"
                          : "text-slate-600 hover:text-slate-800"
                      )}
                    >
                      <CalendarIcon size={14} />
                      <span>تکرارشونده (روزهای هفته)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setWeeklyProgramForm({ ...weeklyProgramForm, scheduleType: 'custom_dates' })}
                      className={cn(
                        "py-2.5 px-3 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-1.5",
                        weeklyProgramForm.scheduleType === 'custom_dates'
                          ? "bg-white text-purple-800 shadow-xs"
                          : "text-slate-600 hover:text-slate-800"
                      )}
                    >
                      <Sparkles size={14} />
                      <span>غیرمستمر (تاریخ‌های مشخص)</span>
                    </button>
                  </div>
                </div>

                {/* MODE 1: RECURRING WEEKLY DAYS */}
                {weeklyProgramForm.scheduleType === 'recurring' ? (
                  <div className="space-y-3 bg-purple-50/50 p-3.5 rounded-2xl border border-purple-100">
                    <div>
                      <label className="block font-bold text-purple-900 mb-1.5">
                        روزهای برگزاری در هفته (می‌توانید چند روز را همزمان انتخاب کنید):
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {(['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'] as WeekDayName[]).map(day => {
                          const isSelected = weeklyProgramForm.daysOfWeek.includes(day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => handleToggleDayOfWeekSelection(day)}
                              className={cn(
                                "px-3 py-1.5 rounded-xl font-bold text-xs transition-all border",
                                isSelected
                                  ? "bg-purple-600 text-white border-purple-700 shadow-xs"
                                  : "bg-white text-slate-700 border-slate-200 hover:bg-purple-100/50"
                              )}
                            >
                              {isSelected ? `✓ ${day}‌ها` : day}
                            </button>
                          );
                        })}
                      </div>
                      <span className="text-[10px] text-purple-700/80 mt-1 block font-medium">
                        روزهای انتخابی: {weeklyProgramForm.daysOfWeek.join('، ')}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <ShamsiDatePicker
                        label="تاریخ شروع اجرای برنامه"
                        required
                        value={weeklyProgramForm.startDate}
                        onChange={(d) => setWeeklyProgramForm({ ...weeklyProgramForm, startDate: d })}
                        placeholder="1405/06/15"
                      />

                      <ShamsiDatePicker
                        label="تاریخ پایان اجرا"
                        required
                        value={weeklyProgramForm.endDate}
                        onChange={(d) => setWeeklyProgramForm({ ...weeklyProgramForm, endDate: d })}
                        placeholder="1406/03/20"
                      />
                    </div>
                  </div>
                ) : (
                  /* MODE 2: CUSTOM DATES SCHEDULE */
                  <div className="space-y-3 bg-indigo-50/50 p-3.5 rounded-2xl border border-indigo-100">
                    <label className="block font-bold text-indigo-900">
                      ثبت تاریخ‌های مشخص برگزاری (مناسب جلسات غیرمستمر):
                    </label>

                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <ShamsiDatePicker
                          label="انتخاب تاریخ جلسه"
                          value={weeklyProgramForm.newCustomDateInput}
                          onChange={(d) => setWeeklyProgramForm({ ...weeklyProgramForm, newCustomDateInput: d })}
                          placeholder="1405/07/12"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleAddCustomDateToProgram}
                        className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shrink-0 transition-colors shadow-xs"
                      >
                        + افزودن تاریخ
                      </button>
                    </div>

                    {weeklyProgramForm.specificDates.length > 0 ? (
                      <div className="space-y-1.5 pt-2">
                        <span className="text-[11px] font-bold text-indigo-900 block">
                          تاریخ‌های ثبت‌شده برای این برنامه ({weeklyProgramForm.specificDates.length} جلسه):
                        </span>
                        <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-2 bg-white rounded-xl border border-indigo-100">
                          {weeklyProgramForm.specificDates.map(dateStr => (
                            <span
                              key={dateStr}
                              className="px-2.5 py-1 bg-indigo-100 text-indigo-900 font-bold rounded-lg text-xs flex items-center gap-1.5 border border-indigo-200"
                            >
                              <span>{dateStr} ({getShamsiDayOfWeekName(dateStr)})</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveCustomDateFromProgram(dateStr)}
                                className="text-indigo-500 hover:text-rose-600 p-0.5 rounded-md hover:bg-indigo-200/50 transition-colors"
                                title="حذف این تاریخ"
                              >
                                <X size={12} />
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded-xl border border-amber-200 font-medium">
                        هنوز هیچ تاریخی اضافه نشده است. لطفاً حداقل یک تاریخ برای این برنامه ثبت کنید.
                      </div>
                    )}
                  </div>
                )}

                {/* Related Grade Box / باکس پایه تحصیلی مربوطه */}
                <div className="p-3.5 bg-purple-50/60 rounded-2xl border border-purple-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-purple-950 text-xs flex items-center gap-1.5">
                      <GraduationCap size={16} className="text-purple-700" />
                      <span>پایه تحصیلی مربوطه (مخاطبان برنامه هفتگی) *</span>
                    </label>
                    <span className={cn(
                      "text-[10px] font-bold px-2.5 py-0.5 rounded-full border",
                      weeklyProgramForm.isPublic
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-purple-100 text-purple-800 border-purple-300"
                    )}>
                      {weeklyProgramForm.isPublic ? '🌐 عمومی (همه پایه‌ها)' : `🎯 اختصاصی (${weeklyProgramForm.targetGrades.join('، ')})`}
                    </span>
                  </div>

                  {/* Public vs Specific Grade Mode */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetWeeklyProgramPublic(true)}
                      className={cn(
                        "py-2 px-3 rounded-xl font-bold text-xs transition-all border flex items-center justify-center gap-1.5",
                        weeklyProgramForm.isPublic
                          ? "bg-purple-600 text-white border-purple-700 shadow-xs"
                          : "bg-white text-slate-700 border-purple-200 hover:bg-purple-100/50"
                      )}
                    >
                      <span>🌐 عمومی (تمام پایه‌ها)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetWeeklyProgramPublic(false)}
                      className={cn(
                        "py-2 px-3 rounded-xl font-bold text-xs transition-all border flex items-center justify-center gap-1.5",
                        !weeklyProgramForm.isPublic
                          ? "bg-purple-600 text-white border-purple-700 shadow-xs"
                          : "bg-white text-slate-700 border-purple-200 hover:bg-purple-100/50"
                      )}
                    >
                      <span>🎯 مخصوص پایه‌های انتخابی</span>
                    </button>
                  </div>

                  {/* Multi-select Grade Badges */}
                  {!weeklyProgramForm.isPublic && (
                    <div className="space-y-1.5 pt-1.5 border-t border-purple-200/80">
                      <span className="text-[11px] font-bold text-purple-900 block">انتخاب پایه‌های مجاز برای این برنامه:</span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {ALL_SYSTEM_GRADES.map(grade => {
                          const isSelected = weeklyProgramForm.targetGrades.includes(grade);
                          return (
                            <button
                              key={grade}
                              type="button"
                              onClick={() => handleToggleWeeklyProgramGrade(grade)}
                              className={cn(
                                "py-2 px-2.5 rounded-xl font-bold text-xs transition-all border flex items-center justify-between",
                                isSelected
                                  ? "bg-purple-100 text-purple-950 border-purple-400 ring-2 ring-purple-400/50 font-black"
                                  : "bg-white text-slate-500 border-purple-200 hover:bg-purple-50"
                              )}
                            >
                              <span>{grade}</span>
                              <span className={cn(
                                "w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-black",
                                isSelected ? "bg-purple-600 text-white" : "bg-slate-200 text-transparent"
                              )}>
                                ✓
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-purple-700 mt-1">
                        نکته: طلاب و مسئولین سایر پایه‌ها این برنامه هفتگی را در تقویم خود نخواهند دید مگر آنکه برای پایه آنها یا به صورت عمومی تعریف شده باشد.
                      </p>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">ساعت برگزاری</label>
                    <input
                      type="text"
                      value={weeklyProgramForm.time}
                      onChange={(e) => setWeeklyProgramForm({ ...weeklyProgramForm, time: e.target.value })}
                      placeholder="مثال: 10:00 تا 11:30"
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">مکان برگزاری / مدرس</label>
                    <input
                      type="text"
                      value={weeklyProgramForm.locationOrTeacher}
                      onChange={(e) => setWeeklyProgramForm({ ...weeklyProgramForm, locationOrTeacher: e.target.value })}
                      placeholder="مثال: سالن همایش / استاد مربوطه"
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">توضیحات و سرفصل‌ها</label>
                  <textarea
                    rows={2}
                    value={weeklyProgramForm.description}
                    onChange={(e) => setWeeklyProgramForm({ ...weeklyProgramForm, description: e.target.value })}
                    placeholder="توضیحات و جزئیات تکمیلی..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div className="p-3 bg-slate-100/80 rounded-2xl border border-slate-200 text-[11px] text-slate-700 leading-relaxed font-medium">
                  💡 <strong>توجه:</strong> ثبت این برنامه صرفاً برای مدیریت و آمارگیری جلسات پژوهشی/کارگاهی بوده و **هیچ کسری در آمار روزهای درسی اصلی کتب ایجاد نمیکند**.
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  {editingWeeklyProgram ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleOpenDeleteWeeklyProgram(editingWeeklyProgram.id, editingWeeklyProgram.title);
                        setShowWeeklyProgramModal(false);
                      }}
                      className="px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-xl border border-rose-200 flex items-center gap-1.5 transition-colors text-xs"
                    >
                      <Trash2 size={15} />
                      <span>حذف کامل این برنامه</span>
                    </button>
                  ) : <div />}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowWeeklyProgramModal(false)}
                      className="px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200"
                    >
                      انصراف
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-purple-600 text-white font-bold rounded-xl hover:bg-purple-700 shadow-md transition-all"
                    >
                      {editingWeeklyProgram ? 'ذخیره تغییرات' : 'ثبت برنامه'}
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 8: GLOBAL DELETE CONFIRMATION MODAL --- */}
      <AnimatePresence>
        {deleteConfirmModal && deleteConfirmModal.isOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl p-6 max-w-md w-full border border-slate-200 shadow-2xl space-y-4"
              dir="rtl"
            >
              <div className="flex items-center gap-3 text-rose-600">
                <div className="p-3 bg-rose-100 rounded-2xl">
                  <Trash2 size={24} />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-800">تأیید حذف آیتم</h3>
                  <p className="text-xs text-slate-500 font-bold">این عملیات غیرقابل بازگشت است.</p>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-700 font-medium leading-relaxed">
                آیا از حذف کامل <strong className="text-slate-900">«{deleteConfirmModal.title}»</strong> اطمینان دارید؟
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmModal(null)}
                  className="px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-xl hover:bg-slate-200 text-xs transition-colors"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteModal}
                  className="px-5 py-2.5 bg-rose-600 text-white font-bold rounded-xl hover:bg-rose-700 shadow-md text-xs transition-colors"
                >
                  بله، حذف شود
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 9: READ-ONLY DAY DETAIL SHEET (Mobile & Students) --- */}
      <AnimatePresence>
        {readOnlyDayModal && (
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setReadOnlyDayModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 28 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-w-md w-full border border-slate-200 shadow-2xl space-y-4"
              dir="rtl"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[11px] font-bold text-indigo-600 block">
                    {readOnlyDayModal.dayName}
                  </span>
                  <h3 className="text-base font-black text-slate-900 tabular-nums">
                    {toPersianDigits(readOnlyDayModal.dateStr)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReadOnlyDayModal(null)}
                  className="w-10 h-10 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center"
                  aria-label="بستن جزئیات روز"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                {readOnlyDayModal.isHoliday && readOnlyDayModal.holidayInfo ? (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-1.5">
                    <span className="px-2.5 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-black inline-block">
                      {readOnlyDayModal.holidayInfo.holiday.typeName || 'تعطیلی'}
                    </span>
                    <h4 className="text-sm font-black text-rose-950">
                      {readOnlyDayModal.holidayInfo.holiday.title}
                    </h4>
                    {readOnlyDayModal.holidayInfo.holiday.description && (
                      <p className="text-rose-800/80 leading-relaxed">
                        {readOnlyDayModal.holidayInfo.holiday.description}
                      </p>
                    )}
                  </div>
                ) : readOnlyDayModal.isSubPeriod && readOnlyDayModal.subPeriodInfo ? (
                  <div className="p-4 rounded-2xl bg-violet-50 border border-violet-200 space-y-1.5">
                    <span className="px-2.5 py-0.5 rounded-lg bg-violet-600 text-white text-[10px] font-black inline-block">
                      دوره ویژه تحصیلی
                    </span>
                    <h4 className="text-sm font-black text-violet-950">
                      {readOnlyDayModal.subPeriodInfo.title}
                    </h4>
                    <p className="text-violet-800 font-bold">
                      {readOnlyDayModal.subPeriodInfo.isStandardClassDay
                        ? 'کلاس‌های عادی کتاب به همراه برنامه ویژه برگزار می‌شوند.'
                        : 'حضور تحصیلی محسوب می‌شود (تدریس کتاب اصلی انجام نمی‌شود).'}
                    </p>
                    {readOnlyDayModal.subPeriodInfo.description && (
                      <p className="text-violet-800/80 leading-relaxed">
                        {readOnlyDayModal.subPeriodInfo.description}
                      </p>
                    )}
                  </div>
                ) : readOnlyDayModal.isWeekend ? (
                  <div className="p-4 rounded-2xl bg-slate-100 border border-slate-200 space-y-1">
                    <span className="px-2.5 py-0.5 rounded-lg bg-slate-600 text-white text-[10px] font-black inline-block">
                      تعطیل آخر هفته
                    </span>
                    <p className="text-slate-700 font-bold pt-1">
                      در این روز کلاس درسی یا برنامه عمومی در تقویم تعریف نشده است.
                    </p>
                  </div>
                ) : readOnlyDayModal.thursdayMode === 'special_program' ? (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-1">
                    <span className="px-2.5 py-0.5 rounded-lg bg-amber-600 text-white text-[10px] font-black inline-block">
                      برنامه ویژه پنج‌شنبه
                    </span>
                    <p className="text-amber-950 font-black pt-1">
                      {readOnlyDayModal.thursdayTitle || 'جلسات اخلاق، تجوید یا کارگاه مهارتی'}
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1">
                    <span className="px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-black inline-block">
                      روز درسی اصلی (کتاب)
                    </span>
                    <p className="text-emerald-950 font-bold pt-1">
                      برگزاری کلاس‌های رسمی و تدریس کتب درسی طبق برنامه هفتگی کلاس.
                    </p>
                  </div>
                )}

                {(() => {
                  const progs = dateWeeklyProgramMap.get(readOnlyDayModal.dateStr) || [];
                  if (progs.length === 0 || readOnlyDayModal.isHoliday) return null;
                  return (
                    <div className="space-y-2 pt-1">
                      <span className="text-[11px] font-black text-slate-600 block">
                        برنامه‌ها و کارگاه‌های فعال این روز:
                      </span>
                      {progs.map((wp) => (
                        <div
                          key={wp.id}
                          className="p-3 rounded-2xl bg-purple-50 border border-purple-200 space-y-1"
                        >
                          <div className="font-black text-purple-950">{wp.title}</div>
                          {(wp.time || wp.locationOrTeacher) && (
                            <div className="text-[11px] text-purple-800 font-bold">
                              {wp.time ? `ساعت ${wp.time}` : ''} {wp.locationOrTeacher ? `• ${wp.locationOrTeacher}` : ''}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <button
                type="button"
                onClick={() => setReadOnlyDayModal(null)}
                className="w-full min-h-[44px] py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition-colors"
              >
                بستن
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
