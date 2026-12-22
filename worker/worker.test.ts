import { describe, expect, it } from 'vitest';
import worker from './index';
import type { D1Database, D1PreparedStatement, D1Result, Env } from './types';

function createInMemoryD1(): D1Database {
  const users = new Map<string, { id: string; email: string; display_name: string; password_hash: string; password_salt: string; created_at: string }>();
  const sessions = new Map<string, { token_hash: string; user_id: string; created_at: string; expires_at: string }>();
  const tables: Record<string, Map<string, { user_id: string; id: string; data_json: string; updated_at: string }>> = {
    user_problems: new Map(),
    user_java_tricks: new Map(),
    user_python_tricks: new Map(),
    user_calendar_events: new Map(),
  };
  const settings = new Map<string, { user_id: string; data_json: string; updated_at: string }>();

  const key = (userId: string, id: string) => `${userId}::${id}`;

  function exec(sql: string, params: unknown[]): D1Result<Record<string, unknown>> {
    const norm = sql.replace(/\s+/g, ' ').trim();

    if (norm.startsWith('SELECT id FROM users WHERE email = ?')) {
      const email = String(params[0]);
      const found = Array.from(users.values()).find((u) => u.email === email);
      return { success: true, results: found ? [{ id: found.id }] : [] };
    }
    if (norm.startsWith('INSERT INTO users')) {
      const [id, email, display_name, password_hash, password_salt, created_at] = params.map(String);
      if (Array.from(users.values()).some((u) => u.email === email)) {
        throw new Error('UNIQUE constraint failed: users.email');
      }
      users.set(id, { id, email, display_name, password_hash, password_salt, created_at });
      return { success: true, results: [] };
    }
    if (norm.startsWith('SELECT id, email, display_name, password_hash, password_salt, created_at FROM users WHERE email = ?')) {
      const email = String(params[0]);
      const found = Array.from(users.values()).find((u) => u.email === email);
      return { success: true, results: found ? [found] : [] };
    }
    if (norm.startsWith('INSERT INTO sessions')) {
      const [token_hash, user_id, created_at, expires_at] = params.map(String);
      sessions.set(token_hash, { token_hash, user_id, created_at, expires_at });
      return { success: true, results: [] };
    }
    if (norm.startsWith('SELECT u.id, u.email, u.display_name, u.created_at, s.expires_at FROM sessions s')) {
      const tokenHash = String(params[0]);
      const sess = sessions.get(tokenHash);
      if (!sess) return { success: true, results: [] };
      const u = users.get(sess.user_id);
      if (!u) return { success: true, results: [] };
      return {
        success: true,
        results: [
          {
            id: u.id,
            email: u.email,
            display_name: u.display_name,
            created_at: u.created_at,
            expires_at: sess.expires_at,
          },
        ],
      };
    }
    if (norm.startsWith('DELETE FROM sessions WHERE token_hash = ?')) {
      sessions.delete(String(params[0]));
      return { success: true, results: [] };
    }

    const selectSettings = norm.match(/^SELECT data_json FROM user_settings WHERE user_id = \?$/);
    if (selectSettings) {
      const row = settings.get(String(params[0]));
      return { success: true, results: row ? [{ data_json: row.data_json }] : [] };
    }
    if (norm.startsWith('INSERT INTO user_settings')) {
      const [user_id, data_json, updated_at] = params.map(String);
      settings.set(user_id, { user_id, data_json, updated_at });
      return { success: true, results: [] };
    }

    const selectMatch = norm.match(/^SELECT (?:id, )?data_json FROM (\w+) WHERE user_id = \?$/);
    if (selectMatch) {
      const tbl = tables[selectMatch[1]];
      const uid = String(params[0]);
      const rows = Array.from(tbl.values()).filter((r) => r.user_id === uid);
      return {
        success: true,
        results: rows.map((r) => ({ id: r.id, data_json: r.data_json })),
      };
    }

    const upsertMatch = norm.match(/^INSERT INTO (\w+) \(user_id, id, data_json/);
    if (upsertMatch) {
      const tbl = tables[upsertMatch[1]];
      const user_id = String(params[0]);
      const id = String(params[1]);
      const data_json = String(params[2]);
      const updated_at = String(params[3] ?? '');
      tbl.set(key(user_id, id), { user_id, id, data_json, updated_at });
      return { success: true, results: [] };
    }

    const delOneMatch = norm.match(/^DELETE FROM (\w+) WHERE user_id = \? AND id = \?$/);
    if (delOneMatch) {
      tables[delOneMatch[1]].delete(key(String(params[0]), String(params[1])));
      return { success: true, results: [] };
    }

    const delAllMatch = norm.match(/^DELETE FROM (\w+) WHERE user_id = \?$/);
    if (delAllMatch) {
      const tbl = tables[delAllMatch[1]];
      const uid = String(params[0]);
      for (const [k, v] of Array.from(tbl.entries())) {
        if (v.user_id === uid) tbl.delete(k);
      }
      return { success: true, results: [] };
    }

    throw new Error(`Unhandled mock SQL: ${norm}`);
  }

  function makeStmt(sql: string, params: unknown[] = []): D1PreparedStatement {
    return {
      bind(...values: unknown[]) {
        return makeStmt(sql, values);
      },
      async first<T>() {
        const res = exec(sql, params);
        return (res.results[0] as T | undefined) ?? null;
      },
      async all<T>() {
        return exec(sql, params) as D1Result<T>;
      },
      async run() {
        return exec(sql, params);
      },
    };
  }

  return {
    prepare: (q) => makeStmt(q),
    async batch<T>(stmts: D1PreparedStatement[]) {
      const out: D1Result<T>[] = [];
      for (const s of stmts) {
        out.push(await s.all<T>());
      }
      return out;
    },
  };
}

function cookieFromSetCookie(res: Response): string {
  const raw = res.headers.get('Set-Cookie') ?? '';
  return raw.split(';')[0];
}

describe('Cloudflare Worker Auth & D1 Sync API', () => {
  it('supports register, login, logout, 401 guard, and strict per-user isolation', async () => {
    const env: Env = { DB: createInMemoryD1() };

    // Health check
    const health = await worker.fetch(new Request('https://recall.example/api/health'), env);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ ok: true, storage: 'cloudflare-d1' });

    // Unauthenticated /api/auth/me returns 200 user: null (zero console 401 spam)
    const meAnon = await worker.fetch(new Request('https://recall.example/api/auth/me'), env);
    expect(meAnon.status).toBe(200);
    expect(await meAnon.json()).toEqual({ cloudEnabled: true, user: null });

    // Unauthenticated /api/state returns 401
    const stateAnon = await worker.fetch(new Request('https://recall.example/api/state'), env);
    expect(stateAnon.status).toBe(401);

    // Register User A
    const regA = await worker.fetch(
      new Request('https://recall.example/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'alice@example.com',
          password: 'password123!',
          displayName: 'Alice',
        }),
      }),
      env,
    );
    expect(regA.status).toBe(201);
    const cookieA = cookieFromSetCookie(regA);
    expect(cookieA).toContain('recall_session=');

    // Duplicate email rejected with 409
    const dup = await worker.fetch(
      new Request('https://recall.example/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'ALICE@example.com', password: 'password123!' }),
      }),
      env,
    );
    expect(dup.status).toBe(409);

    // Wrong password rejected with 401
    const badLogin = await worker.fetch(
      new Request('https://recall.example/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'alice@example.com', password: 'wrong-password' }),
      }),
      env,
    );
    expect(badLogin.status).toBe(401);

    // User A saves problem, Python trick, and settings
    const putProb = await worker.fetch(
      new Request('https://recall.example/api/problems/p-560', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ id: 'p-560', title: 'Subarray Sum Equals K', updatedAt: '2026-12-22T01:00:00Z' }),
      }),
      env,
    );
    expect(putProb.status).toBe(200);

    const putPy = await worker.fetch(
      new Request('https://recall.example/api/python-tricks/py-1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ id: 'py-1', method: 'defaultdict(list)', updatedAt: '2026-12-22T01:00:00Z' }),
      }),
      env,
    );
    expect(putPy.status).toBe(200);

    const putSettings = await worker.fetch(
      new Request('https://recall.example/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ dailyRevisionCap: 8, showAllCalendarEvents: false }),
      }),
      env,
    );
    expect(putSettings.status).toBe(200);

    // Register User B -> must see EMPTY state (strict isolation)
    const regB = await worker.fetch(
      new Request('https://recall.example/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'bob@example.com', password: 'password456!' }),
      }),
      env,
    );
    const cookieB = cookieFromSetCookie(regB);
    const stateB = await worker.fetch(
      new Request('https://recall.example/api/state', { headers: { Cookie: cookieB } }),
      env,
    );
    const stateBJson = (await stateB.json()) as { problems: unknown[]; pythonTricks: unknown[]; settings: unknown };
    expect(stateBJson.problems).toEqual([]);
    expect(stateBJson.pythonTricks).toEqual([]);
    expect(stateBJson.settings).toBeNull();

    // User A sees their saved data
    const stateA = await worker.fetch(
      new Request('https://recall.example/api/state', { headers: { Cookie: cookieA } }),
      env,
    );
    const stateAJson = (await stateA.json()) as {
      problems: Array<{ id: string }>;
      pythonTricks: Array<{ id: string }>;
      settings: { dailyRevisionCap: number };
    };
    expect(stateAJson.problems).toHaveLength(1);
    expect(stateAJson.problems[0].id).toBe('p-560');
    expect(stateAJson.pythonTricks).toHaveLength(1);
    expect(stateAJson.settings.dailyRevisionCap).toBe(8);

    // Logout revokes session
    const logoutA = await worker.fetch(
      new Request('https://recall.example/api/auth/logout', {
        method: 'POST',
        headers: { Cookie: cookieA },
      }),
      env,
    );
    expect(logoutA.status).toBe(200);
    const afterLogout = await worker.fetch(
      new Request('https://recall.example/api/state', { headers: { Cookie: cookieA } }),
      env,
    );
    expect(afterLogout.status).toBe(401);

    // Login again succeeds and restores same state
    const loginA = await worker.fetch(
      new Request('https://recall.example/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'alice@example.com', password: 'password123!' }),
      }),
      env,
    );
    expect(loginA.status).toBe(200);
    const cookieA2 = cookieFromSetCookie(loginA);
    const stateA2 = await worker.fetch(
      new Request('https://recall.example/api/state', { headers: { Cookie: cookieA2 } }),
      env,
    );
    const stateA2Json = (await stateA2.json()) as { problems: Array<{ id: string }> };
    expect(stateA2Json.problems.map((p) => p.id)).toEqual(['p-560']);
  });
});
