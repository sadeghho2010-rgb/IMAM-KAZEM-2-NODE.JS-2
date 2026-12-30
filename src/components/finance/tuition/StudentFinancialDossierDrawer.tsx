import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  RotateCcw,
  ShieldCheck,
  BookOpen,
  Clock,
  Award,
  Home,
  Utensils,
  CreditCard,
  SlidersHorizontal
} from 'lucide-react';
import { FinanceStudentOverride, TuitionCalculationSettings } from '../../../types';
import { TuitionRowComputed, TuitionStudyPeriodInfo, formatMinutesAsHours, formatToman } from '../../../lib/tuitionEngine';
import { cn, formatStudentDisplayName } from '../../../lib/utils';

interface StudentFinancialDossierDrawerProps {
  row: TuitionRowComputed | null;
  studyPeriods: TuitionStudyPeriodInfo[];
  settings: TuitionCalculationSettings;
  onClose: () => void;
  onUpdateOverride: (studentId: string, patch: Partial<FinanceStudentOverride>) => void;
  onResetAllOverrides: (studentId: string) => void;
  onOpenDebtModal: (studentId: string) => void;
}

const LIVING_OPTIONS: Array<'پدری' | 'خوابگاه' | 'اجاره ای' | 'شخصی' | 'سایر'> = [
  'پدری',
  'خوابگاه',
  'اجاره ای',
  'شخصی',
  'سایر'
];

export const StudentFinancialDossierDrawer: React.FC<StudentFinancialDossierDrawerProps> = ({
  row,
  studyPeriods,
  settings,
  onClose,
  onUpdateOverride,
  onResetAllOverrides,
  onOpenDebtModal
}) => {
  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [row, onClose]);

  const ov = row?.override || {};
  const lateThreshold = settings.financeLateRuleEnabled === false ? null : Number(settings.financeLateThresholdMinutes ?? 5);

  const renderFieldHeader = (
    label: string,
    sourceLabel: string,
    isOverridden: boolean,
    onReset: () => void
  ) => (
    <div className="flex items-center justify-between gap-2 mb-1">
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="text-[11px] font-bold text-slate-700 truncate">{label}</span>
        {isOverridden && (
          <span className="text-[10px] font-bold text-amber-700 shrink-0">ویرایش‌شده</span>
        )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-[10px] text-slate-400 font-mono tabular-nums">
          اصلی: {sourceLabel}
        </span>
        {isOverridden && (
          <button
            type="button"
            onClick={onReset}
            className="text-amber-700 hover:text-amber-900 p-0.5 rounded hover:bg-amber-50 transition-colors cursor-pointer"
            title="بازگردانی به عدد اصلی سامانه"
            aria-label={`بازگردانی ${label}`}
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <AnimatePresence>
      {row && (
        <div className="fixed inset-0 z-50 flex justify-end" dir="rtl">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]"
          />

          {/* Slide-over Panel (left side in RTL) */}
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            className="relative z-10 w-full max-w-2xl bg-slate-50 h-full shadow-2xl border-r border-slate-200 flex flex-col font-vazir"
          >
            {/* Dark Executive Header */}
            <div className="bg-[#0F1D36] text-white px-6 py-4 flex items-start justify-between gap-4 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-[11px] text-slate-300">
                  <span>پرونده مالی دوره</span>
                  <span aria-hidden="true">·</span>
                  <span>{row.student.grade || 'بدون پایه'}</span>
                  {row.student.nationalId && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{row.student.nationalId}</span>
                    </>
                  )}
                </div>
                <h3 className="text-lg font-black text-white truncate">
                  {formatStudentDisplayName(row.student)}
                </h3>
                <div className="flex items-center gap-2 text-[11px] text-emerald-300 pt-0.5">
                  <ShieldCheck size={13} className="shrink-0" />
                  <span>ویرایش‌های این صفحه صرفاً برای محاسبه شهریه است و روی داده‌های آموزش اثری ندارد.</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {row.hasOverride && (
                  <button
                    type="button"
                    onClick={() => onResetAllOverrides(row.student.id)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-100 text-[11px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw size={12} />
                    <span>بازگردانی همه</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 w-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="بستن"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* 1. وضعیت فردی و مسکن */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Home size={15} className="text-indigo-700" />
                  <h4 className="text-xs font-black text-slate-900">وضعیت فردی، تلبس و مسکن</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    {renderFieldHeader(
                      'وضعیت تاهل',
                      row.source.isMarried ? 'متاهل' : 'مجرد',
                      ov.overrideIsMarried !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideIsMarried: undefined })
                    )}
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      {[
                        { val: false, label: 'مجرد' },
                        { val: true, label: 'متاهل' }
                      ].map(opt => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => onUpdateOverride(row.student.id, { overrideIsMarried: opt.val })}
                          className={cn(
                            'py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer',
                            row.effective.isMarried === opt.val
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-500 hover:text-slate-800'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    {renderFieldHeader(
                      'وضعیت تلبس (معمم)',
                      row.source.isRobed ? 'معمم' : 'غیرمعمم',
                      ov.overrideIsRobed !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideIsRobed: undefined })
                    )}
                    <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                      {[
                        { val: false, label: 'غیرمعمم' },
                        { val: true, label: 'معمم' }
                      ].map(opt => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => onUpdateOverride(row.student.id, { overrideIsRobed: opt.val })}
                          className={cn(
                            'py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer',
                            row.effective.isRobed === opt.val
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-500 hover:text-slate-800'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    {renderFieldHeader(
                      'تعداد فرزندان',
                      row.source.childrenCount.toLocaleString('fa-IR'),
                      ov.overrideChildrenCount !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideChildrenCount: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      value={row.effective.childrenCount}
                      onChange={e => onUpdateOverride(row.student.id, { overrideChildrenCount: Math.max(0, Number(e.target.value || 0)) })}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  <div>
                    {renderFieldHeader(
                      'وضعیت مسکن',
                      row.source.livingStatus,
                      ov.overrideLivingStatus !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideLivingStatus: undefined })
                    )}
                    <select
                      value={row.effective.livingStatus}
                      onChange={e => onUpdateOverride(row.student.id, { overrideLivingStatus: e.target.value as any })}
                      className="w-full px-3 py-1.5 text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500 cursor-pointer"
                    >
                      {LIVING_OPTIONS.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* 2. مطالعه و مباحثه (تفکیک دوره‌ها + مجموع) */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <BookOpen size={15} className="text-indigo-700" />
                    <h4 className="text-xs font-black text-slate-900">میزان مطالعه در دوره‌های بازه</h4>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    جمع موظفی: {formatMinutesAsHours(row.breakdown.studyRequiredMinutes || 0)}
                  </span>
                </div>

                {studyPeriods.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {studyPeriods.map(p => (
                      <div key={p.id} className="rounded-lg bg-slate-50 px-2.5 py-2 border border-slate-100">
                        <span className="text-[10px] font-bold text-slate-500 block truncate" title={p.title}>{p.title}</span>
                        <span className="text-xs font-black font-mono tabular-nums text-slate-900 block mt-0.5">
                          {formatMinutesAsHours(row.source.studyByPeriodMinutes[p.id] || 0)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    {renderFieldHeader(
                      'جمع مطالعه (دقیقه)',
                      `${row.source.studyMinutes}`,
                      ov.overrideStudyMinutes !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideStudyMinutes: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      value={row.effective.studyMinutes}
                      onChange={e => onUpdateOverride(row.student.id, { overrideStudyMinutes: Math.max(0, Number(e.target.value || 0)) })}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    {renderFieldHeader(
                      'تشویقی مطالعه (تومان)',
                      'خودکار',
                      ov.overrideStudyBonus !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideStudyBonus: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      placeholder={String(row.breakdown.studyBonusAmount || 0)}
                      value={ov.overrideStudyBonus ?? ''}
                      onChange={e =>
                        onUpdateOverride(row.student.id, {
                          overrideStudyBonus: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value))
                        })
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    {renderFieldHeader(
                      'جریمه کسری مطالعه',
                      'خودکار',
                      ov.overrideStudyPenalty !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideStudyPenalty: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      placeholder={String(row.breakdown.studyPenaltyAmount || 0)}
                      value={ov.overrideStudyPenalty ?? ''}
                      onChange={e =>
                        onUpdateOverride(row.student.id, {
                          overrideStudyPenalty: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value))
                        })
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-red-500"
                    />
                  </div>
                </div>
              </section>

              {/* 3. حضور، غیبت و قانون مستقل تاخیر */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Clock size={15} className="text-red-700" />
                    <h4 className="text-xs font-black text-slate-900">حضور، غیبت و تاخیر موثر در شهریه</h4>
                  </div>
                  <span className="text-[10.5px] font-bold text-slate-500">
                    {lateThreshold !== null ? `آستانه تاخیر مالی: بالای ${lateThreshold.toLocaleString('fa-IR')} دقیقه` : 'مطابق قانون آموزش'}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-[11px] text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
                  <span>کل تاخیر ثبت‌شده: <strong className="font-mono tabular-nums text-slate-900">{row.source.rawLateCount.toLocaleString('fa-IR')}</strong> مورد ({row.source.lateMinutesTotal.toLocaleString('fa-IR')} د)</span>
                  <span aria-hidden="true">·</span>
                  <span>موثر بالای آستانه: <strong className="font-mono tabular-nums text-red-700">{row.source.qualifyingLateCount.toLocaleString('fa-IR')}</strong></span>
                  <span aria-hidden="true">·</span>
                  <span>بی‌اثر: <strong className="font-mono tabular-nums text-slate-700">{row.source.ignoredLateCount.toLocaleString('fa-IR')}</strong></span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    {renderFieldHeader(
                      'غیبت غیرموجه موثر',
                      String(row.source.unexcusedAbsences),
                      ov.overrideUnexcusedAbsences !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideUnexcusedAbsences: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      value={row.effective.unexcusedAbsences}
                      onChange={e => onUpdateOverride(row.student.id, { overrideUnexcusedAbsences: Math.max(0, Number(e.target.value || 0)) })}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <div>
                    {renderFieldHeader(
                      'غیبت موجه',
                      String(row.source.excusedAbsences),
                      ov.overrideExcusedAbsences !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideExcusedAbsences: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      value={row.effective.excusedAbsences}
                      onChange={e => onUpdateOverride(row.student.id, { overrideExcusedAbsences: Math.max(0, Number(e.target.value || 0)) })}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    {renderFieldHeader(
                      'تاخیر تبدیل به غیبت',
                      String(row.source.lateConvertedAbsences),
                      ov.overrideEffectiveLateAbsences !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideEffectiveLateAbsences: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      value={row.effective.lateConvertedAbsences}
                      onChange={e => onUpdateOverride(row.student.id, { overrideEffectiveLateAbsences: Math.max(0, Number(e.target.value || 0)) })}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={Boolean(ov.ignoreAbsencePenalty)}
                    onChange={e => onUpdateOverride(row.student.id, { ignoreAbsencePenalty: e.target.checked || undefined })}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>معافیت کامل از جریمه غیبت در این دوره</span>
                </label>
              </section>

              {/* 4. ارزیابی اساتید مشاور (الف/ب/ج/د) */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Award size={15} className="text-emerald-700" />
                    <h4 className="text-xs font-black text-slate-900">تعداد نمرات ارزیابی اساتید مشاور</h4>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums font-bold text-emerald-700">
                    +{formatToman(row.breakdown.counselingBonusAmount || 0)} تومان
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(
                    [
                      { key: 'overrideCounselingA', label: 'تعداد الف', src: row.source.counselingA, val: row.effective.counselingA },
                      { key: 'overrideCounselingB', label: 'تعداد ب', src: row.source.counselingB, val: row.effective.counselingB },
                      { key: 'overrideCounselingC', label: 'تعداد ج', src: row.source.counselingC, val: row.effective.counselingC },
                      { key: 'overrideCounselingD', label: 'تعداد د', src: row.source.counselingD, val: row.effective.counselingD }
                    ] as const
                  ).map(item => (
                    <div key={item.key}>
                      {renderFieldHeader(
                        item.label,
                        String(item.src),
                        ov[item.key] !== undefined,
                        () => onUpdateOverride(row.student.id, { [item.key]: undefined })
                      )}
                      <input
                        type="number"
                        min={0}
                        value={item.val}
                        onChange={e =>
                          onUpdateOverride(row.student.id, { [item.key]: Math.max(0, Number(e.target.value || 0)) })
                        }
                        className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-emerald-500 text-center"
                      />
                    </div>
                  ))}
                </div>
              </section>

              {/* 5. رفاهی (ناهار و شام) */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <Utensils size={15} className="text-amber-700" />
                    <h4 className="text-xs font-black text-slate-900">رفاهی (ناهار و شام) · حواله به مسئول رفاهی</h4>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums font-bold text-amber-800">
                    -{formatToman(row.effective.kitchenAmount)} تومان
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    {renderFieldHeader(
                      'تعداد ناهار',
                      String(row.source.lunchCount),
                      ov.overrideLunchCount !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideLunchCount: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      value={row.effective.lunchCount}
                      onChange={e => onUpdateOverride(row.student.id, { overrideLunchCount: Math.max(0, Number(e.target.value || 0)) })}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div>
                    {renderFieldHeader(
                      'تعداد شام',
                      String(row.source.dinnerCount),
                      ov.overrideDinnerCount !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideDinnerCount: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      value={row.effective.dinnerCount}
                      onChange={e => onUpdateOverride(row.student.id, { overrideDinnerCount: Math.max(0, Number(e.target.value || 0)) })}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </section>

              {/* 6. بدهی، وام و قرض‌الحسنه داوطلبانه */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <CreditCard size={15} className="text-indigo-700" />
                    <h4 className="text-xs font-black text-slate-900">بدهی‌ها، اقساط وام و قرض‌الحسنه داوطلبانه</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDebtModal(row.student.id)}
                    className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                  >
                    مدیریت بدهی‌های طلبه
                  </button>
                </div>

                {/* Summary of debts */}
                <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                  <div>
                    <span className="text-[10px] text-slate-500 block">کل بدهی فعلی</span>
                    <span className="text-xs font-black font-mono tabular-nums text-slate-900">
                      {formatToman(row.source.totalDebtRemaining)}
                    </span>
                  </div>
                  <div className="border-r border-slate-200">
                    <span className="text-[10px] text-slate-500 block">کسر این دوره</span>
                    <span className="text-xs font-black font-mono tabular-nums text-red-700">
                      {formatToman(row.effective.debtDeduction)}
                    </span>
                  </div>
                  <div className="border-r border-slate-200">
                    <span className="text-[10px] text-slate-500 block">مانده پس از کسر</span>
                    <span className="text-xs font-black font-mono tabular-nums text-slate-700">
                      {formatToman(row.effective.debtRemainingAfter)}
                    </span>
                  </div>
                </div>

                {row.debts.length > 0 && (
                  <div className="divide-y divide-slate-100 text-[11px]">
                    {row.debts.map(d => (
                      <div key={d.claimId} className="py-1.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800">{d.title}</span>
                          <span className="text-slate-400 mr-1.5">← {d.destinationTitle}</span>
                        </div>
                        <span className="font-mono tabular-nums font-bold text-slate-700 shrink-0">
                          {formatToman(d.appliedThisCycle)} تومان
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div>
                    {renderFieldHeader(
                      'کسر بدهی این دوره',
                      formatToman(row.source.debtMonthlyScheduled),
                      ov.overrideDebtDeduction !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideDebtDeduction: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      max={row.source.totalDebtRemaining}
                      value={row.effective.debtDeduction}
                      onChange={e => onUpdateOverride(row.student.id, { overrideDebtDeduction: Math.max(0, Number(e.target.value || 0)) })}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    {renderFieldHeader(
                      'قسط وام فعال',
                      formatToman(row.source.loanMonthlyScheduled),
                      ov.overrideLoanInstallment !== undefined,
                      () => onUpdateOverride(row.student.id, { overrideLoanInstallment: undefined })
                    )}
                    <input
                      type="number"
                      min={0}
                      value={row.effective.loanInstallment}
                      onChange={e => onUpdateOverride(row.student.id, { overrideLoanInstallment: Math.max(0, Number(e.target.value || 0)) })}
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    {renderFieldHeader(
                      'مبلغ قرض‌الحسنه داوطلبانه',
                      formatToman(row.source.fundContributionMonthly),
                      ov.overrideFundContribution !== undefined || ov.overrideHasVoluntaryFund !== undefined,
                      () =>
                        onUpdateOverride(row.student.id, {
                          overrideFundContribution: undefined,
                          overrideHasVoluntaryFund: undefined
                        })
                    )}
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
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-50 focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={row.effective.hasVoluntaryFund}
                    onChange={e => onUpdateOverride(row.student.id, { overrideHasVoluntaryFund: e.target.checked })}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>درخواست داوطلبانه کسر ماهانه به نفع صندوق قرض‌الحسنه مجموعه</span>
                </label>
              </section>

              {/* 7. تعدیلات آموزش و دستی */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <SlidersHorizontal size={15} className="text-slate-700" />
                  <h4 className="text-xs font-black text-slate-900">تعدیلات مسئول آموزش و اصلاح دستی مالی</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 block mb-1">
                      تعدیل مسئول آموزش (+ تشویقی / - کسری)
                    </label>
                    <input
                      type="number"
                      value={row.effective.educationAdjustmentAmount || ''}
                      placeholder="0"
                      onChange={e =>
                        onUpdateOverride(row.student.id, {
                          educationAdjustmentAmount: e.target.value === '' ? undefined : Number(e.target.value)
                        })
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                    <input
                      type="text"
                      placeholder="شرح تعدیل آموزشی..."
                      value={row.effective.educationAdjustmentReason}
                      onChange={e => onUpdateOverride(row.student.id, { educationAdjustmentReason: e.target.value })}
                      className="w-full mt-1.5 px-3 py-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 block mb-1">
                      تعدیل دستی مالی (+ پاداش / - جریمه)
                    </label>
                    <input
                      type="number"
                      value={row.effective.manualAdjustmentAmount || ''}
                      placeholder="0"
                      onChange={e =>
                        onUpdateOverride(row.student.id, {
                          manualAdjustmentAmount: e.target.value === '' ? undefined : Number(e.target.value)
                        })
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                    <input
                      type="text"
                      placeholder="علت پاداش یا جریمه دستی..."
                      value={row.effective.manualAdjustmentReason}
                      onChange={e => onUpdateOverride(row.student.id, { manualAdjustmentReason: e.target.value })}
                      className="w-full mt-1.5 px-3 py-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              </section>
            </div>

            {/* Sticky Live Receipt Summary Footer */}
            <div className="bg-white border-t border-slate-200 px-6 py-4 shrink-0 space-y-2.5">
              <div className="grid grid-cols-4 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-400 block">پایه + مزایا</span>
                  <span className="font-mono tabular-nums font-bold text-emerald-700">
                    +{formatToman((row.breakdown.baseAmount || 0) + (row.breakdown.totalAdditions || 0))}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">کسورات نوع ۱</span>
                  <span className="font-mono tabular-nums font-bold text-red-700">
                    -{formatToman(row.breakdown.type1DeductionsTotal || 0)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">استحقاقی ناخالص</span>
                  <span className="font-mono tabular-nums font-black text-slate-900">
                    {formatToman(row.breakdown.grossEarnedTuition || 0)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">حواله‌های نوع ۲</span>
                  <span className="font-mono tabular-nums font-bold text-indigo-700">
                    -{formatToman(row.breakdown.type2DeductionsTotal || 0)}
                  </span>
                </div>
              </div>

              {(row.breakdown.transferBuckets || []).length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-slate-500 pt-1 border-t border-slate-100">
                  <span className="font-bold text-slate-600">مقصد حواله‌ها:</span>
                  {(row.breakdown.transferBuckets || []).map(b => (
                    <span key={b.bucketKey} className="font-mono tabular-nums">
                      <span className="font-vazir">{b.title}:</span> {formatToman(b.amount)}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 block">خالص قابل واریز به حساب طلبه</span>
                  <span className="text-lg font-black font-mono tabular-nums text-[#0F1D36]">
                    {formatToman(row.breakdown.netPayableTuition || 0)}
                    <span className="text-xs font-vazir font-bold text-slate-500 mr-1">تومان</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2.5 rounded-xl bg-[#0F1D36] hover:bg-indigo-800 text-white text-xs font-black transition-colors cursor-pointer"
                >
                  تایید و بستن پرونده
                </button>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};

export default StudentFinancialDossierDrawer;
