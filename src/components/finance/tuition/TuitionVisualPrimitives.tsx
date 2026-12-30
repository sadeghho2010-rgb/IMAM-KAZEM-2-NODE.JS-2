import React from 'react';
import { motion } from 'motion/react';
import { cn } from '../../../lib/utils';
import { FinanceTransferBucketKey } from '../../../types';
import { formatToman } from '../../../lib/tuitionEngine';

/* -------------------------------------------------------------------------- */
/* Color Tokens per Lens & Transfer Bucket (zero pink, zero neutral-*)        */
/* -------------------------------------------------------------------------- */

export const BUCKET_VISUAL_THEME: Record<
  FinanceTransferBucketKey,
  {
    bar: string;
    swatch: string;
    text: string;
    activeRing: string;
    softBg: string;
    border: string;
    shortLabel: string;
  }
> = {
  kitchen: {
    bar: 'bg-amber-500',
    swatch: 'bg-amber-500',
    text: 'text-amber-700',
    activeRing: 'ring-amber-400/50',
    softBg: 'bg-amber-50/70',
    border: 'border-amber-200',
    shortLabel: 'رفاهی'
  },
  qard_fund: {
    bar: 'bg-indigo-600',
    swatch: 'bg-indigo-600',
    text: 'text-indigo-700',
    activeRing: 'ring-indigo-400/50',
    softBg: 'bg-indigo-50/70',
    border: 'border-indigo-200',
    shortLabel: 'قرض‌الحسنه'
  },
  research: {
    bar: 'bg-teal-600',
    swatch: 'bg-teal-600',
    text: 'text-teal-700',
    activeRing: 'ring-teal-400/50',
    softBg: 'bg-teal-50/70',
    border: 'border-teal-200',
    shortLabel: 'پژوهش'
  },
  education: {
    bar: 'bg-sky-600',
    swatch: 'bg-sky-600',
    text: 'text-sky-700',
    activeRing: 'ring-sky-400/50',
    softBg: 'bg-sky-50/70',
    border: 'border-sky-200',
    shortLabel: 'آموزش'
  },
  cultural: {
    bar: 'bg-slate-600',
    swatch: 'bg-slate-600',
    text: 'text-slate-700',
    activeRing: 'ring-slate-400/50',
    softBg: 'bg-slate-100/80',
    border: 'border-slate-300',
    shortLabel: 'فرهنگی'
  },
  other: {
    bar: 'bg-slate-400',
    swatch: 'bg-slate-400',
    text: 'text-slate-600',
    activeRing: 'ring-slate-300',
    softBg: 'bg-slate-50',
    border: 'border-slate-200',
    shortLabel: 'سایر'
  }
};

/* -------------------------------------------------------------------------- */
/* Student Monogram Emblem (Masculine cool palette)                           */
/* -------------------------------------------------------------------------- */

const MONOGRAM_PALETTES = [
  'bg-[#0F1D36] text-emerald-200',
  'bg-indigo-900 text-indigo-100',
  'bg-teal-800 text-teal-50',
  'bg-slate-800 text-slate-100',
  'bg-sky-900 text-sky-100',
  'bg-emerald-800 text-emerald-50'
];

function getInitials(fullName: string): string {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ط';
  if (parts.length === 1) return parts[0].slice(0, 1);
  return `${parts[0].slice(0, 1)}${parts[parts.length - 1].slice(0, 1)}`;
}

function hashSeed(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

interface StudentMonogramProps {
  name: string;
  seed: string;
  hasOverride?: boolean;
  size?: 'sm' | 'md';
}

export const StudentMonogram: React.FC<StudentMonogramProps> = ({
  name,
  seed,
  hasOverride,
  size = 'sm'
}) => {
  const palette = MONOGRAM_PALETTES[hashSeed(seed || name) % MONOGRAM_PALETTES.length];
  return (
    <div
      className={cn(
        'relative shrink-0 rounded-xl flex items-center justify-center font-black select-none transition-transform duration-150 group-hover:scale-105',
        palette,
        size === 'sm' ? 'h-8 w-8 text-[11px]' : 'h-9 w-9 text-xs'
      )}
      aria-hidden="true"
    >
      <span>{getInitials(name)}</span>
      {hasOverride && (
        <span
          className="absolute -top-0.5 -left-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white"
          title="دارای ویرایش مستقل مالی"
        />
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Study Attainment Horizontal Meter                                          */
/* -------------------------------------------------------------------------- */

interface StudyAttainmentBarProps {
  actualMinutes: number;
  mandatoryMinutes: number;
  compact?: boolean;
}

export const StudyAttainmentBar: React.FC<StudyAttainmentBarProps> = ({
  actualMinutes,
  mandatoryMinutes,
  compact = false
}) => {
  const safeMandatory = Math.max(1, mandatoryMinutes || 1);
  const pct = Math.round((Math.max(0, actualMinutes) / safeMandatory) * 100);
  const fillRatio = Math.min(1, Math.max(0, actualMinutes / safeMandatory));

  const barColor =
    pct >= 100 ? 'bg-emerald-600' : pct >= 70 ? 'bg-indigo-500' : pct >= 40 ? 'bg-amber-500' : 'bg-red-500';
  const pctColor =
    pct >= 100 ? 'text-emerald-700' : pct >= 70 ? 'text-indigo-700' : pct >= 40 ? 'text-amber-700' : 'text-red-700';

  return (
    <div className={cn('w-full', compact ? 'max-w-[96px] mx-auto' : 'max-w-[130px] mx-auto')}>
      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: fillRatio }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: 'right center' }}
          className={cn('h-full w-full rounded-full', barColor)}
        />
      </div>
      {!compact && (
        <div className="mt-0.5 flex items-center justify-between text-[10px] font-mono tabular-nums">
          <span className={cn('font-bold', pctColor)}>{pct.toLocaleString('fa-IR')}٪</span>
          <span className="text-slate-400">از موظفی</span>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Counseling A/B/C/D Distribution Micro Bar                                  */
/* -------------------------------------------------------------------------- */

interface CounselingDistributionBarProps {
  a: number;
  b: number;
  c: number;
  d: number;
  absence?: number;
}

export const CounselingDistributionBar: React.FC<CounselingDistributionBarProps> = ({
  a,
  b,
  c,
  d,
  absence = 0
}) => {
  const total = a + b + c + d + absence;
  if (total <= 0) {
    return (
      <div className="h-1.5 w-24 mx-auto rounded-full bg-slate-100" title="بدون ارزیابی در این بازه" />
    );
  }
  const segs = [
    { key: 'a', val: a, cls: 'bg-emerald-600', label: 'الف' },
    { key: 'b', val: b, cls: 'bg-indigo-500', label: 'ب' },
    { key: 'c', val: c, cls: 'bg-amber-500', label: 'ج' },
    { key: 'd', val: d, cls: 'bg-red-500', label: 'د' },
    { key: 'abs', val: absence, cls: 'bg-slate-300', label: 'غیبت' }
  ].filter(s => s.val > 0);

  return (
    <div
      className="h-1.5 w-24 mx-auto rounded-full overflow-hidden flex gap-px bg-slate-100"
      title={segs.map(s => `${s.label}: ${s.val}`).join(' · ')}
    >
      {segs.map(s => (
        <motion.div
          key={s.key}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          style={{ width: `${(s.val / total) * 100}%`, transformOrigin: 'right center' }}
          className={cn('h-full', s.cls)}
        />
      ))}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Debt Repayment Progress Micro-Bar                                          */
/* -------------------------------------------------------------------------- */

interface DebtProgressTrackProps {
  remainingBefore: number;
  appliedThisCycle: number;
}

export const DebtProgressTrack: React.FC<DebtProgressTrackProps> = ({
  remainingBefore,
  appliedThisCycle
}) => {
  if (remainingBefore <= 0) {
    return <span className="text-[10px] text-slate-300">تسویه</span>;
  }
  const ratio = Math.min(1, Math.max(0, appliedThisCycle / remainingBefore));
  const pct = Math.round(ratio * 100);
  return (
    <div className="w-24 mx-auto space-y-0.5">
      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <motion.div
          initial={{ scaleX: 0 }}
          animate={{ scaleX: ratio }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: 'right center' }}
          className="h-full w-full rounded-full bg-teal-600"
        />
      </div>
      <span className="text-[9.5px] font-mono tabular-nums text-slate-400 block">
        کسر {pct.toLocaleString('fa-IR')}٪ از کل
      </span>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* Animated Tactile Toggle Switch (RTL-safe)                                  */
/* -------------------------------------------------------------------------- */

interface TactileSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}

export const TactileSwitch: React.FC<TactileSwitchProps> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={e => {
      e.stopPropagation();
      onChange(!checked);
    }}
    className={cn(
      'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40',
      checked ? 'bg-indigo-600 justify-start' : 'bg-slate-200 justify-end'
    )}
  >
    <motion.span
      layout
      transition={{ type: 'spring', stiffness: 520, damping: 32 }}
      className="h-5 w-5 rounded-full bg-white shadow-sm block"
    />
  </button>
);

/* -------------------------------------------------------------------------- */
/* Step 2 Allocation Stacked Distribution Ribbon                              */
/* -------------------------------------------------------------------------- */

export interface AllocationSegment {
  key: 'net' | FinanceTransferBucketKey;
  label: string;
  amount: number;
  barClass: string;
  swatchClass: string;
}

interface AllocationRibbonProps {
  gross: number;
  segments: AllocationSegment[];
  activeKey: 'net' | FinanceTransferBucketKey | null;
  onHoverKey: (key: 'net' | FinanceTransferBucketKey | null) => void;
  onClickKey?: (key: 'net' | FinanceTransferBucketKey) => void;
}

export const AllocationRibbon: React.FC<AllocationRibbonProps> = ({
  gross,
  segments,
  activeKey,
  onHoverKey,
  onClickKey
}) => {
  const totalBase = Math.max(
    1,
    segments.reduce((acc, s) => acc + Math.max(0, s.amount), 0) || gross
  );

  const visibleSegments = segments.filter(s => s.amount > 0);

  return (
    <div className="space-y-2.5">
      <div className="h-4 w-full rounded-xl bg-slate-100 overflow-hidden flex gap-0.5 p-0.5">
        {visibleSegments.length === 0 ? (
          <div className="w-full h-full rounded-lg bg-slate-200/70" />
        ) : (
          visibleSegments.map(seg => {
            const pct = (seg.amount / totalBase) * 100;
            const isDimmed = activeKey !== null && activeKey !== seg.key;
            return (
              <motion.button
                key={seg.key}
                type="button"
                initial={{ opacity: 0.4, scaleX: 0 }}
                animate={{
                  opacity: isDimmed ? 0.35 : 1,
                  scaleX: 1
                }}
                transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                style={{ width: `${Math.max(pct, 1.5)}%`, transformOrigin: 'right center' }}
                onMouseEnter={() => onHoverKey(seg.key)}
                onMouseLeave={() => onHoverKey(null)}
                onClick={() => onClickKey?.(seg.key)}
                title={`${seg.label}: ${formatToman(seg.amount)} تومان (${pct.toFixed(1)}٪)`}
                className={cn(
                  'h-full rounded-md transition-opacity cursor-pointer focus:outline-none',
                  seg.barClass
                )}
              />
            );
          })
        )}
      </div>

      {/* Clean unboxed legend with typographic dots */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
        {visibleSegments.map(seg => {
          const pct = ((seg.amount / totalBase) * 100).toFixed(1);
          const isHighlighted = activeKey === seg.key;
          return (
            <button
              key={seg.key}
              type="button"
              onMouseEnter={() => onHoverKey(seg.key)}
              onMouseLeave={() => onHoverKey(null)}
              onClick={() => onClickKey?.(seg.key)}
              className={cn(
                'inline-flex items-center gap-1.5 transition-opacity cursor-pointer whitespace-nowrap',
                activeKey !== null && !isHighlighted ? 'opacity-40' : 'opacity-100'
              )}
            >
              <span className={cn('h-2.5 w-2.5 rounded-sm shrink-0', seg.swatchClass)} />
              <span className="font-bold text-slate-700">{seg.label}</span>
              <span className="font-mono tabular-nums text-slate-500">
                {Number(pct).toLocaleString('fa-IR')}٪
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
