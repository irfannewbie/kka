import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  createRateLimiter,
  createStudentSessionToken,
} from '../../server/security';
import { findStudentForLogin } from '../../server/studentLogin';

interface LoginRequest extends IncomingMessage {
  body?: unknown;
}

interface LoginResponse extends ServerResponse {
  status(code: number): this;
  json(body: unknown): this;
}

const loginLimiter = createRateLimiter({
  windowMs: 5 * 60_000,
  max: 20,
  keyPrefix: 'student-login',
});

export default function handler(req: LoginRequest, res: LoginResponse): void {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({
      success: false,
      message: 'Metode permintaan tidak didukung.',
    });
    return;
  }

  const forwardedFor = req.headers?.['x-forwarded-for'];
  const clientIp =
    (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)
      ?.split(',')[0]
      .trim() ||
    req.socket?.remoteAddress ||
    'unknown';
  const rateLimit = loginLimiter.hit(clientIp);
  res.setHeader('X-RateLimit-Limit', '20');
  res.setHeader('X-RateLimit-Remaining', String(rateLimit.remaining));
  if (!rateLimit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    res.status(429).json({
      success: false,
      message: 'Terlalu banyak percobaan login. Tunggu beberapa menit lalu coba lagi.',
    });
    return;
  }

  const body =
    req.body && typeof req.body === 'object'
      ? (req.body as Record<string, unknown>)
      : {};
  const className = body.className;
  const attendanceNo = body.attendanceNo;
  const nipd = typeof body.nipd === 'string' ? body.nipd.trim() : '';

  if (
    !className ||
    attendanceNo === undefined ||
    attendanceNo === null ||
    !nipd
  ) {
    res.status(400).json({
      success: false,
      message: 'Kelas, nomor absen, dan NIPD wajib diisi.',
    });
    return;
  }

  const student = findStudentForLogin(className, attendanceNo, nipd);
  if (!student) {
    res.status(401).json({
      success: false,
      message: 'Kombinasi kelas, nomor absen, dan NIPD tidak cocok.',
    });
    return;
  }

  const session = createStudentSessionToken({
    studentId: student.id,
    className: student.className,
    attendanceNo: Number(student.attendanceNo),
    nis: student.nis,
    name: student.name,
  });

  res.status(200).json({
    success: true,
    token: session.token,
    expiresAt: session.expiresAt,
    student,
  });
}
