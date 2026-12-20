#!/usr/bin/env node
/**
 * Read-only local Google Calendar sync helper.
 * STRICTLY uses `gcalendar readonly events` (never mutates calendar data)
 * and writes a local snapshot into `.local/gcalendar-snapshot.json` (gitignored).
 */

import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = resolve(__dirname, '..');
const OUTPUT_PATH = resolve(ROOT_DIR, '.local', 'gcalendar-snapshot.json');

const DEFAULT_TIME_ZONE = 'Asia/Kolkata';
const DEFAULT_DAYS_BACK = 30;
const DEFAULT_DAYS_FORWARD = 90;
const DEFAULT_MAX_EVENTS = 250;

function parseArgs(argv) {
  let daysBack = DEFAULT_DAYS_BACK;
  let daysForward = DEFAULT_DAYS_FORWARD;
  let max = DEFAULT_MAX_EVENTS;
  let timeZone = DEFAULT_TIME_ZONE;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--days-back' && argv[i + 1] !== undefined) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        daysBack = parsed;
      }
    } else if (arg === '--days-forward' && argv[i + 1] !== undefined) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        daysForward = parsed;
      }
    } else if (arg === '--max' && argv[i + 1] !== undefined) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed >= 1) {
        max = Math.min(2500, parsed);
      }
    } else if (arg === '--timezone' && argv[i + 1]) {
      timeZone = argv[++i];
    }
  }

  return { daysBack, daysForward, max, timeZone };
}

function buildIsoRange(daysBack, daysForward) {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysBack, 0, 0, 0));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysForward, 23, 59, 59));
  return {
    startIso: start.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    endIso: end.toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };
}

function runReadonlyGcalendar(startIso, endIso, max) {
  // Hardcoded read-only subcommand — NEVER invokes `mutate`.
  const args = [
    'readonly',
    'events',
    '--start',
    startIso,
    '--end',
    endIso,
    '--max',
    String(max),
    '--json',
  ];

  const isWin = process.platform === 'win32';
  const result = isWin
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'gcalendar', ...args], {
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
        windowsHide: true,
      })
    : spawnSync('gcalendar', args, {
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
      });

  if (result.error) {
    throw new Error(`Failed to execute gcalendar CLI: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const stderr = (result.stderr || '').trim();
    throw new Error(`gcalendar readonly events exited with code ${result.status}${stderr ? `: ${stderr}` : ''}`);
  }

  const raw = (result.stdout || '').trim();
  if (!raw) {
    return [];
  }

  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (Array.isArray(parsed?.events)) {
    return parsed.events;
  }
  if (Array.isArray(parsed?.items)) {
    return parsed.items;
  }
  throw new Error('Unexpected JSON structure returned by gcalendar readonly events');
}

function sanitizeEventForLocalSnapshot(ev) {
  if (!ev || typeof ev !== 'object') return null;
  // Strip personal contact email addresses while preserving everything the UI & parser need.
  const otherAttendeesCount = Array.isArray(ev.attendees)
    ? ev.attendees.filter((a) => a && !a.self).length
    : 0;

  return {
    id: ev.id ?? undefined,
    summary: ev.summary ?? '',
    description: ev.description ?? undefined,
    start: ev.start ?? undefined,
    end: ev.end ?? undefined,
    eventType: ev.eventType ?? undefined,
    status: ev.status ?? undefined,
    htmlLink: ev.htmlLink ?? undefined,
    location: ev.location ?? undefined,
    recurringEventId: ev.recurringEventId ?? undefined,
    birthdayProperties: ev.birthdayProperties ?? undefined,
    focusTimeProperties: ev.focusTimeProperties ?? undefined,
    hasOtherAttendees: otherAttendeesCount > 0,
  };
}

async function main() {
  const { daysBack, daysForward, max, timeZone } = parseArgs(process.argv.slice(2));
  const { startIso, endIso } = buildIsoRange(daysBack, daysForward);

  console.log(`Syncing read-only Google Calendar events (${startIso} .. ${endIso}, max=${max})...`);
  const rawEvents = runReadonlyGcalendar(startIso, endIso, max);
  const events = rawEvents.map(sanitizeEventForLocalSnapshot).filter(Boolean);

  const snapshot = {
    syncedAt: new Date().toISOString(),
    timeZone,
    range: { start: startIso, end: endIso },
    events,
  };

  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, JSON.stringify(snapshot, null, 2), 'utf8');

  console.log(`Saved ${events.length} read-only events to .local/gcalendar-snapshot.json`);
}

main().catch((err) => {
  console.error('sync-gcalendar failed:', err.message);
  process.exit(1);
});
