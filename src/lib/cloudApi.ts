import type {
  AppSettings,
  CalendarEventItem,
  JavaTrickRecord,
  ProblemRecord,
  PythonTrickRecord,
} from '../types/models';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface CloudSessionResponse {
  cloudEnabled: boolean;
  user: AuthUser | null;
}

export interface CloudStatePayload {
  problems: ProblemRecord[];
  javaTricks: JavaTrickRecord[];
  pythonTricks: PythonTrickRecord[];
  settings: Partial<AppSettings> | null;
  calendarEvents: CalendarEventItem[];
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: unknown };
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error;
    }
  } catch {
    // Non-JSON response
  }
  return fallback;
}

async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers,
  });
  if (!res.ok) {
    const message = await parseErrorMessage(
      res,
      `Cloud sync request failed (${res.status}).`,
    );
    throw new Error(message);
  }
  return (await res.json()) as T;
}

/**
 * Checks whether the current host serves the Cloudflare Workers auth API.
 * Silently returns `{ cloudEnabled: false, user: null }` on static hosts
 * (such as GitHub Pages) or during offline mode.
 */
export async function probeCloudSession(): Promise<CloudSessionResponse> {
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return { cloudEnabled: false, user: null };
    }
    const contentType = res.headers.get('Content-Type') ?? '';
    if (!contentType.includes('application/json')) {
      return { cloudEnabled: false, user: null };
    }
    const data = (await res.json()) as Partial<CloudSessionResponse>;
    if (data.cloudEnabled !== true) {
      return { cloudEnabled: false, user: null };
    }
    return {
      cloudEnabled: true,
      user: data.user ?? null,
    };
  } catch {
    return { cloudEnabled: false, user: null };
  }
}

export async function cloudRegister(
  email: string,
  password: string,
  displayName?: string,
): Promise<AuthUser> {
  const res = await apiRequest<{ user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, displayName }),
  });
  return res.user;
}

export async function cloudLogin(
  email: string,
  password: string,
): Promise<AuthUser> {
  const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return res.user;
}

export async function cloudLogout(): Promise<void> {
  await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export async function fetchCloudState(): Promise<CloudStatePayload> {
  return apiRequest<CloudStatePayload>('/api/state', { method: 'GET' });
}

// Problems
export async function cloudPutProblem(problem: ProblemRecord): Promise<void> {
  await apiRequest(`/api/problems/${encodeURIComponent(problem.id)}`, {
    method: 'PUT',
    body: JSON.stringify(problem),
  });
}

export async function cloudBulkPutProblems(
  problems: readonly ProblemRecord[],
  replace = false,
): Promise<void> {
  await apiRequest('/api/problems/bulk', {
    method: 'POST',
    body: JSON.stringify({ problems, replace }),
  });
}

export async function cloudDeleteProblem(id: string): Promise<void> {
  await apiRequest(`/api/problems/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function cloudClearProblems(): Promise<void> {
  await apiRequest('/api/problems', { method: 'DELETE' });
}

// Java Tricks
export async function cloudPutJavaTrick(trick: JavaTrickRecord): Promise<void> {
  await apiRequest(`/api/java-tricks/${encodeURIComponent(trick.id)}`, {
    method: 'PUT',
    body: JSON.stringify(trick),
  });
}

export async function cloudBulkPutJavaTricks(
  tricks: readonly JavaTrickRecord[],
  replace = false,
): Promise<void> {
  await apiRequest('/api/java-tricks/bulk', {
    method: 'POST',
    body: JSON.stringify({ tricks, replace }),
  });
}

export async function cloudDeleteJavaTrick(id: string): Promise<void> {
  await apiRequest(`/api/java-tricks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function cloudClearJavaTricks(): Promise<void> {
  await apiRequest('/api/java-tricks', { method: 'DELETE' });
}

// Python Tricks
export async function cloudPutPythonTrick(
  trick: PythonTrickRecord,
): Promise<void> {
  await apiRequest(`/api/python-tricks/${encodeURIComponent(trick.id)}`, {
    method: 'PUT',
    body: JSON.stringify(trick),
  });
}

export async function cloudBulkPutPythonTricks(
  tricks: readonly PythonTrickRecord[],
  replace = false,
): Promise<void> {
  await apiRequest('/api/python-tricks/bulk', {
    method: 'POST',
    body: JSON.stringify({ tricks, replace }),
  });
}

export async function cloudDeletePythonTrick(id: string): Promise<void> {
  await apiRequest(`/api/python-tricks/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function cloudClearPythonTricks(): Promise<void> {
  await apiRequest('/api/python-tricks', { method: 'DELETE' });
}

// Settings
export async function cloudPutSettings(settings: AppSettings): Promise<void> {
  await apiRequest('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(settings),
  });
}

// Calendar events
export async function cloudSaveCalendarEvents(
  events: readonly CalendarEventItem[],
  options?: { replace?: boolean; replaceSource?: CalendarEventItem['source'] },
): Promise<void> {
  await apiRequest('/api/calendar-events/bulk', {
    method: 'POST',
    body: JSON.stringify({
      events,
      replace: options?.replace === true,
      replaceSource: options?.replaceSource,
    }),
  });
}

export async function cloudClearCalendarEvents(): Promise<void> {
  await apiRequest('/api/calendar-events', { method: 'DELETE' });
}
