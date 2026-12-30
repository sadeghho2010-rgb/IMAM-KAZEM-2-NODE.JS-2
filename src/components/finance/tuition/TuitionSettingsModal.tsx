import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  SlidersHorizontal,
  Clock,
  BookOpen,
  Award,
  Utensils,
  CreditCard,
  Building2,
  Home,
  Save,
  ShieldCheck
} from 'lucide-react';
import {
  FinanceClaimCategory,
  FinanceDestinationAccount,
  TuitionCalculationSettings
} from '../../../types';
import { cn } from '../../../lib/utils';

interface TuitionSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: TuitionCalculationSettings;
  setSettings: React.Dispatch<React.SetStateAction<TuitionCalculationSettings>>;
  destinationAccounts: FinanceDestinationAccount[];
  claimCategories: FinanceClaimCategory[];
  onSave: (e: React.FormEvent) => void;
}

export const TuitionSettingsModal: React.FC<TuitionSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  setSettings,
  destinationAccounts,
  claimCategories,
  onSave
}) => {
  const numInput = (val: number | undefined, onChange: (n: number) => void, placeholder = '0') => (
    <input
      type="number"
      min={0}
      placeholder={placeholder}
      value={val ?? ''}
      onChange={e => onChange(Math.max(0, Number(e.target.value || 0)))}
      className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
    />
  );

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
          />

          <motion.form
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 12 }}
            transition={{ duration: 0.2 }}
            onSubmit={onSave}
            className="relative z-10 w-full max-w-4xl max-h-[90vh] bg-slate-50 rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden font-vazir"
          >
            {/* Header */}
            <div className="bg-[#0F1D36] text-white px-6 py-4 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg bg-white/10 flex items-center justify-center">
                  <SlidersHorizontal size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-black">تنظیمات مستقل محاسبه شهریه و قوانین مالی</h3>
                  <p className="text-[11px] text-slate-300 mt-0.5 flex items-center gap-1.5">
                    <ShieldCheck size={12} className="text-emerald-300 shrink-0" />
                    <span>تغییرات این بخش هیچ اثری روی تنظیمات آموزش و حضور و غیاب ندارد.</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                aria-label="بستن"
              >
                <X size={16} />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* 1. Base Tuition & Living Allowances */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Home size={15} className="text-indigo-700" />
                  <h4 className="text-xs font-black text-slate-900">۱. شهریه پایه، تاهل، اولاد، تلبس و مسکن</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">پایه مجردین (تومان)</label>
                    {numInput(settings.singleBaseTuition ?? settings.baseSingleTuition, n =>
                      setSettings(prev => ({ ...prev, singleBaseTuition: n, baseSingleTuition: n }))
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">پایه متاهلین (تومان)</label>
                    {numInput(settings.marriedBaseTuition ?? settings.baseMarriedTuition, n =>
                      setSettings(prev => ({ ...prev, marriedBaseTuition: n, baseMarriedTuition: n }))
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">حق اولاد به ازای هر فرزند</label>
                    {numInput(settings.childAllowancePerChild ?? settings.childAllowance, n =>
                      setSettings(prev => ({ ...prev, childAllowance: n, childAllowancePerChild: n }))
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">حق تلبس (معمم بودن)</label>
                    {numInput(settings.turbanAllowance ?? settings.clericalHabitBonus, n =>
                      setSettings(prev => ({ ...prev, turbanAllowance: n, clericalHabitBonus: n }))
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">کمک‌هزینه مسکن اجاره‌ای</label>
                    {numInput(settings.housingAllowanceRented ?? settings.housingSubsidy, n =>
                      setSettings(prev => ({ ...prev, housingAllowanceRented: n, housingSubsidy: n }))
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">کمک‌هزینه خوابگاه</label>
                    {numInput(settings.housingAllowanceDorm, n =>
                      setSettings(prev => ({ ...prev, housingAllowanceDorm: n }))
                    )}
                  </div>
                  <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-4">
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.hasMarriageBonus)}
                        onChange={e => setSettings(prev => ({ ...prev, hasMarriageBonus: e.target.checked }))}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>افزایش تاهل ({settings.marriageBonusPercent ?? 25}٪)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.hasChildAllowance)}
                        onChange={e => setSettings(prev => ({ ...prev, hasChildAllowance: e.target.checked }))}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>حق اولاد</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.hasTurbanAllowance)}
                        onChange={e => setSettings(prev => ({ ...prev, hasTurbanAllowance: e.target.checked }))}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>تلبس</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(settings.hasHousingAllowance)}
                        onChange={e => setSettings(prev => ({ ...prev, hasHousingAllowance: e.target.checked }))}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>مسکن</span>
                    </label>
                  </div>
                </div>
              </section>

              {/* 2. Independent Attendance & Late Rule (HIGHLIGHTED) */}
              <section className="bg-white rounded-xl border border-amber-200/90 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-amber-100">
                  <div className="flex items-center gap-2">
                    <Clock size={15} className="text-red-700" />
                    <h4 className="text-xs font-black text-slate-900">۲. قانون مستقل غیبت و تاخیر در شهریه</h4>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.absenceDeductionEnabled)}
                      onChange={e => setSettings(prev => ({ ...prev, absenceDeductionEnabled: e.target.checked }))}
                      className="rounded border-slate-300 text-red-700"
                    />
                    <span>کسر غیبت فعال باشد</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">جریمه هر غیبت غیرموجه (تومان)</label>
                    {numInput(settings.absencePenaltyUnexcusedAmount ?? settings.absencePenaltyPerSession, n =>
                      setSettings(prev => ({ ...prev, absencePenaltyUnexcusedAmount: n, absencePenaltyPerSession: n }))
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">حالت محاسبه غیبت</label>
                    <select
                      value={settings.absenceDeductionMode || 'unexcused_only'}
                      onChange={e => setSettings(prev => ({ ...prev, absenceDeductionMode: e.target.value as any }))}
                      className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                    >
                      <option value="unexcused_only">فقط غیبت غیرموجه</option>
                      <option value="both_different">موجه و غیرموجه با نرخ متفاوت</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">جریمه غیبت موجه (در صورت فعال بودن)</label>
                    {numInput(settings.absencePenaltyExcusedAmount, n =>
                      setSettings(prev => ({ ...prev, absencePenaltyExcusedAmount: n }))
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <label className="inline-flex items-center gap-2 text-xs font-black text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.financeLateRuleEnabled ?? true}
                      onChange={e => setSettings(prev => ({ ...prev, financeLateRuleEnabled: e.target.checked }))}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>اعمال قانون مستقل آستانه تاخیر برای شهریه (تاخیرهای پایین‌تر از آستانه بی‌اثر خواهند بود)</span>
                  </label>

                  {(settings.financeLateRuleEnabled ?? true) && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-amber-50/50 rounded-lg p-3 border border-amber-100">
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">تاخیر بالای چند دقیقه موثر شود؟</label>
                        {numInput(settings.financeLateThresholdMinutes ?? 5, n =>
                          setSettings(prev => ({ ...prev, financeLateThresholdMinutes: n }))
                        )}
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-700 block mb-1">نحوه تبدیل تاخیر به غیبت</label>
                        <select
                          value={settings.financeLateRuleMode || 'direct_absence'}
                          onChange={e => setSettings(prev => ({ ...prev, financeLateRuleMode: e.target.value as any }))}
                          className="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                        >
                          <option value="direct_absence">هر تاخیر بالای آستانه = ۱ غیبت</option>
                          <option value="ratio">هر چند تاخیر = ۱ غیبت</option>
                        </select>
                      </div>
                      {(settings.financeLateRuleMode || 'direct_absence') === 'ratio' && (
                        <div>
                          <label className="text-[11px] font-bold text-slate-700 block mb-1">هر چند تاخیر = ۱ غیبت غیرموجه؟</label>
                          {numInput(settings.financeLateToAbsenceRatio ?? 3, n =>
                            setSettings(prev => ({ ...prev, financeLateToAbsenceRatio: Math.max(1, n) }))
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* 3. Study Bonus & Penalty */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <BookOpen size={15} className="text-indigo-700" />
                  <h4 className="text-xs font-black text-slate-900">۳. پاداش افزایش و جریمه کسری مطالعه</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.studyBonusEnabled)}
                      onChange={e => setSettings(prev => ({ ...prev, studyBonusEnabled: e.target.checked }))}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span>پاداش مطالعه مازاد فعال</span>
                  </label>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">مبنای پاداش</label>
                    <select
                      value={settings.studyBonusBase || 'mandatory'}
                      onChange={e => setSettings(prev => ({ ...prev, studyBonusBase: e.target.value as any }))}
                      className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="mandatory">موظفی دوره‌ها</option>
                      <option value="average">میانگین کل طلاب</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">آستانه شروع پاداش (دقیقه)</label>
                    {numInput(settings.studyBonusThresholdMinutes ?? 60, n =>
                      setSettings(prev => ({ ...prev, studyBonusThresholdMinutes: n }))
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">پاداش هر ساعت مازاد</label>
                    {numInput(settings.studyBonusRatePerHour ?? settings.studyBonusPerHour, n =>
                      setSettings(prev => ({ ...prev, studyBonusRatePerHour: n, studyBonusPerHour: n }))
                    )}
                  </div>
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.studyPenaltyEnabled)}
                      onChange={e => setSettings(prev => ({ ...prev, studyPenaltyEnabled: e.target.checked }))}
                      className="rounded border-slate-300 text-red-700"
                    />
                    <span>جریمه کسری مطالعه فعال</span>
                  </label>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">مبنای جریمه</label>
                    <select
                      value={settings.studyPenaltyBase || 'mandatory'}
                      onChange={e => setSettings(prev => ({ ...prev, studyPenaltyBase: e.target.value as any }))}
                      className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg"
                    >
                      <option value="mandatory">موظفی دوره‌ها</option>
                      <option value="average">میانگین کل طلاب</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">جریمه هر ساعت کسری مطالعه (تومان)</label>
                    {numInput(settings.studyPenaltyRatePerHour ?? settings.studyPenaltyPerHour, n =>
                      setSettings(prev => ({ ...prev, studyPenaltyRatePerHour: n, studyPenaltyPerHour: n }))
                    )}
                  </div>
                </div>
              </section>

              {/* 4. Counseling A/B/C/D & Meals */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                    <Award size={15} className="text-emerald-700" />
                    <h4 className="text-xs font-black text-slate-900">۴. نرخ ارزیابی اساتید مشاور</h4>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">هر نمره «الف» (تومان)</label>
                      {numInput(settings.counselingGradeABonus, n => setSettings(prev => ({ ...prev, counselingGradeABonus: n })))}
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">هر نمره «ب» (تومان)</label>
                      {numInput(settings.counselingGradeBBonus, n => setSettings(prev => ({ ...prev, counselingGradeBBonus: n })))}
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">هر نمره «ج» (تومان)</label>
                      {numInput(settings.counselingGradeCBonus, n => setSettings(prev => ({ ...prev, counselingGradeCBonus: n })))}
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">هر نمره «د» (تومان، قابل منفی)</label>
                      <input
                        type="number"
                        value={settings.counselingGradeDBonus ?? 0}
                        onChange={e => setSettings(prev => ({ ...prev, counselingGradeDBonus: Number(e.target.value || 0) }))}
                        className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                </section>

                <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                    <Utensils size={15} className="text-amber-700" />
                    <h4 className="text-xs font-black text-slate-900">۵. نرخ پیش‌فرض ناهار و شام</h4>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">هزینه هر ناهار (تومان)</label>
                      {numInput(settings.lunchCostPerDay ?? settings.dailyLunchCost, n =>
                        setSettings(prev => ({ ...prev, lunchCostPerDay: n, dailyLunchCost: n }))
                      )}
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">هزینه هر شام (تومان)</label>
                      {numInput(settings.dinnerCostPerDay ?? settings.dailyDinnerCost, n =>
                        setSettings(prev => ({ ...prev, dinnerCostPerDay: n, dailyDinnerCost: n }))
                      )}
                    </div>
                  </div>
                  <div className="pt-2 flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.deductActiveLoans !== false}
                        onChange={e => setSettings(prev => ({ ...prev, deductActiveLoans: e.target.checked }))}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>کسر اقساط وام فعال</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.deductFundContribution !== false}
                        onChange={e => setSettings(prev => ({ ...prev, deductFundContribution: e.target.checked }))}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>کسر قرض‌الحسنه داوطلبانه</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.deductClaims !== false}
                        onChange={e => setSettings(prev => ({ ...prev, deductClaims: e.target.checked }))}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>کسر بدهی‌های فعال</span>
                    </label>
                  </div>
                </section>
              </div>

              {/* 6. Explicit Destination Accounts Routing */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Building2 size={15} className="text-indigo-700" />
                  <h4 className="text-xs font-black text-slate-900">۶. نگاشت حساب‌های مقصد حواله (کسورات نوع ۲)</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(
                    [
                      { key: 'welfareAccountId', label: 'حساب مسئول رفاهی / آشپزخانه' },
                      { key: 'qardFundAccountId', label: 'حساب صندوق قرض‌الحسنه' },
                      { key: 'researchAccountId', label: 'حساب مسئول پژوهش' },
                      { key: 'educationAccountId', label: 'حساب مسئول آموزش' },
                      { key: 'culturalAccountId', label: 'حساب امور فرهنگی' }
                    ] as const
                  ).map(item => (
                    <div key={item.key}>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">{item.label}</label>
                      <select
                        value={(settings as any)[item.key] || ''}
                        onChange={e => setSettings(prev => ({ ...prev, [item.key]: e.target.value || undefined }))}
                        className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-indigo-500"
                      >
                        <option value="">تشخیص خودکار از بانک حساب‌ها</option>
                        {destinationAccounts.map(acc => (
                          <option key={acc.id} value={acc.id}>
                            {acc.title}{acc.accountHolder ? ` (${acc.accountHolder})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                {claimCategories.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <span className="text-[11px] font-bold text-slate-600 block">
                      گروه‌های بدهی مجاز برای کسر خودکار (خالی = همه گروه‌ها):
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {claimCategories.map(cat => {
                        const selected = (settings.enabledClaimCategoryIds || []).includes(cat.id);
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() =>
                              setSettings(prev => {
                                const cur = prev.enabledClaimCategoryIds || [];
                                const next = cur.includes(cat.id) ? cur.filter(id => id !== cat.id) : [...cur, cat.id];
                                return { ...prev, enabledClaimCategoryIds: next };
                              })
                            }
                            className={cn(
                              'px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer',
                              selected
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            )}
                          >
                            {cat.title}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </section>

              {/* 7. General Monthly Incentive */}
              <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <CreditCard size={15} className="text-emerald-700" />
                    <h4 className="text-xs font-black text-slate-900">۷. تشویقی عمومی ماهانه برای همه طلاب</h4>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(settings.enableGeneralIncentive)}
                      onChange={e => setSettings(prev => ({ ...prev, enableGeneralIncentive: e.target.checked }))}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span>فعال</span>
                  </label>
                </div>
                {settings.enableGeneralIncentive && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">عنوان تشویقی</label>
                      <input
                        type="text"
                        value={settings.generalIncentiveTitle || ''}
                        onChange={e => setSettings(prev => ({ ...prev, generalIncentiveTitle: e.target.value }))}
                        className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">نوع محاسبه</label>
                      <select
                        value={settings.generalIncentiveType || 'fixed'}
                        onChange={e => setSettings(prev => ({ ...prev, generalIncentiveType: e.target.value as any }))}
                        className="w-full px-3 py-2 text-xs font-bold bg-slate-50 border border-slate-200 rounded-lg"
                      >
                        <option value="fixed">مبلغ ثابت (تومان)</option>
                        <option value="percentage">درصد از شهریه پایه</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">
                        {settings.generalIncentiveType === 'percentage' ? 'درصد' : 'مبلغ (تومان)'}
                      </label>
                      {settings.generalIncentiveType === 'percentage'
                        ? numInput(settings.generalIncentivePercent, n => setSettings(prev => ({ ...prev, generalIncentivePercent: n })))
                        : numInput(settings.generalIncentiveAmount, n => setSettings(prev => ({ ...prev, generalIncentiveAmount: n })))}
                    </div>
                  </div>
                )}
              </section>
            </div>

            {/* Footer */}
            <div className="bg-white border-t border-slate-200 px-6 py-3.5 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#0F1D36] hover:bg-indigo-800 text-white text-xs font-black transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Save size={14} />
                <span>ذخیره تنظیمات مستقل مالی</span>
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
};

export default TuitionSettingsModal;
