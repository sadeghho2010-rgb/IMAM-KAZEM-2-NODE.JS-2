import React, { useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Clock,
  Building2,
  Phone,
  User,
  Copy,
  Check,
  SlidersHorizontal,
  ArrowUpLeft,
  CheckSquare
} from 'lucide-react';
import { cn } from '../../lib/utils';

export type ClassStatusKey =
  | 'recorded'
  | 'substitute'
  | 'cancelled'
  | 'holiday'
  | 'in_progress'
  | 'waiting'
  | 'missing';

export interface ClassStatusCardData {
  statusKey: ClassStatusKey;
  badgeText: string;
  shortLabel: string;
  description: string;
  isPaid: boolean;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  totalCount: number;
  substituteName: string;
  notes: string;
  elapsedPct?: number;
}

interface ClassStatusCardProps {
  prog: any;
  kind: 'academic' | 'counseling' | 'self_reporting';
  animIndex: number;
  isCompactView: boolean;
  selectedDate: string;
  st: ClassStatusCardData;
  teacherLabel: string;
  teacherInfo: { name: string; phone: string };
  repInfo: { name: string; phone: string };
  timeLabel: string;
  roomLabel: string;
  gradeLabel: string;
  isRepCopied: boolean;
  isTeacherCopied: boolean;
  onOpenRecord: () => void;
  onCopyTeacherPhone: (e: React.MouseEvent) => void;
  onCopyRepPhone: (e: React.MouseEvent) => void;
  onOpenQuickStatus: (e: React.MouseEvent) => void;
}

interface StatusVisualTheme {
  bayGradient: string;
  bayCaption: string;
  statusText: string;
  diamondBg: string;
  hoverBorder: string;
  hoverShadow: string;
  spotlightRgba: string;
  titleHover: string;
  softRowBg: string;
  softRowText: string;
}

const STATUS_THEMES: Record<ClassStatusKey, StatusVisualTheme> = {
  recorded: {
    bayGradient: 'bg-gradient-to-b from-[#065f46] via-[#047857] to-[#0f766e]',
    bayCaption: 'ثبت‌شده',
    statusText: 'text-emerald-700',
    diamondBg: 'bg-emerald-600',
    hoverBorder: 'hover:border-emerald-300',
    hoverShadow: 'hover:shadow-[0_18px_38px_-16px_rgba(4,120,87,0.34),0_4px_12px_-4px_rgba(15,23,42,0.08)]',
    spotlightRgba: 'rgba(16, 185, 129, 0.085)',
    titleHover: 'group-hover:text-emerald-800',
    softRowBg: 'bg-emerald-50/75',
    softRowText: 'text-emerald-900'
  },
  in_progress: {
    bayGradient: 'bg-gradient-to-b from-[#0369a1] via-[#0891b2] to-[#06b6d4]',
    bayCaption: 'در حال برگزاری',
    statusText: 'text-cyan-700',
    diamondBg: 'bg-cyan-600',
    hoverBorder: 'hover:border-cyan-300',
    hoverShadow: 'hover:shadow-[0_18px_38px_-16px_rgba(8,145,178,0.36),0_4px_12px_-4px_rgba(15,23,42,0.08)]',
    spotlightRgba: 'rgba(6, 182, 212, 0.09)',
    titleHover: 'group-hover:text-cyan-800',
    softRowBg: 'bg-cyan-50/80',
    softRowText: 'text-cyan-900'
  },
  waiting: {
    bayGradient: 'bg-gradient-to-b from-[#334155] via-[#475569] to-[#3b526b]',
    bayCaption: 'در حال انتظار',
    statusText: 'text-slate-600',
    diamondBg: 'bg-slate-500',
    hoverBorder: 'hover:border-slate-300',
    hoverShadow: 'hover:shadow-[0_18px_38px_-16px_rgba(71,85,105,0.3),0_4px_12px_-4px_rgba(15,23,42,0.08)]',
    spotlightRgba: 'rgba(71, 85, 105, 0.07)',
    titleHover: 'group-hover:text-indigo-800',
    softRowBg: 'bg-slate-100/80',
    softRowText: 'text-slate-700'
  },
  substitute: {
    bayGradient: 'bg-gradient-to-b from-[#3730a3] via-[#4338ca] to-[#4f46e5]',
    bayCaption: 'جایگزین',
    statusText: 'text-indigo-700',
    diamondBg: 'bg-indigo-600',
    hoverBorder: 'hover:border-indigo-300',
    hoverShadow: 'hover:shadow-[0_18px_38px_-16px_rgba(67,56,202,0.34),0_4px_12px_-4px_rgba(15,23,42,0.08)]',
    spotlightRgba: 'rgba(79, 70, 229, 0.085)',
    titleHover: 'group-hover:text-indigo-800',
    softRowBg: 'bg-indigo-50/80',
    softRowText: 'text-indigo-900'
  },
  cancelled: {
    bayGradient: 'bg-gradient-to-b from-[#78350f] via-[#b45309] to-[#d97706]',
    bayCaption: 'تعطیل',
    statusText: 'text-amber-700',
    diamondBg: 'bg-amber-600',
    hoverBorder: 'hover:border-amber-300',
    hoverShadow: 'hover:shadow-[0_18px_38px_-16px_rgba(180,83,9,0.32),0_4px_12px_-4px_rgba(15,23,42,0.08)]',
    spotlightRgba: 'rgba(217, 119, 6, 0.085)',
    titleHover: 'group-hover:text-amber-800',
    softRowBg: 'bg-amber-50/80',
    softRowText: 'text-amber-900'
  },
  holiday: {
    bayGradient: 'bg-gradient-to-b from-[#78350f] via-[#b45309] to-[#d97706]',
    bayCaption: 'تعطیل',
    statusText: 'text-amber-700',
    diamondBg: 'bg-amber-600',
    hoverBorder: 'hover:border-amber-300',
    hoverShadow: 'hover:shadow-[0_18px_38px_-16px_rgba(180,83,9,0.32),0_4px_12px_-4px_rgba(15,23,42,0.08)]',
    spotlightRgba: 'rgba(217, 119, 6, 0.085)',
    titleHover: 'group-hover:text-amber-800',
    softRowBg: 'bg-amber-50/80',
    softRowText: 'text-amber-900'
  },
  missing: {
    bayGradient: 'bg-gradient-to-b from-[#7f1d1d] via-[#991b1b] to-[#b91c1c]',
    bayCaption: 'عدم ثبت',
    statusText: 'text-red-700',
    diamondBg: 'bg-red-700',
    hoverBorder: 'hover:border-red-300',
    hoverShadow: 'hover:shadow-[0_18px_38px_-16px_rgba(153,27,27,0.34),0_4px_12px_-4px_rgba(15,23,42,0.08)]',
    spotlightRgba: 'rgba(185, 28, 28, 0.075)',
    titleHover: 'group-hover:text-red-800',
    softRowBg: 'bg-red-50/75',
    softRowText: 'text-red-900'
  }
};

const toFaDigits = (v: number | string) =>
  String(v).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

/** Subtle geometric Persian diamond lattice etched inside the jewel-toned bay. */
const JewelBayTexture: React.FC = () => (
  <svg
    className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]"
    viewBox="0 0 100 160"
    preserveAspectRatio="xMidYMid slice"
    fill="none"
    aria-hidden="true"
  >
    <path d="M50 -10L110 50L50 110L-10 50Z" stroke="white" strokeWidth="0.7" />
    <path d="M50 50L110 110L50 170L-10 110Z" stroke="white" strokeWidth="0.7" />
    <path d="M50 20L80 50L50 80L20 50Z" stroke="white" strokeWidth="0.5" strokeDasharray="3 3" />
    <path d="M50 80L80 110L50 140L20 110Z" stroke="white" strokeWidth="0.5" strokeDasharray="3 3" />
    <circle cx="50" cy="50" r="3" stroke="white" strokeWidth="0.6" />
    <circle cx="50" cy="110" r="3" stroke="white" strokeWidth="0.6" />
  </svg>
);

/** Luminous white 24-tick watchmaker dial rendered inside the emerald recorded bay. */
const LuminousDialGauge: React.FC<{ pct: number; size: number; delay: number }> = ({
  pct,
  size,
  delay
}) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const sw = size >= 62 ? 4.5 : 3.8;
  const center = size / 2;
  const r = center - sw - 3.5;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;
  const ticks = Array.from({ length: 24 });

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={`نرخ حضور ${toFaDigits(clamped)} درصد`}
    >
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.2)]">
        {ticks.map((_, i) => {
          const angle = (i * 15 * Math.PI) / 180;
          const isMajor = i % 6 === 0;
          const rOut = center - 0.5;
          const rIn = center - (isMajor ? 3 : 1.8);
          return (
            <line
              key={i}
              x1={center + rIn * Math.cos(angle)}
              y1={center + rIn * Math.sin(angle)}
              x2={center + rOut * Math.cos(angle)}
              y2={center + rOut * Math.sin(angle)}
              stroke="white"
              strokeOpacity={isMajor ? 0.65 : 0.25}
              strokeWidth={isMajor ? 1.15 : 0.65}
              strokeLinecap="round"
            />
          );
        })}

        <circle
          cx={center}
          cy={center}
          r={r}
          fill="rgba(255,255,255,0.08)"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth={sw}
        />

        <g transform={`rotate(-90 ${center} ${center})`}>
          <motion.circle
            cx={center}
            cy={center}
            r={r}
            fill="none"
            stroke="#ffffff"
            strokeWidth={sw}
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.78, delay: delay + 0.08, ease: [0.16, 1, 0.3, 1] }}
          />
        </g>
      </svg>

      <span
        className={cn(
          'absolute inset-0 flex items-center justify-center font-mono tabular-nums font-black text-white leading-none select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.25)]',
          size >= 62 ? 'text-[14px]' : 'text-[11.5px]'
        )}
      >
        {toFaDigits(clamped)}
        <span className={cn('text-emerald-200 font-bold mr-px', size >= 62 ? 'text-[9.5px]' : 'text-[8px]')}>٪</span>
      </span>
    </div>
  );
};

/** Luminous live pulse rings emblem inside the cyan in_progress bay. */
const LuminousLiveEmblem: React.FC<{ size: number; delay: number }> = ({ size, delay }) => (
  <div
    className="relative flex items-center justify-center shrink-0"
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <motion.span
      className="absolute inset-0.5 rounded-full border border-white/60 motion-reduce:hidden"
      initial={{ scale: 0.75, opacity: 0.75 }}
      animate={{ scale: 1.38, opacity: 0 }}
      transition={{ duration: 1.9, repeat: Infinity, ease: 'easeOut', delay }}
    />
    <motion.span
      className="absolute inset-1.5 rounded-full border border-cyan-100/50 motion-reduce:hidden"
      initial={{ scale: 0.85, opacity: 0.65 }}
      animate={{ scale: 1.3, opacity: 0 }}
      transition={{ duration: 1.9, repeat: Infinity, ease: 'easeOut', delay: delay + 0.65 }}
    />
    <svg viewBox="0 0 56 56" className="h-full w-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.2)]">
      <circle cx="28" cy="28" r="22" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.5)" strokeWidth="1.2" />
      <motion.path
        d="M19.5 22.5a11.5 11.5 0 0 0 0 11M36.5 22.5a11.5 11.5 0 0 1 0 11"
        stroke="#ffffff"
        strokeWidth="2.1"
        strokeLinecap="round"
        fill="none"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.5, delay: delay + 0.08 }}
      />
      <circle cx="28" cy="28" r="5" fill="#ffffff" />
      <circle cx="28" cy="28" r="2.2" fill="#0891b2" />
    </svg>
  </div>
);

/** Calm precision clock emblem inside the steel-slate waiting bay. */
const LuminousWaitingClockEmblem: React.FC<{ size: number; delay: number }> = ({ size, delay }) => (
  <div
    className="relative flex items-center justify-center shrink-0"
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg viewBox="0 0 56 56" className="h-full w-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.18)]">
      <circle cx="28" cy="28" r="22" fill="rgba(255,255,255,0.1)" stroke="rgba(255,255,255,0.38)" strokeWidth="1.2" />
      <circle cx="28" cy="28" r="15.5" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="0.9" strokeDasharray="3 3" />
      <motion.path
        d="M28 17.5V28L34.5 32"
        stroke="#ffffff"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.55, delay: delay + 0.06 }}
      />
      <circle cx="28" cy="28" r="2.2" fill="#e2e8f0" />
    </svg>
  </div>
);

/** Authoritative alert emblem inside the deep brick-red missing bay. */
const LuminousMissingEmblem: React.FC<{ size: number; delay: number }> = ({ size, delay }) => (
  <div
    className="relative flex items-center justify-center shrink-0"
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg viewBox="0 0 56 56" className="h-full w-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.22)]">
      <circle cx="28" cy="28" r="22" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.48)" strokeWidth="1.3" />
      <motion.path
        d="M28 17.5V30.5"
        stroke="#ffffff"
        strokeWidth="3"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.4, delay: delay + 0.05 }}
      />
      <motion.circle
        cx="28"
        cy="37"
        r="2.1"
        fill="#ffffff"
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.25, delay: delay + 0.3 }}
      />
    </svg>
  </div>
);

/** Luminous white interlocking orbital handover vector inside the indigo substitute bay. */
const LuminousOrbitEmblem: React.FC<{ size: number; delay: number }> = ({ size, delay }) => (
  <div
    className="relative flex items-center justify-center shrink-0 transition-transform duration-500 ease-out group-hover:rotate-180"
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg viewBox="0 0 56 56" className="h-full w-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.2)]">
      <circle cx="28" cy="28" r="22" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.4)" strokeWidth="1.2" />
      <motion.path
        d="M17.5 26A11 11 0 0 1 36 19.5"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.4"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.6, delay: delay + 0.05, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.path
        d="M36.5 14.5L36.5 20L31 20"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3, delay: delay + 0.35 }}
      />
      <motion.path
        d="M38.5 30A11 11 0 0 1 20 36.5"
        fill="none"
        stroke="#c7d2fe"
        strokeWidth="2.4"
        strokeLinecap="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.6, delay: delay + 0.14, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.path
        d="M19.5 41.5L19.5 36L25 36"
        fill="none"
        stroke="#c7d2fe"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3, delay: delay + 0.42 }}
      />
      <circle cx="28" cy="28" r="2.2" fill="#ffffff" />
    </svg>
  </div>
);

/** Luminous 8-point Persian Shamseh geometric seal inside the burnished bronze-amber bay. */
const LuminousShamsehSeal: React.FC<{ size: number; isPaid: boolean; delay: number }> = ({
  size,
  isPaid,
  delay
}) => (
  <div
    className="relative flex items-center justify-center shrink-0 transition-transform duration-700 ease-out group-hover:rotate-45"
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <svg viewBox="0 0 56 56" className="h-full w-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.2)]">
      <circle
        cx="28"
        cy="28"
        r="22"
        fill="rgba(255,255,255,0.12)"
        stroke={isPaid ? '#6ee7b7' : 'rgba(255,255,255,0.45)'}
        strokeWidth={isPaid ? 1.8 : 1.2}
      />
      <motion.rect
        x="18.5"
        y="18.5"
        width="19"
        height="19"
        rx="2"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.6"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.65, delay: delay + 0.04, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.rect
        x="18.5"
        y="18.5"
        width="19"
        height="19"
        rx="2"
        transform="rotate(45 28 28)"
        fill="none"
        stroke={isPaid ? '#a7f3d0' : '#fef3c7'}
        strokeWidth="1.6"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.65, delay: delay + 0.14, ease: [0.16, 1, 0.3, 1] }}
      />
      <circle cx="28" cy="28" r="5" fill={isPaid ? '#34d399' : '#ffffff'} fillOpacity="0.28" />
      <circle cx="28" cy="28" r="2.3" fill={isPaid ? '#a7f3d0' : '#ffffff'} />
    </svg>
  </div>
);

export const ClassStatusCard: React.FC<ClassStatusCardProps> = ({
  prog,
  kind,
  animIndex,
  isCompactView,
  selectedDate,
  st,
  teacherLabel,
  teacherInfo,
  repInfo,
  timeLabel,
  roomLabel,
  gradeLabel,
  isRepCopied,
  isTeacherCopied,
  onOpenRecord,
  onCopyTeacherPhone,
  onCopyRepPhone,
  onOpenQuickStatus
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const theme = STATUS_THEMES[st.statusKey];
  const totalAtt = st.presentCount + st.absentCount + st.lateCount;
  const presenceRate = totalAtt > 0 ? Math.round((st.presentCount / totalAtt) * 100) : 0;
  const presentPct = totalAtt > 0 ? (st.presentCount / totalAtt) * 100 : 0;
  const latePct = totalAtt > 0 ? (st.lateCount / totalAtt) * 100 : 0;
  const absentPct = totalAtt > 0 ? (st.absentCount / totalAtt) * 100 : 0;
  const elapsedPct = Math.max(0, Math.min(100, Math.round(st.elapsedPct ?? 0)));
  const staggerDelay = Math.min(animIndex * 0.024, 0.24);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);
    const nx = x / rect.width - 0.5;
    const ny = y / rect.height - 0.5;
    el.style.setProperty('--ry', `${(nx * 3.2).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${(-ny * 3.2).toFixed(2)}deg`);
  };

  const handleMouseLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  const renderBayEmblem = (size: number) => {
    if (st.statusKey === 'recorded') {
      return <LuminousDialGauge pct={presenceRate} size={size} delay={staggerDelay} />;
    }
    if (st.statusKey === 'in_progress') {
      return <LuminousLiveEmblem size={size} delay={staggerDelay} />;
    }
    if (st.statusKey === 'waiting') {
      return <LuminousWaitingClockEmblem size={size} delay={staggerDelay} />;
    }
    if (st.statusKey === 'substitute') {
      return <LuminousOrbitEmblem size={size} delay={staggerDelay} />;
    }
    if (st.statusKey === 'cancelled' || st.statusKey === 'holiday') {
      return <LuminousShamsehSeal size={size} isPaid={st.isPaid} delay={staggerDelay} />;
    }
    return <LuminousMissingEmblem size={size} delay={staggerDelay} />;
  };

  const renderJewelVisualBay = (widthClass: string, emblemSize: number) => (
    <div
      className={cn(
        'relative shrink-0 overflow-hidden flex flex-col items-center justify-center gap-1 px-1.5 py-2.5 text-white select-none',
        widthClass,
        theme.bayGradient
      )}
    >
      <JewelBayTexture />

      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/0 to-white/15"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -inset-y-6 -left-full w-1/2 rotate-12 bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 ease-out group-hover:translate-x-[420%] motion-reduce:hidden"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col items-center justify-center gap-1.5">
        {renderBayEmblem(emblemSize)}
        <span className="text-[9.5px] font-black tracking-tight text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)] text-center leading-tight px-0.5">
          {st.statusKey === 'cancelled' || st.statusKey === 'holiday'
            ? st.isPaid
              ? 'با حق‌الزحمه'
              : 'تعطیل'
            : theme.bayCaption}
        </span>
      </div>
    </div>
  );

  // =========================================================================
  // COMPACT MODE (DEFAULT) — Two-Tone Sculptural Academic Pass
  // =========================================================================
  if (isCompactView) {
    return (
      <motion.div
        ref={cardRef}
        layout="position"
        key={`${selectedDate}-${prog.id}`}
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        whileTap={{ scale: 0.986 }}
        transition={{
          layout: { type: 'spring', stiffness: 360, damping: 32 },
          opacity: { duration: 0.26, delay: staggerDelay },
          y: { type: 'spring', stiffness: 420, damping: 30 },
          scale: { duration: 0.18 }
        }}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          transform: 'perspective(900px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))'
        }}
        role="button"
        tabIndex={0}
        onClick={onOpenRecord}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenRecord();
          }
        }}
        className={cn(
          'group relative rounded-2xl bg-white border border-slate-200/85 overflow-hidden flex items-stretch text-right cursor-pointer',
          'shadow-[0_1px_2px_rgba(15,23,42,0.05),0_8px_22px_-12px_rgba(15,23,42,0.16),inset_0_1px_0_rgba(255,255,255,0.95)]',
          'transition-[border-color,box-shadow,transform] duration-250 ease-out will-change-transform motion-reduce:transform-none',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600',
          theme.hoverBorder,
          theme.hoverShadow
        )}
      >
        <div className="relative flex-1 min-w-0 flex flex-col justify-between">
          <div
            className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
            style={{
              background: `radial-gradient(240px circle at var(--mx, 60%) var(--my, 30%), ${theme.spotlightRgba}, transparent 68%)`
            }}
            aria-hidden="true"
          />

          <div className="relative z-10 p-3 pb-2 flex-1 flex flex-col justify-between gap-2">
            {/* Top Row: Time · Room */}
            <div className="flex items-center justify-between gap-1.5 text-[10px] leading-none">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className={cn('h-1.5 w-1.5 rotate-45 rounded-[1px] shrink-0', theme.diamondBg)}
                  aria-hidden="true"
                />
                <span
                  className="font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap"
                  title={timeLabel ? `ساعت برگزاری: ${timeLabel}` : 'ساعت برگزاری ثبت نشده'}
                >
                  {timeLabel || 'نامشخص'}
                </span>
              </div>

              {roomLabel && (
                <span
                  className="inline-flex items-center gap-0.5 text-slate-500 font-bold truncate"
                  title={`محل برگزاری: ${roomLabel}`}
                >
                  <Building2 size={9.5} className="shrink-0 text-slate-400" />
                  <span className="truncate">{roomLabel}</span>
                </span>
              )}
            </div>

            {/* Focal Title + Teacher & Copyable Phone */}
            <div className="space-y-0.5 min-w-0">
              <h4
                className={cn(
                  'text-[13.5px] font-black text-slate-900 transition-colors line-clamp-1 leading-snug',
                  theme.titleHover
                )}
                title={prog.title}
              >
                {prog.title}
              </h4>
              <p
                className="text-[11px] font-semibold text-slate-600 truncate"
                title={`${teacherLabel}: ${teacherInfo.name}`}
              >
                {teacherInfo.name}
              </p>
              <button
                type="button"
                onClick={onCopyTeacherPhone}
                title={teacherInfo.phone ? `کلیک برای کپی شماره مدرس: ${teacherInfo.phone}` : 'شماره همراهی برای مدرس ثبت نشده است'}
                className={cn(
                  'inline-flex items-center gap-1 max-w-full text-[10px] font-mono tabular-nums font-semibold rounded py-0.5 px-1 -mr-1 transition-colors cursor-pointer',
                  isTeacherCopied
                    ? 'text-emerald-700 bg-emerald-50 font-vazir font-bold'
                    : teacherInfo.phone
                    ? 'text-slate-400 hover:text-indigo-700 hover:bg-indigo-50/70'
                    : 'text-slate-300 font-vazir'
                )}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {isTeacherCopied ? (
                    <motion.span
                      key="copied-t"
                      initial={{ opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={{ duration: 0.16 }}
                      className="inline-flex items-center gap-1"
                    >
                      <Check size={10.5} className="shrink-0" />
                      <span>شماره کپی شد</span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="phone-t"
                      initial={{ opacity: 0, y: -3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 3 }}
                      transition={{ duration: 0.16 }}
                      className="inline-flex items-center gap-1 truncate"
                    >
                      <Phone size={9.5} className="shrink-0 opacity-75" />
                      <span dir="ltr" className="truncate">{teacherInfo.phone || 'بدون شماره'}</span>
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </div>

            {/* Live Compact Telemetry Strip */}
            <div className="min-h-[18px] flex flex-col justify-end">
              {st.statusKey === 'recorded' && (
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[10px] font-mono tabular-nums font-bold leading-none">
                    <span className="text-emerald-700">{toFaDigits(st.presentCount)}<span className="font-vazir font-medium text-slate-500"> ح</span></span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className={st.absentCount > 0 ? 'text-red-700' : 'text-slate-400'}>{toFaDigits(st.absentCount)}<span className="font-vazir font-medium text-slate-500"> غ</span></span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className={st.lateCount > 0 ? 'text-amber-700' : 'text-slate-400'}>{toFaDigits(st.lateCount)}<span className="font-vazir font-medium text-slate-500"> ت</span></span>
                  </div>
                  <div className="h-[3px] w-full rounded-full bg-slate-100 overflow-hidden flex">
                    {presentPct > 0 && (
                      <motion.div
                        className="h-full bg-emerald-600 origin-right"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.55, delay: staggerDelay + 0.08, ease: [0.16, 1, 0.3, 1] }}
                        style={{ width: `${presentPct}%` }}
                      />
                    )}
                    {latePct > 0 && (
                      <motion.div
                        className="h-full bg-amber-400 origin-right"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.55, delay: staggerDelay + 0.14, ease: [0.16, 1, 0.3, 1] }}
                        style={{ width: `${latePct}%` }}
                      />
                    )}
                    {absentPct > 0 && (
                      <motion.div
                        className="h-full bg-red-600 origin-right"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.55, delay: staggerDelay + 0.2, ease: [0.16, 1, 0.3, 1] }}
                        style={{ width: `${absentPct}%` }}
                      />
                    )}
                  </div>
                </div>
              )}

              {st.statusKey === 'in_progress' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-bold leading-none">
                    <span className="text-cyan-800">در حال برگزاری</span>
                    <span className="font-mono tabular-nums text-cyan-700">{toFaDigits(elapsedPct)}٪</span>
                  </div>
                  <div className="h-[3px] w-full rounded-full bg-cyan-100 overflow-hidden">
                    <motion.div
                      className="h-full bg-gradient-to-l from-cyan-500 to-sky-600 origin-right rounded-full"
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.6, delay: staggerDelay + 0.08, ease: [0.16, 1, 0.3, 1] }}
                      style={{ width: `${elapsedPct}%` }}
                    />
                  </div>
                </div>
              )}

              {st.statusKey === 'waiting' && (
                <p className="text-[10.5px] font-semibold text-slate-500 truncate">
                  {timeLabel ? 'در حال انتظار برای شروع کلاس' : 'ساعت برگزاری نامشخص'}
                </p>
              )}

              {st.statusKey === 'substitute' && (
                <p className="text-[10.5px] font-bold text-indigo-800 truncate" title={`جایگزین: ${st.substituteName}`}>
                  جایگزین: {st.substituteName}
                </p>
              )}

              {(st.statusKey === 'cancelled' || st.statusKey === 'holiday') && (
                <p className="text-[10.5px] font-bold text-amber-800 truncate" title={st.description}>
                  {st.description}
                </p>
              )}

              {st.statusKey === 'missing' && (
                <div className="flex items-center justify-between text-[10.5px] font-black text-red-700 group-hover:text-red-800 transition-colors">
                  <span>{kind === 'self_reporting' ? 'عدم ثبت خوداظهاری' : 'عدم ثبت · برای ثبت کلیک کنید'}</span>
                  <ArrowUpLeft size={13} className="transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:-translate-y-0.5 shrink-0" />
                </div>
              )}
            </div>
          </div>

          {/* Perforated Architectural Ticket Stub Footer */}
          <div className="relative z-10 px-3 py-1.5 bg-slate-50/75 border-t border-dashed border-slate-200/90 flex items-center justify-between gap-1.5">
            {kind !== 'self_reporting' ? (
              <button
                type="button"
                onClick={onCopyRepPhone}
                title={repInfo.phone ? `کلیک برای کپی شماره نماینده: ${repInfo.phone}` : 'شماره همراهی برای نماینده ثبت نشده است'}
                className={cn(
                  'min-w-0 inline-flex items-center gap-1 text-[10px] font-semibold transition-colors cursor-pointer rounded px-1 -mr-1 py-0.5',
                  isRepCopied
                    ? 'text-emerald-700 bg-emerald-50 font-bold'
                    : repInfo.phone
                    ? 'text-slate-600 hover:text-indigo-700 hover:bg-indigo-50/70'
                    : 'text-slate-400'
                )}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {isRepCopied ? (
                    <motion.span
                      key="copied-r"
                      initial={{ opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={{ duration: 0.16 }}
                      className="inline-flex items-center gap-1"
                    >
                      <Check size={10} className="shrink-0" />
                      <span className="truncate">کپی شد</span>
                    </motion.span>
                  ) : (
                    <motion.span
                      key="name-r"
                      initial={{ opacity: 0, y: -3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 3 }}
                      transition={{ duration: 0.16 }}
                      className="inline-flex items-center gap-1 min-w-0"
                    >
                      <User size={10} className="shrink-0 text-slate-400" />
                      <span className="truncate">{repInfo.name}</span>
                      {repInfo.phone && (
                        <Copy size={9} className="shrink-0 text-slate-300 group-hover:text-indigo-500 transition-colors" />
                      )}
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            ) : (
              <span className="text-[10px] font-bold text-emerald-700 truncate">خوداظهاری</span>
            )}

            <button
              type="button"
              onClick={onOpenQuickStatus}
              className="h-[22px] w-[22px] rounded-md text-slate-400 hover:text-slate-900 hover:bg-white hover:shadow-xs transition-all flex items-center justify-center shrink-0 cursor-pointer"
              title="تغییر سریع وضعیت"
              aria-label="تغییر سریع وضعیت"
            >
              <SlidersHorizontal size={12} />
            </button>
          </div>
        </div>

        {renderJewelVisualBay('w-[80px]', 48)}
      </motion.div>
    );
  }

  // =========================================================================
  // EXPANDED MODE — Executive Two-Tone Architectural Dossier Pass
  // =========================================================================
  return (
    <motion.div
      ref={cardRef}
      layout="position"
      key={`${selectedDate}-${prog.id}`}
      initial={{ opacity: 0, y: 14, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        layout: { type: 'spring', stiffness: 360, damping: 32 },
        opacity: { duration: 0.28, delay: staggerDelay },
        y: { type: 'spring', stiffness: 400, damping: 30 },
        scale: { duration: 0.2 }
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transform: 'perspective(1000px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))'
      }}
      className={cn(
        'group relative rounded-2xl bg-white border border-slate-200/85 overflow-hidden flex items-stretch text-right',
        'shadow-[0_2px_4px_rgba(15,23,42,0.05),0_12px_28px_-14px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)]',
        'transition-[border-color,box-shadow,transform] duration-250 ease-out will-change-transform motion-reduce:transform-none',
        theme.hoverBorder,
        theme.hoverShadow
      )}
    >
      <div className="relative flex-1 min-w-0 flex flex-col justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          style={{
            background: `radial-gradient(300px circle at var(--mx, 60%) var(--my, 30%), ${theme.spotlightRgba}, transparent 68%)`
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 p-[18px] pb-3.5 flex-1 flex flex-col justify-between gap-3.5">
          {/* Top Metadata Line */}
          <div className="flex items-center justify-between gap-2 text-[10.5px] leading-none">
            <div className="flex items-center gap-2 min-w-0 font-semibold text-slate-600">
              <span className={cn('h-2 w-2 rotate-45 rounded-[1px] shrink-0', theme.diamondBg)} aria-hidden="true" />
              <span className="inline-flex items-center gap-1 font-mono tabular-nums font-bold text-slate-800 whitespace-nowrap">
                <Clock size={11} className="text-slate-400 shrink-0" />
                <span>{timeLabel || 'ساعت نامشخص'}</span>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className={cn('inline-flex items-center gap-1 truncate', roomLabel ? 'text-slate-700' : 'text-slate-400')}>
                <Building2 size={11} className="text-slate-400 shrink-0" />
                <span className="truncate">{roomLabel || 'بدون کلاس'}</span>
              </span>
            </div>

            <span className={cn('text-[10.5px] font-black shrink-0 whitespace-nowrap', theme.statusText)}>
              {st.badgeText}
            </span>
          </div>

          {/* Hero Title + Grade Kicker */}
          <div className="space-y-0.5 min-w-0">
            <span className="text-[10.5px] font-bold text-slate-400 block">{gradeLabel}</span>
            <h4
              className={cn(
                'text-[16.5px] font-black text-slate-900 leading-snug line-clamp-1 transition-colors',
                theme.titleHover
              )}
              title={prog.title}
            >
              {prog.title}
            </h4>
          </div>

          {/* Clean 2-Column Contact Directory */}
          <div className={cn('pt-2.5 border-t border-slate-100 grid gap-2.5', kind !== 'self_reporting' ? 'grid-cols-2' : 'grid-cols-1')}>
            <div className="min-w-0 space-y-0.5">
              <span className="text-[10px] font-bold text-slate-400 block">{teacherLabel}</span>
              <span className="text-[12px] font-black text-slate-800 block truncate" title={teacherInfo.name}>
                {teacherInfo.name}
              </span>
              <button
                type="button"
                onClick={onCopyTeacherPhone}
                title={teacherInfo.phone ? `کلیک برای کپی شماره مدرس: ${teacherInfo.phone}` : 'شماره همراهی ثبت نشده'}
                className={cn(
                  'inline-flex items-center gap-1 px-1.5 -mr-1.5 py-0.5 rounded font-mono tabular-nums text-[10.5px] font-semibold transition-colors cursor-pointer',
                  isTeacherCopied
                    ? 'bg-emerald-50 text-emerald-700 font-vazir font-bold'
                    : teacherInfo.phone
                    ? 'text-slate-500 hover:bg-indigo-50/70 hover:text-indigo-700'
                    : 'text-slate-300 font-vazir'
                )}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {isTeacherCopied ? (
                    <motion.span key="c-t" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="inline-flex items-center gap-1">
                      <Check size={10.5} />
                      <span>کپی شد</span>
                    </motion.span>
                  ) : (
                    <motion.span key="p-t" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="inline-flex items-center gap-1">
                      <Phone size={10} className="opacity-70" />
                      <span dir="ltr">{teacherInfo.phone || 'ثبت‌نشده'}</span>
                    </motion.span>
                  )}
                </AnimatePresence>
              </button>
            </div>

            {kind !== 'self_reporting' && (
              <div className="min-w-0 space-y-0.5 pr-2.5 border-r border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 block">نماینده کلاس</span>
                <span className="text-[12px] font-black text-slate-800 block truncate" title={repInfo.name}>
                  {repInfo.name}
                </span>
                <button
                  type="button"
                  onClick={onCopyRepPhone}
                  title={repInfo.phone ? `کلیک برای کپی شماره نماینده: ${repInfo.phone}` : 'شماره همراهی ثبت نشده'}
                  className={cn(
                    'inline-flex items-center gap-1 px-1.5 -mr-1.5 py-0.5 rounded font-mono tabular-nums text-[10.5px] font-semibold transition-colors cursor-pointer',
                    isRepCopied
                      ? 'bg-emerald-50 text-emerald-700 font-vazir font-bold'
                      : repInfo.phone
                      ? 'text-slate-500 hover:bg-indigo-50/70 hover:text-indigo-700'
                      : 'text-slate-300 font-vazir'
                  )}
                >
                  <AnimatePresence mode="wait" initial={false}>
                    {isRepCopied ? (
                      <motion.span key="c-r" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="inline-flex items-center gap-1">
                        <Check size={10.5} />
                        <span>کپی شد</span>
                      </motion.span>
                    ) : (
                      <motion.span key="p-r" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="inline-flex items-center gap-1">
                        <Copy size={10} className="opacity-70" />
                        <span dir="ltr">{repInfo.phone || 'ثبت‌نشده'}</span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </button>
              </div>
            )}
          </div>

          {/* Telemetry Zone */}
          <div className="min-h-[24px] flex flex-col justify-end">
            {st.statusKey === 'recorded' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums font-bold">
                  <span className="text-emerald-700">{toFaDigits(st.presentCount)}<span className="font-vazir font-medium text-slate-500"> حاضر</span></span>
                  <span className={st.absentCount > 0 ? 'text-red-700' : 'text-slate-400'}>{toFaDigits(st.absentCount)}<span className="font-vazir font-medium text-slate-500"> غایب</span></span>
                  <span className={st.lateCount > 0 ? 'text-amber-700' : 'text-slate-400'}>{toFaDigits(st.lateCount)}<span className="font-vazir font-medium text-slate-500"> تاخیر</span></span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden flex">
                  {presentPct > 0 && (
                    <motion.div
                      className="h-full bg-emerald-600 origin-right"
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.55, delay: staggerDelay + 0.08, ease: [0.16, 1, 0.3, 1] }}
                      style={{ width: `${presentPct}%` }}
                    />
                  )}
                  {latePct > 0 && (
                    <motion.div
                      className="h-full bg-amber-400 origin-right"
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.55, delay: staggerDelay + 0.14, ease: [0.16, 1, 0.3, 1] }}
                      style={{ width: `${latePct}%` }}
                    />
                  )}
                  {absentPct > 0 && (
                    <motion.div
                      className="h-full bg-red-600 origin-right"
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.55, delay: staggerDelay + 0.2, ease: [0.16, 1, 0.3, 1] }}
                      style={{ width: `${absentPct}%` }}
                    />
                  )}
                </div>
              </div>
            )}

            {st.statusKey === 'in_progress' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-cyan-800">جلسه در حال برگزاری است</span>
                  <span className="font-mono tabular-nums text-cyan-700">{toFaDigits(elapsedPct)}٪ سپری‌شده</span>
                </div>
                <div className="h-2 w-full rounded-full bg-cyan-100 overflow-hidden">
                  <motion.div
                    className="h-full bg-gradient-to-l from-cyan-500 to-sky-600 origin-right rounded-full"
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.65, delay: staggerDelay + 0.08, ease: [0.16, 1, 0.3, 1] }}
                    style={{ width: `${elapsedPct}%` }}
                  />
                </div>
              </div>
            )}

            {st.statusKey === 'waiting' && (
              <div className={cn('py-1.5 px-2.5 rounded-lg text-xs font-bold', theme.softRowBg, theme.softRowText)}>
                {timeLabel ? 'در حال انتظار برای فرارسیدن ساعت شروع کلاس' : 'ساعت برگزاری برای این کلاس ثبت نشده است'}
              </div>
            )}

            {st.statusKey === 'substitute' && (
              <div className={cn('py-1.5 px-2.5 rounded-lg text-xs font-bold truncate', theme.softRowBg, theme.softRowText)} title={st.notes || st.substituteName}>
                استاد جایگزین: {st.substituteName}
              </div>
            )}

            {(st.statusKey === 'cancelled' || st.statusKey === 'holiday') && (
              <div className={cn('py-1.5 px-2.5 rounded-lg text-xs font-bold truncate', theme.softRowBg, theme.softRowText)} title={st.description}>
                {st.description}
              </div>
            )}

            {st.statusKey === 'missing' && (
              <div className={cn('py-1.5 px-2.5 rounded-lg text-xs font-bold', theme.softRowBg, theme.softRowText)}>
                {kind === 'self_reporting'
                  ? 'زمان جلسه پایان یافته و خوداظهاری طلاب ثبت نشده است'
                  : 'زمان کلاس پایان یافته و حضور و غیاب ثبت نشده است'}
              </div>
            )}
          </div>
        </div>

        {/* Perforated Action Stub Footer */}
        <div className="relative z-10 px-[18px] py-2.5 bg-slate-50/75 border-t border-dashed border-slate-200/90 flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenRecord}
            className="flex-1 py-2 px-3.5 rounded-xl text-xs font-black bg-[#101E3A] hover:bg-indigo-700 text-white shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
          >
            <CheckSquare size={13} className="shrink-0" />
            <span>{kind === 'self_reporting' ? 'مشاهده و مدیریت' : 'ثبت و ویرایش جلسه'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenQuickStatus}
            className="py-2 px-3 rounded-xl text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200/90 transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] shrink-0"
            title="تغییر سریع وضعیت"
          >
            <SlidersHorizontal size={12.5} className="shrink-0" />
            <span>وضعیت</span>
          </button>
        </div>
      </div>

      {renderJewelVisualBay('w-[96px]', 60)}
    </motion.div>
  );
};
