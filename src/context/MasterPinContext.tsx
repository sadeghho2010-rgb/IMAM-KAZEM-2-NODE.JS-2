import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from './AuthContext';
import MasterPinModal from '../components/auth/MasterPinModal';

export const MASTER_PIN_LOCKOUT_NOTICE_KEY = 'master_pin_lockout_msg';

export type MasterPinPurpose =
  | 'panel-login'
  | 'delete-student'
  | 'view-teachers-bank'
  | 'export-students-excel'
  | 'export-teachers'
  | 'enter-finance'
  | 'delete-class';

interface MasterPinContextValue {
  loading: boolean;
  configured: boolean;
  invalidFormat: boolean;
  isSuperAdmin: boolean;
  requiredForUser: boolean;
  sessionValid: boolean;
  sessionExpiresAt: number | null;
  requestMasterPin: (
    purpose: MasterPinPurpose,
    title: string,
    description?: string
  ) => Promise<boolean>;
  refreshStatus: () => Promise<void>;
}

const MasterPinContext = createContext<MasterPinContextValue>({
  loading: false,
  configured: false,
  invalidFormat: false,
  isSuperAdmin: false,
  requiredForUser: false,
  sessionValid: false,
  sessionExpiresAt: null,
  requestMasterPin: async () => false,
  refreshStatus: async () => {},
});

export function getStoredAuthToken(): string | null {
  try {
    return (
      localStorage.getItem('auth_token') ||
      sessionStorage.getItem('auth_token') ||
      localStorage.getItem('auth_access_token') ||
      sessionStorage.getItem('auth_access_token') ||
      localStorage.getItem('access_token') ||
      sessionStorage.getItem('access_token') ||
      localStorage.getItem('token') ||
      sessionStorage.getItem('token')
    );
  } catch {
    return null;
  }
}

export function buildMasterPinHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token = getStoredAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

interface PendingActionPrompt {
  purpose: MasterPinPurpose;
  title: string;
  description?: string;
  resolve: (ok: boolean) => void;
}

export function MasterPinProvider({ children }: { children: React.ReactNode }) {
  const { currentUser, logout } = useAuth();

  const [loading, setLoading] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [invalidFormat, setInvalidFormat] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [requiredForUser, setRequiredForUser] = useState(false);
  const [sessionValid, setSessionValid] = useState(false);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(3);
  const [hasBeenVerifiedOnce, setHasBeenVerifiedOnce] = useState(false);

  // Panel gate UI state
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateSubmitting, setGateSubmitting] = useState(false);

  // On-demand action prompt UI state
  const [actionPrompt, setActionPrompt] = useState<PendingActionPrompt | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSubmitting, setActionSubmitting] = useState(false);

  const lockTimerRef = useRef<number | null>(null);
  const statusRequestIdRef = useRef(0);

  const clearLockTimer = () => {
    if (lockTimerRef.current !== null) {
      window.clearTimeout(lockTimerRef.current);
      lockTimerRef.current = null;
    }
  };

  const performLockoutLogout = useCallback(
    (msg: string) => {
      clearLockTimer();
      try {
        sessionStorage.setItem(MASTER_PIN_LOCKOUT_NOTICE_KEY, msg);
      } catch {}
      setActionPrompt((prev) => {
        prev?.resolve(false);
        return null;
      });
      setGateError(null);
      setActionError(null);
      setSessionValid(false);
      setSessionExpiresAt(null);
      void logout();
    },
    [logout]
  );

  const refreshStatus = useCallback(async () => {
    if (!currentUser) {
      clearLockTimer();
      setLoading(false);
      setConfigured(false);
      setInvalidFormat(false);
      setIsSuperAdmin(false);
      setRequiredForUser(false);
      setSessionValid(false);
      setSessionExpiresAt(null);
      setHasBeenVerifiedOnce(false);
      setGateError(null);
      setActionError(null);
      setActionPrompt((prev) => {
        prev?.resolve(false);
        return null;
      });
      return;
    }

    const reqId = ++statusRequestIdRef.current;
    setLoading(true);
    try {
      const res = await fetch('/api/master-pin/status', {
        method: 'GET',
        headers: buildMasterPinHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      if (reqId !== statusRequestIdRef.current) return;
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const data = await res.json();
      setConfigured(Boolean(data.configured));
      setInvalidFormat(Boolean(data.invalidFormat));
      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      setRequiredForUser(Boolean(data.requiredForUser));
      setSessionValid(Boolean(data.sessionValid));
      setSessionExpiresAt(data.sessionExpiresAt ? Number(data.sessionExpiresAt) : null);
      if (typeof data.attemptsRemaining === 'number') {
        setAttemptsRemaining(data.attemptsRemaining);
      }
      if (data.sessionValid) {
        setHasBeenVerifiedOnce(true);
      }
    } catch (err) {
      console.warn('[MasterPin] Failed to fetch status:', err);
    } finally {
      if (reqId === statusRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [currentUser]);

  useEffect(() => {
    void refreshStatus();
    return () => clearLockTimer();
  }, [refreshStatus]);

  // Schedule the 20-minute recurring panel lock timer
  useEffect(() => {
    clearLockTimer();
    if (!currentUser || !requiredForUser || !configured || !sessionValid || !sessionExpiresAt) {
      return;
    }

    const remainingMs = sessionExpiresAt - Date.now();
    if (remainingMs <= 0) {
      setSessionValid(false);
      setSessionExpiresAt(null);
      setGateError('مهلت ۲۰ دقیقه‌ای تایید پین کد امنیتی به پایان رسید. لطفاً مجدداً وارد کنید.');
      return;
    }

    lockTimerRef.current = window.setTimeout(() => {
      setSessionValid(false);
      setSessionExpiresAt(null);
      setGateError('مهلت ۲۰ دقیقه‌ای تایید پین کد امنیتی به پایان رسید. لطفاً پین کد ۸ رقمی را مجدداً وارد کنید.');
    }, remainingMs);

    return () => clearLockTimer();
  }, [currentUser, requiredForUser, configured, sessionValid, sessionExpiresAt]);

  // Re-check expiration immediately when tab regains focus or wakes from sleep
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (!currentUser || !requiredForUser || !configured) return;
      if (sessionValid && sessionExpiresAt && sessionExpiresAt <= Date.now()) {
        setSessionValid(false);
        setSessionExpiresAt(null);
        setGateError('مهلت ۲۰ دقیقه‌ای تایید پین کد امنیتی به پایان رسید. لطفاً مجدداً وارد کنید.');
      } else if (sessionValid) {
        void refreshStatus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [currentUser, requiredForUser, configured, sessionValid, sessionExpiresAt, refreshStatus]);

  // Listen to admin toggling settings so current screen stays in sync
  useEffect(() => {
    const handler = () => {
      void refreshStatus();
    };
    window.addEventListener('master-pin-config-changed', handler);
    return () => window.removeEventListener('master-pin-config-changed', handler);
  }, [refreshStatus]);

  const verifyPinOnServer = async (pin: string, purpose: MasterPinPurpose) => {
    const res = await fetch('/api/master-pin/verify', {
      method: 'POST',
      headers: buildMasterPinHeaders(),
      credentials: 'include',
      body: JSON.stringify({ pin, purpose }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok && Boolean(data.success), status: res.status, data };
  };

  const handleGateSubmit = async (pin: string) => {
    setGateSubmitting(true);
    setGateError(null);
    try {
      const { ok, data } = await verifyPinOnServer(pin, 'panel-login');
      if (ok) {
        setSessionValid(true);
        setSessionExpiresAt(
          data.sessionExpiresAt ? Number(data.sessionExpiresAt) : Date.now() + 20 * 60 * 1000
        );
        setAttemptsRemaining(3);
        setHasBeenVerifiedOnce(true);
        setGateError(null);
        return;
      }

      if (data?.lockedOut) {
        performLockoutLogout(
          data.message ||
            'به دلیل ۳ بار وارد کردن اشتباه پین کد امنیتی ۸ رقمی، از حساب کاربری خارج شدید.'
        );
        return;
      }

      if (typeof data?.attemptsRemaining === 'number') {
        setAttemptsRemaining(data.attemptsRemaining);
      }
      setGateError(data?.message || 'پین کد امنیتی نادرست است.');
    } catch {
      setGateError('خطا در ارتباط با سرور جهت بررسی پین کد امنیتی.');
    } finally {
      setGateSubmitting(false);
    }
  };

  const requestMasterPin = useCallback(
    (purpose: MasterPinPurpose, title: string, description?: string): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        if (!currentUser) {
          resolve(false);
          return;
        }
        setActionError(null);
        setActionPrompt({
          purpose,
          title,
          description:
            description ||
            'برای انجام این عملیات حساس، وارد کردن پین کد امنیتی ۸ رقمی الزامی است.',
          resolve,
        });
      });
    },
    [currentUser]
  );

  const handleActionSubmit = async (pin: string) => {
    if (!actionPrompt) return;
    setActionSubmitting(true);
    setActionError(null);
    try {
      const { ok, data } = await verifyPinOnServer(pin, actionPrompt.purpose);
      if (ok) {
        setAttemptsRemaining(3);
        const resolveFn = actionPrompt.resolve;
        setActionPrompt(null);
        setActionError(null);
        resolveFn(true);
        return;
      }

      if (data?.lockedOut) {
        performLockoutLogout(
          data.message ||
            'به دلیل ۳ بار وارد کردن اشتباه پین کد امنیتی ۸ رقمی، از حساب کاربری خارج شدید.'
        );
        return;
      }

      if (typeof data?.attemptsRemaining === 'number') {
        setAttemptsRemaining(data.attemptsRemaining);
      }
      setActionError(data?.message || 'پین کد امنیتی نادرست است.');
    } catch {
      setActionError('خطا در ارتباط با سرور جهت بررسی پین کد امنیتی.');
    } finally {
      setActionSubmitting(false);
    }
  };

  const handleActionCancel = () => {
    if (actionSubmitting) return;
    const resolveFn = actionPrompt?.resolve;
    setActionPrompt(null);
    setActionError(null);
    resolveFn?.(false);
  };

  const showBlockingPanelGate = Boolean(
    currentUser && !loading && requiredForUser && configured && !sessionValid
  );

  const showMissingConfigBanner = Boolean(
    currentUser && !loading && isSuperAdmin && !configured
  );

  return (
    <MasterPinContext.Provider
      value={{
        loading,
        configured,
        invalidFormat,
        isSuperAdmin,
        requiredForUser,
        sessionValid,
        sessionExpiresAt,
        requestMasterPin,
        refreshStatus,
      }}
    >
      {showMissingConfigBanner && (
        <div
          className="fixed top-0 inset-x-0 z-[9980] bg-rose-700 text-white px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 shadow-lg text-center"
          dir="rtl"
          role="alert"
        >
          <AlertTriangle size={15} className="shrink-0 text-amber-200" />
          <span>
            {invalidFormat
              ? 'هشدار امنیتی: فرمت متغیر محیطی MASTER_SECURITY_PIN در سرور نامعتبر است (باید دقیقاً ۸ رقم عددی باشد).'
              : 'هشدار امنیتی: متغیر محیطی MASTER_SECURITY_PIN در سرور تنظیم نشده است. تا زمان تنظیم این پین ۸ رقمی در بک‌اند، عملیات حساس (حذف و خروجی‌ها) مسدود خواهند بود.'}
          </span>
        </div>
      )}

      {/* Keep app mounted underneath the lock overlay so typed inputs & scroll position are fully preserved */}
      <div
        className={`${showMissingConfigBanner ? 'pt-9 ' : ''}${showBlockingPanelGate ? 'pointer-events-none select-none' : ''}`.trim() || undefined}
        aria-hidden={showBlockingPanelGate || undefined}
        {...(showBlockingPanelGate ? ({ inert: '' } as any) : {})}
      >
        {children}
      </div>

      {/* Blocking Panel Entry & 20-Minute Recurring Gate */}
      <MasterPinModal
        isOpen={showBlockingPanelGate}
        blocking
        isRecurring={hasBeenVerifiedOnce}
        title={
          hasBeenVerifiedOnce
            ? 'تمدید امنیتی پین کد ۸ رقمی'
            : 'ورود به پنل نیازمند پین کد امنیتی ۸ رقمی است'
        }
        description={
          hasBeenVerifiedOnce
            ? 'جهت ادامه فعالیت (بازه امنیتی ۲۰ دقیقه‌ای)، لطفاً پین کد امنیتی ۸ رقمی را مجدداً وارد فرمایید.'
            : isSuperAdmin
            ? 'برای ورود به پنل مدیریت ارشد (سوپر ادمین)، وارد کردن پین کد امنیتی ۸ رقمی الزامی است.'
            : 'سوپر ادمین برای حساب کاربری شما پین کد امنیتی ۸ رقمی را فعال کرده است. لطفاً آن را وارد فرمایید.'
        }
        error={gateError}
        attemptsRemaining={attemptsRemaining}
        isSubmitting={gateSubmitting}
        onSubmit={handleGateSubmit}
        onLogout={() => void logout()}
      />

      {/* On-Demand Sensitive Action Modal */}
      <MasterPinModal
        isOpen={Boolean(actionPrompt && !showBlockingPanelGate)}
        title={actionPrompt?.title || 'تایید پین کد امنیتی ۸ رقمی'}
        description={actionPrompt?.description}
        error={actionError}
        attemptsRemaining={attemptsRemaining}
        isSubmitting={actionSubmitting}
        onSubmit={handleActionSubmit}
        onCancel={handleActionCancel}
      />
    </MasterPinContext.Provider>
  );
}

export function useMasterPin() {
  return useContext(MasterPinContext);
}
