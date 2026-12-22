import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  buildClearSessionCookie,
  buildSessionCookie,
  generateSessionToken,
  hashPassword,
  parseCookie,
  sanitizeDisplayName,
  sha256Hex,
  validateEmail,
  validatePassword,
  verifyPassword,
} from './auth';
import type { AuthUser, D1PreparedStatement, Env, UserRow } from './types';

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

const MAX_BODY_BYTES = 5 * 1024 * 1024; // 5 MB safety limit for bulk backup imports
const MAX_BATCH_ITEMS = 500;

function jsonResponse(
  body: unknown,
  status: number = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...JSON_HEADERS,
      ...extraHeaders,
    },
  });
}

function logEvent(level: 'info' | 'warn' | 'error', event: string, meta?: Record<string, unknown>): void {
  const payload = JSON.stringify({
    level,
    event,
    ts: new Date().toISOString(),
    ...meta,
  });
  if (level === 'error') {
    console.error(payload);
  } else if (level === 'warn') {
    console.warn(payload);
  } else {
    console.log(payload);
  }
}

function toAuthUser(row: Pick<UserRow, 'id' | 'email' | 'display_name' | 'created_at'>): AuthUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    createdAt: row.created_at,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) {
    return true;
  }
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function readJsonBody(request: Request): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  const contentLength = request.headers.get('Content-Length');
  if (contentLength) {
    const parsedLen = Number.parseInt(contentLength, 10);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_BODY_BYTES) {
      return {
        ok: false,
        response: jsonResponse({ error: 'Request body too large.' }, 413),
      };
    }
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: jsonResponse({ error: 'Request body too large.' }, 413),
    };
  }
  if (!text.trim()) {
    return { ok: true, data: {} };
  }
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ error: 'Invalid JSON body.' }, 400),
    };
  }
}

async function getAuthenticatedUser(
  request: Request,
  env: Env,
): Promise<{ user: AuthUser; tokenHash: string } | null> {
  const token = parseCookie(request.headers.get('Cookie'), SESSION_COOKIE_NAME);
  if (!token) {
    return null;
  }
  const tokenHash = await sha256Hex(token);
  const nowIso = new Date().toISOString();

  const row = await env.DB.prepare(
    `SELECT u.id, u.email, u.display_name, u.created_at, s.expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<
      Pick<UserRow, 'id' | 'email' | 'display_name' | 'created_at'> & {
        expires_at: string;
      }
    >();

  if (!row) {
    return null;
  }
  if (row.expires_at <= nowIso) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
      .bind(tokenHash)
      .run();
    return null;
  }

  return { user: toAuthUser(row), tokenHash };
}

async function createSession(env: Env, userId: string): Promise<string> {
  const token = generateSessionToken();
  const tokenHash = await sha256Hex(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);

  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  )
    .bind(tokenHash, userId, now.toISOString(), expiresAt.toISOString())
    .run();

  return token;
}

function parseJsonColumn<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function getRecordId(record: unknown): string | null {
  if (!isRecord(record) || typeof record.id !== 'string') {
    return null;
  }
  const id = record.id.trim();
  return id.length > 0 && id.length <= 200 ? id : null;
}

function getUpdatedAt(record: Record<string, unknown>): string {
  return typeof record.updatedAt === 'string' && record.updatedAt.trim()
    ? record.updatedAt.trim()
    : new Date().toISOString();
}

async function runChunkedBatch(
  env: Env,
  statements: D1PreparedStatement[],
): Promise<void> {
  for (let i = 0; i < statements.length; i += MAX_BATCH_ITEMS) {
    const chunk = statements.slice(i, i + MAX_BATCH_ITEMS);
    if (chunk.length > 0) {
      await env.DB.batch(chunk);
    }
  }
}

type SyncedTable = 'user_problems' | 'user_java_tricks' | 'user_python_tricks';

async function handleEntityUpsert(
  request: Request,
  env: Env,
  userId: string,
  table: SyncedTable,
  pathId: string,
): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  if (!isRecord(body.data)) {
    return jsonResponse({ error: 'Expected a JSON object.' }, 400);
  }
  const record = { ...body.data, id: pathId };
  const updatedAt = getUpdatedAt(record);
  await env.DB.prepare(
    `INSERT INTO ${table} (user_id, id, data_json, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
  )
    .bind(userId, pathId, JSON.stringify(record), updatedAt)
    .run();
  return jsonResponse({ ok: true, id: pathId });
}

async function handleEntityBulk(
  request: Request,
  env: Env,
  userId: string,
  table: SyncedTable,
  arrayKey: 'problems' | 'tricks',
): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  if (!isRecord(body.data) || !Array.isArray(body.data[arrayKey])) {
    return jsonResponse({ error: `Expected { "${arrayKey}": [...] }.` }, 400);
  }
  const items = body.data[arrayKey] as unknown[];
  const replace = body.data.replace === true;
  const statements: D1PreparedStatement[] = [];

  if (replace) {
    statements.push(
      env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ?`).bind(userId),
    );
  }

  let count = 0;
  for (const item of items) {
    const id = getRecordId(item);
    if (!id || !isRecord(item)) {
      return jsonResponse({ error: `Invalid item in "${arrayKey}" (missing id).` }, 400);
    }
    const updatedAt = getUpdatedAt(item);
    statements.push(
      env.DB.prepare(
        `INSERT INTO ${table} (user_id, id, data_json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
      ).bind(userId, id, JSON.stringify(item), updatedAt),
    );
    count += 1;
  }

  await runChunkedBatch(env, statements);
  return jsonResponse({ ok: true, count });
}

async function handleEntityDeleteOne(
  env: Env,
  userId: string,
  table: SyncedTable,
  pathId: string,
): Promise<Response> {
  await env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ? AND id = ?`)
    .bind(userId, pathId)
    .run();
  return jsonResponse({ ok: true, id: pathId });
}

async function handleEntityClear(
  env: Env,
  userId: string,
  table: SyncedTable,
): Promise<Response> {
  await env.DB.prepare(`DELETE FROM ${table} WHERE user_id = ?`)
    .bind(userId)
    .run();
  return jsonResponse({ ok: true });
}

function decodeSegment(raw: string): string | null {
  try {
    const decoded = decodeURIComponent(raw).trim();
    return decoded.length > 0 && decoded.length <= 200 ? decoded : null;
  } catch {
    return null;
  }
}

async function handleApiRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const isSecure = url.protocol === 'https:';

  if (method !== 'GET' && method !== 'HEAD' && !isSameOrigin(request)) {
    return jsonResponse({ error: 'Cross-origin request blocked.' }, 403);
  }

  if (path === '/api/health' && method === 'GET') {
    return jsonResponse({ ok: true, storage: 'cloudflare-d1' });
  }

  if (path === '/api/auth/me' && method === 'GET') {
    const auth = await getAuthenticatedUser(request, env);
    return jsonResponse({ cloudEnabled: true, user: auth ? auth.user : null });
  }

  if (path === '/api/auth/register' && method === 'POST') {
    const body = await readJsonBody(request);
    if (!body.ok) return body.response;
    if (!isRecord(body.data)) {
      return jsonResponse({ error: 'Invalid request body.' }, 400);
    }

    const email = validateEmail(body.data.email);
    if (!email) {
      return jsonResponse({ error: 'Enter a valid email address.' }, 400);
    }
    const password = validatePassword(body.data.password);
    if (!password) {
      return jsonResponse(
        { error: 'Password must be between 8 and 128 characters.' },
        400,
      );
    }
    const displayName = sanitizeDisplayName(body.data.displayName);

    const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?')
      .bind(email)
      .first<{ id: string }>();
    if (existing) {
      return jsonResponse({ error: 'An account with this email already exists.' }, 409);
    }

    const userId = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const { saltHex, hashHex } = await hashPassword(password);

    try {
      await env.DB.prepare(
        'INSERT INTO users (id, email, display_name, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      )
        .bind(userId, email, displayName, hashHex, saltHex, createdAt)
        .run();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('unique')) {
        return jsonResponse({ error: 'An account with this email already exists.' }, 409);
      }
      throw err;
    }

    const token = await createSession(env, userId);
    const user: AuthUser = { id: userId, email, displayName, createdAt };
    logEvent('info', 'auth.register', { userId });

    return jsonResponse(
      { user },
      201,
      { 'Set-Cookie': buildSessionCookie(token, isSecure) },
    );
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const body = await readJsonBody(request);
    if (!body.ok) return body.response;
    if (!isRecord(body.data)) {
      return jsonResponse({ error: 'Invalid request body.' }, 400);
    }

    const email = validateEmail(body.data.email);
    const password = typeof body.data.password === 'string' ? body.data.password : '';
    if (!email || !password) {
      return jsonResponse({ error: 'Invalid email or password.' }, 401);
    }

    const row = await env.DB.prepare(
      'SELECT id, email, display_name, password_hash, password_salt, created_at FROM users WHERE email = ?',
    )
      .bind(email)
      .first<UserRow>();

    if (!row) {
      logEvent('warn', 'auth.login_failed', { reason: 'not_found' });
      return jsonResponse({ error: 'Invalid email or password.' }, 401);
    }

    const ok = await verifyPassword(password, row.password_salt, row.password_hash);
    if (!ok) {
      logEvent('warn', 'auth.login_failed', { userId: row.id, reason: 'bad_password' });
      return jsonResponse({ error: 'Invalid email or password.' }, 401);
    }

    const token = await createSession(env, row.id);
    logEvent('info', 'auth.login', { userId: row.id });

    return jsonResponse(
      { user: toAuthUser(row) },
      200,
      { 'Set-Cookie': buildSessionCookie(token, isSecure) },
    );
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    const token = parseCookie(request.headers.get('Cookie'), SESSION_COOKIE_NAME);
    if (token) {
      const tokenHash = await sha256Hex(token);
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?')
        .bind(tokenHash)
        .run();
    }
    return jsonResponse(
      { ok: true },
      200,
      { 'Set-Cookie': buildClearSessionCookie(isSecure) },
    );
  }

  // All routes below require an authenticated session
  const auth = await getAuthenticatedUser(request, env);
  if (!auth) {
    return jsonResponse({ error: 'Authentication required.' }, 401);
  }
  const userId = auth.user.id;

  if (path === '/api/state' && method === 'GET') {
    const [probRes, javaRes, pyRes, settingsRes, calRes] = await env.DB.batch<{
      data_json: string;
    }>([
      env.DB.prepare('SELECT data_json FROM user_problems WHERE user_id = ?').bind(userId),
      env.DB.prepare('SELECT data_json FROM user_java_tricks WHERE user_id = ?').bind(userId),
      env.DB.prepare('SELECT data_json FROM user_python_tricks WHERE user_id = ?').bind(userId),
      env.DB.prepare('SELECT data_json FROM user_settings WHERE user_id = ?').bind(userId),
      env.DB.prepare('SELECT data_json FROM user_calendar_events WHERE user_id = ?').bind(userId),
    ]);

    const problems = probRes.results
      .map((r) => parseJsonColumn<unknown>(r.data_json))
      .filter((x) => x !== null);
    const javaTricks = javaRes.results
      .map((r) => parseJsonColumn<unknown>(r.data_json))
      .filter((x) => x !== null);
    const pythonTricks = pyRes.results
      .map((r) => parseJsonColumn<unknown>(r.data_json))
      .filter((x) => x !== null);
    const settingsRow = settingsRes.results[0];
    const settings = settingsRow
      ? parseJsonColumn<Record<string, unknown>>(settingsRow.data_json)
      : null;
    const calendarEvents = calRes.results
      .map((r) => parseJsonColumn<unknown>(r.data_json))
      .filter((x) => x !== null);

    return jsonResponse({
      problems,
      javaTricks,
      pythonTricks,
      settings,
      calendarEvents,
    });
  }

  // Problems
  if (path === '/api/problems/bulk' && method === 'POST') {
    return handleEntityBulk(request, env, userId, 'user_problems', 'problems');
  }
  if (path === '/api/problems' && method === 'DELETE') {
    return handleEntityClear(env, userId, 'user_problems');
  }
  if (path.startsWith('/api/problems/')) {
    const id = decodeSegment(path.slice('/api/problems/'.length));
    if (!id) return jsonResponse({ error: 'Invalid problem id.' }, 400);
    if (method === 'PUT') {
      return handleEntityUpsert(request, env, userId, 'user_problems', id);
    }
    if (method === 'DELETE') {
      return handleEntityDeleteOne(env, userId, 'user_problems', id);
    }
  }

  // Java Tricks
  if (path === '/api/java-tricks/bulk' && method === 'POST') {
    return handleEntityBulk(request, env, userId, 'user_java_tricks', 'tricks');
  }
  if (path === '/api/java-tricks' && method === 'DELETE') {
    return handleEntityClear(env, userId, 'user_java_tricks');
  }
  if (path.startsWith('/api/java-tricks/')) {
    const id = decodeSegment(path.slice('/api/java-tricks/'.length));
    if (!id) return jsonResponse({ error: 'Invalid Java trick id.' }, 400);
    if (method === 'PUT') {
      return handleEntityUpsert(request, env, userId, 'user_java_tricks', id);
    }
    if (method === 'DELETE') {
      return handleEntityDeleteOne(env, userId, 'user_java_tricks', id);
    }
  }

  // Python Tricks
  if (path === '/api/python-tricks/bulk' && method === 'POST') {
    return handleEntityBulk(request, env, userId, 'user_python_tricks', 'tricks');
  }
  if (path === '/api/python-tricks' && method === 'DELETE') {
    return handleEntityClear(env, userId, 'user_python_tricks');
  }
  if (path.startsWith('/api/python-tricks/')) {
    const id = decodeSegment(path.slice('/api/python-tricks/'.length));
    if (!id) return jsonResponse({ error: 'Invalid Python trick id.' }, 400);
    if (method === 'PUT') {
      return handleEntityUpsert(request, env, userId, 'user_python_tricks', id);
    }
    if (method === 'DELETE') {
      return handleEntityDeleteOne(env, userId, 'user_python_tricks', id);
    }
  }

  // Settings
  if (path === '/api/settings' && method === 'PUT') {
    const body = await readJsonBody(request);
    if (!body.ok) return body.response;
    if (!isRecord(body.data)) {
      return jsonResponse({ error: 'Expected settings JSON object.' }, 400);
    }
    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO user_settings (user_id, data_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`,
    )
      .bind(userId, JSON.stringify(body.data), nowIso)
      .run();
    return jsonResponse({ ok: true });
  }

  // Calendar events
  if (path === '/api/calendar-events/bulk' && method === 'POST') {
    const body = await readJsonBody(request);
    if (!body.ok) return body.response;
    if (!isRecord(body.data) || !Array.isArray(body.data.events)) {
      return jsonResponse({ error: 'Expected { "events": [...] }.' }, 400);
    }
    const events = body.data.events as unknown[];
    const replace = body.data.replace === true;
    const replaceSource =
      typeof body.data.replaceSource === 'string'
        ? body.data.replaceSource
        : undefined;

    const statements: D1PreparedStatement[] = [];
    if (replace) {
      statements.push(
        env.DB.prepare('DELETE FROM user_calendar_events WHERE user_id = ?').bind(
          userId,
        ),
      );
    } else if (replaceSource) {
      const existingRes = await env.DB.prepare(
        'SELECT id, data_json FROM user_calendar_events WHERE user_id = ?',
      )
        .bind(userId)
        .all<{ id: string; data_json: string }>();
      for (const row of existingRes.results) {
        const parsed = parseJsonColumn<Record<string, unknown>>(row.data_json);
        if (parsed && parsed.source === replaceSource) {
          statements.push(
            env.DB.prepare(
              'DELETE FROM user_calendar_events WHERE user_id = ? AND id = ?',
            ).bind(userId, row.id),
          );
        }
      }
    }

    for (const ev of events) {
      const id = getRecordId(ev);
      if (!id) {
        return jsonResponse({ error: 'Invalid calendar event (missing id).' }, 400);
      }
      statements.push(
        env.DB.prepare(
          `INSERT INTO user_calendar_events (user_id, id, data_json)
           VALUES (?, ?, ?)
           ON CONFLICT(user_id, id) DO UPDATE SET data_json = excluded.data_json`,
        ).bind(userId, id, JSON.stringify(ev)),
      );
    }

    await runChunkedBatch(env, statements);
    return jsonResponse({ ok: true, count: events.length });
  }
  if (path === '/api/calendar-events' && method === 'DELETE') {
    await env.DB.prepare('DELETE FROM user_calendar_events WHERE user_id = ?')
      .bind(userId)
      .run();
    return jsonResponse({ ok: true });
  }

  return jsonResponse({ error: 'API endpoint not found.' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApiRequest(request, env);
      } catch (err) {
        logEvent('error', 'api.unhandled_error', {
          path: url.pathname,
          method: request.method,
          error: err instanceof Error ? err.message : String(err),
        });
        return jsonResponse({ error: 'Internal server error.' }, 500);
      }
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response('Not found', { status: 404 });
  },
};
