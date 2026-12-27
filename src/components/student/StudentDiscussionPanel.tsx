import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  BookOpen,
  CheckCircle2,
  Clock,
  ChevronLeft,
  ChevronRight,
  Search,
  Edit3,
  X,
  Plus,
  RefreshCw,
  AlertCircle,
  Check,
  UserPlus,
  Sparkles,
  Slash,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { localDb } from '../../lib/localDb';
import { emitSaveConfirmation } from '../../lib/saveFeedback';
import { cn, formatStudentDisplayName, compareStudentsByLastName } from '../../lib/utils';

interface DiscussionPartner {
  id: string;
  name: string;
}

interface EnrolledMainClassItem {
  id: string;
  title: string;
  teacher: string;
  time: string;
  days: string[];
  grade: string;
  subjectCategory: string;
  discussionStatus: 'partners' | 'not_discussing' | 'unset';
  partners: DiscussionPartner[];
  externalMembers: string[];
  isLegacy?: boolean;
  updatedAt?: string | null;
}

interface StudentProfileSummary {
  id: string;
  name: string;
  grade: string;
}

type WizardPhase = 'closed' | 'pick_class' | 'select_partners' | 'done';

const buildAuthHeaders = (): Record<string, string> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = localDb.getAuthToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
};

export const StudentDiscussionPanel: React.FC = () => {
  const [student, setStudent] = useState<StudentProfileSummary | null>(null);
  const [classes, setClasses] = useState<EnrolledMainClassItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Wizard state
  const [wizardPhase, setWizardPhase] = useState<WizardPhase>('closed');
  const [queueClassIds, setQueueClassIds] = useState<string[]>([]);
  const [currentQueueIndex, setCurrentQueueIndex] = useState<number>(0);

  // Per-step candidate state (cleared when wizard closes)
  const [candidates, setCandidates] = useState<DiscussionPartner[]>([]);
  const [isLoadingCandidates, setIsLoadingCandidates] = useState<boolean>(false);
  const [candidatesError, setCandidatesError] = useState<string>('');
  const [candidateSearch, setCandidateSearch] = useState<string>('');

  // Per-step selection draft
  const [selectedPartnerIds, setSelectedPartnerIds] = useState<string[]>([]);
  const [externalMembers, setExternalMembers] = useState<string[]>([]);
  const [externalInput, setExternalInput] = useState<string>('');
  const [showExternalInput, setShowExternalInput] = useState<boolean>(false);
  const [isSavingStep, setIsSavingStep] = useState<boolean>(false);

  const loadMyState = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(`/api/discussion/my-state?_t=${Date.now()}`, {
        method: 'GET',
        headers: buildAuthHeaders(),
        credentials: 'include',
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.message || 'خطا در دریافت اطلاعات کلاس‌های اصلی شما.');
        return;
      }
      setStudent(data.student || null);
      setClasses(Array.isArray(data.classes) ? data.classes : []);
    } catch (err) {
      console.error('[StudentDiscussionPanel] Failed to fetch my-state:', err);
      setErrorMsg('ارتباط با سرور برقرار نشد. لطفاً دوباره تلاش کنید.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMyState();
  }, [loadMyState]);

  const currentClassId = queueClassIds[currentQueueIndex] || '';
  const currentClass = useMemo(
    () => classes.find((c) => c.id === currentClassId) || null,
    [classes, currentClassId]
  );

  // Fetch enrolled classmates strictly for the active step's class
  const loadCandidatesForClass = useCallback(async (programId: string) => {
    if (!programId) return;
    setIsLoadingCandidates(true);
    setCandidatesError('');
    setCandidates([]);
    try {
      const res = await fetch(
        `/api/discussion/class-candidates/${encodeURIComponent(programId)}?_t=${Date.now()}`,
        {
          method: 'GET',
          headers: buildAuthHeaders(),
          credentials: 'include',
          cache: 'no-store',
        }
      );
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setCandidatesError(data?.message || 'امکان دریافت لیست هم‌کلاسی‌های این درس وجود ندارد.');
        return;
      }
      setCandidates(Array.isArray(data.candidates) ? data.candidates : []);
    } catch (err) {
      console.error('[StudentDiscussionPanel] Failed to fetch class candidates:', err);
      setCandidatesError('خطا در دریافت اسامی هم‌کلاسی‌ها.');
    } finally {
      setIsLoadingCandidates(false);
    }
  }, []);

  // Seed step draft whenever active wizard class changes
  useEffect(() => {
    if (wizardPhase !== 'select_partners' || !currentClass) return;
    setSelectedPartnerIds(currentClass.partners.map((p) => p.id));
    setExternalMembers(currentClass.externalMembers || []);
    setExternalInput('');
    setShowExternalInput((currentClass.externalMembers || []).length > 0);
    setCandidateSearch('');
    void loadCandidatesForClass(currentClass.id);
  }, [wizardPhase, currentClass?.id, loadCandidatesForClass]);

  const closeWizard = () => {
    setWizardPhase('closed');
    setQueueClassIds([]);
    setCurrentQueueIndex(0);
    setCandidates([]);
    setCandidatesError('');
    setCandidateSearch('');
    setSelectedPartnerIds([]);
    setExternalMembers([]);
    setExternalInput('');
    setShowExternalInput(false);
  };

  const openWizardFromStart = () => {
    if (classes.length === 0) return;
    setWizardPhase('pick_class');
    setQueueClassIds([]);
    setCurrentQueueIndex(0);
  };

  const startWizardWithClass = (startClassId: string) => {
    const others = classes.filter((c) => c.id !== startClassId).map((c) => c.id);
    setQueueClassIds([startClassId, ...others]);
    setCurrentQueueIndex(0);
    setWizardPhase('select_partners');
  };

  const togglePartner = (partnerId: string) => {
    setSelectedPartnerIds((prev) =>
      prev.includes(partnerId) ? prev.filter((id) => id !== partnerId) : [...prev, partnerId]
    );
  };

  const handleAddExternal = () => {
    const trimmed = externalInput.trim().slice(0, 80);
    if (!trimmed) return;
    if (!externalMembers.includes(trimmed) && externalMembers.length < 10) {
      setExternalMembers((prev) => [...prev, trimmed]);
    }
    setExternalInput('');
  };

  const handleRemoveExternal = (name: string) => {
    setExternalMembers((prev) => prev.filter((m) => m !== name));
  };

  const advanceWizardOrFinish = () => {
    if (currentQueueIndex + 1 < queueClassIds.length) {
      setCurrentQueueIndex((idx) => idx + 1);
    } else {
      setCandidates([]);
      setWizardPhase('done');
    }
  };

  const saveCurrentStep = async (mode: 'partners' | 'not_discussing') => {
    if (!currentClass || isSavingStep) return;

    const pendingExternal = externalInput.trim().slice(0, 80);
    const mergedExternals =
      mode === 'partners'
        ? Array.from(
            new Set([
              ...externalMembers,
              ...(pendingExternal ? [pendingExternal] : []),
            ])
          ).slice(0, 10)
        : [];

    const effectiveMode: 'partners' | 'not_discussing' =
      mode === 'partners' && (selectedPartnerIds.length > 0 || mergedExternals.length > 0)
        ? 'partners'
        : 'not_discussing';

    setIsSavingStep(true);
    try {
      const res = await fetch('/api/discussion/my-selection', {
        method: 'PUT',
        headers: buildAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          programId: currentClass.id,
          status: effectiveMode,
          partnerStudentIds: effectiveMode === 'partners' ? selectedPartnerIds : [],
          externalMembers: effectiveMode === 'partners' ? mergedExternals : [],
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        emitSaveConfirmation({
          variant: 'error',
          title: 'خطا در ثبت هم‌بحثی',
          message: data?.message || 'ذخیره‌سازی انجام نشد. لطفاً دوباره تلاش کنید.',
        });
        return;
      }

      const saved = data.selection;
      setClasses((prev) =>
        prev.map((cls) =>
          cls.id === currentClass.id
            ? {
                ...cls,
                discussionStatus: saved.discussionStatus,
                partners: saved.partners || [],
                externalMembers: saved.externalMembers || [],
                isLegacy: false,
                updatedAt: saved.updatedAt,
              }
            : cls
        )
      );

      setExternalInput('');
      advanceWizardOrFinish();
    } catch (err) {
      console.error('[StudentDiscussionPanel] Error saving selection:', err);
      emitSaveConfirmation({
        variant: 'error',
        title: 'خطای ارتباط',
        message: 'ارتباط با سرور برقرار نشد. لطفاً مجدداً تلاش کنید.',
      });
    } finally {
      setIsSavingStep(false);
    }
  };

  const filteredCandidates = useMemo(() => {
    const q = candidateSearch.trim().toLowerCase();
    const list = !q
      ? [...candidates]
      : candidates.filter((c) => {
          const formatted = formatStudentDisplayName(c.name, '');
          return c.name.toLowerCase().includes(q) || formatted.toLowerCase().includes(q);
        });
    return list.sort((a, b) => compareStudentsByLastName(a, b));
  }, [candidates, candidateSearch]);

  const stats = useMemo(() => {
    const total = classes.length;
    const withPartners = classes.filter((c) => c.discussionStatus === 'partners').length;
    const notDiscussing = classes.filter((c) => c.discussionStatus === 'not_discussing').length;
    const unset = classes.filter((c) => c.discussionStatus === 'unset').length;
    return { total, withPartners, notDiscussing, unset };
  }, [classes]);

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-5 font-vazir" dir="rtl">
      {/* Header Card */}
      <div className="bg-gradient-to-l from-indigo-900 via-indigo-800 to-slate-900 rounded-3xl p-5 sm:p-7 text-white shadow-lg relative overflow-hidden">
        <div className="absolute top-0 left-0 w-48 h-48 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <div className="w-11 h-11 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
                <Users size={22} className="text-indigo-200" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight">گروه‌های بحثی من</h1>
                <p className="text-[11px] text-indigo-200/90 font-medium">
                  {student?.name ? `${formatStudentDisplayName(student.name, student.name)}${student.grade ? ` (${student.grade})` : ''}` : 'پنل شخصی مباحثه طلاب'}
                </p>
              </div>
            </div>
            <p className="text-xs text-indigo-100/90 leading-relaxed max-w-xl">
              در این بخش فقط کلاس‌های اصلی ثبت‌نام‌شده شما نمایش داده می‌شود. هر زمان بخواهید می‌توانید هم‌بحثی‌های خود را انتخاب یا ویرایش کنید.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadMyState()}
              disabled={isLoading}
              className="p-2.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl text-white transition-colors cursor-pointer disabled:opacity-50"
              title="بروزرسانی لیست"
              aria-label="بروزرسانی"
            >
              <RefreshCw size={16} className={cn(isLoading && 'animate-spin')} />
            </button>
            <button
              type="button"
              onClick={openWizardFromStart}
              disabled={isLoading || classes.length === 0}
              className="px-4 py-2.5 bg-white text-indigo-950 hover:bg-indigo-50 rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 transition-all shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Sparkles size={16} className="text-indigo-600" />
              <span>انتخاب هم‌بحثی‌ها</span>
            </button>
          </div>
        </div>

        {/* Summary Counters */}
        <div className="grid grid-cols-3 gap-2.5 mt-5 pt-4 border-t border-white/15 relative z-10">
          <div className="bg-white/10 rounded-2xl p-3 text-center border border-white/10">
            <div className="text-[10px] sm:text-[11px] text-indigo-200 font-bold">کلاس‌های اصلی من</div>
            <div className="text-base sm:text-lg font-black mt-0.5">{stats.total}</div>
          </div>
          <div className="bg-emerald-500/20 rounded-2xl p-3 text-center border border-emerald-400/25">
            <div className="text-[10px] sm:text-[11px] text-emerald-100 font-bold">هم‌بحثی ثبت‌شده</div>
            <div className="text-base sm:text-lg font-black text-emerald-200 mt-0.5">{stats.withPartners}</div>
          </div>
          <div className="bg-amber-500/20 rounded-2xl p-3 text-center border border-amber-400/25">
            <div className="text-[10px] sm:text-[11px] text-amber-100 font-bold">نامشخص / بدون مباحثه</div>
            <div className="text-base sm:text-lg font-black text-amber-200 mt-0.5">{stats.notDiscussing + stats.unset}</div>
          </div>
        </div>
      </div>

      {/* Loading State */}
      {isLoading && (
        <div className="bg-white rounded-3xl border border-slate-200 p-10 text-center space-y-3">
          <RefreshCw size={24} className="animate-spin text-indigo-600 mx-auto" />
          <p className="text-xs font-bold text-slate-500">در حال دریافت کلاس‌های اصلی شما...</p>
        </div>
      )}

      {/* Error State */}
      {!isLoading && errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-start gap-3 text-rose-800">
          <AlertCircle size={20} className="text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1">
            <p className="text-xs font-black">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadMyState()}
              className="text-xs font-bold underline cursor-pointer"
            >
              تلاش مجدد
            </button>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !errorMsg && classes.length === 0 && (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-10 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center mx-auto">
            <BookOpen size={28} />
          </div>
          <h3 className="text-sm sm:text-base font-black text-slate-800">کلاس اصلی فعالی برای شما ثبت نشده است</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            فقط کلاس‌هایی که در بخش برنامه‌های مدرسه با عنوان «کلاس اصلی» برای شما ثبت‌نام شده‌اند در این قسمت نمایش داده می‌شوند.
          </p>
        </div>
      )}

      {/* Enrolled Main Classes List */}
      {!isLoading && !errorMsg && classes.length > 0 && (
        <div className="space-y-3">
          {classes.map((cls) => {
            const hasPartners = cls.discussionStatus === 'partners';
            const isNotDiscussing = cls.discussionStatus === 'not_discussing';

            return (
              <div
                key={cls.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-black text-slate-900">{cls.title}</h3>
                      {hasPartners ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 size={12} />
                          <span>هم‌بحثی ثبت شده</span>
                        </span>
                      ) : isNotDiscussing ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-black bg-slate-100 text-slate-700 border border-slate-200">
                          <Slash size={11} />
                          <span>بحث نمی‌کنم / نامشخص</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-black bg-amber-50 text-amber-800 border border-amber-200">
                          <Clock size={12} />
                          <span>تعیین نشده</span>
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-slate-500 font-medium flex flex-wrap items-center gap-x-3 gap-y-1">
                      {cls.teacher && <span>استاد: {cls.teacher}</span>}
                      {cls.time && <span>ساعت: {cls.time}</span>}
                      {cls.grade && <span>{cls.grade}</span>}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => startWizardWithClass(cls.id)}
                    className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-black flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                  >
                    <Edit3 size={13} />
                    <span>{hasPartners || isNotDiscussing ? 'ویرایش' : 'انتخاب'}</span>
                  </button>
                </div>

                {/* Only THIS student's selected partners */}
                {hasPartners && (
                  <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold text-slate-500">هم‌بحثی‌های من:</span>
                    {cls.partners.map((p) => (
                      <span
                        key={p.id}
                        className="px-2.5 py-1 bg-indigo-50 text-indigo-900 border border-indigo-100 rounded-xl text-xs font-bold"
                      >
                        {formatStudentDisplayName(p.name, p.name)}
                      </span>
                    ))}
                    {cls.externalMembers.map((ext) => (
                      <span
                        key={ext}
                        className="px-2.5 py-1 bg-amber-50 text-amber-900 border border-amber-200 rounded-xl text-xs font-bold"
                      >
                        {ext}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Multi-Step Selection Wizard Modal */}
      <AnimatePresence>
        {wizardPhase !== 'closed' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[150] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
            dir="rtl"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
            >
              {/* Modal Top Bar */}
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black text-slate-900">
                    {wizardPhase === 'pick_class' && 'مرحله ۱: انتخاب کلاس اصلی'}
                    {wizardPhase === 'select_partners' && currentClass
                      ? `درس ${currentQueueIndex + 1} از ${queueClassIds.length}: ${currentClass.title}`
                      : null}
                    {wizardPhase === 'done' && 'تکمیل ثبت هم‌بحثی‌ها'}
                  </h2>
                  {wizardPhase === 'select_partners' && queueClassIds.length > 0 && (
                    <div className="w-44 h-1.5 bg-slate-200 rounded-full overflow-hidden mt-2">
                      <div
                        className="h-full bg-indigo-600 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.round(((currentQueueIndex + 1) / queueClassIds.length) * 100)}%`,
                        }}
                      />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={closeWizard}
                  className="p-2 rounded-xl bg-white hover:bg-slate-200 text-slate-600 border border-slate-200 transition-colors cursor-pointer shrink-0"
                  aria-label="بستن"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 overflow-y-auto flex-1 space-y-4">
                {/* STEP 1: Pick which enrolled main class to start with */}
                {wizardPhase === 'pick_class' && (
                  <div className="space-y-4">
                    <p className="text-xs sm:text-sm font-bold text-slate-700 leading-relaxed">
                      برای کدام یک از کلاس‌های اصلی خود می‌خواهید هم‌بحثی‌هایتان را معرفی کنید؟ پس از انتخاب، سایر کلاس‌های اصلی شما نیز به‌ترتیب نمایش داده می‌شوند.
                    </p>
                    <div className="space-y-2.5">
                      {classes.map((cls) => (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => startWizardWithClass(cls.id)}
                          className="w-full text-right p-4 rounded-2xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/50 transition-all flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-black text-slate-900">{cls.title}</span>
                              {cls.discussionStatus === 'partners' && (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  ثبت‌شده
                                </span>
                              )}
                              {cls.discussionStatus === 'not_discussing' && (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-200">
                                  بحث نمی‌کنم / نامشخص
                                </span>
                              )}
                              {cls.discussionStatus === 'unset' && (
                                <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                                  تعیین نشده
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {[cls.teacher && `استاد: ${cls.teacher}`, cls.time].filter(Boolean).join(' • ') || 'کلاس اصلی'}
                            </div>
                          </div>
                          <ChevronLeft size={18} className="text-indigo-600 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* STEP 2..N: Select partners for current enrolled main class */}
                {wizardPhase === 'select_partners' && currentClass && (
                  <div className="space-y-4">
                    <div className="bg-indigo-50/70 border border-indigo-100 rounded-2xl p-3.5 space-y-1">
                      <p className="text-xs sm:text-sm font-black text-indigo-950">
                        در درس «{currentClass.title}» با چه کسانی مباحثه می‌کنید؟
                      </p>
                      <p className="text-[11px] text-indigo-800/80">
                        روی نام هم‌بحثی‌های خود کلیک کنید تا انتخاب شوند. اگر هنوز هم‌بحثی ندارید یا بحث نمی‌کنید، روی دکمه «بحث نمی‌کنم / هنوز مشخص نیست» بزنید.
                      </p>
                    </div>

                    {/* Search input */}
                    <div className="relative">
                      <Search size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        value={candidateSearch}
                        onChange={(e) => setCandidateSearch(e.target.value)}
                        placeholder="جستجو در نام هم‌کلاسی‌ها..."
                        className="w-full pr-9 pl-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    {/* Classmates list */}
                    {isLoadingCandidates ? (
                      <div className="py-8 text-center space-y-2">
                        <RefreshCw size={20} className="animate-spin text-indigo-600 mx-auto" />
                        <p className="text-xs font-bold text-slate-500">در حال دریافت لیست...</p>
                      </div>
                    ) : candidatesError ? (
                      <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                        {candidatesError}
                      </div>
                    ) : filteredCandidates.length === 0 ? (
                      <div className="p-6 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200 text-xs text-slate-500 font-medium">
                        {candidateSearch.trim()
                          ? 'موردی با این نام یافت نشد.'
                          : 'طلبه دیگری برای انتخاب در این کلاس ثبت نشده است.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pl-1">
                        {filteredCandidates.map((cand) => {
                          const isSelected = selectedPartnerIds.includes(cand.id);
                          return (
                            <button
                              key={cand.id}
                              type="button"
                              onClick={() => togglePartner(cand.id)}
                              className={cn(
                                'px-3.5 py-2.5 rounded-xl border text-right text-xs font-bold flex items-center justify-between gap-2 transition-all cursor-pointer',
                                isSelected
                                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                  : 'bg-white text-slate-800 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40'
                              )}
                            >
                              <span className="truncate">{formatStudentDisplayName(cand.name, cand.name)}</span>
                              <span
                                className={cn(
                                  'w-5 h-5 rounded-md border flex items-center justify-center shrink-0',
                                  isSelected
                                    ? 'bg-white text-indigo-600 border-white'
                                    : 'border-slate-300 bg-slate-50'
                                )}
                              >
                                {isSelected && <Check size={13} />}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Optional external partner */}
                    <div className="pt-2 border-t border-slate-100 space-y-2">
                      {!showExternalInput ? (
                        <button
                          type="button"
                          onClick={() => setShowExternalInput(true)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-indigo-700 cursor-pointer"
                        >
                          <UserPlus size={14} />
                          <span>هم‌بحثی من در لیست نیست (افزودن نام دلخواه)</span>
                        </button>
                      ) : (
                        <div className="space-y-2">
                          <label className="text-[11px] font-bold text-slate-600 block">
                            هم‌بحثی خارج از لیست (اختیاری):
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={externalInput}
                              onChange={(e) => setExternalInput(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddExternal();
                                }
                              }}
                              placeholder="نام و نام خانوادگی هم‌بحثی..."
                              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <button
                              type="button"
                              onClick={handleAddExternal}
                              className="px-3 py-2 bg-amber-100 hover:bg-amber-200 text-amber-900 rounded-xl text-xs font-black flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Plus size={14} />
                              <span>افزودن</span>
                            </button>
                          </div>
                          {externalMembers.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {externalMembers.map((ext) => (
                                <span
                                  key={ext}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 text-amber-900 border border-amber-200 rounded-lg text-xs font-bold"
                                >
                                  <span>{ext}</span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveExternal(ext)}
                                    className="text-amber-700 hover:text-rose-600 cursor-pointer"
                                    aria-label={`حذف ${ext}`}
                                  >
                                    <X size={12} />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Prominent Skip / Not Discussing Option */}
                    <button
                      type="button"
                      disabled={isSavingStep}
                      onClick={() => void saveCurrentStep('not_discussing')}
                      className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Slash size={14} />
                      <span>بحث نمی‌کنم یا هنوز مشخص نیست (عبور از این درس)</span>
                    </button>
                  </div>
                )}

                {/* DONE PHASE: Summary */}
                {wizardPhase === 'done' && (
                  <div className="space-y-4 py-2">
                    <div className="text-center space-y-2">
                      <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                        <CheckCircle2 size={30} />
                      </div>
                      <h3 className="text-base font-black text-slate-900">اطلاعات مباحثه شما با موفقیت ثبت شد</h3>
                      <p className="text-xs text-slate-500">
                        خلاصه انتخاب‌های شما برای کلاس‌های اصلی‌تان در ادامه نمایش داده می‌شود. هر زمان بخواهید می‌توانید آن‌ها را ویرایش کنید.
                      </p>
                    </div>

                    <div className="space-y-2">
                      {classes.map((cls) => (
                        <div
                          key={cls.id}
                          className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="font-black text-slate-900">{cls.title}</div>
                            {cls.discussionStatus === 'partners' ? (
                              <div className="text-emerald-700 font-bold">
                                هم‌بحثی‌ها:{' '}
                                {[...cls.partners.map((p) => formatStudentDisplayName(p.name, p.name)), ...cls.externalMembers].join('، ')}
                              </div>
                            ) : (
                              <div className="text-slate-500 font-bold">بحث نمی‌کنم / هنوز مشخص نیست</div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => startWizardWithClass(cls.id)}
                            className="text-indigo-600 hover:text-indigo-800 font-black shrink-0 cursor-pointer"
                          >
                            ویرایش
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
                {wizardPhase === 'pick_class' && (
                  <button
                    type="button"
                    onClick={closeWizard}
                    className="px-4 py-2 bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    انصراف
                  </button>
                )}

                {wizardPhase === 'select_partners' && (
                  <>
                    <button
                      type="button"
                      disabled={isSavingStep}
                      onClick={() => {
                        if (currentQueueIndex > 0) {
                          setCurrentQueueIndex((idx) => idx - 1);
                        } else {
                          setWizardPhase('pick_class');
                        }
                      }}
                      className="px-3.5 py-2 bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <ChevronRight size={15} />
                      <span>{currentQueueIndex > 0 ? 'درس قبلی' : 'بازگشت'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSavingStep}
                      onClick={() => void saveCurrentStep('partners')}
                      className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isSavingStep ? (
                        <RefreshCw size={14} className="animate-spin" />
                      ) : currentQueueIndex + 1 < queueClassIds.length ? (
                        <>
                          <span>
                            ثبت و درس بعدی
                            {selectedPartnerIds.length + externalMembers.length > 0
                              ? ` (${selectedPartnerIds.length + externalMembers.length})`
                              : ''}
                          </span>
                          <ChevronLeft size={15} />
                        </>
                      ) : (
                        <>
                          <Check size={15} />
                          <span>ثبت نهایی</span>
                        </>
                      )}
                    </button>
                  </>
                )}

                {wizardPhase === 'done' && (
                  <button
                    type="button"
                    onClick={closeWizard}
                    className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black cursor-pointer"
                  >
                    بازگشت به صفحه گروه‌های بحثی من
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
