import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  KeyRound,
  AlertTriangle,
  Loader2,
  Check,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { buildMasterPinHeaders } from '../../context/MasterPinContext';

interface ManagedUserItem {
  id: string;
  username: string;
  name: string;
  role: string;
  roleTitle: string;
  level: number;
  isActive: boolean;
  isSuperAdmin: boolean;
  masterPinRequired: boolean;
}

export default function MasterPinAdminSettings() {
  const [users, setUsers] = useState<ManagedUserItem[]>([]);
  const [configured, setConfigured] = useState(false);
  const [invalidFormat, setInvalidFormat] = useState(false);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/master-pin/admin/users', {
        method: 'GET',
        headers: buildMasterPinHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data?.message || 'خطا در دریافت لیست مسئولین');
      }
      setConfigured(Boolean(data.configured));
      setInvalidFormat(Boolean(data.invalidFormat));
      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'خطا در بارگذاری تنظیمات پین کد امنیتی.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchUsers();
  }, [fetchUsers]);

  const handleToggle = async (target: ManagedUserItem) => {
    if (target.isSuperAdmin || togglingId) return;
    const nextEnabled = !target.masterPinRequired;
    setTogglingId(target.id);
    setFeedback(null);
    try {
      const res = await fetch('/api/master-pin/admin/toggle-user', {
        method: 'POST',
        headers: buildMasterPinHeaders(),
        credentials: 'include',
        body: JSON.stringify({ userId: target.id, enabled: nextEnabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data?.message || 'خطا در ذخیره تغییر وضعیت');
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === target.id ? { ...u, masterPinRequired: nextEnabled } : u))
      );
      setFeedback({ type: 'success', text: data.message });
      window.dispatchEvent(new CustomEvent('master-pin-config-changed'));
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'خطا در ارتباط با سرور',
      });
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div
      className="pt-3 border-t border-slate-200/80 bg-amber-50/70 p-4 rounded-2xl border border-amber-200/90 space-y-3"
      dir="rtl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 font-black text-amber-950 text-xs">
            <KeyRound size={16} className="text-amber-700" />
            <span>مدیریت پین کد امنیتی ۸ رقمی مسئولین (ویژه سوپر ادمین)</span>
          </div>
          <p className="text-[11px] text-amber-900/85 leading-relaxed font-medium">
            برای هر مسئولی که این گزینه فعال شود، هنگام ورود به پنل و همچنین هر ۲۰ دقیقه یک‌بار
            درخواست پین کد ۸ رقمی (ثبت‌شده در متغیر محیطی سرور) نمایش داده می‌شود. پس از ۳ بار
            اشتباه، کاربر خارج شده و هشدار در «لاگ‌ها و هشدارها» ثبت می‌گردد.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchUsers()}
          disabled={loading}
          className="p-2 rounded-xl bg-white hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          title="بروزرسانی لیست"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Env Status Indicator (never shows the PIN value!) */}
      <div
        className={cn(
          'p-2.5 rounded-xl border text-[11px] font-bold flex items-center gap-2',
          configured
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-rose-50 border-rose-200 text-rose-800'
        )}
      >
        {configured ? (
          <>
            <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
            <span>متغیر محیطی MASTER_SECURITY_PIN در بک‌اند تنظیم و فعال است.</span>
          </>
        ) : (
          <>
            <AlertTriangle size={15} className="text-rose-600 shrink-0" />
            <span>
              {invalidFormat
                ? 'فرمت MASTER_SECURITY_PIN نامعتبر است (باید دقیقاً ۸ رقم عددی باشد).'
                : 'متغیر محیطی MASTER_SECURITY_PIN هنوز در سرور تنظیم نشده است.'}
            </span>
          </>
        )}
      </div>

      {feedback && (
        <div
          className={cn(
            'p-2.5 rounded-xl border text-[11px] font-bold flex items-center gap-2',
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-100 border-rose-300 text-rose-800'
          )}
        >
          {feedback.type === 'success' ? (
            <Check size={14} className="text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle size={14} className="text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-5 flex items-center justify-center gap-2 text-xs font-bold text-amber-800">
          <Loader2 size={16} className="animate-spin" />
          <span>در حال دریافت لیست مسئولین...</span>
        </div>
      ) : (
        <div className="max-h-60 overflow-y-auto space-y-2 pl-1">
          {users.length === 0 ? (
            <p className="text-center text-[11px] text-slate-500 py-3">
              کاربر مسئولی یافت نشد.
            </p>
          ) : (
            users.map((u) => {
              const isBusy = togglingId === u.id;
              return (
                <div
                  key={u.id}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white border border-amber-200/70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-black text-slate-900 truncate">
                        {u.name || u.username}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">@{u.username}</span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 font-medium mt-0.5 flex items-center gap-1.5">
                      <span>{u.roleTitle}</span>
                      {u.isSuperAdmin && (
                        <span className="inline-flex items-center gap-0.5 text-amber-700 font-bold">
                          <Lock size={10} />
                          همیشه الزامی
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={u.isSuperAdmin || isBusy}
                    onClick={() => void handleToggle(u)}
                    title={
                      u.isSuperAdmin
                        ? 'پین کد ۸ رقمی برای سوپر ادمین همیشه فعال است'
                        : u.masterPinRequired
                        ? 'غیرفعال کردن پین کد ۸ رقمی'
                        : 'فعال کردن پین کد ۸ رقمی'
                    }
                    className={cn(
                      'w-12 h-6 rounded-full transition-colors relative shrink-0',
                      u.masterPinRequired ? 'bg-amber-600' : 'bg-slate-300',
                      u.isSuperAdmin || isBusy ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
                    )}
                  >
                    <span
                      className={cn(
                        'w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-xs flex items-center justify-center',
                        u.masterPinRequired ? 'right-1' : 'right-6'
                      )}
                    >
                      {isBusy && <Loader2 size={10} className="animate-spin text-amber-700" />}
                    </span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
