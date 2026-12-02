import { createHmac } from 'node:crypto';
import { DEFAULT_ADMIN_TOKEN } from '../../src/config/defaultAdminToken';
import { findStudentForLogin } from '../../server/studentLogin';

interface LoginRequest {
  method?: string;
  body?: unknown;
  headers: { 'x-forwarded-for'?: string | string[] };
  socket: { remoteAddress?: string };
}

interface LoginResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(payload: string): unknown;
}

const LOGIN_WINDOW_MS = 5 * 60_000;
const LOGIN_ATTEMPT_LIMIT = 20;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getSessionSecret(): string {
  const environment = process.env;
  const adminToken = environment.ADMIN_API_TOKEN?.trim() || DEFAULT_ADMIN_TOKEN;
  return environment.STUDENT_SESSION_SECRET?.trim() || `${adminToken}:student-session`;
}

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
  const signature = createHmac('sha256', getSessionSecret())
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

function sendJson(
  response: LoginResponse,
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
): void {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  for (const [name, value] of Object.entries(headers)) {
    response.setHeader(name, value);
  }
  response.end(JSON.stringify(body));
}

export default function handler(req: LoginRequest, res: LoginResponse): void {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, {
      success: false,
      message: 'Metode permintaan tidak didukung.',
    });
    return;
  }

  const forwardedFor = req.headers['x-forwarded-for'];
  const clientIp =
    (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)
      ?.split(',')[0]
      .trim() ||
    req.socket.remoteAddress ||
    'unknown';
  const rateLimit = checkLoginLimit(clientIp);
  const rateLimitHeaders = {
    'X-RateLimit-Limit': String(LOGIN_ATTEMPT_LIMIT),
    'X-RateLimit-Remaining': String(rateLimit.remaining),
  };
  if (!rateLimit.allowed) {
    const retryAfter = Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000));
    sendJson(
      res,
      429,
      {
        success: false,
        message: 'Terlalu banyak percobaan login. Tunggu beberapa menit lalu coba lagi.',
      },
      { ...rateLimitHeaders, 'Retry-After': String(retryAfter) }
    );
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
    sendJson(
      res,
      400,
      { success: false, message: 'Kelas, nomor absen, dan NIPD wajib diisi.' },
      rateLimitHeaders
    );
    return;
  }

  const student = findStudentForLogin(className, attendanceNo, nipd);
  if (!student) {
    sendJson(
      res,
      401,
      {
        success: false,
        message: 'Kombinasi kelas, nomor absen, dan NIPD tidak cocok.',
      },
      rateLimitHeaders
    );
    return;
  }

  const session = createLoginSession({
    studentId: student.id,
    className: student.className,
    attendanceNo: Number(student.attendanceNo),
    nis: student.nis,
    name: student.name,
  });

  sendJson(
    res,
    200,
    {
      success: true,
      token: session.token,
      expiresAt: session.expiresAt,
      student,
    },
    rateLimitHeaders
  );
}
