import React, { useState, useEffect } from 'react';
import { ShieldCheck, Lock, AlertTriangle } from 'lucide-react';
import { useMasterPin, MasterPinPurpose } from '../../context/MasterPinContext';

interface MasterPinSectionGateProps {
  purpose: MasterPinPurpose;
  sectionTitle: string;
  description?: string;
  children: React.ReactNode;
}

/**
 * Locks a sensitive tab (Teachers Bank, Finance sections) until the user enters
 * the valid 8-digit Master Security PIN, verified 100% server-side.
 * Unlocks only for the current mount/visit to that tab.
 */
export default function MasterPinSectionGate({
  purpose,
  sectionTitle,
  description,
  children,
}: MasterPinSectionGateProps) {
  const { requestMasterPin, configured, invalidFormat, loading } = useMasterPin();
  const [unlocked, setUnlocked] = useState(false);

  // Reset lock when switching to a different protected purpose
  useEffect(() => {
    setUnlocked(false);
  }, [purpose]);

  const handleUnlock = async () => {
    const ok = await requestMasterPin(
      purpose,
      `ورود به ${sectionTitle}`,
      description || `برای مشاهده و ورود به بخش «${sectionTitle}»، وارد کردن پین کد امنیتی ۸ رقمی الزامی است.`
    );
    if (ok) {
      setUnlocked(true);
    }
  };

  if (unlocked) {
    return <>{children}</>;
  }

  return (
    <div
      className="min-h-[55vh] flex items-center justify-center p-4 sm:p-8 font-vazir"
      dir="rtl"
    >
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-lg p-6 sm:p-8 text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 mx-auto flex items-center justify-center shadow-xs">
          <Lock size={30} />
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg font-black text-slate-900">
            بخش محافظت‌شده: {sectionTitle}
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">
            {description ||
              `دسترسی به «${sectionTitle}» نیازمند وارد کردن پین کد امنیتی ۸ رقمی است. بررسی صحت پین کد ۱۰۰٪ در سمت سرور انجام می‌شود.`}
          </p>
        </div>

        {!loading && !configured && (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2 text-right leading-relaxed">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-rose-600" />
            <span>
              {invalidFormat
                ? 'فرمت متغیر محیطی MASTER_SECURITY_PIN روی سرور نامعتبر است (باید دقیقاً ۸ رقم عددی باشد).'
                : 'متغیر محیطی MASTER_SECURITY_PIN هنوز روی سرور تعریف نشده است. پس از افزودن آن و راه‌اندازی مجدد سرور، این بخش باز خواهد شد.'}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={handleUnlock}
          className="w-full py-3 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-black shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
        >
          <ShieldCheck size={18} className="text-amber-300" />
          <span>وارد کردن پین کد امنیتی ۸ رقمی</span>
        </button>

        <p className="text-[11px] text-slate-400">
          در صورت ۳ بار ورود اشتباه، حساب کاربری خارج و هشدار در «لاگ‌ها و هشدارها» ثبت می‌شود.
        </p>
      </div>
    </div>
  );
}
