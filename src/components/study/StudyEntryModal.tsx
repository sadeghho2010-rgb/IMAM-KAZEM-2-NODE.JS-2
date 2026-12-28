import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Clock, ChevronDown, CheckCircle2, Info, BookOpen, MessageSquare, Calculator, FileSpreadsheet, Upload, Filter, AlertTriangle, ShieldAlert, CheckSquare, Square, Search, Users, UserCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ShamsiDatePicker } from '../ShamsiDatePicker';
import * as XLSX from 'xlsx';
import { Student, StudyPeriod, PeriodicStudyLog, WorkflowItem } from '../../types';
import { localDb } from '../../lib/localDb';
import { cn, formatStudentDisplayName, compareStudentsByLastName, resolveStudentDisplayNameFromList } from '../../lib/utils';
import { STANDARD_SYSTEM_GRADES, parseShamsiDateTime } from './studyUtils';

const ALL_SYSTEM_GRADES = STANDARD_SYSTEM_GRADES;

interface StudyEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingPeriod: StudyPeriod | null;
  students: Student[];
  allLogs: PeriodicStudyLog[];
  currentMentorId?: string;
  onSaveSuccess: (toastMessage?: string) => void;
}

export default function StudyEntryModal({
  isOpen,
  onClose,
  editingPeriod,
  students,
  allLogs,
  currentMentorId = '',
  onSaveSuccess
}: StudyEntryModalProps) {
  const [periodTitle, setPeriodTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');
  const [autoOpenDate, setAutoOpenDate] = useState('');
  const [autoOpenTime, setAutoOpenTime] = useState('');
  const [autoCloseDate, setAutoCloseDate] = useState('');
  const [autoCloseTime, setAutoCloseTime] = useState('');
  const [isClosed, setIsClosed] = useState(false);
  const [mandatoryHours, setMandatoryHours] = useState<number>(1200); // کل موظفی به دقیقه
  const [mandatoryCoreMinutes, setMandatoryCoreMinutes] = useState<number>(900); // حداقل موظفی دروس اصلی به دقیقه
  const [isSavingPeriod, setIsSavingPeriod] = useState(false);
  const savingLockRef = useRef(false);

  // Target grades for the period (default: all grades 7..11)
  const [targetGrades, setTargetGrades] = useState<string[]>(ALL_SYSTEM_GRADES);

  // Auto warning rule
  const [warningRule, setWarningRule] = useState<'none' | 'below_mandatory' | 'below_mandatory_and_avg'>('none');
  
  // Store study and discussion minutes per studentId
  const [entryStudyValues, setEntryStudyValues] = useState<Record<string, string>>({});
  const [entryDiscussionValues, setEntryDiscussionValues] = useState<Record<string, string>>({});
  const [excelImportResult, setExcelImportResult] = useState<{ matchedCount: number; totalRows: number } | null>(null);
  
  // All active students fetched from DB for matching
  const [allActiveStudents, setAllActiveStudents] = useState<Student[]>(students);

  // Excel Preview Modal States
  const [excelRows, setExcelRows] = useState<any[][] | null>(null);
  const [showExcelPreviewModal, setShowExcelPreviewModal] = useState(false);
  const [selectedNameCol, setSelectedNameCol] = useState<number>(0);
  const [selectedPhoneCol, setSelectedPhoneCol] = useState<number>(1);
  const [selectedGradeCol, setSelectedGradeCol] = useState<number>(2);
  const [selectedStudyCol, setSelectedStudyCol] = useState<number>(3);
  const [selectedDiscCol, setSelectedDiscCol] = useState<number>(4);
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<string>('all');
  const [manualGradeFilter, setManualGradeFilter] = useState<string>('all');
  const [manualSearchQuery, setManualSearchQuery] = useState<string>('');
  const [maxColsCount, setMaxColsCount] = useState<number>(6);
  const [manualStudentOverrides, setManualStudentOverrides] = useState<Record<number, string>>({}); // rowIndex -> studentId

  const studyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const discussionInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const lastInitializedPeriodKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      lastInitializedPeriodKeyRef.current = null;
      return;
    }

    const currentKey = editingPeriod ? `edit_${editingPeriod.id}` : 'new_period';
    if (lastInitializedPeriodKeyRef.current === currentKey) {
      // Already initialized for this period session. Do not wipe user's live keystrokes on background sync!
      return;
    }
    lastInitializedPeriodKeyRef.current = currentKey;

    setExcelImportResult(null);
    setShowExcelPreviewModal(false);
    setExcelRows(null);
    setManualStudentOverrides({});
    setSelectedGradeFilter('all');
    setManualGradeFilter('all');
    setManualSearchQuery('');

    // Fetch all active students from localDb to ensure no active student is missed regardless of UI filters
    localDb.getDocs<Student>('students').then(list => {
      const active = list.filter(s => s.isActive !== false);
      const mergedMap = new Map<string, Student>();
      students.forEach(s => mergedMap.set(s.id, s));
      active.forEach(s => mergedMap.set(s.id, s));
      setAllActiveStudents(Array.from(mergedMap.values()));
    }).catch(err => {
      console.error("Error fetching all active students:", err);
      setAllActiveStudents(students);
    });

    if (editingPeriod) {
      setPeriodTitle(editingPeriod.title || '');
      setStartDate(editingPeriod.startDate || '');
      setEndDate(editingPeriod.endDate || '');
      setDeadlineDate(editingPeriod.deadlineDate || '');
      setAutoOpenDate(editingPeriod.autoOpenDate || '');
      setAutoOpenTime(editingPeriod.autoOpenTime || '');
      setAutoCloseDate(editingPeriod.autoCloseDate || editingPeriod.deadlineDate || '');
      setAutoCloseTime(editingPeriod.autoCloseTime || '');
      setIsClosed(editingPeriod.isClosed || false);
      const totMins = editingPeriod.mandatoryMinutes ? editingPeriod.mandatoryMinutes : Math.round((editingPeriod.mandatoryHours || 0) * 60);
      setMandatoryHours(totMins);
      setMandatoryCoreMinutes(editingPeriod.mandatoryCoreMinutes ?? Math.round(totMins * 0.75));
      setTargetGrades(editingPeriod.targetGrades && editingPeriod.targetGrades.length > 0 ? editingPeriod.targetGrades : ALL_SYSTEM_GRADES);
      setWarningRule(editingPeriod.warningRule || 'none');

      const pLogs = allLogs.filter(l => l.periodId === editingPeriod.id);
      const studyMap: Record<string, string> = {};
      const discMap: Record<string, string> = {};

      pLogs.forEach(l => {
        const sMin = l.studyHours !== undefined ? Math.round(l.studyHours * 60) : Math.round((l.hours || 0) * 60);
        const dMin = l.discussionHours !== undefined ? Math.round(l.discussionHours * 60) : 0;
        if (sMin > 0) studyMap[l.studentId] = sMin.toString();
        if (dMin > 0) discMap[l.studentId] = dMin.toString();
      });

      setEntryStudyValues(studyMap);
      setEntryDiscussionValues(discMap);
    } else {
      setPeriodTitle('');
      setStartDate('');
      setEndDate('');
      setDeadlineDate('');
      setAutoOpenDate('');
      setAutoOpenTime('');
      setAutoCloseDate('');
      setAutoCloseTime('');
      setIsClosed(false);
      setMandatoryHours(1200);
      setMandatoryCoreMinutes(900);
      setTargetGrades(ALL_SYSTEM_GRADES);
      setWarningRule('none');
      setEntryStudyValues({});
      setEntryDiscussionValues({});
    }
  }, [isOpen, editingPeriod?.id]);

  const normalizePhone = (val: any): string => {
    if (val === null || val === undefined) return '';
    let str = String(val).trim()
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString())
      .replace(/[٠-٩]/g, d => '٠١٢٣۴٥٦٧۸٩'.indexOf(d).toString())
      .replace(/\D/g, '');

    if (str.startsWith('98') && str.length === 12) {
      str = '0' + str.slice(2);
    } else if (str.length === 10 && str.startsWith('9')) {
      str = '0' + str;
    }
    return str;
  };

  const normalizePersian = (val: any): string => {
    if (val === null || val === undefined) return '';
    return String(val)
      .trim()
      .replace(/[يى]/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/[آأإ]/g, 'ا')
      .replace(/[\u200c\u200b]/g, ' ')
      .replace(/\s+/g, ' ')
      .toLowerCase();
  };

  const getPhoneLast9 = (val: any): string => {
    const norm = normalizePhone(val);
    if (norm.length >= 9) {
      return norm.slice(-9);
    }
    return norm;
  };

  const isNameMatch = (excelName: string, studentName: string): boolean => {
    const normExcel = normalizePersian(excelName);
    const normStudent = normalizePersian(studentName);

    if (!normExcel || !normStudent) return false;

    // Exact match
    if (normExcel === normStudent) return true;

    // Substring match
    if (normExcel.includes(normStudent) || normStudent.includes(normExcel)) {
      return true;
    }

    // Token set overlap
    const filterStop = (t: string) => t.length > 1 && !['سید', 'میر', 'شیخ', 'حجت', 'الاسلام'].includes(t);
    const excelTokens = normExcel.split(' ').filter(filterStop);
    const studentTokens = normStudent.split(' ').filter(filterStop);

    if (excelTokens.length === 0 || studentTokens.length === 0) return false;

    let matches = 0;
    studentTokens.forEach(st => {
      if (excelTokens.some(et => et === st || et.includes(st) || st.includes(et))) {
        matches++;
      }
    });

    if (studentTokens.length >= 2 && matches >= 2) return true;
    if (studentTokens.length === 1 && matches === 1 && normExcel.length < 25) return true;

    return false;
  };

  const availableGradesList = useMemo(() => {
    const setG = new Set<string>();

    allActiveStudents.forEach(s => {
      if (s.grade && s.grade.trim()) {
        setG.add(s.grade.trim());
      }
    });

    if (excelRows) {
      excelRows.forEach((row, rIdx) => {
        if (!row || !Array.isArray(row) || rIdx < 1) return;
        const cell = row[selectedGradeCol];
        if (cell !== null && cell !== undefined) {
          const str = String(cell).trim();
          const norm = normalizePersian(str);
          if (str.length > 0 && str.length < 20 && !norm.includes('نام') && !norm.includes('تلفن') && !norm.includes('ساعت')) {
            setG.add(str);
          }
        }
      });
    }

    return Array.from(setG).sort((a, b) => String(a || '').localeCompare(String(b || ''), 'fa'));
  }, [allActiveStudents, excelRows, selectedGradeCol]);

  const isGradeMatchFilter = (excelGradeVal: any, studentGradeVal: string, filter: string): boolean => {
    if (!filter || filter === 'all') return true;

    const normFilter = normalizePersian(filter).replace(/پایه\s*/g, '').trim();
    if (!normFilter) return true;

    const normExcel = normalizePersian(excelGradeVal).replace(/پایه\s*/g, '').trim();
    const normStudent = normalizePersian(studentGradeVal).replace(/پایه\s*/g, '').trim();

    if (normExcel && (normExcel === normFilter || normExcel.includes(normFilter) || normFilter.includes(normExcel))) {
      return true;
    }
    if (normStudent && (normStudent === normFilter || normStudent.includes(normFilter) || normFilter.includes(normStudent))) {
      return true;
    }

    return false;
  };

  const parseHoursOrMinutes = (val: any): number => {
    if (val === null || val === undefined || val === '') return 0;
    let str = String(val).trim()
      .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d).toString())
      .replace(/[٠-٩]/g, d => '٠١٢٣۴٥٦٧۸٩'.indexOf(d).toString());

    const num = parseFloat(str);
    if (isNaN(num) || num <= 0) return 0;

    // If <= 40 (e.g. 1.5 hours, 20 hours, 40 hours), convert hours to minutes (* 60)
    // If > 40 (e.g. 90 minutes, 120 minutes), treat directly as minutes
    if (num <= 40) {
      return Math.round(num * 60);
    }
    return Math.round(num);
  };

  const autoDetectColumns = (rows: any[][]) => {
    let nameCol = -1;
    let phoneCol = -1;
    let gradeCol = -1;
    let studyCol = -1;
    let discCol = -1;
    let totalCol = -1;
    let maxCols = 0;

    rows.forEach((row, rIdx) => {
      if (!row || !Array.isArray(row)) return;
      if (row.length > maxCols) maxCols = row.length;

      if (rIdx < 12) {
        row.forEach((cell, cIdx) => {
          if (cell === null || cell === undefined) return;
          const txt = normalizePersian(cell);

          // Name column
          if (nameCol === -1 && (txt.includes('نام') || txt.includes('طالب') || txt.includes('دانشجو') || txt.includes('فامیلی') || txt.includes('نام و خانوادگی'))) {
            if (!txt.includes('پدر') && !txt.includes('استاد') && !txt.includes('مدرسه')) {
              nameCol = cIdx;
            }
          }

          // Phone column
          if (phoneCol === -1 && (txt.includes('موبایل') || txt.includes('همراه') || txt.includes('تلفن') || txt.includes('تماس') || txt.includes('phone') || txt.includes('mobile'))) {
            phoneCol = cIdx;
          }

          // Grade column
          if (gradeCol === -1 && (txt.includes('پایه') || txt.includes('کلاس') || txt.includes('پايه') || txt.includes('grade'))) {
            gradeCol = cIdx;
          }

          // Total column
          if (totalCol === -1 && (txt.includes('مجموع') || txt.includes('جمع') || txt.includes('کل') || txt.includes('total'))) {
            totalCol = cIdx;
          }

          // Discussion column (must not contain total/sum)
          if (discCol === -1 && (txt.includes('مباحثه') || txt.includes('مباحثات') || txt.includes('discussion')) && !txt.includes('مجموع') && !txt.includes('جمع') && !txt.includes('کل')) {
            discCol = cIdx;
          }

          // Study column (must not contain total/sum)
          if (studyCol === -1 && (txt.includes('مطالعه') || txt.includes('مطالعات') || txt.includes('درس') || txt.includes('study')) && !txt.includes('مجموع') && !txt.includes('جمع') && !txt.includes('کل')) {
            studyCol = cIdx;
          }
        });
      }
    });

    if (nameCol === -1) nameCol = 0; // Default Column A
    if (phoneCol === -1) phoneCol = 1; // Default Column B
    if (gradeCol === -1) gradeCol = 2; // Default Column C

    if (studyCol === -1 || discCol === -1) {
      if (totalCol === phoneCol + 2) {
        if (studyCol === -1) studyCol = phoneCol + 3;
        if (discCol === -1) discCol = phoneCol + 4;
      } else {
        if (studyCol === -1) studyCol = phoneCol + 2;
        if (discCol === -1) discCol = phoneCol + 3;
      }
    }

    return {
      nameCol,
      phoneCol,
      gradeCol,
      studyCol,
      discCol,
      maxCols: Math.max(maxCols, 8)
    };
  };

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        if (!buffer) return;

        const wb = XLSX.read(buffer, { type: 'array' });
        if (!wb.SheetNames || wb.SheetNames.length === 0) {
          alert('فایل اکسل خالی یا نامعتبر است.');
          return;
        }

        // Combine all sheets in workbook
        let allCombinedRows: any[][] = [];
        wb.SheetNames.forEach(sheetName => {
          const worksheet = wb.Sheets[sheetName];
          if (worksheet) {
            const sheetRows = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1 });
            if (sheetRows && sheetRows.length > 0) {
              allCombinedRows = allCombinedRows.concat(sheetRows);
            }
          }
        });

        if (!allCombinedRows || allCombinedRows.length === 0) {
          alert('هیچ داده‌ای در فایل اکسل یافت نشد.');
          return;
        }

        const { nameCol, phoneCol, gradeCol, studyCol, discCol, maxCols } = autoDetectColumns(allCombinedRows);

        setExcelRows(allCombinedRows);
        setSelectedNameCol(nameCol);
        setSelectedPhoneCol(phoneCol);
        setSelectedGradeCol(gradeCol);
        setSelectedStudyCol(studyCol);
        setSelectedDiscCol(discCol);
        setMaxColsCount(maxCols);
        setManualStudentOverrides({});
        setSelectedGradeFilter('all');
        setShowExcelPreviewModal(true);
      } catch (err) {
        console.error("Excel import error:", err);
        alert("خطا در پردازش فایل اکسل.");
      } finally {
        e.target.value = '';
      }
    };

    reader.readAsArrayBuffer(file);
  };

  const getMatchedAndUnmatchedRows = () => {
    if (!excelRows) return { matchedList: [], unmatchedRows: [] };

    const matchedList: {
      studentId: string;
      studentName: string;
      grade: string;
      phone: string;
      studyMin: number;
      discMin: number;
      totalMin: number;
      rowIndex: number;
      matchMethod: 'تلفن' | 'نام' | 'دستی' | 'کد ملی';
    }[] = [];

    const unmatchedRows: {
      rowIndex: number;
      rowText: string;
      phoneCandidate: string;
      studyMin: number;
      discMin: number;
      totalMin: number;
    }[] = [];

    const matchedStudentIds = new Set<string>();

    excelRows.forEach((row, rIdx) => {
      if (!row || !Array.isArray(row) || row.length === 0) return;

      const nameCell = row[selectedNameCol];
      const phoneCell = row[selectedPhoneCol];
      const gradeCell = row[selectedGradeCol];
      const studyCell = row[selectedStudyCol];
      const discCell = row[selectedDiscCol];

      const studyMin = parseHoursOrMinutes(studyCell);
      const discMin = parseHoursOrMinutes(discCell);
      const totalMin = studyMin + discMin;

      // Skip row if completely empty or header-like with 0 values
      if (studyMin === 0 && discMin === 0 && rIdx < 5) {
        return;
      }

      let matchedStudent: Student | null = null;
      let matchMethod: 'تلفن' | 'نام' | 'دستی' | 'کد ملی' = 'تلفن';

      // 0. Check Manual Override
      if (manualStudentOverrides[rIdx]) {
        matchedStudent = allActiveStudents.find(s => s.id === manualStudentOverrides[rIdx]) || null;
        if (matchedStudent) matchMethod = 'دستی';
      }

      // 1. Phone Match
      if (!matchedStudent) {
        const phoneStr = normalizePhone(phoneCell);
        const rowLast9 = getPhoneLast9(phoneStr);
        if (rowLast9 && rowLast9.length >= 7) {
          matchedStudent = allActiveStudents.find(s => {
            const sp = getPhoneLast9(s.phoneNumber || (s as any).phone || (s as any).mobile || '');
            return sp && sp === rowLast9;
          }) || null;
          if (matchedStudent) matchMethod = 'تلفن';
        }
      }

      // 2. Name Match
      if (!matchedStudent && nameCell !== undefined) {
        const textVal = String(nameCell).trim();
        if (textVal.length >= 2) {
          matchedStudent = allActiveStudents.find(s => isNameMatch(textVal, s.name)) || null;
          if (matchedStudent) matchMethod = 'نام';
        }
      }

      // 3. Scan all cells in row for Phone or Name
      if (!matchedStudent) {
        for (let c = 0; c < row.length; c++) {
          const cellVal = row[c];
          if (cellVal === null || cellVal === undefined) continue;

          // Check Phone in cell
          const cellLast9 = getPhoneLast9(cellVal);
          if (cellLast9 && cellLast9.length >= 7) {
            matchedStudent = allActiveStudents.find(s => {
              const sp = getPhoneLast9(s.phoneNumber || (s as any).phone || (s as any).mobile || '');
              return sp && sp === cellLast9;
            }) || null;
            if (matchedStudent) {
              matchMethod = 'تلفن';
              break;
            }
          }

          // Check Name in cell
          const cellTxt = String(cellVal).trim();
          if (cellTxt.length >= 3) {
            matchedStudent = allActiveStudents.find(s => isNameMatch(cellTxt, s.name)) || null;
            if (matchedStudent) {
              matchMethod = 'نام';
              break;
            }
          }
        }
      }

      // 4. Check Grade Filter
      if (selectedGradeFilter !== 'all') {
        const isMatchG = isGradeMatchFilter(gradeCell, matchedStudent ? matchedStudent.grade || '' : '', selectedGradeFilter);
        if (!isMatchG) {
          return;
        }
      }

      if (matchedStudent && !matchedStudentIds.has(matchedStudent.id)) {
        matchedStudentIds.add(matchedStudent.id);
        matchedList.push({
          studentId: matchedStudent.id,
          studentName: matchedStudent.name,
          grade: matchedStudent.grade || '---',
          phone: matchedStudent.phoneNumber || normalizePhone(phoneCell) || '---',
          studyMin,
          discMin,
          totalMin,
          rowIndex: rIdx,
          matchMethod
        });
      } else if (!matchedStudent && (studyMin > 0 || discMin > 0 || (nameCell && String(nameCell).trim().length > 1))) {
        const rowTextParts = row.filter(c => c !== null && c !== undefined && String(c).trim() !== '').map(c => String(c).trim());
        unmatchedRows.push({
          rowIndex: rIdx,
          rowText: rowTextParts.slice(0, 4).join(' | '),
          phoneCandidate: normalizePhone(phoneCell) || '---',
          studyMin,
          discMin,
          totalMin
        });
      }
    });

    return { matchedList, unmatchedRows };
  };

  const handleConfirmExcelImport = () => {
    const { matchedList } = getMatchedAndUnmatchedRows();
    if (matchedList.length === 0) {
      alert('هیچ یک از طلاب تطابق داده نشدند. لطفاً ستون‌های نام یا شماره همراه را تنظیم کرده یا طلاب را دستی انتخاب کنید.');
      return;
    }

    const newStudyMap: Record<string, string> = { ...entryStudyValues };
    const newDiscMap: Record<string, string> = { ...entryDiscussionValues };

    matchedList.forEach(row => {
      if (row.studyMin > 0) {
        newStudyMap[row.studentId] = row.studyMin.toString();
      }
      if (row.discMin > 0) {
        newDiscMap[row.studentId] = row.discMin.toString();
      }
    });

    setEntryStudyValues(newStudyMap);
    setEntryDiscussionValues(newDiscMap);
    setExcelImportResult({ matchedCount: matchedList.length, totalRows: excelRows ? excelRows.length : 0 });
    setShowExcelPreviewModal(false);
  };

  const handleKeyDownStudy = (e: React.KeyboardEvent, index: number, studentId: string) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      // Move to discussion input of the same student
      discussionInputRefs.current[studentId]?.focus();
    }
  };

  const displayedStudents = useMemo(() => {
    if (!targetGrades || targetGrades.length === 0) return students;
    return students.filter(s => {
      if (!s.grade) return true;
      return targetGrades.some(tg => s.grade?.includes(tg.replace('پایه', '').trim()) || tg === s.grade);
    });
  }, [students, targetGrades]);

  const filteredManualStudents = useMemo(() => {
    return displayedStudents.filter(s => {
      if (manualGradeFilter !== 'all') {
        const normFilter = manualGradeFilter.replace(/پایه\s*/g, '').trim();
        const normGrade = (s.grade || '').replace(/پایه\s*/g, '').trim();
        if (!normGrade.includes(normFilter)) return false;
      }
      if (manualSearchQuery.trim()) {
        const q = manualSearchQuery.trim().toLowerCase();
        const matchesName = (s.name || '').toLowerCase().includes(q) || formatStudentDisplayName(s, '').toLowerCase().includes(q);
        const matchesNat = (s.nationalId || '').includes(q);
        const matchesPhone = (s.phoneNumber || (s as any).phone || (s as any).mobile || '').includes(q);
        if (!matchesName && !matchesNat && !matchesPhone) return false;
      }
      return true;
    }).sort(compareStudentsByLastName);
  }, [displayedStudents, manualGradeFilter, manualSearchQuery]);

  const handleKeyDownDiscussion = (e: React.KeyboardEvent, index: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      // Move to study input of the next student in filtered list
      const nextIndex = index + 1;
      const nextStudentId = filteredManualStudents[nextIndex]?.id;
      if (nextStudentId) {
        studyInputRefs.current[nextStudentId]?.focus();
      }
    }
  };

  useEffect(() => {
    if (isOpen) {
      savingLockRef.current = false;
      setIsSavingPeriod(false);
    }
  }, [isOpen]);

  const handleSavePeriod = async () => {
    if (savingLockRef.current || isSavingPeriod) return;
    savingLockRef.current = true;
    setIsSavingPeriod(true);

    const finalTitle = periodTitle.trim() || `دوره مطالعاتی ${new Date().toLocaleDateString('fa-IR')}`;
    const finalStartDate = startDate || new Date().toISOString();
    const finalEndDate = endDate || new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
    const finalMandatoryHours = mandatoryHours > 0 ? mandatoryHours : 1200; // Default 20 hours (1200 mins) if unspecified
    const finalTargetGrades = targetGrades.length > 0 ? targetGrades : ALL_SYSTEM_GRADES;

    try {
      const mandatoryInHours = finalMandatoryHours / 60;
      const finalCoreMinutes = mandatoryCoreMinutes > 0 ? mandatoryCoreMinutes : Math.round(finalMandatoryHours * 0.75);
      let effectivePeriodId = editingPeriod?.id || '';
      let isDuplicatePrevented = false;

      // Deduplication check when creating a new period: prevent identical periods from being created on double click
      let existingMatchedPeriod: StudyPeriod | null = editingPeriod;
      if (!existingMatchedPeriod) {
        try {
          const currentPeriods = await localDb.getDocs<StudyPeriod>('study_periods');
          const duplicate = (currentPeriods || []).find(p => {
            if (!p || (p as any).isDeleted || (p as any).status === 'deleted') return false;
            const sameTitle = (p.title || '').trim() === finalTitle;
            const sameStart = String(p.startDate || '').trim() === String(finalStartDate).trim();
            const sameEnd = String(p.endDate || '').trim() === String(finalEndDate).trim();
            const pMins = p.mandatoryMinutes !== undefined ? Number(p.mandatoryMinutes) : Math.round((Number(p.mandatoryHours) || 0) * 60);
            const sameMandatory = pMins === finalMandatoryHours;
            return sameTitle && sameStart && sameEnd && sameMandatory;
          });
          if (duplicate) {
            existingMatchedPeriod = duplicate;
            isDuplicatePrevented = true;
          }
        } catch {}
      }

      const effectiveCloseDate = (autoCloseDate || deadlineDate || '').trim();
      const effectiveOpenDate = (autoOpenDate || '').trim();
      const openAtDt = parseShamsiDateTime(effectiveOpenDate, autoOpenTime, false);
      const isFutureScheduledOpen = Boolean(openAtDt && Date.now() < openAtDt.getTime());
      const closeAtDt = parseShamsiDateTime(effectiveCloseDate, autoCloseTime, true);
      const isAlreadyPastClose = Boolean(closeAtDt && Date.now() > closeAtDt.getTime());

      const schedulePayload = {
        deadlineDate: effectiveCloseDate,
        autoOpenDate: effectiveOpenDate,
        autoOpenTime: autoOpenTime.trim(),
        autoCloseDate: effectiveCloseDate,
        autoCloseTime: autoCloseTime.trim(),
        isClosed: Boolean(isClosed),
        status: isClosed ? 'closed' : (isFutureScheduledOpen ? 'scheduled' : (isAlreadyPastClose ? 'closed' : 'open')),
        isActive: !isClosed,
        // Never force manuallyOpened=true when scheduling an auto-open or auto-close window
        manuallyOpened: (!isClosed && !isFutureScheduledOpen && !effectiveCloseDate) ? true : false,
        manualOpenedAt: (!isClosed && !isFutureScheduledOpen && !effectiveCloseDate) ? new Date().toISOString() : ''
      };

      if (existingMatchedPeriod) {
        effectivePeriodId = existingMatchedPeriod.id;
        await localDb.updateDoc('study_periods', existingMatchedPeriod.id, {
          title: finalTitle,
          startDate: finalStartDate,
          endDate: finalEndDate,
          ...schedulePayload,
          mandatoryHours: mandatoryInHours,
          mandatoryMinutes: finalMandatoryHours,
          mandatoryCoreMinutes: finalCoreMinutes,
          targetGrades: finalTargetGrades,
          warningRule: warningRule,
          updatedAt: new Date().toISOString()
        } as any);
      } else {
        const periodId = await localDb.addDoc('study_periods', {
          title: finalTitle,
          startDate: finalStartDate,
          endDate: finalEndDate,
          ...schedulePayload,
          mandatoryHours: mandatoryInHours,
          mandatoryMinutes: finalMandatoryHours,
          mandatoryCoreMinutes: finalCoreMinutes,
          targetGrades: finalTargetGrades,
          warningRule: warningRule,
          mentorId: currentMentorId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        } as any);
        effectivePeriodId = periodId;
      }

      // Close modal immediately and show confirmation toast so the user never double-clicks or waits
      const toastMsg = editingPeriod
        ? `✅ تغییرات دوره «${finalTitle}» با موفقیت ذخیره شد.`
        : isDuplicatePrevented
          ? `✅ دوره «${finalTitle}» قبلاً ثبت شده بود و اطلاعات آن به‌روزرسانی شد.`
          : `✅ دوره مطالعاتی «${finalTitle}» با موفقیت ایجاد شد.`;

      onClose();
      onSaveSuccess(toastMsg);

      // Process student study logs and workflow warnings asynchronously in background
      (async () => {
        try {
          await localDb.flushSyncQueue();
          await localDb.syncCollectionFromCloud('announcements', true).catch((syncErr: any) => {
            console.error('[STORAGE_FAILURE][StudyEntryModal.announcementsSync]', syncErr?.message || syncErr);
          });
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('collection_change_announcements'));
          }

          const existingPeriodLogs = allLogs.filter(l => l.periodId === effectivePeriodId);
          const logPromises: Promise<any>[] = [];

          for (const student of students) {
            const sMin = parseFloat(entryStudyValues[student.id] || '0') || 0;
            const dMin = parseFloat(entryDiscussionValues[student.id] || '0') || 0;
            const totMin = sMin + dMin;
            const sHours = sMin / 60;
            const dHours = dMin / 60;
            const totHours = totMin / 60;

            const existingLog = existingPeriodLogs.find(l => l.studentId === student.id);

            if (existingLog) {
              if (totMin > 0) {
                logPromises.push(
                  localDb.updateDoc('periodic_study_logs', existingLog.id, {
                    hours: totHours,
                    studyHours: sHours,
                    discussionHours: dHours
                  })
                );
              } else if (editingPeriod) {
                logPromises.push(localDb.deleteDoc('periodic_study_logs', existingLog.id));
              }
            } else if (totMin > 0) {
              logPromises.push(
                localDb.addDoc('periodic_study_logs', {
                  periodId: effectivePeriodId,
                  studentId: student.id,
                  hours: totHours,
                  studyHours: sHours,
                  discussionHours: dHours
                })
              );
            }
          }

          if (logPromises.length > 0) {
            await Promise.allSettled(logPromises);
          }

          if (warningRule !== 'none' && effectivePeriodId) {
            const targetStudents = allActiveStudents.filter(s => {
              if (!s.grade) return true;
              return finalTargetGrades.some(tg => s.grade?.includes(tg.replace('پایه', '').trim()) || tg === s.grade);
            });

            const studentHoursMap: { student: Student; totHours: number }[] = targetStudents.map(student => {
              const sMin = parseFloat(entryStudyValues[student.id] || '0') || 0;
              const dMin = parseFloat(entryDiscussionValues[student.id] || '0') || 0;
              return {
                student,
                totHours: (sMin + dMin) / 60
              };
            });

            const sumHours = studentHoursMap.reduce((acc, curr) => acc + curr.totHours, 0);
            const avgHours = studentHoursMap.length > 0 ? (sumHours / studentHoursMap.length) : 0;
            const existingWfItems = await localDb.getDocs<WorkflowItem>('workflow_items');

            for (const item of studentHoursMap) {
              let shouldWarn = false;
              if (warningRule === 'below_mandatory') {
                shouldWarn = item.totHours < mandatoryInHours;
              } else if (warningRule === 'below_mandatory_and_avg') {
                shouldWarn = item.totHours < mandatoryInHours && item.totHours < avgHours;
              }

              if (shouldWarn) {
                const alreadyExists = existingWfItems.some(wf =>
                  wf.category === 'study_deficit_warning' &&
                  wf.periodId === effectivePeriodId &&
                  wf.studentId === item.student.id
                );

                if (!alreadyExists) {
                  const ruleTitle = warningRule === 'below_mandatory' ? 'زیر سقف موظفی' : 'زیر موظفی و زیر میانگین';
                  const newWf: Partial<WorkflowItem> = {
                    id: `wf_study_${effectivePeriodId}_${item.student.id}_${Date.now()}`,
                    type: 'approval',
                    category: 'study_deficit_warning',
                    title: `اخطار کسری ساعت مطالعه (${ruleTitle}) - ${item.student.name}`,
                    description: `ثبت اولیه اخطار خودکار کسری ساعت مطالعه برای ${item.student.name} در دوره "${finalTitle}" (کارکرد: ${item.totHours.toFixed(1)} ساعت از ${mandatoryInHours} ساعت موظفی${warningRule === 'below_mandatory_and_avg' ? ` - میانگین دوره: ${avgHours.toFixed(1)} ساعت` : ''}) - منوط به بررسی و تأیید نهایی مسئول`,
                    status: 'pending',
                    studentId: item.student.id,
                    studentName: item.student.name,
                    grade: item.student.grade || '',
                    periodId: effectivePeriodId,
                    periodTitle: finalTitle,
                    requiresEducationApproval: true,
                    details: {
                      periodId: effectivePeriodId,
                      periodTitle: finalTitle,
                      totalHours: item.totHours,
                      mandatoryHours: mandatoryInHours,
                      avgHours: Math.round(avgHours * 10) / 10,
                      deficitHours: Math.max(0, Math.round((mandatoryInHours - item.totHours) * 10) / 10),
                      rule: warningRule
                    },
                    targetRoles: ['education_officer', 'super_admin', 'grade_supervisor'],
                    createdAt: new Date().toISOString()
                  };
                  await localDb.addDoc('workflow_items', newWf);
                }
              }
            }
          }

          await localDb.flushSyncQueue();
          await localDb.syncCollectionFromCloud('announcements', true).catch((syncErr: any) => {
            console.error('[STORAGE_FAILURE][StudyEntryModal.announcementsSyncEnd]', syncErr?.message || syncErr);
          });

          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('workflow_items_updated'));
            window.dispatchEvent(new CustomEvent('app_data_change', { detail: { collection: 'study_periods' } }));
            window.dispatchEvent(new CustomEvent('collection_change_study_periods'));
            window.dispatchEvent(new CustomEvent('collection_change_periodic_study_logs'));
            window.dispatchEvent(new CustomEvent('collection_change_announcements'));
            try {
              localStorage.setItem('study_periods_updated_at', String(Date.now()));
              localStorage.setItem('study_logs_updated_at', String(Date.now()));
            } catch (e) {}
          }
        } catch (bgErr) {
          console.warn('Background study logs sync warning:', bgErr);
        }
      })();
    } catch (error) {
      console.error("Error saving period:", error);
      savingLockRef.current = false;
      setIsSavingPeriod(false);
      alert("خطا در ذخیره‌سازی اطلاعات دوره");
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4 lg:p-10" dir="rtl">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          className="bg-white rounded-[36px] shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
        >
          {/* Modal Header */}
          <div className="p-6 md:p-8 border-b border-slate-100 flex items-center justify-between shrink-0 bg-slate-50/50">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-md shadow-indigo-200">
                <Clock size={24} />
              </div>
              <div>
                <h3 className="text-xl font-black text-slate-800">
                  {editingPeriod ? 'ویرایش دوره مطالعاتی' : 'ثبت دوره‌ای مطالعات و مباحثات'}
                </h3>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  ثبت مستقل دقایق مطالعه و مباحثه طلاب به همراه محاسبه هوشمند مجموع و مقایسه با موظفی
                </p>
              </div>
            </div>
            <button 
              onClick={onClose}
              className="p-3 text-slate-400 hover:bg-slate-100 rounded-2xl transition-colors"
            >
              <ChevronDown size={24} />
            </button>
          </div>

          {/* Modal Body */}
          <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-8">
            {/* Period Settings */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-slate-50 p-6 rounded-3xl border border-slate-100">
              <div className="md:col-span-2 space-y-1.5">
                <label className="text-xs font-black text-slate-600">عنوان دوره (مثلاً هفته اول آبان)</label>
                <input 
                  type="text"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-bold text-slate-800 text-sm"
                  placeholder="عنوان دوره را وارد کنید..."
                  value={periodTitle}
                  onChange={(e) => setPeriodTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-600">تاریخ شروع</label>
                <ShamsiDatePicker
                  value={startDate}
                  onChange={(val) => setStartDate(val)}
                  placeholder="1403/08/01"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-600">تاریخ پایان</label>
                <ShamsiDatePicker
                  value={endDate}
                  onChange={(val) => setEndDate(val)}
                  placeholder="1403/08/07"
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-700">موظفی کل دوره (دقیقه)</label>
                  <span className="text-[11px] font-bold text-indigo-600">
                    {mandatoryHours > 0 ? `معادل ${(mandatoryHours / 60).toFixed(1)} ساعت` : ''}
                  </span>
                </div>
                <input 
                  type="number"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-indigo-500 transition-all font-bold text-slate-800 text-sm"
                  placeholder="مثلاً 1200 دقیقه (20 ساعت)"
                  value={mandatoryHours || ''}
                  onChange={(e) => setMandatoryHours(parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-700">حداقل موظفی دروس اصلی (دقیقه)</label>
                  <span className="text-[11px] font-bold text-amber-600">
                    {mandatoryCoreMinutes > 0 ? `معادل ${(mandatoryCoreMinutes / 60).toFixed(1)} ساعت` : ''}
                  </span>
                </div>
                <input 
                  type="number"
                  className="w-full px-4 py-3 bg-white border border-slate-200 rounded-2xl outline-none focus:ring-2 focus:ring-amber-500 transition-all font-bold text-slate-800 text-sm"
                  placeholder="مثلاً 900 دقیقه (15 ساعت)"
                  value={mandatoryCoreMinutes || ''}
                  onChange={(e) => setMandatoryCoreMinutes(parseFloat(e.target.value) || 0)}
                />
              </div>

              <div className="md:col-span-2 p-3 bg-amber-50/70 border border-amber-200 rounded-2xl text-[11px] text-amber-950 font-medium flex items-center justify-between flex-wrap gap-2">
                <span>
                  <strong>قاعده حداقل‌های موظفی:</strong> این مقادیر صرفاً «حداقل کفایت» هستند و <b>هیچ سقفی برای مطالعه دروس اصلی یا آزاد وجود ندارد</b>.
                </span>
                <span className="text-slate-600">
                  طلبه می‌تواند هر میزان مطالعه آزاد یا اصلی ثبت کند؛ طلابی که هر دو حداقل را رعایت کرده و کارکرد بالاتری داشته باشند در آمار با برچسب <b>«شایسته تشویق»</b> مشخص خواهند شد.
                </span>
              </div>

              {/* Automated Open & Close Schedule (Pre-scheduling & Auto-lock for ALL users) */}
              <div className="md:col-span-4 grid grid-cols-1 md:grid-cols-2 gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                <div className="space-y-2.5 p-3 rounded-xl bg-emerald-50/50 border border-emerald-200/70">
                  <div>
                    <label className="text-xs font-black text-emerald-900 flex items-center gap-1.5">
                      <Clock size={14} className="text-emerald-600" />
                      <span>زمان باز شدن خودکار دوره (اختیاری - تعریف از قبل)</span>
                    </label>
                    <p className="text-[10.5px] text-emerald-800/80 font-medium mt-0.5">
                      تا قبل از این تاریخ و ساعت، دوره برای طلاب قفل است و در زمان مقرر خودکار باز می‌شود.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <span className="text-[10.5px] font-bold text-slate-600 block">تاریخ باز شدن</span>
                      <ShamsiDatePicker
                        value={autoOpenDate}
                        onChange={(val) => setAutoOpenDate(val)}
                        placeholder="مثلاً 1405/10/10"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10.5px] font-bold text-slate-600 block">ساعت باز شدن</span>
                      <input
                        type="time"
                        value={autoOpenTime}
                        onChange={(e) => setAutoOpenTime(e.target.value)}
                        className="w-full px-3 py-2.5 bg-white border border-emerald-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-mono font-bold text-slate-800 text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5 p-3 rounded-xl bg-rose-50/50 border border-rose-200/70">
                  <div>
                    <label className="text-xs font-black text-rose-900 flex items-center gap-1.5">
                      <Clock size={14} className="text-rose-600" />
                      <span>زمان قفل و بسته شدن خودکار برای همه کاربران (اختیاری)</span>
                    </label>
                    <p className="text-[10.5px] text-rose-800/80 font-medium mt-0.5">
                      در این تاریخ و ساعت، دوره برای همه کاربران به طور خودکار قفل می‌شود و امکان ثبت ندارد.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <span className="text-[10.5px] font-bold text-slate-600 block">تاریخ قفل خودکار</span>
                      <ShamsiDatePicker
                        value={autoCloseDate}
                        onChange={(val) => {
                          setAutoCloseDate(val);
                          setDeadlineDate(val);
                        }}
                        placeholder="مثلاً 1405/10/17"
                      />
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10.5px] font-bold text-slate-600 block">ساعت قفل خودکار</span>
                      <input
                        type="time"
                        value={autoCloseTime}
                        onChange={(e) => setAutoCloseTime(e.target.value)}
                        className="w-full px-3 py-2.5 bg-white border border-rose-200 rounded-xl outline-none focus:ring-2 focus:ring-rose-500 font-mono font-bold text-slate-800 text-xs"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="md:col-span-4 space-y-1.5 flex flex-col justify-end">
                <label className="text-xs font-black text-slate-600 mb-1">وضعیت قفل دستی دوره</label>
                <button
                  type="button"
                  onClick={() => setIsClosed(!isClosed)}
                  className={cn(
                    "w-full px-4 py-3 rounded-2xl text-xs font-black flex items-center justify-center gap-2 border transition-all cursor-pointer",
                    isClosed
                      ? "bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100"
                      : "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100"
                  )}
                >
                  <span className={cn("w-2.5 h-2.5 rounded-full", isClosed ? "bg-rose-600" : "bg-emerald-600")} />
                  <span>{isClosed ? 'بسته شده دستی (غیرفعال برای همه کاربران)' : 'فعال (بر اساس زمان‌بندی یا باز فوری)'}</span>
                </button>
              </div>

              {/* Target Grades Selector */}
              <div className="md:col-span-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="text-xs font-black text-slate-800 flex items-center gap-2">
                      <Filter size={15} className="text-indigo-600" />
                      <span>پایه‌های مشمول دوره مطالعاتی</span>
                    </label>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                      به طور پیش‌فرض دوره برای همه پایه‌ها فعال است، مگر اینکه تیک برخی پایه‌ها را بردارید.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (targetGrades.length === ALL_SYSTEM_GRADES.length) {
                        setTargetGrades([]);
                      } else {
                        setTargetGrades([...ALL_SYSTEM_GRADES]);
                      }
                    }}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1.5 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-xl transition-all self-start sm:self-auto"
                  >
                    {targetGrades.length === ALL_SYSTEM_GRADES.length ? (
                      <>
                        <CheckSquare size={14} />
                        <span>انتخاب همه (فعال)</span>
                      </>
                    ) : (
                      <>
                        <Square size={14} />
                        <span>انتخاب همه پایه‌ها</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {ALL_SYSTEM_GRADES.map((grade) => {
                    const isSelected = targetGrades.includes(grade);
                    return (
                      <button
                        key={grade}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setTargetGrades(targetGrades.filter(g => g !== grade));
                          } else {
                            setTargetGrades([...targetGrades, grade]);
                          }
                        }}
                        className={cn(
                          "px-3.5 py-2.5 rounded-xl text-xs font-black flex items-center justify-between border transition-all cursor-pointer",
                          isSelected
                            ? "bg-indigo-50/80 border-indigo-300 text-indigo-900 shadow-xs ring-1 ring-indigo-400/30"
                            : "bg-slate-50/60 border-slate-200 text-slate-500 hover:bg-slate-100"
                        )}
                      >
                        <span>{grade}</span>
                        {isSelected ? (
                          <CheckCircle2 size={16} className="text-indigo-600" />
                        ) : (
                          <Square size={16} className="text-slate-300" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Automatic Warning Registration Rule */}
              <div className="md:col-span-4 bg-amber-50/60 p-4 rounded-2xl border border-amber-200/80 shadow-xs space-y-3">
                <div>
                  <label className="text-xs font-black text-amber-900 flex items-center gap-2">
                    <ShieldAlert size={16} className="text-amber-600" />
                    <span>تنظیم ثبت اخطار خودکار برای کسری مطالعه و مباحثه</span>
                  </label>
                  <p className="text-[11px] text-amber-800/80 font-medium mt-0.5">
                    در صورت فعال‌سازی، اخطار اولیه برای طلاب دارای کسری در سامانه ثبت می‌شود (ثبت قطعی منوط به تایید نهایی مسئول خواهد بود).
                  </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setWarningRule('none')}
                    className={cn(
                      "p-3 rounded-xl text-xs font-bold text-right border transition-all flex flex-col justify-between gap-1",
                      warningRule === 'none'
                        ? "bg-white border-slate-400 text-slate-800 shadow-xs ring-2 ring-slate-400"
                        : "bg-white/60 border-slate-200 text-slate-600 hover:bg-white"
                    )}
                  >
                    <div className="flex items-center justify-between font-black">
                      <span>بدون اخطار خودکار</span>
                      <span className={cn("w-3 h-3 rounded-full border", warningRule === 'none' ? "bg-slate-700 border-slate-700" : "border-slate-300")} />
                    </div>
                    <p className="text-[10px] text-slate-500 font-normal">اخطاری برای این دوره به طور خودکار ثبت نخواهد شد.</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWarningRule('below_mandatory')}
                    className={cn(
                      "p-3 rounded-xl text-xs font-bold text-right border transition-all flex flex-col justify-between gap-1",
                      warningRule === 'below_mandatory'
                        ? "bg-white border-amber-500 text-amber-950 shadow-xs ring-2 ring-amber-500"
                        : "bg-white/60 border-amber-200 text-amber-900 hover:bg-white"
                    )}
                  >
                    <div className="flex items-center justify-between font-black">
                      <span>اخطار زیر عدد موظفی</span>
                      <span className={cn("w-3 h-3 rounded-full border", warningRule === 'below_mandatory' ? "bg-amber-600 border-amber-600" : "border-slate-300")} />
                    </div>
                    <p className="text-[10px] text-amber-700/90 font-normal">برای هر طلبه‌ای که مجموع ساعت او کمتر از موظفی دوره باشد.</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setWarningRule('below_mandatory_and_avg')}
                    className={cn(
                      "p-3 rounded-xl text-xs font-bold text-right border transition-all flex flex-col justify-between gap-1",
                      warningRule === 'below_mandatory_and_avg'
                        ? "bg-white border-rose-500 text-rose-950 shadow-xs ring-2 ring-rose-500"
                        : "bg-white/60 border-rose-200 text-rose-900 hover:bg-white"
                    )}
                  >
                    <div className="flex items-center justify-between font-black">
                      <span>زیر موظفی + زیر میانگین</span>
                      <span className={cn("w-3 h-3 rounded-full border", warningRule === 'below_mandatory_and_avg' ? "bg-rose-600 border-rose-600" : "border-slate-300")} />
                    </div>
                    <p className="text-[10px] text-rose-700/90 font-normal">برای طلاب با کارکرد کمتر از موظفی و همچنین کمتر از میانگین دوره.</p>
                  </button>
                </div>
              </div>

              {/* Excel Auto Import Section */}
              <div className="md:col-span-4 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-emerald-600 text-white rounded-xl flex items-center justify-center shrink-0 shadow-sm shadow-emerald-200">
                    <FileSpreadsheet size={20} />
                  </div>
                  <div>
                    <p className="text-xs font-black text-slate-800">ورود خودکار ساعت/دقایق مطالعه و مباحثه از فایل اکسل</p>
                    <p className="text-[11px] text-slate-500 mt-0.5 font-medium">
                      بر بر پایه شماره همراه (ستون B)، مطالعه (ستون D) و مباحثه (ستون E) برای طلاب فعال
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                  <label className="cursor-pointer px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black transition-all shadow-md shadow-emerald-200 flex items-center gap-2">
                    <Upload size={16} />
                    <span>بارگذاری فایل اکسل</span>
                    <input 
                      type="file" 
                      accept=".xlsx, .xls" 
                      className="hidden" 
                      onChange={handleExcelUpload}
                    />
                  </label>
                </div>
              </div>

              {/* Excel Import Result Banner */}
              {excelImportResult && (
                <div className="md:col-span-4 p-3.5 bg-indigo-50 border border-indigo-200/80 rounded-2xl flex items-center justify-between gap-3 text-xs font-bold text-indigo-900 shadow-xs">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                    <span>
                      ساعات مطالعه و مباحثه برای <b>{excelImportResult.matchedCount.toLocaleString('fa-IR')}</b> طلبه فعال بر اساس شماره همراه با موفقیت از اکسل جایگذاری گردید.
                    </span>
                  </div>
                  <button 
                    type="button" 
                    onClick={() => setExcelImportResult(null)}
                    className="w-6 h-6 rounded-full hover:bg-indigo-100 flex items-center justify-center text-slate-400 hover:text-slate-600 text-sm font-black shrink-0 transition-colors"
                  >
                    ×
                  </button>
                </div>
              )}
            </div>

            {/* Students List Entry with Side-by-Side Study & Discussion Inputs */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <h4 className="text-sm font-black text-slate-800 flex items-center gap-2">
                  <BookOpen size={16} className="text-indigo-600" />
                  <span>ثبت دقایق مطالعه و مباحثه طلاب مشمول ({filteredManualStudents.length} از {displayedStudents.length} نفر)</span>
                </h4>
                <div className="flex items-center gap-2 text-[11px] text-slate-500 font-bold bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-100">
                  <Info size={14} className="text-indigo-500" />
                  <span>با زدن اینتر به فیلد بعدی / طلبه بعدی در لیست فیلترشده بروید.</span>
                </div>
              </div>

              {/* Grade Filter Bar and Search for Rapid Data Entry */}
              <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-black text-indigo-950 ml-1 flex items-center gap-1">
                    <Filter size={14} className="text-indigo-600" />
                    <span>فیلتر پایه:</span>
                  </span>

                  <button
                    type="button"
                    onClick={() => setManualGradeFilter('all')}
                    className={cn(
                      "px-3 py-1.5 rounded-xl text-xs font-black transition-all",
                      manualGradeFilter === 'all'
                        ? "bg-indigo-600 text-white shadow-xs"
                        : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                    )}
                  >
                    همه طلاب دوره ({displayedStudents.length})
                  </button>

                  {ALL_SYSTEM_GRADES.map(grade => {
                    const countInGrade = displayedStudents.filter(s => (s.grade || '').includes(grade.replace('پایه', '').trim())).length;
                    if (countInGrade === 0 && !targetGrades.includes(grade)) return null;

                    const isSelected = manualGradeFilter === grade;
                    return (
                      <button
                        key={grade}
                        type="button"
                        onClick={() => setManualGradeFilter(grade)}
                        className={cn(
                          "px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5",
                          isSelected
                            ? "bg-indigo-600 text-white shadow-xs"
                            : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
                        )}
                      >
                        <span>{grade}</span>
                        <span className={cn(
                          "px-1.5 py-0.2 text-[10px] rounded-md font-bold",
                          isSelected ? "bg-white/25 text-white" : "bg-slate-100 text-slate-500"
                        )}>
                          {countInGrade}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Quick Search */}
                <div className="relative w-full md:w-64">
                  <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={manualSearchQuery}
                    onChange={(e) => setManualSearchQuery(e.target.value)}
                    placeholder="جستجوی نام یا کدملی طلبه..."
                    className="w-full pr-8 pl-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium placeholder:text-slate-400"
                  />
                  {manualSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setManualSearchQuery('')}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              {/* Table Header Labels */}
              <div className="hidden md:grid grid-cols-12 gap-3 px-4 py-2 bg-slate-100 rounded-xl text-xs font-black text-slate-600">
                <div className="col-span-4">نام و پایه طلبه</div>
                <div className="col-span-3 text-center flex items-center justify-center gap-1">
                  <BookOpen size={13} className="text-indigo-600" />
                  <span>دقایق مطالعه</span>
                </div>
                <div className="col-span-3 text-center flex items-center justify-center gap-1">
                  <MessageSquare size={13} className="text-emerald-600" />
                  <span>دقایق مباحثه</span>
                </div>
                <div className="col-span-2 text-center flex items-center justify-center gap-1">
                  <Calculator size={13} className="text-slate-600" />
                  <span>مجموع کل</span>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 max-h-[450px] overflow-y-auto pr-1">
                {filteredManualStudents.length === 0 ? (
                  <div className="p-8 text-center bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                    <p className="text-xs font-bold text-slate-600">طلبه‌ای با این فیلتر یا مشخصات در این دوره یافت نشد.</p>
                    {(manualGradeFilter !== 'all' || manualSearchQuery) && (
                      <button
                        type="button"
                        onClick={() => {
                          setManualGradeFilter('all');
                          setManualSearchQuery('');
                        }}
                        className="text-xs font-black text-indigo-600 hover:underline"
                      >
                        پاک کردن فیلترها و مشاهده همه طلاب
                      </button>
                    )}
                  </div>
                ) : (
                  filteredManualStudents.map((student, idx) => {
                    const sVal = parseFloat(entryStudyValues[student.id] || '0') || 0;
                    const dVal = parseFloat(entryDiscussionValues[student.id] || '0') || 0;
                    const totVal = sVal + dVal;

                    return (
                      <div 
                        key={student.id} 
                        className="p-3.5 bg-white border border-slate-200 hover:border-indigo-200 rounded-2xl grid grid-cols-1 md:grid-cols-12 gap-3 items-center transition-all shadow-xs"
                      >
                        {/* Student Info */}
                        <div className="col-span-1 md:col-span-4 flex items-center gap-3">
                          <div className="w-8 h-8 bg-slate-100 rounded-xl flex items-center justify-center text-slate-500 text-xs font-black shrink-0">
                            {idx + 1}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">{formatStudentDisplayName(student, 'طلبه')}</p>
                            <p className="text-[10px] text-slate-400">پایه: {student.grade || '---'}</p>
                          </div>
                        </div>

                        {/* Study Input */}
                        <div className="col-span-1 md:col-span-3">
                          <div className="relative">
                            <input 
                              ref={el => { studyInputRefs.current[student.id] = el; }}
                              type="number"
                              className="w-full pr-3 pl-8 py-2 bg-indigo-50/40 border border-indigo-100 focus:border-indigo-500 focus:bg-white rounded-xl text-center font-black text-xs text-slate-800 outline-none transition-all"
                              placeholder="مطالعه (دقیقه)"
                              value={entryStudyValues[student.id] || ''}
                              onChange={(e) => setEntryStudyValues({ ...entryStudyValues, [student.id]: e.target.value })}
                              onKeyDown={(e) => handleKeyDownStudy(e, idx, student.id)}
                            />
                            <span className="absolute left-2.5 top-2.5 text-[9px] font-bold text-indigo-400">دقیقه</span>
                          </div>
                        </div>

                        {/* Discussion Input */}
                        <div className="col-span-1 md:col-span-3">
                          <div className="relative">
                            <input 
                              ref={el => { discussionInputRefs.current[student.id] = el; }}
                              type="number"
                              className="w-full pr-3 pl-8 py-2 bg-emerald-50/40 border border-emerald-100 focus:border-emerald-500 focus:bg-white rounded-xl text-center font-black text-xs text-slate-800 outline-none transition-all"
                              placeholder="مباحثه (دقیقه)"
                              value={entryDiscussionValues[student.id] || ''}
                              onChange={(e) => setEntryDiscussionValues({ ...entryDiscussionValues, [student.id]: e.target.value })}
                              onKeyDown={(e) => handleKeyDownDiscussion(e, idx)}
                            />
                            <span className="absolute left-2.5 top-2.5 text-[9px] font-bold text-emerald-500">دقیقه</span>
                          </div>
                        </div>

                        {/* Total Sum Badge */}
                        <div className="col-span-1 md:col-span-2 flex items-center justify-center">
                          <span className={cn(
                            "px-3 py-1.5 rounded-xl text-xs font-black border transition-all text-center w-full block",
                            totVal > 0 
                              ? (mandatoryHours > 0 && totVal >= mandatoryHours 
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200" 
                                  : "bg-indigo-50 text-indigo-700 border-indigo-200")
                              : "bg-slate-50 text-slate-400 border-slate-100"
                          )}>
                            {totVal > 0 ? `${totVal.toLocaleString('fa-IR')} د` : '۰'}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="p-6 md:p-8 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
            <button 
              type="button"
              disabled={isSavingPeriod}
              onClick={onClose}
              className="px-6 py-3 bg-white text-slate-700 rounded-2xl font-bold text-xs border border-slate-200 hover:bg-slate-100 transition-all disabled:opacity-50"
            >
              انصراف
            </button>
            <button 
              type="button"
              disabled={isSavingPeriod}
              onClick={handleSavePeriod}
              className={cn(
                "px-8 py-3 bg-slate-900 text-white rounded-2xl font-bold text-xs hover:bg-slate-800 transition-all shadow-lg shadow-slate-200 flex items-center gap-2",
                isSavingPeriod && "opacity-70 cursor-not-allowed"
              )}
            >
              <CheckCircle2 size={18} />
              <span>
                {isSavingPeriod
                  ? 'در حال ثبت دوره...'
                  : editingPeriod
                    ? 'ذخیره تغییرات دوره'
                    : 'ثبت نهایی دوره'}
              </span>
            </button>
          </div>
        </motion.div>
      </div>

      {/* Excel Column Mapping & Live Preview Modal */}
      {showExcelPreviewModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-md z-[70] flex items-center justify-center p-4 lg:p-8" dir="rtl">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-white rounded-[32px] shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden border border-slate-100"
          >
            {/* Modal Header */}
            <div className="p-6 border-b border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 bg-emerald-600 rounded-2xl flex items-center justify-center text-white shadow-md shadow-emerald-200">
                  <FileSpreadsheet size={22} />
                </div>
                <div>
                  <h3 className="text-lg font-black text-slate-800">تایید ستون‌ها و پیش‌نمایش بارگذاری اکسل</h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">
                    ستون‌های اطلاعات را بررسی و در صورت نیاز تنظیم کنید تا ساعات دقیقا درج شوند
                  </p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowExcelPreviewModal(false)}
                className="p-2.5 text-slate-400 hover:bg-slate-200/60 rounded-xl transition-colors"
              >
                <ChevronDown size={22} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 flex-1 overflow-y-auto space-y-6">
              {(() => {
                const { matchedList, unmatchedRows } = getMatchedAndUnmatchedRows();

                return (
                  <>
                    {/* Grade Filter Bar */}
                    <div className="p-4 bg-indigo-50/80 border border-indigo-200/80 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs">
                          <Filter size={18} />
                        </div>
                        <div>
                          <p className="text-xs font-black text-indigo-950">فیلتر پایه تحصیلی جهت وارد کردن آمار:</p>
                          <p className="text-[11px] text-indigo-700 font-bold mt-0.5">
                            {selectedGradeFilter === 'all' 
                              ? 'در حال حاضر آمار تمامی پایه‌ها استخراج و در فرم قرار می‌گیرد' 
                              : `فقط آمار مربوط به ${selectedGradeFilter.startsWith('پایه') ? selectedGradeFilter : `پایه ${selectedGradeFilter}`} استخراج خواهد شد`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={selectedGradeFilter}
                          onChange={(e) => setSelectedGradeFilter(e.target.value)}
                          className="px-4 py-2 bg-white border border-indigo-300 rounded-xl font-black text-xs text-indigo-900 outline-none focus:ring-2 focus:ring-indigo-500 shadow-xs cursor-pointer"
                        >
                          <option value="all">🌟 تمامی پایه‌ها (بدون فیلتر)</option>
                          {availableGradesList.map(g => (
                            <option key={g} value={g}>
                              🎓 {g.startsWith('پایه') ? g : `پایه ${g}`}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Stats Bar */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-4 bg-emerald-50/80 border border-emerald-200/80 rounded-2xl flex items-center justify-between">
                        <div>
                          <p className="text-[11px] font-black text-emerald-800">
                            {selectedGradeFilter === 'all' ? 'طلاب شناسایی‌شده' : `طلاب ${selectedGradeFilter.startsWith('پایه') ? selectedGradeFilter : `پایه ${selectedGradeFilter}`}`}
                          </p>
                          <p className="text-xl font-black text-emerald-700 mt-1">
                            {matchedList.length.toLocaleString('fa-IR')} نفر
                          </p>
                        </div>
                        <CheckCircle2 size={26} className="text-emerald-600" />
                      </div>

                      <div className={cn(
                        "p-4 border rounded-2xl flex items-center justify-between transition-all",
                        unmatchedRows.length > 0
                          ? "bg-amber-50/80 border-amber-200/80"
                          : "bg-slate-50 border-slate-200/80"
                      )}>
                        <div>
                          <p className="text-[11px] font-black text-amber-900">ردیف‌های نیاز به انطباق</p>
                          <p className="text-xl font-black text-amber-800 mt-1">
                            {unmatchedRows.length.toLocaleString('fa-IR')} ردیف
                          </p>
                        </div>
                        <Info size={26} className={unmatchedRows.length > 0 ? "text-amber-500" : "text-slate-400"} />
                      </div>

                      <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-2xl flex items-center justify-between">
                        <div>
                          <p className="text-[11px] font-black text-slate-600">کل ردیف‌های فایل اکسل</p>
                          <p className="text-xl font-black text-slate-700 mt-1">
                            {(excelRows ? excelRows.length : 0).toLocaleString('fa-IR')} ردیف
                          </p>
                        </div>
                        <FileSpreadsheet size={26} className="text-slate-400" />
                      </div>
                    </div>

                    {/* Column Mapping Selectors */}
                    <div className="p-5 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-4">
                      <h4 className="text-xs font-black text-slate-800 flex items-center gap-2">
                        <Calculator size={16} className="text-indigo-600" />
                        <span>تنظیم ستون‌های متناظر فایل اکسل:</span>
                      </h4>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        {/* Name Column Selector */}
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-black text-slate-700 block truncate">
                            👤 ستون نام و فامیلی
                          </label>
                          <select
                            value={selectedNameCol}
                            onChange={(e) => setSelectedNameCol(parseInt(e.target.value, 10))}
                            className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            {Array.from({ length: maxColsCount }).map((_, idx) => {
                              const letter = String.fromCharCode(65 + idx);
                              return (
                                <option key={idx} value={idx}>
                                  ستون {letter} {idx === 0 ? '(نام)' : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        {/* Phone Column Selector */}
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-black text-slate-700 block truncate">
                            📱 ستون شماره همراه
                          </label>
                          <select
                            value={selectedPhoneCol}
                            onChange={(e) => setSelectedPhoneCol(parseInt(e.target.value, 10))}
                            className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            {Array.from({ length: maxColsCount }).map((_, idx) => {
                              const letter = String.fromCharCode(65 + idx);
                              return (
                                <option key={idx} value={idx}>
                                  ستون {letter} {idx === 1 ? '(همراه)' : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        {/* Grade Column Selector */}
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-black text-slate-700 block truncate">
                            🎓 ستون پایه تحصیلی
                          </label>
                          <select
                            value={selectedGradeCol}
                            onChange={(e) => setSelectedGradeCol(parseInt(e.target.value, 10))}
                            className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            {Array.from({ length: maxColsCount }).map((_, idx) => {
                              const letter = String.fromCharCode(65 + idx);
                              return (
                                <option key={idx} value={idx}>
                                  ستون {letter} {idx === 2 ? '(پایه)' : ''}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        {/* Study Column Selector */}
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-black text-slate-700 block truncate">
                            📖 ستون مطالعه
                          </label>
                          <select
                            value={selectedStudyCol}
                            onChange={(e) => setSelectedStudyCol(parseInt(e.target.value, 10))}
                            className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            {Array.from({ length: maxColsCount }).map((_, idx) => {
                              const letter = String.fromCharCode(65 + idx);
                              return (
                                <option key={idx} value={idx}>
                                  ستون {letter} {idx === 3 ? '(پیش‌فرض D)' : (idx === 4 ? '(ستون E)' : '')}
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        {/* Discussion Column Selector */}
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-black text-slate-700 block truncate">
                            🗣️ ستون مباحثه
                          </label>
                          <select
                            value={selectedDiscCol}
                            onChange={(e) => setSelectedDiscCol(parseInt(e.target.value, 10))}
                            className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-xl font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                          >
                            {Array.from({ length: maxColsCount }).map((_, idx) => {
                              const letter = String.fromCharCode(65 + idx);
                              return (
                                <option key={idx} value={idx}>
                                  ستون {letter} {idx === 4 ? '(پیش‌فرض E)' : (idx === 5 ? '(ستون F)' : '')}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Matched Students Table */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                          <BookOpen size={15} className="text-indigo-600" />
                          <span>طلاب انطباق داده‌شده ({matchedList.length} نفر)</span>
                        </h4>
                      </div>

                      <div className="border border-slate-200 rounded-2xl overflow-hidden max-h-56 overflow-y-auto">
                        <table className="w-full text-right border-collapse text-xs">
                          <thead className="bg-slate-100 text-slate-700 font-black sticky top-0 z-10">
                            <tr>
                              <th className="p-3">#</th>
                              <th className="p-3">نام طلبه</th>
                              <th className="p-3">پایه</th>
                              <th className="p-3">روش انطباق</th>
                              <th className="p-3 text-center">مطالعه (دقیقه)</th>
                              <th className="p-3 text-center">مباحثه (دقیقه)</th>
                              <th className="p-3 text-center">مجموع (دقیقه)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white font-bold text-slate-800">
                            {matchedList.length === 0 ? (
                              <tr>
                                <td colSpan={7} className="p-6 text-center text-slate-400 font-medium">
                                  هیچ طلبی با ستون‌های فعلی تطابق نیافت. از منوی بالا ستون نام یا شماره همراه را تغییر دهید یا از جدول پایین تخصیص دستی انجام دهید.
                                </td>
                              </tr>
                            ) : (
                              matchedList.map((row, idx) => (
                                <tr key={row.studentId} className="hover:bg-slate-50 transition-colors">
                                  <td className="p-3 text-slate-400 font-medium">{idx + 1}</td>
                                  <td className="p-3 font-black text-slate-900">{resolveStudentDisplayNameFromList(students, row.studentId, row.studentName, 'طلبه')}</td>
                                  <td className="p-3 text-slate-500">{row.grade}</td>
                                  <td className="p-3">
                                    <span className={cn(
                                      "px-2 py-0.5 rounded-md text-[10px] font-black inline-block",
                                      row.matchMethod === 'تلفن' && "bg-blue-50 text-blue-700 border border-blue-200",
                                      row.matchMethod === 'نام' && "bg-purple-50 text-purple-700 border border-purple-200",
                                      row.matchMethod === 'دستی' && "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                    )}>
                                      انطباق با {row.matchMethod}
                                    </span>
                                  </td>
                                  <td className="p-3 text-center text-indigo-700 bg-indigo-50/40 font-black">
                                    {row.studyMin > 0 ? `${row.studyMin.toLocaleString('fa-IR')} د` : '۰'}
                                  </td>
                                  <td className="p-3 text-center text-emerald-700 bg-emerald-50/40 font-black">
                                    {row.discMin > 0 ? `${row.discMin.toLocaleString('fa-IR')} د` : '۰'}
                                  </td>
                                  <td className="p-3 text-center font-black text-slate-900 bg-slate-50">
                                    {row.totalMin > 0 ? `${row.totalMin.toLocaleString('fa-IR')} د` : '۰'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Unmatched Rows Section (Interactive manual assignment) */}
                    {unmatchedRows.length > 0 && (
                      <div className="space-y-3 pt-2">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs font-black text-amber-800 flex items-center gap-1.5">
                            <Info size={15} className="text-amber-600" />
                            <span>ردیف‌های بدون انطباق ({unmatchedRows.length} ردیف) - تخصیص دستی سریع</span>
                          </h4>
                        </div>

                        <div className="border border-amber-200 bg-amber-50/30 rounded-2xl overflow-hidden max-h-52 overflow-y-auto">
                          <table className="w-full text-right border-collapse text-xs">
                            <thead className="bg-amber-100/70 text-amber-900 font-black sticky top-0 z-10">
                              <tr>
                                <th className="p-2.5">ردیف اکسل</th>
                                <th className="p-2.5">نمونه متن ردیف</th>
                                <th className="p-2.5 text-center">مطالعه/مباحثه</th>
                                <th className="p-2.5 text-left">تخصیص به طلبه</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-amber-100/60 bg-white font-medium text-slate-800">
                              {unmatchedRows.map((uRow) => (
                                <tr key={uRow.rowIndex} className="hover:bg-amber-50/50 transition-colors">
                                  <td className="p-2.5 font-bold text-slate-500">#{uRow.rowIndex + 1}</td>
                                  <td className="p-2.5 text-slate-700 font-bold max-w-xs truncate dir-rtl" title={uRow.rowText}>
                                    {uRow.rowText}
                                  </td>
                                  <td className="p-2.5 text-center font-bold text-slate-800">
                                    {uRow.studyMin > 0 && <span className="text-indigo-600 ml-1">{uRow.studyMin}د مطالعه</span>}
                                    {uRow.discMin > 0 && <span className="text-emerald-600">{uRow.discMin}د مباحثه</span>}
                                    {uRow.studyMin === 0 && uRow.discMin === 0 && '---'}
                                  </td>
                                  <td className="p-2.5 text-left">
                                    <select
                                      value={manualStudentOverrides[uRow.rowIndex] || ''}
                                      onChange={(e) => {
                                        const stuId = e.target.value;
                                        setManualStudentOverrides(prev => ({
                                          ...prev,
                                          [uRow.rowIndex]: stuId
                                        }));
                                      }}
                                      className="px-2.5 py-1.5 bg-white border border-amber-300 rounded-lg font-bold text-xs text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                                    >
                                      <option value="">-- انتخاب طلبه مرتبط --</option>
                                      {[...allActiveStudents].sort(compareStudentsByLastName).map(s => (
                                        <option key={s.id} value={s.id}>
                                          {formatStudentDisplayName(s, 'طلبه')} ({s.grade || '---'})
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            {/* Modal Footer */}
            <div className="p-5 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
              <button 
                type="button"
                onClick={() => setShowExcelPreviewModal(false)}
                className="px-5 py-2.5 bg-white text-slate-700 rounded-xl font-bold text-xs border border-slate-200 hover:bg-slate-100 transition-all"
              >
                انصراف
              </button>
              <button 
                type="button"
                onClick={handleConfirmExcelImport}
                disabled={getMatchedAndUnmatchedRows().matchedList.length === 0}
                className="px-6 py-2.5 bg-emerald-600 text-white rounded-xl font-black text-xs hover:bg-emerald-700 disabled:opacity-50 transition-all shadow-md shadow-emerald-200 flex items-center gap-2"
              >
                <CheckCircle2 size={16} />
                <span>تایید و اِعمال در فرم ({getMatchedAndUnmatchedRows().matchedList.length} نفر)</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
