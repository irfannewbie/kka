import { DEFAULT_ADMIN_TOKEN } from '../../src/config/defaultAdminToken';
import { findStudentForLogin } from '../../server/studentLogin';

const LOGIN_WINDOW_MS = 5 * 60_000;
const LOGIN_ATTEMPT_LIMIT = 20;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getSessionSecret(): string {
  const environment = typeof process === 'undefined' ? {} : process.env;
  const adminToken = environment.ADMIN_API_TOKEN?.trim() || DEFAULT_ADMIN_TOKEN;
  return environment.STUDENT_SESSION_SECRET?.trim() || `${adminToken}:student-session`;
}

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function createLoginSession(claims: {
  studentId: string;
  className: string;
  attendanceNo: number;
  nis: string;
  name: string;
}): Promise<{ token: string; expiresAt: number }> {
  const expiresAt = Date.now() + 6 * 60 * 60 * 1000;
  const payload = encodeBase64Url(
    new TextEncoder().encode(JSON.stringify({ ...claims, expiresAt }))
  );
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(getSessionSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = encodeBase64Url(
    new Uint8Array(
      await crypto.subtle.sign(
        'HMAC',
        key,
        new TextEncoder().encode(payload)
      )
    )
  );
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

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  headers: HeadersInit = {}
): Response {
  return Response.json(body, { status, headers });
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return jsonResponse(
        405,
        { success: false, message: 'Metode permintaan tidak didukung.' },
        { Allow: 'POST' }
      );
    }

    const clientIp =
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip') ||
      'unknown';
    const rateLimit = checkLoginLimit(clientIp);
    const rateLimitHeaders = {
      'X-RateLimit-Limit': String(LOGIN_ATTEMPT_LIMIT),
      'X-RateLimit-Remaining': String(rateLimit.remaining),
    };
    if (!rateLimit.allowed) {
      const retryAfter = Math.max(
        1,
        Math.ceil((rateLimit.resetAt - Date.now()) / 1000)
      );
      return jsonResponse(
        429,
        {
          success: false,
          message: 'Terlalu banyak percobaan login. Tunggu beberapa menit lalu coba lagi.',
        },
        { ...rateLimitHeaders, 'Retry-After': String(retryAfter) }
      );
    }

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = await request.json();
      body =
        parsed && typeof parsed === 'object'
          ? (parsed as Record<string, unknown>)
          : {};
    } catch {
      return jsonResponse(
        400,
        { success: false, message: 'Format permintaan tidak valid.' },
        rateLimitHeaders
      );
    }

    const className = body.className;
    const attendanceNo = body.attendanceNo;
    const nipd = typeof body.nipd === 'string' ? body.nipd.trim() : '';

    if (
      !className ||
      attendanceNo === undefined ||
      attendanceNo === null ||
      !nipd
    ) {
      return jsonResponse(
        400,
        { success: false, message: 'Kelas, nomor absen, dan NIPD wajib diisi.' },
        rateLimitHeaders
      );
    }

    const student = findStudentForLogin(className, attendanceNo, nipd);
    if (!student) {
      return jsonResponse(
        401,
        {
          success: false,
          message: 'Kombinasi kelas, nomor absen, dan NIPD tidak cocok.',
        },
        rateLimitHeaders
      );
    }

    const session = await createLoginSession({
      studentId: student.id,
      className: student.className,
      attendanceNo: Number(student.attendanceNo),
      nis: student.nis,
      name: student.name,
    });

    return jsonResponse(
      200,
      {
        success: true,
        token: session.token,
        expiresAt: session.expiresAt,
        student,
      },
      rateLimitHeaders
    );
  },
};
