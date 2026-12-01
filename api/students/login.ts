import { createHmac } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { DEFAULT_ADMIN_TOKEN } from '../../src/config/defaultAdminToken';
import { findStudentForLogin } from '../../server/studentLogin';

interface LoginRequest extends IncomingMessage {
  body?: unknown;
}

interface LoginResponse extends ServerResponse {
  status(code: number): this;
  json(body: unknown): this;
}

const LOGIN_WINDOW_MS = 5 * 60_000;
const LOGIN_ATTEMPT_LIMIT = 20;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const sessionSecret =
  process.env.STUDENT_SESSION_SECRET?.trim() ||
  `${process.env.ADMIN_API_TOKEN?.trim() || DEFAULT_ADMIN_TOKEN}:student-session`;

function createLoginSession(claims: {
  studentId: string;
  className: string;
  attendanceNo: number;
  nis: string;
  name: string;
}): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + 6 * 60 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ ...claims, expiresAt }),
    'utf8'
  ).toString('base64url');
  const signature = createHmac('sha256', sessionSecret)
    .update(payload)
    .digest('base64url');
  return { token: `${payload}.${signature}`, expiresAt };
}

function checkLoginLimit(key: string): {
  allowed: boolean;
  remaining: number;
  resetAt: number;
} {
  const now = Date.now();
  for (const [attemptKey, bucket] of loginAttempts) {
    if (bucket.resetAt <= now) loginAttempts.delete(attemptKey);
  }

  const bucket = loginAttempts.get(key);
  if (!bucket) {
    const newBucket = { count: 1, resetAt: now + LOGIN_WINDOW_MS };
    loginAttempts.set(key, newBucket);
    return {
      allowed: true,
      remaining: LOGIN_ATTEMPT_LIMIT - 1,
      resetAt: newBucket.resetAt,
    };
  }

  bucket.count += 1;
  return {
    allowed: bucket.count <= LOGIN_ATTEMPT_LIMIT,
    remaining: Math.max(0, LOGIN_ATTEMPT_LIMIT - bucket.count),
    resetAt: bucket.resetAt,
  };
}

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
  const rateLimit = checkLoginLimit(clientIp);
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

  const session = createLoginSession({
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
