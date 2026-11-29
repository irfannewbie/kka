import { ALL_STUDENTS_DATABASE } from '../src/data/studentsAll';
import type { Student } from '../src/types';

export function normalizeStudentClassName(value: unknown): string {
  const normalized = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/^KELAS\s*/i, '')
    .replace(/^VII\s*/i, '7')
    .replace(/^VIII\s*/i, '8')
    .replace(/[^0-9A-Z]/g, '');
  return normalized ? `Kelas ${normalized}` : '';
}

export function findStudentForLogin(
  classNameValue: unknown,
  attendanceNoValue: unknown,
  nipdValue: unknown
): Student | null {
  const rawAttendanceNo =
    typeof attendanceNoValue === 'number' ||
    (typeof attendanceNoValue === 'string' && attendanceNoValue.trim() !== '')
      ? attendanceNoValue
      : null;
  const className = normalizeStudentClassName(classNameValue);
  const attendanceNo = Number(rawAttendanceNo);
  const nipd = typeof nipdValue === 'string' ? nipdValue.trim() : '';

  if (
    !className ||
    className.length > 32 ||
    rawAttendanceNo === null ||
    !Number.isFinite(attendanceNo) ||
    !nipd ||
    nipd.length > 32
  ) {
    return null;
  }

  return (
    ALL_STUDENTS_DATABASE.find(
      (student) =>
        student.status === 'Aktif' &&
        normalizeStudentClassName(student.className) === className &&
        Number(student.attendanceNo) === attendanceNo &&
        String(student.nis).trim() === nipd
    ) || null
  );
}
