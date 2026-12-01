import { describe, expect, it } from 'vitest';
import { ALL_STUDENTS_DATABASE } from '../src/data/studentsAll';
import { verifyStudentSessionToken } from './security';
import handler from '../api/students/login';

function invokeHandler(method: string, body?: unknown): Promise<Response> {
  return handler.fetch(
    new Request('https://localhost/api/students/login', {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  );
}

describe('Vercel student login function', () => {
  it('returns a signed student session for valid roster details', async () => {
    const student = ALL_STUDENTS_DATABASE.find((item) => item.status === 'Aktif');
    expect(student).toBeDefined();

    const response = await invokeHandler('POST', {
      className: student?.className,
      attendanceNo: student?.attendanceNo,
      nipd: student?.nis,
    });
    const payload = (await response.json()) as { success: boolean; token: string };

    expect(response.status).toBe(200);
    expect(payload.success).toBe(true);
    expect(verifyStudentSessionToken(payload.token)?.studentId).toBe(student?.id);
  });

  it('rejects invalid credentials with a JSON error', async () => {
    const response = await invokeHandler('POST', {
      className: 'Kelas 8A',
      attendanceNo: '1',
      nipd: 'not-a-student',
    });
    const payload = await response.json();

    expect(response.status).toBe(401);
    expect(payload).toMatchObject({
      success: false,
      message: 'Kombinasi kelas, nomor absen, dan NIPD tidak cocok.',
    });
  });

  it('rejects malformed or missing fields and unsupported methods with JSON errors', async () => {
    const malformedJson = await handler.fetch(
      new Request('https://localhost/api/students/login', {
        method: 'POST',
        body: '{',
      })
    );
    expect(malformedJson.status).toBe(400);
    await expect(malformedJson.json()).resolves.toMatchObject({ success: false });

    const missingFields = await invokeHandler('POST', {});
    expect(missingFields.status).toBe(400);
    await expect(missingFields.json()).resolves.toMatchObject({ success: false });

    const unsupportedMethod = await invokeHandler('GET');
    expect(unsupportedMethod.status).toBe(405);
    expect(unsupportedMethod.headers.get('Allow')).toBe('POST');
    await expect(unsupportedMethod.json()).resolves.toMatchObject({ success: false });
  });
});
