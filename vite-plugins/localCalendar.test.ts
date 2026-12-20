import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ViteDevServer } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { localCalendarBridgePlugin } from './localCalendar';

type NextFn = (err?: unknown) => void;
type MiddlewareFn = (req: IncomingMessage, res: ServerResponse, next: NextFn) => void;

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recall-dsa-gcal-'));
  tempDirs.push(dir);
  return dir;
}

function createHarness(root: string): MiddlewareFn {
  let captured: MiddlewareFn | undefined;
  const plugin = localCalendarBridgePlugin();

  const fakeServer = {
    config: { root },
    middlewares: {
      use(fn: MiddlewareFn) {
        captured = fn;
      },
    },
  } as unknown as ViteDevServer;

  const configureServer = plugin.configureServer;
  if (typeof configureServer === 'function') {
    configureServer.call({} as never, fakeServer);
  } else if (configureServer && typeof configureServer.handler === 'function') {
    configureServer.handler.call({} as never, fakeServer);
  }

  if (!captured) {
    throw new Error('Middleware was not registered');
  }
  return captured;
}

function invokeMiddleware(
  middleware: MiddlewareFn,
  url: string,
  method = 'GET',
): { statusCode: number; headers: Record<string, string>; body: string; nextCalled: boolean } {
  const headers: Record<string, string> = {};
  let body = '';
  let nextCalled = false;

  const req = { url, method } as IncomingMessage;
  const res = {
    statusCode: 200,
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value;
    },
    end(chunk?: string) {
      body = chunk ?? '';
    },
  } as unknown as ServerResponse;

  middleware(req, res, () => {
    nextCalled = true;
  });

  return {
    statusCode: res.statusCode,
    headers,
    body,
    nextCalled,
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('localCalendarBridgePlugin (dev-only)', () => {
  it('applies only to dev serve mode so snapshot is never bundled in dist/', () => {
    const plugin = localCalendarBridgePlugin();
    expect(plugin.apply).toBe('serve');
    expect(plugin.configureServer).toBeDefined();
  });

  it('passes unrelated routes to next()', () => {
    const dir = createTempDir();
    const middleware = createHarness(dir);
    const result = invokeMiddleware(middleware, '/api/other');
    expect(result.nextCalled).toBe(true);
  });

  it('returns { available: false, events: [] } when snapshot does not exist', () => {
    const dir = createTempDir();
    const middleware = createHarness(dir);
    const result = invokeMiddleware(middleware, '/__local/gcalendar');

    expect(result.nextCalled).toBe(false);
    expect(result.statusCode).toBe(200);
    expect(JSON.parse(result.body)).toEqual({ available: false, events: [] });
  });

  it('returns { available: true, syncedAt, events } when snapshot exists', () => {
    const dir = createTempDir();
    const localDir = path.join(dir, '.local');
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(
      path.join(localDir, 'gcalendar-snapshot.json'),
      JSON.stringify({
        syncedAt: '2026-06-15T09:00:00.000Z',
        timeZone: 'UTC',
        events: [{ id: 'evt-synth-1', summary: 'LC 121 Best Time to Buy and Sell Stock' }],
      }),
      'utf8',
    );

    const middleware = createHarness(dir);
    const result = invokeMiddleware(middleware, '/__local/gcalendar?ts=123');

    expect(result.statusCode).toBe(200);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(JSON.parse(result.body)).toEqual({
      available: true,
      syncedAt: '2026-06-15T09:00:00.000Z',
      timeZone: 'UTC',
      events: [{ id: 'evt-synth-1', summary: 'LC 121 Best Time to Buy and Sell Stock' }],
    });
  });

  it('returns an empty body with 200 headers for HEAD requests', () => {
    const dir = createTempDir();
    const localDir = path.join(dir, '.local');
    fs.mkdirSync(localDir, { recursive: true });
    fs.writeFileSync(
      path.join(localDir, 'gcalendar-snapshot.json'),
      JSON.stringify({ syncedAt: '2026-06-15T09:00:00.000Z', events: [] }),
      'utf8',
    );

    const middleware = createHarness(dir);
    const result = invokeMiddleware(middleware, '/__local/gcalendar', 'HEAD');

    expect(result.statusCode).toBe(200);
    expect(result.headers['content-type']).toContain('application/json');
    expect(result.body).toBe('');
  });

  it('handles corrupted JSON and null JSON snapshots gracefully without crashing', () => {
    const dir = createTempDir();
    const localDir = path.join(dir, '.local');
    fs.mkdirSync(localDir, { recursive: true });
    const snapshotFile = path.join(localDir, 'gcalendar-snapshot.json');
    const middleware = createHarness(dir);

    // Corrupted JSON syntax
    fs.writeFileSync(snapshotFile, '{ broken json', 'utf8');
    const malformedRes = invokeMiddleware(middleware, '/__local/gcalendar');
    expect(malformedRes.statusCode).toBe(200);
    const malformedBody = JSON.parse(malformedRes.body);
    expect(malformedBody.available).toBe(false);
    expect(malformedBody.events).toEqual([]);
    expect(typeof malformedBody.error).toBe('string');

    // Literal `null` JSON
    fs.writeFileSync(snapshotFile, 'null', 'utf8');
    const nullRes = invokeMiddleware(middleware, '/__local/gcalendar');
    expect(nullRes.statusCode).toBe(200);
    const nullBody = JSON.parse(nullRes.body);
    expect(nullBody.available).toBe(false);
    expect(nullBody.events).toEqual([]);
    expect(typeof nullBody.error).toBe('string');
  });

  it('rejects non-GET/HEAD requests with 405', () => {
    const dir = createTempDir();
    const middleware = createHarness(dir);
    const result = invokeMiddleware(middleware, '/__local/gcalendar', 'POST');
    expect(result.statusCode).toBe(405);
  });
});
