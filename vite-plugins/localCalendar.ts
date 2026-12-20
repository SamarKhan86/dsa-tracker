import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

export interface LocalCalendarPluginOptions {
  snapshotRelativePath?: string;
  route?: string;
}

const DEFAULT_SNAPSHOT_PATH = '.local/gcalendar-snapshot.json';
const DEFAULT_ROUTE = '/__local/gcalendar';

/**
 * Dev-only Vite middleware plugin serving the locally synced Google Calendar snapshot.
 * Uses ONLY `configureServer`, so zero personal snapshot data is ever bundled into `dist/`.
 */
export function localCalendarBridgePlugin(
  options: LocalCalendarPluginOptions = {},
): Plugin {
  const snapshotRelativePath = options.snapshotRelativePath ?? DEFAULT_SNAPSHOT_PATH;
  const route = options.route ?? DEFAULT_ROUTE;

  return {
    name: 'recall-dsa-local-calendar-bridge',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '';
        const pathname = rawUrl.split('?')[0];

        if (pathname !== route) {
          next();
          return;
        }

        const method = (req.method ?? 'GET').toUpperCase();
        if (method !== 'GET' && method !== 'HEAD') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');

        const sendJson = (payload: Record<string, unknown>) => {
          res.statusCode = 200;
          if (method === 'HEAD') {
            res.end();
            return;
          }
          res.end(JSON.stringify(payload));
        };

        const snapshotPath = path.resolve(server.config.root, snapshotRelativePath);
        if (!fs.existsSync(snapshotPath)) {
          sendJson({ available: false, events: [] });
          return;
        }

        try {
          const raw = fs.readFileSync(snapshotPath, 'utf8');
          const parsed: unknown = JSON.parse(raw);

          if (
            typeof parsed !== 'object' ||
            parsed === null ||
            Array.isArray(parsed)
          ) {
            sendJson({
              available: false,
              events: [],
              error: 'Local calendar snapshot must be a JSON object',
            });
            return;
          }

          const record = parsed as {
            syncedAt?: unknown;
            timeZone?: unknown;
            events?: unknown;
          };

          const events = Array.isArray(record.events) ? record.events : [];
          const syncedAt =
            typeof record.syncedAt === 'string' ? record.syncedAt : undefined;
          const timeZone =
            typeof record.timeZone === 'string' ? record.timeZone : undefined;

          sendJson({
            available: true,
            ...(syncedAt ? { syncedAt } : {}),
            ...(timeZone ? { timeZone } : {}),
            events,
          });
        } catch {
          sendJson({
            available: false,
            events: [],
            error: 'Failed to parse local calendar snapshot',
          });
        }
      });
    },
  };
}
