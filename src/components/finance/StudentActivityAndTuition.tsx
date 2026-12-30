import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Users, 
  DollarSign, 
  Calendar, 
  Clock, 
  CheckSquare, 
  BookCheck, 
  UtensilsCrossed, 
  Coins, 
  HeartHandshake, 
  SlidersHorizontal, 
  Download, 
  Printer, 
  Search, 
  Filter, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  Info, 
  FileSpreadsheet, 
  Edit3, 
  Eye, 
  Plus, 
  CreditCard,
  X,
  Check,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  AlertCircle,
  FileText,
  MinusCircle,
  PlusCircle,
  CheckCheck,
  BookOpen,
  ArrowLeftRight,
  Trash2,
  HandCoins,
  ArrowLeft,
  CalendarPlus,
  Layers,
  Save
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { cn, formatStudentDisplayName, compareStudentsByLastName, resolveStudentDisplayNameFromList } from '../../lib/utils';
import { localDb } from '../../lib/localDb';
import { useAuth } from '../../context/AuthContext';
import { ShamsiDatePicker } from '../ShamsiDatePicker';
import { getTodayShamsi, normalizeShamsiDateStr, dateToShamsi } from '../../lib/jalali';
import {
  resolveAttendanceRules,
  classifyAttendanceRecord,
  computeLateConvertedAbsences,
  consolidateAttendanceLogs,
  isDateOfficialHoliday,
  buildStudentCanonicalMatcher
} from '../../lib/attendanceRules';
import { motion, AnimatePresence } from 'motion/react';
import {
  aggregateAttendanceForTuition,
  aggregateStudyForTuition,
  aggregateCounselingForTuition,
  aggregateMealsForTuition,
  computeTuitionRow,
  getDefaultTuitionCycle,
  formatToman,
  TuitionRowComputed
} from '../../lib/tuitionEngine';
import { TuitionRedesignWorkspace } from './tuition/TuitionRedesignWorkspace';
import { StudentFinancialDossierDrawer } from './tuition/StudentFinancialDossierDrawer';
import { TuitionSettingsModal } from './tuition/TuitionSettingsModal';
import { 
  Student, 
  TuitionCalculationSettings, 
  StudentFinancialProfile, 
  TuitionCalculationBreakdown, 
  TuitionPeriod,
  StudyTier,
  AttendanceSessionLog,
  AttendanceSettings,
  AcademicHolidayItem,
  PeriodicStudyLog,
  StudyDailyEntry,
  StudyPeriod,
  CounselingSessionGrade,
  EducationFinancialReport,
  FinanceDestinationAccount,
  FinanceClaimCategory,
  FinanceStudentOverride,
  FinanceTransferBucketKey,
  FinanceTransferBucketSummary,
  StudentClaimRecord,
  MealReservationPeriod,
  StudentMealReservation
} from '../../types';

interface StudentLunchItem {
  id: string;
  studentId: string;
  studentName: string;
  nationalId: string;
  grade: string;
  monthlyMealsCount: number;
  mealPrice: number;
  subsidyDiscount?: number;
  isDormitory: boolean;
  notes?: string;
  lastUpdated?: string;
}

interface StudentActivityAndTuitionProps {
  onNavigateTab?: (tab: string, params?: any) => void;
}

export default function StudentActivityAndTuition({ onNavigateTab }: StudentActivityAndTuitionProps) {
  const { currentUser } = useAuth();

  // Sub-tab: 'activity_info' (اطلاعات حضور و فعالیت طلاب) | 'mechanized_calc' (محاسبه مکانیزه)
  const [currentSubTab, setCurrentSubTab] = useState<'activity_info' | 'mechanized_calc'>('activity_info');

  // Archive sub-tab & Student Reports
  const [archiveSubTab, setArchiveSubTab] = useState<'period_list' | 'student_reports'>('period_list');
  const [reportSelectedStudentId, setReportSelectedStudentId] = useState<string>('');
  const [reportSelectedPeriodId, setReportSelectedPeriodId] = useState<string>('all_cumulative');
  const [reportViewType, setReportViewType] = useState<'summary_bill' | 'detailed'>('summary_bill');

  // Filters & Date Range
  const [gradeFilter, setGradeFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Default billing cycle: 21st of previous Persian month to 20th of current Persian month
  const today = getTodayShamsi();
  const defaultCycle = useMemo(() => getDefaultTuitionCycle(0), []);
  const defaultStart = defaultCycle.startDate;
  const [startDate, setStartDate] = useState(defaultCycle.startDate);
  const [endDate, setEndDate] = useState(defaultCycle.endDate);

  // Core Data States
  const [students, setStudents] = useState<Student[]>([]);
  const [profiles, setProfiles] = useState<StudentFinancialProfile[]>([]);
  const [attendanceLogs, setAttendanceLogs] = useState<AttendanceSessionLog[]>([]);
  const [attendanceSettings, setAttendanceSettings] = useState<AttendanceSettings | null>(null);
  const [academicHolidays, setAcademicHolidays] = useState<AcademicHolidayItem[]>([]);
  const [studyLogs, setStudyLogs] = useState<PeriodicStudyLog[]>([]);
  const [studyPeriods, setStudyPeriods] = useState<StudyPeriod[]>([]);
  const [counselingGrades, setCounselingGrades] = useState<CounselingSessionGrade[]>([]);
  const [loans, setLoans] = useState<any[]>([]);
  const [tuitionPeriods, setTuitionPeriods] = useState<TuitionPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('current');
  const [isLoading, setIsLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState('');

  // Settings State
  const [settings, setSettings] = useState<TuitionCalculationSettings>({
    id: 'default_tuition_settings',
    isBaseTuitionEqualForMarried: false,
    singleBaseTuition: 2000000,
    baseSingleTuition: 2000000,
    marriedBaseTuition: 3200000,
    baseMarriedTuition: 3200000,
    hasMarriageBonus: true,
    marriageBonusType: 'percentage',
    marriageBonusPercent: 25,
    marriageBonusAmount: 1000000,
    hasChildAllowance: true,
    childAllowance: 350000,
    childAllowancePerChild: 350000,
    hasTurbanAllowance: true,
    turbanAllowance: 500000,
    clericalHabitBonus: 500000,
    hasHousingAllowance: true,
    housingAllowanceRented: 600000,
    housingAllowanceDorm: 250000,
    housingSubsidy: 500000,
    studyBonusEnabled: true,
    studyBonusBase: 'mandatory',
    studyBonusTiered: false,
    studyBonusTiers: [
      { id: '1', stepNumber: 1, minMinutes: 60, maxMinutes: 120, amount: 50000 },
      { id: '2', stepNumber: 2, minMinutes: 120, maxMinutes: 240, amount: 80000 },
      { id: '3', stepNumber: 3, minMinutes: 240, maxMinutes: 360, amount: 120000 }
    ],
    studyBonusThresholdMinutes: 60,
    studyBonusCalculationType: 'per_hour',
    studyBonusPerHour: 30000,
    studyBonusRatePerHour: 30000,
    studyBonusFixedAmount: 150000,
    studyPenaltyEnabled: true,
    studyPenaltyBase: 'mandatory',
    studyPenaltyTiered: false,
    studyPenaltyTiers: [
      { id: '1', stepNumber: 1, minMinutes: 60, maxMinutes: 120, amount: 40000 },
      { id: '2', stepNumber: 2, minMinutes: 120, maxMinutes: 240, amount: 70000 },
      { id: '3', stepNumber: 3, minMinutes: 240, maxMinutes: 360, amount: 100000 }
    ],
    studyPenaltyThreshold: 'below_mandatory',
    studyPenaltyCalculationType: 'per_hour',
    studyPenaltyPerHour: 25000,
    studyPenaltyRatePerHour: 25000,
    studyPenaltyFixedAmount: 100000,
    absenceDeductionEnabled: true,
    absenceDeductionMode: 'unexcused_only',
    absencePenaltyUnexcusedType: 'fixed',
    absencePenaltyPerSession: 90000,
    absencePenaltyUnexcusedAmount: 90000,
    absencePenaltyUnexcusedPercent: 4,
    absencePenaltyExcusedAmount: 25000,
    financeLateRuleEnabled: true,
    financeLateThresholdMinutes: 5,
    financeLateRuleMode: 'direct_absence',
    financeLateToAbsenceRatio: 3,
    counselingGradeABonus: 30000,
    counselingGradeBBonus: 15000,
    counselingGradeCBonus: 0,
    counselingGradeDBonus: 0,
    dailyLunchCost: 45000,
    lunchCostPerDay: 45000,
    deductActiveLoans: true,
    defaultLoanInstallment: 300000,
    deductFundContribution: true,
    defaultFundContribution: 100000,
    deductClaims: true,
    enabledClaimCategoryIds: [],
    enableGeneralIncentive: false,
    generalIncentiveType: 'fixed',
    generalIncentiveAmount: 200000,
    generalIncentivePercent: 5,
    generalIncentiveTitle: 'پاداش تشویقی عمومی ماهانه',
    updatedAt: new Date().toISOString()
  });

  // Table view mode: 'detailed' (default) or 'compact'
  const [isCompactView, setIsCompactView] = useState(false);

  // Dual Reporting Mode: 'upper_management' (صورت‌وضعیت تفکیکی بالادستی و حواله‌ها) | 'internal_detailed' (گزارش تفصیلی داخلی با اصلاحات دستی)
  const [reportViewMode, setReportViewMode] = useState<'upper_management' | 'internal_detailed'>('internal_detailed');

  // Collections for Lunch, Meals, Claims, Destination Accounts, and Education Reports
  const [lunchItems, setLunchItems] = useState<StudentLunchItem[]>([]);
  const [mealReservations, setMealReservations] = useState<StudentMealReservation[]>([]);
  const [mealPeriods, setMealPeriods] = useState<MealReservationPeriod[]>([]);
  const [claimsList, setClaimsList] = useState<StudentClaimRecord[]>([]);
  const [claimCategories, setClaimCategories] = useState<FinanceClaimCategory[]>([]);
  const [destinationAccounts, setDestinationAccounts] = useState<FinanceDestinationAccount[]>([]);
  const [educationReports, setEducationReports] = useState<EducationFinancialReport[]>([]);
  const [studyDailyEntries, setStudyDailyEntries] = useState<StudyDailyEntry[]>([]);

  // Modals
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isNewPeriodModalOpen, setIsNewPeriodModalOpen] = useState(false);
  const [selectedSlipDetail, setSelectedSlipDetail] = useState<TuitionCalculationBreakdown | null>(null);
  const [editingProfileStudent, setEditingProfileStudent] = useState<Student | null>(null);
  const [isGeneralPrintOpen, setIsGeneralPrintOpen] = useState(false);
  const [isUpperManagementPrintOpen, setIsUpperManagementPrintOpen] = useState(false);

  // Targeted Calculation Scope & Debt Detail Modals
  const [calcScopeMode, setCalcScopeMode] = useState<'all' | 'grade' | 'individual'>('all');
  const [selectedCalcGrade, setSelectedCalcGrade] = useState<string>('پایه ۷');
  const [selectedCalcStudentId, setSelectedCalcStudentId] = useState<string>('');
  const [isFinalizeWarningModalOpen, setIsFinalizeWarningModalOpen] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const [selectedStudentForDebtDetail, setSelectedStudentForDebtDetail] = useState<any | null>(null);
  const [newDebtTitle, setNewDebtTitle] = useState('');
  const [newDebtAmount, setNewDebtAmount] = useState('');
  const [newDebtMonthly, setNewDebtMonthly] = useState('');
  const [newDebtCategory, setNewDebtCategory] = useState('سایر بدهی‌ها');
  
  // New Period Form (21st to 20th default cycle)
  const [newPeriodTitle, setNewPeriodTitle] = useState(defaultCycle.title);
  const [newPeriodStartDate, setNewPeriodStartDate] = useState(defaultCycle.startDate);
  const [newPeriodEndDate, setNewPeriodEndDate] = useState(defaultCycle.endDate);

  // Redesigned Finance-Only Override & Draft State (strictly isolated from other modules)
  const [workspaceStep, setWorkspaceStep] = useState<'review' | 'calculate'>('review');
  const [financeOverrides, setFinanceOverrides] = useState<Record<string, FinanceStudentOverride>>({});
  const [appliedEducationReportIds, setAppliedEducationReportIds] = useState<string[]>([]);
  const [activeDraftPeriodId, setActiveDraftPeriodId] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | undefined>(undefined);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [dossierStudentId, setDossierStudentId] = useState<string | null>(null);

  // Temporary edit profile states
  const [profIsMarried, setProfIsMarried] = useState(false);
  const [profChildren, setProfChildren] = useState(0);
  const [profIsRobed, setProfIsRobed] = useState(false);
  const [profLivingStatus, setProfLivingStatus] = useState<'پدری' | 'خوابگاه' | 'اجاره ای' | 'شخصی' | 'سایر'>('پدری');
  const [profLunchDays, setProfLunchDays] = useState(20);
  const [profFundContribution, setProfFundContribution] = useState(100000);
  const [profLoanInstallment, setProfLoanInstallment] = useState(0);
  const [profBankAccount, setProfBankAccount] = useState('');
  const [profBankSheba, setProfBankSheba] = useState('');
  const [profBankName1, setProfBankName1] = useState('');
  const [profBankAccount2, setProfBankAccount2] = useState('');
  const [profBankSheba2, setProfBankSheba2] = useState('');
  const [profBankName2, setProfBankName2] = useState('');
  const [profActiveDepositAccount, setProfActiveDepositAccount] = useState<'account1' | 'account2' | 'both'>('account1');
  const [profManualAdjustment, setProfManualAdjustment] = useState<number>(0);
  const [profManualAdjustmentReason, setProfManualAdjustmentReason] = useState<string>('');
  const [selectedEduReportForPreview, setSelectedEduReportForPreview] = useState<EducationFinancialReport | null>(null);

  // Primary Page View Mode: 'initial_home' (صفحه آغازین دو گزینه‌ای) | 'active_period' (محیط ایجاد دوره و محاسبه شهریه) | 'archived_periods' (مشاهده دوره‌های شهریه {بایگانی})
  const [pageMode, setPageMode] = useState<'initial_home' | 'active_period' | 'archived_periods'>('initial_home');

  // Manual Overrides state per student (indexed by studentId)
  const [studentOverrides, setStudentOverrides] = useState<Record<string, {
    manualAdjustmentAmount?: number;
    manualAdjustmentReason?: string;
    overrideStudyBonus?: number;
    ignoreAbsencePenalty?: boolean;
    overrideBaseTuition?: number;
  }>>({});

  // Active student being edited in the overrides modal
  const [editingOverrideStudentId, setEditingOverrideStudentId] = useState<string | null>(null);

  // Active selected archived period for viewing details
  const [selectedArchivedPeriod, setSelectedArchivedPeriod] = useState<TuitionPeriod | null>(null);
  const [isArchivedCompactView, setIsArchivedCompactView] = useState(false);
  const [archivedSearchQuery, setArchivedSearchQuery] = useState('');
  const [archivedGradeFilter, setArchivedGradeFilter] = useState('all');
  const [isArchivedModified, setIsArchivedModified] = useState(false);

  const handleAddDebtDetail = async () => {
    if (!selectedStudentForDebtDetail) return;
    if (!newDebtTitle.trim() || !newDebtAmount.trim()) {
      showToast('لطفاً عنوان و مبلغ کل بدهی را وارد نمایید.');
      return;
    }
    const total = Number(newDebtAmount);
    const monthly = Number(newDebtMonthly || (total / 5).toFixed(0));
    if (isNaN(total) || total <= 0) {
      showToast('مبلغ کل بدهی باید یک عدد مثبت باشد.');
      return;
    }

    const newClaim: any = {
      id: `clm_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      studentId: selectedStudentForDebtDetail.studentId,
      studentName: selectedStudentForDebtDetail.studentName,
      claimTitle: newDebtTitle.trim(),
      totalDebtAmount: total,
      remainingAmount: total,
      monthlyDeductionAmount: monthly,
      status: 'active',
      destinationAccountTitle: newDebtCategory,
      destinationAccountId: 'cultural_account',
      targetType: 'student',
      created_at: new Date().toISOString()
    };

    try {
      await localDb.addDoc('student_claims', newClaim);
      try {
        await localDb.addDoc('finance_student_claims', newClaim);
      } catch (e) {}
      setClaimsList(prev => [...prev, newClaim]);
      setNewDebtTitle('');
      setNewDebtAmount('');
      setNewDebtMonthly('');
      showToast(`بدهی جدید برای ${resolveStudentDisplayNameFromList(students, selectedStudentForDebtDetail.studentId, selectedStudentForDebtDetail.studentName)} با موفقیت ثبت شد.`);
    } catch (e: any) {
      showToast(`خطا در ثبت بدهی: ${e?.message || 'مشکل در ذخیره‌سازی ابری'}`);
    }
  };

  const handleDeleteDebtDetail = async (claimId: string) => {
    if (!window.confirm('آیا از حذف این بدهی مطمئن هستید؟')) return;
    try {
      await localDb.deleteDoc('student_claims', claimId);
      try {
        await localDb.deleteDoc('finance_student_claims', claimId);
      } catch (e) {}
      setClaimsList(prev => prev.filter(c => c.id !== claimId));
      showToast('بدهی مورد نظر با موفقیت حذف شد.');
    } catch (e: any) {
      showToast(`خطا در حذف بدهی: ${e?.message || 'مشکل در ذخیره‌سازی ابری'}`);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  // Load all required collections
  const loadAllData = async (isInitial = false) => {
    if (isInitial) {
      setIsLoading(true);
    }
    try {
      const [
        studs, 
        profs, 
        settList, 
        atts, 
        pLogs, 
        sPeriods, 
        cGrades, 
        lns, 
        tPeriods,
        lnchItems,
        mRes,
        mPer,
        cRecs1,
        cRecs2,
        cCats,
        dAccs,
        eduReports,
        sDailyEntries,
        attSettingsList,
        holidaysList
      ] = await Promise.all([
        localDb.getDocs<Student>('students'),
        localDb.getDocs<StudentFinancialProfile>('student_financial_profiles'),
        localDb.getDocs<TuitionCalculationSettings>('tuition_settings'),
        localDb.getDocs<AttendanceSessionLog>('attendance'),
        localDb.getDocs<PeriodicStudyLog>('periodic_study_logs'),
        localDb.getDocs<StudyPeriod>('study_periods'),
        localDb.getDocs<CounselingSessionGrade>('counseling_session_grades'),
        localDb.getDocs('finance_loans'),
        localDb.getDocs<TuitionPeriod>('tuition_periods'),
        localDb.getDocs<StudentLunchItem>('finance_lunch_students'),
        localDb.getDocs<StudentMealReservation>('meal_reservations'),
        localDb.getDocs<MealReservationPeriod>('meal_reservation_periods'),
        localDb.getDocs<StudentClaimRecord>('finance_student_claims'),
        localDb.getDocs<StudentClaimRecord>('student_claims'),
        localDb.getDocs<FinanceClaimCategory>('finance_claim_categories'),
        localDb.getDocs<FinanceDestinationAccount>('finance_destination_accounts'),
        localDb.getDocs<EducationFinancialReport>('education_financial_reports'),
        localDb.getDocs<StudyDailyEntry>('study_daily_entries'),
        localDb.getDocs<AttendanceSettings>('attendance_settings'),
        localDb.getDocs<AcademicHolidayItem>('academic_holidays')
      ]);

      setStudents(studs || []);
      setProfiles(profs || []);
      if (settList && settList.length > 0) {
        setSettings(prev => ({ ...prev, ...settList[0] }));
      }
      setAttendanceLogs(atts || []);
      setAttendanceSettings(attSettingsList && attSettingsList.length > 0 ? attSettingsList[0] : null);
      setAcademicHolidays(holidaysList || []);
      setStudyLogs(pLogs || []);
      setStudyPeriods(sPeriods || []);
      setCounselingGrades(cGrades || []);
      setLoans(lns || []);
      setTuitionPeriods(tPeriods || []);
      setLunchItems(lnchItems || []);
      setMealReservations(mRes || []);
      setMealPeriods(mPer || []);
      setStudyDailyEntries(sDailyEntries || []);

      // Merge claims from both collections seamlessly
      const mergedClaimsMap = new Map<string, StudentClaimRecord>();
      (cRecs1 || []).forEach(c => mergedClaimsMap.set(c.id, c));
      (cRecs2 || []).forEach(c => mergedClaimsMap.set(c.id, c));
      setClaimsList(Array.from(mergedClaimsMap.values()));

      setClaimCategories(cCats || []);
      setDestinationAccounts(dAccs || []);
      setEducationReports(eduReports || []);
    } catch (err) {
      console.error('Error loading finance data:', err);
    } finally {
      if (isInitial) {
        setIsLoading(false);
      }
    }
  };

  const [isRefreshingCounseling, setIsRefreshingCounseling] = useState(false);
  const [isRefreshingAttendance, setIsRefreshingAttendance] = useState(false);

  const refreshAttendanceFromCloud = useCallback(async (showFeedback = false) => {
    if (showFeedback) setIsRefreshingAttendance(true);
    try {
      await Promise.all([
        localDb.syncCollectionFromCloud('attendance', true).catch(() => {}),
        localDb.syncCollectionFromCloud('attendance_settings', true).catch(() => {}),
        localDb.syncCollectionFromCloud('academic_holidays', true).catch(() => {})
      ]);
      const [freshAtts, freshAttSettings, freshHolidays] = await Promise.all([
        localDb.getDocs<AttendanceSessionLog>('attendance'),
        localDb.getDocs<AttendanceSettings>('attendance_settings'),
        localDb.getDocs<AcademicHolidayItem>('academic_holidays')
      ]);
      setAttendanceLogs(freshAtts || []);
      setAttendanceSettings(freshAttSettings && freshAttSettings.length > 0 ? freshAttSettings[0] : null);
      setAcademicHolidays(freshHolidays || []);
      if (showFeedback) {
        showToast(`آمار حضور و غیاب از سرور بروزرسانی شد (${(freshAtts || []).length} جلسه).`);
      }
    } catch (err) {
      console.warn('Error refreshing attendance data:', err);
    } finally {
      if (showFeedback) setIsRefreshingAttendance(false);
    }
  }, []);

  const normalizeCounselingGradeDate = useCallback((raw?: string): string => {
    if (!raw) return '';
    const trimmed = String(raw).trim();
    if (!trimmed) return '';
    // Handle ISO Gregorian timestamps (e.g., 2026-04-12T...) if present in legacy rows
    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
      const parsed = new Date(trimmed);
      if (!isNaN(parsed.getTime())) {
        return normalizeShamsiDateStr(dateToShamsi(parsed));
      }
    }
    return normalizeShamsiDateStr(trimmed);
  }, []);

  const mergeCounselingSources = useCallback((primary: CounselingSessionGrade[] = [], legacy: CounselingSessionGrade[] = []): CounselingSessionGrade[] => {
    const byId = new Map<string, CounselingSessionGrade>();
    [...legacy, ...primary].forEach(item => {
      if (!item || !item.id) return;
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
      } else {
        const curTs = new Date(item.updatedAt || item.createdAt || 0).getTime();
        const prevTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
        if (curTs >= prevTs) {
          byId.set(item.id, item);
        }
      }
    });
    return Array.from(byId.values());
  }, []);

  const refreshCounselingGradesFromCloud = useCallback(async (showFeedback = false) => {
    if (showFeedback) setIsRefreshingCounseling(true);
    try {
      await localDb.syncCollectionFromCloud('counseling_session_grades', true).catch(() => {});
      const [freshPrimary, freshLegacy] = await Promise.all([
        localDb.getDocs<CounselingSessionGrade>('counseling_session_grades'),
        localDb.getDocs<CounselingSessionGrade>('counseling_grades' as any).catch(() => [] as CounselingSessionGrade[])
      ]);
      const merged = mergeCounselingSources(freshPrimary || [], freshLegacy || []);
      setCounselingGrades(merged);
      if (showFeedback) {
        showToast(`اطلاعات ارزیابی کلاس‌های مشاوره بروزرسانی شد (${merged.length} رکورد).`);
      }
    } catch (err) {
      console.warn('Error refreshing counseling grades:', err);
    } finally {
      if (showFeedback) setIsRefreshingCounseling(false);
    }
  }, [mergeCounselingSources]);

  useEffect(() => {
    loadAllData(true);
    // Explicitly hydrate counseling evaluations and attendance from authoritative server cache (non-blocking)
    refreshCounselingGradesFromCloud(false);
    refreshAttendanceFromCloud(false);

    let debounceTimer: any = null;
    const unsub = localDb.subscribe(() => {
      // Debounce background refreshes so UI never flickers or re-mounts
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        loadAllData(false);
      }, 300);
    });

    const handleCounselingEvent = (e: any) => {
      if (!e?.detail || e.detail.collection === 'counseling_session_grades' || e.detail.collection === 'counseling_grades' || e.detail.collection === 'all') {
        refreshCounselingGradesFromCloud(false);
      }
      if (!e?.detail || e.detail.collection === 'attendance' || e.detail.collection === 'attendance_settings' || e.detail.collection === 'all') {
        refreshAttendanceFromCloud(false);
      }
    };
    const handleDirectCounselingEvent = () => {
      refreshCounselingGradesFromCloud(false);
    };
    const handleDirectAttendanceEvent = () => {
      refreshAttendanceFromCloud(false);
    };
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'counseling_session_grades_updated_at' || (e.key && e.key.includes('counseling_session_grades'))) {
        refreshCounselingGradesFromCloud(false);
      }
      if (e.key && (e.key.includes('attendance') || e.key.includes('attendance_settings'))) {
        refreshAttendanceFromCloud(false);
      }
    };

    window.addEventListener('app_data_change', handleCounselingEvent);
    window.addEventListener('collection_change_counseling_session_grades', handleDirectCounselingEvent);
    window.addEventListener('attendance_updated', handleDirectAttendanceEvent);
    window.addEventListener('collection_change_attendance', handleDirectAttendanceEvent);
    window.addEventListener('collection_change_attendance_settings', handleDirectAttendanceEvent);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      unsub();
      window.removeEventListener('app_data_change', handleCounselingEvent);
      window.removeEventListener('collection_change_counseling_session_grades', handleDirectCounselingEvent);
      window.removeEventListener('attendance_updated', handleDirectAttendanceEvent);
      window.removeEventListener('collection_change_attendance', handleDirectAttendanceEvent);
      window.removeEventListener('collection_change_attendance_settings', handleDirectAttendanceEvent);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [refreshCounselingGradesFromCloud, refreshAttendanceFromCloud]);

  // Save Settings Handler
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = {
      ...settings,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.fullName || currentUser?.name || currentUser?.username
    };
    setSettings(updated);
    await localDb.setDoc('tuition_settings', updated);
    setIsSettingsModalOpen(false);
    showToast('تنظیمات فرمول و مبالغ محاسبه شهریه با موفقیت ذخیره شد.');
  };

  // Study Tiers Management Helpers
  const handleAddBonusTier = () => {
    const currentTiers = settings.studyBonusTiers || [];
    if (currentTiers.length >= 5) return;
    const nextStep = currentTiers.length + 1;
    const lastTier = currentTiers[currentTiers.length - 1];
    const minMins = lastTier ? lastTier.maxMinutes : 60;
    const maxMins = minMins + 60;
    const newTier: StudyTier = {
      id: `tier_b_${Date.now()}_${nextStep}`,
      stepNumber: nextStep,
      minMinutes: minMins,
      maxMinutes: maxMins,
      amount: 50000 * nextStep
    };
    setSettings({
      ...settings,
      studyBonusTiers: [...currentTiers, newTier]
    });
  };

  const handleRemoveBonusTier = (index: number) => {
    const currentTiers = [...(settings.studyBonusTiers || [])];
    currentTiers.splice(index, 1);
    const updated = currentTiers.map((t, idx) => ({ ...t, stepNumber: idx + 1 }));
    setSettings({ ...settings, studyBonusTiers: updated });
  };

  const handleUpdateBonusTier = (index: number, field: keyof StudyTier, value: number) => {
    const currentTiers = [...(settings.studyBonusTiers || [])];
    if (currentTiers[index]) {
      currentTiers[index] = { ...currentTiers[index], [field]: value };
      setSettings({ ...settings, studyBonusTiers: currentTiers });
    }
  };

  const handleAddPenaltyTier = () => {
    const currentTiers = settings.studyPenaltyTiers || [];
    if (currentTiers.length >= 5) return;
    const nextStep = currentTiers.length + 1;
    const lastTier = currentTiers[currentTiers.length - 1];
    const minMins = lastTier ? lastTier.maxMinutes : 60;
    const maxMins = minMins + 60;
    const newTier: StudyTier = {
      id: `tier_p_${Date.now()}_${nextStep}`,
      stepNumber: nextStep,
      minMinutes: minMins,
      maxMinutes: maxMins,
      amount: 40000 * nextStep
    };
    setSettings({
      ...settings,
      studyPenaltyTiers: [...currentTiers, newTier]
    });
  };

  const handleRemovePenaltyTier = (index: number) => {
    const currentTiers = [...(settings.studyPenaltyTiers || [])];
    currentTiers.splice(index, 1);
    const updated = currentTiers.map((t, idx) => ({ ...t, stepNumber: idx + 1 }));
    setSettings({ ...settings, studyPenaltyTiers: updated });
  };

  const handleUpdatePenaltyTier = (index: number, field: keyof StudyTier, value: number) => {
    const currentTiers = [...(settings.studyPenaltyTiers || [])];
    if (currentTiers[index]) {
      currentTiers[index] = { ...currentTiers[index], [field]: value };
      setSettings({ ...settings, studyPenaltyTiers: currentTiers });
    }
  };

  // Save Student Profile Handler
  const handleSaveStudentProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfileStudent) return;
    const sid = editingProfileStudent.id;

    const existingProf = profiles.find(p => p.studentId === sid) || {
      studentId: sid,
      studentName: editingProfileStudent.name,
      nationalId: editingProfileStudent.nationalId
    };

    const updatedProfile: StudentFinancialProfile = {
      ...existingProf,
      isMarried: profIsMarried,
      maritalStatus: profIsMarried ? 'متاهل' : 'مجرد',
      childrenCount: profChildren,
      isRobed: profIsRobed,
      isTammam: profIsRobed,
      livingStatus: profLivingStatus,
      monthlyLunchDays: profLunchDays,
      lunchDaysCount: profLunchDays,
      fundContribution: profFundContribution,
      fundContributionMonthly: profFundContribution,
      activeLoanInstallment: profLoanInstallment,
      updatedAt: new Date().toISOString()
    };

    // STRICT READ-ONLY ISOLATION: never write back to 'students' collection!
    await localDb.setDoc('student_financial_profiles', {
      ...updatedProfile,
      ...(profBankAccount ? { bankAccount: profBankAccount } : {}),
      ...(profBankSheba ? { bankSheba: profBankSheba } : {})
    });

    setProfiles(prev => {
      const idx = prev.findIndex(p => p.studentId === sid);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = updatedProfile;
        return copy;
      }
      return [...prev, updatedProfile];
    });

    // Sync into current Finance override snapshot without touching Education data
    setFinanceOverrides(prev => ({
      ...prev,
      [sid]: {
        ...(prev[sid] || {}),
        isMarried: profIsMarried,
        childrenCount: profChildren,
        isRobed: profIsRobed,
        livingStatus: profLivingStatus,
        lunchCount: profLunchDays,
        fundContribution: profFundContribution,
        loanInstallment: profLoanInstallment
      }
    }));
    showToast(`اطلاعات مالی و محاسباتی ${editingProfileStudent.name} فقط در بخش مالی ذخیره گردید.`);
    setEditingProfileStudent(null);
  };

  // Open Edit Profile Modal
  const openEditProfile = (student: Student) => {
    const prof = profiles.find(p => p.studentId === student.id);
    setEditingProfileStudent(student);
    setProfIsMarried(student.maritalStatus === 'متاهل' || !!prof?.isMarried);
    setProfChildren(student.childrenCount || prof?.childrenCount || 0);
    setProfIsRobed(student.tammomStatus === 'معمم' || !!prof?.isRobed || !!prof?.isTammam);
    setProfLivingStatus(student.livingStatus || prof?.livingStatus || 'پدری');
    setProfLunchDays(prof?.monthlyLunchDays ?? prof?.lunchDaysCount ?? 20);
    setProfFundContribution(prof?.fundContributionMonthly ?? prof?.fundContribution ?? settings.defaultFundContribution ?? 100000);
    setProfLoanInstallment(prof?.activeLoanInstallment ?? 0);
    setProfBankAccount(student.bankAccount1 || '');
    setProfBankSheba(student.bankSheba1 || '');
  };

  // -------------------------------------------------------------
  // Data Aggregation in Selected Window [startDate, endDate]
  // -------------------------------------------------------------

  // -------------------------------------------------------------
  // Read-Only Aggregations via tuitionEngine.ts (Zero Fake Fallbacks)
  // -------------------------------------------------------------
  const attendanceAggregations = useMemo(
    () => aggregateAttendanceForTuition(
      students,
      attendanceLogs,
      attendanceSettings,
      academicHolidays,
      startDate,
      endDate,
      settings
    ),
    [students, attendanceLogs, attendanceSettings, academicHolidays, startDate, endDate, settings]
  );

  const studyAggregationResult = useMemo(
    () => aggregateStudyForTuition(
      students,
      studyPeriods,
      studyDailyEntries,
      studyLogs,
      startDate,
      endDate
    ),
    [students, studyPeriods, studyDailyEntries, studyLogs, startDate, endDate]
  );

  const counselingAggregations = useMemo(
    () => aggregateCounselingForTuition(
      students,
      counselingGrades,
      startDate,
      endDate
    ),
    [students, counselingGrades, startDate, endDate]
  );

  const mealAggregations = useMemo(
    () => aggregateMealsForTuition(
      students,
      mealPeriods,
      mealReservations,
      lunchItems,
      startDate,
      endDate,
      settings
    ),
    [students, mealPeriods, mealReservations, lunchItems, startDate, endDate, settings]
  );

  const uniqueGrades = useMemo(() => {
    const gSet = new Set<string>();
    students.forEach(s => {
      if (s.grade) gSet.add(s.grade);
    });
    return Array.from(gSet).sort((a, b) => a.localeCompare(b, 'fa', { numeric: true }));
  }, [students]);

  const allStudentsOptions = useMemo(() => {
    return [...students]
      .sort(compareStudentsByLastName)
      .map(s => ({
        id: s.id,
        label: `${formatStudentDisplayName(s)} (${s.grade || 'بدون پایه'})`
      }));
  }, [students]);

  // Review list (filtered by grade & search only, ignoring calc scope)
  const reviewFilteredStudents = useMemo(() => {
    return [...students].filter(s => {
      if (gradeFilter !== 'all' && s.grade !== gradeFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const matchName = s.name?.toLowerCase().includes(q) || formatStudentDisplayName(s).toLowerCase().includes(q);
        const matchNat = s.nationalId?.includes(q);
        const matchInst = s.instituteCode?.includes(q);
        if (!matchName && !matchNat && !matchInst) return false;
      }
      return true;
    }).sort(compareStudentsByLastName);
  }, [students, gradeFilter, searchQuery]);

  // Calculation Scope list (respects all / grade / individual in Step 2)
  const scopedStudents = useMemo(() => {
    return reviewFilteredStudents.filter(s => {
      if (workspaceStep === 'calculate') {
        if (calcScopeMode === 'grade' && selectedCalcGrade && s.grade !== selectedCalcGrade) return false;
        if (calcScopeMode === 'individual' && selectedCalcStudentId && s.id !== selectedCalcStudentId) return false;
      }
      return true;
    });
  }, [reviewFilteredStudents, workspaceStep, calcScopeMode, selectedCalcGrade, selectedCalcStudentId]);

  // Compute full rows for all review students (also used by drawer & Step 1)
  const allReviewRows: TuitionRowComputed[] = useMemo(() => {
    return reviewFilteredStudents.map(student => {
      const prof = profiles.find(p => p.studentId === student.id);
      const ov = financeOverrides[student.id];
      const att = attendanceAggregations[student.id] || {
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
      const study = studyAggregationResult.byStudent[student.id] || {
        byPeriodMinutes: {},
        totalMinutes: 0,
        warningIssued: false
      };
      const counseling = counselingAggregations[student.id] || {
        countA: 0,
        countB: 0,
        countC: 0,
        countD: 0,
        countAbsence: 0,
        total: 0
      };
      const meals = mealAggregations[student.id] || {
        lunchCount: 0,
        dinnerCount: 0,
        kitchenAmount: 0,
        source: 'none' as const
      };
      return computeTuitionRow({
        student,
        profile: prof,
        override: ov,
        attendance: att,
        study,
        studyPeriods: studyAggregationResult.periods,
        totalMandatoryStudyMinutes: studyAggregationResult.totalMandatoryMinutes,
        avgStudyMinutes: studyAggregationResult.averageMinutes,
        counseling,
        meals,
        loans,
        claims: claimsList,
        destinationAccounts,
        settings,
        periodTitle: newPeriodTitle
      });
    });
  }, [
    reviewFilteredStudents,
    profiles,
    financeOverrides,
    attendanceAggregations,
    studyAggregationResult,
    counselingAggregations,
    mealAggregations,
    loans,
    claimsList,
    destinationAccounts,
    settings,
    newPeriodTitle
  ]);

  const scopedRows: TuitionRowComputed[] = useMemo(() => {
    const allowedIds = new Set(scopedStudents.map(s => s.id));
    return allReviewRows.filter(r => allowedIds.has(r.student.id));
  }, [allReviewRows, scopedStudents]);

  // Keep calculatedTuitions derived from scopedRows so existing prints/exports/finalize work seamlessly
  const calculatedTuitions: TuitionCalculationBreakdown[] = useMemo(
    () => scopedRows.map(r => r.breakdown),
    [scopedRows]
  );

  const activeDossierRow = useMemo(() => {
    if (!dossierStudentId) return null;
    const existing = allReviewRows.find(r => r.student.id === dossierStudentId);
    if (existing) return existing;
    const student = students.find(s => s.id === dossierStudentId);
    if (!student) return null;
    return computeTuitionRow({
      student,
      profile: profiles.find(p => p.studentId === student.id),
      override: financeOverrides[student.id],
      attendance: attendanceAggregations[student.id] || {
        present: 0, directUnexcused: 0, excused: 0, rawLateCount: 0, qualifyingLateCount: 0,
        ignoredLateCount: 0, lateMinutesTotal: 0, lateConvertedAbsences: 0, effectiveUnexcused: 0,
        unspecified: 0, warningCount: 0, totalSessions: 0
      },
      study: studyAggregationResult.byStudent[student.id] || { byPeriodMinutes: {}, totalMinutes: 0, warningIssued: false },
      studyPeriods: studyAggregationResult.periods,
      totalMandatoryStudyMinutes: studyAggregationResult.totalMandatoryMinutes,
      avgStudyMinutes: studyAggregationResult.averageMinutes,
      counseling: counselingAggregations[student.id] || { countA: 0, countB: 0, countC: 0, countD: 0, countAbsence: 0, total: 0 },
      meals: mealAggregations[student.id] || { lunchCount: 0, dinnerCount: 0, kitchenAmount: 0, source: 'none' },
      loans,
      claims: claimsList,
      destinationAccounts,
      settings,
      periodTitle: newPeriodTitle
    });
  }, [
    dossierStudentId, allReviewRows, students, profiles, financeOverrides,
    attendanceAggregations, studyAggregationResult, counselingAggregations,
    mealAggregations, loans, claimsList, destinationAccounts, settings, newPeriodTitle
  ]);

  // Aggregate Metrics for Current Calculation
  const totalGrossTuitionSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.grossEarnedTuition || 0), 0), [calculatedTuitions]);
  const totalKitchenTransferSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.kitchenTransferAmount || 0), 0), [calculatedTuitions]);
  const totalQardFundTransferSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.qardFundTransferAmount || 0), 0), [calculatedTuitions]);
  const totalResearchTransferSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.researchTransferAmount || 0), 0), [calculatedTuitions]);
  const totalEducationTransferSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.educationTransferAmount || 0), 0), [calculatedTuitions]);
  const totalCulturalTransferSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.culturalTransferAmount || 0), 0), [calculatedTuitions]);
  const totalOtherTransferSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.otherTransferAmount || 0), 0), [calculatedTuitions]);
  const totalNetPayoutSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.netPayableTuition || 0), 0), [calculatedTuitions]);
  const totalType2DeductionsSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.type2DeductionsTotal || 0), 0), [calculatedTuitions]);
  const totalType1DeductionsSum = useMemo(() => calculatedTuitions.reduce((acc, curr) => acc + (curr.type1DeductionsTotal || 0), 0), [calculatedTuitions]);

  const isFinancialReconciled = totalGrossTuitionSum === (
    totalNetPayoutSum +
    totalKitchenTransferSum +
    totalQardFundTransferSum +
    totalResearchTransferSum +
    totalEducationTransferSum +
    totalCulturalTransferSum +
    totalOtherTransferSum
  );

  // Separate drafts from finalized archived periods (strict backward compatibility)
  const draftPeriods = useMemo(() => tuitionPeriods.filter(p => p.status === 'draft'), [tuitionPeriods]);
  const archivedPeriods = useMemo(() => tuitionPeriods.filter(p => p.status !== 'draft'), [tuitionPeriods]);

  const transferSummaries: FinanceTransferBucketSummary[] = useMemo(() => {
    const map = new Map<FinanceTransferBucketKey, FinanceTransferBucketSummary>();
    calculatedTuitions.forEach(c => {
      (c.transferBuckets || []).forEach(b => {
        const existing = map.get(b.bucketKey);
        if (!existing) {
          map.set(b.bucketKey, { ...b });
        } else {
          existing.amount += b.amount;
        }
      });
    });
    return Array.from(map.values()).filter(b => b.amount > 0);
  }, [calculatedTuitions]);

  // Finance-Only Override Helpers
  const handleUpdateOverride = useCallback((studentId: string, patch: Partial<FinanceStudentOverride>) => {
    setFinanceOverrides(prev => {
      const next = { ...(prev[studentId] || {}), ...patch };
      (Object.keys(next) as Array<keyof FinanceStudentOverride>).forEach(k => {
        if (next[k] === undefined) delete next[k];
      });
      if (Object.keys(next).length === 0) {
        const copy = { ...prev };
        delete copy[studentId];
        return copy;
      }
      return { ...prev, [studentId]: next };
    });
  }, []);

  const handleResetStudentOverrides = useCallback((studentId: string) => {
    setFinanceOverrides(prev => {
      const copy = { ...prev };
      delete copy[studentId];
      return copy;
    });
    showToast('ویرایش‌های مالی این طلبه به مقادیر اصلی سامانه بازگردانده شد.');
  }, []);

  const handleShiftCycle = useCallback((offsetMonths: number) => {
    const cycle = getDefaultTuitionCycle(offsetMonths);
    setStartDate(cycle.startDate);
    setEndDate(cycle.endDate);
    setNewPeriodStartDate(cycle.startDate);
    setNewPeriodEndDate(cycle.endDate);
    setNewPeriodTitle(cycle.title);
  }, []);

  const handleResetCurrentCycle = useCallback(() => {
    handleShiftCycle(0);
    showToast('بازه محاسبه به دوره پیش‌فرض ۲۱ تا ۲۰ تنظیم شد.');
  }, [handleShiftCycle]);

  const handleSaveDraft = async () => {
    if (!newPeriodTitle.trim()) {
      showToast('لطفاً عنوان دوره را وارد نمایید.');
      return;
    }
    setIsSavingDraft(true);
    try {
      const draftId = activeDraftPeriodId || `draft-${Date.now()}`;
      const nowIso = new Date().toISOString();
      const draftDoc: TuitionPeriod = {
        id: draftId,
        title: newPeriodTitle,
        startDate,
        endDate,
        status: 'draft',
        totalStudentsCalculated: allReviewRows.length,
        totalPayoutAmount: allReviewRows.reduce((a, r) => a + (r.breakdown.netPayableTuition || 0), 0),
        calculations: allReviewRows.map(r => r.breakdown),
        financeOverrides,
        appliedEducationReportIds,
        transferSummaries,
        createdAt: tuitionPeriods.find(p => p.id === draftId)?.createdAt || nowIso,
        createdByName: currentUser?.fullName || currentUser?.name || currentUser?.username,
        updatedAt: nowIso
      };
      await localDb.setDoc('tuition_periods', draftDoc);
      setActiveDraftPeriodId(draftId);
      setDraftSavedAt(nowIso);
      setTuitionPeriods(prev => {
        const idx = prev.findIndex(p => p.id === draftId);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = draftDoc;
          return copy;
        }
        return [draftDoc, ...prev];
      });
      showToast(`پیش‌نویس دوره «${newPeriodTitle}» با موفقیت ذخیره شد (بدون تغییر اطلاعات سایر بخش‌ها).`);
    } catch (err: any) {
      showToast(`خطا در ذخیره پیش‌نویس: ${err?.message || 'مشکل در ارتباط با سرور'}`);
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleResumeDraft = (period: TuitionPeriod) => {
    setActiveDraftPeriodId(period.id);
    setNewPeriodTitle(period.title);
    setStartDate(period.startDate);
    setEndDate(period.endDate);
    setNewPeriodStartDate(period.startDate);
    setNewPeriodEndDate(period.endDate);
    setFinanceOverrides(period.financeOverrides || {});
    setAppliedEducationReportIds(period.appliedEducationReportIds || []);
    setDraftSavedAt(period.updatedAt || period.createdAt);
    setWorkspaceStep('review');
    setPageMode('active_period');
    refreshCounselingGradesFromCloud(false);
    refreshAttendanceFromCloud(false);
    showToast(`پیش‌نویس «${period.title}» با موفقیت بازیابی شد.`);
  };

  const handleDeleteDraft = async (periodId: string, title: string) => {
    if (!window.confirm(`آیا از حذف پیش‌نویس «${title}» اطمینان دارید؟`)) return;
    await localDb.deleteDoc('tuition_periods', periodId);
    setTuitionPeriods(prev => prev.filter(p => p.id !== periodId));
    if (activeDraftPeriodId === periodId) {
      setActiveDraftPeriodId(null);
      setDraftSavedAt(undefined);
    }
    showToast(`پیش‌نویس «${title}» حذف شد.`);
  };

  // Pending Education Reports from Education Manager (sent or approved, not yet applied)
  const pendingEduReports = useMemo(() => {
    return (educationReports || []).filter(r => r.status === 'sent' || r.status === 'reviewed');
  }, [educationReports]);

  // Apply Education Financial Report strictly inside Finance overrides (ZERO writes to education_financial_reports!)
  const handleApplyEduReport = (report: EducationFinancialReport) => {
    if (appliedEducationReportIds.includes(report.id)) {
      showToast(`گزارش «${report.title}» قبلاً در این دوره اعمال شده است.`);
      return;
    }
    let appliedCount = 0;
    setFinanceOverrides(prev => {
      const next = { ...prev };
      report.items.forEach(item => {
        if (item.type === 'none' || item.amount === 0) return;
        const signedAmount = item.type === 'increase' ? Math.abs(item.amount) : -Math.abs(item.amount);
        const existing = next[item.studentId] || {};
        const prevEduAmount = Number(existing.educationAdjustmentAmount || 0);
        const newReason = item.reason || (item.type === 'increase' ? 'تشویقی آموزش' : 'کسر آموزشی');
        next[item.studentId] = {
          ...existing,
          educationAdjustmentAmount: prevEduAmount + signedAmount,
          educationAdjustmentReason: existing.educationAdjustmentReason
            ? `${existing.educationAdjustmentReason} + ${newReason}`
            : newReason
        };
        appliedCount++;
      });
      return next;
    });
    setAppliedEducationReportIds(prev => prev.includes(report.id) ? prev : [...prev, report.id]);
    showToast(`تعداد ${appliedCount} مورد تعدیل از گزارش «${report.title}» بدون تغییر در پرونده آموزش، در این دوره اعمال شد.`);
  };

  // -------------------------------------------------------------
  // Confirm Period Range & Enter Active Calculation Session
  // -------------------------------------------------------------
  const handleConfirmPeriodRange = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPeriodTitle.trim()) {
      alert('لطفاً عنوان دوره شهریه را وارد کنید.');
      return;
    }

    setActiveDraftPeriodId(null);
    setFinanceOverrides({});
    setAppliedEducationReportIds([]);
    setDraftSavedAt(undefined);
    setWorkspaceStep('review');
    setStartDate(newPeriodStartDate);
    setEndDate(newPeriodEndDate);
    setIsNewPeriodModalOpen(false);
    setPageMode('active_period');
    setCurrentSubTab('activity_info');
    refreshCounselingGradesFromCloud(false);
    refreshAttendanceFromCloud(false);
    showToast(`دوره شهریه «${newPeriodTitle}» با موفقیت تنظیم شد. اکنون می‌توانید اطلاعات طلاب را بررسی فرمایید.`);
  };

  // Finalize & Archive Current Calculation
  const handleFinalizeTuitionPeriod = async () => {
    if (!newPeriodTitle.trim()) {
      showToast('لطفاً عنوان دوره شهریه را وارد کنید.');
      return;
    }

    setIsFinalizing(true);
    try {
      const periodId = activeDraftPeriodId || `period-${Date.now()}`;
      const finalizedDoc: TuitionPeriod = {
        id: periodId,
        title: newPeriodTitle,
        startDate,
        endDate,
        status: 'finalized',
        totalStudentsCalculated: calculatedTuitions.length,
        totalPayoutAmount: totalNetPayoutSum,
        calculations: calculatedTuitions,
        financeOverrides,
        appliedEducationReportIds,
        transferSummaries,
        createdAt: tuitionPeriods.find(p => p.id === periodId)?.createdAt || new Date().toISOString(),
        createdByName: currentUser?.fullName || currentUser?.name || currentUser?.username,
        finalizedAt: new Date().toISOString(),
        finalizedByName: currentUser?.fullName || currentUser?.name || currentUser?.username,
        updatedAt: new Date().toISOString()
      };

      // 1. Save finalized period document
      await localDb.setDoc('tuition_periods', finalizedDoc);

      // 2. Prepare fund donations in bulk
      const fundDocsToSave: any[] = [];
      for (const calc of calculatedTuitions) {
        const fundAmount = calc.fundContributionDeduction || calc.fundDeduction || 0;
        if (fundAmount > 0) {
          fundDocsToSave.push({
            id: `fund-don-${calc.studentId}-${periodId}`,
            personId: calc.studentId,
            personType: 'student',
            personName: calc.studentName,
            amount: fundAmount,
            periodTitle: newPeriodTitle,
            deductionDate: getTodayShamsi(),
            isConfirmed: true,
            confirmedAt: new Date().toISOString(),
            confirmedByName: currentUser?.fullName || currentUser?.name || currentUser?.username
          });
        }
      }

      if (fundDocsToSave.length > 0) {
        await localDb.bulkPut('fund_donations', fundDocsToSave);
      }

      // 3. Deduct paid debts from claimsList and save in bulk
      const updatedClaimsMap = new Map<string, StudentClaimRecord>();
      for (const calc of calculatedTuitions) {
        const debtDeducted = (calc.culturalTransferAmount || 0) + (calc.researchTransferAmount || 0) + (calc.educationTransferAmount || 0) + (calc.otherTransferAmount || 0);
        if (debtDeducted > 0) {
          const studentClaims = claimsList.filter(c => c.studentId === calc.studentId && (c.remainingAmount || 0) > 0);
          let remDeduct = debtDeducted;
          for (const clm of studentClaims) {
            if (remDeduct <= 0) break;
            const currentRem = clm.remainingAmount ?? clm.totalDebtAmount;
            const apply = Math.min(remDeduct, currentRem);
            const updatedClm: StudentClaimRecord = {
              ...clm,
              paidAmount: (clm.paidAmount || 0) + apply,
              remainingAmount: Math.max(0, currentRem - apply),
              status: (currentRem - apply) <= 0 ? 'completed' as const : 'active' as const
            };
            updatedClaimsMap.set(updatedClm.id, updatedClm);
            remDeduct -= apply;
          }
        }
      }

      const claimsToUpdate = Array.from(updatedClaimsMap.values());
      if (claimsToUpdate.length > 0) {
        await localDb.bulkPut('student_claims', claimsToUpdate);
        try {
          await localDb.bulkPut('finance_student_claims', claimsToUpdate);
        } catch (e) {}
      }

      // 4. Deduct paid loan installments from active loans in finance_loans
      const updatedLoansMap = new Map<string, any>();
      for (const calc of calculatedTuitions) {
        const loanDeduct = calc.loanInstallmentDeduction || calc.loanDeduction || 0;
        if (loanDeduct > 0) {
          const studentLoans = loans.filter(l => l.studentId === calc.studentId && l.status === 'active' && ((l.remainingBalance ?? l.remainingAmount ?? l.amount ?? 0) > 0));
          let rem = loanDeduct;
          for (const l of studentLoans) {
            if (rem <= 0) break;
            const currentRem = l.remainingBalance ?? l.remainingAmount ?? l.amount ?? 0;
            const apply = Math.min(rem, currentRem);
            const updatedLoan = {
              ...l,
              paidInstallments: (l.paidInstallments || 0) + 1,
              remainingBalance: Math.max(0, currentRem - apply),
              status: (currentRem - apply) <= 0 ? 'settled' : 'active'
            };
            updatedLoansMap.set(l.id, updatedLoan);
            rem -= apply;
          }
        }
      }
      const loansToUpdate = Array.from(updatedLoansMap.values());
      if (loansToUpdate.length > 0) {
        await localDb.bulkPut('finance_loans', loansToUpdate);
      }

      setTuitionPeriods(prev => [finalizedDoc, ...prev.filter(p => p.id !== finalizedDoc.id)]);
      setActiveDraftPeriodId(null);
      setDraftSavedAt(undefined);
      setSelectedArchivedPeriod(finalizedDoc);
      setIsFinalizeWarningModalOpen(false);
      setPageMode('archived_periods');
      showToast(`دوره شهریه «${newPeriodTitle}» با موفقیت نهایی و در پایگاه داده ذخیره شد.`);
    } catch (err: any) {
      console.error('Error finalizing tuition period:', err);
      showToast(`خطا در ثبت نهایی دوره در پایگاه داده: ${err?.message || 'مشکل در ارتباط با سرور'}`);
    } finally {
      setIsFinalizing(false);
    }
  };

  // Delete Archived Period
  const handleDeleteArchivedPeriod = async (periodId: string, title: string) => {
    if (!window.confirm(`آیا از حذف دوره شهریه بایگانی شده «${title}» اطمینان دارید؟`)) return;
    await localDb.deleteDoc('tuition_periods', periodId);
    setTuitionPeriods(prev => prev.filter(p => p.id !== periodId));
    if (selectedArchivedPeriod?.id === periodId) {
      setSelectedArchivedPeriod(null);
    }
    showToast(`دوره بایگانی «${title}» با موفقیت حذف گردید.`);
  };

  // -------------------------------------------------------------
  // 1. Export Excel for Upper Management & Bank Transfers
  // -------------------------------------------------------------
  const handleExportUpperManagementExcel = () => {
    try {
      const rows = calculatedTuitions.map((item, index) => ({
        'ردیف': index + 1,
        'نام و نام خانوادگی طلبه': resolveStudentDisplayNameFromList(students, item.studentId, item.studentName),
        'پایه': item.grade,
        'کد ملی': item.nationalId || '-',
        'شماره شبا (بانک)': item.bankSheba || item.bankAccount || '-',
        'شهریه استحقاقی مصوب (فاکتور بالادستی)': item.grossEarnedTuition || 0,
        'کسر واریز به حساب آشپزخانه (نهار/شام)': item.kitchenTransferAmount || 0,
        'کسر واریز به مسئول پژوهش': item.researchTransferAmount || 0,
        'کسر واریز به مسئول آموزش': item.educationTransferAmount || 0,
        'کسر واریز به امور فرهنگی (عتبات/اردو)': item.culturalTransferAmount || 0,
        'کسر واریز به صندوق قرض‌الحسنه (وام/پس‌انداز)': item.qardFundTransferAmount || 0,
        'کسر واریز به سایر حساب‌ها': item.otherTransferAmount || 0,
        'جمع کسورات و حواله‌های انتقالی': item.type2DeductionsTotal || 0,
        'خالص واریزی به حساب بانکی طلبه': item.netPayableTuition || 0
      }));

      // Append Summary / Balance Row
      rows.push({
        'ردیف': 'جمع کل' as any,
        'نام و نام خانوادگی طلبه': `تعداد: ${calculatedTuitions.length} نفر`,
        'پایه': '-',
        'کد ملی': '-',
        'شماره شبا (بانک)': '-',
        'شهریه استحقاقی مصوب (فاکتور بالادستی)': totalGrossTuitionSum,
        'کسر واریز به حساب آشپزخانه (نهار/شام)': totalKitchenTransferSum,
        'کسر واریز به مسئول پژوهش': totalResearchTransferSum,
        'کسر واریز به مسئول آموزش': totalEducationTransferSum,
        'کسر واریز به امور فرهنگی (عتبات/اردو)': totalCulturalTransferSum,
        'کسر واریز به صندوق قرض‌الحسنه (وام/پس‌انداز)': totalQardFundTransferSum,
        'کسر واریز به سایر حساب‌ها': totalOtherTransferSum,
        'جمع کسورات و حواله‌های انتقالی': totalType2DeductionsSum,
        'خالص واریزی به حساب بانکی طلبه': totalNetPayoutSum
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'صورت‌وضعیت بالادستی و حواله‌ها');
      const fileName = `صورت_وضعیت_بالادستی_شهریه_${startDate.replace(/\//g, '-')}_تا_${endDate.replace(/\//g, '-')}.xlsx`;
      XLSX.writeFile(workbook, fileName);
      showToast('فایل اکسل رسمی بالادستی و حواله‌های تفکیکی با موفقیت صادر شد.');
    } catch (err) {
      console.error('Export upper management excel error:', err);
      alert('خطا در صدور فایل اکسل بالادستی.');
    }
  };

  // -------------------------------------------------------------
  // 2. Export Excel for Internal School Detailed Audit
  // -------------------------------------------------------------
  const handleExportInternalExcel = () => {
    try {
      const rows = calculatedTuitions.map((item, index) => ({
        'ردیف': index + 1,
        'نام طلبه': resolveStudentDisplayNameFromList(students, item.studentId, item.studentName),
        'پایه': item.grade,
        'کد ملی': item.nationalId || '-',
        'شماره حساب/شبا': item.bankSheba || item.bankAccount || '-',
        'وضعیت تاهل': item.maritalStatus,
        'تعداد فرزند': item.childrenCount || 0,
        'معمم': item.isTammam ? 'بله' : 'خیر',
        'سکونت': item.livingStatus || 'پدری',
        'شهریه پایه': item.baseTuition,
        'پاداش تاهل': item.maritalBonus,
        'حق اولاد': item.childAllowanceTotal,
        'پاداش تلبس': item.turbanAllowance,
        'کمک مسکن': item.housingAllowance,
        'ساعات مطالعه (دقیقه)': item.studyMinutesTotal,
        'پاداش مطالعه': item.studyBonusAmount,
        'جریمه مطالعه (نوع ۱)': item.studyPenaltyAmount,
        'غیبت غیرموجه': item.unexcusedAbsenceCount,
        'جریمه غیبت (نوع ۱)': item.absencePenaltyAmount,
        'جمع کسورات نوع ۱': item.type1DeductionsTotal || 0,
        'شهریه استحقاقی (فاکتور بالادستی)': item.grossEarnedTuition || 0,
        'کسر نهار/شام (نوع ۲)': item.kitchenTransferAmount || 0,
        'کسر مسئول پژوهش (نوع ۲)': item.researchTransferAmount || 0,
        'کسر مسئول آموزش (نوع ۲)': item.educationTransferAmount || 0,
        'کسر عتبات/اردو (نوع ۲)': item.culturalTransferAmount || 0,
        'قسط وام و صندوق (نوع ۲)': item.qardFundTransferAmount || 0,
        'سایر کسورات نوع ۲': item.otherTransferAmount || 0,
        'جمع کسورات نوع ۲': item.type2DeductionsTotal || 0,
        'خالص پرداختی نهایی به طلبه': item.netPayableTuition
      }));

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'گزارش تفصیلی داخلی شهریه');
      const fileName = `گزارش_تفصیلی_داخلی_شهریه_${startDate.replace(/\//g, '-')}_تا_${endDate.replace(/\//g, '-')}.xlsx`;
      XLSX.writeFile(workbook, fileName);
      showToast('فایل اکسل گزارش تفصیلی داخلی با موفقیت صادر شد.');
    } catch (err) {
      console.error('Export internal excel error:', err);
      alert('خطا در صدور فایل اکسل تفصیلی.');
    }
  };

  // -------------------------------------------------------------
  // Archived Period Helpers: Detailed Excel Export, Upper Export, and Save Changes
  // -------------------------------------------------------------
  const handleExportArchivedDetailedExcel = () => {
    if (!selectedArchivedPeriod) return;
    try {
      const calcs = [...(selectedArchivedPeriod.calculations || [])].sort((a, b) => compareStudentsByLastName({ name: a.studentName }, { name: b.studentName }));
      const rows = calcs.map((item, index) => ({
        'ردیف': index + 1,
        'نام طلبه': resolveStudentDisplayNameFromList(students, item.studentId, item.studentName),
        'پایه': item.grade,
        'کد ملی': item.nationalId || '-',
        'شماره حساب/شبا': item.bankSheba || item.bankAccount || '-',
        'وضعیت تاهل': item.maritalStatus,
        'تعداد فرزند': item.childrenCount || 0,
        'معمم': item.isTammam ? 'بله' : 'خیر',
        'سکونت': item.livingStatus || 'پدری',
        'شهریه پایه': item.baseTuition || 0,
        'پاداش تاهل': item.maritalBonus || 0,
        'حق اولاد': item.childAllowanceTotal || 0,
        'پاداش تلبس': item.turbanAllowance || 0,
        'کمک مسکن': item.housingAllowance || 0,
        'ساعات مطالعه (دقیقه)': item.studyMinutesTotal || 0,
        'پاداش مطالعه': item.studyBonusAmount || 0,
        'جریمه مطالعه (نوع ۱)': item.studyPenaltyAmount || 0,
        'غیبت غیرموجه': item.unexcusedAbsenceCount || 0,
        'جریمه غیبت (نوع ۱)': item.absencePenaltyAmount || 0,
        'جمع کسورات نوع ۱': item.type1DeductionsTotal || 0,
        'شهریه استحقاقی (فاکتور بالادستی)': item.grossEarnedTuition || 0,
        'کسر نهار/شام (نوع ۲)': item.kitchenTransferAmount || 0,
        'کسر مسئول پژوهش (نوع ۲)': item.researchTransferAmount || 0,
        'کسر مسئول آموزش (نوع ۲)': item.educationTransferAmount || 0,
        'کسر عتبات/اردو (نوع ۲)': item.culturalTransferAmount || 0,
        'قسط وام و صندوق (نوع ۲)': item.qardFundTransferAmount || 0,
        'سایر کسورات نوع ۲': item.otherTransferAmount || 0,
        'افزایش/کاهش دستی': item.manualAdjustmentAmount || 0,
        'علت تعدیل دستی': item.manualAdjustmentReason || '',
        'جمع کسورات نوع ۲': item.type2DeductionsTotal || 0,
        'خالص پرداختی نهایی به طلبه': item.netPayableTuition || 0
      }));

      const totalGross = calcs.reduce((acc, c) => acc + (c.grossEarnedTuition || 0), 0);
      const totalNet = calcs.reduce((acc, c) => acc + (c.netPayableTuition || 0), 0);
      const totalType1 = calcs.reduce((acc, c) => acc + (c.type1DeductionsTotal || 0), 0);
      const totalType2 = calcs.reduce((acc, c) => acc + (c.type2DeductionsTotal || 0), 0);
      const totalKitchen = calcs.reduce((acc, c) => acc + (c.kitchenTransferAmount || 0), 0);
      const totalResearch = calcs.reduce((acc, c) => acc + (c.researchTransferAmount || 0), 0);
      const totalEducation = calcs.reduce((acc, c) => acc + (c.educationTransferAmount || 0), 0);
      const totalQard = calcs.reduce((acc, c) => acc + (c.qardFundTransferAmount || 0), 0);

      rows.push({
        'ردیف': 'جمع کل' as any,
        'نام طلبه': `تعداد: ${calcs.length} نفر`,
        'پایه': '-',
        'کد ملی': '-',
        'شماره حساب/شبا': '-',
        'وضعیت تاهل': '-' as any,
        'تعداد فرزند': '-' as any,
        'معمم': '-',
        'سکونت': '-',
        'شهریه پایه': '-' as any,
        'پاداش تاهل': '-' as any,
        'حق اولاد': '-' as any,
        'پاداش تلبس': '-' as any,
        'کمک مسکن': '-' as any,
        'ساعات مطالعه (دقیقه)': '-' as any,
        'پاداش مطالعه': '-' as any,
        'جریمه مطالعه (نوع ۱)': '-' as any,
        'غیبت غیرموجه': '-' as any,
        'جریمه غیبت (نوع ۱)': '-' as any,
        'جمع کسورات نوع ۱': totalType1,
        'شهریه استحقاقی (فاکتور بالادستی)': totalGross,
        'کسر نهار/شام (نوع ۲)': totalKitchen,
        'کسر مسئول پژوهش (نوع ۲)': totalResearch,
        'کسر مسئول آموزش (نوع ۲)': totalEducation,
        'کسر عتبات/اردو (نوع ۲)': '-' as any,
        'قسط وام و صندوق (نوع ۲)': totalQard,
        'سایر کسورات نوع ۲': '-' as any,
        'افزایش/کاهش دستی': '-' as any,
        'علت تعدیل دستی': '',
        'جمع کسورات نوع ۲': totalType2,
        'خالص پرداختی نهایی به طلبه': totalNet
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'گزارش تفصیلی بایگانی');
      const fileName = `گزارش_تفصیلی_${(selectedArchivedPeriod.title || 'شهریه').replace(/\s+/g, '_')}.xlsx`;
      XLSX.writeFile(workbook, fileName);
      showToast('فایل اکسل جامع با تمامی جزئیات صادر گردید.');
    } catch (err) {
      console.error('Export archived detailed excel error:', err);
      alert('خطا در صدور فایل اکسل.');
    }
  };

  const handleExportArchivedUpperManagementExcel = () => {
    if (!selectedArchivedPeriod) return;
    try {
      const calcs = [...(selectedArchivedPeriod.calculations || [])].sort((a, b) => compareStudentsByLastName({ name: a.studentName }, { name: b.studentName }));
      const rows = calcs.map((item, index) => ({
        'ردیف': index + 1,
        'نام و نام خانوادگی طلبه': resolveStudentDisplayNameFromList(students, item.studentId, item.studentName),
        'پایه': item.grade,
        'کد ملی': item.nationalId || '-',
        'شماره شبا / حساب بانکی': item.bankSheba || item.bankAccount || '-',
        'شهریه استحقاقی مصوب (فاکتور بالادستی)': item.grossEarnedTuition || 0,
        'کسر واریز به حساب آشپزخانه (نهار)': item.kitchenTransferAmount || 0,
        'کسر واریز به امور فرهنگی': item.culturalTransferAmount || 0,
        'کسر واریز به صندوق قرض‌الحسنه': item.qardFundTransferAmount || 0,
        'کسر واریز به سایر حساب‌ها': item.otherTransferAmount || 0,
        'افزایش/کاهش دستی': item.manualAdjustmentAmount || 0,
        'جمع کل کسورات': item.type2DeductionsTotal || 0,
        'خالص واریزی به حساب بانکی طلبه': item.netPayableTuition || 0
      }));

      const totalGross = calcs.reduce((acc, c) => acc + (c.grossEarnedTuition || 0), 0);
      const totalNet = calcs.reduce((acc, c) => acc + (c.netPayableTuition || 0), 0);
      const totalType2 = calcs.reduce((acc, c) => acc + (c.type2DeductionsTotal || 0), 0);

      rows.push({
        'ردیف': 'جمع کل' as any,
        'نام و نام خانوادگی طلبه': `تعداد: ${calcs.length} نفر`,
        'پایه': '-',
        'کد ملی': '-',
        'شماره شبا / حساب بانکی': '-',
        'شهریه استحقاقی مصوب (فاکتور بالادستی)': totalGross,
        'کسر واریز به حساب آشپزخانه (نهار)': '-' as any,
        'کسر واریز به امور فرهنگی': '-' as any,
        'کسر واریز به صندوق قرض‌الحسنه': '-' as any,
        'کسر واریز به سایر حساب‌ها': '-' as any,
        'افزایش/کاهش دستی': '-' as any,
        'جمع کل کسورات': totalType2,
        'خالص واریزی به حساب بانکی طلبه': totalNet
      });

      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'صورت‌وضعیت واریزی بالادستی');
      const fileName = `صورت‌وضعیت_واریزی_${(selectedArchivedPeriod.title || 'شهریه').replace(/\s+/g, '_')}.xlsx`;
      XLSX.writeFile(workbook, fileName);
      showToast('فایل اکسل حواله‌های بالادستی با موفقیت صادر شد.');
    } catch (err) {
      console.error('Export archived upper excel error:', err);
      alert('خطا در صدور فایل اکسل.');
    }
  };

  const handleSaveArchivedPeriodChanges = async () => {
    if (!selectedArchivedPeriod) return;
    try {
      const updatedTotalNet = (selectedArchivedPeriod.calculations || []).reduce((acc, c) => acc + (c.netPayableTuition || 0), 0);
      const updatedDoc: TuitionPeriod = {
        ...selectedArchivedPeriod,
        totalPayoutAmount: updatedTotalNet,
        totalStudentsCalculated: (selectedArchivedPeriod.calculations || []).length,
        finalizedAt: new Date().toISOString(),
        finalizedByName: currentUser?.fullName || currentUser?.name || currentUser?.username || 'مسئول مالی'
      };

      await localDb.setDoc('tuition_periods', updatedDoc);
      setTuitionPeriods(prev => prev.map(p => p.id === updatedDoc.id ? updatedDoc : p));
      setSelectedArchivedPeriod(updatedDoc);
      setIsArchivedModified(false);
      showToast('تغییرات دوره بایگانی با موفقیت ذخیره گردید.');
    } catch (err) {
      console.error('Save archived period changes error:', err);
      alert('خطا در ذخیره تغییرات دوره بایگانی.');
    }
  };

  const handleUpdateArchivedItemAdjustment = (studentId: string, amount: number | undefined, reason: string | undefined) => {
    if (!selectedArchivedPeriod) return;
    const updatedCalcs = (selectedArchivedPeriod.calculations || []).map(calc => {
      if (calc.studentId === studentId) {
        const manualAdj = amount !== undefined ? (amount || 0) : (calc.manualAdjustmentAmount || 0);
        const reasonText = reason !== undefined ? reason : (calc.manualAdjustmentReason || '');
        const gross = calc.grossEarnedTuition || 0;
        const deductions2 = calc.type2DeductionsTotal || 0;
        const net = Math.max(0, gross + manualAdj - deductions2);
        return {
          ...calc,
          manualAdjustmentAmount: amount !== undefined ? amount : calc.manualAdjustmentAmount,
          manualAdjustmentReason: reasonText,
          netPayableTuition: net
        };
      }
      return calc;
    });

    setSelectedArchivedPeriod({
      ...selectedArchivedPeriod,
      calculations: updatedCalcs
    });
    setIsArchivedModified(true);
  };

  const handleDeleteArchivedStudentRow = (studentId: string, studentName: string) => {
    if (!selectedArchivedPeriod) return;
    const displayName = resolveStudentDisplayNameFromList(students, studentId, studentName);
    if (!window.confirm(`آیا از حذف اطلاعات «${displayName}» از این دوره بایگانی اطمینان دارید؟`)) return;
    const updatedCalcs = (selectedArchivedPeriod.calculations || []).filter(c => c.studentId !== studentId);
    setSelectedArchivedPeriod({
      ...selectedArchivedPeriod,
      calculations: updatedCalcs
    });
    setIsArchivedModified(true);
    showToast(`اطلاعات ${displayName} از دوره حذف گردید.`);
  };

  // Print slip handler
  const handlePrintSlip = () => {
    window.print();
  };

  if (isLoading) {
    return (
      <div className="p-10 flex flex-col items-center justify-center space-y-3 font-vazir" dir="rtl">
        <div className="w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xs text-slate-500 font-bold">در حال بارگذاری اطلاعات فعالیت و محاسبه شهریه...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-vazir" dir="rtl">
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

      {/* ============================================================= */}
      {/* MODE 1: INITIAL CLEAN SLATE (دو گزینه کلی: ایجاد دوره و مشاهده بایگانی) */}
      {/* ============================================================= */}
      {pageMode === 'initial_home' && (
        <div className="space-y-6">
          {/* Midnight-Navy Executive Intro Banner */}
          <div className="bg-[#0F1D36] text-white rounded-2xl p-6 border border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-white/10 text-emerald-300 flex items-center justify-center border border-white/15 shrink-0">
                <Coins size={24} />
              </div>
              <div>
                <h2 className="text-lg font-black">محاسبه و تسویه شهریه طلاب</h2>
                <p className="text-xs text-slate-300 mt-1">
                  دوره پیش‌فرض ۲۱ ماه قبل تا ۲۰ ماه جاری · داده‌های سایر بخش‌ها صرفاً خوانده می‌شوند و هرگز تغییر نمی‌کنند.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsSettingsModalOpen(true)}
              className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-bold border border-white/15 flex items-center gap-2 cursor-pointer shrink-0 transition-colors"
            >
              <SlidersHorizontal size={15} />
              <span>تنظیمات فرمول و قوانین</span>
            </button>
          </div>

          {/* 2 Action Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-4xl mx-auto">
            <button
              type="button"
              onClick={() => {
                const cyc = getDefaultTuitionCycle(0);
                setNewPeriodTitle(cyc.title);
                setNewPeriodStartDate(cyc.startDate);
                setNewPeriodEndDate(cyc.endDate);
                setIsNewPeriodModalOpen(true);
              }}
              className="group text-right bg-emerald-700 hover:bg-emerald-800 text-white p-7 rounded-2xl shadow-sm transition-all cursor-pointer border border-emerald-600/40 flex flex-col justify-between min-h-[220px]"
            >
              <div className="space-y-3">
                <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center text-white border border-white/20">
                  <CalendarPlus size={26} />
                </div>
                <div>
                  <h3 className="text-lg font-black">ایجاد دوره جدید شهریه</h3>
                  <p className="text-xs text-emerald-100 mt-1.5 leading-relaxed">
                    بازبینی گام‌به‌گام عملکرد تجمیعی طلاب (دوره‌های مطالعاتی، حضور و تاخیر، نمرات مشاوره، رفاهی، بدهی و قرض‌الحسنه) و محاسبه مکانیزه حواله‌ها.
                  </p>
                </div>
              </div>
              <div className="pt-4 mt-4 border-t border-white/20 flex items-center justify-between text-xs font-bold">
                <span>دوره پیش‌فرض: {defaultCycle.startDate} تا {defaultCycle.endDate}</span>
                <ArrowLeft size={15} className="group-hover:-translate-x-1 transition-transform" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setPageMode('archived_periods');
                setSelectedArchivedPeriod(null);
              }}
              className="group text-right bg-[#0F1D36] hover:bg-slate-900 text-white p-7 rounded-2xl shadow-sm transition-all cursor-pointer border border-slate-800 flex flex-col justify-between min-h-[220px]"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center text-indigo-300 border border-white/15">
                    <BookOpen size={26} />
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-300 tabular-nums">
                    {archivedPeriods.length} دوره نهایی‌شده
                  </span>
                </div>
                <div>
                  <h3 className="text-lg font-black">بایگانی دوره‌های شهریه</h3>
                  <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                    مشاهده سوابق نهایی‌شده، فیش‌های فردی طلاب، صورت‌وضعیت حواله‌ها و دریافت فایل اکسل رسمی.
                  </p>
                </div>
              </div>
              <div className="pt-4 mt-4 border-t border-white/15 flex items-center justify-between text-xs font-bold text-indigo-200">
                <span>مشاهده آرشیو و گزارش‌ها</span>
                <ArrowLeft size={15} className="group-hover:-translate-x-1 transition-transform" />
              </div>
            </button>
          </div>

          {/* Resumable Saved Drafts Section */}
          {draftPeriods.length > 0 && (
            <div className="max-w-4xl mx-auto bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Save size={16} className="text-amber-700" />
                  <h3 className="text-sm font-black text-slate-900">پیش‌نویس‌های ذخیره‌شده ({draftPeriods.length})</h3>
                </div>
                <span className="text-[11px] text-slate-500">می‌توانید محاسبه ناتمام را ادامه دهید</span>
              </div>
              <div className="divide-y divide-slate-100">
                {draftPeriods.map(draft => (
                  <div key={draft.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-xs text-slate-900">{draft.title}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        بازه: {draft.startDate} تا {draft.endDate} · {draft.totalStudentsCalculated || 0} طلبه · {formatToman(draft.totalPayoutAmount || 0)} تومان
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleResumeDraft(draft)}
                        className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        ادامه پیش‌نویس
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDraft(draft.id, draft.title)}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        title="حذف پیش‌نویس"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

            {/* ============================================================= */}
      {/* MODE 2: ACTIVE PERIOD (ورود به بخش ایجاد دوره پرداخت شهریه)    */}
      {/* ============================================================= */}
      {pageMode === 'active_period' && (
        <TuitionRedesignWorkspace
          periodTitle={newPeriodTitle}
          setPeriodTitle={setNewPeriodTitle}
          startDate={startDate}
          endDate={endDate}
          onChangeStartDate={val => {
            setStartDate(val);
            setNewPeriodStartDate(val);
          }}
          onChangeEndDate={val => {
            setEndDate(val);
            setNewPeriodEndDate(val);
          }}
          onShiftCycle={handleShiftCycle}
          onResetCurrentCycle={handleResetCurrentCycle}
          onBackHome={() => setPageMode('initial_home')}
          onSaveDraft={handleSaveDraft}
          isSavingDraft={isSavingDraft}
          draftSavedAt={draftSavedAt}
          onOpenSettings={() => setIsSettingsModalOpen(true)}
          onOpenFinalize={() => setIsFinalizeWarningModalOpen(true)}
          onOpenSlip={item => setSelectedSlipDetail(item)}
          onOpenDossier={studentId => setDossierStudentId(studentId)}
          onOpenGeneralPrint={() => setIsGeneralPrintOpen(true)}
          onOpenUpperManagementPrint={() => setIsUpperManagementPrintOpen(true)}
          onExportFullExcel={handleExportInternalExcel}
          onExportUpperExcel={handleExportUpperManagementExcel}
          onRefreshAttendance={() => refreshAttendanceFromCloud(true)}
          onRefreshCounseling={() => refreshCounselingGradesFromCloud(true)}
          isRefreshingAttendance={isRefreshingAttendance}
          isRefreshingCounseling={isRefreshingCounseling}
          rows={workspaceStep === 'calculate' ? scopedRows : allReviewRows}
          studyPeriods={studyAggregationResult.periods}
          totalMandatoryStudyMinutes={studyAggregationResult.totalMandatoryMinutes}
          avgStudyMinutes={studyAggregationResult.averageMinutes}
          settings={settings}
          destinationAccounts={destinationAccounts}
          educationReports={educationReports}
          appliedEducationReportIds={appliedEducationReportIds}
          onApplyEduReport={handleApplyEduReport}
          gradeFilter={gradeFilter}
          setGradeFilter={setGradeFilter}
          uniqueGrades={uniqueGrades}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          calcScopeMode={calcScopeMode}
          setCalcScopeMode={setCalcScopeMode}
          selectedCalcGrade={selectedCalcGrade}
          setSelectedCalcGrade={setSelectedCalcGrade}
          selectedCalcStudentId={selectedCalcStudentId}
          setSelectedCalcStudentId={setSelectedCalcStudentId}
          allStudentsOptions={allStudentsOptions}
          onUpdateOverride={handleUpdateOverride}
          onResetStudentOverrides={handleResetStudentOverrides}
          currentStep={workspaceStep}
          setCurrentStep={setWorkspaceStep}
        />
      )}

            {/* ============================================================= */}
      {/* MODE 3: ARCHIVED PERIODS (مشاهده دوره‌های شهریه {بایگانی})     */}
      {/* ============================================================= */}
      {pageMode === 'archived_periods' && (
        <div className="space-y-5">
          {/* Top Header for Archive with Back Button */}
          <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => {
                  setPageMode('initial_home');
                  setSelectedArchivedPeriod(null);
                }}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold shrink-0"
              >
                <ArrowLeft size={16} />
                <span>بازگشت به صفحه اصلی دوره‌ها</span>
              </button>
              <div className="border-r border-slate-200 pr-3">
                <h2 className="text-base font-black text-slate-900">مشاهده دوره‌های شهریه {"{بایگانی}"}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  آرشیو دوره‌های ثبت نهایی شده، فیش‌های تفکیکی و دریافت فایل اکسل
                </p>
              </div>
            </div>

            <span className="px-3 py-1.5 bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-xl text-xs font-bold font-mono tabular-nums">
              {archivedPeriods.length} دوره بایگانی شده
            </span>
          </div>

          {/* Sub-tabs for Archive: Period List vs Student Reports */}
          <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200 text-xs font-bold w-fit">
            <button
              type="button"
              onClick={() => {
                setArchiveSubTab('period_list');
                setSelectedArchivedPeriod(null);
              }}
              className={cn(
                "px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-2",
                archiveSubTab === 'period_list' ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              )}
            >
              <BookOpen size={15} />
              <span>لیست دوره‌های بایگانی‌شده</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setArchiveSubTab('student_reports');
                setSelectedArchivedPeriod(null);
                if (!reportSelectedStudentId && students.length > 0) {
                  setReportSelectedStudentId(students[0].id);
                }
              }}
              className={cn(
                "px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-2",
                archiveSubTab === 'student_reports' ? "bg-white text-indigo-700 shadow-xs" : "text-slate-600 hover:text-slate-900"
              )}
            >
              <Users size={15} />
              <span>گزارش طلاب در بایگانی</span>
            </button>
          </div>

          {/* TAB 1 OF ARCHIVE: PERIOD LIST */}
          {archiveSubTab === 'period_list' && (
            <>
              {!selectedArchivedPeriod ? (
                /* List of Archived Tuition Periods */
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold">
                    <BookOpen size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black text-slate-900">بایگانی دوره‌های محاسباتی و پرداختی شهریه</h3>
                    <p className="text-[11px] text-slate-500">لیست تمامی دوره‌های شهریه ثبت نهایی شده به همراه جزئیات کامل</p>
                  </div>
                </div>
                <span className="px-3 py-1 bg-indigo-50 text-indigo-800 rounded-xl text-xs font-bold font-mono tabular-nums">
                  {archivedPeriods.length} دوره بایگانی
                </span>
              </div>

              {archivedPeriods.length === 0 ? (
                <div className="text-center py-12 space-y-3">
                  <BookOpen size={40} className="mx-auto text-slate-300" />
                  <p className="text-xs text-slate-500 font-bold">هنوز هیچ دوره شهریه‌ای ثبت نهایی نشده است.</p>
                  <button
                    type="button"
                    onClick={() => {
                      const cyc = getDefaultTuitionCycle(0);
                      setNewPeriodTitle(cyc.title);
                      setNewPeriodStartDate(cyc.startDate);
                      setNewPeriodEndDate(cyc.endDate);
                      setIsNewPeriodModalOpen(true);
                    }}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <PlusCircle size={16} />
                    <span>ایجاد دوره پرداخت شهریه</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {archivedPeriods.map(period => (
                    <div
                      key={period.id}
                      className="bg-slate-50 hover:bg-slate-100/80 border border-slate-200 rounded-2xl p-4 transition-all space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <h4 className="font-black text-sm text-slate-900">{period.title}</h4>
                          <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md text-[10px] font-bold">
                            نهایی‌شده
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-mono">
                          بازه: {period.startDate} تا {period.endDate}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/60 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-500 block">تعداد طلاب:</span>
                          <span className="font-bold font-mono text-slate-800">{period.totalStudentsCalculated} نفر</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">مجموع پرداخت:</span>
                          <span className="font-bold font-mono text-emerald-700">
                            {(period.totalPayoutAmount || 0).toLocaleString('fa-IR')} ت
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          onClick={() => setSelectedArchivedPeriod(period)}
                          className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Eye size={14} />
                          <span>مشاهده و گزارش‌ها</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteArchivedPeriod(period.id, period.title)}
                          className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl transition-all cursor-pointer"
                          title="حذف دوره"
                        >
                          <XCircle size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Detailed View of Selected Archived Period */
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedArchivedPeriod(null);
                      setIsArchivedModified(false);
                    }}
                    className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all cursor-pointer"
                    title="بازگشت به لیست بایگانی"
                  >
                    <ChevronRight size={18} />
                  </button>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-black text-slate-900">{selectedArchivedPeriod.title}</h3>
                      <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-black rounded-lg">
                        بایگانی نهایی
                      </span>
                      {isArchivedModified && (
                        <span className="px-2.5 py-0.5 bg-amber-100 text-amber-800 text-[10px] font-black rounded-lg animate-pulse">
                          تغییرات ذخیره‌نشده
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      بازه محاسباتی: {selectedArchivedPeriod.startDate} تا {selectedArchivedPeriod.endDate} • ثبت‌شده توسط: {selectedArchivedPeriod.createdByName || 'مسئول مالی'}
                    </p>
                  </div>
                </div>

                {/* Top Action Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {/* Toggle Detailed / Compact */}
                  <button
                    type="button"
                    onClick={() => setIsArchivedCompactView(prev => !prev)}
                    className={cn(
                      "px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border",
                      isArchivedCompactView 
                        ? "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    )}
                  >
                    <Layers size={14} />
                    <span>{isArchivedCompactView ? 'نمایش تفصیلی کامل' : 'نمایش جمع و جور'}</span>
                  </button>

                  {/* Save Changes button */}
                  {isArchivedModified && (
                    <button
                      type="button"
                      onClick={handleSaveArchivedPeriodChanges}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs animate-bounce"
                    >
                      <Save size={14} />
                      <span>ذخیره تغییرات در بایگانی</span>
                    </button>
                  )}

                  {/* Export Full Detailed Excel */}
                  <button
                    type="button"
                    onClick={handleExportArchivedDetailedExcel}
                    className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                    title="خروجی اکسل با تمامی جزئیات و فاکتورها"
                  >
                    <FileSpreadsheet size={14} className="text-emerald-700" />
                    <span>اکسل تفصیلی کامل</span>
                  </button>

                  {/* Export Upper Management Excel */}
                  <button
                    type="button"
                    onClick={handleExportArchivedUpperManagementExcel}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                    title="خروجی اکسل ویژه حواله بالادستی"
                  >
                    <Download size={14} />
                    <span>اکسل بالادستی</span>
                  </button>

                  {/* Print */}
                  <button
                    type="button"
                    onClick={handlePrintSlip}
                    className="px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Printer size={14} />
                    <span>چاپ فیش‌ها</span>
                  </button>
                </div>
              </div>

              {/* Filter Strip */}
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 flex-1 max-w-sm">
                  <Search size={14} className="text-slate-400" />
                  <input
                    type="text"
                    placeholder="جستجو در طلاب دوره بایگانی شده..."
                    value={archivedSearchQuery}
                    onChange={e => setArchivedSearchQuery(e.target.value)}
                    className="w-full bg-white px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-600">پایه:</span>
                  <select
                    value={archivedGradeFilter}
                    onChange={e => setArchivedGradeFilter(e.target.value)}
                    className="bg-white px-3 py-1.5 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-hidden focus:border-emerald-500 cursor-pointer"
                  >
                    <option value="all">همه پایه‌ها</option>
                    <option value="پایه ۷">پایه ۷</option>
                    <option value="پایه ۸">پایه ۸</option>
                    <option value="پایه ۹">پایه ۹</option>
                    <option value="پایه ۱۰">پایه ۱۰</option>
                  </select>
                </div>

                <div className="text-slate-500 font-bold">
                  تعداد: {(selectedArchivedPeriod.calculations || []).length} نفر | مجموع واریزی: {(selectedArchivedPeriod.totalPayoutAmount || 0).toLocaleString('fa-IR')} تومان
                </div>
              </div>

              {/* Comprehensive Detailed / Compact Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                <table className="w-full text-right text-xs">
                  <thead>
                    <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-700 font-black text-[11px]">
                      <th className="py-3 px-2 text-center w-10">#</th>
                      <th className="py-3 px-3">نام طلبه</th>
                      <th className="py-3 px-2 text-center">پایه</th>
                      <th className="py-3 px-2 text-center">شهریه پایه</th>

                      {isArchivedCompactView ? (
                        <>
                          <th className="py-3 px-2 text-center text-emerald-700 font-black">جمع اضافات (+)</th>
                          <th className="py-3 px-2 text-center text-rose-700 font-black">کسورات انضباطی نوع ۱ (-)</th>
                          <th className="py-3 px-2 text-center text-amber-900 font-black">شهریه استحقاقی</th>
                          <th className="py-3 px-2 text-center text-rose-700 font-black">کسورات انتقالی نوع ۲ (-)</th>
                        </>
                      ) : (
                        <>
                          <th className="py-3 px-2 text-center text-slate-600">تاهل و اولاد</th>
                          <th className="py-3 px-2 text-center text-slate-600">معمم و مسکن</th>
                          <th className="py-3 px-2 text-center text-emerald-700">مازاد مطالعه</th>
                          <th className="py-3 px-2 text-center text-rose-700">کسری مطالعه</th>
                          <th className="py-3 px-2 text-center text-rose-700">غیبت</th>
                          <th className="py-3 px-2 text-center text-amber-900 font-black">استحقاقی</th>
                          <th className="py-3 px-2 text-center text-rose-700">کسر نهار</th>
                          <th className="py-3 px-2 text-center text-rose-700">وام و صندوق</th>
                          <th className="py-3 px-2 text-center text-rose-700">سایر کسور</th>
                        </>
                      )}

                      <th className="py-3 px-2 text-center bg-indigo-50/60 text-indigo-900">افزایش/کاهش دستی</th>
                      <th className="py-3 px-2 bg-indigo-50/60 text-indigo-900">علت تعدیل</th>
                      <th className="py-3 px-3 text-center font-black text-emerald-800 bg-emerald-50/40">خالص پرداختی</th>
                      <th className="py-3 px-2 text-center">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedArchivedPeriod.calculations || [])
                      .filter(calc => {
                        const matchGrade = archivedGradeFilter === 'all' || calc.grade === archivedGradeFilter;
                        const q = archivedSearchQuery.toLowerCase();
                        const matchSearch = !q || 
                          calc.studentName.toLowerCase().includes(q) ||
                          resolveStudentDisplayNameFromList(students, calc.studentId, calc.studentName).toLowerCase().includes(q) ||
                          (calc.nationalId && calc.nationalId.includes(archivedSearchQuery));
                        return matchGrade && matchSearch;
                      })
                      .sort((a, b) => compareStudentsByLastName({ name: a.studentName }, { name: b.studentName }))
                      .map((calc, idx) => (
                        <tr key={calc.studentId} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-2 text-center font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-3 px-3">
                            <span className="font-bold text-slate-900 block">{resolveStudentDisplayNameFromList(students, calc.studentId, calc.studentName)}</span>
                            <span className="text-[10px] text-slate-400 font-mono">{calc.nationalId || '---'}</span>
                          </td>
                          <td className="py-3 px-2 text-center text-slate-600 font-bold">{calc.grade}</td>
                          <td className="py-3 px-2 text-center font-mono text-slate-700">
                            {(calc.baseTuition || 0).toLocaleString('fa-IR')}
                          </td>

                          {isArchivedCompactView ? (
                            <>
                              <td className="py-3 px-2 text-center font-mono text-emerald-700 font-bold">
                                +{(calc.totalAdditions || 0).toLocaleString('fa-IR')}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-rose-700 font-bold">
                                -{(calc.type1DeductionsTotal || 0).toLocaleString('fa-IR')}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-amber-900 font-bold">
                                {(calc.grossEarnedTuition || 0).toLocaleString('fa-IR')}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-rose-700 font-bold">
                                -{(calc.type2DeductionsTotal || 0).toLocaleString('fa-IR')}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="py-3 px-2 text-center font-mono text-slate-600">
                                {((calc.maritalBonus || 0) + (calc.childAllowanceTotal || 0)) > 0
                                  ? `+${((calc.maritalBonus || 0) + (calc.childAllowanceTotal || 0)).toLocaleString('fa-IR')}`
                                  : '-'}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-slate-600">
                                {((calc.turbanAllowance || 0) + (calc.housingAllowance || 0)) > 0
                                  ? `+${((calc.turbanAllowance || 0) + (calc.housingAllowance || 0)).toLocaleString('fa-IR')}`
                                  : '-'}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-emerald-700 font-bold">
                                {(calc.studyBonusAmount || 0) > 0 ? `+${(calc.studyBonusAmount || 0).toLocaleString('fa-IR')}` : '-'}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-rose-700">
                                {(calc.studyPenaltyAmount || 0) > 0 ? `-${(calc.studyPenaltyAmount || 0).toLocaleString('fa-IR')}` : '-'}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-rose-700">
                                {(calc.absencePenaltyAmount || 0) > 0 ? `-${(calc.absencePenaltyAmount || 0).toLocaleString('fa-IR')}` : '-'}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-amber-900 font-bold">
                                {(calc.grossEarnedTuition || 0).toLocaleString('fa-IR')}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-rose-700">
                                {(calc.kitchenTransferAmount || 0) > 0 ? `-${(calc.kitchenTransferAmount || 0).toLocaleString('fa-IR')}` : '-'}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-rose-700">
                                {(calc.qardFundTransferAmount || 0) > 0 ? `-${(calc.qardFundTransferAmount || 0).toLocaleString('fa-IR')}` : '-'}
                              </td>
                              <td className="py-3 px-2 text-center font-mono text-rose-700">
                                {((calc.culturalTransferAmount || 0) + (calc.otherTransferAmount || 0)) > 0
                                  ? `-${((calc.culturalTransferAmount || 0) + (calc.otherTransferAmount || 0)).toLocaleString('fa-IR')}`
                                  : '-'}
                              </td>
                            </>
                          )}

                          {/* Editable Manual Adjustment Amount in Archive */}
                          <td className="py-2.5 px-2 bg-indigo-50/20 text-center">
                            <input
                              type="number"
                              placeholder="0"
                              value={calc.manualAdjustmentAmount !== undefined ? calc.manualAdjustmentAmount : ''}
                              onChange={e => {
                                const val = e.target.value === '' ? undefined : Number(e.target.value);
                                handleUpdateArchivedItemAdjustment(calc.studentId, val, calc.manualAdjustmentReason);
                              }}
                              className={cn(
                                "w-24 px-2 py-1.5 border rounded-lg text-xs font-mono font-bold outline-hidden transition-all text-center",
                                (calc.manualAdjustmentAmount || 0) > 0
                                  ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                                  : (calc.manualAdjustmentAmount || 0) < 0
                                  ? "bg-rose-50 border-rose-300 text-rose-800"
                                  : "bg-white border-slate-200 text-slate-700 focus:border-indigo-500"
                              )}
                            />
                          </td>

                          {/* Editable Manual Adjustment Reason in Archive */}
                          <td className="py-2.5 px-2 bg-indigo-50/20">
                            <input
                              type="text"
                              placeholder="علت تعدیل..."
                              value={calc.manualAdjustmentReason || ''}
                              onChange={e => {
                                handleUpdateArchivedItemAdjustment(calc.studentId, calc.manualAdjustmentAmount, e.target.value);
                              }}
                              className="w-28 px-2 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-hidden focus:border-indigo-500"
                            />
                          </td>

                          {/* Net Payable */}
                          <td className="py-3 px-3 text-center font-mono font-black text-emerald-800 bg-emerald-50/40 text-xs">
                            {(calc.netPayableTuition || 0).toLocaleString('fa-IR')}
                          </td>

                          {/* Actions: View Slip Detail + Delete */}
                          <td className="py-3 px-2 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedSlipDetail(calc)}
                                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                                title="مشاهده فیش تفصیلی"
                              >
                                <Eye size={12} />
                                <span>جزئیات</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteArchivedStudentRow(calc.studentId, calc.studentName)}
                                className="p-1 hover:bg-rose-50 text-rose-500 rounded-lg transition-all cursor-pointer"
                                title="حذف از دوره"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          </>
          )}

          {/* TAB 2 OF ARCHIVE: STUDENT INDIVIDUAL & CUMULATIVE REPORTS */}
          {archiveSubTab === 'student_reports' && (
            <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-6">
              {/* Report Controls Header */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3 flex-1">
                  {/* Student Selector */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-500">انتخاب طلبه:</label>
                    <select
                      value={reportSelectedStudentId}
                      onChange={e => setReportSelectedStudentId(e.target.value)}
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer min-w-[180px]"
                    >
                      {[...students].sort(compareStudentsByLastName).map(s => (
                        <option key={s.id} value={s.id}>
                          {formatStudentDisplayName(s)} ({s.grade || 'عمومی'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Period Selector */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-500">دوره شهریه:</label>
                    <select
                      value={reportSelectedPeriodId}
                      onChange={e => setReportSelectedPeriodId(e.target.value)}
                      className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
                    >
                      <option value="all_cumulative">📊 تجمیعی برای تمام دوره‌های بایگانی‌شده</option>
                      {tuitionPeriods.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.title} ({p.startDate} تا {p.endDate})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Report View Type */}
                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-500">حالت نمایش:</label>
                    <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200 text-xs">
                      <button
                        type="button"
                        onClick={() => setReportViewType('summary_bill')}
                        className={cn(
                          "px-3 py-1 rounded-lg font-bold transition-all cursor-pointer",
                          reportViewType === 'summary_bill' ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                        )}
                      >
                        صورت‌حساب و فاکتور
                      </button>
                      <button
                        type="button"
                        onClick={() => setReportViewType('detailed')}
                        className={cn(
                          "px-3 py-1 rounded-lg font-bold transition-all cursor-pointer",
                          reportViewType === 'detailed' ? "bg-indigo-600 text-white shadow-xs" : "text-slate-600 hover:text-slate-900"
                        )}
                      >
                        گزارش تفصیلی
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shadow-xs transition-all"
                >
                  <Printer size={15} />
                  <span>چاپ گزارش</span>
                </button>
              </div>

              {/* REPORT CONTENT BODY */}
              {(() => {
                const currentStudent = students.find(s => s.id === reportSelectedStudentId) || students[0];
                if (!currentStudent) {
                  return (
                    <div className="text-center py-10 text-slate-400 font-bold text-xs">
                      هیچ طلبی یافت نشد.
                    </div>
                  );
                }

                // Gather all archived calculation rows for this student
                const studentArchivedRows: { periodTitle: string; periodDates: string; calc: TuitionCalculationBreakdown }[] = [];
                tuitionPeriods.forEach(p => {
                  const match = (p.calculations || []).find(c => c.studentId === currentStudent.id || c.nationalId === currentStudent.nationalId);
                  if (match) {
                    studentArchivedRows.push({
                      periodTitle: p.title,
                      periodDates: `${p.startDate} تا ${p.endDate}`,
                      calc: match
                    });
                  }
                });

                if (studentArchivedRows.length === 0) {
                  return (
                    <div className="text-center py-12 space-y-2 border border-dashed border-slate-200 rounded-2xl bg-slate-50">
                      <BookOpen size={36} className="mx-auto text-slate-300" />
                      <p className="text-xs text-slate-500 font-bold">
                        هیچ سابقه بایگانی‌شده‌ای برای «{currentStudent.name}» ثبت نشده است.
                      </p>
                    </div>
                  );
                }

                // If Cumulative Mode chosen:
                if (reportSelectedPeriodId === 'all_cumulative') {
                  const totalNet = studentArchivedRows.reduce((sum, r) => sum + (r.calc.netPayableTuition || 0), 0);
                  const totalGross = studentArchivedRows.reduce((sum, r) => sum + (r.calc.grossEarnedTuition || 0), 0);

                  return (
                    <div className="space-y-6">
                      {/* KPI Summary Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                        <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4">
                          <span className="text-slate-500 text-xs block font-bold">نام و پایه:</span>
                          <span className="text-sm font-black text-indigo-950 block mt-1">{currentStudent.name}</span>
                          <span className="text-[11px] text-indigo-700 font-bold block">{currentStudent.grade || 'عمومی'}</span>
                        </div>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                          <span className="text-slate-500 text-xs block font-bold">تعداد دوره‌های بایگانی:</span>
                          <span className="text-lg font-mono font-black text-emerald-900 block mt-1">{studentArchivedRows.length} دوره</span>
                        </div>
                        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
                          <span className="text-slate-500 text-xs block font-bold">جمع کل استحقاقی:</span>
                          <span className="text-lg font-mono font-black text-amber-950 block mt-1">{totalGross.toLocaleString('fa-IR')} تومان</span>
                        </div>
                        <div className="bg-emerald-600 text-white rounded-2xl p-4 shadow-md">
                          <span className="text-emerald-100 text-xs block font-bold">مجموع خالص واریزی تجمیعی:</span>
                          <span className="text-xl font-mono font-black block mt-1">{totalNet.toLocaleString('fa-IR')} تومان</span>
                        </div>
                      </div>

                      {/* Cumulative Table */}
                      <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                        <table className="w-full text-right text-xs">
                          <thead className="bg-slate-100 text-slate-700 font-black border-b border-slate-200">
                            <tr>
                              <th className="p-3">عنوان دوره بایگانی</th>
                              <th className="p-3 text-center">بازه زمانی</th>
                              <th className="p-3 text-center">شهریه پایه</th>
                              <th className="p-3 text-center text-emerald-800">جمع افزایش و مزایا</th>
                              <th className="p-3 text-center text-rose-800">کسورات انضباطی</th>
                              <th className="p-3 text-center text-amber-900 font-black">شهریه استحقاقی</th>
                              <th className="p-3 text-center text-rose-800">کسورات رفاهی و بدهی</th>
                              <th className="p-3 text-center text-emerald-900 bg-emerald-100/60 font-black">خالص دریافتی</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 font-medium">
                            {studentArchivedRows.map((r, idx) => (
                              <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                                <td className="p-3 font-bold text-slate-900">{r.periodTitle}</td>
                                <td className="p-3 text-center font-mono text-slate-500">{r.periodDates}</td>
                                <td className="p-3 text-center font-mono">{(r.calc.baseTuition || 0).toLocaleString('fa-IR')}</td>
                                <td className="p-3 text-center font-mono text-emerald-700 font-bold">+{(r.calc.totalAdditions || 0).toLocaleString('fa-IR')}</td>
                                <td className="p-3 text-center font-mono text-rose-700">-{(r.calc.type1DeductionsTotal || 0).toLocaleString('fa-IR')}</td>
                                <td className="p-3 text-center font-mono text-amber-900 font-bold">{(r.calc.grossEarnedTuition || 0).toLocaleString('fa-IR')}</td>
                                <td className="p-3 text-center font-mono text-rose-700">-{(r.calc.type2DeductionsTotal || 0).toLocaleString('fa-IR')}</td>
                                <td className="p-3 text-center font-mono font-black text-emerald-900 bg-emerald-50/50">{(r.calc.netPayableTuition || 0).toLocaleString('fa-IR')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                }

                // If specific period chosen:
                const selectedRow = studentArchivedRows.find(r => {
                  const periodObj = tuitionPeriods.find(p => p.id === reportSelectedPeriodId);
                  return periodObj && r.periodTitle === periodObj.title;
                }) || studentArchivedRows[0];

                const c = selectedRow.calc;

                return (
                  <div className="space-y-6">
                    {/* Compact Statement Bill (صورت حساب) */}
                    <div className="border-2 border-slate-900 rounded-3xl p-6 bg-white space-y-6 shadow-xs">
                      {/* Statement Header */}
                      <div className="flex flex-col sm:flex-row items-center justify-between border-b-2 border-slate-900 pb-4 gap-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 rounded-2xl bg-indigo-900 text-white flex items-center justify-center font-black text-lg">
                            م
                          </div>
                          <div>
                            <h3 className="text-base font-black text-slate-900">صورت‌حساب و فاکتور تفصیلی شهریه</h3>
                            <p className="text-xs text-slate-500 font-bold">{selectedRow.periodTitle} ({selectedRow.periodDates})</p>
                          </div>
                        </div>

                        <div className="text-left font-mono text-xs space-y-1">
                          <div className="font-bold text-slate-700">نام طلبه: <span className="text-slate-900 font-black">{resolveStudentDisplayNameFromList(students, c.studentId, c.studentName)}</span></div>
                          <div className="text-slate-500">کد ملی: {c.nationalId || '---'} | پایه: {c.grade || '---'}</div>
                          <div className="text-slate-500">حساب/شبا: {c.bankSheba || c.bankAccount || '---'}</div>
                        </div>
                      </div>

                      {/* Statement Breakdown Table */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {/* Column 1: Additions & Earned Tuition */}
                        <div className="border border-slate-200 rounded-2xl p-4 bg-emerald-50/30 space-y-3">
                          <h4 className="font-black text-emerald-900 text-xs border-b border-emerald-200 pb-2">۱. مزایا و موارد افزایش</h4>
                          <div className="space-y-2 text-xs font-medium">
                            <div className="flex justify-between"><span>شهریه پایه:</span><span className="font-mono font-bold">{(c.baseTuition || 0).toLocaleString('fa-IR')} تومان</span></div>
                            {(c.maritalBonus || 0) > 0 && <div className="flex justify-between text-emerald-800"><span>حق تاهل:</span><span className="font-mono font-bold">+{(c.maritalBonus || 0).toLocaleString('fa-IR')}</span></div>}
                            {(c.childAllowanceTotal || 0) > 0 && <div className="flex justify-between text-emerald-800"><span>حق اولاد:</span><span className="font-mono font-bold">+{(c.childAllowanceTotal || 0).toLocaleString('fa-IR')}</span></div>}
                            {(c.turbanAllowance || 0) > 0 && <div className="flex justify-between text-emerald-800"><span>پاداش معمم بودن:</span><span className="font-mono font-bold">+{(c.turbanAllowance || 0).toLocaleString('fa-IR')}</span></div>}
                            {(c.housingAllowance || 0) > 0 && <div className="flex justify-between text-emerald-800"><span>کمک هزینه مسکن:</span><span className="font-mono font-bold">+{(c.housingAllowance || 0).toLocaleString('fa-IR')}</span></div>}
                            {(c.studyBonusAmount || 0) > 0 && <div className="flex justify-between text-emerald-800"><span>پاداش ساعت مطالعه مازاد:</span><span className="font-mono font-bold">+{(c.studyBonusAmount || 0).toLocaleString('fa-IR')}</span></div>}
                            {(c.counselingBonusAmount || 0) > 0 && <div className="flex justify-between text-emerald-800"><span>پاداش کلاس‌های مشاوره:</span><span className="font-mono font-bold">+{(c.counselingBonusAmount || 0).toLocaleString('fa-IR')}</span></div>}
                          </div>
                          <div className="border-t border-emerald-200 pt-2 flex justify-between font-black text-amber-950 text-xs">
                            <span>مجموع شهریه استحقاقی:</span>
                            <span className="font-mono">{(c.grossEarnedTuition || 0).toLocaleString('fa-IR')} تومان</span>
                          </div>
                        </div>

                        {/* Column 2: Deductions & Transfers */}
                        <div className="border border-slate-200 rounded-2xl p-4 bg-rose-50/30 space-y-3">
                          <h4 className="font-black text-rose-900 text-xs border-b border-rose-200 pb-2">۲. کسورات و بازپرداخت‌ها</h4>
                          <div className="space-y-2 text-xs font-medium">
                            {(c.studyPenaltyAmount || 0) > 0 && <div className="flex justify-between text-rose-800"><span>جریمه کسری مطالعه:</span><span className="font-mono font-bold">-{(c.studyPenaltyAmount || 0).toLocaleString('fa-IR')}</span></div>}
                            {(c.absencePenaltyAmount || 0) > 0 && <div className="flex justify-between text-rose-800"><span>جریمه غیبت‌ها:</span><span className="font-mono font-bold">-{(c.absencePenaltyAmount || 0).toLocaleString('fa-IR')}</span></div>}
                            {(c.kitchenTransferAmount || 0) > 0 && <div className="flex justify-between text-rose-800"><span>هزینه نهار و شام:</span><span className="font-mono font-bold">-{(c.kitchenTransferAmount || 0).toLocaleString('fa-IR')}</span></div>}
                            {(c.loanInstallmentDeduction || 0) > 0 && <div className="flex justify-between text-rose-800"><span>قسط وام صندوق:</span><span className="font-mono font-bold">-{(c.loanInstallmentDeduction || 0).toLocaleString('fa-IR')}</span></div>}
                            {(c.qardFundTransferAmount || 0) > 0 && <div className="flex justify-between text-rose-800"><span>کمک به صندوق:</span><span className="font-mono font-bold">-{(c.qardFundTransferAmount || 0).toLocaleString('fa-IR')}</span></div>}
                            {((c.culturalTransferAmount || 0) + (c.otherTransferAmount || 0)) > 0 && <div className="flex justify-between text-rose-800"><span>سایر بدهی‌ها:</span><span className="font-mono font-bold">-{( (c.culturalTransferAmount || 0) + (c.otherTransferAmount || 0) ).toLocaleString('fa-IR')}</span></div>}
                            {(c.manualAdjustmentAmount || 0) !== 0 && (
                              <div className="flex justify-between text-indigo-900 font-bold border-t border-slate-200 pt-1">
                                <span>تعدیل دستی:</span>
                                <span className="font-mono">{(c.manualAdjustmentAmount || 0) > 0 ? `+${c.manualAdjustmentAmount}` : c.manualAdjustmentAmount}</span>
                              </div>
                            )}
                          </div>
                          <div className="border-t border-rose-200 pt-2 flex justify-between font-black text-rose-950 text-xs">
                            <span>مجموع کل کسورات:</span>
                            <span className="font-mono">-{(c.type2DeductionsTotal || 0).toLocaleString('fa-IR')} تومان</span>
                          </div>
                        </div>
                      </div>

                      {/* Net Total Payable Highlight Footer */}
                      <div className="bg-slate-900 text-white rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                        <div className="text-xs font-bold">
                          خالص واریزی و قابل پرداخت این دوره به حساب طلبه:
                        </div>
                        <div className="text-2xl font-mono font-black text-emerald-400">
                          {(c.netPayableTuition || 0).toLocaleString('fa-IR')} <span className="text-xs font-normal text-white">تومان</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* MODAL 1: تنظیمات مستقل محاسبه شهریه و قوانین مالی             */}
      {/* ------------------------------------------------------------- */}
      <TuitionSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        settings={settings}
        setSettings={setSettings}
        destinationAccounts={destinationAccounts}
        claimCategories={claimCategories}
        onSave={handleSaveSettings}
      />

            {/* ------------------------------------------------------------- */}
      {/* MODAL 2: ایجاد دوره پرداخت شهریه                             */}
      {/* ------------------------------------------------------------- */}
      <AnimatePresence>
        {isNewPeriodModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden"
              dir="rtl"
            >
              <div className="p-5 bg-emerald-700 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Calendar size={20} />
                  <div>
                    <h3 className="text-base font-black">ایجاد دوره جدید پرداخت شهریه</h3>
                    <p className="text-xs text-emerald-100">تعیین عنوان دوره و بازه زمانی استخراج فعالیت‌ها</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNewPeriodModalOpen(false)}
                  className="p-1.5 text-emerald-100 hover:text-white rounded-xl hover:bg-emerald-600 transition-all cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleConfirmPeriodRange} className="p-6 space-y-4 text-xs">
                <div>
                  <label className="block text-slate-700 font-bold mb-1.5">عنوان دوره پرداخت:</label>
                  <input
                    type="text"
                    required
                    value={newPeriodTitle}
                    onChange={e => setNewPeriodTitle(e.target.value)}
                    placeholder="مثال: شهریه مهر ماه ۱۴۰۳"
                    className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-bold outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1.5">تاریخ شروع دوره:</label>
                    <ShamsiDatePicker
                      value={newPeriodStartDate}
                      onChange={setNewPeriodStartDate}
                      placeholder="تاریخ شروع"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-bold mb-1.5">تاریخ پایان دوره:</label>
                    <ShamsiDatePicker
                      value={newPeriodEndDate}
                      onChange={setNewPeriodEndDate}
                      placeholder="تاریخ پایان"
                    />
                  </div>
                </div>

                <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 text-emerald-900 space-y-1">
                  <div className="font-bold flex items-center gap-1">
                    <Info size={14} className="text-emerald-700" />
                    <span>پنجره زمانی محاسبات دوره:</span>
                  </div>
                  <p className="text-[11px] text-emerald-800 leading-relaxed">
                    با تایید این بخش، وارد فرآیند بررسی کارکرد طلاب و محاسبه مکانیزه شهریه برای این بازه زمانی خواهید شد.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsNewPeriodModalOpen(false)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer shadow-md flex items-center gap-1.5"
                  >
                    <Check size={16} />
                    <span>تایید و ورود به دوره پرداخت شهریه</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 3: فیش تفکیکی و تمامی فاکتورهای موثر طلبه             */}
      {/* ------------------------------------------------------------- */}
      <AnimatePresence>
        {selectedSlipDetail && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden my-8"
              dir="rtl"
            >
              {/* Slip Header */}
              <div className="p-6 bg-slate-900 text-white flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-mono text-emerald-400 font-bold block uppercase tracking-wider">
                    فیش رسمی پرداخت شهریه و کارکرد
                  </span>
                  <h3 className="text-base font-black mt-0.5">
                    {resolveStudentDisplayNameFromList(students, selectedSlipDetail.studentId, selectedSlipDetail.studentName)} ({selectedSlipDetail.grade})
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-slate-400 font-mono mt-1">
                    <span>دوره: {selectedSlipDetail.periodTitle || 'شهریه جاری'}</span>
                    <span>•</span>
                    <span>کد ملی: {selectedSlipDetail.nationalId || '---'}</span>
                    <span>•</span>
                    <span>کد موسسه: {selectedSlipDetail.instituteCode || '---'}</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handlePrintSlip}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <Printer size={14} />
                    <span>چاپ فیش</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSlipDetail(null)}
                    className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-all cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* Slip Body */}
              <div className="p-6 space-y-5 text-xs">
                {/* Banking & Identity Strip */}
                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-slate-500 block text-[11px]">وضعیت تاهل و سکونت:</span>
                    <span className="font-bold text-slate-800">
                      {selectedSlipDetail.maritalStatus} {selectedSlipDetail.childrenCount ? `• ${selectedSlipDetail.childrenCount} فرزند` : ''} • سکونت: {selectedSlipDetail.livingStatus || 'پدری'} {selectedSlipDetail.isTammam ? '• معمم' : ''}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">شماره حساب / شبا بانکی:</span>
                    <span className="font-mono font-bold text-slate-800">
                      {selectedSlipDetail.bankSheba || selectedSlipDetail.bankAccount || 'ثبت نشده'}
                    </span>
                  </div>
                </div>

                {/* Section 1: Earnings / Additions Breakdown */}
                <div className="space-y-2">
                  <h4 className="font-black text-emerald-800 flex items-center gap-1">
                    <CheckCircle2 size={14} className="text-emerald-600" />
                    <span>۱. شهریه پایه، مزایا و پاداش‌ها (Earnings)</span>
                  </h4>
                  <div className="bg-emerald-50/50 rounded-2xl border border-emerald-100 divide-y divide-emerald-100/60 p-3 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-slate-700">شهریه پایه مصوب دوره:</span>
                      <span className="font-mono font-bold text-slate-900">
                        {(selectedSlipDetail.baseTuition || 0).toLocaleString('fa-IR')} تومان
                      </span>
                    </div>

                    {(selectedSlipDetail.maritalBonus || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700">پاداش تاهل:</span>
                        <span className="font-mono font-bold text-emerald-700">
                          +{(selectedSlipDetail.maritalBonus || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    {(selectedSlipDetail.childAllowanceTotal || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700">حق اولاد ({selectedSlipDetail.childrenCount} فرزند):</span>
                        <span className="font-mono font-bold text-emerald-700">
                          +{(selectedSlipDetail.childAllowanceTotal || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    {(selectedSlipDetail.turbanAllowance || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700">پاداش تلبس / معمم بودن:</span>
                        <span className="font-mono font-bold text-emerald-700">
                          +{(selectedSlipDetail.turbanAllowance || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    {(selectedSlipDetail.housingAllowance || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700">کمک هزینه مسکن ({selectedSlipDetail.livingStatus}):</span>
                        <span className="font-mono font-bold text-emerald-700">
                          +{(selectedSlipDetail.housingAllowance || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    {(selectedSlipDetail.studyBonusAmount || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700">
                          پاداش مطالعه مازاد بر موظفی ({Math.floor((selectedSlipDetail.studyMinutesTotal || 0) / 60)} ساعت مطالعه):
                        </span>
                        <span className="font-mono font-bold text-emerald-700">
                          +{(selectedSlipDetail.studyBonusAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    {(selectedSlipDetail.counselingBonusAmount || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700">
                          پاداش ارزیابی کلاس‌های مشاوره ({selectedSlipDetail.counselingGradeACount} الف، {selectedSlipDetail.counselingGradeBCount} ب):
                        </span>
                        <span className="font-mono font-bold text-emerald-700">
                          +{(selectedSlipDetail.counselingBonusAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    {(selectedSlipDetail.manualAdjustmentAmount || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1 bg-emerald-100/40 p-1.5 rounded-lg">
                        <span className="text-emerald-900 font-bold">
                          افزایش دستی مسئول مالی {selectedSlipDetail.manualAdjustmentReason ? `(${selectedSlipDetail.manualAdjustmentReason})` : ''}:
                        </span>
                        <span className="font-mono font-bold text-emerald-800">
                          +{(selectedSlipDetail.manualAdjustmentAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1.5 font-bold text-slate-800 border-t border-emerald-200">
                      <span>جمع ناخالص و پاداش‌ها:</span>
                      <span className="font-mono font-black text-emerald-800">
                        {((selectedSlipDetail.baseTuition || 0) + (selectedSlipDetail.totalAdditions || 0)).toLocaleString('fa-IR')} تومان
                      </span>
                    </div>
                  </div>
                </div>

                {/* Section 2: Type 1 Direct Penalties */}
                <div className="space-y-2">
                  <h4 className="font-black text-rose-800 flex items-center gap-1">
                    <XCircle size={14} className="text-rose-600" />
                    <span>۲. کسورات نوع اول - مستقیم (کاهنده از استحقاقی)</span>
                  </h4>
                  <div className="bg-rose-50/50 rounded-2xl border border-rose-100 divide-y divide-rose-100/60 p-3 space-y-1.5 text-[11px]">
                    {(selectedSlipDetail.absencePenaltyAmount || 0) > 0 ? (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700">
                          کسر غیبت کلاسی ({selectedSlipDetail.unexcusedAbsenceCount} غیرموجه، {selectedSlipDetail.excusedAbsenceCount} موجه):
                        </span>
                        <span className="font-mono font-bold text-rose-700">
                          -{(selectedSlipDetail.absencePenaltyAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pt-1 text-slate-400">
                        <span>کسر غیبت کلاسی:</span>
                        <span>۰ تومان</span>
                      </div>
                    )}

                    {(selectedSlipDetail.studyPenaltyAmount || 0) > 0 ? (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700">جریمه کسری ساعت مطالعه نسبت به موظفی:</span>
                        <span className="font-mono font-bold text-rose-700">
                          -{(selectedSlipDetail.studyPenaltyAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pt-1 text-slate-400">
                        <span>جریمه کسری مطالعه:</span>
                        <span>۰ تومان</span>
                      </div>
                    )}

                    {(selectedSlipDetail.manualAdjustmentAmount || 0) < 0 && (
                      <div className="flex items-center justify-between pt-1 bg-rose-100/50 p-1.5 rounded-lg">
                        <span className="text-rose-900 font-bold">
                          کاهش دستی مسئول مالی {selectedSlipDetail.manualAdjustmentReason ? `(${selectedSlipDetail.manualAdjustmentReason})` : ''}:
                        </span>
                        <span className="font-mono font-bold text-rose-800">
                          {Math.abs(selectedSlipDetail.manualAdjustmentAmount || 0).toLocaleString('fa-IR')} تومان-
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1.5 font-bold text-rose-900 border-t border-rose-200">
                      <span>جمع کسورات نوع اول:</span>
                      <span className="font-mono font-black text-rose-800">
                        -{(selectedSlipDetail.type1DeductionsTotal || 0).toLocaleString('fa-IR')} تومان
                      </span>
                    </div>
                  </div>
                </div>

                {/* Gross Earned / Upper Management Invoiced Amount */}
                <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-300 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-black text-amber-900 block">شهریه استحقاقی مصوب (فاکتور بالادستی):</span>
                    <span className="text-[10px] text-amber-700">پایه + اضافات - کسورات نوع اول</span>
                  </div>
                  <div className="font-mono font-black text-base text-amber-900">
                    {(selectedSlipDetail.grossEarnedTuition || 0).toLocaleString('fa-IR')} <span className="text-xs font-sans">تومان</span>
                  </div>
                </div>

                {/* Section 3: Type 2 Transfer Deductions to Destination Accounts */}
                <div className="space-y-2">
                  <h4 className="font-black text-indigo-900 flex items-center gap-1">
                    <ArrowLeftRight size={14} className="text-indigo-600" />
                    <span>۳. کسورات نوع دوم - حواله به حساب‌های مقصد</span>
                  </h4>
                  <div className="bg-indigo-50/40 rounded-2xl border border-indigo-100 divide-y divide-indigo-100/60 p-3 space-y-1.5 text-[11px]">
                    {(selectedSlipDetail.kitchenTransferAmount || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700 flex items-center gap-1">
                          <UtensilsCrossed size={12} className="text-amber-600" />
                          <span>سهم آشپزخانه و نهار ({selectedSlipDetail.lunchDaysCount} روز):</span>
                        </span>
                        <span className="font-mono font-bold text-indigo-700">
                          -{(selectedSlipDetail.kitchenTransferAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    {(selectedSlipDetail.culturalTransferAmount || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700 flex items-center gap-1">
                          <BookOpen size={12} className="text-teal-600" />
                          <span>سهم امور فرهنگی و عتبات:</span>
                        </span>
                        <span className="font-mono font-bold text-indigo-700">
                          -{(selectedSlipDetail.culturalTransferAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    {(selectedSlipDetail.qardFundTransferAmount || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700 flex items-center gap-1">
                          <CreditCard size={12} className="text-indigo-600" />
                          <span>سهم صندوق قرض‌الحسنه (اقساط وام و پس‌انداز):</span>
                        </span>
                        <span className="font-mono font-bold text-indigo-700">
                          -{(selectedSlipDetail.qardFundTransferAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    {(selectedSlipDetail.otherTransferAmount || 0) > 0 && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-700">سایر مطالبات و بدهی‌های انتقالی:</span>
                        <span className="font-mono font-bold text-indigo-700">
                          -{(selectedSlipDetail.otherTransferAmount || 0).toLocaleString('fa-IR')} تومان
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1.5 font-bold text-indigo-950 border-t border-indigo-200">
                      <span>مجموع حواله‌های انتقالی نوع دوم:</span>
                      <span className="font-mono font-black text-indigo-900">
                        -{(selectedSlipDetail.type2DeductionsTotal || 0).toLocaleString('fa-IR')} تومان
                      </span>
                    </div>
                  </div>
                </div>

                {/* Net Payable Highlight */}
                <div className="bg-slate-900 text-white p-4 rounded-2xl flex items-center justify-between shadow-lg">
                  <div>
                    <span className="text-xs text-slate-400 block font-bold">خالص نهایی واریز پایا به طلبه:</span>
                    <span className="text-[10px] text-emerald-400 font-mono">
                      {selectedSlipDetail.bankSheba || 'حساب پیش‌فرض'}
                    </span>
                  </div>
                  <div className="text-2xl font-black font-mono text-emerald-400">
                    {(selectedSlipDetail.netPayableTuition || 0).toLocaleString('fa-IR')} <span className="text-xs text-slate-300 font-sans">تومان</span>
                  </div>
                </div>

                {/* Signature Strip */}
                <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500 font-medium">
                  <div>امضای امور مالی: {currentUser?.fullName || 'مسئول مالی'}</div>
                  <div>امضای معاونت آموزش</div>
                  <div>امضا و تایید مدیریت مدرسه</div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 3.5: چاپ رسمی صورت‌وضعیت و حواله‌های تفکیکی بالادستی   */}
      {/* ------------------------------------------------------------- */}
      <AnimatePresence>
        {isUpperManagementPrintOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden my-6 printable-area"
              dir="rtl"
            >
              <div className="p-5 bg-slate-900 text-white flex items-center justify-between print:hidden">
                <div className="flex items-center gap-2">
                  <FileText size={20} className="text-amber-400" />
                  <div>
                    <h3 className="text-base font-black">صورت‌وضعیت و فاکتور تفکیکی رسمی بالادستی</h3>
                    <p className="text-xs text-slate-400">حواله‌های مقاصد واریزی + لیست پایا طلاب</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <Printer size={14} />
                    <span>چاپ یا ذخیره PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsUpperManagementPrintOpen(false)}
                    className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-all cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                </div>
              </div>

              {/* Official Invoice Sheet */}
              <div className="p-8 space-y-6 text-slate-800">
                {/* Official Header */}
                <div className="border-b-2 border-slate-900 pb-4 flex items-center justify-between">
                  <div className="text-right space-y-1">
                    <h2 className="text-lg font-black text-slate-900">حوزه علمیه و موسسه تخصصی</h2>
                    <p className="text-xs text-slate-600">گزارش صورت‌وضعیت مالی و حواله‌های تفکیکی شهریه</p>
                    <p className="text-xs font-bold text-slate-800">دوره: {newPeriodTitle} (بازه {startDate} الی {endDate})</p>
                  </div>
                  <div className="text-left text-xs font-mono space-y-1">
                    <div>تاریخ صدور: {new Date().toLocaleDateString('fa-IR')}</div>
                    <div>شماره فاکتور: {Math.floor(100000 + Math.random() * 900000)}</div>
                    <div>وضعیت: <span className="text-emerald-700 font-bold">تراز شده و آماده پرداخت</span></div>
                  </div>
                </div>

                {/* Section A: 4-Way Transfer Orders Box */}
                <div className="space-y-2">
                  <h4 className="font-black text-sm text-slate-900">الف) جدول تفکیک حواله‌های بانکی (حساب‌های مقصد):</h4>
                  <table className="w-full text-right text-xs border border-slate-300">
                    <thead className="bg-slate-100 border-b border-slate-300 font-bold">
                      <tr>
                        <th className="p-2 border-l border-slate-300">ردیف</th>
                        <th className="p-2 border-l border-slate-300">عنوان حساب مقصد</th>
                        <th className="p-2 border-l border-slate-300">نام بانک / شماره حساب / شبا</th>
                        <th className="p-2 border-l border-slate-300">نوع حواله</th>
                        <th className="p-2 text-left font-black">مبلغ حواله (تومان)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <tr>
                        <td className="p-2 border-l border-slate-300 font-mono">۱</td>
                        <td className="p-2 border-l border-slate-300 font-bold">حساب آشپزخانه و سلف (نهار و تغذیه)</td>
                        <td className="p-2 border-l border-slate-300 font-mono text-[11px]">
                          {destinationAccounts.find(a => a.category === 'kitchen')?.shebaNumber || 'حساب سلف مدرسه'}
                        </td>
                        <td className="p-2 border-l border-slate-300">حواله درون‌سازمانی</td>
                        <td className="p-2 font-mono font-bold text-left">{totalKitchenTransferSum.toLocaleString('fa-IR')}</td>
                      </tr>
                      <tr>
                        <td className="p-2 border-l border-slate-300 font-mono">۲</td>
                        <td className="p-2 border-l border-slate-300 font-bold">امور فرهنگی و زیارتی (عتبات و اردوها)</td>
                        <td className="p-2 border-l border-slate-300 font-mono text-[11px]">
                          {destinationAccounts.find(a => a.category === 'cultural')?.shebaNumber || 'حساب امور فرهنگی'}
                        </td>
                        <td className="p-2 border-l border-slate-300">حواله درون‌سازمانی</td>
                        <td className="p-2 font-mono font-bold text-left">{totalCulturalTransferSum.toLocaleString('fa-IR')}</td>
                      </tr>
                      <tr>
                        <td className="p-2 border-l border-slate-300 font-mono">۳</td>
                        <td className="p-2 border-l border-slate-300 font-bold">صندوق قرض‌الحسنه (اقساط وام و پس‌انداز)</td>
                        <td className="p-2 border-l border-slate-300 font-mono text-[11px]">
                          {destinationAccounts.find(a => a.category === 'qard_fund')?.shebaNumber || 'حساب صندوق قرض‌الحسنه'}
                        </td>
                        <td className="p-2 border-l border-slate-300">حواله تجمیعی صندوق</td>
                        <td className="p-2 font-mono font-bold text-left">{totalQardFundTransferSum.toLocaleString('fa-IR')}</td>
                      </tr>
                      {totalResearchTransferSum > 0 && (
                        <tr>
                          <td className="p-2 border-l border-slate-300 font-mono">+</td>
                          <td className="p-2 border-l border-slate-300 font-bold">حساب مسئول پژوهش</td>
                          <td className="p-2 border-l border-slate-300 font-mono text-[11px]">
                            {destinationAccounts.find(a => a.id === settings.researchAccountId)?.shebaNumber || 'حساب پژوهش'}
                          </td>
                          <td className="p-2 border-l border-slate-300">حواله درون‌سازمانی</td>
                          <td className="p-2 font-mono font-bold text-left">{totalResearchTransferSum.toLocaleString('fa-IR')}</td>
                        </tr>
                      )}
                      {totalEducationTransferSum > 0 && (
                        <tr>
                          <td className="p-2 border-l border-slate-300 font-mono">+</td>
                          <td className="p-2 border-l border-slate-300 font-bold">حساب مسئول آموزش</td>
                          <td className="p-2 border-l border-slate-300 font-mono text-[11px]">
                            {destinationAccounts.find(a => a.id === settings.educationAccountId)?.shebaNumber || 'حساب آموزش'}
                          </td>
                          <td className="p-2 border-l border-slate-300">حواله درون‌سازمانی</td>
                          <td className="p-2 font-mono font-bold text-left">{totalEducationTransferSum.toLocaleString('fa-IR')}</td>
                        </tr>
                      )}
                      {totalOtherTransferSum > 0 && (
                        <tr>
                          <td className="p-2 border-l border-slate-300 font-mono">+</td>
                          <td className="p-2 border-l border-slate-300 font-bold">سایر حساب‌های مقصد</td>
                          <td className="p-2 border-l border-slate-300 font-mono text-[11px]">سایر حواله‌های انتقالی</td>
                          <td className="p-2 border-l border-slate-300">حواله درون‌سازمانی</td>
                          <td className="p-2 font-mono font-bold text-left">{totalOtherTransferSum.toLocaleString('fa-IR')}</td>
                        </tr>
                      )}
                      <tr>
                        <td className="p-2 border-l border-slate-300 font-mono">۴</td>
                        <td className="p-2 border-l border-slate-300 font-bold">حساب‌های بانکی طلاب (فایل تسویه پایا)</td>
                        <td className="p-2 border-l border-slate-300 text-[11px]">واریز به شبای انفرادی طلاب ({calculatedTuitions.length} نفر)</td>
                        <td className="p-2 border-l border-slate-300">فایل پایا گروهی</td>
                        <td className="p-2 font-mono font-black text-emerald-800 text-left">{totalNetPayoutSum.toLocaleString('fa-IR')}</td>
                      </tr>
                      <tr className="bg-slate-100 font-black text-slate-900 border-t-2 border-slate-400">
                        <td colSpan={4} className="p-2 text-right">جمع کل فاکتور مصوب استحقاقی ارسالی به بالادستی:</td>
                        <td className="p-2 font-mono text-left text-sm">{totalGrossTuitionSum.toLocaleString('fa-IR')} تومان</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Section B: Student List */}
                <div className="space-y-2">
                  <h4 className="font-black text-sm text-slate-900">ب) ریز اسامی، شماره شبا و خالص پرداختی پایا:</h4>
                  <table className="w-full text-right text-[11px] border border-slate-300">
                    <thead className="bg-slate-100 border-b border-slate-300 font-bold">
                      <tr>
                        <th className="p-1.5 border-l border-slate-300">ردیف</th>
                        <th className="p-1.5 border-l border-slate-300">نام و نام خانوادگی</th>
                        <th className="p-1.5 border-l border-slate-300">پایه</th>
                        <th className="p-1.5 border-l border-slate-300">شماره شبا بانکی</th>
                        <th className="p-1.5 border-l border-slate-300">شهریه استحقاقی</th>
                        <th className="p-1.5 border-l border-slate-300">کسورات انتقالی</th>
                        <th className="p-1.5 font-black text-left">خالص پرداختی (تومان)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {calculatedTuitions.map((c, i) => (
                        <tr key={c.studentId}>
                          <td className="p-1.5 border-l border-slate-300 font-mono">{i + 1}</td>
                          <td className="p-1.5 border-l border-slate-300 font-bold">{resolveStudentDisplayNameFromList(students, c.studentId, c.studentName)}</td>
                          <td className="p-1.5 border-l border-slate-300">{c.grade}</td>
                          <td className="p-1.5 border-l border-slate-300 font-mono text-[10px]">{c.bankSheba || c.bankAccount || '---'}</td>
                          <td className="p-1.5 border-l border-slate-300 font-mono">{c.grossEarnedTuition.toLocaleString('fa-IR')}</td>
                          <td className="p-1.5 border-l border-slate-300 font-mono text-rose-700">{c.type2DeductionsTotal.toLocaleString('fa-IR')}</td>
                          <td className="p-1.5 font-mono font-bold text-left">{c.netPayableTuition.toLocaleString('fa-IR')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 3-Tier Signatures */}
                <div className="pt-8 grid grid-cols-3 gap-6 text-center text-xs font-bold text-slate-800">
                  <div className="space-y-12">
                    <div>مسئول امور مالی</div>
                    <div className="border-t border-slate-400 pt-2 font-normal text-slate-500">{currentUser?.fullName || 'مسئول مالی'}</div>
                  </div>
                  <div className="space-y-12">
                    <div>معاونت آموزش و پژوهش</div>
                    <div className="border-t border-slate-400 pt-2 font-normal text-slate-500">مهر و امضا</div>
                  </div>
                  <div className="space-y-12">
                    <div>ریاست و مدیریت عالی مدرسه</div>
                    <div className="border-t border-slate-400 pt-2 font-normal text-slate-500">تایید نهایی و صدور چک/پایا</div>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 3.6: تفصیل و مدیریت بدهی‌های سایر کلاینت (تفصیل بدهی‌ها) */}
      {/* ------------------------------------------------------------- */}
      <AnimatePresence>
        {selectedStudentForDebtDetail && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden my-8"
              dir="rtl"
            >
              <div className="p-6 bg-slate-900 text-white flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black">تفصیل و مدیریت بدهی‌های {resolveStudentDisplayNameFromList(students, selectedStudentForDebtDetail.studentId, selectedStudentForDebtDetail.studentName)}</h3>
                  <span className="text-xs text-slate-400">پایه تحصیلی: {selectedStudentForDebtDetail.grade || 'نامشخص'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudentForDebtDetail(null);
                    setNewDebtTitle('');
                    setNewDebtAmount('');
                    setNewDebtMonthly('');
                  }}
                  className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-all cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-6 space-y-6">
                {/* Existing Debts list */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-800">لیست بدهی‌ها و مطالبات ثبت‌شده:</h4>
                  
                  {claimsList.filter(c => c.studentId === selectedStudentForDebtDetail.studentId).length === 0 ? (
                    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center">
                      <p className="text-xs text-slate-500 font-bold">هیچ بدهی فعالی برای این طلبه ثبت نشده است.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
                      <table className="w-full text-right text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                            <th className="py-2.5 px-3">عنوان بدهی</th>
                            <th className="py-2.5 px-3 text-center">مبلغ کل (تومان)</th>
                            <th className="py-2.5 px-3 text-center">مانده (تومان)</th>
                            <th className="py-2.5 px-3 text-center">قسط این دوره (تومان)</th>
                            <th className="py-2.5 px-3 text-center">وضعیت</th>
                            <th className="py-2.5 px-3 text-center">حذف</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {claimsList
                            .filter(c => c.studentId === selectedStudentForDebtDetail.studentId)
                            .map((claim) => (
                              <tr key={claim.id} className="hover:bg-slate-50/60 transition-colors">
                                <td className="py-2.5 px-3 font-bold text-slate-800">{claim.claimTitle}</td>
                                <td className="py-2.5 px-3 text-center font-mono font-bold">
                                  {claim.totalDebtAmount.toLocaleString('fa-IR')}
                                </td>
                                <td className="py-2.5 px-3 text-center font-mono text-rose-600 font-bold">
                                  {(claim.remainingAmount ?? claim.totalDebtAmount).toLocaleString('fa-IR')}
                                </td>
                                <td className="py-2.5 px-3 text-center font-mono text-amber-900">
                                  {(claim.monthlyDeductionAmount || 0).toLocaleString('fa-IR')}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <span className={cn(
                                    "px-2 py-0.5 rounded-full text-[10px] font-bold",
                                    claim.status === 'active' ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                                    claim.status === 'completed' ? "bg-slate-100 text-slate-600 border border-slate-200" :
                                    "bg-amber-50 text-amber-700 border border-amber-200"
                                  )}>
                                    {claim.status === 'active' ? 'فعال' : claim.status === 'completed' ? 'تسویه شده' : 'متوقف'}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteDebtDetail(claim.id)}
                                    className="p-1 text-rose-600 hover:text-rose-900 hover:bg-rose-50 rounded-lg transition-all cursor-pointer"
                                    title="حذف بدهی"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Add New Debt Form */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <PlusCircle size={16} className="text-indigo-600" />
                    <span>ثبت و انتساب بدهی جدید به طلبه</span>
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">عنوان بدهی / کسر ماهانه</label>
                      <input
                        type="text"
                        placeholder="مثال: اقساط خرید کتب آموزشی"
                        value={newDebtTitle}
                        onChange={e => setNewDebtTitle(e.target.value)}
                        className="w-full p-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">دسته‌بندی بدهی</label>
                      <select
                        value={newDebtCategory}
                        onChange={e => setNewDebtCategory(e.target.value)}
                        className="w-full p-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 bg-white"
                      >
                        <option value="سایر بدهی‌ها">سایر بدهی‌ها (عمومی)</option>
                        <option value="امور فرهنگی (عتبات/اردو)">امور فرهنگی (عتبات/اردو)</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">مبلغ کل بدهی (تومان)</label>
                      <input
                        type="number"
                        placeholder="مثال: 500000"
                        value={newDebtAmount}
                        onChange={e => setNewDebtAmount(e.target.value)}
                        className="w-full p-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 bg-white font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">مبلغ کسر قسط هر دوره (تومان)</label>
                      <input
                        type="number"
                        placeholder="خالی بگذارید تا خودکار در ۵ قسط محاسبه شود"
                        value={newDebtMonthly}
                        onChange={e => setNewDebtMonthly(e.target.value)}
                        className="w-full p-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 bg-white font-mono"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddDebtDetail}
                    className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Plus size={16} />
                    <span>افزودن و ثبت نهایی بدهی روی پرونده مالی طلبه</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 3.7: تایید نهایی و بایگانی کل دوره شهریه طلاب          */}
      {/* ------------------------------------------------------------- */}
      <AnimatePresence>
        {isFinalizeWarningModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
              dir="rtl"
            >
              <div className="p-5 bg-rose-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={20} className="text-amber-400 animate-pulse" />
                  <h3 className="text-sm font-black">تایید و ثبت نهایی دوره شهریه جاری</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsFinalizeWarningModalOpen(false)}
                  className="p-1.5 text-rose-300 hover:text-white rounded-xl hover:bg-rose-800 transition-all cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  آیا از بستن، ثبت نهایی و انتقال دوره شهریه <span className="font-bold text-slate-900">«{newPeriodTitle}»</span> به بایگانی اطمینان کامل دارید؟
                </p>
                
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-rose-900 space-y-2">
                  <h4 className="text-[11px] font-bold">⚠️ توجه فرمایید:</h4>
                  <ul className="list-disc list-inside text-[11px] space-y-1">
                    <li>پس از تایید، کلیه محاسبات، کسری‌ها و پاداش‌های این دوره فریز خواهند شد.</li>
                    <li>مانده بدهی‌های طلاب به صورت خودکار بر اساس اقساط این دوره کسر و به‌روزرسانی خواهد شد.</li>
                    <li>گزارش اکسل رسمی پایا و گزارش‌های بالادستی این دوره قفل و بایگانی می‌شوند.</li>
                  </ul>
                </div>

                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500">تعداد پرونده‌های محاسبه شده:</span>
                    <span className="font-bold text-slate-800">{calculatedTuitions.length.toLocaleString('fa-IR')} نفر</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">مجموع خالص پرداختی طلاب:</span>
                    <span className="font-mono font-black text-slate-900">{totalNetPayoutSum.toLocaleString('fa-IR')} تومان</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-2 text-[11px]">
                    <span className="text-slate-500">سهم انتقالی به صندوق قرض‌الحسنه:</span>
                    <span className="font-mono text-teal-800 font-bold">{totalQardFundTransferSum.toLocaleString('fa-IR')} تومان</span>
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleFinalizeTuitionPeriod}
                    disabled={isFinalizing}
                    className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    {isFinalizing ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        <span>در حال ثبت نهایی و ذخیره در دیتابیس...</span>
                      </>
                    ) : (
                      <>
                        <CheckCheck size={16} />
                        <span>تایید و ثبت نهایی در دیتابیس</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => !isFinalizing && setIsFinalizeWarningModalOpen(false)}
                    disabled={isFinalizing}
                    className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    انصراف
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ------------------------------------------------------------- */}
      {/* MODAL 4: ویرایش پرونده مالی و وضعیت زندگی طلبه                */}
      {/* ------------------------------------------------------------- */}
      <AnimatePresence>
        {editingProfileStudent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden"
              dir="rtl"
            >
              <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Edit3 size={18} className="text-emerald-400" />
                  <div>
                    <h3 className="text-base font-black">ویرایش پرونده زندگی و مالی {formatStudentDisplayName(editingProfileStudent)}</h3>
                    <span className="text-xs text-slate-400">{editingProfileStudent.grade}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingProfileStudent(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-all cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSaveStudentProfile} className="p-6 space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">وضعیت تاهل:</label>
                    <select
                      value={profIsMarried ? 'متاهل' : 'مجرد'}
                      onChange={e => setProfIsMarried(e.target.value === 'متاهل')}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none"
                    >
                      <option value="مجرد">مجرد</option>
                      <option value="متاهل">متاهل</option>
                    </select>
                  </div>

                  {profIsMarried && (
                    <div>
                      <label className="block text-slate-700 font-bold mb-1">تعداد فرزندان:</label>
                      <input
                        type="number"
                        value={profChildren}
                        onChange={e => setProfChildren(Number(e.target.value))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800 outline-none"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">وضعیت سکونت:</label>
                    <select
                      value={profLivingStatus}
                      onChange={e => setProfLivingStatus(e.target.value as any)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none"
                    >
                      <option value="پدری">منزل پدری / بومی</option>
                      <option value="خوابگاه">خوابگاه مدرسه</option>
                      <option value="اجاره ای">منزل اجاره‌ای</option>
                      <option value="شخصی">منزل شخصی</option>
                      <option value="سایر">سایر</option>
                    </select>
                  </div>

                  <div className="flex items-center pt-5">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={profIsRobed}
                        onChange={e => setProfIsRobed(e.target.checked)}
                        className="rounded text-emerald-600 w-4 h-4"
                      />
                      <span>معمم (ملبس به لباس روحانیت)</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">روزهای استفاده از نهار در ماه:</label>
                    <input
                      type="number"
                      value={profLunchDays}
                      onChange={e => setProfLunchDays(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">کمک ماهانه به صندوق (تومان):</label>
                    <input
                      type="number"
                      value={profFundContribution}
                      onChange={e => setProfFundContribution(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">شماره حساب بانکی:</label>
                    <input
                      type="text"
                      value={profBankAccount}
                      onChange={e => setProfBankAccount(e.target.value)}
                      placeholder="مثال: ۱۲۳۴۵۶۷۸"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">شماره شبا (IBAN):</label>
                    <input
                      type="text"
                      value={profBankSheba}
                      onChange={e => setProfBankSheba(e.target.value)}
                      placeholder="IR..."
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono text-slate-800 outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditingProfileStudent(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer shadow-md flex items-center gap-1.5"
                  >
                    <Check size={16} />
                    <span>ذخیره پرونده</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ------------------------------------------------------------- */}
      {/* MODAL: مشاهده جزئیات گزارش مالی آموزش                          */}
      {/* ------------------------------------------------------------- */}
      <AnimatePresence>
        {selectedEduReportForPreview && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden my-8"
              dir="rtl"
            >
              <div className="p-5 bg-indigo-900 text-white flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black">جزئیات گزارش مالی آموزش: {selectedEduReportForPreview.title}</h3>
                  <p className="text-xs text-indigo-200 mt-0.5">
                    بازه زمانی: {selectedEduReportForPreview.dateRangeStr || selectedEduReportForPreview.month} | فرستنده: {selectedEduReportForPreview.senderUserName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedEduReportForPreview(null)}
                  className="p-1.5 text-indigo-200 hover:text-white rounded-xl hover:bg-indigo-800 transition-all cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
                {selectedEduReportForPreview.notes && (
                  <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-xl text-indigo-900">
                    <span className="font-bold">یادداشت مسئول آموزش: </span>
                    <span>{selectedEduReportForPreview.notes}</span>
                  </div>
                )}

                <div className="rounded-2xl border border-slate-200 overflow-hidden">
                  <table className="w-full text-right text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                        <th className="py-2.5 px-3">ردیف</th>
                        <th className="py-2.5 px-3">نام طلبه</th>
                        <th className="py-2.5 px-3">پایه</th>
                        <th className="py-2.5 px-3">نوع تغییر</th>
                        <th className="py-2.5 px-3">مبلغ (تومان)</th>
                        <th className="py-2.5 px-3">علت و توضیحات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedEduReportForPreview.items.map((it, idx) => (
                        <tr key={it.studentId || idx} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-mono text-slate-400">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-bold text-slate-900">{resolveStudentDisplayNameFromList(students, it.studentId, it.studentName)}</td>
                          <td className="py-2.5 px-3 text-slate-600">{it.grade}</td>
                          <td className="py-2.5 px-3">
                            <span className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-black",
                              it.type === 'increase' ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"
                            )}>
                              {it.type === 'increase' ? 'افزایش (پاداش)' : 'کاهش (کسورات)'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold">
                            {it.amount.toLocaleString('fa-IR')}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{it.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setSelectedEduReportForPreview(null)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-bold cursor-pointer"
                >
                  بستن
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const r = selectedEduReportForPreview;
                    setSelectedEduReportForPreview(null);
                    handleApplyEduReport(r);
                  }}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-md flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 size={16} />
                  <span>اعمال خودکار این گزارش در افزایش/کاهش دستی</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Slide-over Student Financial Dossier Drawer (Read-Only source + Finance overrides) */}
      <StudentFinancialDossierDrawer
        row={activeDossierRow}
        studyPeriods={studyAggregationResult.periods}
        settings={settings}
        onClose={() => setDossierStudentId(null)}
        onUpdateOverride={handleUpdateOverride}
        onResetAllOverrides={handleResetStudentOverrides}
        onOpenDebtModal={studentId => {
          const row = allReviewRows.find(r => r.student.id === studentId);
          setDossierStudentId(null);
          if (row) {
            setSelectedStudentForDebtDetail({
              studentId: row.student.id,
              studentName: formatStudentDisplayName(row.student)
            });
          }
        }}
      />
    </div>
  );
}
