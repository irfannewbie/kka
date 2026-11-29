import { describe, expect, it } from 'vitest';
import { ALL_STUDENTS_DATABASE } from '../src/data/studentsAll';
import { verifyStudentSessionToken } from './security';
import handler from '../api/students/login';

function invokeHandler(method: string, body?: unknown) {
  const request = { method, body };
  const response = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    payload: undefined as unknown,
    setHeader(name: string, value: string) {
      this.headers[name] = value;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.payload = payload;
      return this;
    },
  };

  handler(request as never, response as never);
  return response;
}

describe('Vercel student login function', () => {
  it('returns a signed student session for valid roster details', () => {
    const student = ALL_STUDENTS_DATABASE.find((item) => item.status === 'Aktif');
    expect(student).toBeDefined();

    const response = invokeHandler('POST', {
      className: student?.className,
      attendanceNo: student?.attendanceNo,
      nipd: student?.nis,
    });
    const payload = response.payload as { success: boolean; token: string };

    expect(response.statusCode).toBe(200);
    expect(payload.success).toBe(true);
    expect(verifyStudentSessionToken(payload.token)?.studentId).toBe(student?.id);
  });

  it('rejects invalid credentials with a JSON error', () => {
    const response = invokeHandler('POST', {
      className: 'Kelas 8A',
      attendanceNo: '1',
      nipd: 'not-a-student',
    });

    expect(response.statusCode).toBe(401);
    expect(response.payload).toMatchObject({
      success: false,
      message: 'Kombinasi kelas, nomor absen, dan NIPD tidak cocok.',
    });
  });

  it('rejects missing fields and unsupported methods with JSON errors', () => {
    const missingFields = invokeHandler('POST', {});
    expect(missingFields.statusCode).toBe(400);
    expect(missingFields.payload).toMatchObject({ success: false });

    const unsupportedMethod = invokeHandler('GET');
    expect(unsupportedMethod.statusCode).toBe(405);
    expect(unsupportedMethod.headers.Allow).toBe('POST');
    expect(unsupportedMethod.payload).toMatchObject({ success: false });
  });
});
