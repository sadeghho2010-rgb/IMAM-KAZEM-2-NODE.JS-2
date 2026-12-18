import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  Lock,
  Loader2,
  AlertCircle,
  LogOut,
  X,
  Eye,
  EyeOff,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export interface MasterPinModalProps {
  isOpen: boolean;
  title: string;
  description?: string;
  blocking?: boolean;
  isRecurring?: boolean;
  error?: string | null;
  attemptsRemaining?: number | null;
  isSubmitting?: boolean;
  onSubmit: (pin: string) => Promise<void> | void;
  onCancel?: () => void;
  onLogout?: () => void;
}

function normalizeDigitsLocal(raw: string): string {
  return String(raw || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '')
    .slice(0, 8);
}

export default function MasterPinModal({
  isOpen,
  title,
  description,
  blocking = false,
  isRecurring = false,
  error = null,
  attemptsRemaining = null,
  isSubmitting = false,
  onSubmit,
  onCancel,
  onLogout,
}: MasterPinModalProps) {
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setShowPin(false);
      const t = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 80);
      return () => window.clearTimeout(t);
    }
  }, [isOpen]);

  useEffect(() => {
    if (error) {
      setPin('');
      inputRef.current?.focus();
    }
  }, [error]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || pin.length !== 8) return;
    await onSubmit(pin);
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        className={cn(
          'fixed inset-0 flex items-center justify-center p-4 font-vazir',
          blocking
            ? 'z-[9990] bg-slate-950/92 backdrop-blur-xl'
            : 'z-[9995] bg-slate-950/75 backdrop-blur-md'
        )}
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="master-pin-modal-title"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 14 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-md rounded-3xl bg-slate-900 border border-amber-400/35 p-6 sm:p-7 text-white shadow-[0_25px_70px_-15px_rgba(0,0,0,0.8)] overflow-hidden"
        >
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-rose-500 via-amber-400 to-rose-500" />

          {!blocking && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="absolute top-4 left-4 p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40"
              title="انصراف"
            >
              <X size={18} />
            </button>
          )}

          <div className="text-center space-y-3 mb-6 pt-1">
            <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-300 mx-auto flex items-center justify-center shadow-lg">
              {isRecurring ? (
                <ShieldAlert size={32} className="text-amber-300" />
              ) : (
                <ShieldCheck size={32} className="text-amber-300" />
              )}
            </div>
            <div className="space-y-1.5">
              <h3 id="master-pin-modal-title" className="text-lg font-black text-white">
                {title}
              </h3>
              {description && (
                <p className="text-xs text-slate-300 leading-relaxed">{description}</p>
              )}
            </div>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-2xl bg-rose-500/20 border border-rose-400/45 text-rose-100 text-xs flex items-start gap-2 leading-relaxed">
              <AlertCircle size={16} className="shrink-0 text-rose-300 mt-0.5" />
              <div className="flex-1 space-y-0.5">
                <p className="font-bold">{error}</p>
                {typeof attemptsRemaining === 'number' && attemptsRemaining > 0 && (
                  <p className="text-[11px] text-rose-200/90">
                    پس از ۳ بار ورود اشتباه، از حساب کاربری خارج می‌شوید و هشدار امنیتی ثبت خواهد شد.
                  </p>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-2 text-right">
                پین کد امنیتی ۸ رقمی (بررسی در سمت سرور):
              </label>
              <div className="relative flex items-center">
                <KeyRound size={18} className="absolute right-3.5 text-amber-300 pointer-events-none" />
                <input
                  ref={inputRef}
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={8}
                  dir="ltr"
                  value={pin}
                  onChange={(e) => setPin(normalizeDigitsLocal(e.target.value))}
                  placeholder="••••••••"
                  disabled={isSubmitting}
                  className="w-full py-3.5 pr-11 pl-11 bg-white/10 border border-white/20 rounded-2xl text-center text-xl tracking-[0.35em] font-mono text-white placeholder-white/30 focus:border-amber-400 focus:bg-white/15 focus:ring-2 focus:ring-amber-400/25 outline-none transition-all disabled:opacity-50"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPin((v) => !v)}
                  className="absolute left-3 p-1 text-slate-400 hover:text-amber-200 transition-colors cursor-pointer"
                  title={showPin ? 'مخفی کردن پین' : 'نمایش پین'}
                >
                  {showPin ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                <span>{pin.length} از ۸ رقم وارد شده</span>
                {typeof attemptsRemaining === 'number' && (
                  <span
                    className={cn(
                      'font-bold',
                      attemptsRemaining <= 1 ? 'text-rose-300' : 'text-amber-300'
                    )}
                  >
                    {attemptsRemaining} تلاش باقی‌مانده
                  </span>
                )}
              </div>
            </div>

            <div className="pt-1 space-y-2">
              <button
                type="submit"
                disabled={isSubmitting || pin.length !== 8}
                className="w-full py-3.5 px-4 rounded-2xl font-black text-sm text-slate-950 bg-gradient-to-l from-amber-400 via-amber-300 to-yellow-200 hover:from-amber-300 hover:to-yellow-100 shadow-lg shadow-amber-500/25 transition-all flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin text-slate-950" />
                    <span>در حال بررسی در سرور...</span>
                  </>
                ) : (
                  <>
                    <Lock size={17} />
                    <span>تایید پین کد امنیتی</span>
                  </>
                )}
              </button>

              {blocking && onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-3 rounded-xl text-xs font-bold text-rose-200 hover:text-white bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/25 transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  <LogOut size={14} />
                  <span>خروج از حساب کاربری</span>
                </button>
              )}

              {!blocking && onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-3 rounded-xl text-xs font-bold text-slate-300 hover:text-white bg-white/5 hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-45"
                >
                  انصراف
                </button>
              )}
            </div>
          </form>

          <p className="mt-4 pt-3 border-t border-white/10 text-[10.5px] text-slate-400 text-center leading-relaxed">
            این پین کد به‌صورت اختصاصی در متغیر محیطی بک‌اند نگهداری شده و اعتبارسنجی آن ۱۰۰٪ در سمت سرور انجام می‌شود.
          </p>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
