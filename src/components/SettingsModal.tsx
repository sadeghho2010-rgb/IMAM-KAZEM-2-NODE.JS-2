import React, { useState, useEffect } from 'react';
import { 
  Settings, 
  X, 
  Palette, 
  Zap, 
  Moon, 
  Sun, 
  LayoutGrid, 
  Volume2, 
  VolumeX, 
  Sparkles, 
  Check, 
  ShieldCheck, 
  RotateCcw,
  Sliders,
  Monitor,
  Timer,
  Layers,
  BookOpen,
  RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import { useAuth } from '../context/AuthContext';
import AccountSecurityPinModal from './auth/AccountSecurityPinModal';
import MasterPinAdminSettings from './auth/MasterPinAdminSettings';

export interface AppPreferences {
  theme: 'default' | 'emerald' | 'dark' | 'amber' | 'violet';
  disableAnimations: boolean;
  compactMode: boolean;
  highContrast: boolean;
  soundEffects: boolean;
  smartMenuHover: boolean;
  titleGradientAnimation: boolean;
  counterAnimation: boolean;
  ambientOrbs: boolean;
  showHadithBanner: boolean;
  showQuickAccessPanel: boolean;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'default',
  disableAnimations: false,
  compactMode: false,
  highContrast: false,
  soundEffects: false,
  smartMenuHover: true,
  titleGradientAnimation: true,
  counterAnimation: true,
  ambientOrbs: true,
  showHadithBanner: true,
  showQuickAccessPanel: true
};

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPreferencesChange?: (prefs: AppPreferences) => void;
}

export default function SettingsModal({ isOpen, onClose, onPreferencesChange }: SettingsModalProps) {
  const { currentUser, isSuperAdmin } = useAuth();

  const [prefs, setPrefs] = useState<AppPreferences>(() => {
    try {
      const saved = localStorage.getItem('user_app_preferences');
      if (saved) {
        return { ...DEFAULT_PREFERENCES, ...JSON.parse(saved) };
      }
    } catch (e) {}
    return DEFAULT_PREFERENCES;
  });

  const [isSavedToastVisible, setIsSavedToastVisible] = useState(false);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [confirmForceReload, setConfirmForceReload] = useState(false);
  const [isSendingForceReload, setIsSendingForceReload] = useState(false);
  const [forceReloadMessage, setForceReloadMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const canTriggerForceReload = Boolean(
    currentUser &&
      (['super_admin', 'school_manager', 'education_manager', 'education_officer'].includes(currentUser.role) ||
        ['SADEGH', 'SHAH'].includes((currentUser.username || '').toUpperCase()))
  );

  // Apply preferences to DOM whenever changed
  useEffect(() => {
    try {
      localStorage.setItem('user_app_preferences', JSON.stringify(prefs));
      
      // Theme Application
      document.documentElement.setAttribute('data-theme', prefs.theme);
      if (prefs.theme === 'dark') {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }

      // Animation speed / Reduction
      if (prefs.disableAnimations) {
        document.documentElement.classList.add('disable-animations');
        document.body.classList.add('reduce-motion');
      } else {
        document.documentElement.classList.remove('disable-animations');
        document.body.classList.remove('reduce-motion');
      }

      // Compact view
      if (prefs.compactMode) {
        document.documentElement.classList.add('compact-mode');
      } else {
        document.documentElement.classList.remove('compact-mode');
      }

      if (onPreferencesChange) {
        onPreferencesChange(prefs);
      }

      window.dispatchEvent(new CustomEvent('app-preferences-updated', { detail: prefs }));
    } catch (e) {}
  }, [prefs]);

  const updatePreference = <K extends keyof AppPreferences>(key: K, value: AppPreferences[K]) => {
    setPrefs(prev => ({
      ...prev,
      [key]: value
    }));
    setIsSavedToastVisible(true);
    setTimeout(() => setIsSavedToastVisible(false), 2000);
  };

  const handleResetDefaults = () => {
    if (window.confirm('آیا از بازگردانی تنظیمات به حالت اولیه پیش‌فرض اطمینان دارید؟')) {
      setPrefs(DEFAULT_PREFERENCES);
    }
  };

  const handleTriggerForceReload = async () => {
    if (isSendingForceReload) return;
    setIsSendingForceReload(true);
    setForceReloadMessage(null);
    try {
      const token =
        localStorage.getItem('auth_token') ||
        sessionStorage.getItem('auth_token') ||
        localStorage.getItem('auth_access_token') ||
        sessionStorage.getItem('auth_access_token') ||
        localStorage.getItem('access_token') ||
        sessionStorage.getItem('access_token') ||
        localStorage.getItem('token') ||
        sessionStorage.getItem('token');

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch('/api/system/force-reload', {
        method: 'POST',
        headers,
        credentials: 'include',
      });
      const json = await res.json().catch((parseErr) => {
        console.warn('[ForceReload] Response parse notice:', parseErr);
        return {};
      });

      if (!res.ok || !json.success) {
        throw new Error(json?.message || `خطا در ارسال دستور بروزرسانی (${res.status})`);
      }

      setConfirmForceReload(false);
      setForceReloadMessage({
        type: 'success',
        text: 'دستور بروزرسانی ثبت شد؛ هر کاربر در ورود فعلی یا بعدی خود دقیقاً یک بار نسخه جدید را دریافت خواهد کرد.',
      });
    } catch (err: any) {
      console.error('[FORCE_RELOAD_TRIGGER_ERROR]', err);
      setForceReloadMessage({
        type: 'error',
        text: err?.message || 'خطا در برقراری ارتباط با سرور برای ارسال دستور بروزرسانی.',
      });
    } finally {
      setIsSendingForceReload(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 space-y-6 shadow-2xl border border-slate-100 my-8"
          dir="rtl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-black">
                <Settings size={22} />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">تنظیمات و شخصی‌سازی سامانه</h3>
                <p className="text-xs text-slate-500">انتخاب تم رنگی، بهینه‌سازی سرعت و تنظیم انیمیشن‌ها</p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100 transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          <div className="space-y-6 text-xs">
            {/* 1. Theme Selection */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                  <Palette size={16} className="text-indigo-600" />
                  <span>تم رنگی سامانه</span>
                </label>
                <span className="text-[11px] text-slate-400 font-medium">پوسته ظاهری دلخواه</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { id: 'default', label: 'نیلی کلاسیک (Indigo)', color: 'bg-indigo-600', border: 'border-indigo-200' },
                  { id: 'emerald', label: 'سبز زمردی (Emerald)', color: 'bg-emerald-600', border: 'border-emerald-200' },
                  { id: 'amber', label: 'کهربایی گرم (Amber)', color: 'bg-amber-600', border: 'border-amber-200' },
                  { id: 'violet', label: 'بنفش فاخر (Violet)', color: 'bg-violet-600', border: 'border-violet-200' },
                  { id: 'dark', label: 'حالت شب / تیره (Dark)', color: 'bg-slate-900', border: 'border-slate-700' }
                ].map(t => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => updatePreference('theme', t.id as any)}
                    className={cn(
                      "p-3 rounded-2xl border text-right transition-all flex items-center justify-between cursor-pointer group",
                      prefs.theme === t.id 
                        ? "border-indigo-600 bg-indigo-50/70 font-black shadow-xs ring-2 ring-indigo-600/20" 
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span className={cn("w-4 h-4 rounded-full shadow-xs shrink-0", t.color)} />
                      <span className="text-xs text-slate-800">{t.label}</span>
                    </div>
                    {prefs.theme === t.id && (
                      <Check size={14} className="text-indigo-600 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Performance & Animations Toggle */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-black text-slate-900">
                    <Zap size={16} className="text-amber-600" />
                    <span>بهینه‌سازی سرعت و غیرفعال‌سازی انیمیشن‌ها (حالت توربو)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed font-normal">
                    اگر مایلید سامانه بدون هیچ‌گونه تاخیر، موشن یا انیمیشن اجرا شود و سرعت باز شدن صفحات به حداکثر برسد، این گزینه را فعال کنید.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => updatePreference('disableAnimations', !prefs.disableAnimations)}
                  className={cn(
                    "w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 mt-1",
                    prefs.disableAnimations ? "bg-amber-600" : "bg-slate-300"
                  )}
                >
                  <span className={cn(
                    "w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-xs",
                    prefs.disableAnimations ? "right-1" : "right-6"
                  )} />
                </button>
              </div>

              {/* Compact layout toggle */}
              <div className="pt-3 border-t border-slate-200/80 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <LayoutGrid size={15} className="text-indigo-600" />
                    <span>حالت فشرده (Compact Mode)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-normal">
                    کاهش فواصل کارت‌ها و جداول جهت نمایش بیشترین اطلاعات ممکن در یک صفحه.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => updatePreference('compactMode', !prefs.compactMode)}
                  className={cn(
                    "w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 mt-1",
                    prefs.compactMode ? "bg-indigo-600" : "bg-slate-300"
                  )}
                >
                  <span className={cn(
                    "w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-xs",
                    prefs.compactMode ? "right-1" : "right-6"
                  )} />
                </button>
              </div>

              {/* Smart Menu Open Toggle */}
              <div className="pt-3 border-t border-slate-200/80 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Sparkles size={15} className="text-indigo-600" />
                    <span>باز شدن هوشمند منوها (Smart Menu Hover)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-normal">
                    باز شدن خودکار دسته‌بندی‌های منوی سایدبار هنگام قرار گرفتن نشانگر ماوس به مدت ۰.۲ ثانیه.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => updatePreference('smartMenuHover', !prefs.smartMenuHover)}
                  className={cn(
                    "w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 mt-1",
                    prefs.smartMenuHover ? "bg-indigo-600" : "bg-slate-300"
                  )}
                >
                  <span className={cn(
                    "w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-xs",
                    prefs.smartMenuHover ? "right-1" : "right-6"
                  )} />
                </button>
              </div>

              {/* Title Gradient Shift Animation Toggle */}
              <div className="pt-3 border-t border-slate-200/80 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Palette size={15} className="text-purple-600" />
                    <span>انیمیشن گردش طیف رنگ تیتر داشبورد</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-normal">
                    تغییر ملایم و نرم پالت رنگی تیتر بالایی داشبورد طی ۱ دقیقه.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => updatePreference('titleGradientAnimation', !prefs.titleGradientAnimation)}
                  className={cn(
                    "w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 mt-1",
                    prefs.titleGradientAnimation ? "bg-purple-600" : "bg-slate-300"
                  )}
                >
                  <span className={cn(
                    "w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-xs",
                    prefs.titleGradientAnimation ? "right-1" : "right-6"
                  )} />
                </button>
              </div>

              {/* Counter Numbers Live Animation Toggle */}
              <div className="pt-3 border-t border-slate-200/80 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Timer size={15} className="text-emerald-600" />
                    <span>انیمیشن شمارشگر زنده اعداد (شروع از صفر)</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-normal">
                    شمارش افزایشی و نرم آمارهای داشبورد و شاخص‌های دایره‌ای هنگام ورود به صفحه.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => updatePreference('counterAnimation', !prefs.counterAnimation)}
                  className={cn(
                    "w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 mt-1",
                    prefs.counterAnimation ? "bg-emerald-600" : "bg-slate-300"
                  )}
                >
                  <span className={cn(
                    "w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-xs",
                    prefs.counterAnimation ? "right-1" : "right-6"
                  )} />
                </button>
              </div>

              {/* Ambient Floating Orbs Toggle */}
              <div className="pt-3 border-t border-slate-200/80 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Layers size={15} className="text-teal-600" />
                    <span>هاله‌ها و ذرات نورانی متحرک پس‌زمینه</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-normal">
                    افکت‌های نوری ملایم شناور در پس‌زمینه داشبورد جهت زیبایی بصری بیشتر.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => updatePreference('ambientOrbs', !prefs.ambientOrbs)}
                  className={cn(
                    "w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 mt-1",
                    prefs.ambientOrbs ? "bg-teal-600" : "bg-slate-300"
                  )}
                >
                  <span className={cn(
                    "w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-xs",
                    prefs.ambientOrbs ? "right-1" : "right-6"
                  )} />
                </button>
              </div>

              {/* Hadith & Bismillah Banner Toggle */}
              <div className="pt-3 border-t border-slate-200/80 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <BookOpen size={15} className="text-amber-600" />
                    <span>نمایش کتیبه بسم‌الله و روایت طلب علم در بالای داشبورد</span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-normal">
                    نمایش خوشنویسی بسم‌الله الرحمن الرحیم و احادیث اهل‌بیت (ع) در فضیلت دانش‌آموزی در صدر صفحه اصلی.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => updatePreference('showHadithBanner', !prefs.showHadithBanner)}
                  className={cn(
                    "w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 mt-1",
                    prefs.showHadithBanner ? "bg-amber-600" : "bg-slate-300"
                  )}
                >
                  <span className={cn(
                    "w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-xs",
                    prefs.showHadithBanner ? "right-1" : "right-6"
                  )} />
                </button>
              </div>

              {/* Quick Access Panel Toggle for Officials (Level 1 & Level 2) */}
              {((currentUser?.level && currentUser.level <= 2) || currentUser?.role === 'super_admin') && (
                <div className="pt-3 border-t border-slate-200/80 flex items-start justify-between gap-4 bg-amber-50/50 p-3 rounded-2xl border border-amber-200/60">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-black text-slate-900">
                      <Zap size={16} className="text-amber-600" />
                      <span>فعال‌سازی پنل دسترسی‌های سریع و کارت‌های میانبر (مخصوص مسئولین سطح ۱ و ۲)</span>
                    </div>
                    <p className="text-[11px] text-slate-600 font-medium leading-relaxed">
                      در صورت «فعال» بودن، بنر و کارت‌های دسترسی سریع در بالای صفحه نمایش داده می‌شوند. در صورت «غیرفعال» شدن، کلاً این پنل از سایت حذف گردیده و مثل حالتی می‌شود که وجود نداشته است.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => updatePreference('showQuickAccessPanel', prefs.showQuickAccessPanel === false)}
                    className={cn(
                      "w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 mt-1",
                      prefs.showQuickAccessPanel !== false ? "bg-amber-600" : "bg-slate-300"
                    )}
                  >
                    <span className={cn(
                      "w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-xs",
                      prefs.showQuickAccessPanel !== false ? "right-1" : "right-6"
                    )} />
                  </button>
                </div>
              )}

              {/* Account Security Level PIN Banner */}
              <div className="pt-3 border-t border-slate-200/80 bg-indigo-50/70 p-3.5 rounded-2xl border border-indigo-100 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 font-black text-indigo-950 text-xs">
                    <ShieldCheck size={16} className="text-indigo-600" />
                    <span>افزایش سطح امنیتی حساب (تنظیم پین ۴ رقمی)</span>
                  </div>
                  <p className="text-[11px] text-indigo-800/80 font-medium">
                    {currentUser?.securityPinEnabled 
                      ? `سطح امنیتی فعال است (قفل خودکار: هر ${currentUser?.pinChallengeInterval || 5} دقیقه)`
                      : 'الزامی کردن ورود پین ۴ رقمی برای ورود به سیستم و عدم فعالیت.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsPinModalOpen(true)}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition-all shrink-0 cursor-pointer shadow-2xs"
                >
                  {currentUser?.securityPinEnabled ? 'ویرایش / خاموش کردن پین' : 'افزایش سطح امنیتی'}
                </button>
              </div>

              {/* Super Admin 8-Digit Master Security PIN Management */}
              {(isSuperAdmin || currentUser?.role === 'super_admin' || (currentUser?.username || '').toUpperCase() === 'SADEGH') && (
                <MasterPinAdminSettings />
              )}

              {/* Manual One-Time Force Reload Section (Super Admin, School Manager, Education Manager) */}
              {canTriggerForceReload && (
                <div className="pt-3 border-t border-slate-200/80 bg-rose-50/70 p-3.5 rounded-2xl border border-rose-200 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 font-black text-rose-950 text-xs">
                        <RefreshCw size={16} className="text-rose-600" />
                        <span>بروزرسانی دستی نسخه کاربران</span>
                      </div>
                      <p className="text-[11px] text-rose-900/80 font-medium leading-relaxed">
                        پس از استقرار نسخه جدید روی سرور، با این دکمه کش مرورگر کاربران فقط یک بار پاک شده و بدون خروج از حساب کاربری نسخه جدید را دریافت می‌کنند.
                      </p>
                    </div>

                    {!confirmForceReload && (
                      <button
                        type="button"
                        onClick={() => {
                          setForceReloadMessage(null);
                          setConfirmForceReload(true);
                        }}
                        className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black transition-all shrink-0 cursor-pointer shadow-2xs whitespace-nowrap"
                      >
                        اعمال نسخه جدید برای همه کاربران (هارد رفرش تکباره)
                      </button>
                    )}
                  </div>

                  {confirmForceReload && (
                    <div className="p-3 bg-white border border-rose-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-800">
                        آیا از ارسال دستور هارد رفرش تکباره برای همه کاربران اطمینان دارید؟
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isSendingForceReload}
                          onClick={() => setConfirmForceReload(false)}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          انصراف
                        </button>
                        <button
                          type="button"
                          disabled={isSendingForceReload}
                          onClick={handleTriggerForceReload}
                          className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          {isSendingForceReload && <RefreshCw size={12} className="animate-spin" />}
                          <span>تایید و ارسال دستور</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {forceReloadMessage && (
                    <div
                      className={cn(
                        'p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2',
                        forceReloadMessage.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-100 border-rose-300 text-rose-800'
                      )}
                    >
                      {forceReloadMessage.type === 'success' && <Check size={15} className="text-emerald-600 shrink-0" />}
                      <span>{forceReloadMessage.text}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Account Security PIN Modal */}
            <AccountSecurityPinModal
              isOpen={isPinModalOpen}
              onClose={() => setIsPinModalOpen(false)}
            />

            {/* Status Feedback Toast */}
            {isSavedToastVisible && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-center font-bold text-xs animate-in fade-in flex items-center justify-center gap-1.5">
                <Check size={14} className="text-emerald-600" />
                <span>تنظیمات با موفقیت اعمال و ذخیره شد.</span>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="text-[11px] text-slate-500 hover:text-slate-800 font-bold flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={13} />
              <span>بازنشانی به پیش‌فرض</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
            >
              بستن و ذخیره
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
