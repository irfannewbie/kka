import { ALL_STUDENTS_DATABASE } from '../data/studentsAll';
import type { Student } from '../types';

export interface StudentSession {
  student: Student;
  token: string;
  expiresAt: number;
  avatarSeed?: string;
  gradeLevel: '7' | '8';
}

export function getStudentGrade(className: string): '7' | '8' | null {
  const normalized = normalizeClassName(className);
  if (/^Kelas\s*7/.test(normalized)) return '7';
  if (/^Kelas\s*8/.test(normalized)) return '8';
  return null;
}

const STORAGE_KEY = 'smpn1wedi_student_session_v1';

export function normalizeClassName(value: string): string {
  const normalized = value
    .trim()
    .toUpperCase()
    .replace(/^KELAS\s*/i, '')
    .replace(/^VII\s*/i, '7')
    .replace(/^VIII\s*/i, '8')
    .replace(/[^0-9A-Z]/g, '');
  return normalized ? `Kelas ${normalized}` : '';
}

export function findStudentLogin(
  className: string,
  attendanceNo: string | number,
  nipd: string
): Student | null {
  const normalizedClass = normalizeClassName(className);
  const normalizedAttendance = String(attendanceNo).replace(/^0+/, '') || '0';
  const normalizedNipd = nipd.trim();

  return (
    ALL_STUDENTS_DATABASE.find((student) => {
      const studentClass = normalizeClassName(student.className);
      const studentAttendance =
        String(student.attendanceNo || '').replace(/^0+/, '') || '0';
      return (
        student.status === 'Aktif' &&
        studentClass === normalizedClass &&
        studentAttendance === normalizedAttendance &&
        String(student.nis).trim() === normalizedNipd
      );
    }) || null
  );
}

export function saveStudentSession(session: StudentSession): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function getStudentSession(): StudentSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as StudentSession;
    if (!session.token || !session.student || Date.now() >= session.expiresAt) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return {
      ...session,
      gradeLevel: getStudentGrade(session.student.className) || session.gradeLevel || '8',
    };
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export function clearStudentSession(): void {
  localStorage.removeItem(STORAGE_KEY);
}
