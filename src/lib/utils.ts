import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function normalizeDigits(input?: string | number | null): string {
  if (input === undefined || input === null) return '';
  const str = String(input);
  return str
    .replace(/[۰-۹]/g, d => String.fromCharCode(d.charCodeAt(0) - 1728))
    .replace(/[٠-٩]/g, d => String.fromCharCode(d.charCodeAt(0) - 1584));
}

export const WEEK_DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه', 'جمعه'];

export function getProgramDays(p: { day?: string; days?: string[] }): string[] {
  if (p.days && Array.isArray(p.days) && p.days.length > 0) {
    return p.days;
  }
  if (!p.day) return ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه'];
  const raw = p.day.trim();
  if (!raw) return ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه'];

  if (/شنبه\s*(تا|الی|-)\s*(پنج‌شنبه|پنجشنبه|۵شنبه|5شنبه)/i.test(raw)) {
    return ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه'];
  }
  if (/شنبه\s*(تا|الی|-)\s*(چهارشنبه|۴شنبه|4شنبه)|هر\s*روز|روزهای\s*درسی/i.test(raw)) {
    return ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه'];
  }

  const matched = WEEK_DAYS.filter(d => raw.includes(d));
  if (matched.length > 0) return matched;

  return [raw];
}

export function normalizeWeekday(day?: string | null): string {
  if (!day) return '';
  const cleaned = String(day)
    .trim()
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ');
  for (const wd of WEEK_DAYS) {
    const wdClean = wd.replace(/\u200c/g, ' ').replace(/\s+/g, ' ');
    if (cleaned === wdClean) return wd;
  }
  if (cleaned === 'سه شنبه') return 'سه‌شنبه';
  if (cleaned === 'پنج شنبه' || cleaned === 'پنجشنبه') return 'پنج‌شنبه';
  if (cleaned === 'یک شنبه' || cleaned === 'یکشنبه') return 'یکشنبه';
  if (cleaned === 'دو شنبه' || cleaned === 'دوشنبه') return 'دوشنبه';
  if (cleaned === 'چهار شنبه' || cleaned === 'چهارشنبه') return 'چهارشنبه';
  return String(day).trim();
}

export function getProgramRoomForDay(
  p: { madrasRoom?: string; classroom?: string; dailyMadrasRooms?: Record<string, string> },
  day?: string | null
): string {
  const defaultRoom = (p.madrasRoom || p.classroom || '').trim();
  if (!p.dailyMadrasRooms || typeof p.dailyMadrasRooms !== 'object') {
    return defaultRoom;
  }
  if (!day) return defaultRoom;

  if (typeof p.dailyMadrasRooms[day] === 'string' && p.dailyMadrasRooms[day].trim()) {
    return p.dailyMadrasRooms[day].trim();
  }

  const targetNorm = normalizeWeekday(day);
  for (const [k, v] of Object.entries(p.dailyMadrasRooms)) {
    if (normalizeWeekday(k) === targetNorm && typeof v === 'string' && v.trim()) {
      return v.trim();
    }
  }
  return defaultRoom;
}

export function getProgramUniqueRooms(
  p: { day?: string; days?: string[]; madrasRoom?: string; classroom?: string; dailyMadrasRooms?: Record<string, string> }
): string[] {
  const days = getProgramDays(p);
  const rooms = new Set<string>();
  const defaultRoom = (p.madrasRoom || p.classroom || '').trim();
  if (p.dailyMadrasRooms && typeof p.dailyMadrasRooms === 'object' && Object.keys(p.dailyMadrasRooms).length > 0) {
    days.forEach((d) => {
      const r = getProgramRoomForDay(p, d);
      if (r) rooms.add(r);
    });
    if (rooms.size === 0 && defaultRoom) rooms.add(defaultRoom);
  } else if (defaultRoom) {
    rooms.add(defaultRoom);
  }
  return Array.from(rooms);
}

export function hasPerDayDifferentRooms(
  p: { day?: string; days?: string[]; madrasRoom?: string; classroom?: string; dailyMadrasRooms?: Record<string, string> }
): boolean {
  if (!p.dailyMadrasRooms || typeof p.dailyMadrasRooms !== 'object') return false;
  const days = getProgramDays(p);
  const perDayValues = days
    .map((d) => getProgramRoomForDay(p, d))
    .filter(Boolean);
  if (perDayValues.length <= 1) return false;
  return new Set(perDayValues).size > 1;
}

export function getProgramRoomsSummary(
  p: { day?: string; days?: string[]; madrasRoom?: string; classroom?: string; dailyMadrasRooms?: Record<string, string> }
): string {
  const defaultRoom = (p.madrasRoom || p.classroom || '').trim();
  if (!p.dailyMadrasRooms || typeof p.dailyMadrasRooms !== 'object' || Object.keys(p.dailyMadrasRooms).length === 0) {
    return defaultRoom;
  }
  const days = getProgramDays(p);
  const dayRooms: Array<{ day: string; room: string }> = [];
  days.forEach((d) => {
    const r = getProgramRoomForDay(p, d);
    if (r) dayRooms.push({ day: d, room: r });
  });
  if (dayRooms.length === 0) return defaultRoom;
  const uniqueRooms = Array.from(new Set(dayRooms.map((x) => x.room)));
  if (uniqueRooms.length === 1) return uniqueRooms[0];
  return dayRooms.map((x) => `${x.day}: ${x.room}`).join(' | ');
}

export function normalizeGrade(val?: string | number | null): string {
  if (val === undefined || val === null) return '';
  const str = String(val).trim();
  if (!str) return '';
  
  // Convert Persian/Arabic digits to English digits
  const englishDigits = str
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632));
  
  // Extract number if present
  const match = englishDigits.match(/\d+/);
  if (match) return match[0];
  
  // Words mapping
  const lower = str.toLowerCase();
  if (lower.includes('اول') || lower.includes('یک')) return '1';
  if (lower.includes('دوم') || lower.includes('دو')) return '2';
  if (lower.includes('سوم') || lower.includes('سه')) return '3';
  if (lower.includes('چهارم') || lower.includes('چهار')) return '4';
  if (lower.includes('پنجم') || lower.includes('پنج')) return '5';
  if (lower.includes('ششم') || lower.includes('شش')) return '6';
  if (lower.includes('هفتم') || lower.includes('هفت')) return '7';
  if (lower.includes('هشتم') || lower.includes('هشت')) return '8';
  if (lower.includes('نهم') || lower.includes('نه')) return '9';
  if (lower.includes('دهم') || lower.includes('ده')) return '10';
  if (lower.includes('یازدهم') || lower.includes('یازده')) return '11';
  if (lower.includes('دوازدهم') || lower.includes('دوازده')) return '12';
  
  return str;
}

export function isSameGrade(g1?: string | number | null, g2?: string | number | null): boolean {
  if (g1 === g2) return true;
  if (!g1 || !g2) return false;
  
  const norm1 = normalizeGrade(g1);
  const norm2 = normalizeGrade(g2);
  if (norm1 && norm2 && norm1 === norm2) return true;

  const str1 = String(g1).trim();
  const str2 = String(g2).trim();
  return str1 === str2 || str1.includes(str2) || str2.includes(str1);
}

export function matchesGradeFilter(itemGrade?: string | number | null, filterValue?: string | number | null): boolean {
  if (!filterValue || filterValue === 'all' || filterValue === 'همه' || filterValue === 'ALL') return true;
  if (!itemGrade) return false;
  
  return isSameGrade(itemGrade, filterValue);
}

export function formatGradeLabel(val?: string | number | null): string {
  if (!val) return 'پایه نامشخص';
  const norm = normalizeGrade(val);
  if (norm && /^\d+$/.test(norm)) {
    return `پایه ${norm}`;
  }
  return String(val).trim();
}

const PERSIAN_SURNAME_PREFIXES = new Set([
  'آل', 'بن', 'بنی', 'پور', 'میر', 'سادات', 'عبد'
]);

const PERSIAN_SURNAME_SUFFIXES = new Set([
  'نژاد', 'زاده', 'پور', 'نیا', 'آبادی', 'آباد', 'فر', 'فرد', 'مقدم', 'منش',
  'دوست', 'خواه', 'بیگی', 'خانی', 'تبار', 'ثانی', 'نسب', 'بخش', 'زاد',
  'پناه', 'سیرت', 'شعار', 'صفت', 'الدین', 'الله'
]);

const PLACEHOLDER_STUDENT_NAMES = new Set([
  '', 'نامشخص', 'طلبه', 'طلبه گرامی', 'ناشناس', '---', '-'
]);

function normalizeFaNameSortText(str: string): string {
  return str
    .replace(/\u200c/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/أ|إ|آ/g, 'ا')
    .trim();
}

export interface StudentNameLike {
  name?: string | null;
  fullName?: string | null;
  studentName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

/**
 * Split a student's raw stored name into { firstName, lastName, suffix } without mutating storage.
 * Explicit firstName/lastName fields always take precedence when both are present.
 */
export function splitStudentNameParts(
  input?: StudentNameLike | string | null
): { firstName: string; lastName: string; suffix: string } {
  if (!input) return { firstName: '', lastName: '', suffix: '' };

  if (typeof input === 'object') {
    const fn = String(input.firstName || '').trim();
    const ln = String(input.lastName || '').trim();
    if (ln && fn) {
      return { firstName: fn, lastName: ln, suffix: '' };
    }
    const rawFallback = String(input.name || input.fullName || input.studentName || '').trim();
    if (!rawFallback) {
      return { firstName: fn, lastName: ln, suffix: '' };
    }
    const split = splitStudentNameParts(rawFallback);
    if (ln && !split.lastName) {
      return { firstName: fn || split.firstName, lastName: ln, suffix: split.suffix };
    }
    if (fn && !split.firstName) {
      return { firstName: fn, lastName: ln || split.lastName, suffix: split.suffix };
    }
    return split;
  }

  let raw = String(input).trim().replace(/\s+/g, ' ');
  if (!raw || PLACEHOLDER_STUDENT_NAMES.has(raw)) {
    return { firstName: raw, lastName: '', suffix: '' };
  }

  let suffix = '';
  const parenMatch = raw.match(/^(.*?)\s*(\([^()]*\))\s*$/);
  if (parenMatch && parenMatch[1].trim()) {
    raw = parenMatch[1].trim();
    suffix = ` ${parenMatch[2].trim()}`;
  }

  const parts = raw.split(' ').filter(Boolean);
  if (parts.length <= 1) {
    return { firstName: raw, lastName: '', suffix };
  }
  if (parts.length === 2) {
    return { firstName: parts[0], lastName: parts[1], suffix };
  }

  const lastWord = parts[parts.length - 1];
  const prevWord = parts[parts.length - 2];
  const prevNorm = normalizeFaNameSortText(prevWord);
  const lastNorm = normalizeFaNameSortText(lastWord);

  if (PERSIAN_SURNAME_SUFFIXES.has(lastNorm) || PERSIAN_SURNAME_PREFIXES.has(prevNorm)) {
    return {
      firstName: parts.slice(0, -2).join(' '),
      lastName: `${prevWord} ${lastWord}`,
      suffix
    };
  }

  return {
    firstName: parts.slice(0, -1).join(' '),
    lastName: lastWord,
    suffix
  };
}

/**
 * Format a student's name for UI display and exports as "نام‌خانوادگی نام" (e.g. "اسدی ابوالفضل").
 * Never mutates stored records.
 */
export function formatStudentDisplayName(
  input?: StudentNameLike | string | null,
  fallback = ''
): string {
  if (!input) return fallback;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return fallback;
    if (PLACEHOLDER_STUDENT_NAMES.has(trimmed)) return trimmed;
    const { firstName, lastName, suffix } = splitStudentNameParts(trimmed);
    const core = lastName && firstName ? `${lastName} ${firstName}` : (lastName || firstName || trimmed);
    return `${core}${suffix}`;
  }
  const { firstName, lastName, suffix } = splitStudentNameParts(input);
  if (lastName && firstName) return `${lastName} ${firstName}${suffix}`;
  const single = lastName || firstName || String(input.name || input.fullName || input.studentName || '').trim();
  return single ? `${single}${suffix}` : fallback;
}

/**
 * Sort comparator for students by Persian alphabetical order: lastName first, then firstName.
 */
export function compareStudentsByLastName(
  a?: StudentNameLike | string | null,
  b?: StudentNameLike | string | null
): number {
  const pa = splitStudentNameParts(a);
  const pb = splitStudentNameParts(b);
  const keyA = `${pa.lastName || pa.firstName} ${pa.firstName}`.trim();
  const keyB = `${pb.lastName || pb.firstName} ${pb.firstName}`.trim();
  return normalizeFaNameSortText(keyA).localeCompare(normalizeFaNameSortText(keyB), 'fa', { sensitivity: 'base' });
}

/**
 * Resolve a student's surname-first display name from an authoritative Student list when available.
 */
export function resolveStudentDisplayNameFromList(
  students: ReadonlyArray<any> | null | undefined,
  studentId?: string | null,
  fallbackName?: string | null,
  defaultFallback = 'طلبه'
): string {
  const cleanId = String(studentId || '').trim();
  if (cleanId && Array.isArray(students)) {
    const matched = students.find(
      (s: any) =>
        s &&
        (String(s.id || '').trim() === cleanId ||
          String(s.studentCode || '').trim() === cleanId ||
          String(s.nationalId || '').trim() === cleanId)
    );
    if (matched) {
      return formatStudentDisplayName(matched, defaultFallback);
    }
  }
  if (fallbackName && String(fallbackName).trim()) {
    return formatStudentDisplayName(String(fallbackName), defaultFallback);
  }
  return defaultFallback;
}
