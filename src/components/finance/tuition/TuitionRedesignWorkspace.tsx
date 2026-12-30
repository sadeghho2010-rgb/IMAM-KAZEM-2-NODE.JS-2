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
  ShieldCheck,
  Edit3,
  Download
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

const REVIEW_LENSES: Array<{ id: ReviewLens; label: string }> = [
  { id: 'overview', label: 'نمای جامع' },
  { id: 'study', label: 'مطالعه و دوره‌ها' },
  { id: 'attendance', label: 'حضور و تاخیر' },
  { id: 'counseling', label: 'ارزیابی مشاوره' },
  { id: 'life_status', label: 'وضعیت فردی' },
  { id: 'meals', label: 'رفاهی (ناهار و شام)' },
  { id: 'debts_fund', label: 'بدهی، وام و قرض‌الحسنه' },
  { id: 'adjustments', label: 'تعدیلات آموزش و دستی' }
];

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

  const visibleRows = useMemo(() => {
    if (!onlyOverridden) return rows;
    return rows.filter(r => r.hasOverride);
  }, [rows, onlyOverridden]);

  // Aggregate financial totals
  const totals = useMemo(() => {
    let gross = 0;
    let type1 = 0;
    let type2 = 0;
    let net = 0;
    let overriddenCount = 0;
    const byBucket: Record<FinanceTransferBucketKey, number> = {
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
      byBucket.kitchen += r.breakdown.kitchenTransferAmount || 0;
      byBucket.qard_fund += r.breakdown.qardFundTransferAmount || 0;
      byBucket.research += r.breakdown.researchTransferAmount || 0;
      byBucket.education += r.breakdown.educationTransferAmount || 0;
      byBucket.cultural += r.breakdown.culturalTransferAmount || 0;
      byBucket.other += r.breakdown.otherTransferAmount || 0;
    });

    const transferSum =
      byBucket.kitchen +
      byBucket.qard_fund +
      byBucket.research +
      byBucket.education +
      byBucket.cultural +
      byBucket.other;

    const buckets: FinanceTransferBucketSummary[] = (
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
        amount: Math.round(byBucket[key])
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
      buckets
    };
  }, [rows, destinationAccounts, settings]);

  const lateRuleText =
    settings.financeLateRuleEnabled === false
      ? 'تاخیر مطابق قانون بخش آموزش محاسبه می‌شود.'
      : settings.financeLateRuleMode === 'ratio'
      ? `تاخیر بالای ${(settings.financeLateThresholdMinutes ?? 5).toLocaleString('fa-IR')} دقیقه موثر است · هر ${(settings.financeLateToAbsenceRatio ?? 3).toLocaleString('fa-IR')} تاخیر = ۱ غیبت غیرموجه`
      : `تاخیر بالای ${(settings.financeLateThresholdMinutes ?? 5).toLocaleString('fa-IR')} دقیقه مستقیم = ۱ غیبت غیرموجه (پایین‌تر بی‌اثر)`;

  const pendingReports = useMemo(
    () => (educationReports || []).filter(r => r.status === 'sent' || r.status === 'reviewed' || r.status === 'applied'),
    [educationReports]
  );

  return (
    <div className="space-y-4 font-vazir" dir="rtl">
      {/* Executive Midnight-Navy Command Header */}
      <div className="rounded-2xl bg-[#0F1D36] text-white p-5 shadow-[0_12px_32px_-16px_rgba(15,29,54,0.45)] space-y-4">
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
                <span>محیط محاسبه مستقل مالی</span>
                <span aria-hidden="true">·</span>
                <span>بدون اثر روی داده‌های آموزش</span>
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

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal size={14} />
              <span>قوانین و تنظیمات مالی</span>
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

        {/* Cycle Range Controls (21st to 20th default) */}
        <div className="pt-3 border-t border-white/10 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 ml-1">
              <Calendar size={14} className="text-emerald-300" />
              <span>بازه ارزیابی عملکرد:</span>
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
                title="دوره ۲۱ تا ۲۰ ماه قبل"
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
                title="دوره ۲۱ تا ۲۰ ماه بعد"
              >
                <span>بازه بعد</span>
                <ChevronLeft size={13} />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-300 shrink-0">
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

      {/* 4 Clean Executive KPI Figures */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3.5 space-y-1">
          <span className="text-[11px] font-bold text-slate-500 block">طلاب مشمول دوره</span>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-black font-mono tabular-nums text-slate-900">
              {rows.length.toLocaleString('fa-IR')}
            </span>
            <span className="text-xs text-slate-400">نفر</span>
          </div>
          <span className="text-[10.5px] text-slate-500 block">
            {totals.overriddenCount > 0
              ? `${totals.overriddenCount.toLocaleString('fa-IR')} مورد دارای ویرایش مستقل مالی`
              : 'همه اعداد از داده واقعی سامانه'}
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3.5 space-y-1">
          <span className="text-[11px] font-bold text-slate-500 block">جمع استحقاقی ناخالص</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-black font-mono tabular-nums text-slate-900">
              {formatToman(totals.gross)}
            </span>
            <span className="text-[11px] text-slate-400">تومان</span>
          </div>
          <span className="text-[10.5px] text-red-700 font-mono tabular-nums block">
            کسورات نوع ۱: -{formatToman(totals.type1)}
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3.5 space-y-1">
          <span className="text-[11px] font-bold text-slate-500 block">جمع حواله‌های مقاصد (نوع ۲)</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-black font-mono tabular-nums text-indigo-800">
              {formatToman(totals.transferSum)}
            </span>
            <span className="text-[11px] text-slate-400">تومان</span>
          </div>
          <span className="text-[10.5px] text-slate-500 block">
            رفاهی · قرض‌الحسنه · پژوهش · آموزش · فرهنگی
          </span>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 px-4 py-3.5 space-y-1">
          <span className="text-[11px] font-bold text-slate-500 block">خالص واریزی به حساب طلاب</span>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-black font-mono tabular-nums text-emerald-700">
              {formatToman(totals.net)}
            </span>
            <span className="text-[11px] text-slate-400">تومان</span>
          </div>
          <span className={cn('text-[10.5px] font-bold block', totals.isBalanced ? 'text-emerald-700' : 'text-red-700')}>
            {totals.isBalanced ? 'تراز کامل · اختلاف ۰ تومان' : `اختلاف مغایرت: ${formatToman(totals.diff)}`}
          </span>
        </div>
      </div>

      {/* 2-Step Workflow Switcher */}
      <div className="bg-white border-b border-slate-200 rounded-t-2xl px-4 pt-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex items-center gap-6">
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
                onClick={() => setCurrentStep(step.id)}
                className={cn(
                  'relative pb-3 text-xs sm:text-sm font-black transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap',
                  isActive ? 'text-[#0F1D36]' : 'text-slate-400 hover:text-slate-700'
                )}
              >
                <span
                  className={cn(
                    'h-5 w-5 rounded-md text-[11px] font-mono tabular-nums flex items-center justify-center',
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
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Shared Filter Controls */}
        <div className="flex flex-wrap items-center gap-2 pb-2.5">
          <div className="relative w-52">
            <Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="جستجوی نام، کدملی یا کد..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pr-8 pl-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
            />
          </div>
          <select
            value={gradeFilter}
            onChange={e => setGradeFilter(e.target.value)}
            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-700 cursor-pointer"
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

      {/* STEP CONTENT */}
      <AnimatePresence mode="wait">
        {currentStep === 'review' ? (
          <motion.div
            key="step-review"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="bg-white rounded-b-2xl border border-t-0 border-slate-200 overflow-hidden"
          >
            {/* Focused Lens Switcher */}
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-1 overflow-x-auto scrollbar-thin">
              {REVIEW_LENSES.map(lens => {
                const isActive = activeLens === lens.id;
                return (
                  <button
                    key={lens.id}
                    type="button"
                    onClick={() => setActiveLens(lens.id)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                      isActive
                        ? 'bg-white text-[#0F1D36] shadow-2xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
                    )}
                  >
                    {lens.label}
                  </button>
                );
              })}
            </div>

            {/* Contextual Info Bar for Specific Lenses */}
            {activeLens === 'attendance' && (
              <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-100 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                <span className="font-bold">{lateRuleText}</span>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="text-indigo-700 font-black hover:underline cursor-pointer"
                >
                  تغییر آستانه تاخیر مالی ←
                </button>
              </div>
            )}

            {activeLens === 'study' && (
              <div className="px-4 py-2.5 bg-indigo-50/60 border-b border-indigo-100 flex flex-wrap items-center gap-3 text-xs text-slate-700">
                <span>تعداد دوره‌های مطالعاتی بازه: <strong className="font-mono tabular-nums text-indigo-800">{studyPeriods.length.toLocaleString('fa-IR')}</strong> دوره</span>
                <span aria-hidden="true">·</span>
                <span>مجموع موظفی بازه: <strong className="font-mono tabular-nums">{formatMinutesAsHours(totalMandatoryStudyMinutes)}</strong></span>
                <span aria-hidden="true">·</span>
                <span>میانگین کل طلاب: <strong className="font-mono tabular-nums">{formatMinutesAsHours(avgStudyMinutes)}</strong></span>
              </div>
            )}

            {/* Education Reports Import Strip inside adjustments lens */}
            {activeLens === 'adjustments' && pendingReports.length > 0 && (
              <div className="p-4 bg-indigo-50/40 border-b border-indigo-100 space-y-2">
                <span className="text-xs font-black text-slate-800 block">
                  گزارش‌های تشویقی و کسری ارسالی از طرف مسئول آموزش (فقط‌خواندنی · اعمال بدون تغییر در گزارش اصلی آموزش):
                </span>
                <div className="divide-y divide-indigo-100 bg-white rounded-xl border border-indigo-100">
                  {pendingReports.map(rep => {
                    const isApplied = appliedEducationReportIds.includes(rep.id);
                    const incCount = (rep.items || []).filter(i => i.type === 'increase' && i.amount > 0).length;
                    const decCount = (rep.items || []).filter(i => i.type === 'decrease' && i.amount > 0).length;
                    return (
                      <div key={rep.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-black text-slate-900">{rep.title}</span>
                          <span className="text-slate-500 mr-2 font-mono tabular-nums text-[11px]">
                            ({incCount} تشویقی · {decCount} کسری)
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
                          {isApplied ? 'اعمال‌شده در این دوره (اعمال مجدد)' : 'اعمال در محاسبه این دوره'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Main Clean Ledger Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead className="bg-slate-50/90 text-slate-600 border-b border-slate-200 font-bold sticky top-0">
                  <tr>
                    <th className="py-3 px-3 whitespace-nowrap">#</th>
                    <th className="py-3 px-3 whitespace-nowrap sticky right-0 bg-slate-50 z-10">نام طلبه / پایه</th>

                    {activeLens === 'overview' && (
                      <>
                        <th className="py-3 px-3 whitespace-nowrap">وضعیت فردی</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">جمع مطالعه</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">غیبت (م / غ / ت)</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">مشاوره (ا/ب/ج/د)</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">ناهار / شام</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">قسط بدهی / وام</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">قرض‌الحسنه</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">استحقاقی / خالص</th>
                      </>
                    )}

                    {activeLens === 'study' && (
                      <>
                        {studyPeriods.map(p => (
                          <th key={p.id} className="py-3 px-3 text-center whitespace-nowrap max-w-[140px] truncate" title={p.title}>
                            {p.title}
                          </th>
                        ))}
                        <th className="py-3 px-3 text-center whitespace-nowrap text-indigo-800">جمع کل مطالعه</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">اختلاف با موظفی</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">اثر مالی (تومان)</th>
                      </>
                    )}

                    {activeLens === 'attendance' && (
                      <>
                        <th className="py-3 px-3 text-center whitespace-nowrap">غیبت غیرموجه</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">غیبت موجه</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تاخیر کل</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تاخیر موثر (بالای آستانه)</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">بی‌اثر</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تبدیل به غیبت</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">جریمه غیبت (نوع ۱)</th>
                      </>
                    )}

                    {activeLens === 'counseling' && (
                      <>
                        <th className="py-3 px-3 text-center whitespace-nowrap text-emerald-800">تعداد الف</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap text-indigo-800">تعداد ب</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap text-amber-800">تعداد ج</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap text-red-700">تعداد د</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">غیبت / عدم تکلیف</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تشویقی مشاوره</th>
                      </>
                    )}

                    {activeLens === 'life_status' && (
                      <>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تاهل</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">فرزند</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تلبس (معمم)</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">مسکن</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">مجموع مزایای زندگی</th>
                      </>
                    )}

                    {activeLens === 'meals' && (
                      <>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تعداد ناهار</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تعداد شام</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">منبع داده</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">جمع حواله رفاهی (نوع ۲)</th>
                      </>
                    )}

                    {activeLens === 'debts_fund' && (
                      <>
                        <th className="py-3 px-3 text-center whitespace-nowrap">کل بدهی فعلی</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">کسر ماهانه بدهی</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">مانده پس از کسر</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">مانده / قسط وام</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">قرض‌الحسنه داوطلبانه</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">مبلغ قرض‌الحسنه</th>
                      </>
                    )}

                    {activeLens === 'adjustments' && (
                      <>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تعدیل مسئول آموزش</th>
                        <th className="py-3 px-3 whitespace-nowrap">شرح آموزش</th>
                        <th className="py-3 px-3 text-center whitespace-nowrap">تعدیل دستی مالی</th>
                        <th className="py-3 px-3 whitespace-nowrap">علت تعدیل دستی</th>
                      </>
                    )}

                    <th className="py-3 px-3 text-center whitespace-nowrap">ویرایش</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="py-12 text-center text-slate-400 text-xs">
                        هیچ طلبه‌ای با فیلتر انتخاب‌شده یافت نشد.
                      </td>
                    </tr>
                  ) : (
                    visibleRows.map((row, idx) => {
                      const studyDiff = (row.breakdown.studyDiffMinutes || 0);
                      const studyEffect = (row.breakdown.studyBonusAmount || 0) - (row.breakdown.studyPenaltyAmount || 0);
                      const lifeTotal =
                        (row.breakdown.maritalBonus || 0) +
                        (row.breakdown.childAllowanceTotal || 0) +
                        (row.breakdown.turbanAllowance || 0) +
                        (row.breakdown.housingAllowance || 0);

                      return (
                        <tr
                          key={row.student.id}
                          onClick={() => activeLens !== 'adjustments' && activeLens !== 'debts_fund' ? onOpenDossier(row.student.id) : undefined}
                          className={cn(
                            'transition-colors hover:bg-slate-50/90',
                            activeLens !== 'adjustments' && activeLens !== 'debts_fund' && 'cursor-pointer',
                            row.hasOverride && 'bg-amber-50/25'
                          )}
                        >
                          <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400 text-[11px]">
                            {(idx + 1).toLocaleString('fa-IR')}
                          </td>
                          <td className="py-2.5 px-3 sticky right-0 bg-white/95 z-10 min-w-[165px]">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 truncate">{formatStudentDisplayName(row.student)}</span>
                              {row.hasOverride && (
                                <span
                                  className="text-[9.5px] font-bold text-amber-700 shrink-0"
                                  title={`ویرایش‌شده: ${row.overriddenFields.join('، ')}`}
                                >
                                  · ویرایش مالی
                                </span>
                              )}
                            </div>
                            <span className="text-[10.5px] text-slate-400 block">
                              {row.student.grade || 'عمومی'}
                            </span>
                          </td>

                          {activeLens === 'overview' && (
                            <>
                              <td className="py-2.5 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                                {[
                                  row.effective.isMarried ? 'متاهل' : 'مجرد',
                                  row.effective.isRobed ? 'معمم' : null,
                                  row.effective.livingStatus
                                ].filter(Boolean).join(' · ')}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                                {formatMinutesAsHours(row.effective.studyMinutes)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[11px] whitespace-nowrap">
                                <span className="text-amber-700">{row.effective.excusedAbsences}</span>
                                <span className="text-slate-300 mx-1">/</span>
                                <span className={row.effective.unexcusedAbsences > 0 ? 'text-red-700 font-bold' : 'text-slate-500'}>
                                  {row.effective.unexcusedAbsences}
                                </span>
                                <span className="text-slate-300 mx-1">/</span>
                                <span className="text-slate-600">{row.source.rawLateCount}</span>
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[11px] whitespace-nowrap">
                                <span className="text-emerald-700 font-bold">{row.effective.counselingA}</span>
                                <span className="text-slate-300 mx-0.5">/</span>
                                <span className="text-indigo-700 font-bold">{row.effective.counselingB}</span>
                                <span className="text-slate-300 mx-0.5">/</span>
                                <span className="text-amber-700">{row.effective.counselingC}</span>
                                <span className="text-slate-300 mx-0.5">/</span>
                                <span className={row.effective.counselingD > 0 ? 'text-red-700 font-bold' : 'text-slate-400'}>
                                  {row.effective.counselingD}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[11px] text-slate-700 whitespace-nowrap">
                                {row.effective.lunchCount} / {row.effective.dinnerCount}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[11px] text-slate-700 whitespace-nowrap">
                                {formatToman(row.effective.debtDeduction + row.effective.loanInstallment)}
                              </td>
                              <td className="py-2.5 px-3 text-center text-[11px] whitespace-nowrap">
                                {row.effective.hasVoluntaryFund ? (
                                  <span className="font-mono tabular-nums font-bold text-indigo-700">
                                    {formatToman(row.effective.fundContribution)}
                                  </span>
                                ) : (
                                  <span className="text-slate-300">ندارد</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                                <span className="font-black text-emerald-700 block">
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
                              {studyPeriods.map(p => (
                                <td key={p.id} className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                  {formatMinutesAsHours(row.source.studyByPeriodMinutes[p.id] || 0)}
                                </td>
                              ))}
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-indigo-800 whitespace-nowrap">
                                {formatMinutesAsHours(row.effective.studyMinutes)}
                              </td>
                              <td className={cn(
                                'py-2.5 px-3 text-center font-mono tabular-nums font-bold whitespace-nowrap',
                                studyDiff >= 0 ? 'text-emerald-700' : 'text-red-700'
                              )}>
                                {studyDiff >= 0 ? '+' : '-'}{formatMinutesAsHours(Math.abs(studyDiff))}
                              </td>
                              <td className={cn(
                                'py-2.5 px-3 text-center font-mono tabular-nums font-bold whitespace-nowrap',
                                studyEffect > 0 ? 'text-emerald-700' : studyEffect < 0 ? 'text-red-700' : 'text-slate-400'
                              )}>
                                {studyEffect > 0 ? `+${formatToman(studyEffect)}` : studyEffect < 0 ? formatToman(studyEffect) : '۰'}
                              </td>
                            </>
                          )}

                          {activeLens === 'attendance' && (
                            <>
                              <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold', row.effective.unexcusedAbsences > 0 ? 'text-red-700' : 'text-slate-400')}>
                                {row.effective.unexcusedAbsences}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-amber-700">
                                {row.effective.excusedAbsences}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                {row.source.rawLateCount} <span className="text-[10px] text-slate-400">({row.source.lateMinutesTotal} د)</span>
                              </td>
                              <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold', row.source.qualifyingLateCount > 0 ? 'text-red-700' : 'text-slate-400')}>
                                {row.source.qualifyingLateCount}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-500">
                                {row.source.ignoredLateCount}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-indigo-700">
                                {row.effective.lateConvertedAbsences}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-red-700 whitespace-nowrap">
                                {(row.breakdown.absencePenaltyAmount || 0) > 0 ? `-${formatToman(row.breakdown.absencePenaltyAmount || 0)}` : '۰'}
                              </td>
                            </>
                          )}

                          {activeLens === 'counseling' && (
                            <>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-emerald-700">{row.effective.counselingA}</td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-indigo-700">{row.effective.counselingB}</td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-amber-700">{row.effective.counselingC}</td>
                              <td className={cn('py-2.5 px-3 text-center font-mono tabular-nums font-bold', row.effective.counselingD > 0 ? 'text-red-700' : 'text-slate-400')}>{row.effective.counselingD}</td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-500">{row.source.counselingAbsence}</td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                                {(row.breakdown.counselingBonusAmount || 0) > 0 ? `+${formatToman(row.breakdown.counselingBonusAmount || 0)}` : '۰'}
                              </td>
                            </>
                          )}

                          {activeLens === 'life_status' && (
                            <>
                              <td className="py-2.5 px-3 text-center font-bold text-slate-800">{row.effective.isMarried ? 'متاهل' : 'مجرد'}</td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700">{row.effective.childrenCount}</td>
                              <td className="py-2.5 px-3 text-center font-bold text-slate-800">{row.effective.isRobed ? 'معمم' : 'غیرمعمم'}</td>
                              <td className="py-2.5 px-3 text-center font-bold text-slate-700">{row.effective.livingStatus}</td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-emerald-700 whitespace-nowrap">
                                {lifeTotal > 0 ? `+${formatToman(lifeTotal)}` : '۰'}
                              </td>
                            </>
                          )}

                          {activeLens === 'meals' && (
                            <>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-800">{row.effective.lunchCount}</td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-slate-800">{row.effective.dinnerCount}</td>
                              <td className="py-2.5 px-3 text-center text-[11px] text-slate-500">
                                {row.override?.overrideLunchCount !== undefined || row.override?.overrideDinnerCount !== undefined
                                  ? 'ویرایش مالی'
                                  : 'سامانه تغذیه'}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-amber-800 whitespace-nowrap">
                                {row.effective.kitchenAmount > 0 ? `-${formatToman(row.effective.kitchenAmount)}` : '۰'}
                              </td>
                            </>
                          )}

                          {activeLens === 'debts_fund' && (
                            <>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-800 whitespace-nowrap">
                                {formatToman(row.source.totalDebtRemaining)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums font-bold text-red-700 whitespace-nowrap">
                                {formatToman(row.effective.debtDeduction)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {formatToman(row.effective.debtRemainingAfter)}
                              </td>
                              <td className="py-2.5 px-3 text-center font-mono tabular-nums text-[11px] whitespace-nowrap">
                                <span className="text-slate-500 block">مانده: {formatToman(row.source.loanTotalRemaining)}</span>
                                <span className="text-indigo-700 font-bold block">قسط: {formatToman(row.effective.loanInstallment)}</span>
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <input
                                  type="checkbox"
                                  checked={row.effective.hasVoluntaryFund}
                                  onChange={e => onUpdateOverride(row.student.id, { overrideHasVoluntaryFund: e.target.checked })}
                                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                  aria-label={`مشارکت داوطلبانه ${row.student.name}`}
                                />
                              </td>
                              <td className="py-2.5 px-3 text-center">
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
                                  className="w-24 px-2 py-1 text-[11px] font-mono tabular-nums text-center bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-40 focus:bg-white focus:outline-none focus:border-indigo-500"
                                />
                              </td>
                            </>
                          )}

                          {activeLens === 'adjustments' && (
                            <>
                              <td className="py-2.5 px-3 text-center">
                                <input
                                  type="number"
                                  placeholder="0"
                                  value={row.effective.educationAdjustmentAmount || ''}
                                  onChange={e =>
                                    onUpdateOverride(row.student.id, {
                                      educationAdjustmentAmount: e.target.value === '' ? undefined : Number(e.target.value)
                                    })
                                  }
                                  className="w-28 px-2 py-1 text-[11px] font-mono tabular-nums text-center bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="text"
                                  placeholder="علت تعدیل آموزشی..."
                                  value={row.effective.educationAdjustmentReason}
                                  onChange={e => onUpdateOverride(row.student.id, { educationAdjustmentReason: e.target.value })}
                                  className="w-40 px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                                />
                              </td>
                              <td className="py-2.5 px-3 text-center">
                                <input
                                  type="number"
                                  placeholder="0"
                                  value={row.effective.manualAdjustmentAmount || ''}
                                  onChange={e =>
                                    onUpdateOverride(row.student.id, {
                                      manualAdjustmentAmount: e.target.value === '' ? undefined : Number(e.target.value)
                                    })
                                  }
                                  className="w-28 px-2 py-1 text-[11px] font-mono tabular-nums text-center bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <input
                                  type="text"
                                  placeholder="علت تعدیل دستی..."
                                  value={row.effective.manualAdjustmentReason}
                                  onChange={e => onUpdateOverride(row.student.id, { manualAdjustmentReason: e.target.value })}
                                  className="w-40 px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                                />
                              </td>
                            </>
                          )}

                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  onOpenDossier(row.student.id);
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition-colors cursor-pointer"
                                title="بازبینی و ویرایش کامل پرونده این طلبه"
                              >
                                <Edit3 size={14} />
                              </button>
                              {row.hasOverride && (
                                <button
                                  type="button"
                                  onClick={e => {
                                    e.stopPropagation();
                                    onResetStudentOverrides(row.student.id);
                                  }}
                                  className="p-1.5 rounded-lg text-amber-600 hover:text-amber-800 hover:bg-amber-50 transition-colors cursor-pointer"
                                  title="بازگردانی همه اعداد به مقدار واقعی سامانه"
                                >
                                  <RotateCcw size={13} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Step 1 Footer CTA to Proceed to Step 2 */}
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-600">
                نمایش <strong className="font-mono tabular-nums">{visibleRows.length}</strong> طلبه · برای ویرایش دقیق هر طلبه روی ردیف او کلیک کنید.
              </span>
              <button
                type="button"
                onClick={() => setCurrentStep('calculate')}
                className="px-5 py-2 rounded-xl bg-[#0F1D36] hover:bg-indigo-800 text-white text-xs font-black transition-colors flex items-center gap-2 cursor-pointer"
              >
                <span>ادامه به گام ۲: محاسبه مکانیزه و تفکیک حواله‌ها</span>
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
            transition={{ duration: 0.18 }}
            className="bg-white rounded-b-2xl border border-t-0 border-slate-200 overflow-hidden space-y-0"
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
                        'px-2.5 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap',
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
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet size={13} className="text-emerald-700" />
                  <span>اکسل حواله‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={onExportFullExcel}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download size={13} className="text-indigo-700" />
                  <span>اکسل تفصیلی کامل</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenUpperManagementPrint}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Printer size={13} />
                  <span>چاپ حواله‌ها</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenGeneralPrint}
                  className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Printer size={13} />
                  <span>چاپ جامع</span>
                </button>
              </div>
            </div>

            {/* Live Reconciliation Check */}
            <div
              className={cn(
                'px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 text-xs',
                totals.isBalanced
                  ? 'bg-emerald-50/70 border-emerald-100 text-emerald-900'
                  : 'bg-red-50 border-red-100 text-red-900'
              )}
            >
              <div className="flex items-center gap-2 font-black">
                {totals.isBalanced ? (
                  <CheckCircle2 size={16} className="text-emerald-700 shrink-0" />
                ) : (
                  <AlertTriangle size={16} className="text-red-700 shrink-0" />
                )}
                <span>
                  {totals.isBalanced
                    ? 'تراز و مغایرت‌گیری کامل است (اختلاف: ۰ تومان)'
                    : `هشدار مغایرت: اختلاف ${formatToman(totals.diff)} تومان`}
                </span>
              </div>
              <div className="font-mono tabular-nums text-[11px] flex flex-wrap items-center gap-2">
                <span>ناخالص: <strong>{formatToman(totals.gross)}</strong></span>
                <span>=</span>
                <span>خالص طلاب: <strong>{formatToman(totals.net)}</strong></span>
                <span>+</span>
                <span>جمع حواله‌های مقاصد: <strong>{formatToman(totals.transferSum)}</strong></span>
              </div>
            </div>

            {/* Destination Transfer Buckets Breakdown */}
            <div className="p-4 border-b border-slate-200">
              <h4 className="text-xs font-black text-slate-800 mb-2.5">
                تفکیک حواله‌های انتقالی (کسورات نوع ۲) به حساب‌های مقصد
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {totals.buckets.map(b => (
                  <div
                    key={b.bucketKey}
                    className={cn(
                      'rounded-xl border p-3 space-y-1',
                      b.amount > 0 ? 'bg-white border-indigo-200/80' : 'bg-slate-50/60 border-slate-100'
                    )}
                  >
                    <span className="text-[11px] font-bold text-slate-600 block truncate" title={b.title}>
                      {b.title}
                    </span>
                    <span
                      className={cn(
                        'text-sm font-black font-mono tabular-nums block',
                        b.amount > 0 ? 'text-indigo-800' : 'text-slate-300'
                      )}
                    >
                      {formatToman(b.amount)}
                    </span>
                    <span className="text-[10px] text-slate-400 block truncate" title={b.sheba || b.accountHolder || ''}>
                      {b.accountHolder || b.bankName || (b.amount > 0 ? 'حساب مقصد' : 'بدون حواله')}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Mechanized Calculation Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-bold">
                  <tr>
                    <th className="py-3 px-3">#</th>
                    <th className="py-3 px-3 sticky right-0 bg-slate-50 z-10">نام طلبه</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">پایه + مزایا</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap text-emerald-800">تشویقی مطالعه / مشاوره</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap text-red-700">کسورات غیرانتقالی (نوع ۱)</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap font-black text-slate-900">استحقاقی ناخالص</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap text-indigo-800">حواله رفاهی</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap text-indigo-800">حواله صندوق</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap text-indigo-800">پژوهش / آموزش / فرهنگی / سایر</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap font-black text-emerald-800">خالص واریزی به طلبه</th>
                    <th className="py-3 px-3 text-center whitespace-nowrap">فیش / ویرایش</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleRows.map((row, idx) => {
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

                    return (
                      <tr key={row.student.id} className="hover:bg-slate-50/90 transition-colors">
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400 text-[11px]">
                          {(idx + 1).toLocaleString('fa-IR')}
                        </td>
                        <td className="py-2.5 px-3 sticky right-0 bg-white/95 z-10 min-w-[160px]">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-slate-900">{formatStudentDisplayName(row.student)}</span>
                            {row.hasOverride && (
                              <span className="text-[9.5px] font-bold text-amber-700">· ویرایش مالی</span>
                            )}
                          </div>
                          <span className="text-[10.5px] text-slate-400 block">{row.student.grade || 'عمومی'}</span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-slate-700">
                          {formatToman(basePlusLiving)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-emerald-700 font-bold">
                          {bonuses > 0 ? `+${formatToman(bonuses)}` : '۰'}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-red-700 font-bold" title="غیبت، کسری مطالعه و جریمه موردی — غیرانتقالی">
                          {(c.type1DeductionsTotal || 0) > 0 ? `-${formatToman(c.type1DeductionsTotal || 0)}` : '۰'}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-slate-900">
                          {formatToman(c.grossEarnedTuition || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-indigo-700">
                          {(c.kitchenTransferAmount || 0) > 0 ? `-${formatToman(c.kitchenTransferAmount || 0)}` : '۰'}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-indigo-700">
                          {(c.qardFundTransferAmount || 0) > 0 ? `-${formatToman(c.qardFundTransferAmount || 0)}` : '۰'}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums text-indigo-700">
                          {otherBuckets > 0 ? `-${formatToman(otherBuckets)}` : '۰'}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono tabular-nums font-black text-emerald-800 text-[13px]">
                          {formatToman(c.netPayableTuition || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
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
                    );
                  })}
                </tbody>
              </table>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default TuitionRedesignWorkspace;
