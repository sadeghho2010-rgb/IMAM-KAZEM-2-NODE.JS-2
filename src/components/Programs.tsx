import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useMasterPin } from '../context/MasterPinContext';
import { 
  Plus, 
  Calendar, 
  Clock, 
  User, 
  Trash2, 
  Users,
  Search,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  GitFork,
  Edit3,
  BookOpen,
  MessageSquare,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Printer,
  Download,
  CheckCircle2,
  Layers,
  HelpCircle,
  Eye,
  EyeOff,
  DoorOpen,
  Copy,
  UserCheck,
  GraduationCap,
  Check,
  X,
  PhoneCall,
  AlertTriangle,
  Loader2,
  RotateCcw,
  Archive,
  ShieldAlert,
  UserX,
  MoreVertical,
  LayoutGrid,
  Rows3
} from 'lucide-react';
import { Program, Student, Enrollment, MadrasRoom, Teacher, DiscussionGroup, CurriculumSubject, CurriculumBook, CurriculumChapter } from '../types';
import { localDb } from '../lib/localDb';
import { StudentCourseProgressService } from '../services/StudentCourseProgressService';
import { dispatchDatabaseToast } from '../lib/databaseToast';
import { useMentor, getStudentMentorKey } from '../context/MentorContext';
import { useAuth } from '../context/AuthContext';
import { cn, WEEK_DAYS, getProgramDays, getProgramRoomForDay, getProgramRoomsSummary, formatStudentDisplayName, compareStudentsByLastName } from '../lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { exportElementToPdf } from '../lib/pdfExport';
import { exportElementToImage } from '../lib/imageExport';
import { GradeAwareStudentPicker, normalizeGradeKey } from './programs/GradeAwareStudentPicker';
import { SearchableTeacherSelect, normalizeTeacherSearchText } from './programs/SearchableTeacherSelect';
import { useIsAdminMobile } from './admin/mobile/AdminMobileContext';
import { MobileSectionHeader, MobileHorizontalTabs, MobileSearchFilterBar } from './admin/mobile/MobileModulePrimitives';
import { StudentAvatar } from './common/StudentAvatar';

export const GRADE_FILTER_OPTIONS = [
  { id: 'all', label: 'نمایش کلیه پایه‌ها' },
  { id: 'پایه 7', label: 'پایه 7' },
  { id: 'پایه 8', label: 'پایه 8' },
  { id: 'پایه 9', label: 'پایه 9' },
  { id: 'پایه 10', label: 'پایه 10' },
  { id: 'پایه 11', label: 'پایه 11' },
];

export const CLASS_TIME_PRESETS = [
  '۰۷:۰۰ الی ۰۸:۰۰',
  '۰۸:۰۰ الی ۰۹:۰۰',
  '۰۸:۰۰ الی ۱۰:۰۰',
  '۰۹:۰۰ الی ۱۰:۰۰',
  '۱۰:۰۰ الی ۱۱:۰۰',
  '۱۰:۰۰ الی ۱۲:۰۰',
  '۱۱:۰۰ الی ۱۲:۰۰',
  '۱۲:۰۰ الی ۱۳:۰۰',
  '۱۳:۰۰ الی ۱۴:۰۰',
  '۱۴:۰۰ الی ۱۵:۰۰',
  '۱۴:۰۰ الی ۱۶:۰۰',
  '۱۵:۰۰ الی ۱۶:۰۰',
  '۱۶:۰۰ الی ۱۷:۰۰'
];

export const START_HOURS_ALLOWED = [
  '07:00',
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00'
];

export const END_HOURS_ALLOWED = [
  '08:00',
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00'
];

export const DISCUSSION_GROUP_PALETTES = [
  {
    bg: 'bg-emerald-950/85',
    border: 'border-emerald-400',
    text: 'text-emerald-50',
    badge: 'bg-emerald-400/25 text-emerald-200 border-emerald-400/60',
    dot: 'bg-emerald-400',
    gradeText: 'text-emerald-300',
  },
  {
    bg: 'bg-amber-950/85',
    border: 'border-amber-400',
    text: 'text-amber-50',
    badge: 'bg-amber-400/25 text-amber-200 border-amber-400/60',
    dot: 'bg-amber-400',
    gradeText: 'text-amber-300',
  },
  {
    bg: 'bg-sky-950/85',
    border: 'border-sky-400',
    text: 'text-sky-50',
    badge: 'bg-sky-400/25 text-sky-200 border-sky-400/60',
    dot: 'bg-sky-400',
    gradeText: 'text-sky-300',
  },
  {
    bg: 'bg-rose-950/85',
    border: 'border-rose-400',
    text: 'text-rose-50',
    badge: 'bg-rose-400/25 text-rose-200 border-rose-400/60',
    dot: 'bg-rose-400',
    gradeText: 'text-rose-300',
  },
  {
    bg: 'bg-purple-950/85',
    border: 'border-purple-400',
    text: 'text-purple-50',
    badge: 'bg-purple-400/25 text-purple-200 border-purple-400/60',
    dot: 'bg-purple-400',
    gradeText: 'text-purple-300',
  },
  {
    bg: 'bg-teal-950/85',
    border: 'border-teal-400',
    text: 'text-teal-50',
    badge: 'bg-teal-400/25 text-teal-200 border-teal-400/60',
    dot: 'bg-teal-400',
    gradeText: 'text-teal-300',
  },
  {
    bg: 'bg-orange-950/85',
    border: 'border-orange-400',
    text: 'text-orange-50',
    badge: 'bg-orange-400/25 text-orange-200 border-orange-400/60',
    dot: 'bg-orange-400',
    gradeText: 'text-orange-300',
  },
  {
    bg: 'bg-fuchsia-950/85',
    border: 'border-fuchsia-400',
    text: 'text-fuchsia-50',
    badge: 'bg-fuchsia-400/25 text-fuchsia-200 border-fuchsia-400/60',
    dot: 'bg-fuchsia-400',
    gradeText: 'text-fuchsia-300',
  }
];

export const UNASSIGNED_PALETTE = {
  bg: 'bg-slate-900/85',
  border: 'border-slate-500',
  text: 'text-slate-200',
  badge: 'bg-slate-700/60 text-slate-300 border-slate-600',
  dot: 'bg-slate-400',
  gradeText: 'text-slate-400',
};

export const SUBJECT_CATEGORY_OPTIONS = ['اصول', 'فقه', 'فلسفه', 'سایر'] as const;

export const SUBJECT_BOOKS_MAP: Record<'اصول' | 'فقه' | 'فلسفه', string[]> = {
  'اصول': [
    'رسائل',
    'حلقه ثالثه',
    'کفایه',
    'سایر'
  ],
  'فقه': [
    'مکاسب',
    'سایر'
  ],
  'فلسفه': [
    'بدایة الحکمة',
    'نهایة الحکمة',
    'شرح منظومه',
    'اشارات و تنبیهات',
    'اسفار اربعه',
    'سایر'
  ]
};

export function cleanTeacherName(name: string): string {
  if (!name) return '';
  return normalizeTeacherSearchText(name)
    .replace(/^(استاد|حجت\s*الاسلام\s*و\s*المسلمین|حجت\s*الاسلام|حضرت\s*ایت\s*الله|ایت\s*الله|دکتر|مهندس|جناب\s*اقای|اقای|شیخ|سید)\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTimeStr(timeStr?: string): string {
  if (!timeStr) return '';
  const eng = timeStr
    .replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
    .replace(/[٠-٩]/g, d => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
    .trim();
  const parts = eng.split(':');
  if (parts.length >= 2) {
    const hh = parts[0].padStart(2, '0');
    const mm = parts[1].padStart(2, '0');
    return `${hh}:${mm}`;
  }
  return eng;
}

export function extractProgramTimeRange(prog: { time?: string; startTime?: string; endTime?: string }): { startTime: string; endTime: string } | null {
  if (prog.time) {
    const eng = prog.time
      .replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
      .replace(/[٠-٩]/g, d => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
      .replace(/：/g, ':');
    const match = eng.match(/(\d{1,2}:\d{2})(?::\d{2})?\s*(?:الی|تا|-|–|—|to)\s*(\d{1,2}:\d{2})(?::\d{2})?/i);
    if (match) {
      return {
        startTime: normalizeTimeStr(match[1]),
        endTime: normalizeTimeStr(match[2])
      };
    }
  }
  if (prog.startTime && prog.endTime) {
    const s = normalizeTimeStr(prog.startTime);
    const e = normalizeTimeStr(prog.endTime);
    if (s && e) return { startTime: s, endTime: e };
  }
  return null;
}

function parseMinutesFromHHMM(hhmm: string): number | null {
  const norm = normalizeTimeStr(hhmm);
  const m = norm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = parseInt(m[1], 10);
  const min = parseInt(m[2], 10);
  if (isNaN(h) || isNaN(min)) return null;
  return h * 60 + min;
}

export function isTimeSlotOverlapping(start1: string, end1: string, start2: string, end2: string): boolean {
  if (!start1 || !end1 || !start2 || !end2) return false;
  const s1 = parseMinutesFromHHMM(start1);
  const e1 = parseMinutesFromHHMM(end1);
  const s2 = parseMinutesFromHHMM(start2);
  const e2 = parseMinutesFromHHMM(end2);
  if (s1 === null || e1 === null || s2 === null || e2 === null) {
    return (start1 < end2) && (start2 < end1);
  }
  return (s1 < e2) && (s2 < e1);
}

export interface TeacherConflictInfo {
  teacherName: string;
  programTitle: string;
  grade?: string;
  day: string;
  time: string;
}

export function getConflictingTeachers(
  allPrograms: Program[],
  targetDays: string[],
  targetTime: string,
  excludeProgramId?: string
): Map<string, TeacherConflictInfo[]> {
  const conflictMap = new Map<string, TeacherConflictInfo[]>();
  if (!targetDays || targetDays.length === 0 || !targetTime) return conflictMap;

  const targetRange = extractProgramTimeRange({ time: targetTime });
  if (!targetRange) return conflictMap;

  for (const prog of allPrograms) {
    if (!prog || prog.isDeleted === true || prog.status === 'deleted' || prog.status === 'inactive' || Boolean((prog as any).deletedAt)) continue;
    if (excludeProgramId && prog.id === excludeProgramId) continue;
    const teacherName = (prog.teacher || '').trim();
    if (!teacherName) continue;

    const progDays = getProgramDays(prog);
    const sharedDays = targetDays.filter(d => progDays.includes(d));
    if (sharedDays.length === 0) continue;

    const progRange = extractProgramTimeRange(prog);
    if (!progRange) continue;

    if (isTimeSlotOverlapping(targetRange.startTime, targetRange.endTime, progRange.startTime, progRange.endTime)) {
      const existingList = conflictMap.get(teacherName) || [];
      existingList.push({
        teacherName,
        programTitle: prog.title,
        grade: prog.grade,
        day: sharedDays.join(' و '),
        time: prog.time || `${progRange.startTime} - ${progRange.endTime}`
      });
      conflictMap.set(teacherName, existingList);
    }
  }

  return conflictMap;
}

export function getTeacherConflictForTeacher(
  teacher: Teacher,
  conflictMap: Map<string, TeacherConflictInfo[]>
): TeacherConflictInfo | null {
  const tFull = normalizeTeacherSearchText(teacher.fullName || '');
  const tName = normalizeTeacherSearchText(teacher.name || '');
  const tCleanFull = cleanTeacherName(teacher.fullName || '');
  const tCleanName = cleanTeacherName(teacher.name || '');

  for (const [busyName, list] of conflictMap.entries()) {
    const bNorm = normalizeTeacherSearchText(busyName);
    const bClean = cleanTeacherName(busyName);
    if (
      (tFull && tFull === bNorm) ||
      (tName && tName === bNorm) ||
      (tCleanFull && bClean && tCleanFull === bClean) ||
      (tCleanName && bClean && tCleanName === bClean)
    ) {
      return list[0] || null;
    }
  }
  return null;
}

export function isTeacherConflicting(teacher: Teacher, conflictMap: Map<string, TeacherConflictInfo[]>): boolean {
  return getTeacherConflictForTeacher(teacher, conflictMap) !== null;
}

export function getTeacherConflictDetails(targetTeacherName: string, conflictMap: Map<string, TeacherConflictInfo[]>): TeacherConflictInfo | null {
  if (!targetTeacherName || targetTeacherName === '__OTHER__') return null;
  const targetNorm = normalizeTeacherSearchText(targetTeacherName);
  const targetClean = cleanTeacherName(targetTeacherName);

  for (const [busyName, list] of conflictMap.entries()) {
    const bNorm = normalizeTeacherSearchText(busyName);
    const bClean = cleanTeacherName(busyName);
    if (
      (targetNorm && targetNorm === bNorm) ||
      (targetClean && bClean && targetClean === bClean)
    ) {
      return list[0] || null;
    }
  }
  return null;
}

export interface ClassroomConflictInfo {
  roomName: string;
  programTitle: string;
  grade?: string;
  day: string;
  time: string;
}

export function getConflictingClassrooms(
  allPrograms: Program[],
  targetDays: string[],
  targetTime: string,
  excludeProgramId?: string
): Map<string, ClassroomConflictInfo[]> {
  const conflictMap = new Map<string, ClassroomConflictInfo[]>();
  if (!targetDays || targetDays.length === 0 || !targetTime) return conflictMap;

  const targetRange = extractProgramTimeRange({ time: targetTime });
  if (!targetRange) return conflictMap;

  for (const prog of allPrograms) {
    if (!prog || prog.isDeleted === true || prog.status === 'deleted' || prog.status === 'inactive' || Boolean((prog as any).deletedAt)) continue;
    if (excludeProgramId && prog.id === excludeProgramId) continue;

    const progDays = getProgramDays(prog);
    const sharedDays = targetDays.filter(d => progDays.includes(d));
    if (sharedDays.length === 0) continue;

    const progRange = extractProgramTimeRange(prog);
    if (!progRange) continue;

    if (isTimeSlotOverlapping(targetRange.startTime, targetRange.endTime, progRange.startTime, progRange.endTime)) {
      const daysByRoom = new Map<string, string[]>();
      for (const d of sharedDays) {
        const roomOnDay = getProgramRoomForDay(prog, d);
        if (!roomOnDay || roomOnDay === '__OTHER__') continue;
        const arr = daysByRoom.get(roomOnDay) || [];
        arr.push(d);
        daysByRoom.set(roomOnDay, arr);
      }

      for (const [roomName, daysArr] of daysByRoom.entries()) {
        const existingList = conflictMap.get(roomName) || [];
        existingList.push({
          roomName,
          programTitle: prog.title,
          grade: prog.grade,
          day: daysArr.join(' و '),
          time: prog.time || `${progRange.startTime} - ${progRange.endTime}`
        });
        conflictMap.set(roomName, existingList);
      }
    }
  }

  return conflictMap;
}

export function getConflictingClassroomsByDay(
  allPrograms: Program[],
  targetDays: string[],
  targetTime: string,
  excludeProgramId?: string
): Record<string, Map<string, ClassroomConflictInfo[]>> {
  const result: Record<string, Map<string, ClassroomConflictInfo[]>> = {};
  for (const day of targetDays) {
    result[day] = getConflictingClassrooms(allPrograms, [day], targetTime, excludeProgramId);
  }
  return result;
}

function normalizeRoomKey(val?: string): string {
  return normalizeTeacherSearchText(val || '');
}

function stripRoomFloorPrefix(val: string): string {
  return val
    .replace(/^(طبقه\s*(همکف|اول|دوم|سوم|چهارم|زیرزمین))\s*-\s*/i, '')
    .trim();
}

export function getClassroomConflictForRoom(
  room: MadrasRoom,
  conflictMap: Map<string, ClassroomConflictInfo[]>
): ClassroomConflictInfo | null {
  const rName = normalizeRoomKey(room.name);
  const rNameStripped = normalizeRoomKey(stripRoomFloorPrefix(room.name || ''));
  const rCode = normalizeRoomKey(room.code);

  for (const [busyName, list] of conflictMap.entries()) {
    const bNorm = normalizeRoomKey(busyName);
    const bStripped = normalizeRoomKey(stripRoomFloorPrefix(busyName));
    if (
      (rName && (rName === bNorm || rName === bStripped)) ||
      (rNameStripped && (rNameStripped === bNorm || rNameStripped === bStripped)) ||
      (rCode && (rCode === bNorm || rCode === bStripped))
    ) {
      return list[0] || null;
    }
  }
  return null;
}

export function isClassroomConflicting(room: MadrasRoom, conflictMap: Map<string, ClassroomConflictInfo[]>): boolean {
  return getClassroomConflictForRoom(room, conflictMap) !== null;
}

export function getClassroomConflictDetails(targetRoomName: string, conflictMap: Map<string, ClassroomConflictInfo[]>): ClassroomConflictInfo | null {
  if (!targetRoomName || targetRoomName === '__OTHER__') return null;
  const targetNorm = normalizeRoomKey(targetRoomName);
  const targetStripped = normalizeRoomKey(stripRoomFloorPrefix(targetRoomName));

  for (const [busyName, list] of conflictMap.entries()) {
    const bNorm = normalizeRoomKey(busyName);
    const bStripped = normalizeRoomKey(stripRoomFloorPrefix(busyName));
    if (
      (targetNorm && (targetNorm === bNorm || targetNorm === bStripped)) ||
      (targetStripped && (targetStripped === bNorm || targetStripped === bStripped))
    ) {
      return list[0] || null;
    }
  }
  return null;
}

export function getCourseSubjectCategory(p?: { title?: string; subjectCategory?: string } | string | any): 'اصول' | 'فقه' | 'فلسفه' | 'سایر' {
  if (typeof p === 'object' && p !== null) {
    if (p.subjectCategory && ['اصول', 'فقه', 'فلسفه', 'سایر'].includes(p.subjectCategory)) {
      return p.subjectCategory as any;
    }
    return getCourseSubjectCategory(p.title);
  }
  const title = typeof p === 'string' ? p : '';
  if (!title) return 'سایر';
  const str = title.trim();
  if (/اصول|حلقه|مظفر|رسائل|کفايه|کفایه|استصحاب|اجتهاد|قطع|ظن|برائت|احتیاط|تخییر|عموم|خصوص|مفاهیم/i.test(str)) {
    return 'اصول';
  }
  if (/فقه|مکاسب|بیع|خیارات|شرح لمعه|لمعه|طهارة|طهارت|صلاة|صلوة|نماز|عروه|حج|زکاة|زکات|صوم|روز|ارث|دیات/i.test(str)) {
    return 'فقه';
  }
  if (/فلسفه|بدایة|بداية|نهایة|نهاية|منطق|حکمت|منظومه|اشارات|اسفار|شفا|کلام/i.test(str)) {
    return 'فلسفه';
  }
  return 'سایر';
}

export function isProgramMatchingSearch(p: Program, search: string): boolean {
  if (!search || !search.trim()) return true;
  const term = search.trim().toLowerCase();

  const titleMatch = p.title?.toLowerCase().includes(term);
  const teacherMatch = p.teacher?.toLowerCase().includes(term);
  const roomMatch = (getProgramRoomsSummary(p) || p.madrasRoom || p.classroom || '').toLowerCase().includes(term);
  const dayMatch = p.day?.toLowerCase().includes(term);
  const timeMatch = p.time?.toLowerCase().includes(term);
  const gradeMatch = p.grade?.toLowerCase().includes(term);
  const typeMatch = p.type?.toLowerCase().includes(term);
  const repMatch = p.representativeNames?.some(r => r.toLowerCase().includes(term));
  const categoryMatch = p.subjectCategory?.toLowerCase().includes(term);
  const bookMatch = p.subjectBook?.toLowerCase().includes(term);

  return Boolean(titleMatch || teacherMatch || roomMatch || dayMatch || timeMatch || gradeMatch || typeMatch || repMatch || categoryMatch || bookMatch);
}

export function isSelfReportedProgram(p: Program): boolean {
  if (!p) return false;
  return Boolean(
    p.attendanceType === 'self_reporting' ||
    (p as any).isSelfReporting ||
    (p.title && p.title.includes('خوداظهاری')) ||
    p.subjectCategory === 'خوداظهاری'
  );
}

const normalizePersianSortText = (str?: string): string =>
  (str || '')
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه');

export function compareProgramTitlesFa(a: Program, b: Program): number {
  return normalizePersianSortText(a.title).localeCompare(
    normalizePersianSortText(b.title),
    'fa',
    { sensitivity: 'base', numeric: true }
  );
}

export function sortMainPrograms(
  mainProgs: Program[],
  sortMode: 'default' | 'اصول' | 'فقه' | 'فلسفه'
): Program[] {
  if (sortMode === 'default') {
    return [...mainProgs].sort(compareProgramTitlesFa);
  }

  return [...mainProgs].sort((a, b) => {
    const catA = getCourseSubjectCategory(a);
    const catB = getCourseSubjectCategory(b);

    let priorityOrder: Array<'اصول' | 'فقه' | 'فلسفه' | 'سایر'> = ['اصول', 'فقه', 'فلسفه', 'سایر'];
    if (sortMode === 'اصول') {
      priorityOrder = ['اصول', 'فقه', 'فلسفه', 'سایر'];
    } else if (sortMode === 'فقه') {
      priorityOrder = ['فقه', 'اصول', 'فلسفه', 'سایر'];
    } else if (sortMode === 'فلسفه') {
      priorityOrder = ['فلسفه', 'اصول', 'فقه', 'سایر'];
    }

    const rankA = priorityOrder.indexOf(catA);
    const rankB = priorityOrder.indexOf(catB);

    if (rankA !== rankB) {
      return rankA - rankB;
    }
    return compareProgramTitlesFa(a, b);
  });
}

export default function Programs() {
  const { filterStudents, currentMentorId, currentMentor, shahpooriFilter } = useMentor();
  const { currentUser } = useAuth();
  const { requestMasterPin } = useMasterPin();
  const isAdminMobile = useIsAdminMobile();
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);

  // Access control: only super_admin, education_manager, education_officer, or username 'SHAH' can edit
  const isAuthorizedToEdit = currentUser?.role === 'super_admin' || 
                             currentUser?.role === 'education_manager' || 
                             currentUser?.role === 'education_officer' || 
                             currentUser?.username?.toUpperCase() === 'SHAH';

  const isLevel2User = currentUser?.level === 1 || currentUser?.level === 2;

  const copyGroupTeacherPhones = (groupProgs: Program[]) => {
    const teacherNames = groupProgs.map(p => (p.teacher || '').trim()).filter(Boolean);
    const matchedPhones = teachers
      .filter(t => t.fullName && teacherNames.some(tn => tn.includes(t.fullName.trim()) || t.fullName.trim().includes(tn)))
      .map(t => t.phoneNumber?.trim())
      .filter((p): p is string => !!p && p.length > 3);

    const uniquePhones = Array.from(new Set(matchedPhones));

    if (uniquePhones.length === 0) {
      alert('هیچ شماره تماسی برای اساتید این بخش یافت نشد.');
      return;
    }

    navigator.clipboard.writeText(uniquePhones.join('\n'));
    alert(`${uniquePhones.length.toLocaleString('fa-IR')} شماره تلفن اساتید این بخش با موفقیت کپی شد! می‌توانید همگی را یکجا Paste کنید.`);
  };

  const [programs, setPrograms] = useState<Program[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [rooms, setRooms] = useState<MadrasRoom[]>([]);
  const [curriculumSubjects, setCurriculumSubjects] = useState<CurriculumSubject[]>([]);
  const [curriculumBooks, setCurriculumBooks] = useState<CurriculumBook[]>([]);
  const [curriculumChapters, setCurriculumChapters] = useState<CurriculumChapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSavingEnrollments, setIsSavingEnrollments] = useState(false);

  const loadCurriculumBank = async (forceCloud = false) => {
    try {
      const synced = await StudentCourseProgressService.ensureDefaultCurriculumData(forceCloud);
      setCurriculumSubjects(synced.subjects);
      setCurriculumBooks(synced.books);
      setCurriculumChapters(synced.chapters);
    } catch (err) {
      console.warn('Error loading curriculum bank in Programs:', err);
    }
  };

  // Dynamically compute subject categories strictly from Curriculum Bank (بانک دروس مصوب)
  const dynamicSubjectCategories = useMemo(() => {
    const loadedTitles = curriculumSubjects
      .map(s => (s.title || '').trim() === 'اصول فقه' ? 'اصول' : (s.title || '').trim())
      .filter(Boolean);
    if (loadedTitles.length > 0) {
      return Array.from(new Set([...loadedTitles, 'سایر']));
    }
    return ['اصول', 'فقه', 'فلسفه', 'سایر'];
  }, [curriculumSubjects]);

  // Dynamically compute books for a selected category strictly from Curriculum Bank without fuzzy substring collision
  const getBooksForCategory = (catName?: string): string[] => {
    if (!catName || catName === 'سایر') return ['سایر (دستی)'];
    const cleanCat = catName.trim() === 'اصول فقه' ? 'اصول' : catName.trim();

    const parentSubj = curriculumSubjects.find(s => {
      const sTitle = (s.title || '').trim() === 'اصول فقه' ? 'اصول' : (s.title || '').trim();
      return sTitle === cleanCat;
    });

    const matchedBooks = curriculumBooks.filter(b => {
      const bSubjTitle = (b.subjectTitle || '').trim() === 'اصول فقه' ? 'اصول' : (b.subjectTitle || '').trim();
      if (parentSubj && b.subjectId === parentSubj.id) return true;
      return bSubjTitle === cleanCat;
    });

    const bookTitles = Array.from(new Set(matchedBooks.map(b => (b.title || '').trim()).filter(Boolean)));
    return [...bookTitles, 'سایر (دستی)'];
  };

  // Dynamically compute chapters for a selected book strictly from Curriculum Bank
  const getChaptersForBook = (bookName?: string, catName?: string): CurriculumChapter[] => {
    if (!bookName || bookName === 'سایر (دستی)') return [];
    const cleanBook = bookName.trim();
    const cleanCat = (catName || '').trim() === 'اصول فقه' ? 'اصول' : (catName || '').trim();

    const matchedBook = curriculumBooks.find(b => {
      const bSubj = (b.subjectTitle || '').trim() === 'اصول فقه' ? 'اصول' : (b.subjectTitle || '').trim();
      return (b.title || '').trim() === cleanBook && (!cleanCat || bSubj === cleanCat);
    }) || curriculumBooks.find(b => (b.title || '').trim() === cleanBook);

    return curriculumChapters.filter(c => {
      if (matchedBook && c.bookId === matchedBook.id) return true;
      return (c.bookTitle || '').trim() === cleanBook;
    });
  };

  useEffect(() => {
    loadCurriculumBank(true);

    const unsub = localDb.subscribe(() => {
      loadCurriculumBank(false);
    });

    const handleDataChange = () => {
      loadCurriculumBank(false);
    };

    window.addEventListener('app_data_change', handleDataChange);
    window.addEventListener('collection_change_curriculum_subjects', handleDataChange);
    window.addEventListener('collection_change_curriculum_books', handleDataChange);
    window.addEventListener('collection_change_curriculum_chapters', handleDataChange);

    return () => {
      unsub();
      window.removeEventListener('app_data_change', handleDataChange);
      window.removeEventListener('collection_change_curriculum_subjects', handleDataChange);
      window.removeEventListener('collection_change_curriculum_books', handleDataChange);
      window.removeEventListener('collection_change_curriculum_chapters', handleDataChange);
    };
  }, []);

  // Helper to match program grade with active filter
  const isProgramMatchingGradeFilter = (p: Program, filter: string) => {
    if (filter === 'all') return true;
    if (!p.grade) return false;
    const g = p.grade.trim();
    const targetDigit = filter.replace(/[^0-9]/g, '');
    const pDigits = g.replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)] || d);
    return g === filter || (targetDigit && pDigits.includes(targetDigit));
  };

  // Grade filter state (All, پایه 7, پایه 8, پایه 9, پایه 10, پایه 11)
  const getInitialProgramGradeFilter = (): string => {
    if (currentMentorId === 'hayati') return 'پایه 7';
    if (currentMentorId === 'hosseini') return 'پایه 8';
    if (currentMentorId === 'soleimani') return 'پایه 9';
    if (currentMentorId === 'asadi') return 'پایه 10';
    if (currentUser?.role === 'grade_mentor' || currentUser?.role === 'grade_supervisor') {
      if (currentUser.scope === 'grade_7' || currentUser.gradeLabel?.includes('۷') || currentUser.gradeLabel?.includes('7')) return 'پایه 7';
      if (currentUser.scope === 'grade_8' || currentUser.gradeLabel?.includes('۸') || currentUser.gradeLabel?.includes('8')) return 'پایه 8';
      if (currentUser.scope === 'grade_9' || currentUser.gradeLabel?.includes('۹') || currentUser.gradeLabel?.includes('9')) return 'پایه 9';
      if (currentUser.scope === 'grade_10' || currentUser.gradeLabel?.includes('۱۰') || currentUser.gradeLabel?.includes('10')) return 'پایه 10';
    }
    return 'all';
  };

  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>(getInitialProgramGradeFilter);

  useEffect(() => {
    const initG = getInitialProgramGradeFilter();
    if (initG !== 'all') {
      setSelectedGradeFilter(initG);
    }
  }, [currentMentorId, currentUser]);

  // Search, Subject Priority Sort & Visual Alignment states
  const [programSearchTerm, setProgramSearchTerm] = useState<string>('');
  const [mainCourseSubjectSort, setMainCourseSubjectSort] = useState<'default' | 'اصول' | 'فقه' | 'فلسفه'>('default');
  const [enableCounselingSpacing, setEnableCounselingSpacing] = useState<boolean>(false);
  const [pushSelfReportedToBottom, setPushSelfReportedToBottom] = useState<boolean>(true);
  const [programViewMode, setProgramViewMode] = useState<'compact' | 'detailed'>('compact');
  const [expandedCompactProgramId, setExpandedCompactProgramId] = useState<string | null>(null);
  const [openMenuCardId, setOpenMenuCardId] = useState<string | null>(null);
  const [hoveredDaysCardId, setHoveredDaysCardId] = useState<string | null>(null);
  const [expandedDaysCardId, setExpandedDaysCardId] = useState<string | null>(null);
  
  // Modals state
  const DEFAULT_MAIN_DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه'];

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [programToDelete, setProgramToDelete] = useState<Program | null>(null);
  const [programToPermanentlyDelete, setProgramToPermanentlyDelete] = useState<Program | null>(null);

  const [isSavingProgram, setIsSavingProgram] = useState(false);
  const [deletingProgramIds, setDeletingProgramIds] = useState<Set<string>>(new Set());
  const [reactivatingProgramIds, setReactivatingProgramIds] = useState<Set<string>>(new Set());

  const [addModalDays, setAddModalDays] = useState<string[]>(DEFAULT_MAIN_DAYS);
  const [editModalDays, setEditModalDays] = useState<string[]>([]);
  
  const [newProgram, setNewProgram] = useState<Partial<Program>>({ 
    title: '', 
    type: 'اصلی', 
    grade: 'پایه 7',
    day: '', 
    time: '۰۸:۰۰ الی ۰۹:۰۰', 
    teacher: '',
    madrasRoom: '',
    parentProgramId: '',
    representativeStudentIds: [],
    representativeNames: [],
    customRepresentative: '',
    subjectCategory: 'اصول',
    subjectBook: 'رسائل'
  });

  // Custom room mode toggles
  const [isCustomRoomAdd, setIsCustomRoomAdd] = useState(false);
  const [isCustomRoomEdit, setIsCustomRoomEdit] = useState(false);

  // Per-day Madras room mode toggles & maps (اصلاح ۴۵)
  const [isPerDayRoomAdd, setIsPerDayRoomAdd] = useState(false);
  const [addDailyRooms, setAddDailyRooms] = useState<Record<string, string>>({});
  const [isCustomRoomAddByDay, setIsCustomRoomAddByDay] = useState<Record<string, boolean>>({});
  const [isPerDayRoomEdit, setIsPerDayRoomEdit] = useState(false);
  const [editDailyRooms, setEditDailyRooms] = useState<Record<string, string>>({});
  const [isCustomRoomEditByDay, setIsCustomRoomEditByDay] = useState<Record<string, boolean>>({});

  // Teachers state & toggles
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [isCustomTeacherAdd, setIsCustomTeacherAdd] = useState(false);
  const [isCustomTeacherEdit, setIsCustomTeacherEdit] = useState(false);

  // Teacher dynamic conflict detection for Add modal and Edit modal
  const busyTeachersMapAdd = useMemo(() => {
    return getConflictingTeachers(programs, addModalDays, newProgram.time || '');
  }, [programs, addModalDays, newProgram.time]);

  const availableTeachersAdd = useMemo(() => {
    return teachers.filter(t => !isTeacherConflicting(t, busyTeachersMapAdd));
  }, [teachers, busyTeachersMapAdd]);

  const busyTeachersMapEdit = useMemo(() => {
    return getConflictingTeachers(programs, editModalDays, editingProgram?.time || '', editingProgram?.id);
  }, [programs, editModalDays, editingProgram?.time, editingProgram?.id]);

  const availableTeachersEdit = useMemo(() => {
    return teachers.filter(t => !isTeacherConflicting(t, busyTeachersMapEdit));
  }, [teachers, busyTeachersMapEdit]);

  // Classroom dynamic conflict detection for Add modal and Edit modal
  const busyRoomsMapAdd = useMemo(() => {
    return getConflictingClassrooms(programs, addModalDays, newProgram.time || '');
  }, [programs, addModalDays, newProgram.time]);

  const busyRoomsByDayAdd = useMemo(() => {
    return getConflictingClassroomsByDay(programs, addModalDays, newProgram.time || '');
  }, [programs, addModalDays, newProgram.time]);

  const availableRoomsAdd = useMemo(() => {
    return rooms.filter(r => !isClassroomConflicting(r, busyRoomsMapAdd));
  }, [rooms, busyRoomsMapAdd]);

  const busyRoomsMapEdit = useMemo(() => {
    return getConflictingClassrooms(programs, editModalDays, editingProgram?.time || '', editingProgram?.id);
  }, [programs, editModalDays, editingProgram?.time, editingProgram?.id]);

  const busyRoomsByDayEdit = useMemo(() => {
    return getConflictingClassroomsByDay(programs, editModalDays, editingProgram?.time || '', editingProgram?.id);
  }, [programs, editModalDays, editingProgram?.time, editingProgram?.id]);

  const availableRoomsEdit = useMemo(() => {
    return rooms.filter(r => !isClassroomConflicting(r, busyRoomsMapEdit));
  }, [rooms, busyRoomsMapEdit]);

  // Custom time mode state
  const [customStartAdd, setCustomStartAdd] = useState('08:00');
  const [customEndAdd, setCustomEndAdd] = useState('09:00');
  const [customStartEdit, setCustomStartEdit] = useState('08:00');
  const [customEndEdit, setCustomEndEdit] = useState('09:00');

  // Representative Selection Modal State
  const [showRepModal, setShowRepModal] = useState(false);
  const [repModalTarget, setRepModalTarget] = useState<'add' | 'edit' | 'card'>('add');
  const [repTargetProgram, setRepTargetProgram] = useState<Program | null>(null);
  const [repModalStudentIds, setRepModalStudentIds] = useState<string[]>([]);
  const [repModalNames, setRepModalNames] = useState<string[]>([]);
  const [repModalCustomInput, setRepModalCustomInput] = useState('');
  const [repSearchTerm, setRepSearchTerm] = useState('');

  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [selectedEnrollments, setSelectedEnrollments] = useState<string[]>([]);
  const [enrollPickerResetKey, setEnrollPickerResetKey] = useState(0);
  const [showAddStudentsSection, setShowAddStudentsSection] = useState(false);
  const [showEditStudentsSection, setShowEditStudentsSection] = useState(false);
  const [editSelectedStudentIds, setEditSelectedStudentIds] = useState<string[]>([]);
  const [editStudentIdsModified, setEditStudentIdsModified] = useState(false);

  // Hierarchy Display Toggles
  const [showMainStudents, setShowMainStudents] = useState<boolean>(true);
  const [showCounselingStudents, setShowCounselingStudents] = useState<boolean>(true);
  const [showDiscussionGroups, setShowDiscussionGroups] = useState<boolean>(true);
  const [includeDiscussionInPdf, setIncludeDiscussionInPdf] = useState<boolean>(true);

  // Discussion groups data
  const [discussionGroups, setDiscussionGroups] = useState<DiscussionGroup[]>([]);

  // ------------------------------------------------------------------
  // TEACHER EVALUATION A5 FORM GENERATOR STATE
  // ------------------------------------------------------------------
  const [showTeacherEvalModal, setShowTeacherEvalModal] = useState<boolean>(false);
  const [evalSelectedProgramId, setEvalSelectedProgramId] = useState<string>('');
  const [evalHonorificPattern, setEvalHonorificPattern] = useState<string>('محضر مبارک {{استاد}}');
  const [evalPeriodTitle, setEvalPeriodTitle] = useState<string>('ارزیابی و نظرخواهی از اساتید محترم - نیمسال تحصیلی');
  const DEFAULT_EVAL_SECTIONS = [
    { id: 'sec_1', title: 'پیشرفت علمی و استعداد', desc: 'میزان درک مطالب، استعداد علمی و تسلط بر مباحث درس' },
    { id: 'sec_2', title: 'مشارکت و تکالیف کلاس', desc: 'حضور فعال در مباحثه، پاسخگویی و ارائه به موقع تکالیف' },
    { id: 'sec_3', title: 'نظم، انضباط و حضور', desc: 'حضور به موقع در کلاس و رعایت قوانین و ضوابط آموزشی' },
    { id: 'sec_4', title: 'اخلاق، متانت و رفتار', desc: 'رعایت زی طلبگی، ادب و احترام در برخورد با استاد و طلاب' },
  ];

  const [evalSections, setEvalSections] = useState<Array<{ id: string; title: string; desc: string }>>(DEFAULT_EVAL_SECTIONS);
  const [newSectionTitleInput, setNewSectionTitleInput] = useState<string>('');
  const [newSectionDescInput, setNewSectionDescInput] = useState<string>('');
  const [editingSecId, setEditingSecId] = useState<string | null>(null);
  const [editingSecTitle, setEditingSecTitle] = useState<string>('');
  const [editingSecDesc, setEditingSecDesc] = useState<string>('');

  // Selected program for evaluation
  const targetEvalProgram = useMemo(() => {
    if (!evalSelectedProgramId && programs.length > 0) {
      return programs[0];
    }
    return programs.find(p => p.id === evalSelectedProgramId) || programs[0] || null;
  }, [programs, evalSelectedProgramId]);

  // Students belonging to selected program
  const targetEvalStudents = useMemo(() => {
    if (!targetEvalProgram) return [];
    
    // 1. Check explicit enrollments
    const enrolledIds = new Set(
      enrollments
        .filter(e => e.programId === targetEvalProgram.id)
        .map(e => e.studentId)
    );
    let result = students.filter(s => enrolledIds.has(s.id));

    // 2. Fallback: match by grade if enrollments are empty
    if (result.length === 0 && targetEvalProgram.grade) {
      result = students.filter(s => isProgramMatchingGradeFilter(s as any, targetEvalProgram.grade || ''));
    }

    return result.sort((a, b) => compareStudentsByLastName(a, b));
  }, [targetEvalProgram, enrollments, students]);

  // Export PDF Document for Teacher Evaluations
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);

  const handleExportPdfEvaluationForms = async () => {
    if (!targetEvalProgram || targetEvalStudents.length === 0) {
      alert('هیچ طلبه‌ای برای این کلاس یافت نشد.');
      return;
    }

    setIsGeneratingPdf(true);
    try {
      const area = document.getElementById('teacher-eval-a5-print-area');
      if (!area) return;

      area.style.display = 'block';
      area.classList.remove('hidden');

      const opt = {
        margin: [4, 4, 4, 4],
        filename: `ارزیابی_استاد_${(targetEvalProgram.teacher || 'استاد').replace(/\s+/g, '_')}_${(targetEvalProgram.title || 'درس').replace(/\s+/g, '_')}.pdf`,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['css', 'legacy'] }
      };

      const html2pdfModule = await import('html2pdf.js');
      const html2pdfFn = html2pdfModule.default || (window as any).html2pdf;

      await html2pdfFn().set(opt).from(area).save();

      area.style.display = '';
      area.classList.add('hidden');
    } catch (err) {
      console.error('Error generating PDF:', err);
      alert('خطا در تولید فایل PDF. لطفاً از دکمه چاپ مستقیم استفاده کرده و گزینه Save as PDF را انتخاب کنید.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Export Word Document for Teacher Evaluations
  const handleExportWordEvaluationForms = () => {
    if (!targetEvalProgram || targetEvalStudents.length === 0) {
      alert('هیچ طلبه‌ای برای این کلاس یافت نشد.');
      return;
    }

    const teacherName = targetEvalProgram.teacher || 'استاد محترم';
    const honorificText = evalHonorificPattern.replace('{{استاد}}', teacherName);

    let htmlStr = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head>
        <meta charset='utf-8'>
        <title>ارزیابی از اساتید - ${targetEvalProgram.title}</title>
        <style>
          @page Section1 { size: 595.3pt 841.9pt; margin: 28pt; mso-page-orientation: portrait; }
          div.Section1 { page: Section1; }
          body { font-family: 'B Nazanin', 'Vazirmatn', 'Tahoma', sans-serif; direction: rtl; text-align: right; }
          .page-student { 
            page-break-after: always; 
            break-after: page;
            border: 2px solid #0f172a; 
            border-radius: 10px;
            padding: 16px; 
            margin-bottom: 20px; 
            background-color: #ffffff;
            box-sizing: border-box;
          }
          .header-title { text-align: center; font-weight: bold; font-size: 15pt; color: #0f172a; margin-bottom: 2px; }
          .header-subtitle { text-align: center; font-size: 10.5pt; color: #475569; margin-bottom: 10px; }
          .info-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; background: #f8fafc; }
          .info-table td { border: 1px solid #cbd5e1; padding: 6px 10px; font-size: 10.5pt; }
          .eval-table { width: 100%; border-collapse: collapse; margin-top: 8px; margin-bottom: 12px; }
          .eval-table th { border: 1px solid #334155; padding: 6px; background-color: #f1f5f9; font-size: 10.5pt; text-align: center; font-weight: bold; }
          .eval-table td { border: 1px solid #cbd5e1; padding: 6px; font-size: 10pt; text-align: center; }
          .notes-box { border: 1px solid #94a3b8; min-height: 80px; padding: 8px; margin-top: 8px; border-radius: 6px; font-size: 10pt; }
          .signature-area { margin-top: 15px; text-align: left; font-size: 10.5pt; font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="Section1">
    `;

    const escapeHtmlAttr = (val: string) =>
      val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    targetEvalStudents.forEach((st, idx) => {
      const rawPhoto = String(st.photoUrl || (st as any).photo || (st as any).image || (st as any).avatar || '').trim();
      const resolvedPhoto = rawPhoto
        ? (/^https?:\/\//i.test(rawPhoto) || /^data:image\//i.test(rawPhoto)
            ? rawPhoto
            : (typeof window !== 'undefined' && rawPhoto.startsWith('/') ? `${window.location.origin}${rawPhoto}` : rawPhoto))
        : '';
      const photoCellHtml = resolvedPhoto
        ? `<img src="${escapeHtmlAttr(resolvedPhoto)}" alt="${escapeHtmlAttr(formatStudentDisplayName(st, ''))}" style="width: 58px; height: 70px; object-fit: cover; border: 1px solid #94a3b8; border-radius: 6px; display: block; margin: 0 auto;" />`
        : `<div style="width: 58px; height: 70px; border: 1px dashed #94a3b8; line-height: 70px; font-size: 8.5pt; color: #94a3b8; text-align: center; margin: 0 auto; background: #ffffff;">محل عکس</div>`;

      htmlStr += `
        <div class="page-student">
          <div class="header-title">بسمه‌تعالی - فرم ارزیابی تربیتی و علمی طلبه</div>
          <div class="header-subtitle">${evalPeriodTitle}</div>

          <table class="info-table">
            <tr>
              <td rowspan="3" style="width: 74px; text-align: center; vertical-align: middle; background: #ffffff;">
                ${photoCellHtml}
              </td>
              <td colspan="2" style="font-weight: bold; color: #1e3a8a; font-size: 11.5pt;">
                ${honorificText}
              </td>
            </tr>
            <tr>
              <td>نام خانوادگی و نام طلبه: <strong style="font-size: 11.5pt;">${escapeHtmlAttr(formatStudentDisplayName(st, ''))}</strong></td>
              <td>نام درس: <strong>${targetEvalProgram.title || '-'}</strong></td>
            </tr>
            <tr>
              <td>پایه تحصیلی: <strong>${st.grade || targetEvalProgram.grade || '-'}</strong> &nbsp;|&nbsp; کد: ${st.studentCode || st.nationalId || '-'}</td>
              <td>زمان و مکان: ${targetEvalProgram.time || '-'} - مَدرَس ${getProgramRoomsSummary(targetEvalProgram) || '-'}</td>
            </tr>
          </table>

          <div style="font-size: 10pt; font-weight: bold; margin-bottom: 4px; color: #334155;">
            استاد گرامی؛ لطفاً سطح عملکرد و ارزیابی خود را در هر یک از بخش‌های زیر مشخص فرمایید:
          </div>

          <table class="eval-table">
            <thead>
              <tr>
                <th style="width: 6%;">ردیف</th>
                <th style="width: 35%;">بخش ارزیابی</th>
                <th style="width: 30%;">ارزیابی و درجه</th>
                <th style="width: 29%;">توضیحات و ملاحظات استاد</th>
              </tr>
            </thead>
            <tbody>
              ${evalSections.map((sec, sIdx) => `
                <tr>
                  <td style="font-weight: bold;">${sIdx + 1}</td>
                  <td style="text-align: right; font-weight: bold;">
                    ${sec.title}
                    ${sec.desc ? `<br/><span style="font-size: 8pt; font-weight: normal; color: #64748b;">${sec.desc}</span>` : ''}
                  </td>
                  <td>
                    [ &nbsp; ] عالی &nbsp;&nbsp; [ &nbsp; ] خوب <br/>
                    [ &nbsp; ] متوسط &nbsp;&nbsp; [ &nbsp; ] نیازمند تلاش
                  </td>
                  <td></td>
                </tr>
              `).join('')}
            </tbody>
          </table>

          <div style="margin-top: 14px; font-size: 11pt; font-weight: bold; color: #0f172a;">
            توصیه استاد محترم:
          </div>
        </div>
        <br style="page-break-before: always; clear: both;" />
      `;
    });

    htmlStr += `</div></body></html>`;

    const blob = new Blob(['\ufeff' + htmlStr], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `برگه‌های_ارزیابی_استاد_${(targetEvalProgram.teacher || 'استاد').replace(/\s+/g, '_')}_${(targetEvalProgram.title || 'درس').replace(/\s+/g, '_')}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export states & refs
  const [isExportingImage, setIsExportingImage] = useState(false);
  const [isExportingClassPdf, setIsExportingClassPdf] = useState(false);
  const [isExportingHierarchyPdf, setIsExportingHierarchyPdf] = useState(false);
  const [activePrintClass, setActivePrintClass] = useState<{ program: Program; students: Student[] } | null>(null);

  const hierarchyChartRef = useRef<HTMLDivElement>(null);
  const classPdfPrintRef = useRef<HTMLDivElement>(null);
  const hierarchyPdfPrintRef = useRef<HTMLDivElement>(null);

  const fetchData = async (isInitial = false) => {
    if (isInitial) {
      setLoading(true);
    }
    try {
      const [rawPrograms, rawStudents, rawEnrollments, rawRooms, rawTeachers, rawDiscussionGroups] = await Promise.all([
        localDb.getDocs<Program>('programs'),
        localDb.getDocs<Student>('students'),
        localDb.getDocs<Enrollment>('enrollments'),
        localDb.getDocs<MadrasRoom>('classrooms'),
        localDb.getDocs<Teacher>('teachers'),
        localDb.getDocs<DiscussionGroup>('discussion_groups')
      ]);

      // Automatically purge any inactive or soft-deleted programs from the entire system
      const deadPrograms = (rawPrograms || []).filter(p => p && (p.isDeleted === true || p.status === 'inactive' || p.status === 'deleted' || Boolean((p as any).deletedAt)));
      const activePrograms = (rawPrograms || []).filter(p => p && p.isDeleted !== true && p.status !== 'inactive' && p.status !== 'deleted' && !(p as any).deletedAt);

      if (deadPrograms.length > 0) {
        for (const dp of deadPrograms) {
          try {
            await localDb.deleteDoc('programs', dp.id);
          } catch (e) {}
        }
      }

      setStudents(rawStudents);
      setEnrollments(rawEnrollments);
      setRooms(rawRooms || []);
      setTeachers(rawTeachers || []);
      setPrograms(activePrograms);
      setDiscussionGroups(rawDiscussionGroups || []);
    } catch (error) {
      console.error("Error fetching programs:", error);
    } finally {
      if (isInitial) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchData(true);
    const unsub = localDb.subscribe(() => {
      fetchData(false);
    });
    const handleSync = () => fetchData(false);
    const handleAppSync = (e: Event) => {
      const col = (e as CustomEvent)?.detail?.collection;
      if (!col || col === 'all' || col === 'programs' || col === 'enrollments' || col === 'classrooms' || col === 'teachers') {
        fetchData(false);
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'programs_updated_at') {
        fetchData(false);
      }
    };
    window.addEventListener('collection_change_programs', handleSync);
    window.addEventListener('app_data_change', handleAppSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      unsub();
      window.removeEventListener('collection_change_programs', handleSync);
      window.removeEventListener('app_data_change', handleAppSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const handleEnrollClick = (programId: string) => {
    const currentProgram = programs.find(p => p.id === programId);
    const fromEnrollments = enrollments
      .filter(e => String(e.programId) === String(programId))
      .map(e => e.studentId);
    const combined = Array.from(new Set([...(currentProgram?.studentIds || []), ...fromEnrollments]));
    setSelectedEnrollments(combined);
    setSelectedProgramId(programId);
    setEnrollPickerResetKey(prev => prev + 1);
    setShowEnrollModal(true);
  };

  const handleSaveEnrollments = async () => {
    if (!selectedProgramId || isSavingEnrollments) return;
    setIsSavingEnrollments(true);
    try {
      const targetProgram = programs.find(p => p.id === selectedProgramId);
      const currentEnrollments = enrollments.filter(e => String(e.programId) === String(selectedProgramId));
      const fromEnrollmentIds = currentEnrollments.map(e => e.studentId);
      const currentStudentIds = Array.from(new Set([...(targetProgram?.studentIds || []), ...fromEnrollmentIds]));
      const uniqueSelected = Array.from(new Set(selectedEnrollments));

      // 1. Update program document first with authoritative timestamp & version
      if (targetProgram) {
        const updatedProg: Program = {
          ...targetProgram,
          studentIds: uniqueSelected,
          hasExplicitEnrollment: true,
          version: ((targetProgram as any).version || 0) + 1,
          updated_at: new Date().toISOString()
        };
        await localDb.setDoc('programs', updatedProg);
      } else {
        await localDb.updateDoc('programs', selectedProgramId, {
          studentIds: uniqueSelected,
          hasExplicitEnrollment: true,
          updated_at: new Date().toISOString()
        });
      }

      // 2. Add new enrollments
      const toAdd = uniqueSelected.filter(id => !fromEnrollmentIds.includes(id));
      for (const studentId of toAdd) {
        await localDb.addDoc('enrollments', {
          studentId,
          programId: selectedProgramId
        });
      }

      // 3. Remove deselected enrollments
      const toRemove = currentEnrollments.filter(e => !uniqueSelected.includes(e.studentId));
      for (const enrollment of toRemove) {
        await localDb.deleteDoc('enrollments', enrollment.id);
      }

      // 4. Sync course_enrollments collection identically
      try {
        const allCourseEnrolls = await localDb.getDocs<any>('course_enrollments');
        const courseToRemove = (allCourseEnrolls || []).filter(e => 
          String(e.programId) === String(selectedProgramId) && !uniqueSelected.includes(String(e.studentId))
        );
        for (const ce of courseToRemove) {
          await localDb.deleteDoc('course_enrollments', ce.id);
        }
        const existingCourseEnrollStudentIds = new Set(
          (allCourseEnrolls || [])
            .filter(e => String(e.programId) === String(selectedProgramId))
            .map(e => String(e.studentId))
        );
        for (const studentId of toAdd) {
          if (!existingCourseEnrollStudentIds.has(String(studentId))) {
            await localDb.addDoc('course_enrollments', {
              studentId,
              programId: selectedProgramId
            });
          }
        }
      } catch (ceErr) {
        console.error('[STORAGE_FAILURE] Error syncing course_enrollments:', ceErr);
        dispatchDatabaseToast('خطا در همگام‌سازی جدول فرعی ثبت‌نام دروس.', 'warning');
      }

      // 5. Synchronize in-progress & remaining courses progress for students in this class
      if (targetProgram) {
        const updatedProg: Program = {
          ...targetProgram,
          studentIds: uniqueSelected,
          hasExplicitEnrollment: true
        };
        await StudentCourseProgressService.syncProgramEnrollmentProgress(
          updatedProg,
          uniqueSelected,
          currentStudentIds
        ).catch(err => {
          console.error('[STORAGE_FAILURE] Error syncing course progress on enroll:', err);
        });
      }

      window.dispatchEvent(new CustomEvent('collection_change_enrollments'));
      window.dispatchEvent(new CustomEvent('collection_change_programs'));
      window.dispatchEvent(new CustomEvent('collection_change_student_course_progress'));
      window.dispatchEvent(new CustomEvent('app_data_change'));

      await fetchData(false);
      setShowEnrollModal(false);
      dispatchDatabaseToast('لیست طلاب کلاس و وضعیت دروس در حال جریان با موفقیت بروزرسانی شد.', 'success');
    } catch (error) {
      console.error('[STORAGE_FAILURE] Error saving enrollments:', error);
      dispatchDatabaseToast('خطا در بروزرسانی لیست طلاب کلاس.', 'error');
    } finally {
      setIsSavingEnrollments(false);
    }
  };

  const handleCopyClassPhoneNumbers = (program: Program, classStudents: Student[]) => {
    const phoneNumbers = classStudents
      .map(s => (s.phoneNumber || '').trim())
      .filter(p => p.length > 0);

    if (phoneNumbers.length === 0) {
      alert('هیچ شماره تماسی برای طلاب ثبت‌نام شده در این کلاس یافت نشد.');
      return;
    }

    const textToCopy = phoneNumbers.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(textToCopy).then(() => {
        alert(`شماره موبایل ${phoneNumbers.length} طلبه کلاس «${program.title}» با موفقیت کپی شد.\n(آماده جهت جای‌گذاری در سامانه پیامکی)`);
      }).catch(() => {
        prompt(`شماره همراه طلاب کلاس ${program.title}:`, textToCopy);
      });
    } else {
      prompt(`شماره همراه طلاب کلاس ${program.title}:`, textToCopy);
    }
  };

  const openRepModal = (target: 'add' | 'edit' | 'card', programOverride?: Program) => {
    setRepModalTarget(target);
    setRepSearchTerm('');
    setRepModalCustomInput('');
    if (target === 'add') {
      setRepTargetProgram(null);
      setRepModalStudentIds(newProgram.representativeStudentIds || []);
      setRepModalNames(newProgram.representativeNames || []);
    } else {
      const targetProg = programOverride || editingProgram || repTargetProgram;
      if (targetProg) {
        setRepTargetProgram(targetProg);
        setRepModalStudentIds(Array.isArray(targetProg.representativeStudentIds) ? [...targetProg.representativeStudentIds] : []);
        setRepModalNames(Array.isArray(targetProg.representativeNames) ? [...targetProg.representativeNames] : []);
      }
    }
    setShowRepModal(true);
  };

  const handleToggleRepStudent = (st: Student) => {
    const isSelected = repModalStudentIds.includes(st.id);
    if (isSelected) {
      setRepModalStudentIds(repModalStudentIds.filter(id => id !== st.id));
      const cleanName = st.name.trim().toLowerCase();
      setRepModalNames(repModalNames.filter(name => {
        const c = name.replace(/\(.*?\)/g, '').trim().toLowerCase();
        return c !== cleanName && !name.includes(st.name);
      }));
    } else {
      // By default in school management, appointing a new representative replaces the previous one
      const label = `${st.name} (${st.grade || 'طلبه'})`;
      setRepModalStudentIds([st.id]);
      setRepModalNames([label]);
      setRepModalCustomInput('');
    }
  };

  const handleAddCustomRep = () => {
    const trimmed = repModalCustomInput.trim();
    if (!trimmed) return;
    const label = `${trimmed} (سایر)`;
    if (!repModalNames.includes(label)) {
      setRepModalNames([...repModalNames, label]);
    }
    setRepModalCustomInput('');
  };

  const handleRemoveRepName = async (nameToRemove: string, isFromModal = false, isEditForm?: boolean) => {
    const matchedStudent = students.find(s => 
      s.name?.trim() === nameToRemove.trim() ||
      nameToRemove.startsWith(s.name) ||
      nameToRemove.includes(s.name) ||
      s.id === nameToRemove
    );

    const matchNameClean = (matchedStudent?.name || nameToRemove).trim().toLowerCase();
    const matchIdClean = matchedStudent?.id || nameToRemove;

    if (isFromModal) {
      const nextNames = repModalNames.filter(n => {
        const c = n.trim().toLowerCase();
        return c !== nameToRemove.trim().toLowerCase() && (!matchNameClean || !c.includes(matchNameClean));
      });
      const nextIds = repModalStudentIds.filter(id => {
        if (id === matchIdClean) return false;
        const st = students.find(s => s.id === id);
        if (st && matchNameClean && st.name?.trim().toLowerCase().includes(matchNameClean)) return false;
        return true;
      });
      setRepModalNames(nextNames);
      setRepModalStudentIds(nextIds);
    } else {
      if (isEditForm && editingProgram) {
        const nextNames = (editingProgram.representativeNames || []).filter(n => {
          const c = n.trim().toLowerCase();
          return c !== nameToRemove.trim().toLowerCase() && (!matchNameClean || !c.includes(matchNameClean));
        });
        const nextIds = (editingProgram.representativeStudentIds || []).filter(id => {
          if (id === matchIdClean) return false;
          const st = students.find(s => s.id === id);
          if (st && matchNameClean && st.name?.trim().toLowerCase().includes(matchNameClean)) return false;
          return true;
        });

        const updated: Program = {
          ...editingProgram,
          representativeNames: nextNames,
          representativeStudentIds: nextIds,
          customRepresentative: nextNames.length === 0 ? '' : (editingProgram.customRepresentative || ''),
          updated_at: new Date().toISOString()
        };
        setEditingProgram(updated);
        setPrograms(prev => prev.map(p => p.id === updated.id ? updated : p));

        try {
          await localDb.setDoc('programs', updated);
          await syncRepresentativeUsers([updated]);
        } catch (e) {
          console.warn('Error persisting representative removal:', e);
        }
      } else {
        const nextNames = (newProgram.representativeNames || []).filter(n => {
          const c = n.trim().toLowerCase();
          return c !== nameToRemove.trim().toLowerCase() && (!matchNameClean || !c.includes(matchNameClean));
        });
        const nextIds = (newProgram.representativeStudentIds || []).filter(id => {
          if (id === matchIdClean) return false;
          const st = students.find(s => s.id === id);
          if (st && matchNameClean && st.name?.trim().toLowerCase().includes(matchNameClean)) return false;
          return true;
        });

        setNewProgram({
          ...newProgram,
          representativeNames: nextNames,
          representativeStudentIds: nextIds,
          customRepresentative: nextNames.length === 0 ? '' : newProgram.customRepresentative
        });
      }
    }
  };

  const handleSaveRepModal = async () => {
    setShowRepModal(false);
    if (repModalTarget === 'add') {
      setNewProgram({
        ...newProgram,
        representativeStudentIds: repModalStudentIds,
        representativeNames: repModalNames,
        customRepresentative: repModalStudentIds.length > 0 || repModalNames.length === 0 ? '' : newProgram.customRepresentative
      });
      dispatchDatabaseToast('نمایندگان جدید برای کلاس تنظیم شدند.', 'success');
      return;
    }

    const targetProg = repModalTarget === 'card' ? repTargetProgram : (editingProgram || repTargetProgram);
    if (targetProg) {
      const updated: Program = {
        ...targetProg,
        representativeStudentIds: [...repModalStudentIds],
        representativeNames: [...repModalNames],
        customRepresentative: repModalStudentIds.length > 0 || repModalNames.length === 0 ? '' : (targetProg.customRepresentative || ''),
        updated_at: new Date().toISOString()
      };
      if (editingProgram && editingProgram.id === updated.id) {
        setEditingProgram(updated);
      }
      setRepTargetProgram(null);
      setPrograms(prev => prev.map(p => p.id === updated.id ? updated : p));
      dispatchDatabaseToast(
        repModalNames.length === 0
          ? 'نماینده کلاس با موفقیت عزل شد و کلاس به وضعیت بدون نماینده تغییر یافت.'
          : 'نماینده کلاس با موفقیت بروزرسانی و ثبت شد.',
        'success'
      );

      try {
        await localDb.setDoc('programs', updated);
        await syncRepresentativeUsers([updated]);
        await fetchData(false);
      } catch (err) {
        console.warn('Error saving representative immediately:', err);
      }
    }
  };

  const syncTeacherWithBank = async (teacherName?: string, courseTitle?: string) => {
    if (!teacherName || !teacherName.trim() || teacherName === '__OTHER__') return;
    const rawName = teacherName.trim();
    const cleanName = rawName.replace(/^(استاد|حجت الاسلام|دکتر)\s+/, '').trim();

    try {
      const existing = await localDb.getDocs<Teacher>('teachers');
      const match = existing.some(t => {
        const tFull = (t.fullName || '').trim();
        const tName = (t.name || '').trim();
        return tFull === rawName || tFull === cleanName || tName === rawName || tName === cleanName;
      });

      if (!match) {
        await localDb.addDoc('teachers', {
          name: rawName,
          fullName: rawName,
          priority: 2,
          isActive: true,
          categories: courseTitle ? [courseTitle] : ['دروس حوزوی'],
          classes: courseTitle ? [courseTitle] : [],
          createdAt: new Date().toISOString()
        });
      }
    } catch (e) {
      console.warn('Error auto-syncing teacher with bank:', e);
    }
  };

  const syncRepresentativeUsers = async (programsOverride?: Program[]) => {
    try {
      const [allUsersList, systemUsersList, legacyUsersList, allStudents, allPrograms] = await Promise.all([
        localDb.getDocs<any>('all_users'),
        localDb.getDocs<any>('system_users'),
        localDb.getDocs<any>('users'),
        localDb.getDocs<any>('students'),
        localDb.getDocs<any>('programs')
      ]);

      const effectivePrograms = allPrograms.map(p => {
        const override = programsOverride?.find(op => op.id === p.id);
        return override ? { ...p, ...override } : p;
      });

      const mergedUsersMap = new Map<string, any>();
      [...legacyUsersList, ...allUsersList, ...systemUsersList].forEach(u => {
        if (u && u.id) mergedUsersMap.set(u.id, u);
      });
      const allUsers = Array.from(mergedUsersMap.values());

      const activePrograms = effectivePrograms.filter(p => p.status !== 'deleted' && !p.isDeleted);

      const token = typeof window !== 'undefined' ? (localStorage.getItem('auth_token') || sessionStorage.getItem('auth_token')) : null;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      for (const u of allUsers) {
        const uStudentId = u.studentId || u.linkedStudentId || u.id;
        const st = allStudents.find(s => 
          s.id === uStudentId || 
          (s.nationalId && u.username && String(s.nationalId).toLowerCase().trim() === String(u.username).toLowerCase().trim()) || 
          (s.studentCode && u.username && String(s.studentCode).toLowerCase().trim() === String(u.username).toLowerCase().trim())
        );
        const effectiveStudentId = st?.id || uStudentId;

        const myActiveRepProgs = activePrograms.filter(p => {
          const rIds = Array.isArray(p.representativeStudentIds) ? p.representativeStudentIds.map((x: any) => String(x).toLowerCase().trim()) : [];
          return rIds.includes(String(effectiveStudentId).toLowerCase().trim()) || rIds.includes(String(u.id).toLowerCase().trim());
        });
        const myActiveRepProgIds = myActiveRepProgs.map(p => p.id);

        if (myActiveRepProgIds.length > 0) {
          const targetManagedId = (u.managedClassId && myActiveRepProgIds.includes(u.managedClassId)) ? u.managedClassId : myActiveRepProgIds[0];
          const curRepProgs = Array.isArray(u.representativeProgramIds) ? u.representativeProgramIds : [];
          const isSameProgs = curRepProgs.length === myActiveRepProgIds.length && myActiveRepProgIds.every((id: string) => curRepProgs.includes(id));
          const isSameRole = u.role === 'class_representative' && u.isClassRep === true && u.managedClassId === targetManagedId;

          if (isSameRole && isSameProgs) {
            continue;
          }

          const updated = {
            ...u,
            role: 'class_representative',
            roleTitle: 'نماینده کلاس',
            scope: 'class',
            isClassRep: true,
            managedClassId: targetManagedId,
            representativeProgramIds: myActiveRepProgIds
          };
          await localDb.setDoc('all_users', updated);
          await localDb.setDoc('system_users', updated);
          try { await localDb.setDoc('users', updated); } catch {}

          // Persist to backend
          fetch('/api/auth/update-user', {
            method: 'POST',
            headers,
            credentials: 'include',
            body: JSON.stringify({ targetUserId: u.id, updates: updated })
          }).catch(() => {});

          try {
            const curStr = localStorage.getItem('auth_user');
            if (curStr) {
              const cur = JSON.parse(curStr);
              if (cur && (cur.id === u.id || (cur.username && u.username && cur.username.toUpperCase() === u.username.toUpperCase()))) {
                localStorage.setItem('auth_user', JSON.stringify({ ...cur, ...updated }));
              }
            }
          } catch {}
        } else if (u.role === 'class_representative' || u.isClassRep || u.managedClassId || (Array.isArray(u.representativeProgramIds) && u.representativeProgramIds.length > 0)) {
          // No longer assigned to ANY active program! Reset role back to student
          const updated = {
            ...u,
            role: 'student',
            roleTitle: 'طلبه',
            scope: 'student',
            isClassRep: false,
            managedClassId: null,
            representativeProgramIds: []
          };
          await localDb.setDoc('all_users', updated);
          await localDb.setDoc('system_users', updated);
          try { await localDb.setDoc('users', updated); } catch {}

          // Persist demotion to backend
          fetch('/api/auth/update-user', {
            method: 'POST',
            headers,
            credentials: 'include',
            body: JSON.stringify({ targetUserId: u.id, updates: updated })
          }).catch(() => {});

          // If the logged in user is this user, also update localStorage immediately
          try {
            const curStr = localStorage.getItem('auth_user');
            if (curStr) {
              const cur = JSON.parse(curStr);
              if (cur && (cur.id === u.id || (cur.username && u.username && cur.username.toUpperCase() === u.username.toUpperCase()))) {
                localStorage.setItem('auth_user', JSON.stringify({ ...cur, ...updated }));
              }
            }
          } catch {}
        }
      }

      window.dispatchEvent(new CustomEvent('app_data_change'));
      window.dispatchEvent(new CustomEvent('collection_change_all_users'));
      window.dispatchEvent(new CustomEvent('collection_change_system_users'));
    } catch (e) {
      console.warn('Error syncing representative user roles:', e);
    }
  };

  const handleAddProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProgram) return;

    const fallbackMainTitle = newProgram.type === 'اصلی'
      ? `${newProgram.subjectCategory || 'درس اصلی'}${newProgram.subjectBook && newProgram.subjectBook !== 'سایر (دستی)' ? ` (${newProgram.subjectBook}${newProgram.subjectChapter ? ` - ${newProgram.subjectChapter}` : ''})` : ''}`
      : '';
    const title = (newProgram.title || '').trim() || fallbackMainTitle.trim();
    if (!title) {
      dispatchDatabaseToast('لطفاً عنوان کلاس / برنامه را وارد نمایید.', 'warning');
      return;
    }

    const programTime = (newProgram.time || '').trim();
    if (!programTime) {
      dispatchDatabaseToast('لطفاً ساعت برگزاری کلاس را انتخاب نمایید.', 'warning');
      return;
    }

    // Check teacher conflict
    const targetTeacher = (newProgram.teacher || '').trim();
    if (targetTeacher && targetTeacher !== '__OTHER__') {
      const conflict = getTeacherConflictDetails(targetTeacher, busyTeachersMapAdd);
      if (conflict) {
        dispatchDatabaseToast(`استاد «${targetTeacher}» در روز ${conflict.day} ساعت ${conflict.time} در کلاس «${conflict.programTitle}» مشغول تدریس است و تداخل دارد.`, 'error', 6000);
        return;
      }
    }

    // Check classroom / room conflict (uniform or per-day)
    const cleanedDailyRoomsAdd: Record<string, string> = {};
    if (isPerDayRoomAdd) {
      for (const day of addModalDays) {
        const dayRoom = (addDailyRooms[day] || '').trim();
        if (dayRoom && dayRoom !== '__OTHER__') {
          cleanedDailyRoomsAdd[day] = dayRoom;
          const dayMap = busyRoomsByDayAdd[day];
          if (dayMap) {
            const conflict = getClassroomConflictDetails(dayRoom, dayMap);
            if (conflict) {
              dispatchDatabaseToast(`مَدرَس «${dayRoom}» در روز ${day} ساعت ${conflict.time} برای کلاس «${conflict.programTitle}» رزرو شده و تداخل دارد.`, 'error', 6000);
              return;
            }
          }
        }
      }
    } else {
      const targetRoom = (newProgram.madrasRoom || '').trim();
      if (targetRoom && targetRoom !== '__OTHER__') {
        const roomConflict = getClassroomConflictDetails(targetRoom, busyRoomsMapAdd);
        if (roomConflict) {
          dispatchDatabaseToast(`مَدرَس «${targetRoom}» در روز ${roomConflict.day} ساعت ${roomConflict.time} برای کلاس «${roomConflict.programTitle}» رزرو شده و تداخل دارد.`, 'error', 6000);
          return;
        }
      }
    }

    setIsSavingProgram(true);

    try {
      const dayStr = addModalDays.join(' ، ');
      const programGrade = newProgram.grade || 'پایه 7';
      const cleanTeacher = (newProgram.teacher || '').trim();
      const uniqueAddDayRooms = Array.from(new Set(Object.values(cleanedDailyRoomsAdd)));
      const cleanRoom = isPerDayRoomAdd
        ? (uniqueAddDayRooms[0] || (newProgram.madrasRoom || '').trim())
        : (newProgram.madrasRoom || '').trim();
      const hasDistinctPerDayAdd = isPerDayRoomAdd && Object.keys(cleanedDailyRoomsAdd).length > 0 && uniqueAddDayRooms.length > 1;

      const tempId = `prog_${Date.now()}`;
      const nowIso = new Date().toISOString();
      const initialStudentIds = Array.from(new Set(newProgram.studentIds || []));
      const parsedAddRange = extractProgramTimeRange({ time: programTime });
      const programPayload: Program = {
        id: tempId,
        title,
        type: newProgram.type || 'اصلی',
        days: [...addModalDays],
        day: dayStr,
        grade: programGrade,
        time: programTime,
        startTime: parsedAddRange?.startTime,
        endTime: parsedAddRange?.endTime,
        teacher: cleanTeacher,
        madrasRoom: cleanRoom,
        classroom: cleanRoom,
        dailyMadrasRooms: hasDistinctPerDayAdd ? cleanedDailyRoomsAdd : undefined,
        parentProgramId: newProgram.type === 'مشاوره' ? (newProgram.parentProgramId || '') : '',
        representativeStudentIds: newProgram.representativeStudentIds || [],
        representativeNames: newProgram.representativeNames || [],
        customRepresentative: newProgram.customRepresentative || '',
        attendanceType: newProgram.attendanceType || 'representative',
        subjectCategory: newProgram.type === 'اصلی' ? newProgram.subjectCategory : undefined,
        subjectBook: newProgram.type === 'اصلی' ? newProgram.subjectBook : undefined,
        subjectChapter: newProgram.type === 'اصلی' ? newProgram.subjectChapter : undefined,
        chapterId: newProgram.type === 'اصلی' ? newProgram.chapterId : undefined,
        studentIds: initialStudentIds,
        hasExplicitEnrollment: true,
        status: 'active',
        isDeleted: false,
        mentorId: currentMentorId || 'admin',
        version: 1,
        updated_at: nowIso
      };

      // 1. Optimistic UI Update & Save Program to localDb FIRST before any secondary sync
      setPrograms(prev => [programPayload, ...prev.filter(p => p.id !== tempId)]);
      setShowAddModal(false);
      setShowAddStudentsSection(false);

      await localDb.setDoc('programs', programPayload);

      try {
        localStorage.setItem('programs_updated_at', String(Date.now()));
      } catch {}
      window.dispatchEvent(new CustomEvent('collection_change_programs'));
      window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'programs' } }));

      dispatchDatabaseToast(`برنامه آموزشی «${title}» با موفقیت ثبت گردید.`, 'success');

      const defaultCat = dynamicSubjectCategories.find(c => c !== 'سایر') || 'اصول';
      const defaultBk = getBooksForCategory(defaultCat).find(b => b !== 'سایر (دستی)') || '';
      setNewProgram({ 
        title: '', 
        type: 'اصلی', 
        grade: programGrade, 
        day: '', 
        time: '۰۸:۰۰ الی ۰۹:۰۰', 
        teacher: '', 
        madrasRoom: '', 
        parentProgramId: '',
        representativeStudentIds: [],
        representativeNames: [],
        customRepresentative: '',
        studentIds: [],
        subjectCategory: defaultCat as any,
        subjectBook: defaultBk,
        subjectChapter: '',
        chapterId: undefined
      });
      setAddModalDays(DEFAULT_MAIN_DAYS);
      setCustomStartAdd('08:00');
      setCustomEndAdd('09:00');
      setIsCustomTeacherAdd(false);
      setIsCustomRoomAdd(false);
      setIsPerDayRoomAdd(false);
      setAddDailyRooms({});
      setIsCustomRoomAddByDay({});

      if (selectedGradeFilter !== 'all' && selectedGradeFilter !== programGrade) {
        setSelectedGradeFilter(programGrade);
      }

      // 2. Secondary syncs AFTER program is safely saved
      if (cleanTeacher) {
        await syncTeacherWithBank(cleanTeacher, title);
      }

      if (programPayload.representativeStudentIds && programPayload.representativeStudentIds.length > 0) {
        await syncRepresentativeUsers([programPayload]);
      }

      if (initialStudentIds.length > 0) {
        try {
          for (const studentId of initialStudentIds) {
            await localDb.addDoc('enrollments', {
              studentId,
              programId: programPayload.id
            });
            await localDb.addDoc('course_enrollments', {
              studentId,
              programId: programPayload.id
            });
          }
          window.dispatchEvent(new CustomEvent('collection_change_enrollments'));
        } catch (enrollErr) {
          console.error('[STORAGE_FAILURE] Error saving initial student enrollments for new program:', enrollErr);
          dispatchDatabaseToast('برنامه ثبت شد اما همگام‌سازی ثبت‌نام برخی طلاب با خطا مواجه شد.', 'warning');
        }
        await StudentCourseProgressService.syncProgramEnrollmentProgress(programPayload, initialStudentIds).catch(err => {
          console.error('[STORAGE_FAILURE] Error syncing course progress for new program:', err);
        });
        window.dispatchEvent(new CustomEvent('collection_change_student_course_progress'));
      }

      await fetchData(false);
    } catch (error: any) {
      console.error('[STORAGE_FAILURE] Error adding program:', error);
      dispatchDatabaseToast(error?.message || 'خطا در افزودن برنامه. در حال بازهمگام‌سازی...', 'error');
      fetchData(false);
    } finally {
      setIsSavingProgram(false);
    }
  };

  const openEditProgramModal = (program: Program) => {
    setIsCustomTeacherEdit(false);
    setIsCustomRoomEdit(false);
    const fromEnrollments = enrollments
      .filter(e => String(e.programId) === String(program.id))
      .map(e => e.studentId);
    const combinedIds = Array.from(new Set([...(program.studentIds || []), ...fromEnrollments]));
    setEditSelectedStudentIds(combinedIds);
    setEditStudentIdsModified(false);
    setShowEditStudentsSection(false);
    setEditingProgram(program);
    const resolvedDays = getProgramDays(program);
    setEditModalDays(resolvedDays);

    const hasDailyMap = Boolean(
      program.dailyMadrasRooms &&
      typeof program.dailyMadrasRooms === 'object' &&
      Object.keys(program.dailyMadrasRooms).length > 0
    );
    setIsPerDayRoomEdit(hasDailyMap);
    if (hasDailyMap && program.dailyMadrasRooms) {
      const prefilled: Record<string, string> = {};
      resolvedDays.forEach((d) => {
        prefilled[d] = getProgramRoomForDay(program, d);
      });
      setEditDailyRooms(prefilled);
    } else {
      setEditDailyRooms({});
    }
    setIsCustomRoomEditByDay({});

    if (program.time) {
      const parsed = extractProgramTimeRange({ time: program.time });
      if (parsed) {
        setCustomStartEdit(parsed.startTime);
        setCustomEndEdit(parsed.endTime);
      }
    }
  };

  const handleEditProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProgram || isSavingProgram) return;

    // Check teacher conflict
    const targetTeacher = (editingProgram.teacher || '').trim();
    if (targetTeacher && targetTeacher !== '__OTHER__') {
      const conflict = getTeacherConflictDetails(targetTeacher, busyTeachersMapEdit);
      if (conflict) {
        dispatchDatabaseToast(`استاد «${targetTeacher}» در روز ${conflict.day} ساعت ${conflict.time} در کلاس «${conflict.programTitle}» مشغول تدریس است و تداخل دارد.`, 'error', 6000);
        return;
      }
    }

    // Check classroom / room conflict (uniform or per-day)
    const cleanedDailyRoomsEdit: Record<string, string> = {};
    if (isPerDayRoomEdit) {
      for (const day of editModalDays) {
        const dayRoom = (editDailyRooms[day] || '').trim();
        if (dayRoom && dayRoom !== '__OTHER__') {
          cleanedDailyRoomsEdit[day] = dayRoom;
          const dayMap = busyRoomsByDayEdit[day];
          if (dayMap) {
            const conflict = getClassroomConflictDetails(dayRoom, dayMap);
            if (conflict) {
              dispatchDatabaseToast(`مَدرَس «${dayRoom}» در روز ${day} ساعت ${conflict.time} برای کلاس «${conflict.programTitle}» رزرو شده و تداخل دارد.`, 'error', 6000);
              return;
            }
          }
        }
      }
    } else {
      const targetRoom = (editingProgram.madrasRoom || editingProgram.classroom || '').trim();
      if (targetRoom && targetRoom !== '__OTHER__') {
        const roomConflict = getClassroomConflictDetails(targetRoom, busyRoomsMapEdit);
        if (roomConflict) {
          dispatchDatabaseToast(`مَدرَس «${targetRoom}» در روز ${roomConflict.day} ساعت ${roomConflict.time} برای کلاس «${roomConflict.programTitle}» رزرو شده و تداخل دارد.`, 'error', 6000);
          return;
        }
      }
    }

    setIsSavingProgram(true);

    try {
      const dayStr = editModalDays.join(' ، ');
      const nowIso = new Date().toISOString();
      const uniqueEditedStudentIds = Array.from(new Set(editSelectedStudentIds));

      const uniqueEditDayRooms = Array.from(new Set(Object.values(cleanedDailyRoomsEdit)));
      const targetRoom = isPerDayRoomEdit
        ? (uniqueEditDayRooms[0] || (editingProgram.madrasRoom || editingProgram.classroom || '').trim())
        : (editingProgram.madrasRoom || editingProgram.classroom || '').trim();
      const hasDistinctPerDayEdit = isPerDayRoomEdit && Object.keys(cleanedDailyRoomsEdit).length > 0 && uniqueEditDayRooms.length > 1;

      const editTimeStr = editingProgram.time || '۰۸:۰۰ الی ۰۹:۰۰';
      const parsedEditRange = extractProgramTimeRange({ time: editTimeStr });
      const updatedProgram: Program = {
        ...editingProgram,
        title: (editingProgram.title || '').trim() || 'برنامه آموزشی',
        type: editingProgram.type,
        grade: editingProgram.grade || 'پایه 7',
        days: [...editModalDays],
        day: dayStr,
        time: editTimeStr,
        startTime: parsedEditRange?.startTime,
        endTime: parsedEditRange?.endTime,
        teacher: targetTeacher,
        madrasRoom: targetRoom,
        classroom: targetRoom,
        dailyMadrasRooms: hasDistinctPerDayEdit ? cleanedDailyRoomsEdit : undefined,
        representativeStudentIds: editingProgram.representativeStudentIds || [],
        representativeNames: editingProgram.representativeNames || [],
        customRepresentative: (editingProgram.representativeNames && editingProgram.representativeNames.length > 0) ? (editingProgram.customRepresentative || '') : '',
        parentProgramId: editingProgram.type === 'مشاوره' ? (editingProgram.parentProgramId || '') : '',
        subjectCategory: editingProgram.type === 'اصلی' ? editingProgram.subjectCategory : undefined,
        subjectBook: editingProgram.type === 'اصلی' ? editingProgram.subjectBook : undefined,
        subjectChapter: editingProgram.type === 'اصلی' ? editingProgram.subjectChapter : undefined,
        chapterId: editingProgram.type === 'اصلی' ? editingProgram.chapterId : undefined,
        studentIds: editStudentIdsModified ? uniqueEditedStudentIds : editingProgram.studentIds,
        hasExplicitEnrollment: editStudentIdsModified ? true : editingProgram.hasExplicitEnrollment,
        version: ((editingProgram as any).version || 0) + 1,
        updated_at: nowIso
      };

      const shouldSyncEnrollmentsFromEdit = editStudentIdsModified;

      // 1. Optimistic UI update & Persist program FIRST before secondary syncs
      setPrograms(prev => prev.map(p => p.id === editingProgram.id ? updatedProgram : p));
      setEditingProgram(null);
      setShowEditStudentsSection(false);
      setEditStudentIdsModified(false);

      await localDb.setDoc('programs', updatedProgram);

      try {
        localStorage.setItem('programs_updated_at', String(Date.now()));
      } catch {}
      window.dispatchEvent(new CustomEvent('collection_change_programs'));
      window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'programs' } }));

      dispatchDatabaseToast(`برنامه آموزشی «${updatedProgram.title}» با موفقیت بروزرسانی گردید.`, 'success');

      // 2. Secondary syncs AFTER program is safely saved
      if (targetTeacher) {
        await syncTeacherWithBank(targetTeacher, updatedProgram.title);
      }

      if (shouldSyncEnrollmentsFromEdit) {
        const currentEnrollments = enrollments.filter(e => String(e.programId) === String(updatedProgram.id));
        const fromEnrollmentIds = currentEnrollments.map(e => e.studentId);
        const previousStudentIds = Array.from(new Set([...(editingProgram.studentIds || []), ...fromEnrollmentIds]));
        const toAdd = uniqueEditedStudentIds.filter(id => !fromEnrollmentIds.includes(id));
        const toRemove = currentEnrollments.filter(e => !uniqueEditedStudentIds.includes(e.studentId));

        try {
          for (const studentId of toAdd) {
            await localDb.addDoc('enrollments', { studentId, programId: updatedProgram.id });
          }
          for (const enr of toRemove) {
            await localDb.deleteDoc('enrollments', enr.id);
          }
          const allCourseEnrolls = await localDb.getDocs<any>('course_enrollments');
          for (const ce of (allCourseEnrolls || [])) {
            if (String(ce.programId) === String(updatedProgram.id) && !uniqueEditedStudentIds.includes(String(ce.studentId))) {
              await localDb.deleteDoc('course_enrollments', ce.id);
            }
          }
          const existingCeIds = new Set(
            (allCourseEnrolls || [])
              .filter(ce => String(ce.programId) === String(updatedProgram.id))
              .map(ce => String(ce.studentId))
          );
          for (const studentId of toAdd) {
            if (!existingCeIds.has(String(studentId))) {
              await localDb.addDoc('course_enrollments', { studentId, programId: updatedProgram.id });
            }
          }
          window.dispatchEvent(new CustomEvent('collection_change_enrollments'));
        } catch (enrollErr) {
          console.error('[STORAGE_FAILURE] Error syncing edited enrollments:', enrollErr);
          dispatchDatabaseToast('خطا در همگام‌سازی طلاب ویرایش‌شده کلاس.', 'warning');
        }

        await StudentCourseProgressService.syncProgramEnrollmentProgress(
          updatedProgram,
          uniqueEditedStudentIds,
          previousStudentIds
        ).catch(err => {
          console.error('[STORAGE_FAILURE] Error syncing course progress on edit:', err);
        });
        window.dispatchEvent(new CustomEvent('collection_change_student_course_progress'));
      } else {
        const enrolledStudentIds = getProgramStudents(updatedProgram.id).map(s => s.id);
        await StudentCourseProgressService.syncProgramEnrollmentProgress(updatedProgram, enrolledStudentIds).catch(err => {
          console.error('[STORAGE_FAILURE] Error syncing course progress on edit:', err);
        });
      }

      await syncRepresentativeUsers([updatedProgram]).catch(err => {
        console.error('[STORAGE_FAILURE] Error syncing representative users on edit:', err);
      });

      await fetchData(false);
    } catch (error: any) {
      console.error('[STORAGE_FAILURE] Error editing program:', error);
      dispatchDatabaseToast(error?.message || 'خطا در بروزرسانی برنامه درسی.', 'error');
      fetchData(false);
    } finally {
      setIsSavingProgram(false);
    }
  };

  const handleSoftDeleteProgram = async (program: Program) => {
    // Directly perform permanent deletion so deleted classes are removed across all devices without lingering
    await handlePermanentDeleteProgram(program);
  };

  const handleReactivateProgram = async (program: Program) => {
    const id = program.id;
    const title = program.title;

    if (reactivatingProgramIds.has(id)) return;
    setReactivatingProgramIds(prev => new Set(prev).add(id));

    const originalPrograms = [...programs];
    const reactivatedProgram: Program = {
      ...program,
      isDeleted: false,
      status: 'active',
      deletedAt: undefined,
      version: ((program as any).version || 0) + 1,
      updated_at: new Date().toISOString()
    };

    setPrograms(prev => prev.map(item => item.id === id ? reactivatedProgram : item));
    dispatchDatabaseToast(`در حال فعال‌سازی مجدد کلاس «${title}»...`, 'info', 2000);

    try {
      await localDb.setDoc('programs', reactivatedProgram);

      // Restore in-progress courses for students of this reactivated program
      const reactivatedEnrolledIds = reactivatedProgram.studentIds && reactivatedProgram.studentIds.length > 0
        ? reactivatedProgram.studentIds
        : students.filter(s => s.grade === reactivatedProgram.grade || reactivatedProgram.grade === 'همه پایه‌ها').map(s => s.id);
      StudentCourseProgressService.syncProgramEnrollmentProgress(reactivatedProgram, reactivatedEnrolledIds).catch(console.error);

      await syncRepresentativeUsers();

      try {
        localStorage.setItem('programs_updated_at', String(Date.now()));
      } catch {}
      window.dispatchEvent(new CustomEvent('collection_change_programs'));
      window.dispatchEvent(new CustomEvent('collection_change_student_course_progress'));
      window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'programs' } }));

      dispatchDatabaseToast(`کلاس «${title}» با موفقیت فعال شد و به لیست برنامه‌های درسی بازگشت. تمام آمار گذشته آن اکنون معتبر است.`, 'success');
      fetchData();
    } catch (error: any) {
      console.error("[STORAGE_FAILURE] Error reactivating program:", error);
      setPrograms(originalPrograms);
      dispatchDatabaseToast(`خطا در فعال‌سازی مجدد کلاس «${title}». اطلاعات بازگردانده شد.`, 'error');
    } finally {
      setReactivatingProgramIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handlePermanentDeleteProgram = async (program: Program) => {
    const id = program.id;
    const title = program.title;

    if (deletingProgramIds.has(id)) return;

    const pinOk = await requestMasterPin(
      'delete-class',
      'تایید حذف کلاس',
      `برای حذف کلاس «${title}»، وارد کردن پین کد امنیتی ۸ رقمی الزامی است.`
    );
    if (!pinOk) return;

    setDeletingProgramIds(prev => new Set(prev).add(id));

    const originalPrograms = [...programs];
    const previousEnrolledIds = getProgramStudents(id).map(s => s.id);

    setPrograms(prev => prev.filter(item => item.id !== id));
    setProgramToDelete(null);
    setProgramToPermanentlyDelete(null);
    dispatchDatabaseToast(`در حال حذف کامل کلاس «${title}» از تمام دستگاه‌ها...`, 'info', 2500);

    try {
      // 1. Delete program doc from localDb & server
      await localDb.deleteDoc('programs', id);

      // 2. Revert in-progress courses for students enrolled in this deleted class
      await StudentCourseProgressService.syncProgramEnrollmentProgress(program, [], previousEnrolledIds).catch(console.error);

      // 3. Clean up enrollments
      const allEnrolls = await localDb.getDocs<any>('course_enrollments');
      for (const e of allEnrolls) {
        if (String(e.programId) === String(id)) {
          await localDb.deleteDoc('course_enrollments', e.id);
        }
      }
      const legacyEnrolls = await localDb.getDocs<any>('enrollments');
      for (const e of legacyEnrolls) {
        if (String(e.programId) === String(id)) {
          await localDb.deleteDoc('enrollments', e.id);
        }
      }

      // 4. Clean up all attendance sessions and logs for this program
      const allAttendance = await localDb.getDocs<any>('attendance');
      for (const att of allAttendance) {
        if (String(att.programId) === String(id)) {
          await localDb.deleteDoc('attendance', att.id);
        }
      }

      await syncRepresentativeUsers();

      try {
        localStorage.setItem('programs_updated_at', String(Date.now()));
      } catch {}
      window.dispatchEvent(new CustomEvent('collection_change_programs'));
      window.dispatchEvent(new CustomEvent('collection_change_enrollments'));
      window.dispatchEvent(new CustomEvent('collection_change_attendance'));
      window.dispatchEvent(new CustomEvent('collection_change_student_course_progress'));
      window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'programs' } }));

      dispatchDatabaseToast(`کلاس «${title}» و تمام سوابق مرتبط با آن به طور کامل از سیستم حذف شدند.`, 'success');
      fetchData(false);
    } catch (error: any) {
      console.error("[STORAGE_FAILURE] Error permanently deleting program:", error);
      setPrograms(originalPrograms);
      dispatchDatabaseToast(`خطا در حذف کلاس «${title}». اطلاعات بازگردانده شد.`, 'error');
    } finally {
      setDeletingProgramIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const deleteProgram = async (id: string) => {
    const p = programs.find(item => item.id === id);
    if (!p) return;
    setProgramToDelete(p);
  };

  const getProgramStudents = (programId: string) => {
    const prog = programs.find(p => String(p.id) === String(programId));
    const fromEnrollments = enrollments
      .filter(e => String(e.programId) === String(programId))
      .map(e => e.studentId);
    const combinedIds = new Set<string>([
      ...(prog?.studentIds || []),
      ...fromEnrollments
    ]);
    return students.filter(s => combinedIds.has(s.id)).sort((a, b) => compareStudentsByLastName(a, b));
  };

  // Get discussion groups linked to a program
  const getProgramDiscussionGroups = (program: Program) => {
    return discussionGroups.filter(g => {
      if (g.programId && g.programId === program.id) return true;
      if (g.programTitle && program.title && g.programTitle.trim() === program.title.trim()) return true;
      if (g.subject && program.title && (g.subject.includes(program.title) || program.title.includes(g.subject))) return true;
      return false;
    });
  };

  // Get discussion partner info for a student in this program or general
  const getStudentDiscussionInfo = (studentId: string, program?: Program) => {
    const relevantGroups = program ? getProgramDiscussionGroups(program) : discussionGroups;
    const matchingGroups = relevantGroups.filter(g => g.memberStudentIds?.includes(studentId));

    if (matchingGroups.length === 0) return null;

    const allPartnerNames: string[] = [];
    const groupTitles: string[] = [];

    matchingGroups.forEach(g => {
      if (!groupTitles.includes(g.title)) groupTitles.push(g.title);
      g.memberStudentIds?.filter(id => id !== studentId).forEach(partnerId => {
        const partnerStu = students.find(s => s.id === partnerId);
        const partnerDisplay = partnerStu ? formatStudentDisplayName(partnerStu, partnerStu.name) : '';
        if (partnerDisplay && !allPartnerNames.includes(partnerDisplay)) {
          allPartnerNames.push(partnerDisplay);
        }
      });
      g.externalMembers?.forEach(ext => {
        const label = `${ext} (سایر)`;
        if (!allPartnerNames.includes(label)) {
          allPartnerNames.push(label);
        }
      });
    });

    return {
      groups: matchingGroups,
      groupTitles,
      partnerNames: allPartnerNames,
      hasPartners: allPartnerNames.length > 0
    };
  };

  // Separate active programs and inactive/soft-deleted programs
  const activePrograms = useMemo(() => {
    return programs.filter(p => !p.isDeleted && p.status !== 'inactive' && p.status !== 'deleted');
  }, [programs]);

  const inactivePrograms = useMemo(() => {
    return programs.filter(p => p.isDeleted === true || p.status === 'inactive' || p.status === 'deleted');
  }, [programs]);

  const mainPrograms = useMemo(() => activePrograms.filter(p => p.type === 'اصلی'), [activePrograms]);
  const counselingPrograms = useMemo(() => activePrograms.filter(p => p.type === 'مشاوره'), [activePrograms]);

  const sortWithSelfReported = (progs: Program[]) => {
    if (!pushSelfReportedToBottom) return progs;
    return [...progs].sort((a, b) => {
      const isSelfA = isSelfReportedProgram(a);
      const isSelfB = isSelfReportedProgram(b);
      if (isSelfA && !isSelfB) return 1;
      if (!isSelfA && isSelfB) return -1;
      return 0;
    });
  };

  // Active Main Programs with Grade Filter, Search, Subject Sort, and Self-Reported Bottom Sort
  const activeMainPrograms = useMemo(() => {
    const filtered = mainPrograms
      .filter(p => isProgramMatchingGradeFilter(p, selectedGradeFilter))
      .filter(p => isProgramMatchingSearch(p, programSearchTerm));

    const sortedBySubject = sortMainPrograms(filtered, mainCourseSubjectSort);
    return sortWithSelfReported(sortedBySubject);
  }, [mainPrograms, selectedGradeFilter, programSearchTerm, mainCourseSubjectSort, pushSelfReportedToBottom]);

  // Active Counseling Programs ordered alphabetically (self-reported optionally at bottom)
  const activeCounselingPrograms = useMemo(() => {
    const rawCounselings = counselingPrograms
      .filter(p => isProgramMatchingGradeFilter(p, selectedGradeFilter))
      .filter(p => isProgramMatchingSearch(p, programSearchTerm))
      .sort(compareProgramTitlesFa);

    return sortWithSelfReported(rawCounselings);
  }, [counselingPrograms, selectedGradeFilter, programSearchTerm, pushSelfReportedToBottom]);

  const hierarchyMainPrograms = useMemo(() => {
    return activeMainPrograms;
  }, [activeMainPrograms]);

  // Excel Export for a single program
  const exportProgramToExcel = async (program: Program) => {
    const XLSX = await import('xlsx');
    const pStudents = getProgramStudents(program.id);
    const parentProg = program.parentProgramId ? programs.find(p => p.id === program.parentProgramId) : null;
    const repText = (program.representativeNames && program.representativeNames.length > 0)
      ? program.representativeNames.join(' ، ')
      : (program.customRepresentative || '---');

    const data = [
      ["گزارش طلاب کلاس / برنامه آموزشی"],
      ["عنوان کلاس", program.title],
      ["نوع برنامه", program.type],
      ...(parentProg ? [["درس اصلی مرتبط", parentProg.title]] : []),
      ["استاد مربوطه", program.teacher || '---'],
      ["نماینده / نمایندگان کلاس", repText],
      ["زمان برگزاری", `${program.day || ''} - ${program.time || ''}`],
      ["تعداد طلاب ثبت‌نام شده", pStudents.length],
      [],
      ["ردیف", "نام خانوادگی و نام", "پایه تحصیلی", "کد ملی", "شماره تماس", "وضعیت معممی"]
    ];

    pStudents.forEach((st, idx) => {
      data.push([
        (idx + 1).toString(),
        formatStudentDisplayName(st, st.name || ''),
        st.grade || '---',
        st.nationalId || '---',
        st.phoneNumber || '---',
        st.tammomStatus || '---'
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = [{ wch: 8 }, { wch: 25 }, { wch: 12 }, { wch: 15 }, { wch: 15 }, { wch: 15 }];
    const wb = XLSX.utils.book_new();
    const sheetName = program.title.replace(/[\\/*?:[\]]/g, '_').slice(0, 28) || 'کلاس';
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, `کلاس_${program.title.replace(/\s+/g, '_')}_${new Date().toLocaleDateString('fa-IR-u-nu-latn').replace(/\//g, '-')}.xlsx`);
  };

  // Excel Export for ALL programs in a single workbook
  const exportAllProgramsToExcel = async () => {
    if (programs.length === 0) {
      alert('هیچ برنامه‌ای برای خروجی وجود ندارد.');
      return;
    }

    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();

    // Sheet 1: Summary of all classes
    const summaryData = [
      ["لیست و مشخصات کلی تمام برنامه‌های آموزشی مدرسه"],
      ["تاریخ گزارش", new Date().toLocaleDateString('fa-IR-u-nu-latn')],
      ["تعداد کل کلاس‌ها", programs.length],
      [],
      ["ردیف", "عنوان کلاس", "نوع برنامه", "درس اصلی مرتبط (در صورت مشاوره)", "استاد", "نماینده کلاس", "زمان", "تعداد طلاب"]
    ];

    programs.forEach((p, idx) => {
      const pStudents = getProgramStudents(p.id);
      const parentProg = p.parentProgramId ? programs.find(parent => parent.id === p.parentProgramId) : null;
      const repText = (p.representativeNames && p.representativeNames.length > 0)
        ? p.representativeNames.join(' ، ')
        : (p.customRepresentative || '---');

      summaryData.push([
        (idx + 1).toString(),
        p.title,
        p.type,
        parentProg ? parentProg.title : '---',
        p.teacher || '---',
        repText,
        `${p.day || ''} ${p.time || ''}`.trim() || '---',
        pStudents.length.toString()
      ]);
    });

    const summaryWs = XLSX.utils.aoa_to_sheet(summaryData);
    summaryWs['!cols'] = [{ wch: 8 }, { wch: 25 }, { wch: 15 }, { wch: 22 }, { wch: 20 }, { wch: 20 }, { wch: 18 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, summaryWs, 'خلاصه همه کلاس‌ها');

    // Individual Sheets
    programs.forEach(program => {
      const pStudents = getProgramStudents(program.id);
      const parentProg = program.parentProgramId ? programs.find(p => p.id === program.parentProgramId) : null;
      const repText = (program.representativeNames && program.representativeNames.length > 0)
        ? program.representativeNames.join(' ، ')
        : (program.customRepresentative || '---');

      const data = [
        ["مشخصات کلاس", program.title],
        ["نوع برنامه", program.type],
        ...(parentProg ? [["درس اصلی مرتبط", parentProg.title]] : []),
        ["استاد", program.teacher || '---'],
        ["نماینده کلاس", repText],
        ["زمان", `${program.day || ''} - ${program.time || ''}`],
        ["تعداد طلاب", pStudents.length],
        [],
        ["ردیف", "نام خانوادگی و نام", "پایه تحصیلی", "کد ملی", "شماره تماس"]
      ];

      pStudents.forEach((st, idx) => {
        data.push([
          (idx + 1).toString(),
          formatStudentDisplayName(st, st.name || ''),
          st.grade || '---',
          st.nationalId || '---',
          st.phoneNumber || '---'
        ]);
      });

      const ws = XLSX.utils.aoa_to_sheet(data);
      ws['!cols'] = [{ wch: 8 }, { wch: 25 }, { wch: 12 }, { wch: 15 }, { wch: 15 }];
      const sheetName = program.title.replace(/[\\/*?:[\]]/g, '_').slice(0, 25) || `کلاس ${program.id}`;
      
      // Ensure unique sheet name
      let uniqueName = sheetName;
      let counter = 1;
      while (wb.SheetNames.includes(uniqueName)) {
        uniqueName = `${sheetName.slice(0, 20)}_${counter}`;
        counter++;
      }

      XLSX.utils.book_append_sheet(wb, ws, uniqueName);
    });

    XLSX.writeFile(wb, `لیست_جامع_کلاس_ها_و_طلاب_${new Date().toLocaleDateString('fa-IR-u-nu-latn').replace(/\//g, '-')}.xlsx`);
  };

  // PDF Export for an individual program
  const handleExportProgramPdf = async (program: Program) => {
    const pStudents = getProgramStudents(program.id);
    setActivePrintClass({ program, students: pStudents });
    setIsExportingClassPdf(true);

    setTimeout(async () => {
      if (classPdfPrintRef.current) {
        try {
          await exportElementToPdf({
            element: classPdfPrintRef.current,
            filename: `گزارش_کلاس_${program.title.replace(/\s+/g, '_')}_${new Date().toLocaleDateString('fa-IR-u-nu-latn').replace(/\//g, '-')}.pdf`,
            orientation: 'portrait',
            marginMM: 8
          });
        } catch (err) {
          console.error('PDF Export error:', err);
          alert('خطا در تولید فایل PDF کلاس');
        } finally {
          setIsExportingClassPdf(false);
        }
      } else {
        setIsExportingClassPdf(false);
      }
    }, 150);
  };

  // Image Export for the Hierarchy Chart
  const handleExportHierarchyImage = async () => {
    if (!hierarchyChartRef.current) return;
    setIsExportingImage(true);
    try {
      await exportElementToImage({
        element: hierarchyChartRef.current,
        filename: `نمودار_سلسله_مراتبی_دروس_و_مشاوره‌ها_${new Date().toLocaleDateString('fa-IR-u-nu-latn').replace(/\//g, '-')}.png`,
        backgroundColor: '#ffffff',
        scale: 2
      });
    } catch (err) {
      console.error('Image Export Error:', err);
      alert('خطا در گرفتن خروجی تصویر از نمودار');
    } finally {
      setIsExportingImage(false);
    }
  };

  // PDF Export for the Hierarchy Chart
  const handleExportHierarchyPdf = async () => {
    if (!hierarchyPdfPrintRef.current) return;
    setIsExportingHierarchyPdf(true);
    try {
      await exportElementToPdf({
        element: hierarchyPdfPrintRef.current,
        filename: `گزارش_نمودار_سلسله_مراتبی_کلاس‌ها_${new Date().toLocaleDateString('fa-IR-u-nu-latn').replace(/\//g, '-')}.pdf`,
        orientation: 'landscape',
        marginMM: 8
      });
    } catch (err) {
      console.error('Hierarchy PDF Export Error:', err);
      alert('خطا در تولید PDF نمودار');
    } finally {
      setIsExportingHierarchyPdf(false);
    }
  };

  const typesMap: Record<string, string> = {
    'اصلی': 'کلاس‌های اصلی',
    'مشاوره': 'کلاس‌های مشاوره',
    'پژوهش': 'واحد پژوهش',
    'دروس 5 شنبه': 'برنامه‌های ۵ شنبه',
    'سایر': 'سایر برنامه‌ها'
  };

  const renderProgramCard = (program: Program, cardType: string) => {
    const programStudents = getProgramStudents(program.id);
    const parentProg = program.parentProgramId ? programs.find(p => p.id === program.parentProgramId) : null;
    const attachedCounselings = cardType === 'اصلی' 
      ? counselingPrograms.filter(cp => cp.parentProgramId === program.id)
      : [];

    const isSelfReport = isSelfReportedProgram(program);
    const repNames = (program.representativeNames && program.representativeNames.length > 0)
      ? program.representativeNames.join(' ، ')
      : (program.customRepresentative || '');

    // Soft, delicate pastel background tint based on category/type
    const category = program.subjectCategory || getCourseSubjectCategory(program);
    const cardBgClass = 
      cardType === 'مشاوره' ? "bg-gradient-to-br from-amber-50/70 via-orange-50/25 to-white hover:from-amber-50/90" :
      cardType === 'دروس 5 شنبه' ? "bg-gradient-to-br from-purple-50/70 via-fuchsia-50/25 to-white hover:from-purple-50/90" :
      category === 'اصول' ? "bg-gradient-to-br from-sky-50/70 via-blue-50/25 to-white hover:from-sky-50/90" :
      category === 'فقه' ? "bg-gradient-to-br from-emerald-50/70 via-teal-50/25 to-white hover:from-emerald-50/90" :
      category === 'فلسفه' ? "bg-gradient-to-br from-amber-50/70 via-yellow-50/25 to-white hover:from-amber-50/90" :
      "bg-gradient-to-br from-slate-50/80 via-indigo-50/20 to-white hover:from-slate-100/90";

    const isCardElevated = openMenuCardId === program.id || expandedDaysCardId === program.id || hoveredDaysCardId === program.id;

    return (
      <div 
        key={program.id}
        className={cn(
          "relative group rounded-2xl p-[2px] transition-all duration-300",
          isCardElevated ? "z-50" : "z-10",
          !openMenuCardId && "transform hover:-translate-y-1 hover:scale-[1.012]"
        )}
      >
        {/* Animated Electric Border Glow Effect on Mouse Hover */}
        <div className="absolute inset-0 rounded-2xl overflow-hidden opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none z-0">
          <motion.div 
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 4, ease: "linear" }}
            className="w-[220%] h-[220%] -translate-x-1/2 -translate-y-1/2 absolute top-1/2 left-1/2 bg-[conic-gradient(from_0deg,#6366f1,#a855f7,#ec4899,#06b6d4,#10b981,#6366f1)] opacity-70 blur-[1px]"
          />
        </div>

        {/* Main Card Surface */}
        <div className={cn(
          "relative z-10 rounded-[14px] p-4 sm:p-5 border border-slate-200/90 shadow-2xs hover:shadow-xl transition-all duration-300 flex flex-col gap-3.5",
          cardBgClass
        )}>
          {/* Card Header Row */}
          <div className="flex items-start justify-between gap-3">
            <div 
              className="flex-1 cursor-pointer select-none min-w-0"
              onClick={() => setSelectedProgramId(selectedProgramId === program.id ? null : program.id)}
            >
              {/* Prominent Dedicated Program Title Banner at Very Top of Card */}
              <div className="pb-2.5 mb-2.5 border-b border-slate-200/80 flex items-center justify-between gap-2 flex-wrap">
                <h4 className="font-black text-slate-950 text-base sm:text-lg tracking-tight hover:text-indigo-700 transition-colors leading-snug">
                  {program.title}
                </h4>

                {program.grade && (
                  <span className="text-[11px] font-black px-2.5 py-0.5 bg-indigo-100/90 text-indigo-900 rounded-lg border border-indigo-200/90 flex items-center gap-1 shadow-2xs shrink-0">
                    <GraduationCap size={12} className="text-indigo-600" />
                    <span>{program.grade}</span>
                  </span>
                )}
              </div>

              {/* Curriculum & Meta Badges Row Underneath Title */}
              <div className="flex items-center gap-2 flex-wrap mb-2.5">
                {/* Self-Reporting Badge */}
                {isSelfReport && (
                  <span className="text-[11px] font-black px-2.5 py-0.5 bg-emerald-600 text-white rounded-full flex items-center gap-1 shadow-xs ring-2 ring-emerald-300">
                    <UserCheck size={12} className="text-emerald-100" />
                    <span>خوداظهاری طلاب</span>
                  </span>
                )}

                {/* Subject Category, Book & Chapter Badges */}
                {(program.subjectCategory || program.type === 'اصلی') && (
                  (() => {
                    const cat = (program.subjectCategory || getCourseSubjectCategory(program) || '').trim() === 'اصول فقه'
                      ? 'اصول'
                      : (program.subjectCategory || getCourseSubjectCategory(program));
                    if (cat === 'سایر' && !program.subjectBook) return null;
                    return (
                      <>
                        <span className={cn(
                          "text-[11px] font-black px-2.5 py-0.5 rounded-lg border flex items-center gap-1 shadow-2xs",
                          cat === 'اصول' ? "bg-blue-100/90 text-blue-900 border-blue-200" :
                          cat === 'فقه' ? "bg-emerald-100/90 text-emerald-900 border-emerald-200" :
                          cat === 'فلسفه' ? "bg-amber-100/90 text-amber-900 border-amber-200" :
                          "bg-purple-100/90 text-purple-900 border-purple-200"
                        )}>
                          <BookOpen size={11} />
                          <span>{cat}</span>
                          {program.subjectBook && <span className="font-bold text-slate-800">({program.subjectBook})</span>}
                        </span>
                        {program.subjectChapter && (
                          <span className="text-[11px] font-black px-2.5 py-0.5 bg-amber-100/90 text-amber-950 rounded-lg border border-amber-200/90 flex items-center gap-1 shadow-2xs">
                            <span>بخش: {program.subjectChapter}</span>
                          </span>
                        )}
                      </>
                    );
                  })()
                )}

                {/* Counseling Parent Badge */}
                {cardType === 'مشاوره' && parentProg && (
                  <span className="text-[11px] font-black px-2.5 py-0.5 bg-amber-100 text-amber-950 rounded-lg border border-amber-300/80 flex items-center gap-1 shadow-2xs">
                    <GitFork size={11} className="text-amber-700" />
                    <span>درس اصلی: {parentProg.title}</span>
                  </span>
                )}

                {/* Attached Counselings Count Badge */}
                {cardType === 'اصلی' && attachedCounselings.length > 0 && (
                  <span className="text-[11px] font-black px-2.5 py-0.5 bg-indigo-100 text-indigo-950 rounded-lg border border-indigo-200 flex items-center gap-1 shadow-2xs">
                    <MessageSquare size={11} className="text-indigo-600" />
                    <span>{attachedCounselings.length} مشاوره مرتبط</span>
                  </span>
                )}
              </div>

              {/* Program Details: Room, Time, Days (Hidden by default), Teacher (Prominent), Students (Prominent) */}
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium">
                {/* Classroom */}
                {getProgramRoomsSummary(program) && (
                  <span className="flex items-center gap-1 text-slate-700 font-bold bg-slate-100/90 px-2.5 py-1 rounded-xl border border-slate-200/80 shadow-2xs">
                    <DoorOpen size={14} className="text-indigo-600 shrink-0" />
                    <span>مَدرَس: {getProgramRoomsSummary(program)}</span>
                  </span>
                )}

                {/* Time */}
                {program.time && (
                  <span className="flex items-center gap-1 text-slate-700 font-bold bg-slate-100/90 px-2.5 py-1 rounded-xl border border-slate-200/80 shadow-2xs">
                    <Clock size={14} className="text-indigo-500" />
                    <span>ساعت: {program.time}</span>
                  </span>
                )}

                {/* Days Hidden by Default - Revealed on Hover / Click Button */}
                <div 
                  className="relative inline-block"
                  onMouseEnter={() => setHoveredDaysCardId(program.id)}
                  onMouseLeave={() => setHoveredDaysCardId(null)}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setExpandedDaysCardId(expandedDaysCardId === program.id ? null : program.id);
                    }}
                    className="flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-indigo-50/90 hover:bg-indigo-100 text-indigo-900 px-2.5 py-1 rounded-xl transition-all border border-indigo-200/80 shadow-2xs cursor-pointer"
                    title="کلیک یا هوور جهت مشاهده روزهای برگزاری"
                  >
                    <Calendar size={13} className="text-indigo-600" />
                    <span>روزهای برگزاری</span>
                    <ChevronDown size={12} className={cn("text-indigo-500 transition-transform duration-200", (expandedDaysCardId === program.id || hoveredDaysCardId === program.id) && "rotate-180")} />
                  </button>

                  <AnimatePresence>
                    {(expandedDaysCardId === program.id || hoveredDaysCardId === program.id) && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute bottom-full right-0 mb-1.5 z-50 bg-slate-900 text-white p-2.5 rounded-xl shadow-2xl text-xs font-bold whitespace-nowrap flex items-center gap-2 border border-slate-700 pointer-events-none"
                      >
                        <span className="text-amber-400 font-bold">روزها:</span>
                        <span className="text-slate-100 font-black">{program.day || (Array.isArray(program.days) && program.days.length > 0 ? program.days.join(' ، ') : 'تعیین نشده')}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Teacher Name - Prominent, Larger & Distinct */}
                <motion.span 
                  whileHover={{ scale: 1.04, y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-purple-100 via-violet-100 to-indigo-100 text-violet-950 border border-violet-300 rounded-xl text-xs sm:text-sm font-black shadow-xs shadow-violet-200/60 cursor-default group/teacher"
                >
                  <User size={15} className="text-violet-700 group-hover/teacher:rotate-12 transition-transform duration-300 shrink-0" />
                  <span className="text-xs text-violet-700 font-bold">استاد:</span>
                  <span className="text-violet-950 font-extrabold tracking-tight text-sm">{program.teacher || 'تعیین نشده'}</span>
                </motion.span>

                {/* Representative Name Badge */}
                {repNames && (
                  <span className="flex items-center gap-1 text-teal-900 font-bold bg-teal-100/90 border border-teal-300 px-2.5 py-1 rounded-xl text-xs shadow-2xs">
                    <UserCheck size={14} className="text-teal-700" />
                    <span>نماینده: {repNames}</span>
                  </span>
                )}

                {/* Student Count Badge - Prominent & Larger */}
                <motion.span 
                  whileHover={{ scale: 1.04, y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-blue-100 via-indigo-100 to-sky-100 text-indigo-950 border border-indigo-300 rounded-xl text-xs sm:text-sm font-black shadow-xs shadow-indigo-200/60 cursor-default"
                >
                  <Users size={15} className="text-indigo-700 shrink-0" />
                  <span className="text-xs text-indigo-700 font-bold">تعداد طلاب:</span>
                  <span className="text-indigo-950 font-black text-sm">{programStudents.length} نفر</span>
                </motion.span>
              </div>
            </div>

            {/* 3-Dots Action Dropdown Menu Button */}
            <div className="relative shrink-0 z-50">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenuCardId(openMenuCardId === program.id ? null : program.id);
                }}
                className="p-2 text-slate-500 hover:text-indigo-700 hover:bg-white active:bg-indigo-50 rounded-xl transition-all cursor-pointer border border-slate-200 hover:border-indigo-300 shadow-2xs"
                title="منوی عملیات و خروجی‌ها"
              >
                <MoreVertical size={18} />
              </button>

              <AnimatePresence>
                {openMenuCardId === program.id && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={(e) => { e.stopPropagation(); setOpenMenuCardId(null); }} />
                    <motion.div
                      initial={{ opacity: 0, scale: 0.92, y: 4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.92, y: 4 }}
                      transition={{ duration: 0.15 }}
                      onClick={(e) => e.stopPropagation()}
                      className="absolute left-0 top-full mt-1.5 w-56 bg-white rounded-2xl shadow-2xl border border-slate-200 py-2 z-50 overflow-hidden text-xs font-bold divide-y divide-slate-100"
                    >
                      <div className="py-1">
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuCardId(null);
                            exportProgramToExcel(program);
                          }}
                          className="w-full px-3.5 py-2.5 text-right text-emerald-800 hover:bg-emerald-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                        >
                          <FileSpreadsheet size={16} className="text-emerald-600" />
                          <span>خروجی اکسل (Excel)</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuCardId(null);
                            handleExportProgramPdf(program);
                          }}
                          disabled={isExportingClassPdf}
                          className="w-full px-3.5 py-2.5 text-right text-indigo-800 hover:bg-indigo-50 flex items-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <FileText size={16} className="text-indigo-600" />
                          <span>خروجی فایل PDF</span>
                        </button>
                      </div>

                      {isAuthorizedToEdit && (
                        <div className="py-1">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuCardId(null);
                              openRepModal('card', program);
                            }}
                            className="w-full px-3.5 py-2.5 text-right text-teal-800 hover:bg-teal-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <UserCheck size={16} className="text-teal-600" />
                            <span>تعیین / ویرایش نماینده</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuCardId(null);
                              openEditProgramModal(program);
                            }}
                            className="w-full px-3.5 py-2.5 text-right text-blue-800 hover:bg-blue-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <Edit3 size={16} className="text-blue-600" />
                            <span>ویرایش مشخصات کلاس</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuCardId(null);
                              setProgramToPermanentlyDelete(program);
                            }}
                            className="w-full px-3.5 py-2.5 text-right text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 transition-colors cursor-pointer"
                          >
                            <Trash2 size={16} className="text-rose-600" />
                            <span>حذف کامل کلاس</span>
                          </button>
                        </div>
                      )}
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Attached Counselings Preview */}
          {cardType === 'اصلی' && attachedCounselings.length > 0 && (
            <div className="bg-indigo-50/70 p-2.5 rounded-xl border border-indigo-200/80 text-xs text-indigo-950 flex flex-col gap-1">
              <span className="font-bold text-[11px] text-indigo-900 flex items-center gap-1">
                <Sparkles size={12} className="text-indigo-600" />
                <span>کلاس‌های مشاوره متصل:</span>
              </span>
              <div className="flex flex-wrap gap-2 mt-0.5">
                {attachedCounselings.map(c => (
                  <span key={c.id} className="bg-white px-2.5 py-0.5 rounded-lg border border-indigo-200 font-bold text-[11px] flex items-center gap-1 shadow-2xs">
                    <span>{c.title}</span>
                    <span className="text-slate-500 font-normal">({c.teacher || 'بدون استاد'})</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Expandable Enrolled Students List */}
          {selectedProgramId === program.id && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="pt-3 border-t border-slate-200 space-y-3"
            >
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h5 className="text-xs font-bold text-slate-700">طلاب ثبت‌نام شده ({programStudents.length} نفر):</h5>
                <div className="flex items-center gap-2">
                  <button 
                    type="button"
                    onClick={() => handleCopyClassPhoneNumbers(program, programStudents)}
                    className="flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 rounded-lg text-xs font-bold transition-all border border-emerald-200 shadow-2xs cursor-pointer"
                    title="کپی شماره تلفن تمام طلاب عضو این کلاس جهت استفاده در پنل پیامک"
                  >
                    <Copy size={13} className="text-emerald-600" />
                    <span>کپی شماره تلفن طلاب ({programStudents.filter(s => !!s.phoneNumber).length})</span>
                  </button>

                  {isAuthorizedToEdit && (
                    <button 
                      type="button"
                      onClick={() => handleEnrollClick(program.id)}
                      className="flex items-center gap-1 px-3 py-1 bg-indigo-50 text-indigo-700 rounded-lg text-xs font-bold hover:bg-indigo-100 transition-colors border border-indigo-200/80 cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>مدیریت و افزودن طالبان</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {programStudents.map(student => (
                  <div key={student.id} className="bg-white/80 border border-slate-200/80 px-3 py-2 rounded-xl text-xs text-slate-800 flex items-center justify-between shadow-2xs">
                    <span className="font-bold">{formatStudentDisplayName(student, student.name)}</span>
                    <span className="text-[10px] text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">پایه {student.grade}</span>
                  </div>
                ))}
                {programStudents.length === 0 && (
                  <p className="text-xs text-slate-400 col-span-2 py-3 text-center italic">هنوز طلبی برای این کلاس ثبت نشده است.</p>
                )}
              </div>
            </motion.div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={cn(isAdminMobile ? "space-y-4" : "space-y-10")} dir="rtl">
      {isAdminMobile ? (
        <div className="space-y-3">
          <MobileSectionHeader
            title="برنامه‌های مدرسه و مشاوره درسی"
            subtitle="مدیریت کلاس‌های اصلی، مشاوره‌ها و ثبت‌نام طلاب"
            icon={<BookOpen size={20} />}
            variant="indigo"
            badgeText={`${programs.length} برنامه`}
            primaryAction={
              isAuthorizedToEdit
                ? {
                    id: 'add-program',
                    label: 'افزودن برنامه جدید',
                    icon: <Plus size={16} />,
                    tone: 'primary',
                    onClick: () => {
                      setEditingProgram(null);
                      setShowAddStudentsSection(false);
                      setIsCustomTeacherAdd(false);
                      setIsCustomRoomAdd(false);
                      setCustomStartAdd('08:00');
                      setCustomEndAdd('09:00');
                      setAddModalDays(DEFAULT_MAIN_DAYS);
                      setNewProgram({
                        title: '',
                        type: 'اصلی',
                        grade: selectedGradeFilter !== 'all' ? selectedGradeFilter : 'پایه 7',
                        day: '',
                        time: '۰۸:۰۰ الی ۰۹:۰۰',
                        teacher: '',
                        madrasRoom: '',
                        parentProgramId: '',
                        representativeStudentIds: [],
                        representativeNames: [],
                        studentIds: [],
                      });
                      setShowAddModal(true);
                    },
                  }
                : undefined
            }
            secondaryActions={[
              {
                id: 'export-excel-all',
                label: 'اکسل همه کلاس‌ها',
                icon: <FileSpreadsheet size={15} />,
                tone: 'emerald',
                onClick: exportAllProgramsToExcel,
              },
              {
                id: 'teacher-eval-modal',
                label: 'ارزیابی اساتید (A5)',
                icon: <GraduationCap size={15} />,
                tone: 'amber',
                onClick: () => {
                  if (programs.length > 0 && !evalSelectedProgramId) {
                    setEvalSelectedProgramId(programs[0].id);
                  }
                  setShowTeacherEvalModal(true);
                },
              },
            ]}
          />

          <MobileHorizontalTabs
            activeId={selectedGradeFilter}
            onChange={setSelectedGradeFilter}
            tabs={GRADE_FILTER_OPTIONS.map((opt) => {
              const targetDigit = opt.id.replace(/[^0-9]/g, '');
              const count =
                opt.id === 'all'
                  ? programs.length
                  : programs.filter((p) => {
                      if (!p.grade) return false;
                      const g = p.grade.trim();
                      const pDigits = g.replace(/[۰-۹]/g, (d) => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]);
                      return g === opt.id || (targetDigit && pDigits.includes(targetDigit));
                    }).length;
              return {
                id: opt.id,
                label: opt.id === 'all' ? 'همه پایه‌ها' : opt.label,
                badge: count,
              };
            })}
          />

          <MobileSearchFilterBar
            value={programSearchTerm}
            onChange={setProgramSearchTerm}
            placeholder="جستجوی درس، استاد، مَدرَس یا روز..."
            onToggleFilters={() => setMobileControlsOpen((p) => !p)}
            filtersOpen={mobileControlsOpen}
            activeFilterCount={
              (mainCourseSubjectSort !== 'default' ? 1 : 0) +
              (enableCounselingSpacing ? 1 : 0) +
              (pushSelfReportedToBottom ? 1 : 0)
            }
          />

          {mobileControlsOpen && (
            <div className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-3 shadow-xs">
              <div className="space-y-1.5">
                <span className="text-[11px] font-black text-slate-600 block">اولویت درس اصلی:</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['default', 'اصول', 'فقه', 'فلسفه'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setMainCourseSubjectSort(mode)}
                      className={cn(
                        'min-h-[38px] rounded-xl text-xs font-black border transition-all cursor-pointer',
                        mainCourseSubjectSort === mode
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-slate-50 text-slate-700 border-slate-200'
                      )}
                    >
                      {mode === 'default' ? 'همه' : mode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-black text-slate-600 block">حالت نمایش کلاس‌ها:</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setProgramViewMode('compact')}
                    className={cn(
                      'min-h-[38px] px-2.5 rounded-xl text-xs font-black border flex items-center justify-center gap-1.5 transition-all cursor-pointer',
                      programViewMode === 'compact'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    )}
                  >
                    <LayoutGrid size={14} />
                    <span>جمع‌وجور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProgramViewMode('detailed')}
                    className={cn(
                      'min-h-[38px] px-2.5 rounded-xl text-xs font-black border flex items-center justify-center gap-1.5 transition-all cursor-pointer',
                      programViewMode === 'detailed'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200'
                    )}
                  >
                    <Rows3 size={14} />
                    <span>کارت کامل</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setPushSelfReportedToBottom(!pushSelfReportedToBottom)}
                  className={cn(
                    'min-h-[42px] px-3 rounded-xl text-xs font-black border flex items-center justify-between cursor-pointer',
                    pushSelfReportedToBottom
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <UserCheck size={15} />
                    <span>خوداظهاری در انتهای لیست</span>
                  </span>
                  {pushSelfReportedToBottom && <Check size={15} className="text-emerald-600" />}
                </button>

                <button
                  type="button"
                  onClick={() => setEnableCounselingSpacing(!enableCounselingSpacing)}
                  className={cn(
                    'min-h-[42px] px-3 rounded-xl text-xs font-black border flex items-center justify-between cursor-pointer',
                    enableCounselingSpacing
                      ? 'bg-amber-50 text-amber-950 border-amber-300'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  )}
                >
                  <span className="flex items-center gap-1.5">
                    <Layers size={15} />
                    <span>هم‌ترازی با درس اصلی</span>
                  </span>
                  {enableCounselingSpacing && <Check size={15} className="text-amber-600" />}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Top Bar Header */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
            <div>
              <h2 className="text-2xl font-black text-slate-900 flex items-center gap-2">
                <BookOpen className="text-indigo-600" size={28} />
                <span>برنامه‌های مدرسه و مشاوره درسی</span>
              </h2>
              <p className="text-xs text-slate-500 font-medium mt-1">
                مدیریت کلاس‌های اصلی، برنامه‌های مشاوره مرتبط، ثبت‌نام طلاب و رسم نمودار سلسله‌مراتبی
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button 
                onClick={exportAllProgramsToExcel}
                className="flex items-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl font-bold text-xs transition-all shadow-sm hover:shadow-md cursor-pointer"
                title="خروجی فایل اکسل از لیست تمام برنامه‌ها و طلاب"
              >
                <FileSpreadsheet size={16} />
                <span>خروجی اکسل همه کلاس‌ها</span>
              </button>

              <button 
                type="button"
                onClick={() => {
                  if (programs.length > 0 && !evalSelectedProgramId) {
                    setEvalSelectedProgramId(programs[0].id);
                  }
                  setShowTeacherEvalModal(true);
                }}
                className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 active:bg-slate-950 text-white rounded-xl font-extrabold text-xs transition-all shadow-md hover:shadow-lg border border-slate-700 cursor-pointer"
                title="تولید فرم‌های ارزیابی اختصاصی A5 اساتید از طلاب کلاس"
              >
                <GraduationCap size={18} className="text-amber-400" />
                <span>ارزیابی از اساتید (چاپ A5 / Word)</span>
              </button>

              {isAuthorizedToEdit ? (
                <button 
                  onClick={() => {
                    setEditingProgram(null);
                    setShowAddStudentsSection(false);
                    setIsCustomTeacherAdd(false);
                    setIsCustomRoomAdd(false);
                    setCustomStartAdd('08:00');
                    setCustomEndAdd('09:00');
                    setAddModalDays(DEFAULT_MAIN_DAYS);
                    setNewProgram({ 
                      title: '', 
                      type: 'اصلی', 
                      grade: selectedGradeFilter !== 'all' ? selectedGradeFilter : 'پایه 7',
                      day: '', 
                      time: '۰۸:۰۰ الی ۰۹:۰۰', 
                      teacher: '', 
                      madrasRoom: '',
                      parentProgramId: '',
                      representativeStudentIds: [],
                      representativeNames: [],
                      studentIds: []
                    });
                    setShowAddModal(true);
                  }}
                  className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-xl font-black text-xs transition-all shadow-md hover:shadow-lg cursor-pointer"
                >
                  <Plus size={18} />
                  <span>افزودن برنامه جدید</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 text-slate-600 rounded-xl border border-slate-200 text-xs font-bold">
                  <Eye size={14} className="text-slate-500" />
                  <span>حالت مشاهده برنامه‌ها</span>
                </div>
              )}
            </div>
          </div>

          {/* Grade Filter Bar */}
          <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <GraduationCap className="text-indigo-600" size={18} />
              <span>نمایش بر اساس پایه تحصیلی:</span>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0">
              {GRADE_FILTER_OPTIONS.map(opt => {
                const isSelected = selectedGradeFilter === opt.id;
                const targetDigit = opt.id.replace(/[^0-9]/g, '');
                const count = opt.id === 'all' 
                  ? programs.length 
                  : programs.filter(p => {
                      if (!p.grade) return false;
                      const g = p.grade.trim();
                      const pDigits = g.replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]);
                      return g === opt.id || (targetDigit && pDigits.includes(targetDigit));
                    }).length;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedGradeFilter(opt.id)}
                    className={cn(
                      "px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer",
                      isSelected
                        ? "bg-indigo-600 text-white shadow-sm shadow-indigo-200 scale-[1.02]"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                    )}
                  >
                    <span>{opt.label}</span>
                    <span className={cn(
                      "px-1.5 py-0.5 rounded-md text-[10px] font-mono",
                      isSelected ? "bg-white/20 text-white" : "bg-white text-slate-600 border border-slate-200"
                    )}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search, Subject Sort, Visual Alignment & Self-Reported Toggle Control Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
              {/* Search Box */}
              <div className="relative flex-1">
                <Search size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text"
                  placeholder="جستجوی درس (مثل: استصحاب، مکاسب)، نام استاد، شماره مَدرَس، روز..."
                  value={programSearchTerm}
                  onChange={(e) => setProgramSearchTerm(e.target.value)}
                  className="w-full pr-10 pl-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-all"
                />
                {programSearchTerm && (
                  <button 
                    type="button" 
                    onClick={() => setProgramSearchTerm('')}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Sort, Alignment & Self-Reported Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Self-Reported Sort Toggle */}
                <button
                  type="button"
                  onClick={() => setPushSelfReportedToBottom(!pushSelfReportedToBottom)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer select-none",
                    pushSelfReportedToBottom
                      ? "bg-emerald-600 text-white border-emerald-700 font-black shadow-xs"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
                  )}
                  title="نمایش کلاس‌های خوداظهاری در انتهای لیست کلاس‌ها"
                >
                  <UserCheck size={15} />
                  <span>خوداظهاری در انتهای لیست</span>
                  {pushSelfReportedToBottom && <Check size={14} className="text-white" />}
                </button>

                {/* Sort Main Classes by Subject */}
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-bold">
                  <span className="px-2 text-slate-500 shrink-0 text-[10px]">اولویت درس اصلی:</span>
                  {(['default', 'اصول', 'فقه', 'فلسفه'] as const).map(mode => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setMainCourseSubjectSort(mode)}
                      className={cn(
                        "px-2.5 py-1 rounded-lg transition-all cursor-pointer",
                        mainCourseSubjectSort === mode
                          ? "bg-indigo-600 text-white font-black shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      {mode === 'default' ? 'همه' : mode}
                    </button>
                  ))}
                </div>

                {/* Compact vs Detailed View Mode Switcher */}
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setProgramViewMode('compact')}
                    className={cn(
                      "flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all cursor-pointer",
                      programViewMode === 'compact'
                        ? "bg-indigo-600 text-white font-black shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                    title="نمایش جمع‌وجور اسامی کلاس‌ها کنار هم"
                  >
                    <LayoutGrid size={13} />
                    <span>جمع‌وجور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProgramViewMode('detailed')}
                    className={cn(
                      "flex items-center gap-1 px-2.5 py-1 rounded-lg transition-all cursor-pointer",
                      programViewMode === 'detailed'
                        ? "bg-indigo-600 text-white font-black shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                    title="نمایش کامل کارت کلاس‌ها"
                  >
                    <Rows3 size={13} />
                    <span>کارت کامل</span>
                  </button>
                </div>

                {/* Visual Alignment / Spacing Toggle */}
                <button
                  type="button"
                  onClick={() => setEnableCounselingSpacing(!enableCounselingSpacing)}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer select-none",
                    enableCounselingSpacing
                      ? "bg-amber-500 text-slate-950 border-amber-600 font-black shadow-xs"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
                  )}
                  title="ایجاد فاصله و هم‌ترازی روبه‌روی کلاس اصلی مربوطه در جدول"
                >
                  <Layers size={15} />
                  <span>ایجاد فاصله (تراز با درس اصلی)</span>
                  {enableCounselingSpacing && <Check size={14} className="text-slate-950" />}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Main & Counseling Grid */}
      {(() => {
        const renderCompactProgramTile = (program: Program, cardType: string) => {
          const isExpanded = expandedCompactProgramId === program.id;
          const studentCount = getProgramStudents(program.id).length;
          const isSelfReport = isSelfReportedProgram(program);
          const rawCat = (program.subjectCategory || getCourseSubjectCategory(program) || '').trim();
          const cat = rawCat === 'اصول فقه' ? 'اصول' : rawCat;

          const dotColorClass =
            cardType === 'مشاوره' ? 'bg-amber-500' :
            cardType === 'دروس 5 شنبه' ? 'bg-purple-500' :
            cat === 'اصول' ? 'bg-blue-500' :
            cat === 'فقه' ? 'bg-emerald-500' :
            cat === 'فلسفه' ? 'bg-amber-500' :
            'bg-slate-400';

          const activeTileClass =
            cardType === 'مشاوره'
              ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-200 shadow-sm'
              : cardType === 'دروس 5 شنبه'
              ? 'bg-purple-50 border-purple-500 ring-2 ring-purple-200 shadow-sm'
              : 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200 shadow-sm';

          return (
            <button
              key={program.id}
              type="button"
              onClick={() => setExpandedCompactProgramId(isExpanded ? null : program.id)}
              className={cn(
                "text-right px-3 py-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 w-full min-w-0",
                isExpanded
                  ? activeTileClass
                  : "bg-white border-slate-200 hover:border-indigo-300 hover:bg-slate-50 shadow-2xs"
              )}
              title="کلیک برای مشاهده یا بستن مشخصات کلاس"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", dotColorClass)} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={cn("text-xs font-black truncate", isExpanded ? "text-slate-950" : "text-slate-800")}>
                      {program.title}
                    </span>
                    {isSelfReport && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" title="خوداظهاری" />
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 font-medium truncate mt-0.5">
                    {[program.grade, program.teacher].filter(Boolean).join(' • ') || 'بدون مشخصات'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-mono">
                  {studentCount}
                </span>
                <ChevronDown
                  size={14}
                  className={cn(
                    "text-slate-400 transition-transform duration-200",
                    isExpanded && "rotate-180 text-indigo-600"
                  )}
                />
              </div>
            </button>
          );
        };

        const renderCompactSection = (
          list: Program[],
          cardType: string,
          gridClassName: string,
          emptyText: string
        ) => {
          if (list.length === 0) {
            return (
              <div className="p-8 text-center text-slate-400 text-xs italic bg-white rounded-2xl border border-slate-200">
                {emptyText}
              </div>
            );
          }

          const expandedProg = list.find(p => p.id === expandedCompactProgramId) || null;

          return (
            <div className="space-y-3">
              <div className={gridClassName}>
                {list.map(p => renderCompactProgramTile(p, cardType))}
              </div>
              <AnimatePresence mode="wait">
                {expandedProg && (
                  <motion.div
                    key={expandedProg.id}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.16 }}
                    className="space-y-2"
                  >
                    <div className="flex items-center justify-between px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-xl text-[11px] font-bold text-slate-700">
                      <span className="truncate">
                        مشخصات کلاس انتخاب‌شده: <b className="text-slate-950">{expandedProg.title}</b>
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedCompactProgramId(null)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 text-[10px] font-black transition-colors cursor-pointer shrink-0"
                      >
                        <X size={12} />
                        <span>بستن</span>
                      </button>
                    </div>
                    {renderProgramCard(expandedProg, cardType)}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        };

        return (
          <>
            {!enableCounselingSpacing ? (
              /* OFF MODE: MAIN CLASSES FIRST, COUNSELING CLASSES BELOW IN A SEPARATE SECTION */
              <div className="space-y-8">
                {/* 1. Main Classes Section */}
                <div className="space-y-4">
                  <div className="bg-indigo-900 text-white px-5 py-3.5 rounded-2xl border border-indigo-700 flex items-center justify-between shadow-xs">
                    <h3 className="text-sm font-black flex items-center gap-2">
                      <BookOpen size={18} className="text-indigo-300" />
                      <span>کلاس‌های اصلی</span>
                    </h3>
                    <div className="flex items-center gap-2">
                      {isLevel2User && activeMainPrograms.length > 0 && (
                        <button
                          type="button"
                          onClick={() => copyGroupTeacherPhones(activeMainPrograms)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 rounded-xl text-xs font-bold transition-all cursor-pointer"
                          title="کپی شماره تلفن تمام اساتید این بخش"
                        >
                          <Copy size={13} className="text-amber-300" />
                          <span>کپی تلفن اساتید</span>
                        </button>
                      )}
                      <span className="text-xs font-black bg-white/20 border border-white/30 text-white px-3 py-0.5 rounded-xl">
                        {activeMainPrograms.length} کلاس
                      </span>
                    </div>
                  </div>

                  {programViewMode === 'compact' ? (
                    renderCompactSection(
                      activeMainPrograms,
                      'اصلی',
                      'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5',
                      programSearchTerm ? `کلاس اصلی منطبق با عبارت «${programSearchTerm}» یافت نشد.` : 'کلاس اصلی در این بخش ثبت نشده است.'
                    )
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {activeMainPrograms.map(p => renderProgramCard(p, 'اصلی'))}
                      {activeMainPrograms.length === 0 && (
                        <div className="p-10 text-center text-slate-400 text-xs italic bg-white rounded-2xl border border-slate-200 md:col-span-2">
                          {programSearchTerm ? `کلاس اصلی منطبق با عبارت «${programSearchTerm}» یافت نشد.` : 'کلاس اصلی در این بخش ثبت نشده است.'}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Counseling Classes Section Below Main Classes */}
                <div className="space-y-4">
                  <div className="bg-amber-900 text-white px-5 py-3.5 rounded-2xl border border-amber-700 flex items-center justify-between shadow-xs">
                    <h3 className="text-sm font-black flex items-center gap-2">
                      <MessageSquare size={18} className="text-amber-300" />
                      <span>کلاس‌های مشاوره درسی</span>
                    </h3>
                    <div className="flex items-center gap-2">
                      {isLevel2User && activeCounselingPrograms.length > 0 && (
                        <button
                          type="button"
                          onClick={() => copyGroupTeacherPhones(activeCounselingPrograms)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-400/40 rounded-xl text-xs font-bold transition-all cursor-pointer"
                          title="کپی شماره تلفن تمام اساتید این بخش"
                        >
                          <Copy size={13} className="text-amber-300" />
                          <span>کپی تلفن اساتید</span>
                        </button>
                      )}
                      <span className="text-xs font-black bg-white/20 border border-white/30 text-white px-3 py-0.5 rounded-xl">
                        {activeCounselingPrograms.length} کلاس
                      </span>
                    </div>
                  </div>

                  {programViewMode === 'compact' ? (
                    renderCompactSection(
                      activeCounselingPrograms,
                      'مشاوره',
                      'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5',
                      programSearchTerm ? `کلاس مشاوره‌ای منطبق با عبارت «${programSearchTerm}» یافت نشد.` : 'کلاس مشاوره‌ای ثبت نشده است.'
                    )
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {activeCounselingPrograms.map(p => renderProgramCard(p, 'مشاوره'))}
                      {activeCounselingPrograms.length === 0 && (
                        <div className="p-10 text-center text-slate-400 text-xs italic bg-white rounded-2xl border border-slate-200 md:col-span-2">
                          {programSearchTerm ? `کلاس مشاوره‌ای منطبق با عبارت «${programSearchTerm}» یافت نشد.` : 'کلاس مشاوره‌ای ثبت نشده است.'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* SPACED & ALIGNED SYNCHRONIZED LAYOUT PER MAIN CLASS */
              <div className="space-y-6">
                {/* Header Row */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center">
                  <div className="bg-indigo-900 text-white px-5 py-3.5 rounded-2xl border border-indigo-700 flex items-center justify-between shadow-xs">
                    <h3 className="text-sm font-black flex items-center gap-2">
                      <BookOpen size={18} className="text-indigo-300" />
                      <span>کلاس‌های اصلی</span>
                    </h3>
                    <span className="text-xs font-black bg-white/20 border border-white/30 text-white px-3 py-0.5 rounded-xl">
                      {activeMainPrograms.length} کلاس
                    </span>
                  </div>

                  <div className="bg-amber-900 text-white px-5 py-3.5 rounded-2xl border border-amber-700 flex items-center justify-between shadow-xs">
                    <h3 className="text-sm font-black flex items-center gap-2">
                      <MessageSquare size={18} className="text-amber-300" />
                      <span>کلاس‌های مشاوره درسی</span>
                    </h3>
                    <span className="text-xs font-black bg-white/20 border border-white/30 text-white px-3 py-0.5 rounded-xl">
                      {activeCounselingPrograms.length} کلاس
                    </span>
                  </div>
                </div>

                {/* Synchronized Block-by-Block List */}
                <div className="space-y-4">
                  {activeMainPrograms.map(mainProg => {
                    const linked = activeCounselingPrograms.filter(c => 
                      (c.parentProgramId && c.parentProgramId === mainProg.id) ||
                      (c.title && mainProg.title && (c.title.includes(mainProg.title) || mainProg.title.includes(c.title)))
                    );

                    return (
                      <div key={mainProg.id} className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch bg-white p-4 rounded-3xl border border-slate-200/90 shadow-2xs">
                        {/* Main Program Block */}
                        <div className="flex flex-col justify-start">
                          <div className="text-[11px] font-black text-indigo-700 bg-indigo-50 border border-indigo-100 px-3 py-1 rounded-xl mb-2 inline-flex items-center gap-1.5 self-start">
                            <BookOpen size={13} />
                            <span>درس اصلی: {mainProg.title}</span>
                          </div>
                          {programViewMode === 'compact' ? (
                            <div className="space-y-2.5">
                              {renderCompactProgramTile(mainProg, 'اصلی')}
                              {expandedCompactProgramId === mainProg.id && (
                                <div className="space-y-1.5">
                                  {renderProgramCard(mainProg, 'اصلی')}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="bg-slate-50/80 rounded-2xl border border-slate-200/80 overflow-hidden h-full flex flex-col justify-between p-1">
                              {renderProgramCard(mainProg, 'اصلی')}
                            </div>
                          )}
                        </div>

                        {/* Linked Counseling Block */}
                        <div className="flex flex-col justify-start bg-amber-50/30 p-3 rounded-2xl border border-amber-200/60">
                          <div className="flex items-center justify-between px-2.5 py-1.5 bg-amber-100/80 rounded-xl text-[11px] font-bold text-amber-950 border border-amber-200 mb-2">
                            <span className="flex items-center gap-1">
                              <GitFork size={12} className="text-amber-700" />
                              <span>
                                مشاوره‌های مرتبط با: <b>{mainProg.title}</b> (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-violet-100 text-violet-950 font-black rounded-lg border border-violet-200 text-xs">
                                  <User size={12} className="text-violet-700" />
                                  استاد: {mainProg.teacher || 'بدون استاد'}
                                </span>
                                )
                              </span>
                            </span>
                            <span className="text-[10px] bg-white px-2 py-0.5 rounded-md text-amber-800 border border-amber-200 font-extrabold">
                              {linked.length} کلاس
                            </span>
                          </div>

                          {linked.length > 0 ? (
                            programViewMode === 'compact' ? (
                              renderCompactSection(
                                linked,
                                'مشاوره',
                                'grid grid-cols-1 sm:grid-cols-2 gap-2',
                                'بدون کلاس مشاوره برای این درس اصلی'
                              )
                            ) : (
                              <div className="space-y-3">
                                {linked.map(c => renderProgramCard(c, 'مشاوره'))}
                              </div>
                            )
                          ) : (
                            <div className="p-4 rounded-xl border border-dashed border-amber-200/90 bg-white/60 text-center text-slate-400 text-xs italic font-medium flex items-center justify-center min-h-[70px] h-full">
                              بدون کلاس مشاوره برای این درس اصلی
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* Unlinked counseling classes */}
                  {(() => {
                    const linkedIds = new Set(
                      activeMainPrograms.flatMap(m => 
                        activeCounselingPrograms.filter(c => 
                          (c.parentProgramId && c.parentProgramId === m.id) ||
                          (c.title && m.title && (c.title.includes(m.title) || m.title.includes(c.title)))
                        ).map(c => c.id)
                      )
                    );
                    const unlinked = activeCounselingPrograms.filter(c => !linkedIds.has(c.id));
                    if (unlinked.length === 0) return null;

                    return (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch bg-slate-50 p-4 rounded-3xl border border-slate-200">
                        <div className="flex items-center justify-center text-slate-400 text-xs italic bg-white/50 rounded-2xl border border-dashed border-slate-200 p-4">
                          کلاس‌های مشاوره بدون درس اصلی مستقیم
                        </div>
                        <div className="space-y-3">
                          <div className="flex items-center justify-between px-2.5 py-1.5 bg-slate-200/80 rounded-xl text-[11px] font-bold text-slate-800 border border-slate-300">
                            <span>سایر کلاس‌های مشاوره</span>
                            <span className="text-[10px] bg-white px-2 py-0.5 rounded-md text-slate-700 border border-slate-300 font-extrabold">
                              {unlinked.length} کلاس
                            </span>
                          </div>
                          {programViewMode === 'compact' ? (
                            renderCompactSection(
                              unlinked,
                              'مشاوره',
                              'grid grid-cols-1 sm:grid-cols-2 gap-2',
                              'کلاس مشاوره‌ای یافت نشد.'
                            )
                          ) : (
                            <div className="space-y-3">
                              {unlinked.map(c => renderProgramCard(c, 'مشاوره'))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                  {activeMainPrograms.length === 0 && activeCounselingPrograms.length === 0 && (
                    <div className="p-10 text-center text-slate-400 text-xs italic bg-white rounded-2xl border border-slate-200">
                      هیچ برنامه‌ای یافت نشد.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Grid for Other Program Categories ("پژوهش", "دروس 5 شنبه", "سایر") */}
            {(() => {
              const otherTypes = ['پژوهش', 'دروس 5 شنبه', 'سایر'];
              return (
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {otherTypes.map(typeKey => {
                    const otherProgs = activePrograms
                      .filter(p => p.type === typeKey)
                      .filter(p => isProgramMatchingGradeFilter(p, selectedGradeFilter))
                      .filter(p => isProgramMatchingSearch(p, programSearchTerm))
                      .sort(compareProgramTitlesFa);

                    return (
                      <div key={typeKey} className="space-y-3.5">
                        {/* Hero Header for Thursday & Special Programs */}
                        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-purple-900 via-fuchsia-900 to-slate-900 text-white p-4 border border-purple-700/60 shadow-md">
                          <div className="absolute top-0 right-0 w-32 h-32 bg-fuchsia-500/20 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none" />
                          <div className="relative z-10 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Sparkles size={20} className="text-fuchsia-300 shrink-0" />
                              <h3 className="text-sm font-black text-white">
                                {typesMap[typeKey] || typeKey}
                              </h3>
                            </div>
                            <span className="text-[11px] font-black bg-white/15 border border-white/20 text-white px-2.5 py-0.5 rounded-xl">
                              {otherProgs.length} کلاس
                            </span>
                          </div>
                        </div>

                        {programViewMode === 'compact' ? (
                          renderCompactSection(
                            otherProgs,
                            typeKey,
                            'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2',
                            'برنامه‌ای در این بخش ثبت نشده است.'
                          )
                        ) : (
                          <div className="space-y-3">
                            {otherProgs.map(p => renderProgramCard(p, typeKey))}
                            {otherProgs.length === 0 && (
                              <div className="p-8 text-center text-slate-400 text-xs italic bg-white rounded-2xl border border-slate-200">
                                برنامه‌ای در این بخش ثبت نشده است.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </>
        );
      })()}

      {/* HIERARCHY CHART SECTION */}
      <div className={cn("bg-white rounded-3xl border border-slate-200 shadow-sm", isAdminMobile ? "p-3.5 space-y-4" : "p-6 sm:p-8 space-y-6")}>
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 bg-indigo-100 text-indigo-800 rounded-xl shrink-0">
                <GitFork size={20} />
              </span>
              <h3 className={cn("font-black text-slate-900", isAdminMobile ? "text-sm" : "text-xl")}>
                نمودار سلسله‌مراتبی دروس اصلی و مشاوره‌ها
              </h3>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-1">
              ساختار درختی ارتباط درس‌های اصلی با کلاس‌های مشاوره درسی و لیست طلاب شرکت‌کننده
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-stretch md:self-auto">
            <button
              onClick={handleExportHierarchyImage}
              disabled={isExportingImage || programs.length === 0}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-slate-950 font-black text-xs rounded-xl transition-all shadow-sm disabled:opacity-50"
              title="دانلود فایل تصویری کیفیت بالا PNG از نمودار (با اعمال فیلترهای نمایش)"
            >
              <ImageIcon size={16} />
              <span>{isExportingImage ? 'در حال خروجی...' : 'خروجی عکس (PNG)'}</span>
            </button>

            <button
              onClick={handleExportHierarchyPdf}
              disabled={isExportingHierarchyPdf || programs.length === 0}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold text-xs rounded-xl transition-all shadow-sm disabled:opacity-50"
              title="خروجی فایل PDF افقی از نمودار (با اعمال فیلترهای نمایش)"
            >
              <FileText size={16} />
              <span>{isExportingHierarchyPdf ? 'در حال خروجی...' : 'خروجی PDF نمودار'}</span>
            </button>
          </div>
        </div>

        {/* Display Filter Toggles Panel */}
        <div className="bg-slate-100/90 p-3.5 rounded-2xl border border-slate-200/90 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-black text-slate-800">
            <Eye size={16} className="text-indigo-600 shrink-0" />
            <span>فیلتر نمایش اسامی و گروه‌ها در نمودار:</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <label className={cn(
              "flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer select-none",
              showMainStudents ? "bg-indigo-50 border-indigo-300 text-indigo-950 shadow-2xs" : "bg-white border-slate-200 text-slate-400"
            )}>
              <input 
                type="checkbox"
                checked={showMainStudents}
                onChange={(e) => setShowMainStudents(e.target.checked)}
                className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
              />
              <span>اسامی «درس اصلی»</span>
            </label>

            <label className={cn(
              "flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer select-none",
              showCounselingStudents ? "bg-amber-50 border-amber-300 text-amber-950 shadow-2xs" : "bg-white border-slate-200 text-slate-400"
            )}>
              <input 
                type="checkbox"
                checked={showCounselingStudents}
                onChange={(e) => setShowCounselingStudents(e.target.checked)}
                className="w-4 h-4 text-amber-600 rounded border-slate-300 focus:ring-amber-500"
              />
              <span>اسامی «درس مشاوره»</span>
            </label>

            <label className={cn(
              "flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer select-none",
              showDiscussionGroups ? "bg-emerald-50 border-emerald-400 text-emerald-950 shadow-2xs" : "bg-white border-slate-200 text-slate-400"
            )}>
              <input 
                type="checkbox"
                checked={showDiscussionGroups}
                onChange={(e) => setShowDiscussionGroups(e.target.checked)}
                className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
              />
              <span>گروه‌ها و هم‌بحث‌ها ({discussionGroups.length})</span>
            </label>

            <label className={cn(
              "flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer select-none",
              includeDiscussionInPdf ? "bg-teal-50 border-teal-400 text-teal-950 shadow-2xs" : "bg-white border-slate-200 text-slate-400"
            )}>
              <input 
                type="checkbox"
                checked={includeDiscussionInPdf}
                onChange={(e) => setIncludeDiscussionInPdf(e.target.checked)}
                className="w-4 h-4 text-teal-600 rounded border-slate-300 focus:ring-teal-500"
              />
              <span>شامل مباحثه در PDF</span>
            </label>
          </div>
        </div>

        {/* HIERARCHY GRAPH CONTAINER */}
        <div className={cn("bg-slate-50/70 rounded-2xl border border-slate-200 overflow-x-auto max-w-full", isAdminMobile ? "p-2.5" : "p-6 min-w-[750px]")} dir="rtl">
          <div ref={hierarchyChartRef} className="p-6 bg-white rounded-2xl border border-slate-200/90 space-y-10 min-w-[700px]">
            {/* School Header Banner inside the graph export */}
            <div className="text-center border-b-2 border-indigo-600 pb-4 space-y-1">
              <h4 className="text-lg font-black text-indigo-950">نمودار ساختاری دروس اصلی، کلاس‌های مشاوره و گروه‌های مباحثه مدرسه</h4>
              <p className="text-xs text-slate-500">
                استاد/مسئول: <span className="font-bold text-slate-800">{currentMentor.name}</span> | تاریخ تنظیم: <span className="font-bold text-slate-800">{new Date().toLocaleDateString('fa-IR-u-nu-latn')}</span> | دروس اصلی نمایش‌داده‌شده: <span className="font-bold text-slate-800">{hierarchyMainPrograms.length}</span> | گروه‌های مباحثه: <span className="font-bold text-slate-800">{discussionGroups.length}</span>
              </p>
            </div>

            {/* Tree Nodes: Main Classes and their attached Counseling Classes */}
            {hierarchyMainPrograms.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-xs italic">
                {selectedGradeFilter === 'all' ? 'هنوز درس اصلی ثبت نشده است.' : `هیچ درس اصلی برای ${GRADE_FILTER_OPTIONS.find(g => g.id === selectedGradeFilter)?.label || selectedGradeFilter} ثبت نشده است.`}
              </div>
            ) : (
              <div className="space-y-12">
                {hierarchyMainPrograms.map((mainProg, idx) => {
                  const mainStudents = getProgramStudents(mainProg.id);
                  const linkedCounselings = counselingPrograms.filter(cp => cp.parentProgramId === mainProg.id);
                  const linkedDiscGroups = getProgramDiscussionGroups(mainProg);

                  // Order students by discussion groups and assign distinct color palette per group
                  const orderedStudentsWithGroup: Array<{
                    student: Student;
                    groupTitle?: string;
                    groupIndex?: number;
                    palette: typeof DISCUSSION_GROUP_PALETTES[0];
                  }> = [];

                  const assignedStudentIds = new Set<string>();

                  linkedDiscGroups.forEach((group, gIdx) => {
                    const palette = DISCUSSION_GROUP_PALETTES[gIdx % DISCUSSION_GROUP_PALETTES.length];
                    const memberIds = group.memberStudentIds || [];
                    mainStudents.forEach(st => {
                      if (memberIds.includes(st.id) && !assignedStudentIds.has(st.id)) {
                        orderedStudentsWithGroup.push({
                          student: st,
                          groupTitle: group.title,
                          groupIndex: gIdx + 1,
                          palette
                        });
                        assignedStudentIds.add(st.id);
                      }
                    });
                  });

                  // Add unassigned students at the end
                  mainStudents.forEach(st => {
                    if (!assignedStudentIds.has(st.id)) {
                      orderedStudentsWithGroup.push({
                        student: st,
                        palette: UNASSIGNED_PALETTE
                      });
                      assignedStudentIds.add(st.id);
                    }
                  });

                  return (
                    <div key={mainProg.id} className="relative bg-slate-50/90 rounded-2xl p-5 border border-slate-300/80 space-y-6">
                      {/* Main Class Node Card (Parent Node) */}
                      <div className="bg-gradient-to-r from-indigo-800 to-indigo-950 text-white rounded-2xl p-4 shadow-md space-y-3 relative">
                        <div className="flex items-center justify-between border-b border-indigo-700/60 pb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="w-6 h-6 rounded-full bg-white text-indigo-900 font-black text-xs flex items-center justify-center">
                              {idx + 1}
                            </span>
                            <h5 className="font-black text-base text-white">{mainProg.title}</h5>
                            <span className="text-[10px] font-bold px-2 py-0.5 bg-indigo-700/80 text-indigo-100 rounded-md border border-indigo-500">
                              درس اصلی
                            </span>
                          </div>

                          <div className="flex items-center gap-3 text-xs text-indigo-200">
                            <motion.span 
                              whileHover={{ scale: 1.05 }}
                              className="font-black flex items-center gap-1.5 px-2.5 py-1 bg-amber-400/20 text-amber-200 border border-amber-400/40 rounded-xl text-xs sm:text-[13px] shadow-2xs"
                            >
                              <User size={14} className="text-amber-300" />
                              <span className="text-amber-300 text-[11px] font-bold">استاد:</span>
                              <span className="text-white font-black">{mainProg.teacher || 'بدون استاد'}</span>
                            </motion.span>
                            <span className="font-bold flex items-center gap-1">
                              <Clock size={13} className="text-indigo-300" /> {mainProg.day || ''} - {mainProg.time || ''}
                            </span>
                            <motion.span 
                              whileHover={{ scale: 1.05, y: -1 }}
                              whileTap={{ scale: 0.98 }}
                              className="inline-flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-blue-600 to-indigo-700 text-white border border-blue-400/60 rounded-xl text-xs sm:text-[13px] font-black shadow-xs transition-all cursor-default group"
                            >
                              <Users size={14} className="text-blue-200 group-hover:scale-110 transition-transform duration-300" />
                              <span>{mainStudents.length} طالب</span>
                            </motion.span>
                          </div>
                        </div>

                        {/* Main Class Enrolled Students (Ordered by Discussion Group with Distinct Color per Group) */}
                        {showMainStudents ? (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-indigo-200 block">
                                طلاب شرکت‌کننده در درس اصلی به تفکیک و ترتیب گروه‌های بحثی ({mainStudents.length} نفر):
                              </span>
                              {linkedDiscGroups.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  {linkedDiscGroups.map((g, gIdx) => {
                                    const p = DISCUSSION_GROUP_PALETTES[gIdx % DISCUSSION_GROUP_PALETTES.length];
                                    return (
                                      <span 
                                        key={g.id} 
                                        className={cn("px-2 py-0.5 rounded-md font-bold border flex items-center gap-1", p.badge)}
                                      >
                                        <span className={cn("w-1.5 h-1.5 rounded-full", p.dot)} />
                                        <span>{g.title}</span>
                                      </span>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                            {orderedStudentsWithGroup.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5 items-center">
                                {orderedStudentsWithGroup.map(({ student: st, groupTitle, palette }) => (
                                  <span 
                                    key={st.id} 
                                    className={cn(
                                      "px-2.5 py-1 rounded-lg text-xs font-bold border transition-all flex items-center gap-1.5 shadow-2xs",
                                      palette.bg,
                                      palette.border,
                                      palette.text
                                    )}
                                  >
                                    <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", palette.dot)} />
                                    <span>{formatStudentDisplayName(st, st.name)}</span>
                                    <span className={cn("text-[10px] font-normal", palette.gradeText)}>(پایه {st.grade})</span>
                                    {groupTitle ? (
                                      <span className={cn("text-[10px] font-bold px-1.5 py-0.2 rounded border font-mono", palette.badge)}>
                                        {groupTitle}
                                      </span>
                                    ) : (
                                      <span className={cn("text-[9px] font-normal px-1 py-0.2 rounded border", palette.badge)}>
                                        مستقل
                                      </span>
                                    )}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-indigo-300 italic">هنوز طلبی برای این درس ثبت نشده است.</span>
                            )}
                          </div>
                        ) : (
                          <div className="text-[11px] font-bold text-indigo-200 bg-indigo-900/50 p-2 rounded-xl border border-indigo-800 flex items-center justify-between">
                            <span>تعداد طلاب شرکت‌کننده در درس اصلی: <b className="text-white font-black">{mainStudents.length} نفر</b></span>
                            <span className="text-[10px] text-indigo-300 italic">(نمایش اسامی طلاب درس اصلی فیلتر/مخفی شده است)</span>
                          </div>
                        )}

                        {/* Discussion Groups for this Main Course */}
                        {showDiscussionGroups && linkedDiscGroups.length > 0 && (
                          <div className="pt-2.5 border-t border-indigo-700/60 space-y-2">
                            <div className="flex items-center justify-between text-xs text-emerald-200 font-bold">
                              <span className="flex items-center gap-1.5">
                                <Users size={14} className="text-emerald-400" />
                                <span>گروه‌های مباحثه ثبت‌شده برای این درس ({linkedDiscGroups.length} گروه):</span>
                              </span>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                              {linkedDiscGroups.map(g => {
                                const memberNames = (g.memberStudentIds || [])
                                  .map(id => { const _s = students.find(s => s.id === id); return _s ? formatStudentDisplayName(_s, _s.name) : undefined; })
                                  .filter(Boolean);
                                const allMembers = [...memberNames, ...(g.externalMembers?.map(m => `${m} (سایر)`) || [])];
                                return (
                                  <div key={g.id} className="bg-indigo-950/80 border border-emerald-500/50 rounded-xl p-2.5 space-y-1 text-xs text-white shadow-2xs">
                                    <div className="flex items-center justify-between font-black text-emerald-300">
                                      <span>{g.title}</span>
                                      <span className="text-[10px] bg-emerald-950 text-emerald-300 px-1.5 py-0.5 rounded border border-emerald-600">
                                        {allMembers.length} نفر
                                      </span>
                                    </div>
                                    <div className="text-[11px] text-slate-200 font-medium">
                                      <b>اعضا: </b>{allMembers.join(' ، ') || 'بدون عضو'}
                                    </div>
                                    {g.room && <div className="text-[10px] text-indigo-300 font-mono">مکان: {g.room}</div>}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Tree Branch Connectors & Child Counseling Nodes */}
                      <div className="pr-6 sm:pr-10 relative space-y-4">
                        {/* Connecting Vertical Line */}
                        <div className="absolute right-3 sm:right-5 top-0 bottom-4 w-0.5 bg-indigo-300"></div>

                        <div className="flex items-center gap-2 pr-4 pt-1">
                          <GitFork size={16} className="text-indigo-600 rotate-180" />
                          <span className="text-xs font-black text-indigo-950">
                            کلاس‌های مشاوره مرتبط با «{mainProg.title}»:
                          </span>
                        </div>

                        {linkedCounselings.length === 0 ? (
                          <div className="relative pr-6">
                            <div className="absolute right-0 top-1/2 w-4 h-0.5 bg-indigo-300"></div>
                            <div className="p-3 bg-white rounded-xl border border-dashed border-amber-300 text-amber-800 text-xs flex items-center justify-between">
                              <span className="italic font-medium">هیچ کلاس مشاوره‌ای به این درس متصل نشده است.</span>
                              <button 
                                onClick={() => {
                                  setEditingProgram(null);
                                  setShowAddStudentsSection(false);
                                  setNewProgram({ title: `مشاوره ${mainProg.title}`, type: 'مشاوره', grade: mainProg.grade || 'پایه 7', parentProgramId: mainProg.id, day: '', time: '', teacher: '', studentIds: [] });
                                  setShowAddModal(true);
                                }}
                                className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-[11px] font-bold transition-all shadow-2xs"
                              >
                                + اتصال مشاوره جدید
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pr-2">
                            {linkedCounselings.map((counselingProg) => {
                              const counselingStudents = getProgramStudents(counselingProg.id);

                              return (
                                <div key={counselingProg.id} className="relative pr-5">
                                  {/* Horizontal Connector Line */}
                                  <div className="absolute right-0 top-6 w-5 h-0.5 bg-indigo-300"></div>

                                  <div className="bg-white rounded-xl p-4 border-2 border-amber-400 shadow-sm space-y-2.5">
                                    <div className="flex items-center justify-between border-b border-amber-100 pb-2">
                                      <div className="flex items-center gap-1.5">
                                        <MessageSquare size={16} className="text-amber-600" />
                                        <h6 className="font-black text-sm text-slate-900">{counselingProg.title}</h6>
                                      </div>
                                      <span className="text-[10px] font-black px-2 py-0.5 bg-amber-100 text-amber-900 rounded-md border border-amber-200">
                                        مشاوره درس
                                      </span>
                                    </div>

                                    <div className="flex items-center justify-between text-xs text-slate-600 font-bold">
                                      <motion.span 
                                        whileHover={{ scale: 1.04 }}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 bg-violet-50 text-violet-950 font-black rounded-lg border border-violet-200 text-xs"
                                      >
                                        <User size={12} className="text-violet-600" />
                                        <span className="text-[10px] text-violet-700">استاد:</span>
                                        <span className="text-violet-950 font-black">{counselingProg.teacher || 'مشخص‌نشده'}</span>
                                      </motion.span>
                                      <span>زمان: {counselingProg.day || ''} - {counselingProg.time || ''}</span>
                                    </div>

                                    {/* Enrolled Students in this Counseling Class (Filtered by Toggle) */}
                                    {showCounselingStudents ? (
                                      <div className="pt-1 space-y-1">
                                        <span className="text-[10px] font-bold text-slate-500 block">
                                          طلاب شرکت‌کننده ({counselingStudents.length} نفر):
                                        </span>
                                        {counselingStudents.length > 0 ? (
                                          <div className="flex flex-wrap gap-1">
                                            {counselingStudents.map(st => {
                                              const discInfo = getStudentDiscussionInfo(st.id, mainProg);
                                              const hasPartners = showDiscussionGroups && discInfo && discInfo.hasPartners;
                                              return (
                                                <span 
                                                  key={st.id} 
                                                  title={hasPartners ? `هم‌بحث در گروه «${discInfo.groupTitles.join('، ')}» با: ${discInfo.partnerNames.join(' ، ')}` : undefined}
                                                  className={cn(
                                                    "px-2 py-0.5 rounded-md text-[11px] font-bold border transition-all flex items-center gap-1",
                                                    hasPartners 
                                                      ? "bg-emerald-50 text-emerald-950 border-emerald-300 shadow-2xs" 
                                                      : "bg-amber-50 text-amber-950 border-amber-200"
                                                  )}
                                                >
                                                  <span>{formatStudentDisplayName(st, st.name)}</span>
                                                  {hasPartners && <span className="text-[9px] text-emerald-700">🤝</span>}
                                                </span>
                                              );
                                            })}
                                          </div>
                                        ) : (
                                          <span className="text-[11px] text-slate-400 italic">طلبه‌ای ثبت‌نام نشده است</span>
                                        )}
                                      </div>
                                    ) : (
                                      <div className="text-[11px] font-bold text-amber-900 pt-1 bg-amber-50/60 p-2 rounded-lg border border-amber-100 flex items-center justify-between">
                                        <span>تعداد طلاب مشاوره: <b className="text-slate-900 font-black">{counselingStudents.length} نفر</b></span>
                                        <span className="text-[10px] text-amber-700 italic">(اسامی مخفی)</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Unlinked Counseling Classes Section */}
            {counselingPrograms.filter(cp => !cp.parentProgramId).length > 0 && (
              <div className="pt-6 border-t-2 border-slate-200 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="p-1.5 bg-amber-100 text-amber-800 rounded-lg">
                    <HelpCircle size={16} />
                  </span>
                  <h5 className="font-black text-sm text-slate-800">
                    کلاس‌های مشاوره عمومی / بدون درس اصلی مرتبط ({counselingPrograms.filter(cp => !cp.parentProgramId).length} کلاس)
                  </h5>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {counselingPrograms.filter(cp => !cp.parentProgramId).map(cp => {
                    const cpStudents = getProgramStudents(cp.id);
                    return (
                      <div key={cp.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
                        <div className="flex items-center justify-between font-black text-slate-900 border-b border-slate-200 pb-1.5">
                          <span>{cp.title}</span>
                          <button 
                            onClick={() => openEditProgramModal(cp)}
                            className="text-[10px] font-bold text-indigo-600 underline"
                          >
                            اتصال به درس اصلی
                          </button>
                        </div>
                        <div className="text-slate-600 flex justify-between items-center font-bold">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-violet-50 text-violet-950 font-black rounded-lg border border-violet-200 text-xs">
                            <User size={12} className="text-violet-600" />
                            <span className="text-[10px] text-violet-700">استاد:</span>
                            <span className="text-violet-950 font-black">{cp.teacher || '---'}</span>
                          </span>
                          <span>زمان: {cp.day} {cp.time}</span>
                        </div>
                        <div className="text-slate-700 font-bold text-[11px] bg-slate-100 p-2 rounded-lg border border-slate-200/80 flex items-center gap-1.5">
                          <Users size={13} className="text-indigo-600" />
                          <span>تعداد طلاب:</span>
                          <strong className="text-slate-900 font-black">{cpStudents.length} نفر</strong>
                          {showCounselingStudents && cpStudents.length > 0 && (
                            <span className="text-slate-500 font-normal truncate">({cpStudents.map(s => formatStudentDisplayName(s, s.name)).join(' ، ')})</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hidden Printable PDF Container for Individual Class PDF Export */}
      <div style={{ position: 'fixed', left: '-9999px', top: '0px', width: '850px', zIndex: -1000, pointerEvents: 'none', opacity: 0 }}>
        {activePrintClass && (
          <div ref={classPdfPrintRef} className="p-8 bg-white font-vazir text-slate-900 space-y-6" dir="rtl">
            <div className="text-center border-b-2 border-indigo-600 pb-4 space-y-2">
              <h1 className="text-2xl font-black text-indigo-950">گزارش رسمی کلاس و لیست طلاب شرکت‌کننده</h1>
              <p className="text-xs text-slate-600">
                استاد/مسئول پایه: <span className="font-bold text-slate-800">{currentMentor.name}</span> | تاریخ تنظیم: <span className="font-bold text-slate-800">{new Date().toLocaleDateString('fa-IR-u-nu-latn')}</span>
              </p>
            </div>

            {/* Class Specifications */}
            <div className="bg-indigo-50/80 p-4 rounded-xl border border-indigo-200 space-y-2 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div><b>عنوان کلاس:</b> <span className="text-indigo-950 font-black">{activePrintClass.program.title}</span></div>
                <div><b>نوع برنامه:</b> <span className="text-indigo-900 font-bold">{activePrintClass.program.type}</span></div>
                <div><b>استاد محترم:</b> <span>{activePrintClass.program.teacher || '---'}</span></div>
                <div><b>زمان برگزاری:</b> <span>{activePrintClass.program.day || ''} - {activePrintClass.program.time || ''}</span></div>
                {activePrintClass.program.parentProgramId && (
                  <div className="col-span-2">
                    <b>درس اصلی مرتبط:</b>{' '}
                    <span className="text-amber-900 font-bold">
                      {programs.find(p => p.id === activePrintClass.program.parentProgramId)?.title || '---'}
                    </span>
                  </div>
                )}
                <div><b>تعداد طلاب ثبت‌نام شده:</b> <span className="font-black text-indigo-900">{activePrintClass.students.length} نفر</span></div>
              </div>
            </div>

            {/* Students Table */}
            <div className="space-y-3">
              <h3 className="text-sm font-black text-indigo-900 border-b border-indigo-200 pb-1">اسامی طلاب ثبت‌نام شده در کلاس:</h3>
              <table className="w-full text-right text-xs border-collapse border border-slate-300 bg-white">
                <thead>
                  <tr className="bg-slate-100 font-black text-slate-800">
                    <th className="p-2 border border-slate-300 w-10 text-center">ردیف</th>
                    <th className="p-2 border border-slate-300">نام و نام خانوادگی</th>
                    <th className="p-2 border border-slate-300">پایه تحصیلی</th>
                    <th className="p-2 border border-slate-300">کد ملی</th>
                    <th className="p-2 border border-slate-300">شماره تماس</th>
                  </tr>
                </thead>
                <tbody>
                  {activePrintClass.students.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-4 text-center italic text-slate-400">طلبه‌ای برای این کلاس ثبت نشده است.</td>
                    </tr>
                  ) : (
                    activePrintClass.students.map((st, idx) => (
                      <tr key={st.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/60'}>
                        <td className="p-2 border border-slate-300 text-center font-bold">{idx + 1}</td>
                        <td className="p-2 border border-slate-300 font-black text-slate-900">{formatStudentDisplayName(st, st.name)}</td>
                        <td className="p-2 border border-slate-300">پایه {st.grade || '---'}</td>
                        <td className="p-2 border border-slate-300">{st.nationalId || '---'}</td>
                        <td className="p-2 border border-slate-300">{st.phoneNumber || '---'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Hidden Container for Hierarchy PDF Export (Landscape) */}
      <div style={{ position: 'fixed', left: '-9999px', top: '0px', width: '1100px', zIndex: -1000, pointerEvents: 'none', opacity: 0 }}>
        <div ref={hierarchyPdfPrintRef} className="p-8 bg-white font-vazir text-slate-900 space-y-6" dir="rtl">
          <div className="text-center border-b-2 border-indigo-600 pb-4 space-y-2">
            <h1 className="text-2xl font-black text-indigo-950">گزارش جامع نمودار سلسله‌مراتبی برنامه‌های مدرسه و مشاوره</h1>
            <p className="text-xs text-slate-600">
              استاد/مسئول: <span className="font-bold text-slate-800">{currentMentor.name}</span> | تاریخ تنظیم: <span className="font-bold text-slate-800">{new Date().toLocaleDateString('fa-IR-u-nu-latn')}</span>
            </p>
          </div>

          <div className="space-y-6">
            {mainPrograms.map((mainProg, idx) => {
              const mainStudents = getProgramStudents(mainProg.id);
              const linkedCounselings = counselingPrograms.filter(cp => cp.parentProgramId === mainProg.id);
              const linkedDiscGroups = getProgramDiscussionGroups(mainProg);

              const orderedPdfStudents: Array<{ student: Student; groupTitle?: string }> = [];
              const assignedPdfIds = new Set<string>();
              linkedDiscGroups.forEach(g => {
                const memberIds = g.memberStudentIds || [];
                mainStudents.forEach(st => {
                  if (memberIds.includes(st.id) && !assignedPdfIds.has(st.id)) {
                    orderedPdfStudents.push({ student: st, groupTitle: g.title });
                    assignedPdfIds.add(st.id);
                  }
                });
              });
              mainStudents.forEach(st => {
                if (!assignedPdfIds.has(st.id)) {
                  orderedPdfStudents.push({ student: st });
                  assignedPdfIds.add(st.id);
                }
              });

              return (
                <div key={mainProg.id} className="border border-slate-300 rounded-xl p-4 space-y-3 bg-slate-50/50">
                  <div className="bg-indigo-900 text-white p-3 rounded-lg flex justify-between items-center text-xs font-bold">
                    <span className="text-sm font-black">{idx + 1}. درس اصلی: «{mainProg.title}» ({mainProg.teacher || 'استاد تعیین‌نشده'})</span>
                    <span>زمان: {mainProg.day} - {mainProg.time} | طلاب: {mainStudents.length} نفر</span>
                  </div>

                  <div className="text-xs text-slate-700">
                    <b>طلاب شرکت‌کننده در درس اصلی به ترتیب گروه‌های بحثی ({mainStudents.length} نفر): </b>
                    {showMainStudents
                      ? (orderedPdfStudents.map(({ student: s, groupTitle }) => {
                          if (groupTitle) {
                            return `${s.name} (${groupTitle})`;
                          }
                          return `${s.name} (مستقل)`;
                        }).join(' ، ') || 'طلبه‌ای ثبت نشده')
                      : <span className="text-slate-500 font-bold">(نمایش اسامی فیلتر گردیده است)</span>
                    }
                  </div>

                  {/* Discussion Groups in PDF */}
                  {includeDiscussionInPdf && linkedDiscGroups.length > 0 && (
                    <div className="pr-4 border-r-2 border-emerald-500 space-y-2">
                      <h5 className="font-black text-xs text-emerald-900">گروه‌های مباحثه ثبت‌شده این درس:</h5>
                      <div className="grid grid-cols-2 gap-2">
                        {linkedDiscGroups.map(g => {
                          const memberNames = (g.memberStudentIds || [])
                            .map(id => { const _s = students.find(s => s.id === id); return _s ? formatStudentDisplayName(_s, _s.name) : undefined; })
                            .filter(Boolean);
                          const allMembers = [...memberNames, ...(g.externalMembers?.map(m => `${m} (سایر)`) || [])];
                          return (
                            <div key={g.id} className="bg-white p-2 rounded border border-emerald-300 text-xs space-y-1">
                              <div className="font-black text-emerald-950 flex justify-between">
                                <span>گروه: {g.title}</span>
                                <span className="text-[10px] text-slate-500">{allMembers.length} عضو</span>
                              </div>
                              <div className="text-slate-700 text-[11px]">
                                <b>اعضا: </b>{allMembers.join(' ، ') || 'بدون عضو'}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {linkedCounselings.length > 0 && (
                    <div className="pr-4 border-r-2 border-amber-500 space-y-2">
                      <h5 className="font-black text-xs text-amber-900">کلاس‌های مشاوره مرتبط با این درس:</h5>
                      {linkedCounselings.map(cp => {
                        const cpStudents = getProgramStudents(cp.id);
                        return (
                          <div key={cp.id} className="bg-white p-2.5 rounded border border-amber-200 text-xs space-y-1">
                            <div className="font-bold text-slate-900">
                              مشاوره: «{cp.title}» (استاد: {cp.teacher || '---'}) - زمان: {cp.day} {cp.time}
                            </div>
                            <div className="text-slate-600">
                              <b>طلاب مشاوره ({cpStudents.length} نفر): </b>
                              {showCounselingStudents
                                ? (cpStudents.map(s => formatStudentDisplayName(s, s.name)).join(' ، ') || 'طلبه‌ای ثبت نشده')
                                : <span className="text-slate-500 font-bold">(نمایش اسامی فیلتر گردیده است)</span>
                              }
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SECTION: INACTIVE & ARCHIVED CLASSES (کلاس‌های غیرفعال در انتهای لیست) */}
      {/* ========================================================================= */}
      <div className="bg-slate-50/90 rounded-3xl border-2 border-dashed border-slate-300 p-6 sm:p-8 space-y-6 shadow-xs">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="flex items-center gap-3">
            <span className="p-2.5 bg-slate-200 text-slate-700 rounded-2xl flex items-center justify-center">
              <Archive size={22} className="text-slate-700" />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg sm:text-xl font-black text-slate-900">
                  کلاس‌های غیرفعال و بایگانی‌شده
                </h3>
                <span className="text-xs font-black bg-slate-200 text-slate-700 px-2.5 py-0.5 rounded-full border border-slate-300">
                  {inactivePrograms.length} کلاس
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-1">
                کلاس‌های این بخش از لیست فعال و آمار حضور و غیاب کلی و فردی طلاب خارج شده‌اند. می‌توانید هر کلاس را مجدداً فعال کرده یا به همراه تمام آمارش به طور کامل حذف نمایید.
              </p>
            </div>
          </div>
        </div>

        {/* Empty State */}
        {inactivePrograms.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs italic bg-white/70 rounded-2xl border border-dashed border-slate-200 font-medium">
            در حال حاضر هیچ کلاس غیرفعال یا بایگانی‌شده‌ای در سیستم وجود ندارد.
          </div>
        ) : (
          /* Inactive Class Cards Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {inactivePrograms.map(p => {
              const pStudents = getProgramStudents(p.id);
              const isReactivating = reactivatingProgramIds.has(p.id);
              const isDeleting = deletingProgramIds.has(p.id);

              return (
                <div
                  key={p.id}
                  className="bg-white/95 rounded-2xl border border-slate-300/90 p-5 space-y-3.5 shadow-xs transition-all relative overflow-hidden"
                >
                  {/* Status Banner */}
                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-black text-[11px]">
                      <EyeOff size={13} className="text-slate-500" />
                      <span>غیرفعال / خارج از آمار</span>
                    </span>

                    {p.grade && (
                      <span className="text-[10px] font-black px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md border border-slate-200">
                        {p.grade}
                      </span>
                    )}
                  </div>

                  {/* Title & Type */}
                  <div>
                    <h4 className="font-black text-slate-700 text-base line-through decoration-slate-400">
                      {p.title}
                    </h4>
                    <div className="text-[11px] text-slate-400 font-bold mt-0.5">
                      نوع برنامه: {p.type || 'اصلی'}
                      {p.subjectCategory && ` • گرایش ${p.subjectCategory}`}
                    </div>
                  </div>

                  {/* Info Meta */}
                  <div className="space-y-1.5 text-xs text-slate-600 font-medium bg-slate-50 p-3 rounded-xl border border-slate-100">
                    <div className="flex items-center gap-1.5">
                      <User size={13} className="text-slate-400 shrink-0" />
                      <span>استاد: <strong className="text-slate-800">{p.teacher || 'تعیین‌نشده'}</strong></span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock size={13} className="text-slate-400 shrink-0" />
                      <span>زمان: <strong className="text-slate-800">{p.day || ''} - {p.time || 'نامشخص'}</strong></span>
                    </div>
                    {getProgramRoomsSummary(p) && (
                      <div className="flex items-center gap-1.5">
                        <DoorOpen size={13} className="text-slate-400 shrink-0" />
                        <span>مَدرَس: <strong className="text-slate-800">{getProgramRoomsSummary(p)}</strong></span>
                      </div>
                    )}
                    <div className="flex items-center gap-1.5">
                      <Users size={13} className="text-slate-400 shrink-0" />
                      <span>تعداد طلاب عضو: <strong className="text-slate-800">{pStudents.length} نفر</strong></span>
                    </div>
                  </div>

                  {/* Actions */}
                  {isAuthorizedToEdit && (
                    <div className="pt-1 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isReactivating || isDeleting}
                        onClick={() => handleReactivateProgram(p)}
                        className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                        title="فعال‌سازی مجدد کلاس و بازگرداندن تمام آمار آن"
                      >
                        {isReactivating ? (
                          <>
                            <Loader2 size={13} className="animate-spin" />
                            <span>در حال فعال‌سازی...</span>
                          </>
                        ) : (
                          <>
                            <RotateCcw size={13} />
                            <span>فعال‌سازی مجدد</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isReactivating || isDeleting}
                        onClick={() => setProgramToPermanentlyDelete(p)}
                        className="py-2 px-3 bg-white hover:bg-rose-50 active:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-50"
                        title="حذف دائمی کلاس و نابودی کامل تمامی سوابق و آمار حضور و غیاب آن"
                      >
                        <Trash2 size={13} />
                        <span>حذف دائمی</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Program Modal */}
      <AnimatePresence>
        {showAddModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 sm:p-6 overflow-y-auto">
            <motion.div 
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[78vh] my-6 overflow-y-auto custom-scrollbar border border-slate-100"
            >
              <h3 className="text-xl font-black text-slate-900 text-right border-b border-slate-100 pb-3">افزودن برنامه جدید</h3>
              <form onSubmit={handleAddProgram} className="space-y-4 text-right">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    عنوان اختصاصی کلاس / برنامه (در بالای کارت نمایش داده می‌شود)
                  </label>
                  <input 
                    type="text" 
                    placeholder="عنوان دلخواه کلاس را تایپ کنید (مثلاً: درس خارج اصول یا مکاسب محرمه)..."
                    className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold text-slate-900"
                    value={newProgram.title || ''}
                    onChange={(e) => setNewProgram({...newProgram, title: e.target.value})}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">نوع برنامه</label>
                    <select 
                      className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-medium"
                      value={newProgram.type}
                      onChange={(e) => {
                        const selType = e.target.value as any;
                        setNewProgram({...newProgram, type: selType});
                        if (selType === 'اصلی') {
                          setAddModalDays(DEFAULT_MAIN_DAYS);
                        } else if (selType === 'دروس 5 شنبه') {
                          setAddModalDays(['پنج‌شنبه']);
                        } else if (selType === 'پژوهش' || selType === 'سایر') {
                          setAddModalDays([]);
                        }
                      }}
                    >
                      <option value="اصلی">درس اصلی</option>
                      <option value="مشاوره">مشاوره</option>
                      <option value="پژوهش">واحد پژوهش</option>
                      <option value="دروس 5 شنبه">برنامه ۵ شنبه</option>
                      <option value="سایر">سایر</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <GraduationCap size={13} className="text-indigo-600" />
                      <span>پایه تحصیلی</span>
                    </label>
                    <select 
                      className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-bold text-slate-800"
                      value={newProgram.grade || 'پایه 7'}
                      onChange={(e) => setNewProgram({...newProgram, grade: e.target.value})}
                    >
                      <option value="پایه 7">پایه 7</option>
                      <option value="پایه 8">پایه 8</option>
                      <option value="پایه 9">پایه 9</option>
                      <option value="پایه 10">پایه 10</option>
                      <option value="پایه 11">پایه 11</option>
                      <option value="عمومی / سایر">عمومی / سایر</option>
                    </select>
                  </div>
                </div>

                {/* If Type === 'اصلی' -> Subject Category (اصول، فقه، فلسفه، سایر) and Book Selector */}
                {newProgram.type === 'اصلی' && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }} 
                    animate={{ opacity: 1, height: 'auto' }}
                    className="p-3.5 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl space-y-3"
                  >
                    <div>
                      <label className="block text-xs font-black text-indigo-950 mb-1.5 flex items-center gap-1">
                        <BookOpen size={13} className="text-indigo-600" />
                        <span>رشته / شاخه درس اصلی (از بانک دروس مصوب):</span>
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {dynamicSubjectCategories.map(cat => {
                          const isSel = (newProgram.subjectCategory || dynamicSubjectCategories[0] || 'اصول') === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => {
                                const catBooks = getBooksForCategory(cat);
                                const defaultBook = catBooks.find(b => b !== 'سایر (دستی)') || '';
                                const bookChaps = getChaptersForBook(defaultBook, cat);
                                const defaultChap = bookChaps[0];
                                setNewProgram({
                                  ...newProgram,
                                  subjectCategory: cat as any,
                                  subjectBook: defaultBook,
                                  subjectChapter: defaultChap ? defaultChap.title : '',
                                  chapterId: defaultChap ? defaultChap.id : undefined
                                });
                              }}
                              className={cn(
                                "py-1.5 px-2 rounded-xl text-xs font-black transition-all border cursor-pointer select-none text-center",
                                isSel
                                  ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                                  : "bg-white text-slate-700 border-indigo-100 hover:bg-indigo-100/50"
                              )}
                            >
                              {cat}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Book selection dynamically rendered from Curriculum Bank */}
                    {newProgram.subjectCategory && newProgram.subjectCategory !== 'سایر' && (
                      <div>
                        <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                          کتاب / سرفصل درسی «{newProgram.subjectCategory}» (از بانک دروس مصوب):
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {getBooksForCategory(newProgram.subjectCategory).map(book => {
                            const isSel = newProgram.subjectBook === book;
                            return (
                              <button
                                key={book}
                                type="button"
                                onClick={() => {
                                  const bookChaps = getChaptersForBook(book, newProgram.subjectCategory);
                                  const defaultChap = bookChaps[0];
                                  setNewProgram({
                                    ...newProgram,
                                    subjectBook: book,
                                    subjectChapter: defaultChap ? defaultChap.title : '',
                                    chapterId: defaultChap ? defaultChap.id : undefined
                                  });
                                }}
                                className={cn(
                                  "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border cursor-pointer select-none",
                                  isSel
                                    ? "bg-indigo-700 text-white border-indigo-700 shadow-2xs"
                                    : "bg-white text-indigo-900 border-indigo-200/90 hover:bg-indigo-50"
                                )}
                              >
                                {book}
                              </button>
                            );
                          })}
                        </div>
                        {newProgram.subjectBook === 'سایر (دستی)' && (
                          <input
                            type="text"
                            placeholder="نام کتاب یا سرفصل را دستی وارد کنید..."
                            className="mt-2 w-full px-3 py-1.5 text-xs border border-indigo-200 rounded-xl bg-white outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                            value={newProgram.subjectBook === 'سایر (دستی)' ? '' : (newProgram.subjectBook || '')}
                            onChange={(e) => setNewProgram({...newProgram, subjectBook: e.target.value})}
                          />
                        )}

                        {/* STEP 3: Chapter / Section selection dynamically fetched from Curriculum Bank */}
                        {newProgram.subjectBook && newProgram.subjectBook !== 'سایر (دستی)' && (
                          <div className="mt-2.5 pt-2.5 border-t border-indigo-100 space-y-1.5">
                            <label className="block text-[11px] font-bold text-indigo-900">
                              کدام بخش / مجلد از «{newProgram.subjectBook}»؟ (بانک سرفصل‌ها):
                            </label>
                            {(() => {
                              const matchedChapters = getChaptersForBook(newProgram.subjectBook, newProgram.subjectCategory);

                              if (matchedChapters.length === 0) {
                                return (
                                  <input
                                    type="text"
                                    placeholder="عنوان بخش یا مجلد را وارد کنید (مثلاً: بخش قطع و ظن)..."
                                    className="w-full px-3 py-1.5 text-xs border border-indigo-200 rounded-xl bg-white outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                                    value={newProgram.subjectChapter || ''}
                                    onChange={(e) => setNewProgram({ ...newProgram, subjectChapter: e.target.value })}
                                  />
                                );
                              }

                              return (
                                <div className="flex flex-wrap gap-1.5">
                                  {matchedChapters.map(chap => {
                                    const isSel = newProgram.subjectChapter === chap.title || newProgram.chapterId === chap.id;
                                    return (
                                      <button
                                        key={chap.id}
                                        type="button"
                                        onClick={() => {
                                          setNewProgram({
                                            ...newProgram,
                                            subjectChapter: chap.title,
                                            chapterId: chap.id
                                          });
                                        }}
                                        className={cn(
                                          "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border cursor-pointer select-none",
                                          isSel
                                            ? "bg-amber-600 text-white border-amber-600 shadow-2xs"
                                            : "bg-white text-amber-950 border-amber-200/90 hover:bg-amber-50"
                                        )}
                                      >
                                        {chap.title}
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    )}

                    {newProgram.subjectCategory === 'سایر' && (
                      <div>
                        <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                          عنوان کتاب یا موضوع درس:
                        </label>
                        <input
                          type="text"
                          placeholder="مثلاً: نحو، بلاغت، عقاید، تفسیر و..."
                          className="w-full px-3 py-1.5 text-xs border border-indigo-200 rounded-xl bg-white outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                          value={newProgram.subjectBook || ''}
                          onChange={(e) => setNewProgram({...newProgram, subjectBook: e.target.value})}
                        />
                      </div>
                    )}
                  </motion.div>
                )}

                {/* If Type === 'مشاوره', show parent program select */}
                {newProgram.type === 'مشاوره' && (
                  <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                    <label className="block text-xs font-bold text-amber-900 mb-1 flex items-center gap-1">
                      <GitFork size={14} className="text-amber-600" />
                      <span>این کلاس مشاوره، مربوط به کدام درس اصلی است؟</span>
                    </label>
                    <select
                      className="w-full px-4 py-2 text-xs border border-amber-300 rounded-xl outline-none focus:ring-2 focus:ring-amber-500 bg-amber-50/60 font-bold text-slate-800"
                      value={newProgram.parentProgramId || ''}
                      onChange={(e) => setNewProgram({...newProgram, parentProgramId: e.target.value})}
                    >
                      <option value="">-- انتخاب کنید (یا مستقل بدون درس اصلی) --</option>
                      {mainPrograms.map(mp => (
                        <option key={mp.id} value={mp.id}>
                          درس اصلی: {mp.title} ({mp.teacher || 'استاد ثبت‌نشده'})
                        </option>
                      ))}
                    </select>
                  </motion.div>
                )}

                {/* Day Checkboxes */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    روزهای برگزاری کلاس در هفته:
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    {WEEK_DAYS.map(day => {
                      const isChecked = addModalDays.includes(day);
                      return (
                        <label 
                          key={day} 
                          className={cn(
                            "flex items-center gap-1.5 p-2 rounded-lg border text-xs font-bold cursor-pointer select-none transition-all",
                            isChecked 
                              ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs" 
                              : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100"
                          )}
                        >
                          <input 
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setAddModalDays([...addModalDays, day]);
                              } else {
                                setAddModalDays(addModalDays.filter(d => d !== day));
                              }
                            }}
                            className="w-3.5 h-3.5 rounded border-slate-300 focus:ring-indigo-500 accent-indigo-600"
                          />
                          <span className="text-[11px]">{day}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Time Selection: Dropdown + Custom Range (07:00 to 17:00 only) */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Clock size={13} className="text-indigo-600" />
                      <span>ساعت برگزاری کلاس (۰۷:۰۰ الی ۱۷:۰۰)</span>
                    </span>
                    {newProgram.time && (
                      <span className="text-[11px] font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                        {newProgram.time}
                      </span>
                    )}
                  </label>
                  <select 
                    className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-bold text-slate-800 mb-1.5"
                    value={newProgram.time || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewProgram({ ...newProgram, time: val });
                      const parsed = extractProgramTimeRange({ time: val });
                      if (parsed) {
                        setCustomStartAdd(parsed.startTime);
                        setCustomEndAdd(parsed.endTime);
                      } else if (!val) {
                        setCustomStartAdd('');
                        setCustomEndAdd('');
                      }
                    }}
                  >
                    <option value="">-- انتخاب از ساعات پیش‌فرض کلاس‌ها --</option>
                    {CLASS_TIME_PRESETS.map(slot => (
                      <option key={slot} value={slot}>{slot}</option>
                    ))}
                  </select>

                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-200 flex items-center gap-2 text-xs">
                    <span className="text-[10px] text-slate-500 font-bold shrink-0">یا انتخاب ساعت دلخواه:</span>
                    <div className="flex items-center gap-1 flex-1">
                      <span className="text-[10px] text-slate-400">از</span>
                      <select
                        className="flex-1 px-1.5 py-1 text-xs border border-slate-200 rounded-lg bg-white font-mono font-bold text-slate-800"
                        value={customStartAdd}
                        onChange={(e) => {
                          const start = e.target.value;
                          setCustomStartAdd(start);
                          if (!start) {
                            setNewProgram({ ...newProgram, time: '' });
                            return;
                          }
                          let end = customEndAdd;
                          if (!end || end <= start) {
                            const nextValid = END_HOURS_ALLOWED.find(h => h > start) || END_HOURS_ALLOWED[END_HOURS_ALLOWED.length - 1];
                            end = nextValid;
                            setCustomEndAdd(end);
                          }
                          setNewProgram({ ...newProgram, time: `${start} الی ${end}` });
                        }}
                      >
                        <option value="">--</option>
                        {START_HOURS_ALLOWED.map(h => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                      <span className="text-[10px] text-slate-400">تا</span>
                      <select
                        className="flex-1 px-1.5 py-1 text-xs border border-slate-200 rounded-lg bg-white font-mono font-bold text-slate-800"
                        value={customEndAdd}
                        onChange={(e) => {
                          const end = e.target.value;
                          setCustomEndAdd(end);
                          if (!end) {
                            setNewProgram({ ...newProgram, time: '' });
                            return;
                          }
                          let start = customStartAdd;
                          if (!start || start >= end) {
                            const validStarts = START_HOURS_ALLOWED.filter(h => h < end);
                            start = validStarts[validStarts.length - 1] || START_HOURS_ALLOWED[0];
                            setCustomStartAdd(start);
                          }
                          setNewProgram({ ...newProgram, time: `${start} الی ${end}` });
                        }}
                      >
                        <option value="">--</option>
                        {END_HOURS_ALLOWED.map(h => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Madras Room (شماره مدرَس) */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                      <DoorOpen size={13} className="text-indigo-600" />
                      <span>شماره مَدرَس (کلاس درس)</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !isPerDayRoomAdd;
                          setIsPerDayRoomAdd(next);
                          if (next) {
                            const seedRoom = (newProgram.madrasRoom || '').trim();
                            setAddDailyRooms((prev) => {
                              const copy = { ...prev };
                              addModalDays.forEach((d) => {
                                if (!copy[d] && seedRoom) copy[d] = seedRoom;
                              });
                              return copy;
                            });
                          }
                        }}
                        className={cn(
                          "text-[10.5px] font-black px-2 py-0.5 rounded-lg border transition-colors cursor-pointer flex items-center gap-1",
                          isPerDayRoomAdd
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                            : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                        )}
                        title="اگر این کلاس در روزهای مختلف در مَدرَس‌های متفاوت برگزار می‌شود، این گزینه را بزنید"
                      >
                        <Calendar size={11} />
                        <span>{isPerDayRoomAdd ? 'حالت یکسان برای همه روزها' : 'مَدرَس مجزا برای هر روز'}</span>
                      </button>
                      {!isPerDayRoomAdd && (
                        <button
                          type="button"
                          onClick={() => setIsCustomRoomAdd(!isCustomRoomAdd)}
                          className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline decoration-indigo-300 cursor-pointer"
                        >
                          {isCustomRoomAdd ? 'انتخاب از لیست مَدرَس‌ها' : 'سایر (نوشتن دستی)'}
                        </button>
                      )}
                    </div>
                  </div>

                  {isPerDayRoomAdd ? (
                    <div className="bg-slate-50/90 border border-indigo-200/80 rounded-xl p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-600">
                        <span className="font-bold">انتخاب مَدرَس برای هر روز هفته:</span>
                        {addModalDays.length > 1 && (addDailyRooms[addModalDays[0]] || '').trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              const firstRoom = (addDailyRooms[addModalDays[0]] || '').trim();
                              if (!firstRoom) return;
                              const filled: Record<string, string> = {};
                              addModalDays.forEach((d) => { filled[d] = firstRoom; });
                              setAddDailyRooms(filled);
                            }}
                            className="text-[10px] font-black text-indigo-700 hover:text-indigo-900 bg-white px-2 py-0.5 rounded-md border border-indigo-200 cursor-pointer"
                          >
                            کپی از {addModalDays[0]} برای بقیه
                          </button>
                        )}
                      </div>
                      {addModalDays.length === 0 ? (
                        <p className="text-[11px] text-amber-700 font-bold">ابتدا روزهای برگزاری کلاس را انتخاب کنید.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {addModalDays.map((day) => {
                            const dayBusyMap = busyRoomsByDayAdd[day] || new Map<string, ClassroomConflictInfo[]>();
                            const dayAvailRooms = rooms.filter((r) => !isClassroomConflicting(r, dayBusyMap));
                            const dayRoomVal = addDailyRooms[day] || '';
                            const isManualDay = Boolean(isCustomRoomAddByDay[day]);

                            return (
                              <div key={day} className="flex items-center gap-2">
                                <span className="w-20 shrink-0 px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-black text-slate-700 text-center">
                                  {day}
                                </span>
                                {!isManualDay ? (
                                  <select
                                    className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 font-bold bg-white text-slate-800"
                                    value={dayRoomVal}
                                    onChange={(e) => {
                                      if (e.target.value === '__OTHER__') {
                                        setIsCustomRoomAddByDay((prev) => ({ ...prev, [day]: true }));
                                      } else {
                                        setAddDailyRooms((prev) => ({ ...prev, [day]: e.target.value }));
                                      }
                                    }}
                                  >
                                    <option value="">-- انتخاب مَدرَس روز {day} --</option>
                                    <optgroup label="داخل مجموعه (آزاد در این روز)">
                                      {dayAvailRooms.filter((r) => !r.isExternal).map((r) => (
                                        <option key={r.id} value={r.name}>
                                          {r.name} {r.code ? `(کد ${r.code})` : ''}
                                        </option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="خارج از مجموعه">
                                      {dayAvailRooms.filter((r) => r.isExternal).map((r) => (
                                        <option key={r.id} value={r.name}>
                                          📍 {r.name}
                                        </option>
                                      ))}
                                      <option value="مدرسه امام باقر علیه السلام">📍 مدرسه امام باقر علیه السلام</option>
                                      <option value="مدرسه امام حسین علیه السلام">📍 مدرسه امام حسین علیه السلام</option>
                                      <option value="موسسه ائمه اطهار علیهم السلام">📍 موسسه ائمه اطهار علیهم السلام</option>
                                    </optgroup>
                                    <option value="__OTHER__">➕ ورود دستی نام مَدرَس...</option>
                                  </select>
                                ) : (
                                  <input
                                    type="text"
                                    placeholder={`نام یا شماره مَدرَس در ${day}...`}
                                    className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 font-bold bg-white"
                                    value={dayRoomVal}
                                    onChange={(e) => setAddDailyRooms((prev) => ({ ...prev, [day]: e.target.value }))}
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => setIsCustomRoomAddByDay((prev) => ({ ...prev, [day]: !prev[day] }))}
                                  className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-bold text-slate-600 shrink-0 cursor-pointer"
                                >
                                  {isManualDay ? 'لیست' : 'دستی'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : !isCustomRoomAdd ? (
                    <>
                      <select
                        className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold bg-white text-slate-800"
                        value={newProgram.madrasRoom || ''}
                        onChange={(e) => {
                          if (e.target.value === '__OTHER__') {
                            setIsCustomRoomAdd(true);
                          } else {
                            setNewProgram({...newProgram, madrasRoom: e.target.value});
                          }
                        }}
                      >
                        <option value="">-- انتخاب شماره و نام مَدرَس از لیست (بدون تداخل زمانی) --</option>
                        <optgroup label="مدرس‌های داخل مجموعه (در دسترس)">
                          {availableRoomsAdd.filter(r => !r.isExternal).map(r => (
                            <option key={r.id} value={r.name}>
                              {r.name} {r.code ? `(کد ${r.code})` : ''} {r.capacity ? `- ظرفیت: ${r.capacity} نفر` : ''}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="مدرس‌های خارج از مجموعه (در دسترس)">
                          {availableRoomsAdd.filter(r => r.isExternal).map(r => (
                            <option key={r.id} value={r.name}>
                              📍 {r.name} {r.code ? `(کد ${r.code})` : ''}
                            </option>
                          ))}
                          <option value="مدرسه امام باقر علیه السلام">📍 مدرسه امام باقر علیه السلام</option>
                          <option value="مدرسه امام حسین علیه السلام">📍 مدرسه امام حسین علیه السلام</option>
                          <option value="موسسه ائمه اطهار علیهم السلام">📍 موسسه ائمه اطهار علیهم السلام</option>
                        </optgroup>
                        <option value="__OTHER__">➕ سایر (ورود دستی نام یا شماره مَدرَس)...</option>
                      </select>

                      {rooms.length - availableRoomsAdd.length > 0 && (
                        <div className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200/90 px-2.5 py-1.5 rounded-lg mt-1 font-bold space-y-0.5">
                          <div className="flex items-center gap-1">
                            <span>⚡</span>
                            <span>{rooms.length - availableRoomsAdd.length} مَدرَس به دلیل رزرو بودن در روز و ساعت انتخابی از لیست مخفی شدند:</span>
                          </div>
                          <div className="text-[9.5px] font-medium text-amber-700 pr-4">
                            {rooms
                              .filter(r => isClassroomConflicting(r, busyRoomsMapAdd))
                              .map(r => {
                                const c = getClassroomConflictForRoom(r, busyRoomsMapAdd);
                                return c ? `${r.name} (${c.time} - ${c.programTitle})` : r.name;
                              })
                              .join(' ، ')}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <select
                        className="w-full sm:w-1/3 px-3 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold bg-white text-slate-800"
                        onChange={(e) => {
                          const fl = e.target.value;
                          if (fl) {
                            const cur = (newProgram.madrasRoom || '').replace(/^(طبقه (همکف|اول|دوم|سوم|چهارم|زیرزمین))\s*-\s*/, '');
                            setNewProgram({...newProgram, madrasRoom: `${fl} - ${cur}`});
                          }
                        }}
                      >
                        <option value="">-- انتخاب طبقه --</option>
                        <option value="طبقه همکف">طبقه همکف</option>
                        <option value="طبقه اول">طبقه اول</option>
                        <option value="طبقه دوم">طبقه دوم</option>
                        <option value="طبقه سوم">طبقه سوم</option>
                        <option value="طبقه چهارم">طبقه چهارم</option>
                        <option value="طبقه زیرزمین">طبقه زیرزمین</option>
                      </select>
                      <input 
                        type="text" 
                        placeholder="شماره یا عنوان مَدرَس را بنویسید..."
                        className="flex-1 px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                        value={newProgram.madrasRoom || ''}
                        onChange={(e) => setNewProgram({...newProgram, madrasRoom: e.target.value})}
                      />
                      <button
                        type="button"
                        onClick={() => setIsCustomRoomAdd(false)}
                        className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold shrink-0"
                      >
                        لیست
                      </button>
                    </div>
                  )}
                </div>

                {/* Teacher / استاد */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                      <GraduationCap size={13} className="text-indigo-600" />
                      <span>نام استاد / مدرس</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsCustomTeacherAdd(!isCustomTeacherAdd)}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline decoration-indigo-300"
                    >
                      {isCustomTeacherAdd ? 'انتخاب از بانک اساتید' : 'سایر (ورود دستی)'}
                    </button>
                  </div>

                  {!isCustomTeacherAdd ? (
                    <>
                      <SearchableTeacherSelect
                        teachers={availableTeachersAdd}
                        value={newProgram.teacher || ''}
                        onChange={(teacherName) =>
                          setNewProgram({ ...newProgram, teacher: teacherName })
                        }
                        onSwitchToCustom={(prefillName) => {
                          if (prefillName) {
                            setNewProgram({ ...newProgram, teacher: prefillName });
                          }
                          setIsCustomTeacherAdd(true);
                        }}
                        placeholder="-- انتخاب یا جستجوی استاد (تایپ کنید)... --"
                      />

                      {teachers.length - availableTeachersAdd.length > 0 && (
                        <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200/90 px-2 py-1 rounded-lg mt-1 font-bold flex items-center gap-1">
                          <span>⚡</span>
                          <span>{teachers.length - availableTeachersAdd.length} مدرس به دلیل تداخل ساعت در روزهای انتخابی از لیست مخفی شدند.</span>
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input 
                        type="text" 
                        placeholder="نام استاد محترم را بنویسید..."
                        className="flex-1 px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                        value={newProgram.teacher || ''}
                        onChange={(e) => setNewProgram({...newProgram, teacher: e.target.value})}
                      />
                      <button
                        type="button"
                        onClick={() => setIsCustomTeacherAdd(false)}
                        className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold"
                      >
                        لیست
                      </button>
                    </div>
                  )}

                  {getTeacherConflictDetails(newProgram.teacher || '', busyTeachersMapAdd) && (
                    <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-rose-900 text-xs font-bold space-y-1 mt-2">
                      <div className="flex items-center gap-1.5 font-black text-rose-800">
                        <AlertTriangle size={15} className="text-rose-600 shrink-0" />
                        <span>هشدار تداخل زمانی مدرس:</span>
                      </div>
                      <p className="text-[11px] text-rose-700 leading-relaxed font-medium">
                        استاد «{newProgram.teacher}» در روزهای انتخابی ساعت {getTeacherConflictDetails(newProgram.teacher || '', busyTeachersMapAdd)?.time} در کلاس «{getTeacherConflictDetails(newProgram.teacher || '', busyTeachersMapAdd)?.programTitle}» مشغول تدریس است. تا زمان تغییر روز یا ساعت یا تغییر مدرس، امکان ثبت این برنامه وجود ندارد.
                      </p>
                    </div>
                  )}
                </div>

                {/* Attendance Method Section: Representative vs Self-Reporting */}
                <div className="p-3.5 bg-slate-50/90 rounded-2xl border border-slate-200/90 space-y-2">
                  <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <UserCheck size={14} className="text-indigo-600" />
                      <span>روش ثبت حضور و غیاب کلاس:</span>
                    </span>
                    <span className="text-[10px] text-slate-400 font-normal">(قابل تنظیم برای هر درس)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setNewProgram({ ...newProgram, attendanceType: 'representative' })}
                      className={cn(
                        "p-2.5 rounded-xl border text-xs font-bold transition-all text-right flex flex-col gap-1 cursor-pointer",
                        (!newProgram.attendanceType || newProgram.attendanceType === 'representative')
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      )}
                    >
                      <span>ثبت توسط نماینده (پیش‌فرض)</span>
                      <span className="text-[10px] opacity-80 font-normal">نماینده یا استاد حضور و غیاب را ثبت می‌کند</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewProgram({ ...newProgram, attendanceType: 'self_reporting' })}
                      className={cn(
                        "p-2.5 rounded-xl border text-xs font-bold transition-all text-right flex flex-col gap-1 cursor-pointer",
                        newProgram.attendanceType === 'self_reporting'
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      )}
                    >
                      <span>ثبت خوداظهاری توسط طلبه</span>
                      <span className="text-[10px] opacity-80 font-normal">هر طلبه در پنل خود حضور را ثبت می‌کند</span>
                    </button>
                  </div>
                </div>

                {/* Students Selection Section for Add Modal */}
                <div className="p-3.5 bg-emerald-50/60 rounded-2xl border border-emerald-200/80 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Users size={14} className="text-emerald-600" />
                        <span>افزودن و انتخاب طلاب کلاس</span>
                      </label>
                      <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                        ابتدا طلاب {newProgram.grade || 'پایه 7'} نمایش داده می‌شوند؛ امکان «افزودن از سایر پایه‌ها» نیز فعال است.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAddStudentsSection(prev => !prev)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Users size={13} />
                      <span>
                        {showAddStudentsSection
                          ? 'بستن لیست طلاب'
                          : `انتخاب طلاب (${(newProgram.studentIds || []).length.toLocaleString('fa-IR')} نفر)`}
                      </span>
                    </button>
                  </div>

                  {showAddStudentsSection && (
                    <div className="pt-2 border-t border-emerald-200/70">
                      <GradeAwareStudentPicker
                        students={filterStudents(students, true)}
                        programGrade={newProgram.grade || 'پایه 7'}
                        selectedIds={newProgram.studentIds || []}
                        onChangeSelectedIds={(nextIds) =>
                          setNewProgram({ ...newProgram, studentIds: nextIds })
                        }
                        maxListHeightClass="max-h-56"
                        compact
                        resetKey={showAddModal ? 'add-open' : 'add-closed'}
                      />
                    </div>
                  )}
                </div>

                {/* Class Representative Section */}
                <div className="p-3.5 bg-indigo-50/60 rounded-2xl border border-indigo-100 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <UserCheck size={14} className="text-indigo-600" />
                      <span>تعیین نماینده کلاس</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => openRepModal('add')}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                    >
                      <UserCheck size={13} />
                      <span>انتخاب نماینده</span>
                    </button>
                  </div>

                  {(newProgram.representativeNames && newProgram.representativeNames.length > 0) ? (
                    <div className="flex flex-wrap gap-1.5">
                      {newProgram.representativeNames.map((name, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-indigo-200 text-indigo-900 rounded-lg text-[11px] font-bold shadow-2xs">
                          <span>{name}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveRepName(name, false, false)}
                            className="text-slate-400 hover:text-rose-600 font-black"
                            title="حذف نماینده"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400 italic">هنوز نماینده‌ای برای این کلاس انتخاب نشده است.</p>
                  )}
                </div>

                <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                  <button 
                    type="submit"
                    disabled={isSavingProgram}
                    className={cn(
                      "flex-1 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-xs transition-all shadow-md shadow-indigo-100 flex items-center justify-center gap-2",
                      isSavingProgram ? "opacity-75 cursor-not-allowed" : "hover:bg-indigo-700 active:scale-98 cursor-pointer"
                    )}
                  >
                    {isSavingProgram ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin ml-1 inline" />
                        <span>در حال ذخیره...</span>
                      </>
                    ) : (
                      <span>ثبت برنامه</span>
                    )}
                  </button>
                  <button 
                    type="button"
                    onClick={() => setShowAddModal(false)}
                    className="flex-1 py-2.5 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors"
                  >
                    انصراف
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit Program Modal */}
      <AnimatePresence>
        {editingProgram && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 sm:p-6 overflow-y-auto">
            <motion.div 
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              className="bg-white rounded-3xl p-5 sm:p-6 max-w-lg w-full shadow-2xl space-y-4 max-h-[78vh] my-6 overflow-y-auto custom-scrollbar border border-slate-100"
            >
              <h3 className="text-xl font-black text-slate-900 text-right border-b border-slate-100 pb-3">ویرایش مشخصات برنامه</h3>
              <form onSubmit={handleEditProgram} className="space-y-4 text-right">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">عنوان کلاس / برنامه</label>
                  <input 
                    type="text" 
                    required
                    className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                    value={editingProgram.title}
                    onChange={(e) => setEditingProgram({...editingProgram, title: e.target.value})}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">نوع برنامه</label>
                    <select 
                      className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-medium"
                      value={editingProgram.type}
                      onChange={(e) => {
                        const selType = e.target.value as any;
                        setEditingProgram({...editingProgram, type: selType});
                        if (selType === 'اصلی' && editModalDays.length === 0) {
                          setEditModalDays(DEFAULT_MAIN_DAYS);
                        } else if (selType === 'دروس 5 شنبه' && editModalDays.length === 0) {
                          setEditModalDays(['پنج‌شنبه']);
                        }
                      }}
                    >
                      <option value="اصلی">درس اصلی</option>
                      <option value="مشاوره">مشاوره</option>
                      <option value="پژوهش">واحد پژوهش</option>
                      <option value="دروس 5 شنبه">برنامه ۵ شنبه</option>
                      <option value="سایر">سایر</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                      <GraduationCap size={13} className="text-indigo-600" />
                      <span>پایه تحصیلی</span>
                    </label>
                    <select 
                      className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-bold text-slate-800"
                      value={editingProgram.grade || 'پایه 7'}
                      onChange={(e) => setEditingProgram({...editingProgram, grade: e.target.value})}
                    >
                      <option value="پایه 7">پایه 7</option>
                      <option value="پایه 8">پایه 8</option>
                      <option value="پایه 9">پایه 9</option>
                      <option value="پایه 10">پایه 10</option>
                      <option value="پایه 11">پایه 11</option>
                      <option value="عمومی / سایر">عمومی / سایر</option>
                    </select>
                  </div>
                </div>

                {/* If Type === 'اصلی' -> Subject Category (اصول، فقه، فلسفه، سایر) and Book Selector for Edit */}
                {editingProgram.type === 'اصلی' && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }} 
                    animate={{ opacity: 1, height: 'auto' }}
                    className="p-3.5 bg-indigo-50/70 border border-indigo-200/80 rounded-2xl space-y-3"
                  >
                    <div>
                      <label className="block text-xs font-black text-indigo-950 mb-1.5 flex items-center gap-1">
                        <BookOpen size={13} className="text-indigo-600" />
                        <span>رشته / شاخه درس اصلی (از بانک دروس مصوب):</span>
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {dynamicSubjectCategories.map(cat => {
                          const rawCat = (editingProgram.subjectCategory || getCourseSubjectCategory(editingProgram) || '').trim();
                          const currentCat = rawCat === 'اصول فقه' ? 'اصول' : rawCat;
                          const isSel = currentCat === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => {
                                const catBooks = getBooksForCategory(cat);
                                const defaultBook = catBooks.find(b => b !== 'سایر (دستی)') || '';
                                const bookChaps = getChaptersForBook(defaultBook, cat);
                                const defaultChap = bookChaps[0];
                                setEditingProgram({
                                  ...editingProgram,
                                  subjectCategory: cat as any,
                                  subjectBook: defaultBook,
                                  subjectChapter: defaultChap ? defaultChap.title : '',
                                  chapterId: defaultChap ? defaultChap.id : undefined
                                });
                              }}
                              className={cn(
                                "py-1.5 px-2 rounded-xl text-xs font-black transition-all border cursor-pointer select-none text-center",
                                isSel
                                  ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                                  : "bg-white text-slate-700 border-indigo-100 hover:bg-indigo-100/50"
                              )}
                            >
                              {cat}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Book selection dynamically rendered from Curriculum Bank */}
                    {editingProgram.subjectCategory && editingProgram.subjectCategory !== 'سایر' && (
                      <div>
                        <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                          کتاب / سرفصل درسی «{editingProgram.subjectCategory}» (از بانک دروس مصوب):
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {getBooksForCategory(editingProgram.subjectCategory).map(book => {
                            const isSel = editingProgram.subjectBook === book;
                            return (
                              <button
                                key={book}
                                type="button"
                                onClick={() => {
                                  const bookChaps = getChaptersForBook(book, editingProgram.subjectCategory);
                                  const defaultChap = bookChaps[0];
                                  setEditingProgram({
                                    ...editingProgram,
                                    subjectBook: book,
                                    subjectChapter: defaultChap ? defaultChap.title : '',
                                    chapterId: defaultChap ? defaultChap.id : undefined
                                  });
                                }}
                                className={cn(
                                  "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border cursor-pointer select-none",
                                  isSel
                                    ? "bg-indigo-700 text-white border-indigo-700 shadow-2xs"
                                    : "bg-white text-indigo-900 border-indigo-200/90 hover:bg-indigo-50"
                                )}
                              >
                                {book}
                              </button>
                            );
                          })}
                        </div>
                        {editingProgram.subjectBook === 'سایر (دستی)' && (
                          <input
                            type="text"
                            placeholder="نام کتاب یا سرفصل را دستی وارد کنید..."
                            className="mt-2 w-full px-3 py-1.5 text-xs border border-indigo-200 rounded-xl bg-white outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                            value={editingProgram.subjectBook === 'سایر (دستی)' ? '' : (editingProgram.subjectBook || '')}
                            onChange={(e) => setEditingProgram({...editingProgram, subjectBook: e.target.value})}
                          />
                        )}

                        {/* STEP 3: Chapter / Section selection dynamically fetched from Curriculum Bank for Edit */}
                        {editingProgram.subjectBook && editingProgram.subjectBook !== 'سایر (دستی)' && (
                          <div className="mt-2.5 pt-2.5 border-t border-indigo-100 space-y-1.5">
                            <label className="block text-[11px] font-bold text-indigo-900">
                              کدام بخش / مجلد از «{editingProgram.subjectBook}»؟ (بانک سرفصل‌ها):
                            </label>
                            {(() => {
                              const matchedChapters = getChaptersForBook(editingProgram.subjectBook, editingProgram.subjectCategory);

                              if (matchedChapters.length === 0) {
                                return (
                                  <input
                                    type="text"
                                    placeholder="عنوان بخش یا مجلد را وارد کنید (مثلاً: بخش قطع و ظن)..."
                                    className="w-full px-3 py-1.5 text-xs border border-indigo-200 rounded-xl bg-white outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                                    value={editingProgram.subjectChapter || ''}
                                    onChange={(e) => setEditingProgram({ ...editingProgram, subjectChapter: e.target.value })}
                                  />
                                );
                              }

                              return (
                                <div className="flex flex-wrap gap-1.5">
                                  {matchedChapters.map(chap => {
                                    const isSel = editingProgram.subjectChapter === chap.title || editingProgram.chapterId === chap.id;
                                    return (
                                      <button
                                        key={chap.id}
                                        type="button"
                                        onClick={() => {
                                          setEditingProgram({
                                            ...editingProgram,
                                            subjectChapter: chap.title,
                                            chapterId: chap.id
                                          });
                                        }}
                                        className={cn(
                                          "px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all border cursor-pointer select-none",
                                          isSel
                                            ? "bg-amber-600 text-white border-amber-600 shadow-2xs"
                                            : "bg-white text-amber-950 border-amber-200/90 hover:bg-amber-50"
                                        )}
                                      >
                                        {chap.title}
                                      </button>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    )}

                    {editingProgram.subjectCategory === 'سایر' && (
                      <div>
                        <label className="block text-[11px] font-bold text-indigo-900 mb-1">
                          عنوان کتاب یا موضوع درس:
                        </label>
                        <input
                          type="text"
                          placeholder="مثلاً: نحو، بلاغت، عقاید، تفسیر و..."
                          className="w-full px-3 py-1.5 text-xs border border-indigo-200 rounded-xl bg-white outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                          value={editingProgram.subjectBook || ''}
                          onChange={(e) => setEditingProgram({...editingProgram, subjectBook: e.target.value})}
                        />
                      </div>
                    )}
                  </motion.div>
                )}

                {/* If Type === 'مشاوره', show parent program select */}
                {editingProgram.type === 'مشاوره' && (
                  <div>
                    <label className="block text-xs font-bold text-amber-900 mb-1 flex items-center gap-1">
                      <GitFork size={14} className="text-amber-600" />
                      <span>این کلاس مشاوره، مربوط به کدام درس اصلی است؟</span>
                    </label>
                    <select
                      className="w-full px-4 py-2 text-xs border border-amber-300 rounded-xl outline-none focus:ring-2 focus:ring-amber-500 bg-amber-50/60 font-bold text-slate-800"
                      value={editingProgram.parentProgramId || ''}
                      onChange={(e) => setEditingProgram({...editingProgram, parentProgramId: e.target.value})}
                    >
                      <option value="">-- انتخاب کنید (یا مستقل بدون درس اصلی) --</option>
                      {mainPrograms.filter(mp => mp.id !== editingProgram.id).map(mp => (
                        <option key={mp.id} value={mp.id}>
                          درس اصلی: {mp.title} ({mp.teacher || 'استاد ثبت‌نشده'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Day Checkboxes */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    روزهای برگزاری کلاس در هفته:
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                    {WEEK_DAYS.map(day => {
                      const isChecked = editModalDays.includes(day);
                      return (
                        <label 
                          key={day} 
                          className={cn(
                            "flex items-center gap-1.5 p-2 rounded-lg border text-xs font-bold cursor-pointer select-none transition-all",
                            isChecked 
                              ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs" 
                              : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100"
                          )}
                        >
                          <input 
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setEditModalDays([...editModalDays, day]);
                              } else {
                                setEditModalDays(editModalDays.filter(d => d !== day));
                              }
                            }}
                            className="w-3.5 h-3.5 rounded border-slate-300 focus:ring-indigo-500 accent-indigo-600"
                          />
                          <span className="text-[11px]">{day}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Time Selection: Dropdown + Custom Range (07:00 to 17:00 only) */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                    <span className="flex items-center gap-1">
                      <Clock size={13} className="text-indigo-600" />
                      <span>ساعت برگزاری کلاس (۰۷:۰۰ الی ۱۷:۰۰)</span>
                    </span>
                    {editingProgram.time && (
                      <span className="text-[11px] font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                        {editingProgram.time}
                      </span>
                    )}
                  </label>
                  <select 
                    className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 bg-white font-bold text-slate-800 mb-1.5"
                    value={editingProgram.time || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditingProgram({ ...editingProgram, time: val });
                      const parsed = extractProgramTimeRange({ time: val });
                      if (parsed) {
                        setCustomStartEdit(parsed.startTime);
                        setCustomEndEdit(parsed.endTime);
                      }
                    }}
                  >
                    <option value="">-- انتخاب از ساعات پیش‌فرض کلاس‌ها --</option>
                    {editingProgram.time && !CLASS_TIME_PRESETS.includes(editingProgram.time) && (
                      <option value={editingProgram.time}>{editingProgram.time} (ساعت فعلی کلاس)</option>
                    )}
                    {CLASS_TIME_PRESETS.map(slot => (
                      <option key={slot} value={slot}>{slot}</option>
                    ))}
                  </select>

                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-200 flex items-center gap-2 text-xs">
                    <span className="text-[10px] text-slate-500 font-bold shrink-0">یا انتخاب ساعت دلخواه:</span>
                    <div className="flex items-center gap-1 flex-1">
                      <span className="text-[10px] text-slate-400">از</span>
                      <select
                        className="flex-1 px-1.5 py-1 text-xs border border-slate-200 rounded-lg bg-white font-mono font-bold text-slate-800"
                        value={customStartEdit}
                        onChange={(e) => {
                          const start = e.target.value;
                          setCustomStartEdit(start);
                          let end = customEndEdit;
                          if (!end || end <= start) {
                            end = END_HOURS_ALLOWED.find(h => h > start) || END_HOURS_ALLOWED[END_HOURS_ALLOWED.length - 1];
                            setCustomEndEdit(end);
                          }
                          setEditingProgram({ ...editingProgram, time: `${start} الی ${end}` });
                        }}
                      >
                        {START_HOURS_ALLOWED.map(h => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                      <span className="text-[10px] text-slate-400">تا</span>
                      <select
                        className="flex-1 px-1.5 py-1 text-xs border border-slate-200 rounded-lg bg-white font-mono font-bold text-slate-800"
                        value={customEndEdit}
                        onChange={(e) => {
                          const end = e.target.value;
                          setCustomEndEdit(end);
                          let start = customStartEdit;
                          if (!start || start >= end) {
                            const validStarts = START_HOURS_ALLOWED.filter(h => h < end);
                            start = validStarts[validStarts.length - 1] || START_HOURS_ALLOWED[0];
                            setCustomStartEdit(start);
                          }
                          setEditingProgram({ ...editingProgram, time: `${start} الی ${end}` });
                        }}
                      >
                        {END_HOURS_ALLOWED.map(h => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Madras Room (شماره مدرَس) */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                      <DoorOpen size={13} className="text-indigo-600" />
                      <span>شماره مَدرَس (کلاس درس)</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !isPerDayRoomEdit;
                          setIsPerDayRoomEdit(next);
                          if (next && editingProgram) {
                            const seedRoom = (editingProgram.madrasRoom || editingProgram.classroom || '').trim();
                            setEditDailyRooms((prev) => {
                              const copy = { ...prev };
                              editModalDays.forEach((d) => {
                                if (!copy[d]) copy[d] = getProgramRoomForDay(editingProgram, d) || seedRoom;
                              });
                              return copy;
                            });
                          }
                        }}
                        className={cn(
                          "text-[10.5px] font-black px-2 py-0.5 rounded-lg border transition-colors cursor-pointer flex items-center gap-1",
                          isPerDayRoomEdit
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                            : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                        )}
                        title="اگر این کلاس در روزهای مختلف در مَدرَس‌های متفاوت برگزار می‌شود، این گزینه را بزنید"
                      >
                        <Calendar size={11} />
                        <span>{isPerDayRoomEdit ? 'حالت یکسان برای همه روزها' : 'مَدرَس مجزا برای هر روز'}</span>
                      </button>
                      {!isPerDayRoomEdit && (
                        <button
                          type="button"
                          onClick={() => setIsCustomRoomEdit(!isCustomRoomEdit)}
                          className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline decoration-indigo-300 cursor-pointer"
                        >
                          {isCustomRoomEdit ? 'انتخاب از لیست مَدرَس‌ها' : 'سایر (نوشتن دستی)'}
                        </button>
                      )}
                    </div>
                  </div>

                  {isPerDayRoomEdit ? (
                    <div className="bg-slate-50/90 border border-indigo-200/80 rounded-xl p-2.5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-600">
                        <span className="font-bold">تعیین مَدرَس برای هر روز هفته:</span>
                        {editModalDays.length > 1 && (editDailyRooms[editModalDays[0]] || '').trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              const firstRoom = (editDailyRooms[editModalDays[0]] || '').trim();
                              if (!firstRoom) return;
                              const filled: Record<string, string> = {};
                              editModalDays.forEach((d) => { filled[d] = firstRoom; });
                              setEditDailyRooms(filled);
                            }}
                            className="text-[10px] font-black text-indigo-700 hover:text-indigo-900 bg-white px-2 py-0.5 rounded-md border border-indigo-200 cursor-pointer"
                          >
                            کپی از {editModalDays[0]} برای بقیه
                          </button>
                        )}
                      </div>
                      {editModalDays.length === 0 ? (
                        <p className="text-[11px] text-amber-700 font-bold">ابتدا روزهای برگزاری کلاس را انتخاب کنید.</p>
                      ) : (
                        <div className="space-y-1.5">
                          {editModalDays.map((day) => {
                            const dayBusyMap = busyRoomsByDayEdit[day] || new Map<string, ClassroomConflictInfo[]>();
                            const dayAvailRooms = rooms.filter((r) => !isClassroomConflicting(r, dayBusyMap));
                            const dayRoomVal = editDailyRooms[day] || '';
                            const isManualDay = Boolean(isCustomRoomEditByDay[day]);

                            return (
                              <div key={day} className="flex items-center gap-2">
                                <span className="w-20 shrink-0 px-2 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-black text-slate-700 text-center">
                                  {day}
                                </span>
                                {!isManualDay ? (
                                  <select
                                    className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 font-bold bg-white text-slate-800"
                                    value={dayRoomVal}
                                    onChange={(e) => {
                                      if (e.target.value === '__OTHER__') {
                                        setIsCustomRoomEditByDay((prev) => ({ ...prev, [day]: true }));
                                      } else {
                                        setEditDailyRooms((prev) => ({ ...prev, [day]: e.target.value }));
                                      }
                                    }}
                                  >
                                    <option value="">-- انتخاب مَدرَس روز {day} --</option>
                                    {dayRoomVal && !dayAvailRooms.some((r) => r.name === dayRoomVal) && (
                                      <option value={dayRoomVal}>{dayRoomVal} (مَدرَس فعلی این روز)</option>
                                    )}
                                    <optgroup label="داخل مجموعه (آزاد در این روز)">
                                      {dayAvailRooms.filter((r) => !r.isExternal).map((r) => (
                                        <option key={r.id} value={r.name}>
                                          {r.name} {r.code ? `(کد ${r.code})` : ''}
                                        </option>
                                      ))}
                                    </optgroup>
                                    <optgroup label="خارج از مجموعه">
                                      {dayAvailRooms.filter((r) => r.isExternal).map((r) => (
                                        <option key={r.id} value={r.name}>
                                          📍 {r.name}
                                        </option>
                                      ))}
                                      <option value="مدرسه امام باقر علیه السلام">📍 مدرسه امام باقر علیه السلام</option>
                                      <option value="مدرسه امام حسین علیه السلام">📍 مدرسه امام حسین علیه السلام</option>
                                      <option value="موسسه ائمه اطهار علیهم السلام">📍 موسسه ائمه اطهار علیهم السلام</option>
                                    </optgroup>
                                    <option value="__OTHER__">➕ ورود دستی نام مَدرَس...</option>
                                  </select>
                                ) : (
                                  <input
                                    type="text"
                                    placeholder={`نام یا شماره مَدرَس در ${day}...`}
                                    className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500 font-bold bg-white"
                                    value={dayRoomVal}
                                    onChange={(e) => setEditDailyRooms((prev) => ({ ...prev, [day]: e.target.value }))}
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={() => setIsCustomRoomEditByDay((prev) => ({ ...prev, [day]: !prev[day] }))}
                                  className="px-2 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[10px] font-bold text-slate-600 shrink-0 cursor-pointer"
                                >
                                  {isManualDay ? 'لیست' : 'دستی'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : !isCustomRoomEdit ? (
                    <>
                      <select
                        className="w-full px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold bg-white text-slate-800"
                        value={editingProgram.madrasRoom || editingProgram.classroom || ''}
                        onChange={(e) => {
                          if (e.target.value === '__OTHER__') {
                            setIsCustomRoomEdit(true);
                          } else {
                            setEditingProgram({
                              ...editingProgram, 
                              madrasRoom: e.target.value,
                              classroom: e.target.value
                            });
                          }
                        }}
                      >
                        <option value="">-- انتخاب شماره و نام مَدرَس از لیست (بدون تداخل زمانی) --</option>
                        {(editingProgram.madrasRoom || editingProgram.classroom) &&
                          !availableRoomsEdit.some(r => r.name === (editingProgram.madrasRoom || editingProgram.classroom)) && (
                            <option value={editingProgram.madrasRoom || editingProgram.classroom}>
                              {editingProgram.madrasRoom || editingProgram.classroom} (مَدرَس فعلی کلاس)
                            </option>
                          )}
                        <optgroup label="مدرس‌های داخل مجموعه (در دسترس)">
                          {availableRoomsEdit.filter(r => !r.isExternal).map(r => (
                            <option key={r.id} value={r.name}>
                              {r.name} {r.code ? `(کد ${r.code})` : ''} {r.capacity ? `- ظرفیت: ${r.capacity} نفر` : ''}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="مدرس‌های خارج از مجموعه (در دسترس)">
                          {availableRoomsEdit.filter(r => r.isExternal).map(r => (
                            <option key={r.id} value={r.name}>
                              📍 {r.name} {r.code ? `(کد ${r.code})` : ''}
                            </option>
                          ))}
                          <option value="مدرسه امام باقر علیه السلام">📍 مدرسه امام باقر علیه السلام</option>
                          <option value="مدرسه امام حسین علیه السلام">📍 مدرسه امام حسین علیه السلام</option>
                          <option value="موسسه ائمه اطهار علیهم السلام">📍 موسسه ائمه اطهار علیهم السلام</option>
                        </optgroup>
                        <option value="__OTHER__">➕ سایر (ورود دستی نام یا شماره مَدرَس)...</option>
                      </select>

                      {rooms.length - availableRoomsEdit.length > 0 && (
                        <div className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200/90 px-2.5 py-1.5 rounded-lg mt-1 font-bold space-y-0.5">
                          <div className="flex items-center gap-1">
                            <span>⚡</span>
                            <span>{rooms.length - availableRoomsEdit.length} مَدرَس به دلیل رزرو بودن در روز و ساعت انتخابی از لیست مخفی شدند:</span>
                          </div>
                          <div className="text-[9.5px] font-medium text-amber-700 pr-4">
                            {rooms
                              .filter(r => isClassroomConflicting(r, busyRoomsMapEdit))
                              .map(r => {
                                const c = getClassroomConflictForRoom(r, busyRoomsMapEdit);
                                return c ? `${r.name} (${c.time} - ${c.programTitle})` : r.name;
                              })
                              .join(' ، ')}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <select
                        className="w-full sm:w-1/3 px-3 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold bg-white text-slate-800"
                        onChange={(e) => {
                          const fl = e.target.value;
                          if (fl) {
                            const cur = (editingProgram.madrasRoom || editingProgram.classroom || '').replace(/^(طبقه (همکف|اول|دوم|سوم|چهارم|زیرزمین))\s*-\s*/, '');
                            const newVal = `${fl} - ${cur}`;
                            setEditingProgram({
                              ...editingProgram,
                              madrasRoom: newVal,
                              classroom: newVal
                            });
                          }
                        }}
                      >
                        <option value="">-- انتخاب طبقه --</option>
                        <option value="طبقه همکف">طبقه همکف</option>
                        <option value="طبقه اول">طبقه اول</option>
                        <option value="طبقه دوم">طبقه دوم</option>
                        <option value="طبقه سوم">طبقه سوم</option>
                        <option value="طبقه چهارم">طبقه چهارم</option>
                        <option value="طبقه زیرزمین">طبقه زیرزمین</option>
                      </select>
                      <input 
                        type="text" 
                        placeholder="شماره یا عنوان مَدرَس را بنویسید..."
                        className="flex-1 px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                        value={editingProgram.madrasRoom || editingProgram.classroom || ''}
                        onChange={(e) => setEditingProgram({
                          ...editingProgram, 
                          madrasRoom: e.target.value,
                          classroom: e.target.value
                        })}
                      />
                      <button
                        type="button"
                        onClick={() => setIsCustomRoomEdit(false)}
                        className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold shrink-0"
                      >
                        لیست
                      </button>
                    </div>
                  )}
                </div>

                {/* Teacher / استاد for Edit */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1">
                      <GraduationCap size={13} className="text-indigo-600" />
                      <span>نام استاد / مدرس</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsCustomTeacherEdit(!isCustomTeacherEdit)}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline decoration-indigo-300"
                    >
                      {isCustomTeacherEdit ? 'انتخاب از بانک اساتید' : 'سایر (ورود دستی)'}
                    </button>
                  </div>

                  {!isCustomTeacherEdit ? (
                    <>
                      <SearchableTeacherSelect
                        teachers={availableTeachersEdit}
                        value={editingProgram.teacher || ''}
                        currentTeacherFallback={editingProgram.teacher || undefined}
                        onChange={(teacherName) =>
                          setEditingProgram({ ...editingProgram, teacher: teacherName })
                        }
                        onSwitchToCustom={(prefillName) => {
                          if (prefillName) {
                            setEditingProgram({ ...editingProgram, teacher: prefillName });
                          }
                          setIsCustomTeacherEdit(true);
                        }}
                        placeholder="-- انتخاب یا جستجوی استاد (تایپ کنید)... --"
                      />

                      {teachers.length - availableTeachersEdit.length > 0 && (
                        <p className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200/90 px-2 py-1 rounded-lg mt-1 font-bold flex items-center gap-1">
                          <span>⚡</span>
                          <span>{teachers.length - availableTeachersEdit.length} مدرس به دلیل تداخل ساعت در روزهای انتخابی از لیست مخفی شدند.</span>
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input 
                        type="text" 
                        placeholder="نام استاد محترم را بنویسید..."
                        className="flex-1 px-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 font-bold"
                        value={editingProgram.teacher || ''}
                        onChange={(e) => setEditingProgram({...editingProgram, teacher: e.target.value})}
                      />
                      <button
                        type="button"
                        onClick={() => setIsCustomTeacherEdit(false)}
                        className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold"
                      >
                        لیست
                      </button>
                    </div>
                  )}

                  {getTeacherConflictDetails(editingProgram.teacher || '', busyTeachersMapEdit) && (
                    <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-rose-900 text-xs font-bold space-y-1 mt-2">
                      <div className="flex items-center gap-1.5 font-black text-rose-800">
                        <AlertTriangle size={15} className="text-rose-600 shrink-0" />
                        <span>هشدار تداخل زمانی مدرس:</span>
                      </div>
                      <p className="text-[11px] text-rose-700 leading-relaxed font-medium">
                        استاد «{editingProgram.teacher}» در روزهای انتخابی ساعت {getTeacherConflictDetails(editingProgram.teacher || '', busyTeachersMapEdit)?.time} در کلاس «{getTeacherConflictDetails(editingProgram.teacher || '', busyTeachersMapEdit)?.programTitle}» مشغول تدریس است. تا زمان تغییر روز یا ساعت یا تغییر مدرس، امکان ثبت این برنامه وجود ندارد.
                      </p>
                    </div>
                  )}
                </div>

                {/* Attendance Method Section for Edit */}
                <div className="p-3.5 bg-slate-50/90 rounded-2xl border border-slate-200/90 space-y-2">
                  <label className="text-xs font-bold text-slate-800 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <UserCheck size={14} className="text-indigo-600" />
                      <span>روش ثبت حضور و غیاب کلاس:</span>
                    </span>
                    <span className="text-[10px] text-slate-400 font-normal">(قابل تنظیم برای هر درس)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingProgram({ ...editingProgram, attendanceType: 'representative' })}
                      className={cn(
                        "p-2.5 rounded-xl border text-xs font-bold transition-all text-right flex flex-col gap-1 cursor-pointer",
                        (!editingProgram.attendanceType || editingProgram.attendanceType === 'representative')
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      )}
                    >
                      <span>ثبت توسط نماینده (پیش‌فرض)</span>
                      <span className="text-[10px] opacity-80 font-normal">نماینده یا استاد حضور و غیاب را ثبت می‌کند</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingProgram({ ...editingProgram, attendanceType: 'self_reporting' })}
                      className={cn(
                        "p-2.5 rounded-xl border text-xs font-bold transition-all text-right flex flex-col gap-1 cursor-pointer",
                        editingProgram.attendanceType === 'self_reporting'
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                      )}
                    >
                      <span>ثبت خوداظهاری توسط طلبه</span>
                      <span className="text-[10px] opacity-80 font-normal">هر طلبه در پنل خود حضور را ثبت می‌کند</span>
                    </button>
                  </div>
                </div>

                {/* Students Selection Section for Edit Modal */}
                <div className="p-3.5 bg-emerald-50/60 rounded-2xl border border-emerald-200/80 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Users size={14} className="text-emerald-600" />
                        <span>مدیریت طلاب کلاس</span>
                      </label>
                      <p className="text-[10px] text-slate-500 font-medium mt-0.5">
                        لیست طلاب {editingProgram.grade || 'پایه 7'} و امکان «افزودن از سایر پایه‌ها»
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowEditStudentsSection(prev => !prev)}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Users size={13} />
                      <span>
                        {showEditStudentsSection
                          ? 'بستن لیست طلاب'
                          : `ویرایش طلاب (${editSelectedStudentIds.length.toLocaleString('fa-IR')} نفر)`}
                      </span>
                    </button>
                  </div>

                  {showEditStudentsSection && (
                    <div className="pt-2 border-t border-emerald-200/70">
                      <GradeAwareStudentPicker
                        students={filterStudents(students, true)}
                        programGrade={editingProgram.grade || 'پایه 7'}
                        selectedIds={editSelectedStudentIds}
                        onChangeSelectedIds={(nextIds) => {
                          setEditSelectedStudentIds(nextIds);
                          setEditStudentIdsModified(true);
                        }}
                        maxListHeightClass="max-h-56"
                        compact
                        resetKey={editingProgram.id}
                      />
                    </div>
                  )}
                </div>

                {/* Class Representative Section for Edit */}
                <div className="p-3.5 bg-indigo-50/60 rounded-2xl border border-indigo-100 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <UserCheck size={14} className="text-indigo-600" />
                      <span>تعیین نماینده کلاس</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => openRepModal('edit')}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1 cursor-pointer"
                    >
                      <UserCheck size={13} />
                      <span>انتخاب نماینده</span>
                    </button>
                  </div>

                  {(editingProgram.representativeNames && editingProgram.representativeNames.length > 0) ? (
                    <div className="flex flex-wrap gap-1.5">
                      {editingProgram.representativeNames.map((name, idx) => (
                        <span key={idx} className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-indigo-200 text-indigo-900 rounded-lg text-[11px] font-bold shadow-2xs">
                          <span>{name}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveRepName(name, false, true)}
                            className="text-slate-400 hover:text-rose-600 font-black"
                            title="حذف نماینده"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-400 italic">هنوز نماینده‌ای برای این کلاس انتخاب نشده است.</p>
                  )}
                </div>

                <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                  <button 
                    type="submit"
                    disabled={isSavingProgram}
                    className={cn(
                      "flex-1 py-2.5 bg-indigo-600 text-white rounded-xl font-bold text-xs transition-all shadow-md shadow-indigo-100 flex items-center justify-center gap-2",
                      isSavingProgram ? "opacity-75 cursor-not-allowed" : "hover:bg-indigo-700 active:scale-98 cursor-pointer"
                    )}
                  >
                    {isSavingProgram ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin ml-1 inline" />
                        <span>در حال ذخیره...</span>
                      </>
                    ) : (
                      <span>ذخیره تغییرات</span>
                    )}
                  </button>
                  <button 
                    type="button"
                    onClick={() => setEditingProgram(null)}
                    className="flex-1 py-2.5 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors"
                  >
                    انصراف
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Representative Selection Modal */}
      <AnimatePresence>
        {showRepModal && (
          <div className="fixed inset-0 bg-[#00000080] flex items-center justify-center z-50 p-4">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-2xl p-6 sm:p-8 max-w-xl w-full shadow-2xl flex flex-col max-h-[85vh] space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                    <UserCheck className="text-indigo-600" size={20} />
                    <span>تعیین و انتخاب نماینده کلاس</span>
                  </h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    نماینده، دسترسی ثبت حضور و غیاب روزانه این کلاس را در پنل کاربری خود خواهد داشت.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRepModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Current Representative Banner & Dismiss Action */}
              {(repModalStudentIds.length > 0 || repModalNames.length > 0) && (
                <div className="p-3 bg-indigo-50/90 border border-indigo-200 rounded-xl flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <UserCheck className="text-indigo-600 shrink-0" size={16} />
                    <div className="truncate">
                      <span className="font-bold text-slate-700">نماینده فعلی کلاس: </span>
                      <span className="font-black text-indigo-950">{repModalNames.join(' ، ')}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRepModalStudentIds([]);
                      setRepModalNames([]);
                      setRepModalCustomInput('');
                    }}
                    className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[11px] font-black transition-all flex items-center gap-1 cursor-pointer shrink-0"
                    title="عزل و حذف کامل نماینده فعلی و بازگرداندن کلاس به وضعیت بدون نماینده"
                  >
                    <UserX size={13} />
                    <span>عزل نماینده (بدون نماینده)</span>
                  </button>
                </div>
              )}

              {/* Search active students */}
              <div className="relative">
                <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text" 
                  placeholder="جستجوی طلبه با نام، کد ملی یا پایه تحصیلی..."
                  className="pr-10 pl-4 py-2 text-xs border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 w-full"
                  value={repSearchTerm}
                  onChange={(e) => setRepSearchTerm(e.target.value)}
                />
              </div>

              {/* Active Students List (Class Enrolled Only) */}
              <div className="flex-1 overflow-y-auto space-y-1.5 border border-slate-200 rounded-xl p-2 bg-slate-50/50 max-h-60">
                {(() => {
                  const activeRepProg = repModalTarget === 'card' ? repTargetProgram : (editingProgram || repTargetProgram);
                  const targetClassStudents = (repModalTarget === 'edit' || repModalTarget === 'card') && activeRepProg
                    ? getProgramStudents(activeRepProg.id).filter(s => s.isActive !== false)
                    : (newProgram.studentIds && newProgram.studentIds.length > 0
                        ? students.filter(s => s.isActive !== false && newProgram.studentIds!.includes(s.id))
                        : (newProgram.grade && normalizeGradeKey(newProgram.grade) !== 'عمومی / سایر'
                            ? students.filter(s => s.isActive !== false && normalizeGradeKey(s.grade) === normalizeGradeKey(newProgram.grade))
                            : students.filter(s => s.isActive !== false)
                          )
                      );

                  const filteredRepStudents = targetClassStudents.filter(s => {
                    if (!repSearchTerm.trim()) return true;
                    const term = repSearchTerm.toLowerCase();
                    return (
                      s.name.toLowerCase().includes(term) ||
                      (s.nationalId && s.nationalId.includes(term)) ||
                      (s.grade && s.grade.toLowerCase().includes(term))
                    );
                  });

                  return (
                    <>
                      <div className="text-[11px] font-bold text-slate-700 px-2 py-1 flex items-center justify-between border-b border-slate-200/80 mb-1">
                        <span>
                          {(repModalTarget === 'edit' || repModalTarget === 'card')
                            ? `طلاب ثبت‌نام شده در همین کلاس (${targetClassStudents.length} نفر):`
                            : `طلاب پایه مرتبط با کلاس (${targetClassStudents.length} نفر):`
                          }
                        </span>
                        <span className="text-[10px] text-indigo-600 font-normal">
                          (نماینده باید از میان طلاب کلاس انتخاب شود)
                        </span>
                      </div>

                      {filteredRepStudents.map(student => {
                        const isSelected = repModalStudentIds.includes(student.id);
                        return (
                          <label 
                            key={student.id}
                            className={cn(
                              "flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer select-none",
                              isSelected 
                                ? "bg-indigo-50 border-indigo-300 text-indigo-950 font-bold shadow-2xs" 
                                : "bg-white border-slate-200 hover:bg-slate-50 text-slate-700"
                            )}
                          >
                            <div className="flex items-center gap-2">
                              <input 
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleToggleRepStudent(student)}
                                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 accent-indigo-600"
                              />
                              <span className="text-xs">{formatStudentDisplayName(student, student.name)}</span>
                              {student.grade && (
                                <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200">
                                  {student.grade}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 font-mono">{student.nationalId || ''}</span>
                          </label>
                        );
                      })}

                      {filteredRepStudents.length === 0 && (
                        <div className="text-center py-6 px-4 text-xs text-slate-400 font-medium">
                          {(repModalTarget === 'edit' || repModalTarget === 'card')
                            ? 'هنوز طلبه‌ای در این کلاس ثبت‌نام نشده است. می‌توانید از گزینه «سایر» در پایین نام نماینده را دستی بنویسید یا ابتدا طلاب را به کلاس اضافه فرمایید.'
                            : 'طلبه‌ای با این مشخصات یافت نشد. می‌توانید از کادر زیر نام نماینده را دستی وارد کنید.'}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Custom Representative (سایر) */}
              <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200 space-y-2">
                <label className="block text-xs font-bold text-amber-900">
                  گزینه سایر (نوشتن دستی نام نماینده متفرقه خارج از طلاب مدرسه):
                </label>
                <div className="flex items-center gap-2">
                  <input 
                    type="text"
                    placeholder="نام و نام خانوادگی نماینده..."
                    className="flex-1 px-3 py-1.5 text-xs border border-amber-300 bg-white rounded-xl outline-none focus:ring-2 focus:ring-amber-500"
                    value={repModalCustomInput}
                    onChange={(e) => setRepModalCustomInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomRep();
                      }
                    }}
                  />
                  <button 
                    type="button"
                    onClick={handleAddCustomRep}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  >
                    افزودن سایر
                  </button>
                </div>
              </div>

              {/* Current Selection Tags */}
              <div>
                <div className="text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                  <span>نمایندگان انتخاب‌شده ({repModalNames.length} نفر):</span>
                  {repModalNames.length > 0 && (
                    <button 
                      type="button" 
                      onClick={() => {
                        setRepModalNames([]);
                        setRepModalStudentIds([]);
                      }}
                      className="text-[10px] text-rose-600 hover:underline"
                    >
                      پاک کردن همه
                    </button>
                  )}
                </div>
                {repModalNames.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-xl min-h-10 items-center">
                    {repModalNames.map((name, i) => (
                      <span key={i} className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-indigo-200 text-indigo-900 rounded-lg text-xs font-bold shadow-2xs">
                        <span>{name}</span>
                        <button 
                          type="button" 
                          onClick={() => handleRemoveRepName(name, true)}
                          className="text-slate-400 hover:text-rose-600 font-black text-xs"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">هیچ نماینده‌ای انتخاب نشده است.</p>
                )}
              </div>

              {/* Modal Actions */}
              <div className="flex items-center gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleSaveRepModal}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-100 transition-colors cursor-pointer"
                >
                  ذخیره و تأیید نمایندگان
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowRepModal(false);
                    setRepTargetProgram(null);
                  }}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Enroll Students Modal */}
      <AnimatePresence>
        {showEnrollModal && (() => {
          const targetEnrollProgram = programs.find(p => String(p.id) === String(selectedProgramId));
          return (
            <div className="fixed inset-0 bg-[#00000080] flex items-center justify-center z-50 p-4">
              <motion.div 
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                className="bg-white rounded-2xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl flex flex-col max-h-[88vh] space-y-4"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-xl font-black text-slate-900 flex items-center gap-2 flex-wrap">
                      <span>مدیریت طلاب کلاس</span>
                      {targetEnrollProgram?.title && (
                        <span className="text-sm font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-lg border border-indigo-200">
                          {targetEnrollProgram.title}
                        </span>
                      )}
                      {targetEnrollProgram?.grade && (
                        <span className="text-xs font-black text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                          {targetEnrollProgram.grade}
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 font-medium mt-1">
                      ابتدا طلاب پایه مرتبط با کلاس نمایش داده می‌شوند و از گزینه «افزودن از سایر پایه‌ها» می‌توانید طلاب دیگر پایه‌ها را نیز اضافه کنید.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowEnrollModal(false)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto pr-1">
                  <GradeAwareStudentPicker
                    students={filterStudents(students, true)}
                    programGrade={targetEnrollProgram?.grade}
                    selectedIds={selectedEnrollments}
                    onChangeSelectedIds={setSelectedEnrollments}
                    maxListHeightClass="max-h-[45vh]"
                    resetKey={enrollPickerResetKey}
                  />
                </div>

                <div className="flex items-center gap-3 pt-4 border-t border-slate-100">
                  <button 
                    type="button"
                    onClick={handleSaveEnrollments}
                    disabled={isSavingEnrollments}
                    className="flex-1 py-3 bg-indigo-600 text-white rounded-xl font-bold text-xs hover:bg-indigo-700 transition-colors shadow-md shadow-indigo-100 disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isSavingEnrollments ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>در حال ثبت...</span>
                      </>
                    ) : (
                      <span>ثبت و بروزرسانی لیست طلاب</span>
                    )}
                  </button>
                  <button 
                    type="button"
                    onClick={() => setShowEnrollModal(false)}
                    className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors"
                  >
                    انصراف
                  </button>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>
      {/* Safe Delete / Inactivation Confirmation Modal */}
      <AnimatePresence>
        {programToDelete && (
          <div className="fixed inset-0 bg-[#00000080] flex items-center justify-center z-50 p-4">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 text-right border border-amber-100"
              dir="rtl"
            >
              <div className="flex items-center gap-3 text-amber-600 border-b border-amber-100 pb-3">
                <div className="w-11 h-11 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <Archive size={22} className="text-amber-600" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">تأیید غیرفعال‌سازی کلاس آموزشی</h3>
                  <p className="text-xs text-slate-500 font-medium">انتقال به بخش کلاس‌های غیرفعال و خروج از آمار</p>
                </div>
              </div>

              <div className="bg-amber-50/70 p-4 rounded-2xl border border-amber-200 text-xs text-amber-950 space-y-2">
                <p className="font-bold text-slate-900 text-sm">
                  آیا از غیرفعال‌سازی کلاس <span className="text-amber-800 font-black">«{programToDelete.title}»</span> اطمینان دارید؟
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                  با غیرفعال کردن، این کلاس به انتهای لیست (کلاس‌های غیرفعال) منتقل می‌شود و آمار آن از محاسبات حضور و غیاب کلی و فردی طلاب خارج خواهد شد. شما هر زمان می‌توانید آن را دوباره فعال کرده یا به همراه تمام آمارش به طور کامل حذف نمایید.
                </p>
                <div className="text-[11px] text-slate-600 space-y-0.5 pt-2 border-t border-amber-200/60 font-medium">
                  <div>• استاد: <span className="font-bold text-slate-800">{programToDelete.teacher || 'تعیین‌نشده'}</span></div>
                  <div>• زمان: <span className="font-bold text-slate-800">{programToDelete.day || ''} {programToDelete.time || ''}</span></div>
                  <div>• تعداد طلاب عضو: <span className="font-bold text-slate-800">{getProgramStudents(programToDelete.id).length} نفر</span></div>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button 
                  type="button"
                  disabled={Boolean(programToDelete && deletingProgramIds.has(programToDelete.id))}
                  onClick={() => handleSoftDeleteProgram(programToDelete)}
                  className="flex-1 py-2.5 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white rounded-xl font-black text-xs transition-colors shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {programToDelete && deletingProgramIds.has(programToDelete.id) ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin inline" />
                      <span>در حال غیرفعال‌سازی...</span>
                    </>
                  ) : (
                    <span>بله، غیرفعال شود</span>
                  )}
                </button>
                <button 
                  type="button"
                  onClick={() => setProgramToDelete(null)}
                  className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Permanent Delete Confirmation Modal */}
      <AnimatePresence>
        {programToPermanentlyDelete && (
          <div className="fixed inset-0 bg-[#00000085] backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 text-right border border-rose-100"
              dir="rtl"
            >
              <div className="flex items-center gap-3 text-rose-600 border-b border-rose-100 pb-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center shrink-0">
                  <ShieldAlert size={24} className="text-rose-600" />
                </div>
                <div>
                  <h3 className="text-base font-black text-rose-950">هشدار قطعی: حذف دائمی و نابودی تمام آمار</h3>
                  <p className="text-xs text-rose-600 font-bold">این عملیات غیرقابل بازگشت است</p>
                </div>
              </div>

              <div className="bg-rose-50/80 p-4 rounded-2xl border border-rose-200 text-xs text-rose-950 space-y-2.5">
                <p className="font-bold text-slate-900 text-sm">
                  آیا از حذف دائمی کلاس <span className="text-rose-700 font-black">«{programToPermanentlyDelete.title}»</span> اطمینان کامل دارید؟
                </p>
                <div className="text-xs text-rose-800 leading-relaxed font-medium space-y-1 bg-white/70 p-3 rounded-xl border border-rose-200/60">
                  <div>⚠️ <b>این کلاس برای همیشه از سیستم و دیتابیس پاک خواهد شد.</b></div>
                  <div>⚠️ <b>تمامی سوابق و جلسات حضور و غیاب ثبت‌شده این کلاس به طور کامل نابود می‌شوند.</b></div>
                  <div>⚠️ <b>این اقدام به هیچ عنوان قابل بازگردانی نیست!</b></div>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button 
                  type="button"
                  disabled={Boolean(programToPermanentlyDelete && deletingProgramIds.has(programToPermanentlyDelete.id))}
                  onClick={() => handlePermanentDeleteProgram(programToPermanentlyDelete)}
                  className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white rounded-xl font-black text-xs transition-colors shadow-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {programToPermanentlyDelete && deletingProgramIds.has(programToPermanentlyDelete.id) ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin inline" />
                      <span>در حال حذف دائمی و نابودی آمار...</span>
                    </>
                  ) : (
                    <span>بله، حذف دائمی و نابودی تمام آمار</span>
                  )}
                </button>
                <button 
                  type="button"
                  onClick={() => setProgramToPermanentlyDelete(null)}
                  className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 rounded-xl font-bold text-xs transition-colors cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* MODAL: TEACHER STUDENT EVALUATION FORMS GENERATOR (ارزیابی از اساتید)        */}
      {/* ========================================================================= */}
      <AnimatePresence>
        {showTeacherEvalModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Header */}
              <div className="p-5 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white flex items-center justify-between border-b border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center font-bold">
                    <GraduationCap size={22} />
                  </div>
                  <div>
                    <h3 className="font-black text-base text-slate-100 flex items-center gap-2">
                      <span>تولید فرم‌های ارزیابی اختصاصی اساتید از طلاب</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        برگه A5 / Word
                      </span>
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5">
                      تولید برگه اختصاصی برای هر یک از طلاب کلاس جهت ارزیابی توسط استاد در فرمت A5
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowTeacherEvalModal(false)}
                  className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                
                {/* 1. Select Program & Teacher */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                  <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <BookOpen size={16} className="text-indigo-600" />
                    <span>۱. انتخاب درس و استاد ارزیاب:</span>
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">انتخاب کلاس / درس مدرسه:</label>
                      <select
                        value={evalSelectedProgramId}
                        onChange={(e) => setEvalSelectedProgramId(e.target.value)}
                        className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                      >
                        {programs.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.title} - استاد: {p.teacher || 'تعیین‌نشده'} ({p.grade || 'کل پایه‌ها'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">{"عنوان/عبارت احترامیه استاد (مانند: محضر مبارک {{استاد}}):"}</label>
                      <input
                        type="text"
                        value={evalHonorificPattern}
                        onChange={(e) => setEvalHonorificPattern(e.target.value)}
                        placeholder="محضر مبارک {{استاد}}"
                        className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">عنوان دوره/ارزیابی (سربرگ برگه):</label>
                      <input
                        type="text"
                        value={evalPeriodTitle}
                        onChange={(e) => setEvalPeriodTitle(e.target.value)}
                        placeholder="ارزیابی و نظرخواهی از اساتید محترم - نیمسال تحصیلی"
                        className="w-full p-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="flex items-center justify-between bg-indigo-50/70 p-3 rounded-xl border border-indigo-100 text-xs">
                      <div>
                        <span className="text-indigo-950 font-black block">مشخصات کلاس انتخاب‌شده:</span>
                        <span className="text-[11px] text-indigo-800">
                          تعداد طلاب: <strong className="font-extrabold text-indigo-950">{targetEvalStudents.length} نفر</strong> (تولید {targetEvalStudents.length} برگه A5)
                        </span>
                      </div>
                      <Users size={20} className="text-indigo-600" />
                    </div>
                  </div>
                </div>

                {/* 2. Configure Evaluation Sections */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <Sparkles size={16} className="text-amber-500" />
                      <span>۲. تنظیم و مدیریت بخش‌های ارزیابی (ویرایش، پاک‌کردن و افزودن):</span>
                    </h4>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEvalSections(DEFAULT_EVAL_SECTIONS)}
                        className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline cursor-pointer"
                        title="بازنشانی بخش‌ها به حالت اولیه"
                      >
                        بازنشانی بخش‌ها
                      </button>
                      <span className="text-slate-300">|</span>
                      <button
                        type="button"
                        onClick={() => setEvalSections([])}
                        className="text-[11px] font-bold text-rose-600 hover:text-rose-800 hover:underline cursor-pointer"
                        title="حذف تمامی بخش‌ها"
                      >
                        حذف همه
                      </button>
                      <span className="text-[10px] font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                        {evalSections.length} بخش
                      </span>
                    </div>
                  </div>

                  {/* List of active evaluation sections */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {evalSections.map((sec, idx) => (
                      <div
                        key={sec.id}
                        className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs flex flex-col justify-between gap-2"
                      >
                        {editingSecId === sec.id ? (
                          /* Inline Edit Mode */
                          <div className="space-y-2 w-full">
                            <input
                              type="text"
                              value={editingSecTitle}
                              onChange={(e) => setEditingSecTitle(e.target.value)}
                              placeholder="عنوان جدید..."
                              className="w-full p-1.5 text-xs font-bold text-slate-900 bg-white border border-indigo-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder:text-slate-400"
                            />
                            <input
                              type="text"
                              value={editingSecDesc}
                              onChange={(e) => setEditingSecDesc(e.target.value)}
                              placeholder="توضیح کوتاه..."
                              className="w-full p-1.5 text-[11px] font-bold text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 placeholder:text-slate-400"
                            />
                            <div className="flex items-center justify-end gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  if (!editingSecTitle.trim()) return;
                                  setEvalSections(evalSections.map(s => s.id === sec.id ? { ...s, title: editingSecTitle.trim(), desc: editingSecDesc.trim() } : s));
                                  setEditingSecId(null);
                                }}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Check size={12} />
                                <span>ذخیره</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSecId(null)}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[11px] font-bold cursor-pointer"
                              >
                                انصراف
                              </button>
                            </div>
                          </div>
                        ) : (
                          /* Normal View Mode */
                          <div className="flex items-start justify-between gap-2 w-full">
                            <div className="flex items-start gap-2.5 flex-1 min-w-0">
                              <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-700 font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                                {idx + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <h5 className="font-extrabold text-xs text-slate-800 truncate">{sec.title}</h5>
                                {sec.desc && <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">{sec.desc}</p>}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSecId(sec.id);
                                  setEditingSecTitle(sec.title);
                                  setEditingSecDesc(sec.desc || '');
                                }}
                                className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer"
                                title="ویرایش این بخش"
                              >
                                <Edit3 size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEvalSections(evalSections.filter(s => s.id !== sec.id))}
                                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                                title="حذف این بخش ارزیابی"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                    {evalSections.length === 0 && (
                      <div className="col-span-full p-4 bg-amber-50/60 border border-dashed border-amber-200 text-amber-800 rounded-xl text-center text-xs italic font-medium">
                        هیچ بخشی برای فرم ارزیابی تعریف نشده است. می‌توانید از کادر زیر بخش جدید اضافه کنید یا روی «بازنشانی بخش‌ها» بزنید.
                      </div>
                    )}
                  </div>

                  {/* Add New Custom Evaluation Section */}
                  <div className="pt-2 border-t border-slate-200/80">
                    <div className="text-[11px] font-bold text-slate-700 mb-1.5">افزودن بخش جدید به ارزیابی:</div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        placeholder="عنوان بخش جدید (مثلاً: مهارت پژوهشی، پیش مطالعه...)"
                        value={newSectionTitleInput}
                        onChange={(e) => setNewSectionTitleInput(e.target.value)}
                        className="flex-1 p-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                      />
                      <input
                        type="text"
                        placeholder="توضیح کوتاه بخش (اختیاری)..."
                        value={newSectionDescInput}
                        onChange={(e) => setNewSectionDescInput(e.target.value)}
                        className="flex-1 p-2 bg-white border border-slate-300 rounded-xl text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newSectionTitleInput.trim()) return;
                          setEvalSections([
                            ...evalSections,
                            {
                              id: `sec_${Date.now()}`,
                              title: newSectionTitleInput.trim(),
                              desc: newSectionDescInput.trim()
                            }
                          ]);
                          setNewSectionTitleInput('');
                          setNewSectionDescInput('');
                        }}
                        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus size={14} />
                        <span>افزودن بخش</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* 3. A5 Live Preview Box */}
                <div className="bg-slate-900 text-slate-100 p-5 rounded-2xl border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <Eye size={18} className="text-amber-400" />
                      <h4 className="font-extrabold text-xs text-white">پیش‌نمایش زنده چیدمان برگه A5 برای هر طلبه:</h4>
                    </div>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {targetEvalStudents.length} برگه A5 تولید می‌شود
                    </span>
                  </div>

                  {/* Preview Container */}
                  <div className="bg-white text-slate-900 p-4 rounded-2xl shadow-inner border border-slate-300 max-w-lg mx-auto text-xs space-y-3" dir="rtl">
                    <div className="text-center pb-2 border-b border-slate-200">
                      <div className="font-black text-sm text-slate-900">بسمه‌تعالی - فرم ارزیابی تربیتی و علمی طلبه</div>
                      <div className="text-[10px] text-slate-500">{evalPeriodTitle}</div>
                    </div>

                    <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 text-[11px] flex items-center gap-2.5">
                      <StudentAvatar
                        photoUrl={targetEvalStudents[0]?.photoUrl || (targetEvalStudents[0] as any)?.photo || (targetEvalStudents[0] as any)?.image || (targetEvalStudents[0] as any)?.avatar}
                        name={targetEvalStudents[0]?.name || 'علی حسینی'}
                        className="w-11 h-14 rounded-lg border border-slate-300 bg-indigo-100 text-indigo-900 font-black text-sm"
                        fallback={(targetEvalStudents[0]?.name || 'ع').charAt(0)}
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="font-black text-indigo-900">
                          {evalHonorificPattern.replace('{{استاد}}', targetEvalProgram?.teacher || 'استاد غلامی')}
                        </div>
                        <div className="flex items-center justify-between gap-2 text-slate-700">
                          <span>نام طلبه: <strong>{targetEvalStudents[0]?.name || 'علی حسینی'}</strong></span>
                          <span>درس: <strong>{targetEvalProgram?.title || 'رسائل'}</strong></span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-slate-500 text-[10px]">
                          <span>پایه: {targetEvalStudents[0]?.grade || targetEvalProgram?.grade || '۷'}</span>
                          <span>زمان: {targetEvalProgram?.time || '۰۸:۰۰ الی ۰۹:۰۰'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Preview Table */}
                    <div className="border border-slate-300 rounded-xl overflow-hidden text-[10px]">
                      <div className="bg-slate-100 font-bold p-1.5 grid grid-cols-12 text-center border-b border-slate-300">
                        <span className="col-span-1">#</span>
                        <span className="col-span-4">بخش ارزیابی</span>
                        <span className="col-span-4">درجه (عالی/خوب/متوسط/نیازمند)</span>
                        <span className="col-span-3">توضیحات</span>
                      </div>
                      {evalSections.slice(0, 3).map((sec, i) => (
                        <div key={sec.id} className="p-1.5 grid grid-cols-12 text-center border-b last:border-0 border-slate-200">
                          <span className="col-span-1 font-bold">{i + 1}</span>
                          <span className="col-span-4 text-right font-bold truncate">{sec.title}</span>
                          <span className="col-span-4 text-slate-400">[ ] عالی [ ] خوب [ ] متوسط</span>
                          <span className="col-span-3 text-slate-300">..................</span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 text-[11px] font-black text-slate-900">
                      توصیه استاد محترم:
                    </div>
                  </div>
                </div>

              </div>

              {/* Modal Footer Actions */}
              <div className="p-5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-500 font-medium">
                  {targetEvalStudents.length > 0 ? (
                    <span className="text-emerald-700 font-bold">✓ آماده تولید {targetEvalStudents.length} برگه A5 برای طلاب این کلاس</span>
                  ) : (
                    <span className="text-rose-600 font-bold">هیچ طلبه‌ای برای این کلاس یافت نشد</span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowTeacherEvalModal(false)}
                    className="px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-2xl text-xs cursor-pointer transition-all"
                  >
                    انصراف
                  </button>

                  <button
                    type="button"
                    onClick={handleExportWordEvaluationForms}
                    disabled={targetEvalStudents.length === 0}
                    className="px-4 py-2.5 bg-sky-700 hover:bg-sky-800 text-white font-extrabold rounded-2xl text-xs flex items-center gap-1.5 cursor-pointer shadow-sm transition-all disabled:opacity-50"
                  >
                    <FileText size={16} />
                    <span>دانلود فایل Word (.doc)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleExportPdfEvaluationForms}
                    disabled={targetEvalStudents.length === 0 || isGeneratingPdf}
                    className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold rounded-2xl text-xs flex items-center gap-1.5 cursor-pointer shadow-sm transition-all disabled:opacity-50"
                  >
                    {isGeneratingPdf ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        <span>در حال ساخت PDF...</span>
                      </>
                    ) : (
                      <>
                        <Download size={16} />
                        <span>دانلود فایل PDF (عمودی)</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowTeacherEvalModal(false);
                      setTimeout(() => window.print(), 250);
                    }}
                    disabled={targetEvalStudents.length === 0}
                    className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl text-xs flex items-center gap-1.5 cursor-pointer shadow-md shadow-indigo-600/20 transition-all disabled:opacity-50"
                  >
                    <Printer size={16} />
                    <span>چاپ مستقیم (پرینت عمودی 1 صفحه)</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ========================================================================= */}
      {/* HIDDEN PRINT AREA FOR SINGLE-PAGE PORTRAIT TEACHER EVALUATION             */}
      {/* ========================================================================= */}
      <div id="teacher-eval-a5-print-area" className="hidden print:block font-vazir text-slate-900" dir="rtl">
        <style>{`
          @media print {
            @page {
              size: portrait;
              margin: 6mm;
            }
            body {
              background: #ffffff !important;
              color: #000000 !important;
            }
            .eval-single-page {
              width: 100% !important;
              max-width: 100% !important;
              height: 270mm !important;
              max-height: 270mm !important;
              box-sizing: border-box !important;
              page-break-after: always !important;
              break-after: page !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
              overflow: hidden !important;
              padding: 6mm !important;
              margin: 0 auto !important;
              display: flex !important;
              flex-direction: column !important;
              justify-content: space-between !important;
              border: 2px solid #0f172a !important;
              border-radius: 12px !important;
            }
          }
        `}</style>

        {targetEvalProgram && targetEvalStudents.map((student, idx) => {
          const teacherName = targetEvalProgram.teacher || 'استاد محترم';
          const honorificText = evalHonorificPattern.replace('{{استاد}}', teacherName);
          const studentPhoto = student.photoUrl || (student as any).photo || (student as any).image || (student as any).avatar;

          return (
            <div
              key={student.id || idx}
              className="eval-single-page w-full h-[270mm] max-h-[270mm] p-5 bg-white text-slate-900 mx-auto box-border flex flex-col justify-between border-2 border-slate-900 rounded-2xl overflow-hidden mb-6"
              style={{ pageBreakAfter: 'always', breakAfter: 'page', pageBreakInside: 'avoid', breakInside: 'avoid' }}
            >
              <div className="space-y-3 flex-1 flex flex-col justify-between">
                {/* Header */}
                <div className="text-center border-b-2 border-slate-900 pb-2 space-y-0.5">
                  <div className="font-black text-base text-slate-950">بسمه‌تعالی</div>
                  <div className="font-black text-sm text-slate-900">حوزه علمیه - فرم ارزیابی تربیتی و علمی طلبه</div>
                  <div className="text-xs text-slate-700 font-bold">{evalPeriodTitle}</div>
                </div>

                {/* Info Card with Student Photo */}
                <div className="bg-slate-50 border-2 border-slate-800 p-2.5 rounded-xl flex items-center gap-3">
                  <StudentAvatar
                    photoUrl={studentPhoto}
                    name={formatStudentDisplayName(student, student.name)}
                    eager
                    className="w-14 h-16 rounded-lg border border-slate-400 bg-indigo-100 text-indigo-900 font-black text-lg"
                    fallback={formatStudentDisplayName(student, student.name) ? formatStudentDisplayName(student, student.name).charAt(0) : '؟'}
                  />

                  <div className="flex-1 text-xs space-y-1">
                    <div className="font-black text-indigo-950 text-sm border-b border-slate-300 pb-1">
                      {honorificText}
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-slate-900 text-[11px]">
                      <div>نام خانوادگی و نام طلبه: <strong className="text-xs font-black">{formatStudentDisplayName(student, student.name)}</strong></div>
                      <div>نام درس: <strong className="font-extrabold">{targetEvalProgram.title || '-'}</strong></div>
                      <div>پایه تحصیلی: <strong className="font-extrabold">{student.grade || targetEvalProgram.grade || '-'}</strong> &nbsp;(کد: {student.studentCode || student.nationalId || '-'})</div>
                      <div>زمان و مکان: <strong className="font-extrabold">{targetEvalProgram.time || '-'}</strong> &nbsp;(مَدرَس {getProgramRoomsSummary(targetEvalProgram) || '-'})</div>
                    </div>
                  </div>
                </div>

                {/* Section Notice */}
                <div className="text-[11px] font-extrabold text-slate-800 pt-0.5">
                  استاد گرامی؛ لطفاً سطح عملکرد و ارزیابی خود را در هر یک از بخش‌های زیر با علامت‌گذاری مشخص فرمایید:
                </div>

                {/* Evaluation Criteria Table */}
                <table className="w-full border-collapse border-2 border-slate-900 text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-950 font-black">
                      <th className="border border-slate-800 p-1.5 w-[7%] text-center">ردیف</th>
                      <th className="border border-slate-800 p-1.5 w-[35%] text-right">بخش ارزیابی</th>
                      <th className="border border-slate-800 p-1.5 w-[33%] text-center">درجه عملکرد</th>
                      <th className="border border-slate-800 p-1.5 w-[25%] text-center">توضیحات و ملاحظات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {evalSections.map((sec, sIdx) => (
                      <tr key={sec.id || sIdx} className="border-b border-slate-800">
                        <td className="border border-slate-800 p-1.5 text-center font-bold">{sIdx + 1}</td>
                        <td className="border border-slate-800 p-1.5 text-right">
                          <div className="font-black text-slate-900">{sec.title}</div>
                          {sec.desc && <div className="text-[9.5px] text-slate-600 font-normal">{sec.desc}</div>}
                        </td>
                        <td className="border border-slate-800 p-1.5 text-center font-bold text-[10.5px] leading-relaxed">
                          <div>[ &nbsp; ] عالی &nbsp;&nbsp;&nbsp; [ &nbsp; ] خوب</div>
                          <div className="mt-0.5">[ &nbsp; ] متوسط &nbsp;&nbsp;&nbsp; [ &nbsp; ] نیازمند تلاش</div>
                        </td>
                        <td className="border border-slate-800 p-1.5"></td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Teacher Recommendation Line without box, signature, or date */}
                <div className="pt-3 text-xs font-black text-slate-900">
                  توصیه استاد محترم:
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
