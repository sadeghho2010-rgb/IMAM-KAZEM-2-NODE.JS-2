import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  Calendar,
  SlidersHorizontal,
  Save,
  Search,
  CheckCircle2,
  AlertTriangle,
  Printer,
  FileSpreadsheet,
  Lock,
  Eye,
  RotateCcw,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  Edit3,
  Download,
  LayoutGrid,
  BookOpen,
  Clock,
  Award,
  Home,
  Utensils,
  Landmark,
  Sliders,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  X,
  Users,
  Wallet
} from 'lucide-react';
import {
  EducationFinancialReport,
  FinanceDestinationAccount,
  FinanceStudentOverride,
  FinanceTransferBucketKey,
  FinanceTransferBucketSummary,
  TuitionCalculationBreakdown,
  TuitionCalculationSettings
} from '../../../types';
import {
  BUCKET_LABELS,
  TuitionRowComputed,
  TuitionStudyPeriodInfo,
  formatMinutesAsHours,
  formatToman,
  resolveAccountForBucket
} from '../../../lib/tuitionEngine';
import { cn, formatStudentDisplayName } from '../../../lib/utils';
import { ShamsiDatePicker } from '../../ShamsiDatePicker';
import {
  AllocationRibbon,
  AllocationSegment,
  BUCKET_VISUAL_THEME,
  CounselingDistributionBar,
  DebtProgressTrack,
  StudentMonogram,
  StudyAttainmentBar,
  TactileSwitch
} from './TuitionVisualPrimitives';

type StepMode = 'review' | 'calculate';
type ReviewLens =
  | 'overview'
  | 'study'
  | 'attendance'
  | 'counseling'
  | 'life_status'
  | 'meals'
  | 'debts_fund'
  | 'adjustments';

type SortField =
  | 'default'
  | 'name'
  | 'study'
  | 'absence'
  | 'counseling_bonus'
  | 'meals'
  | 'debt'
  | 'net'
  | 'gross';

interface TuitionRedesignWorkspaceProps {
  periodTitle: string;
  setPeriodTitle: (val: string) => void;
  startDate: string;
  endDate: string;
  onChangeStartDate: (val: string) => void;
  onChangeEndDate: (val: string) => void;
  onShiftCycle: (offsetMonths: number) => void;
  onResetCurrentCycle: () => void;
  onBackHome: () => void;
  onSaveDraft: () => void;
  isSavingDraft: boolean;
  draftSavedAt?: string;
  onOpenSettings: () => void;
  onOpenFinalize: () => void;
  onOpenSlip: (item: TuitionCalculationBreakdown) => void;
  onOpenDossier: (studentId: string) => void;
  onOpenGeneralPrint: () => void;
  onOpenUpperManagementPrint: () => void;
  onExportFullExcel: () => void;
  onExportUpperExcel: () => void;
  onRefreshAttendance: () => void;
  onRefreshCounseling: () => void;
  isRefreshingAttendance: boolean;
  isRefreshingCounseling: boolean;
  rows: TuitionRowComputed[];
  studyPeriods: TuitionStudyPeriodInfo[];
  totalMandatoryStudyMinutes: number;
  avgStudyMinutes: number;
  settings: TuitionCalculationSettings;
  destinationAccounts: FinanceDestinationAccount[];
  educationReports: EducationFinancialReport[];
  appliedEducationReportIds: string[];
  onApplyEduReport: (report: EducationFinancialReport) => void;
  gradeFilter: string;
  setGradeFilter: (val: string) => void;
  uniqueGrades: string[];
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  calcScopeMode: 'all' | 'grade' | 'individual';
  setCalcScopeMode: (val: 'all' | 'grade' | 'individual') => void;
  selectedCalcGrade: string;
  setSelectedCalcGrade: (val: string) => void;
  selectedCalcStudentId: string;
  setSelectedCalcStudentId: (val: string) => void;
  allStudentsOptions: Array<{ id: string; label: string }>;
  onUpdateOverride: (studentId: string, patch: Partial<FinanceStudentOverride>) => void;
  onResetStudentOverrides: (studentId: string) => void;
  currentStep: StepMode;
  setCurrentStep: (step: StepMode) => void;
}

const REVIEW_LENSES: Array<{
  id: ReviewLens;
  label: string;
  icon: React.FC<{ size?: number; className?: string }>;
  activeText: string;
  activeIcon: string;
  hoverRow: string;
}> = [
  {
    id: 'overview',
    label: 'نمای جامع',
    icon: LayoutGrid,
    activeText: 'text-[#0F1D36]',
    activeIcon: 'text-[#0F1D36]',
    hoverRow: 'hover:bg-slate-50'
  },
  {
    id: 'study',
    label: 'مطالعه و دوره‌ها',
    icon: BookOpen,
    activeText: 'text-indigo-800',
    activeIcon: 'text-indigo-600',
    hoverRow: 'hover:bg-indigo-50/40'
  },
  {
    id: 'attendance',
    label: 'حضور و تاخیر',
    icon: Clock,
    activeText: 'text-amber-800',
    activeIcon: 'text-amber-600',
    hoverRow: 'hover:bg-amber-50/35'
  },
  {
    id: 'counseling',
    label: 'ارزیابی مشاوره',
    icon: Award,
    activeText: 'text-emerald-800',
    activeIcon: 'text-emerald-600',
    hoverRow: 'hover:bg-emerald-50/35'
  },
  {
    id: 'life_status',
    label: 'وضعیت فردی',
    icon: Home,
    activeText: 'text-teal-800',
    activeIcon: 'text-teal-600',
    hoverRow: 'hover:bg-teal-50/35'
  },
  {
    id: 'meals',
    label: 'رفاهی',
    icon: Utensils,
    activeText: 'text-sky-800',
    activeIcon: 'text-sky-600',
    hoverRow: 'hover:bg-sky-50/35'
  },
  {
    id: 'debts_fund',
    label: 'بدهی و قرض‌الحسنه',
    icon: Landmark,
    activeText: 'text-indigo-800',
    activeIcon: 'text-indigo-600',
    hoverRow: 'hover:bg-indigo-50/30'
  },
  {
    id: 'adjustments',
    label: 'تعدیلات',
    icon: Sliders,
    activeText: 'text-slate-900',
    activeIcon: 'text-slate-700',
    hoverRow: 'hover:bg-slate-50/90'
  }
];

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export const TuitionRedesignWorkspace: React.FC<TuitionRedesignWorkspaceProps> = ({
  periodTitle,
  setPeriodTitle,
  startDate,
  endDate,
  onChangeStartDate,
  onChangeEndDate,
  onShiftCycle,
  onResetCurrentCycle,
  onBackHome,
  onSaveDraft,
  isSavingDraft,
  draftSavedAt,
  onOpenSettings,
  onOpenFinalize,
  onOpenSlip,
  onOpenDossier,
  onOpenGeneralPrint,
  onOpenUpperManagementPrint,
  onExportFullExcel,
  onExportUpperExcel,
  onRefreshAttendance,
  onRefreshCounseling,
  isRefreshingAttendance,
  isRefreshingCounseling,
  rows,
  studyPeriods,
  totalMandatoryStudyMinutes,
  avgStudyMinutes,
  settings,
  destinationAccounts,
  educationReports,
  appliedEducationReportIds,
  onApplyEduReport,
  gradeFilter,
  setGradeFilter,
  uniqueGrades,
  searchQuery,
  setSearchQuery,
  calcScopeMode,
  setCalcScopeMode,
  selectedCalcGrade,
  setSelectedCalcGrade,
  selectedCalcStudentId,
  setSelectedCalcStudentId,
  allStudentsOptions,
  onUpdateOverride,
  onResetStudentOverrides,
  currentStep,
  setCurrentStep
}) => {
  const [activeLens, setActiveLens] = useState<ReviewLens>('overview');
  const [onlyOverridden, setOnlyOverridden] = useState(false);
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [sortField, setSortField] = useState<SortField>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [hoveredAllocationKey, setHoveredAllocationKey] = useState<'net' | FinanceTransferBucketKey | null>(null);
  const [bucketFilter, setBucketFilter] = useState<FinanceTransferBucketKey | null>(null);

  const activeLensMeta = useMemo(
    () => REVIEW_LENSES.find(l => l.id === activeLens) || REVIEW_LENSES[0],
    [activeLens]
  );

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'name' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown size={11} className="text-slate-300 group-hover/th:text-slate-500 transition-colors" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp size={11} className="text-indigo-600" />
    ) : (
      <ArrowDown size={11} className="text-indigo-600" />
    );
  };

  const visibleRows = useMemo(() => {
    let list = onlyOverridden ? rows.filter(r => r.hasOverride) : rows;
    if (currentStep === 'calculate' && bucketFilter) {
      list = list.filter(r => {
        const c = r.breakdown;
        if (bucketFilter === 'kitchen') return (c.kitchenTransferAmount || 0) > 0;
        if (bucketFilter === 'qard_fund') return (c.qardFundTransferAmount || 0) > 0;
        if (bucketFilter === 'research') return (c.researchTransferAmount || 0) > 0;
        if (bucketFilter === 'education') return (c.educationTransferAmount || 0) > 0;
        if (bucketFilter === 'cultural') return (c.culturalTransferAmount || 0) > 0;
        return (c.otherTransferAmount || 0) > 0;
      });
    }

    if (sortField === 'default') return list;
    const sorted = [...list].sort((a, b) => {
      let valA: number | string = 0;
      let valB: number | string = 0;
      switch (sortField) {
        case 'name':
          valA = formatStudentDisplayName(a.student);
          valB = formatStudentDisplayName(b.student);
          return sortDir === 'asc'
            ? valA.localeCompare(valB, 'fa')
            : valB.localeCompare(valA, 'fa');
        case 'study':
          valA = a.effective.studyMinutes;
          valB = b.effective.studyMinutes;
          break;
        case 'absence':
          valA = a.effective.unexcusedAbsences * 100 + a.source.qualifyingLateCount;
          valB = b.effective.unexcusedAbsences * 100 + b.source.qualifyingLateCount;
          break;
        case 'counseling_bonus':
          valA = a.breakdown.counselingBonusAmount || 0;
          valB = b.breakdown.counselingBonusAmount || 0;
          break;
        case 'meals':
          valA = a.effective.lunchCount + a.effective.dinnerCount;
          valB = b.effective.lunchCount + b.effective.dinnerCount;
          break;
        case 'debt':
          valA = a.source.totalDebtRemaining;
          valB = b.source.totalDebtRemaining;
          break;
        case 'gross':
          valA = a.breakdown.grossEarnedTuition || 0;
          valB = b.breakdown.grossEarnedTuition || 0;
          break;
        case 'net':
          valA = a.breakdown.netPayableTuition || 0;
          valB = b.breakdown.netPayableTuition || 0;
          break;
      }
      return sortDir === 'asc' ? Number(valA) - Number(valB) : Number(valB) - Number(valA);
    });
    return sorted;
  }, [rows, onlyOverridden, currentStep, bucketFilter, sortField, sortDir]);

  // Aggregate financial & domain insights
  const totals = useMemo(() => {
    let gross = 0;
    let type1 = 0;
    let type2 = 0;
    let net = 0;
    let overriddenCount = 0;
    let metStudyCount = 0;
    let cA = 0;
    let cB = 0;
    let cC = 0;
    let cD = 0;
    let cAbs = 0;
    let totalLunches = 0;
    let totalDinners = 0;
    let totalKitchen = 0;
    let marriedCount = 0;
    let robedCount = 0;
    let rentedCount = 0;
    let totalDebt = 0;
    let totalDebtDeduct = 0;
    let voluntaryFundCount = 0;
    let voluntaryFundSum = 0;
    let qualifyingLateTotal = 0;
    let ignoredLateTotal = 0;
    let netAdjustmentSum = 0;

    const byBucket: Record<FinanceTransferBucketKey, number> = {
      kitchen: 0,
      qard_fund: 0,
      research: 0,
      education: 0,
      cultural: 0,
      other: 0
    };
    const countByBucket: Record<FinanceTransferBucketKey, number> = {
      kitchen: 0,
      qard_fund: 0,
      research: 0,
      education: 0,
      cultural: 0,
      other: 0
    };

    rows.forEach(r => {
      gross += r.breakdown.grossEarnedTuition || 0;
      type1 += r.breakdown.type1DeductionsTotal || 0;
      type2 += r.breakdown.type2DeductionsTotal || 0;
      net += r.breakdown.netPayableTuition || 0;
      if (r.hasOverride) overriddenCount++;
      if (totalMandatoryStudyMinutes > 0 && r.effective.studyMinutes >= totalMandatoryStudyMinutes) {
        metStudyCount++;
      }
      cA += r.effective.counselingA;
      cB += r.effective.counselingB;
      cC += r.effective.counselingC;
      cD += r.effective.counselingD;
      cAbs += r.source.counselingAbsence;
      totalLunches += r.effective.lunchCount;
      totalDinners += r.effective.dinnerCount;
      totalKitchen += r.effective.kitchenAmount;
      if (r.effective.isMarried) marriedCount++;
      if (r.effective.isRobed) robedCount++;
      if (r.effective.livingStatus === 'اجاره ای') rentedCount++;
      totalDebt += r.source.totalDebtRemaining;
      totalDebtDeduct += r.effective.debtDeduction;
      if (r.effective.hasVoluntaryFund) {
        voluntaryFundCount++;
        voluntaryFundSum += r.effective.fundContribution;
      }
      qualifyingLateTotal += r.source.qualifyingLateCount;
      ignoredLateTotal += r.source.ignoredLateCount;
      netAdjustmentSum += (r.effective.manualAdjustmentAmount || 0) + (r.effective.educationAdjustmentAmount || 0);

      const k = r.breakdown.kitchenTransferAmount || 0;
      const q = r.breakdown.qardFundTransferAmount || 0;
      const res = r.breakdown.researchTransferAmount || 0;
      const edu = r.breakdown.educationTransferAmount || 0;
      const cul = r.breakdown.culturalTransferAmount || 0;
      const oth = r.breakdown.otherTransferAmount || 0;
      byBucket.kitchen += k;
      byBucket.qard_fund += q;
      byBucket.research += res;
      byBucket.education += edu;
      byBucket.cultural += cul;
      byBucket.other += oth;
      if (k > 0) countByBucket.kitchen++;
      if (q > 0) countByBucket.qard_fund++;
      if (res > 0) countByBucket.research++;
      if (edu > 0) countByBucket.education++;
      if (cul > 0) countByBucket.cultural++;
      if (oth > 0) countByBucket.other++;
    });

    const transferSum =
      byBucket.kitchen +
      byBucket.qard_fund +
      byBucket.research +
      byBucket.education +
      byBucket.cultural +
      byBucket.other;

    const buckets: Array<FinanceTransferBucketSummary & { studentCount: number }> = (
      ['kitchen', 'qard_fund', 'research', 'education', 'cultural', 'other'] as FinanceTransferBucketKey[]
    ).map(key => {
      const acc = resolveAccountForBucket(key, destinationAccounts, settings);
      return {
        bucketKey: key,
        title: BUCKET_LABELS[key],
        accountId: acc?.id,
        accountHolder: acc?.accountHolder,
        bankName: acc?.bankName,
        sheba: acc?.shebaNumber || acc?.accountNumber,
        amount: Math.round(byBucket[key]),
        studentCount: countByBucket[key]
      };
    });

    const diff = gross - (net + transferSum);

    return {
      gross,
      type1,
      type2,
      net,
      transferSum,
      diff,
      isBalanced: diff === 0,
      overriddenCount,
      metStudyCount,
      cA,
      cB,
      cC,
      cD,
      cAbs,
      totalLunches,
      totalDinners,
      totalKitchen,
      marriedCount,
      robedCount,
      rentedCount,
      totalDebt,
      totalDebtDeduct,
      voluntaryFundCount,
      voluntaryFundSum,
      qualifyingLateTotal,
      ignoredLateTotal,
      netAdjustmentSum,
      buckets
    };
  }, [rows, destinationAccounts, settings, totalMandatoryStudyMinutes]);

  const allocationSegments: AllocationSegment[] = useMemo(() => {
    const netSeg: AllocationSegment = {
      key: 'net',
      label: 'خالص واریزی طلاب',
      amount: totals.net,
      barClass: 'bg-emerald-600',
      swatchClass: 'bg-emerald-600'
    };
    const bucketSegs: AllocationSegment[] = totals.buckets.map(b => ({
      key: b.bucketKey,
      label: BUCKET_VISUAL_THEME[b.bucketKey].shortLabel,
      amount: b.amount,
      barClass: BUCKET_VISUAL_THEME[b.bucketKey].bar,
      swatchClass: BUCKET_VISUAL_THEME[b.bucketKey].swatch
    }));
    return [netSeg, ...bucketSegs];
  }, [totals]);

  const lateRuleText =
    settings.financeLateRuleEnabled === false
      ? 'تاخیر مطابق قانون بخش آموزش محاسبه می‌شود'
      : settings.financeLateRuleMode === 'ratio'
      ? `تاخیر بالای ${(settings.financeLateThresholdMinutes ?? 5).toLocaleString('fa-IR')} دقیقه موثر · هر ${(settings.financeLateToAbsenceRatio ?? 3).toLocaleString('fa-IR')} تاخیر = ۱ غیبت`
      : `تاخیر بالای ${(settings.financeLateThresholdMinutes ?? 5).toLocaleString('fa-IR')} دقیقه مستقیم = ۱ غیبت غیرموجه`;

  const pendingReports = useMemo(
    () => (educationReports || []).filter(r => r.status === 'sent' || r.status === 'reviewed' || r.status === 'applied'),
    [educationReports]
  );

  const unappliedReportsCount = useMemo(
    () => pendingReports.filter(r => !appliedEducationReportIds.includes(r.id)).length,
    [pendingReports, appliedEducationReportIds]
  );

  const netSharePct = totals.gross > 0 ? Math.round((totals.net / totals.gross) * 100) : 0;
  const transferSharePct = totals.gross > 0 ? Math.round((totals.transferSum / totals.gross) * 100) : 0;

  const colSpanForExpand = (() => {
    if (currentStep === 'calculate') return 11;
    switch (activeLens) {
      case 'overview': return 11;
      case 'study': return studyPeriods.length + 6;
      case 'attendance': return 10;
      case 'counseling': return 9;
      case 'life_status': return 8;
      case 'meals': return 7;
      case 'debts_fund': return 9;
      case 'adjustments': return 7;
    }
  })();

  const handleRowToggle = (studentId: string) => {
    setExpandedStudentId(prev => (prev === studentId ? null : studentId));
  };

  /* ------------------------------------------------------------------------ */
  /* Render Inline Expanded Quick-Insight Panel                               */
  /* ------------------------------------------------------------------------ */

  const renderExpandedDetail = (row: TuitionRowComputed) => {
    const c = row.breakdown;
    const maxPeriodMins = Math.max(
      1,
      ...studyPeriods.map(p => Math.max(p.mandatoryMinutes || 0, row.source.studyByPeriodMinutes[p.id] || 0))
    );
    const totalTransfers =
      (c.kitchenTransferAmount || 0) +
      (c.qardFundTransferAmount || 0) +
      (c.researchTransferAmount || 0) +
      (c.educationTransferAmount || 0) +
      (c.culturalTransferAmount || 0) +
      (c.otherTransferAmount || 0);

    return (
      <tr>
        <td colSpan={colSpanForExpand} className="p-0 bg-slate-50/70 border-b border-slate-200">
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="px-5 py-4 grid grid-cols-1 lg:grid-cols-3 gap-5"
          >
            {/* Study Periods Visual Mini-Bars */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-black text-slate-800">تفکیک دوره‌های مطالعاتی</span>
                <span className="font-mono tabular-nums text-indigo-700 font-bold">
                  مجموع: {formatMinutesAsHours(row.effective.studyMinutes)}
                </span>
              </div>
              {studyPeriods.length === 0 ? (
                <p className="text-[11px] text-slate-400">دوره مطالعاتی همپوشان در این بازه ثبت نشده است.</p>
              ) : (
                <div className="space-y-1.5">
                  {studyPeriods.map(p => {
                    const mins = row.source.studyByPeriodMinutes[p.id] || 0;
                    const ratio = Math.min(1, mins / maxPeriodMins);
                    const met = p.mandatoryMinutes > 0 && mins >= p.mandatoryMinutes;
                    return (
                      <div key={p.id} className="grid grid-cols-[1fr_90px_56px] items-center gap-2 text-[11px]">
                        <span className="text-slate-600 truncate" title={p.title}>{p.title}</span>
                        <div className="h-2 rounded-full bg-slate-200/80 overflow-hidden">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: ratio }}
                            transition={{ duration: 0.35, ease: EASE_OUT }}
                            style={{ transformOrigin: 'right center' }}
                            className={cn('h-full rounded-full', met ? 'bg-emerald-600' : 'bg-indigo-500')}
                          />
                        </div>
                        <span className="font-mono tabular-nums text-left font-bold text-slate-800">
                          {formatMinutesAsHours(mins)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Performance & Debt Snapshot */}
            <div className="space-y-2 border-t lg:border-t-0 lg:border-r border-slate-200/80 pt-3 lg:pt-0 lg:pr-5">
              <span className="text-[11px] font-black text-slate-800 block">خلاصه ارزیابی و تعهدات</span>
              <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-[11px]">
                <div>
                  <span className="text-slate-400 block">مشاوره (ا / ب / ج / د)</span>
                  <span className="font-mono tabular-nums font-bold text-slate-800">
                    {row.effective.counselingA} / {row.effective.counselingB} / {row.effective.counselingC} / {row.effective.counselingD}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">حضور و تاخیر موثر</span>
                  <span className="font-mono tabular-nums font-bold text-slate-800">
                    {row.effective.unexcusedAbsences} غیبت · {row.source.qualifyingLateCount} تاخیر
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">رفاهی (ناهار / شام)</span>
                  <span className="font-mono tabular-nums font-bold text-slate-800">
                    {row.effective.lunchCount} ناهار · {row.effective.dinnerCount} شام
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">مانده بدهی پس از کسر</span>
                  <span className="font-mono tabular-nums font-bold text-slate-800">
                    {formatToman(row.effective.debtRemainingAfter)} ت
                  </span>
                </div>
              </div>
              {row.hasOverride && (
                <p className="text-[10.5px] text-amber-800 pt-1">
                  فیلدهای ویرایش‌شده مالی: {row.overriddenFields.join(' · ')}
                </p>
              )}
            </div>

            {/* Instant Receipt Equation + Actions */}
            <div className="space-y-2.5 border-t lg:border-t-0 lg:border-r border-slate-200/80 pt-3 lg:pt-0 lg:pr-5 flex flex-col justify-between">
              <div className="space-y-1.5 text-[11px]">
                <span className="font-black text-slate-800 block">معادله سریع این طلبه</span>
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="text-slate-500">استحقاقی ناخالص:</span>
                  <span className="font-bold text-slate-900">{formatToman(c.grossEarnedTuition || 0)}</span>
                </div>
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="text-slate-500">کسر حواله‌های مقصد:</span>
                  <span className="font-bold text-indigo-700">-{formatToman(totalTransfers)}</span>
                </div>
                <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between font-mono tabular-nums">
                  <span className="font-black text-slate-800">خالص واریزی:</span>
                  <span className="font-black text-emerald-700 text-xs">{formatToman(c.netPayableTuition || 0)} تومان</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenDossier(row.student.id)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0F1D36] hover:bg-indigo-800 text-white text-[11px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 size={12} />
                  <span>ویرایش کامل پرونده</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSlip(c)}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-emerald-800 text-[11px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye size={12} />
                  <span>فیش شهریه</span>
                </button>
                {row.hasOverride && (
                  <button
                    type="button"
                    onClick={() => onResetStudentOverrides(row.student.id)}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>بازگردانی</span>
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </td>
      </tr>
    );
  };

  /* ------------------------------------------------------------------------ */
  /* Render Lens-Specific Summary Strip                                       */
  /* ------------------------------------------------------------------------ */

  const renderLensSummaryStrip = () => {
    const cohortTotalC = totals.cA + totals.cB + totals.cC + totals.cD + totals.cAbs;
    const totalLateCount = totals.qualifyingLateTotal + totals.ignoredLateTotal;
    const qualifyingLatePct = totalLateCount > 0 ? Math.round((totals.qualifyingLateTotal / totalLateCount) * 100) : 0;

    switch (activeLens) {
      case 'overview':
        return (
          <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                میانگین مطالعه:{' '}
                <strong className="font-mono tabular-nums text-slate-900">{formatMinutesAsHours(avgStudyMinutes)}</strong>
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                رسیده به موظفی:{' '}
                <strong className="font-mono tabular-nums text-emerald-700">{totals.metStudyCount.toLocaleString('fa-IR')}</strong>{' '}
                از {rows.length.toLocaleString('fa-IR')}
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                مشارکت قرض‌الحسنه:{' '}
                <strong className="font-mono tabular-nums text-indigo-700">{totals.voluntaryFundCount.toLocaleString('fa-IR')} نفر</strong>
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              روی هر ردیف کلیک کنید تا خلاصه گرافیکی باز شود
            </span>
          </div>
        );

      case 'study':
        return (
          <div className="px-4 py-3 bg-indigo-50/45 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                دوره‌های همپوشان: <strong className="font-mono tabular-nums text-indigo-800">{studyPeriods.length.toLocaleString('fa-IR')}</strong>
              </span>
              <span aria-hidden="true" className="text-indigo-200">·</span>
              <span>
                مجموع موظفی: <strong className="font-mono tabular-nums text-slate-900">{formatMinutesAsHours(totalMandatoryStudyMinutes)}</strong>
              </span>
              <span aria-hidden="true" className="text-indigo-200">·</span>
              <span>
                میانگین طلاب: <strong className="font-mono tabular-nums text-slate-900">{formatMinutesAsHours(avgStudyMinutes)}</strong>
              </span>
            </div>
            <div className="w-44">
              <StudyAttainmentBar actualMinutes={avgStudyMinutes} mandatoryMinutes={totalMandatoryStudyMinutes} />
            </div>
          </div>
        );

      case 'attendance':
        return (
          <div className="px-4 py-3 bg-amber-50/50 border-b border-amber-100 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="font-bold">{lateRuleText}</span>
              <span aria-hidden="true" className="text-amber-300">·</span>
              <div className="inline-flex items-center gap-2">
                <span className="text-[11px] font-mono tabular-nums">
                  موثر: <strong className="text-red-700">{totals.qualifyingLateTotal}</strong> / بی‌اثر: <strong>{totals.ignoredLateTotal}</strong>
                </span>
                <div className="h-1.5 w-20 rounded-full bg-amber-100 overflow-hidden">
                  <div
                    style={{ width: `${qualifyingLatePct}%` }}
                    className="h-full bg-red-600 rounded-full transition-all"
                  />
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-indigo-700 font-black hover:underline cursor-pointer whitespace-nowrap"
            >
              تغییر آستانه تاخیر ←
            </button>
          </div>
        );

      case 'counseling':
        return (
          <div className="px-4 py-3 bg-emerald-50/45 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
              <span className="text-emerald-800 font-bold">الف: {totals.cA.toLocaleString('fa-IR')}</span>
              <span className="text-indigo-700 font-bold">ب: {totals.cB.toLocaleString('fa-IR')}</span>
              <span className="text-amber-700 font-bold">ج: {totals.cC.toLocaleString('fa-IR')}</span>
              <span className="text-red-700 font-bold">د: {totals.cD.toLocaleString('fa-IR')}</span>
              <span className="text-slate-500">غیبت: {totals.cAbs.toLocaleString('fa-IR')}</span>
            </div>
            {cohortTotalC > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500">توزیع کل ارزیابی‌ها:</span>
                <CounselingDistributionBar
                  a={totals.cA}
                  b={totals.cB}
                  c={totals.cC}
                  d={totals.cD}
                  absence={totals.cAbs}
                />
              </div>
            )}
          </div>
        );

      case 'life_status':
        return (
          <div className="px-4 py-2.5 bg-teal-50/45 border-b border-teal-100 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-700">
            <span>متاهل: <strong className="font-mono tabular-nums text-teal-800">{totals.marriedCount.toLocaleString('fa-IR')}</strong></span>
            <span>مجرد: <strong className="font-mono tabular-nums text-slate-800">{Math.max(0, rows.length - totals.marriedCount).toLocaleString('fa-IR')}</strong></span>
            <span aria-hidden="true" className="text-teal-200">·</span>
            <span>معمم: <strong className="font-mono tabular-nums text-teal-800">{totals.robedCount.toLocaleString('fa-IR')}</strong></span>
            <span aria-hidden="true" className="text-teal-200">·</span>
            <span>مسکن اجاره‌ای: <strong className="font-mono tabular-nums text-teal-800">{totals.rentedCount.toLocaleString('fa-IR')}</strong></span>
          </div>
        );

      case 'meals':
        return (
          <div className="px-4 py-2.5 bg-sky-50/50 border-b border-sky-100 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-700">
            <span>جمع ناهار: <strong className="font-mono tabular-nums text-sky-900">{totals.totalLunches.toLocaleString('fa-IR')} پرس</strong></span>
            <span>جمع شام: <strong className="font-mono tabular-nums text-sky-900">{totals.totalDinners.toLocaleString('fa-IR')} پرس</strong></span>
            <span aria-hidden="true" className="text-sky-200">·</span>
            <span>جمع حواله رفاهی: <strong className="font-mono tabular-nums text-amber-800">{formatToman(totals.totalKitchen)} تومان</strong></span>
          </div>
        );

      case 'debts_fund':
        return (
          <div className="px-4 py-2.5 bg-indigo-50/40 border-b border-indigo-100 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-700">
            <span>کل بدهی طلاب: <strong className="font-mono tabular-nums text-slate-900">{formatToman(totals.totalDebt)} تومان</strong></span>
            <span>کسر این دوره: <strong className="font-mono tabular-nums text-red-700">{formatToman(totals.totalDebtDeduct)} تومان</strong></span>
            <span aria-hidden="true" className="text-indigo-200">·</span>
            <span>
              قرض‌الحسنه داوطلبانه:{' '}
              <strong className="font-mono tabular-nums text-indigo-800">
                {totals.voluntaryFundCount.toLocaleString('fa-IR')} نفر ({formatToman(totals.voluntaryFundSum)} تومان)
              </strong>
            </span>
          </div>
        );

      case 'adjustments':
        return (
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
            <span>
              خالص کل تعدیلات این دوره:{' '}
              <strong
                className={cn(
                  'font-mono tabular-nums',
                  totals.netAdjustmentSum > 0
                    ? 'text-emerald-700'
                    : totals.netAdjustmentSum < 0
                    ? 'text-red-700'
                    : 'text-slate-600'
                )}
              >
                {totals.netAdjustmentSum > 0 ? `+${formatToman(totals.netAdjustmentSum)}` : formatToman(totals.netAdjustmentSum)} تومان
              </strong>
            </span>
            <span className="text-[11px] text-slate-500">
              اعمال گزارش‌های آموزش بدون دستکاری گزارش اصلی انجام می‌شود
            </span>
          </div>
        );
    }
  };

  return (
    <div className="space-y-4 font-vazir" dir="rtl">
      {/* Executive Midnight-Navy Command Header */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: EASE_OUT }}
        className="relative rounded-2xl bg-[#0F1D36] text-white overflow-hidden shadow-[0_14px_34px_-18px_rgba(15,29,54,0.55)]"
      >
        <div
          className="h-[2.5px] w-full bg-gradient-to-l from-emerald-400 via-sky-400 to-indigo-400"
          aria-hidden="true"
        />
        <div className="p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={onBackHome}
                className="mt-0.5 h-9 w-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                title="بازگشت به صفحه دوره‌ها"
                aria-label="بازگشت"
              >
                <ArrowRight size={17} />
              </button>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                  <ShieldCheck size={13} className="text-emerald-300 shrink-0" />
                  <span>محیط مستقل مالی</span>
                  <span aria-hidden="true">·</span>
                  <span>فقط‌خواندنی از سایر بخش‌ها</span>
                  {draftSavedAt && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-200 font-mono tabular-nums">پیش‌نویس ذخیره شد</span>
                    </>
                  )}
                </div>
                <input
                  type="text"
                  value={periodTitle}
                  onChange={e => setPeriodTitle(e.target.value)}
                  aria-label="عنوان دوره شهریه"
                  className="w-full max-w-md bg-transparent text-lg font-black text-white border-b border-white/15 focus:border-emerald-400 focus:outline-none pb-0.5 placeholder:text-slate-400"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal size={14} />
                <span>قوانین و تنظیمات</span>
              </button>
              <button
                type="button"
                onClick={onSaveDraft}
                disabled={isSavingDraft}
                className="px-3.5 py-2 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-300/30 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
              >
                <Save size={14} />
                <span>{isSavingDraft ? 'در حال ذخیره...' : 'ذخیره پیش‌نویس'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenFinalize}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Lock size={14} />
                <span>نهایی‌سازی و بایگانی</span>
              </button>
            </div>
          </div>

          {/* Cycle Range Controls */}
          <div className="pt-3 border-t border-white/10 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 ml-1">
                <Calendar size={14} className="text-emerald-300" />
                <span>بازه عملکرد:</span>
              </span>
              <div className="w-32 text-slate-900">
                <ShamsiDatePicker value={startDate} onChange={onChangeStartDate} placeholder="از تاریخ" />
              </div>
              <span className="text-xs text-slate-400">تا</span>
              <div className="w-32 text-slate-900">
                <ShamsiDatePicker value={endDate} onChange={onChangeEndDate} placeholder="تا تاریخ" />
              </div>

              <div className="flex items-center gap-1 mr-1">
                <button
                  type="button"
                  onClick={() => onShiftCycle(-1)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ChevronRight size={13} />
                  <span>بازه قبل</span>
                </button>
                <button
                  type="button"
                  onClick={onResetCurrentCycle}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/25 text-emerald-100 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                >
                  دوره جاری (۲۱ تا ۲۰)
                </button>
                <button
                  type="button"
                  onClick={() => onShiftCycle(1)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>بازه بعد</span>
                  <ChevronLeft size={13} />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] shrink-0">
              <button
                type="button"
                onClick={onRefreshAttendance}
                disabled={isRefreshingAttendance}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw size={12} className={isRefreshingAttendance ? 'animate-spin' : ''} />
                <span>بروزرسانی حضور</span>
              </button>
              <button
                type="button"
                onClick={onRefreshCounseling}
                disabled={isRefreshingCounseling}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-100 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw size={12} className={isRefreshingCounseling ? 'animate-spin' : ''} />
                <span>بروزرسانی مشاوره</span>
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      {/* 4 Clean Executive KPI Figures with Subtle Motion & Proportion Lines */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'طلاب مشمول دوره',
            value: rows.length.toLocaleString('fa-IR'),
            unit: 'نفر',
            sub:
              totals.overriddenCount > 0
                ? `${totals.overriddenCount.toLocaleString('fa-IR')} مورد دارای ویرایش مالی`
                : 'منبع واقعی سامانه',
            subClass: totals.overriddenCount > 0 ? 'text-amber-700 font-bold' : 'text-slate-500',
            icon: Users,
            iconClass: 'bg-slate-100 text-slate-700',
            valueClass: 'text-slate-900',
            progress: rows.length > 0 ? totals.metStudyCount / rows.length : 0,
            barClass: 'bg-[#0F1D36]'
          },
          {
            label: 'استحقاقی ناخالص',
            value: formatToman(totals.gross),
            unit: 'تومان',
            sub: `کسورات نوع ۱: -${formatToman(totals.type1)}`,
            subClass: 'text-red-700 font-mono tabular-nums',
            icon: Wallet,
            iconClass: 'bg-slate-100 text-[#0F1D36]',
            valueClass: 'text-slate-900',
            progress: totals.gross > 0 ? 1 : 0,
            barClass: 'bg-slate-700'
          },
          {
            label: 'حواله‌های مقاصد (نوع ۲)',
            value: formatToman(totals.transferSum),
            unit: 'تومان',
            sub: `${transferSharePct.toLocaleString('fa-IR')}٪ از ناخالص`,
            subClass: 'text-indigo-700 font-mono tabular-nums font-bold',
            icon: Landmark,
            iconClass: 'bg-indigo-50 text-indigo-700',
            valueClass: 'text-indigo-800',
            progress: totals.gross > 0 ? totals.transferSum / totals.gross : 0,
            barClass: 'bg-indigo-600'
          },
          {
            label: 'خالص واریزی به طلاب',
            value: formatToman(totals.net),
            unit: 'تومان',
            sub: totals.isBalanced
              ? `تراز کامل · ${netSharePct.toLocaleString('fa-IR')}٪ از ناخالص`
              : `اختلاف مغایرت: ${formatToman(totals.diff)}`,
            subClass: totals.isBalanced ? 'text-emerald-700 font-bold' : 'text-red-700 font-bold',
            icon: CheckCircle2,
            iconClass: totals.isBalanced ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700',
            valueClass: 'text-emerald-700',
            progress: totals.gross > 0 ? totals.net / totals.gross : 0,
            barClass: 'bg-emerald-600'
          }
        ].map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: idx * 0.04, ease: EASE_OUT }}
              whileHover={{ y: -2 }}
              className="bg-white rounded-xl border border-slate-200 px-4 py-3.5 transition-shadow hover:shadow-sm space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-500">{kpi.label}</span>
                <div className={cn('h-7 w-7 rounded-lg flex items-center justify-center shrink-0', kpi.iconClass)}>
                  <Icon size={14} />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 min-w-0">
                <span className={cn('text-lg sm:text-xl font-black font-mono tabular-nums truncate', kpi.valueClass)}>
                  {kpi.value}
                </span>
                <span className="text-[10.5px] text-slate-400 shrink-0">{kpi.unit}</span>
              </div>
              <div className="space-y-1">
                <div className="h-1 w-full rounded-full bg-slate-100 overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: Math.min(1, Math.max(0, kpi.progress)) }}
                    transition={{ duration: 0.5, delay: 0.08 + idx * 0.05, ease: EASE_OUT }}
                    style={{ transformOrigin: 'right center' }}
                    className={cn('h-full w-full rounded-full', kpi.barClass)}
                  />
                </div>
                <span className={cn('text-[10.5px] block truncate', kpi.subClass)}>{kpi.sub}</span>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Main Card Container: Step Switcher + Lenses / Allocation + Ledger */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-[0_6px_24px_-16px_rgba(15,23,42,0.12)]">
        {/* Step Switcher + Search/Grade Bar */}
        <div className="border-b border-slate-200 px-4 pt-3 flex flex-col lg:flex-row lg:items-end justify-between gap-3 bg-white">
          <div className="flex items-center gap-6 overflow-x-auto">
            {(
              [
                { id: 'review', num: '۱', label: 'بازبینی و ویرایش آمار دوره' },
                { id: 'calculate', num: '۲', label: 'محاسبه مکانیزه و تفکیک حواله‌ها' }
              ] as const
            ).map(step => {
              const isActive = currentStep === step.id;
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => {
                    setCurrentStep(step.id);
                    setExpandedStudentId(null);
                  }}
                  className={cn(
                    'relative pb-3 text-xs sm:text-sm font-black transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0',
                    isActive ? 'text-[#0F1D36]' : 'text-slate-400 hover:text-slate-700'
                  )}
                >
                  <span
                    className={cn(
                      'h-5 w-5 rounded-md text-[11px] font-mono tabular-nums flex items-center justify-center transition-colors',
                      isActive ? 'bg-[#0F1D36] text-white' : 'bg-slate-100 text-slate-500'
                    )}
                  >
                    {step.num}
                  </span>
                  <span>{step.label}</span>
                  {isActive && (
                    <motion.span
                      layoutId="tuitionStepIndicator"
                      className="absolute right-0 left-0 bottom-0 h-[2.5px] bg-emerald-600 rounded-full"
                      transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-2.5">
            <div className="relative w-52">
              <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="جستجوی نام، کدملی یا کد..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pr-8 pl-7 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:outline-none focus:border-indigo-500 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="پاک کردن جستجو"
                >
                  <X size={13} />
                </button>
              )}
            </div>
            <select
              value={gradeFilter}
              onChange={e => setGradeFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 cursor-pointer focus:outline-none focus:border-indigo-500"
            >
              <option value="all">همه پایه‌ها</option>
              {uniqueGrades.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
            {totals.overriddenCount > 0 && (
              <button
                type="button"
                onClick={() => setOnlyOverridden(v => !v)}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors whitespace-nowrap',
                  onlyOverridden
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-amber-800 border-amber-200 hover:bg-amber-50'
                )}
              >
                فقط ویرایش‌شده‌ها ({totals.overriddenCount.toLocaleString('fa-IR')})
              </button>
            )}
          </div>
        </div>

        {/* Step Views */}
        <AnimatePresence mode="wait">
          {currentStep === 'review' ? (
            <motion.div
              key="step-review"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
            >
              {/* Animated Lens Navigation Bar */}
              <div className="px-3 py-2 bg-slate-50/90 border-b border-slate-200 flex items-center gap-1 overflow-x-auto scrollbar-thin">
                {REVIEW_LENSES.map(lens => {
                  const isActive = activeLens === lens.id;
                  const LensIcon = lens.icon;
                  const showReportDot = lens.id === 'adjustments' && unappliedReportsCount > 0;
                  return (
                    <button
                      key={lens.id}
                      type="button"
                      onClick={() => {
                        setActiveLens(lens.id);
                        setExpandedStudentId(null);
                      }}
                      className={cn(
                        'relative px-3 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5',
                        isActive ? lens.activeText : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="activeReviewLensPill"
                          transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                          className="absolute inset-0 bg-white rounded-xl border border-slate-200/90 shadow-[0_2px_8px_-3px_rgba(15,23,42,0.12)]"
                        />
                      )}
                      <LensIcon
                        size={14}
                        className={cn('relative z-10 transition-colors', isActive ? lens.activeIcon : 'text-slate-400')}
                      />
                      <span className="relative z-10">{lens.label}</span>
                      {showReportDot && (
                        <span className="relative z-10 text-[10px] font-mono tabular-nums font-black text-indigo-700 mr-0.5">
                          ({unappliedReportsCount})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Dynamic Lens Summary Strip */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={`strip-${activeLens}`}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                >
                  {renderLensSummaryStrip()}
                </motion.div>
              </AnimatePresence>

              {/* Education Reports Import Strip inside adjustments lens */}
              {activeLens === 'adjustments' && pendingReports.length > 0 && (
                <div className="p-4 bg-indigo-50/35 border-b border-indigo-100 space-y-2">
                  <span className="text-xs font-black text-slate-800 block">
                    گزارش‌های ارسالی مسئول آموزش ({pendingReports.length.toLocaleString('fa-IR')} مورد)
                  </span>
                  <div className="divide-y divide-indigo-100/80 bg-white rounded-xl border border-indigo-100">
                    {pendingReports.map(rep => {
                      const isApplied = appliedEducationReportIds.includes(rep.id);
                      const incCount = (rep.items || []).filter(i => i.type === 'increase' && i.amount > 0).length;
                      const decCount = (rep.items || []).filter(i => i.type === 'decrease' && i.amount > 0).length;
                      return (
                        <div key={rep.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className="font-black text-slate-900">{rep.title}</span>
                            <span className="text-slate-500 mr-2 font-mono tabular-nums text-[11px]">
                              {incCount} تشویقی · {decCount} کسری
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onApplyEduReport(rep)}
                            className={cn(
                              'px-3 py-1.5 rounded-lg text-[11px] font-black transition-colors cursor-pointer whitespace-nowrap',
                              isApplied
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-indigo-700 hover:bg-indigo-800 text-white'
                            )}
                          >
                            {isApplied ? 'اعمال‌شده (اعمال مجدد)' : 'اعمال در این دوره'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Animated Table View Switch */}
              <AnimatePresence mode="wait">
                <motion.div
                  key={`table-${activeLens}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: EASE_OUT }}
                  className="overflow-x-auto"
                >
                  <table className="w-full text-right text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold sticky top-0 z-20">
                      <tr>
                        <th className="py-3 px-2.5 w-10 text-center text-slate-400">#</th>
                        <th className="py-3 px-3 whitespace-nowrap sticky right-0 bg-slate-50 z-20 border-l border-slate-100">
                          <button
                            type="button"
                            onClick={() => toggleSort('name')}
                            className="inline-flex items-center gap-1.5 cursor-pointer group/th hover:text-slate-900"
                          >
                            <span>طلبه و پایه</span>
                            {renderSortIcon('name')}
                          </button>
                        </th>

                        {activeLens === 'overview' && (
                          <>
                            <th className="py-3 px-3 whitespace-nowrap">وضعیت فردی</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">
                              <button type="button" onClick={() => toggleSort('study')} className="inline-flex items-center gap-1 cursor-pointer group/th hover:text-slate-900">
                                <span>مطالعه</span>
                                {renderSortIcon('study')}
                              </button>
                            </th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">
                              <button type="button" onClick={() => toggleSort('absence')} className="inline-flex items-center gap-1 cursor-pointer group/th hover:text-slate-900">
                                <span>حضور و تاخیر</span>
                                {renderSortIcon('absence')}
                              </button>
                            </th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">
                              <button type="button" onClick={() => toggleSort('counseling_bonus')} className="inline-flex items-center gap-1 cursor-pointer group/th hover:text-slate-900">
                                <span>مشاوره (ا · ب · ج · د)</span>
                                {renderSortIcon('counseling_bonus')}
                              </button>
                            </th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">
                              <button type="button" onClick={() => toggleSort('meals')} className="inline-flex items-center gap-1 cursor-pointer group/th hover:text-slate-900">
                                <span>رفاهی</span>
                                {renderSortIcon('meals')}
                              </button>
                            </th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">
                              <button type="button" onClick={() => toggleSort('debt')} className="inline-flex items-center gap-1 cursor-pointer group/th hover:text-slate-900">
                                <span>تعهدات / قرض‌الحسنه</span>
                                {renderSortIcon('debt')}
                              </button>
                            </th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">
                              <button type="button" onClick={() => toggleSort('net')} className="inline-flex items-center gap-1 cursor-pointer group/th hover:text-emerald-800">
                                <span>خالص واریزی</span>
                                {renderSortIcon('net')}
                              </button>
                            </th>
                          </>
                        )}

                        {activeLens === 'study' && (
                          <>
                            {studyPeriods.map(p => (
                              <th key={p.id} className="py-3 px-3 text-center whitespace-nowrap max-w-[140px] truncate" title={p.title}>
                                <div>{p.title}</div>
                                {p.mandatoryMinutes > 0 && (
                                  <div className="text-[9.5px] font-mono font-normal text-slate-400">
                                    موظفی: {formatMinutesAsHours(p.mandatoryMinutes)}
                                  </div>
                                )}
                              </th>
                            ))}
                            <th className="py-3 px-3 text-center whitespace-nowrap text-indigo-800">
                              <button type="button" onClick={() => toggleSort('study')} className="inline-flex items-center gap-1 cursor-pointer group/th">
                                <span>جمع و تحقق</span>
                                {renderSortIcon('study')}
                              </button>
                            </th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">اختلاف با موظفی</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">اثر مالی (تومان)</th>
                          </>
                        )}

                        {activeLens === 'attendance' && (
                          <>
                            <th className="py-3 px-3 text-center whitespace-nowrap">
                              <button type="button" onClick={() => toggleSort('absence')} className="inline-flex items-center gap-1 cursor-pointer group/th">
                                <span>غیبت غیرموجه</span>
                                {renderSortIcon('absence')}
                              </button>
                            </th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">غیبت موجه</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">تاخیر کل</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-red-700">تاخیر موثر</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">بی‌اثر</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-indigo-800">تبدیل به غیبت</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-red-700">جریمه نوع ۱</th>
                          </>
                        )}

                        {activeLens === 'counseling' && (
                          <>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-emerald-800">الف</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-indigo-800">ب</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-amber-800">ج</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-red-700">د</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">غیبت</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">نمودار ترکیب</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-emerald-800">
                              <button type="button" onClick={() => toggleSort('counseling_bonus')} className="inline-flex items-center gap-1 cursor-pointer group/th">
                                <span>تشویقی</span>
                                {renderSortIcon('counseling_bonus')}
                              </button>
                            </th>
                          </>
                        )}

                        {activeLens === 'life_status' && (
                          <>
                            <th className="py-3 px-3 text-center whitespace-nowrap">تاهل</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">فرزند</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">تلبس</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">مسکن</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-emerald-800">مجموع مزایا</th>
                          </>
                        )}

                        {activeLens === 'meals' && (
                          <>
                            <th className="py-3 px-3 text-center whitespace-nowrap">
                              <button type="button" onClick={() => toggleSort('meals')} className="inline-flex items-center gap-1 cursor-pointer group/th">
                                <span>ناهار</span>
                                {renderSortIcon('meals')}
                              </button>
                            </th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">شام</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">منبع</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap text-amber-800">حواله رفاهی</th>
                          </>
                        )}

                        {activeLens === 'debts_fund' && (
                          <>
                            <th className="py-3 px-3 text-center whitespace-nowrap">
                              <button type="button" onClick={() => toggleSort('debt')} className="inline-flex items-center gap-1 cursor-pointer group/th">
                                <span>بدهی فعلی</span>
                                {renderSortIcon('debt')}
                              </button>
                            </th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">کسر ماهانه</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">پیشرفت کسر</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">مانده وام / قسط</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">قرض‌الحسنه</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">مبلغ ماهانه</th>
                          </>
                        )}

                        {activeLens === 'adjustments' && (
                          <>
                            <th className="py-3 px-3 text-center whitespace-nowrap">تعدیل آموزش</th>
                            <th className="py-3 px-3 whitespace-nowrap">شرح آموزش</th>
                            <th className="py-3 px-3 text-center whitespace-nowrap">تعدیل دستی مالی</th>
                            <th className="py-3 px-3 whitespace-nowrap">علت تعدیل دستی</th>
                          </>
                        )}

                        <th className="py-3 px-3 text-center whitespace-nowrap">عملیات</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {visibleRows.length === 0 ? (
                        <tr>
                          <td colSpan={colSpanForExpand} className="py-14 text-center space-y-2">
                            <p className="text-xs font-bold text-slate-500">هیچ طلبه‌ای با فیلتر انتخاب‌شده یافت نشد.</p>
                            {(searchQuery || gradeFilter !== 'all' || onlyOverridden) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchQuery('');
                                  setGradeFilter('all');
                                  setOnlyOverridden(false);
                                }}
                                className="px-3 py-1.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-50 rounded-lg cursor-pointer"
                              >
                                پاک کردن فیلترها
                              </button>
                            )}
                          </td>
                        </tr>
                      ) : (
                        visibleRows.map((row, idx) => {
                          const studyDiff = row.breakdown.studyDiffMinutes || 0;
                          const studyEffect = (row.breakdown.studyBonusAmount || 0) - (row.breakdown.studyPenaltyAmount || 0);
                          const lifeTotal =
                            (row.breakdown.maritalBonus || 0) +
                            (row.breakdown.childAllowanceTotal || 0) +
                            (row.breakdown.turbanAllowance || 0) +
                            (row.breakdown.housingAllowance || 0);
                          const isExpanded = expandedStudentId === row.student.id;
                          const displayName = formatStudentDisplayName(row.student);
                          const debtAndLoan = row.effective.debtDeduction + row.effective.loanInstallment;

                          return (
                            <React.Fragment key={row.student.id}>
                              <tr
                                onClick={() => {
                                  if (activeLens !== 'adjustments' && activeLens !== 'debts_fund') {
                                    handleRowToggle(row.student.id);
                                  }
                                }}
                                className={cn(
                                  'group transition-colors duration-150',
                                  activeLensMeta.hoverRow,
                                  activeLens !== 'adjustments' && activeLens !== 'debts_fund' && 'cursor-pointer',
                                  isExpanded && 'bg-indigo-50/45',
                                  !isExpanded && row.hasOverride && 'bg-amber-50/25'
                                )}
                              >
                                <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-slate-400 text-[11px]">
                                  {(idx + 1).toLocaleString('fa-IR')}
                                </td>

                                <td
                                  className={cn(
                                    'py-2.5 px-3 sticky right-0 z-10 min-w-[195px] border-l border-slate-100 transition-colors',
                                    isExpanded ? 'bg-indigo-50/75' : row.hasOverride ? 'bg-amber-50/45' : 'bg-white group-hover:bg-slate-50/90'
                                  )}
                                >
                                  <div className="flex items-center gap-2.5">
                                    <StudentMonogram name={displayName} seed={row.student.id} hasOverride={row.hasOverride} />
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-bold text-slate-900 truncate">{displayName}</span>
                                      </div>
                                      <div className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
                                        <span>{row.student.grade || 'عمومی'}</span>
                                        {row.hasOverride && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="text-amber-700 font-bold">ویرایش‌شده</span>
                                          </>
                                        )}
                                      </div>
                                    </div>
                                    <ChevronDown
                                      size={14}
                                      onClick={e => {
                                        e.stopPropagation();
                                        handleRowToggle(row.student.id);
                                      }}
                                      className={cn(
                                        'text-slate-300 group-hover:text-slate-600 transition-transform duration-200 shrink-0 cursor-pointer',
                                        isExpanded && 'rotate-180 text-indigo-600'
                                      )}
                                    />
                                  </div>
                                </td>

                                {activeLens === 'overview' && (
                                  <>
                                    <td className="py-2.5 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                                      <div className="font-semibold text-slate-800">
                                        {row.effective.isMarried ? 'متاهل' : 'مجرد'}
                                        {row.effective.childrenCount > 0 ? ` (${row.effective.childrenCount} فرزند)` : ''}
                                      </div>
                                      <div className="text-[10px] text-slate-400">
                                        {[row.effective.isRobed ? 'معمم' : 'غیرمعمم', row.effective.livingStatus].join(' · ')}
                                      </div>
                                    </td>

                                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                      <div className="font-mono tabular-nums font-bold text-slate-800 text-[11.5px] mb-1">
                                        {formatMinutesAsHours(row.effective.studyMinutes)}
                                      </div>
                                      <StudyAttainmentBar
                                        actualMinutes={row.effective.studyMinutes}
                                        mandatoryMinutes={totalMandatoryStudyMinutes}
                                        compact
                                      />
                                    </td>

                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                                      <div className="text-[11px]">
                                        <span className={row.effective.unexcusedAbsences > 0 ? 'text-red-700 font-black' : 'text-slate-400'}>
                                          {row.effective.unexcusedAbsences} غ
                                        </span>
                                        <span className="text-slate-300 mx-1">·</span>
                                        <span className={row.effective.excusedAbsences > 0 ? 'text-amber-700 font-bold' : 'text-slate-400'}>
                                          {row.effective.excusedAbsences} م
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-400 mt-0.5">
                                        {row.source.rawLateCount > 0 ? `${row.source.rawLateCount} تاخیر (${row.source.qualifyingLateCount} موثر)` : 'بدون تاخیر'}
                                      </div>
                                    </td>

                                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                      <div className="font-mono tabular-nums text-[11px] mb-1">
                                        <span className="text-emerald-700 font-black">{row.effective.counselingA}</span>
                                        <span className="text-slate-300 mx-1">·</span>
                                        <span className="text-indigo-700 font-bold">{row.effective.counselingB}</span>
                                        <span className="text-slate-300 mx-1">·</span>
                                        <span className="text-amber-700">{row.effective.counselingC}</span>
                                        <span className="text-slate-300 mx-1">·</span>
                                        <span className={row.effective.counselingD > 0 ? 'text-red-700 font-bold' : 'text-slate-300'}>
                                          {row.effective.counselingD}
                                        </span>
                                      </div>
                                      <CounselingDistributionBar
                                        a={row.effective.counselingA}
                                        b={row.effective.counselingB}
                                        c={row.effective.counselingC}
                                        d={row.effective.counselingD}
                                        absence={row.source.counselingAbsence}
                                      />
                                    </td>

                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                                      <div className="text-[11px] font-bold text-slate-800">
                                        {row.effective.lunchCount} ن · {row.effective.dinnerCount} ش
                                      </div>
                                      <div className="text-[10px] text-slate-400 mt-0.5">
                                        {row.effective.kitchenAmount > 0 ? formatToman(row.effective.kitchenAmount) : 'بدون هزینه'}
                                      </div>
                                    </td>

                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                                      <div className="text-[11px] font-bold text-slate-800">
                                        {debtAndLoan > 0 ? formatToman(debtAndLoan) : '۰'}
                                      </div>
                                      <div className="text-[10px] mt-0.5">
                                        {row.effective.hasVoluntaryFund ? (
                                          <span className="text-indigo-700 font-bold">
                                            صندوق: {formatToman(row.effective.fundContribution)}
                                          </span>
                                        ) : (
                                          <span className="text-slate-300">بدون صندوق</span>
                                        )}
                                      </div>
                                    </td>

                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                                      <span className="font-black text-emerald-700 text-[12.5px] block">
                                        {formatToman(row.breakdown.netPayableTuition || 0)}
                                      </span>
                                      <span className="text-[10px] text-slate-400 block">
                                        ناخالص: {formatToman(row.breakdown.grossEarnedTuition || 0)}
                                      </span>
                                    </td>
                                  </>
                                )}

                                {activeLens === 'study' && (
                                  <>
                                    {studyPeriods.map(p => {
                                      const mins = row.source.studyByPeriodMinutes[p.id] || 0;
                                      const ratio = p.mandatoryMinutes > 0 ? mins / p.mandatoryMinutes : 0;
                                      const heatCls =
                                        mins === 0
                                          ? 'text-slate-300'
                                          : ratio >= 1
                                          ? 'bg-emerald-50/70 text-emerald-800 font-bold'
                                          : ratio >= 0.7
                                          ? 'bg-indigo-50/45 text-indigo-800'
                                          : 'bg-amber-50/55 text-amber-800';
                                      return (
                                        <td
                                          key={p.id}
                                          className={cn(
                                            'py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap transition-colors',
                                            heatCls
                                          )}
                                        >
                                          {formatMinutesAsHours(mins)}
                                        </td>
                                      );
                                    })}
                                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                      <div className="font-mono tabular-nums font-black text-indigo-800 mb-1">
                                        {formatMinutesAsHours(row.effective.studyMinutes)}
                                      </div>
                                      <StudyAttainmentBar
                                        actualMinutes={row.effective.studyMinutes}
                                        mandatoryMinutes={totalMandatoryStudyMinutes}
                                      />
                                    </td>
                                    <td
                                      className={cn(
                                        'py-2.5 px-3 text-center font-mono tabular-nums font-bold whitespace-nowrap',
                                        studyDiff >= 0 ? 'text-emerald-700' : 'text-red-700'
                                      )}
                                    >
                                      {studyDiff >= 0 ? '+' : '-'}{formatMinutesAsHours(Math.abs(studyDiff))}
                                    </td>
                                    <td
                                      className={cn(
                                        'py-2.5 px-3 text-center font-mono tabular-nums font-black whitespace-nowrap',
                                        studyEffect > 0 ? 'text-emerald-700' : studyEffect < 0 ? 'text-red-700' : 'text-slate-300'
                                      )}
                                    >
                                      {studyEffect > 0 ? `+${formatToman(studyEffect)}` : studyEffect < 0 ? formatToman(studyEffect) : '۰'}
                                    </td>
                                  </>
                                )}

                                {activeLens === 'attendance' && (
                                  <>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-black', row.effective.unexcusedAbsences > 0 ? 'text-red-700' : 'text-slate-300')}>
                                      {row.effective.unexcusedAbsences}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold', row.effective.excusedAbsences > 0 ? 'text-amber-700' : 'text-slate-300')}>
                                      {row.effective.excusedAbsences}
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                      {row.source.rawLateCount > 0 ? (
                                        <>
                                          <span className="font-bold">{row.source.rawLateCount}</span>
                                          <span className="text-[10px] text-slate-400 mr-1">({row.source.lateMinutesTotal} د)</span>
                                        </>
                                      ) : (
                                        <span className="text-slate-300">۰</span>
                                      )}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-black', row.source.qualifyingLateCount > 0 ? 'text-red-700 bg-red-50/40' : 'text-slate-300')}>
                                      {row.source.qualifyingLateCount}
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-500">
                                      {row.source.ignoredLateCount}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-black', row.effective.lateConvertedAbsences > 0 ? 'text-indigo-700' : 'text-slate-300')}>
                                      {row.effective.lateConvertedAbsences}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-black whitespace-nowrap', (row.breakdown.absencePenaltyAmount || 0) > 0 ? 'text-red-700' : 'text-slate-300')}>
                                      {(row.breakdown.absencePenaltyAmount || 0) > 0 ? `-${formatToman(row.breakdown.absencePenaltyAmount || 0)}` : '۰'}
                                    </td>
                                  </>
                                )}

                                {activeLens === 'counseling' && (
                                  <>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-black', row.effective.counselingA > 0 ? 'text-emerald-700 bg-emerald-50/45' : 'text-slate-300')}>
                                      {row.effective.counselingA}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold', row.effective.counselingB > 0 ? 'text-indigo-700 bg-indigo-50/35' : 'text-slate-300')}>
                                      {row.effective.counselingB}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold', row.effective.counselingC > 0 ? 'text-amber-700' : 'text-slate-300')}>
                                      {row.effective.counselingC}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold', row.effective.counselingD > 0 ? 'text-red-700 bg-red-50/35' : 'text-slate-300')}>
                                      {row.effective.counselingD}
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-400">
                                      {row.source.counselingAbsence}
                                    </td>
                                    <td className="py-2.5 px-3 text-center">
                                      <CounselingDistributionBar
                                        a={row.effective.counselingA}
                                        b={row.effective.counselingB}
                                        c={row.effective.counselingC}
                                        d={row.effective.counselingD}
                                        absence={row.source.counselingAbsence}
                                      />
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-black whitespace-nowrap', (row.breakdown.counselingBonusAmount || 0) > 0 ? 'text-emerald-700' : 'text-slate-300')}>
                                      {(row.breakdown.counselingBonusAmount || 0) > 0 ? `+${formatToman(row.breakdown.counselingBonusAmount || 0)}` : '۰'}
                                    </td>
                                  </>
                                )}

                                {activeLens === 'life_status' && (
                                  <>
                                    <td className={cn('py-2.5 px-3 text-center font-bold', row.effective.isMarried ? 'text-teal-800' : 'text-slate-600')}>
                                      {row.effective.isMarried ? 'متاهل' : 'مجرد'}
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700">
                                      {row.effective.childrenCount}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-bold', row.effective.isRobed ? 'text-indigo-800' : 'text-slate-400')}>
                                      {row.effective.isRobed ? 'معمم' : 'غیرمعمم'}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-bold', row.effective.livingStatus === 'اجاره ای' ? 'text-amber-800' : 'text-slate-700')}>
                                      {row.effective.livingStatus}
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-emerald-700 whitespace-nowrap">
                                      {lifeTotal > 0 ? `+${formatToman(lifeTotal)}` : '۰'}
                                    </td>
                                  </>
                                )}

                                {activeLens === 'meals' && (
                                  <>
                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-800">
                                      {row.effective.lunchCount}
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-800">
                                      {row.effective.dinnerCount}
                                    </td>
                                    <td className="py-2.5 px-3 text-center text-[11px] text-slate-500">
                                      {row.override?.overrideLunchCount !== undefined || row.override?.overrideDinnerCount !== undefined
                                        ? 'ویرایش مالی'
                                        : 'سامانه تغذیه'}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-black whitespace-nowrap', row.effective.kitchenAmount > 0 ? 'text-amber-800' : 'text-slate-300')}>
                                      {row.effective.kitchenAmount > 0 ? `-${formatToman(row.effective.kitchenAmount)}` : '۰'}
                                    </td>
                                  </>
                                )}

                                {activeLens === 'debts_fund' && (
                                  <>
                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-800 whitespace-nowrap">
                                      {formatToman(row.source.totalDebtRemaining)}
                                    </td>
                                    <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold whitespace-nowrap', row.effective.debtDeduction > 0 ? 'text-red-700' : 'text-slate-300')}>
                                      {formatToman(row.effective.debtDeduction)}
                                    </td>
                                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                      <DebtProgressTrack
                                        remainingBefore={row.source.totalDebtRemaining}
                                        appliedThisCycle={row.effective.debtDeduction}
                                      />
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[11px] whitespace-nowrap">
                                      <span className="text-slate-400 block">مانده: {formatToman(row.source.loanTotalRemaining)}</span>
                                      <span className="text-indigo-700 font-bold block">قسط: {formatToman(row.effective.loanInstallment)}</span>
                                    </td>
                                    <td className="py-2.5 px-3 text-center">
                                      <TactileSwitch
                                        checked={row.effective.hasVoluntaryFund}
                                        onChange={next => onUpdateOverride(row.student.id, { overrideHasVoluntaryFund: next })}
                                        ariaLabel={`مشارکت داوطلبانه ${displayName}`}
                                      />
                                    </td>
                                    <td className="py-2.5 px-3 text-center" onClick={e => e.stopPropagation()}>
                                      <input
                                        type="number"
                                        min={0}
                                        disabled={!row.effective.hasVoluntaryFund}
                                        value={row.effective.hasVoluntaryFund ? row.effective.fundContribution : 0}
                                        onChange={e =>
                                          onUpdateOverride(row.student.id, {
                                            overrideHasVoluntaryFund: true,
                                            overrideFundContribution: Math.max(0, Number(e.target.value || 0))
                                          })
                                        }
                                        className="w-24 px-2 py-1 text-[11px] font-mono tabular-nums text-center bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-40 focus:bg-white focus:outline-none focus:border-indigo-500 transition-colors"
                                      />
                                    </td>
                                  </>
                                )}

                                {activeLens === 'adjustments' && (
                                  <>
                                    <td className="py-2.5 px-3 text-center" onClick={e => e.stopPropagation()}>
                                      <input
                                        type="number"
                                        placeholder="0"
                                        value={row.effective.educationAdjustmentAmount || ''}
                                        onChange={e =>
                                          onUpdateOverride(row.student.id, {
                                            educationAdjustmentAmount: e.target.value === '' ? undefined : Number(e.target.value)
                                          })
                                        }
                                        className={cn(
                                          'w-28 px-2 py-1 text-[11px] font-mono tabular-nums font-bold text-center bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 transition-colors',
                                          (row.effective.educationAdjustmentAmount || 0) > 0 && 'text-emerald-700 border-emerald-200 bg-emerald-50/40',
                                          (row.effective.educationAdjustmentAmount || 0) < 0 && 'text-red-700 border-red-200 bg-red-50/40'
                                        )}
                                      />
                                    </td>
                                    <td className="py-2.5 px-3" onClick={e => e.stopPropagation()}>
                                      <input
                                        type="text"
                                        placeholder="علت تعدیل آموزشی..."
                                        value={row.effective.educationAdjustmentReason}
                                        onChange={e => onUpdateOverride(row.student.id, { educationAdjustmentReason: e.target.value })}
                                        className="w-40 px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 transition-colors"
                                      />
                                    </td>
                                    <td className="py-2.5 px-3 text-center" onClick={e => e.stopPropagation()}>
                                      <input
                                        type="number"
                                        placeholder="0"
                                        value={row.effective.manualAdjustmentAmount || ''}
                                        onChange={e =>
                                          onUpdateOverride(row.student.id, {
                                            manualAdjustmentAmount: e.target.value === '' ? undefined : Number(e.target.value)
                                          })
                                        }
                                        className={cn(
                                          'w-28 px-2 py-1 text-[11px] font-mono tabular-nums font-bold text-center bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 transition-colors',
                                          (row.effective.manualAdjustmentAmount || 0) > 0 && 'text-emerald-700 border-emerald-200 bg-emerald-50/40',
                                          (row.effective.manualAdjustmentAmount || 0) < 0 && 'text-red-700 border-red-200 bg-red-50/40'
                                        )}
                                      />
                                    </td>
                                    <td className="py-2.5 px-3" onClick={e => e.stopPropagation()}>
                                      <input
                                        type="text"
                                        placeholder="علت تعدیل دستی..."
                                        value={row.effective.manualAdjustmentReason}
                                        onChange={e => onUpdateOverride(row.student.id, { manualAdjustmentReason: e.target.value })}
                                        className="w-40 px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 transition-colors"
                                      />
                                    </td>
                                  </>
                                )}

                                <td className="py-2.5 px-3 text-center whitespace-nowrap" onClick={e => e.stopPropagation()}>
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => onOpenDossier(row.student.id)}
                                      className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                                      title="بازبینی و ویرایش کامل پرونده این طلبه"
                                    >
                                      <Edit3 size={14} />
                                    </button>
                                    {row.hasOverride && (
                                      <button
                                        type="button"
                                        onClick={() => onResetStudentOverrides(row.student.id)}
                                        className="p-1.5 rounded-lg text-amber-600 hover:text-amber-800 hover:bg-amber-50 transition-colors cursor-pointer"
                                        title="بازگردانی همه اعداد به مقدار واقعی سامانه"
                                      >
                                        <RotateCcw size={13} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>

                              {/* Smooth Expandable Detail Row */}
                              <AnimatePresence initial={false}>
                                {isExpanded && renderExpandedDetail(row)}
                              </AnimatePresence>
                            </React.Fragment>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </motion.div>
              </AnimatePresence>

              {/* Step 1 Footer CTA */}
              <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-slate-600">
                  نمایش <strong className="font-mono tabular-nums text-slate-900">{visibleRows.length.toLocaleString('fa-IR')}</strong> طلبه
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCurrentStep('calculate');
                    setExpandedStudentId(null);
                  }}
                  className="px-5 py-2 rounded-xl bg-[#0F1D36] hover:bg-indigo-800 text-white text-xs font-black transition-all flex items-center gap-2 cursor-pointer active:scale-[0.98]"
                >
                  <span>ادامه به گام ۲: محاسبه و تفکیک حواله‌ها</span>
                  <ChevronLeft size={15} />
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="step-calculate"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
            >
              {/* Scope & Export Toolbar */}
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-600">محدوده محاسبه:</span>
                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/70 rounded-lg text-[11px] font-bold">
                    {[
                      { id: 'all' as const, label: 'همه طلاب' },
                      { id: 'grade' as const, label: 'پایه خاص' },
                      { id: 'individual' as const, label: 'تکی' }
                    ].map(m => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setCalcScopeMode(m.id)}
                        className={cn(
                          'relative px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap',
                          calcScopeMode === m.id ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  {calcScopeMode === 'grade' && (
                    <select
                      value={selectedCalcGrade}
                      onChange={e => setSelectedCalcGrade(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold"
                    >
                      {uniqueGrades.map(g => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  )}
                  {calcScopeMode === 'individual' && (
                    <select
                      value={selectedCalcStudentId}
                      onChange={e => setSelectedCalcStudentId(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold max-w-[200px]"
                    >
                      <option value="">انتخاب طلبه...</option>
                      {allStudentsOptions.map(o => (
                        <option key={o.id} value={o.id}>{o.label}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onExportUpperExcel}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-emerald-50 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <FileSpreadsheet size={13} className="text-emerald-700" />
                    <span>اکسل حواله‌ها</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportFullExcel}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Download size={13} className="text-indigo-700" />
                    <span>اکسل تفصیلی</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenUpperManagementPrint}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Printer size={13} />
                    <span>چاپ حواله‌ها</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenGeneralPrint}
                    className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <Printer size={13} />
                    <span>چاپ جامع</span>
                  </button>
                </div>
              </div>

              {/* Live Reconciliation Banner */}
              <div
                className={cn(
                  'px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs transition-colors',
                  totals.isBalanced
                    ? 'bg-emerald-50/75 border-emerald-100 text-emerald-900'
                    : 'bg-red-50 border-red-100 text-red-900'
                )}
              >
                <div className="flex items-center gap-2 font-black">
                  {totals.isBalanced ? (
                    <CheckCircle2 size={15} className="text-emerald-700 shrink-0" />
                  ) : (
                    <AlertTriangle size={15} className="text-red-700 shrink-0" />
                  )}
                  <span>
                    {totals.isBalanced
                      ? 'تراز کامل است (اختلاف: ۰ تومان)'
                      : `هشدار مغایرت: اختلاف ${formatToman(totals.diff)} تومان`}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-[11px] flex flex-wrap items-center gap-2">
                  <span>ناخالص: <strong>{formatToman(totals.gross)}</strong></span>
                  <span>=</span>
                  <span>خالص طلاب: <strong>{formatToman(totals.net)}</strong></span>
                  <span>+</span>
                  <span>حواله‌های مقاصد: <strong>{formatToman(totals.transferSum)}</strong></span>
                </div>
              </div>

              {/* Visual Distribution Allocation Ribbon + Interactive Destination Cards */}
              <div className="p-4 border-b border-slate-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-black text-slate-800">
                    نمودار توزیع شهریه استحقاقی و تفکیک حواله‌های نوع ۲
                  </h4>
                  {bucketFilter && (
                    <button
                      type="button"
                      onClick={() => setBucketFilter(null)}
                      className="text-[11px] font-bold text-indigo-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <X size={12} />
                      <span>نمایش همه طلاب</span>
                    </button>
                  )}
                </div>

                <AllocationRibbon
                  gross={totals.gross}
                  segments={allocationSegments}
                  activeKey={bucketFilter ?? hoveredAllocationKey}
                  onHoverKey={setHoveredAllocationKey}
                  onClickKey={key => {
                    if (key === 'net') {
                      setBucketFilter(null);
                    } else {
                      setBucketFilter(prev => (prev === key ? null : key));
                    }
                  }}
                />

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  {totals.buckets.map(b => {
                    const theme = BUCKET_VISUAL_THEME[b.bucketKey];
                    const isSelected = bucketFilter === b.bucketKey;
                    const isHovered = hoveredAllocationKey === b.bucketKey;
                    const sharePct = totals.gross > 0 ? ((b.amount / totals.gross) * 100).toFixed(1) : '0';
                    const isClickable = b.amount > 0;
                    return (
                      <motion.button
                        key={b.bucketKey}
                        type="button"
                        whileHover={isClickable ? { y: -2 } : undefined}
                        onMouseEnter={() => setHoveredAllocationKey(b.bucketKey)}
                        onMouseLeave={() => setHoveredAllocationKey(null)}
                        onClick={() => {
                          if (!isClickable) return;
                          setBucketFilter(prev => (prev === b.bucketKey ? null : b.bucketKey));
                        }}
                        className={cn(
                          'text-right rounded-xl border p-3 space-y-1.5 transition-all',
                          isClickable ? 'cursor-pointer' : 'cursor-default opacity-65',
                          isSelected
                            ? cn(theme.softBg, theme.border, 'ring-2', theme.activeRing)
                            : isHovered && isClickable
                            ? cn('bg-white', theme.border, 'shadow-sm')
                            : b.amount > 0
                            ? 'bg-white border-slate-200 hover:border-slate-300'
                            : 'bg-slate-50/60 border-slate-100'
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 truncate" title={b.title}>
                            <span className={cn('h-2 w-2 rounded-sm shrink-0', theme.swatch)} />
                            <span className="truncate">{theme.shortLabel}</span>
                          </span>
                          {b.amount > 0 && (
                            <span className="text-[10px] font-mono tabular-nums text-slate-400">
                              {Number(sharePct).toLocaleString('fa-IR')}٪
                            </span>
                          )}
                        </div>
                        <span
                          className={cn(
                            'text-sm font-black font-mono tabular-nums block',
                            b.amount > 0 ? theme.text : 'text-slate-300'
                          )}
                        >
                          {formatToman(b.amount)}
                        </span>
                        <span className="text-[10px] text-slate-400 block truncate" title={b.sheba || b.accountHolder || ''}>
                          {b.amount > 0
                            ? `${b.studentCount.toLocaleString('fa-IR')} نفر · ${b.accountHolder || b.bankName || 'حساب مقصد'}`
                            : 'بدون حواله'}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              {/* Mechanized Payroll Ledger Table with Grouped Headers */}
              <div className="overflow-x-auto">
                <table className="w-full text-right text-xs border-collapse">
                  <thead className="sticky top-0 z-20">
                    {/* Grouped Section Banner Row */}
                    <tr className="text-[10.5px] font-black border-b border-slate-200">
                      <th colSpan={2} className="py-1.5 px-3 bg-slate-100/90 text-slate-600 text-right border-l border-slate-200">
                        مشخصات طلبه
                      </th>
                      <th colSpan={4} className="py-1.5 px-3 bg-slate-100/70 text-slate-700 text-center border-l border-slate-200">
                        استحقاقی و کسورات غیرانتقالی (نوع ۱)
                      </th>
                      <th colSpan={3} className="py-1.5 px-3 bg-indigo-50/80 text-indigo-800 text-center border-l border-indigo-100">
                        حواله‌های انتقالی به حساب‌های مقصد (نوع ۲)
                      </th>
                      <th colSpan={2} className="py-1.5 px-3 bg-emerald-50/80 text-emerald-800 text-center">
                        تسویه نهایی
                      </th>
                    </tr>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                      <th className="py-2.5 px-2.5 w-10 text-center">#</th>
                      <th className="py-2.5 px-3 sticky right-0 bg-slate-50 z-20 border-l border-slate-100">
                        <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 cursor-pointer group/th">
                          <span>نام طلبه</span>
                          {renderSortIcon('name')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">پایه + مزایا</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap text-emerald-800">تشویقی</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap text-red-700">کسورات نوع ۱</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap font-black text-slate-900 border-l border-slate-100">
                        <button type="button" onClick={() => toggleSort('gross')} className="inline-flex items-center gap-1 cursor-pointer group/th">
                          <span>استحقاقی ناخالص</span>
                          {renderSortIcon('gross')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap text-amber-800">رفاهی</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap text-indigo-800">قرض‌الحسنه</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap text-teal-800 border-l border-slate-100">پژوهش / آموزش / فرهنگی</th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap font-black text-emerald-800">
                        <button type="button" onClick={() => toggleSort('net')} className="inline-flex items-center gap-1 cursor-pointer group/th">
                          <span>خالص واریزی</span>
                          {renderSortIcon('net')}
                        </button>
                      </th>
                      <th className="py-2.5 px-3 text-center whitespace-nowrap">فیش / ویرایش</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRows.length === 0 ? (
                      <tr>
                        <td colSpan={11} className="py-12 text-center text-slate-400 text-xs">
                          هیچ طلبه‌ای در این محدوده یافت نشد.
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((row, idx) => {
                        const c = row.breakdown;
                        const basePlusLiving =
                          (c.baseAmount || 0) +
                          (c.maritalBonus || 0) +
                          (c.childAllowanceTotal || 0) +
                          (c.turbanAllowance || 0) +
                          (c.housingAllowance || 0) +
                          (c.generalIncentiveAmount || 0);
                        const bonuses = (c.studyBonusAmount || 0) + (c.counselingBonusAmount || 0);
                        const otherBuckets =
                          (c.researchTransferAmount || 0) +
                          (c.educationTransferAmount || 0) +
                          (c.culturalTransferAmount || 0) +
                          (c.otherTransferAmount || 0);
                        const isExpanded = expandedStudentId === row.student.id;
                        const displayName = formatStudentDisplayName(row.student);

                        return (
                          <React.Fragment key={row.student.id}>
                            <tr
                              onClick={() => handleRowToggle(row.student.id)}
                              className={cn(
                                'group transition-colors cursor-pointer hover:bg-slate-50/90',
                                isExpanded && 'bg-indigo-50/40'
                              )}
                            >
                              <td className="py-2.5 px-2.5 text-center font-mono tabular-nums text-slate-400 text-[11px]">
                                {(idx + 1).toLocaleString('fa-IR')}
                              </td>
                              <td
                                className={cn(
                                  'py-2.5 px-3 sticky right-0 z-10 min-w-[190px] border-l border-slate-100 transition-colors',
                                  isExpanded ? 'bg-indigo-50/75' : 'bg-white group-hover:bg-slate-50'
                                )}
                              >
                                <div className="flex items-center gap-2.5">
                                  <StudentMonogram name={displayName} seed={row.student.id} hasOverride={row.hasOverride} />
                                  <div className="min-w-0 flex-1">
                                    <span className="font-bold text-slate-900 truncate block">{displayName}</span>
                                    <span className="text-[10.5px] text-slate-400 block">{row.student.grade || 'عمومی'}</span>
                                  </div>
                                  <ChevronDown
                                    size={14}
                                    className={cn(
                                      'text-slate-300 group-hover:text-slate-600 transition-transform duration-200 shrink-0',
                                      isExpanded && 'rotate-180 text-indigo-600'
                                    )}
                                  />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700">
                                {formatToman(basePlusLiving)}
                              </td>
                              <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold', bonuses > 0 ? 'text-emerald-700' : 'text-slate-300')}>
                                {bonuses > 0 ? `+${formatToman(bonuses)}` : '۰'}
                              </td>
                              <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold', (c.type1DeductionsTotal || 0) > 0 ? 'text-red-700' : 'text-slate-300')}>
                                {(c.type1DeductionsTotal || 0) > 0 ? `-${formatToman(c.type1DeductionsTotal || 0)}` : '۰'}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-slate-900 border-l border-slate-100">
                                {formatToman(c.grossEarnedTuition || 0)}
                              </td>
                              <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums', (c.kitchenTransferAmount || 0) > 0 ? 'text-amber-700 font-bold' : 'text-slate-300')}>
                                {(c.kitchenTransferAmount || 0) > 0 ? `-${formatToman(c.kitchenTransferAmount || 0)}` : '۰'}
                              </td>
                              <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums', (c.qardFundTransferAmount || 0) > 0 ? 'text-indigo-700 font-bold' : 'text-slate-300')}>
                                {(c.qardFundTransferAmount || 0) > 0 ? `-${formatToman(c.qardFundTransferAmount || 0)}` : '۰'}
                              </td>
                              <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums border-l border-slate-100', otherBuckets > 0 ? 'text-teal-700 font-bold' : 'text-slate-300')}>
                                {otherBuckets > 0 ? `-${formatToman(otherBuckets)}` : '۰'}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-emerald-800 text-[13px] bg-emerald-50/25">
                                {formatToman(c.netPayableTuition || 0)}
                              </td>
                              <td className="py-2.5 px-3 text-center whitespace-nowrap" onClick={e => e.stopPropagation()}>
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onOpenSlip(c)}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                                    title="مشاهده فیش شهریه"
                                  >
                                    <Eye size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onOpenDossier(row.student.id)}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                                    title="ویرایش در پرونده مالی"
                                  >
                                    <Edit3 size={14} />
                                  </button>
                                </div>
                              </td>
                            </tr>

                            <AnimatePresence initial={false}>
                              {isExpanded && renderExpandedDetail(row)}
                            </AnimatePresence>
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default TuitionRedesignWorkspace;
