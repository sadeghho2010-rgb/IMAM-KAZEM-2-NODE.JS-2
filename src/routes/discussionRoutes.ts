import { Router, Request, Response } from 'express';
import {
  fetchRawCollectionData,
  resolveAuthoritativeStudentIdentity,
  serverSaveDoc,
} from '../lib/serverDataApi';
import { verifyAccessToken, fetchUserByUsername, fetchAllUsersFromStorage } from '../lib/serverAuth';
import { logger } from '../lib/logger';

const router = Router();

router.use((_req: Request, res: Response, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

const extractToken = (req: Request): string | null => {
  if (req.cookies) {
    if (req.cookies.auth_access_token) return req.cookies.auth_access_token;
    if (req.cookies.auth_token) return req.cookies.auth_token;
    if (req.cookies.access_token) return req.cookies.access_token;
    if (req.cookies.token) return req.cookies.token;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }
  return null;
};

async function getCallerUser(req: Request): Promise<any | null> {
  const token = extractToken(req);
  if (!token) return null;
  const verification = verifyAccessToken(token);
  if (!verification.valid || !verification.decoded) return null;
  const decoded: any = verification.decoded;

  try {
    const cleanUser = String(decoded.username || '').trim().toUpperCase();
    if (cleanUser) {
      const fastMatched = await fetchUserByUsername(cleanUser);
      if (fastMatched) return { ...fastMatched, ...decoded };
    }
    const allUsers = await fetchAllUsersFromStorage();
    const uId = String(decoded.userId || decoded.id || '');
    const matched = allUsers.find(
      (u: any) =>
        (cleanUser && u.username && u.username.toUpperCase() === cleanUser) ||
        (uId && u.id === uId)
    );
    if (matched) return { ...matched, ...decoded };
  } catch (err) {
    logger.warn('[discussionRoutes] Could not enrich caller user:', err);
  }
  return decoded;
}

const normalizeFa = (str?: string): string =>
  String(str || '')
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه');

const compareTitlesFa = (a: string, b: string): number =>
  normalizeFa(a).localeCompare(normalizeFa(b), 'fa', { sensitivity: 'base', numeric: true });

const isStudentActiveRecord = (s: any): boolean => {
  if (!s) return false;
  if (s.isDeleted === true || s.status === 'deleted') return false;
  if (s.isActive === false || s.status === 'inactive' || s.status === 'deactivated') return false;
  return true;
};

const isActiveMainProgram = (p: any): boolean => {
  if (!p || !p.id) return false;
  if (p.isDeleted === true || p.status === 'deleted' || p.status === 'inactive') return false;
  return String(p.type || '').trim() === 'اصلی';
};

const getSafeDocIdSegment = (raw: string): string =>
  String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);

function getEnrolledStudentCandidateIdsForProgram(
  program: any,
  allEnrollments: any[]
): Set<string> {
  const pid = String(program.id || '').trim();
  const ids = new Set<string>();

  if (Array.isArray(program.studentIds)) {
    for (const sid of program.studentIds) {
      const clean = String(sid || '').trim().toLowerCase();
      if (clean) ids.add(clean);
    }
  }

  for (const enr of allEnrollments) {
    if (!enr || enr.isDeleted === true || enr.status === 'deleted' || enr.status === 'inactive') {
      continue;
    }
    const enrPid = String(enr.programId || enr.program_id || '').trim();
    if (enrPid === pid) {
      const sid = String(enr.studentId || enr.student_id || '').trim().toLowerCase();
      if (sid) ids.add(sid);
    }
  }

  return ids;
}

function isStudentEnrolledInProgram(
  program: any,
  studentCandidates: string[],
  allEnrollments: any[]
): boolean {
  if (!isActiveMainProgram(program)) return false;
  if (studentCandidates.length === 0) return false;
  const enrolledIds = getEnrolledStudentCandidateIdsForProgram(program, allEnrollments);
  return studentCandidates.some((cid) => enrolledIds.has(cid));
}

function getProgramEnrolledActiveStudents(
  program: any,
  allStudents: any[],
  allEnrollments: any[]
): any[] {
  const enrolledIds = getEnrolledStudentCandidateIdsForProgram(program, allEnrollments);
  if (enrolledIds.size === 0) return [];

  const matched = new Map<string, any>();
  for (const st of allStudents) {
    if (!isStudentActiveRecord(st)) continue;
    const sId = String(st.id || '').trim();
    if (!sId) continue;
    const sIdLower = sId.toLowerCase();
    const sCodeLower = String(st.studentCode || '').trim().toLowerCase();
    const sNatLower = String(st.nationalId || st.nationalCode || '').trim().toLowerCase();
    if (
      enrolledIds.has(sIdLower) ||
      (sCodeLower && enrolledIds.has(sCodeLower)) ||
      (sNatLower && enrolledIds.has(sNatLower))
    ) {
      matched.set(sId, st);
    }
  }

  return Array.from(matched.values()).sort((a, b) =>
    compareTitlesFa(a.name || a.fullName || '', b.name || b.fullName || '')
  );
}

function groupMatchesProgram(group: any, program: any): boolean {
  if (!group || !program) return false;
  const pid = String(program.id || '').trim();
  const gPids = Array.isArray(group.programIds)
    ? group.programIds.map((x: any) => String(x || '').trim())
    : [];
  if (gPids.includes(pid)) return true;
  if (group.programId && String(group.programId).trim() === pid) return true;

  const pTitle = normalizeFa(program.title);
  if (!pTitle) return false;
  const gTitles = Array.isArray(group.programTitles)
    ? group.programTitles.map((x: any) => normalizeFa(x))
    : [];
  if (gTitles.includes(pTitle)) return true;
  if (group.programTitle && normalizeFa(group.programTitle) === pTitle) return true;
  return false;
}

// GET /api/discussion/my-state
// Strictly returns ONLY the authenticated student's own enrolled active main classes and own selections.
router.get('/my-state', async (req: Request, res: Response) => {
  const caller = await getCallerUser(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'احراز هویت الزامی است.' });
  }

  try {
    const identity = await resolveAuthoritativeStudentIdentity(caller);
    const [rawPrograms, rawEnrollments, rawCourseEnrollments, rawStudents, rawGroups] =
      await Promise.all([
        fetchRawCollectionData('programs'),
        fetchRawCollectionData('enrollments'),
        fetchRawCollectionData('course_enrollments'),
        fetchRawCollectionData('students'),
        fetchRawCollectionData('discussion_groups'),
      ]);

    const allEnrollments = [...(rawEnrollments || []), ...(rawCourseEnrollments || [])];
    const studentMap = new Map<string, any>();
    for (const s of rawStudents || []) {
      if (s?.id) studentMap.set(String(s.id), s);
    }
    const selfStudent = studentMap.get(identity.studentId);

    const enrolledMainPrograms = (rawPrograms || [])
      .filter((p) => isStudentEnrolledInProgram(p, identity.candidates, allEnrollments))
      .sort((a, b) => compareTitlesFa(a.title || '', b.title || ''));

    const classes = enrolledMainPrograms.map((prog) => {
      const matchingGroups = (rawGroups || []).filter((g) => {
        if (!g || g.isDeleted === true) return false;
        if (!groupMatchesProgram(g, prog)) return false;
        const ownerId = String(g.ownerStudentId || '').trim().toLowerCase();
        if (ownerId && identity.candidates.includes(ownerId)) return true;
        const members = Array.isArray(g.memberStudentIds)
          ? g.memberStudentIds.map((x: any) => String(x || '').trim().toLowerCase())
          : [];
        return members.some((m: string) => identity.candidates.includes(m));
      });

      // Student's personal record (ownerStudentId match) always takes precedence over legacy shared groups
      const personalGroups = matchingGroups
        .filter((g) => g.ownerStudentId && identity.candidates.includes(String(g.ownerStudentId).trim().toLowerCase()))
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));

      const legacyGroups = matchingGroups
        .filter((g) => !g.ownerStudentId)
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));

      const chosenGroup = personalGroups[0] || legacyGroups[0] || null;
      const isLegacy = Boolean(chosenGroup && !chosenGroup.ownerStudentId);

      let discussionStatus: 'partners' | 'not_discussing' | 'unset' = 'unset';
      let partners: Array<{ id: string; name: string }> = [];
      let externalMembers: string[] = [];

      if (chosenGroup) {
        if (chosenGroup.discussionStatus === 'not_discussing') {
          discussionStatus = 'not_discussing';
        } else {
          const selfLowerSet = new Set(identity.candidates);
          const rawMemberIds: string[] = Array.isArray(chosenGroup.memberStudentIds)
            ? chosenGroup.memberStudentIds.map((x: any) => String(x || '').trim()).filter(Boolean)
            : [];
          const partnerIds = Array.from(
            new Set(rawMemberIds.filter((id) => !selfLowerSet.has(id.toLowerCase())))
          );
          partners = partnerIds
            .map((pid) => {
              const st = studentMap.get(pid);
              if (!st) return null;
              return { id: String(st.id), name: String(st.name || st.fullName || 'طلبه').trim() };
            })
            .filter((x): x is { id: string; name: string } => Boolean(x))
            .sort((a, b) => compareTitlesFa(a.name, b.name));

          externalMembers = Array.isArray(chosenGroup.externalMembers)
            ? Array.from(
                new Set(
                  chosenGroup.externalMembers
                    .map((x: any) => String(x || '').trim())
                    .filter(Boolean)
                )
              )
            : [];

          if (partners.length > 0 || externalMembers.length > 0) {
            discussionStatus = 'partners';
          } else {
            discussionStatus = 'not_discussing';
          }
        }
      }

      return {
        id: String(prog.id),
        title: String(prog.title || '').trim(),
        teacher: String(prog.teacher || '').trim(),
        time: String(prog.time || '').trim(),
        days: Array.isArray(prog.days) ? prog.days : (prog.day ? [prog.day] : []),
        grade: String(prog.grade || '').trim(),
        subjectCategory: String(prog.subjectCategory || '').trim(),
        discussionStatus,
        partners,
        externalMembers,
        isLegacy,
        updatedAt: chosenGroup?.updatedAt || chosenGroup?.createdAt || null,
      };
    });

    return res.json({
      success: true,
      student: {
        id: identity.studentId,
        name: identity.studentName,
        grade: String(selfStudent?.grade || caller.gradeLabel || '').trim(),
      },
      classes,
    });
  } catch (err) {
    logger.error('[discussionRoutes] Error in GET /my-state:', err);
    return res.status(500).json({ success: false, message: 'خطا در دریافت اطلاعات گروه‌های بحثی شما.' });
  }
});

// GET /api/discussion/class-candidates/:programId
// Strictly verifies caller is enrolled in this active main class and returns ONLY minimal { id, name } of classmates.
router.get('/class-candidates/:programId', async (req: Request, res: Response) => {
  const caller = await getCallerUser(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'احراز هویت الزامی است.' });
  }

  const programId = String(req.params.programId || '').trim();
  if (!programId) {
    return res.status(400).json({ success: false, message: 'شناسه کلاس نامعتبر است.' });
  }

  try {
    const identity = await resolveAuthoritativeStudentIdentity(caller);
    const [rawPrograms, rawEnrollments, rawCourseEnrollments, rawStudents] = await Promise.all([
      fetchRawCollectionData('programs'),
      fetchRawCollectionData('enrollments'),
      fetchRawCollectionData('course_enrollments'),
      fetchRawCollectionData('students'),
    ]);

    const program = (rawPrograms || []).find((p) => String(p?.id || '').trim() === programId);
    if (!program || !isActiveMainProgram(program)) {
      return res.status(404).json({ success: false, message: 'کلاس اصلی مورد نظر یافت نشد.' });
    }

    const allEnrollments = [...(rawEnrollments || []), ...(rawCourseEnrollments || [])];
    if (!isStudentEnrolledInProgram(program, identity.candidates, allEnrollments)) {
      return res.status(403).json({ success: false, message: 'شما در این کلاس ثبت‌نام نیستید.' });
    }

    const enrolledStudents = getProgramEnrolledActiveStudents(program, rawStudents || [], allEnrollments);
    const selfLowerSet = new Set(identity.candidates);

    const classmates = enrolledStudents
      .filter((st) => {
        const sid = String(st.id || '').trim().toLowerCase();
        const sCode = String(st.studentCode || '').trim().toLowerCase();
        const sNat = String(st.nationalId || st.nationalCode || '').trim().toLowerCase();
        return !(selfLowerSet.has(sid) || (sCode && selfLowerSet.has(sCode)) || (sNat && selfLowerSet.has(sNat)));
      })
      .map((st) => ({
        id: String(st.id),
        name: String(st.name || st.fullName || 'طلبه').trim(),
      }));

    return res.json({
      success: true,
      programId,
      candidates: classmates,
    });
  } catch (err) {
    logger.error('[discussionRoutes] Error in GET /class-candidates:', err);
    return res.status(500).json({ success: false, message: 'خطا در دریافت لیست هم‌کلاسی‌ها.' });
  }
});

// PUT /api/discussion/my-selection
// Saves/updates the caller student's own discussion partner selection (or "not_discussing") for ONE enrolled main class.
// Writes to a student-owned record without overwriting or deleting legacy shared admin groups.
router.put('/my-selection', async (req: Request, res: Response) => {
  const caller = await getCallerUser(req);
  if (!caller) {
    return res.status(401).json({ success: false, message: 'احراز هویت الزامی است.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const programId = String(body.programId || '').trim();
  const status = body.status === 'not_discussing' ? 'not_discussing' : body.status === 'partners' ? 'partners' : null;

  if (!programId || !status) {
    return res.status(400).json({ success: false, message: 'اطلاعات ارسالی نامعتبر است.' });
  }

  try {
    const identity = await resolveAuthoritativeStudentIdentity(caller);
    if (!identity.studentId) {
      return res.status(403).json({ success: false, message: 'پروفایل طلبه برای حساب کاربری شما یافت نشد.' });
    }

    const [rawPrograms, rawEnrollments, rawCourseEnrollments, rawStudents, rawGroups] =
      await Promise.all([
        fetchRawCollectionData('programs'),
        fetchRawCollectionData('enrollments'),
        fetchRawCollectionData('course_enrollments'),
        fetchRawCollectionData('students'),
        fetchRawCollectionData('discussion_groups'),
      ]);

    const program = (rawPrograms || []).find((p) => String(p?.id || '').trim() === programId);
    if (!program || !isActiveMainProgram(program)) {
      return res.status(404).json({ success: false, message: 'کلاس اصلی مورد نظر یافت نشد.' });
    }

    const allEnrollments = [...(rawEnrollments || []), ...(rawCourseEnrollments || [])];
    if (!isStudentEnrolledInProgram(program, identity.candidates, allEnrollments)) {
      return res.status(403).json({ success: false, message: 'شما مجاز به ثبت هم‌بحثی برای کلاسی که در آن ثبت‌نام نیستید، نمی‌باشید.' });
    }

    const enrolledStudents = getProgramEnrolledActiveStudents(program, rawStudents || [], allEnrollments);
    const validClassmateMap = new Map<string, any>();
    for (const st of enrolledStudents) {
      validClassmateMap.set(String(st.id), st);
    }

    let validPartnerIds: string[] = [];
    let sanitizedExternals: string[] = [];

    if (status === 'partners') {
      const requestedIds: string[] = Array.isArray(body.partnerStudentIds)
        ? Array.from(
            new Set<string>(
              body.partnerStudentIds
                .map((x: any) => String(x || '').trim())
                .filter((id: string) => id && id !== identity.studentId)
            )
          )
        : [];

      const invalidId = requestedIds.find((id) => !validClassmateMap.has(id));
      if (invalidId) {
        return res.status(400).json({
          success: false,
          message: 'یکی از هم‌بحثی‌های انتخاب‌شده در این کلاس ثبت‌نام نیست.',
        });
      }
      validPartnerIds = requestedIds;

      sanitizedExternals = Array.isArray(body.externalMembers)
        ? Array.from(
            new Set<string>(
              body.externalMembers
                .map((x: any) => String(x || '').trim().slice(0, 80))
                .filter(Boolean)
            )
          ).slice(0, 10)
        : [];
    }

    const effectiveStatus: 'partners' | 'not_discussing' =
      status === 'partners' && (validPartnerIds.length > 0 || sanitizedExternals.length > 0)
        ? 'partners'
        : 'not_discussing';

    const docId = `stu_disc_${getSafeDocIdSegment(program.id)}_${getSafeDocIdSegment(identity.studentId)}`;
    const existingOwnDoc = (rawGroups || []).find((g) => String(g?.id || '') === docId);
    const selfStudent = (rawStudents || []).find((s) => String(s?.id || '') === identity.studentId);
    const now = new Date().toISOString();

    const record = {
      id: docId,
      title:
        effectiveStatus === 'partners'
          ? `مباحثه ${String(program.title || '').trim()} (${identity.studentName})`
          : `بدون مباحثه / نامشخص - ${String(program.title || '').trim()} (${identity.studentName})`,
      subject: String(program.subjectCategory || program.title || '').trim(),
      subjects: [String(program.subjectCategory || program.title || '').trim()].filter(Boolean),
      grade: String(program.grade || selfStudent?.grade || caller.gradeLabel || '').trim(),
      programId: String(program.id),
      programIds: [String(program.id)],
      programTitle: String(program.title || '').trim(),
      programTitles: [String(program.title || '').trim()],
      memberStudentIds: [identity.studentId, ...validPartnerIds],
      externalMembers: sanitizedExternals,
      ownerStudentId: identity.studentId,
      discussionStatus: effectiveStatus,
      createdAt: existingOwnDoc?.createdAt || now,
      updatedAt: now,
    };

    const saveRes = await serverSaveDoc('discussion_groups', record, caller);
    if (!saveRes.success) {
      logger.error('[discussionRoutes] Failed saving student selection:', saveRes.error);
      return res.status(500).json({ success: false, message: 'خطا در ذخیره‌سازی انتخاب هم‌بحثی.' });
    }

    const partners = validPartnerIds
      .map((pid) => {
        const st = validClassmateMap.get(pid);
        return st ? { id: String(st.id), name: String(st.name || st.fullName || 'طلبه').trim() } : null;
      })
      .filter((x): x is { id: string; name: string } => Boolean(x))
      .sort((a, b) => compareTitlesFa(a.name, b.name));

    return res.json({
      success: true,
      selection: {
        programId: String(program.id),
        discussionStatus: effectiveStatus,
        partners,
        externalMembers: sanitizedExternals,
        updatedAt: now,
      },
    });
  } catch (err) {
    logger.error('[discussionRoutes] Error in PUT /my-selection:', err);
    return res.status(500).json({ success: false, message: 'خطا در ثبت هم‌بحثی.' });
  }
});

export default router;
