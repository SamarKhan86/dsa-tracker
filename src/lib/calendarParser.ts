/**
 * RFC 5545 ICS parser & generator, Google Calendar JSON normalizer,
 * event classifier, and smart DSA reminder candidate extractor.
 * Pure TypeScript module with zero external dependencies.
 */

import type {
  CalendarEventCategory,
  CalendarEventItem,
  LeetCodeProblemMeta,
} from '../types/models';
import {
  buildLeetCodeUrl,
  findProblemByNumber,
  findProblemBySlug,
  parseLeetCodeUrl,
} from './leetcodeSearch';
import { getSafeExternalUrl } from './urlSafety';

export type { CalendarEventCategory, CalendarEventItem };

export interface RevisionIcsItem {
  id: string;
  title: string;
  leetcodeNumber?: number;
  nextRevisionDate: string; // YYYY-MM-DD
  patternTrigger?: string;
  patterns?: string[];
  url?: string;
}

export type DsaReminderCandidateKind = 'problem' | 'topic';

export interface DsaReminderCandidate {
  candidateId: string;
  /** Deterministic per-candidate tracking key (supports partial multi-problem imports) */
  candidateKey: string;
  eventId: string;
  /** Canonical alias for `eventId` */
  sourceEventId: string;
  eventTitle: string;
  scheduledDate: string; // YYYY-MM-DD
  /** Optional inferred solve date if known from source metadata */
  inferredSolvedDate?: string;
  kind: DsaReminderCandidateKind;
  leetcodeNumber?: number;
  /** Problem slug (from index match or extracted LeetCode URL) */
  slug?: string;
  /** Safe LeetCode problem URL (preserved even for slug-only URLs missing from index) */
  url?: string;
  matchedProblem?: LeetCodeProblemMeta;
  suggestedTitle: string;
  extractedNote?: string;
  topicLabel?: string;
  confidence: 'high' | 'medium';
}

const GOOGLE_TASKS_BOILERPLATE_RE =
  /Changes made to the title, description or attachments will not be saved\. To make edits, please go to:\s*https?:\/\/tasks\.google\.com\/\S*/gi;

const PERSONAL_TITLE_RE =
  /\b(?:birthday|happy birthday|anniversary|holiday|vacation|doctor|dentist|hospital|flight|train to|bus to|movie|dinner|lunch|breakfast|gym|workout|family|wedding|party|haircut|shopping)\b/i;

const MEETING_TITLE_RE =
  /\b(?:meeting|sync|standup|stand-up|1:1|1-on-1|interview|webinar|retrospective|sprint|demo|huddle|catchup|catch-up|progress meeting|team call|client call|group call)\b/i;

const MEETING_DESC_RE =
  /(?:meet\.google\.com|zoom\.us|teams\.microsoft\.com|\bweekly online meeting\b|\bjoin with google meet\b)/i;

const EXPLICIT_LC_PREFIX_RE = /\b(?:lc|leetcode)\s*[:#-]?\s*(\d{1,4})\b/i;
const EXPLICIT_LC_KEYWORD_RE = /\b(?:leetcode|striver|a2z|dsa|neetcode|blind\s*75)\b/i;

const DSA_TOPIC_KEYWORD_RE =
  /\b(?:bit manipulation|binary search|sliding window|two pointers?|fast\s*(?:&|and)\s*slow|prefix sum|dynamic programming|dp\b|recursion|backtracking|linked list|binary tree|bst\b|trie|graph(?:s)?\b|bfs\b|dfs\b|dijkstra|topological sort|topological|union[\s-]*find|dsu\b|segment tree|fenwick|binary indexed tree|monotonic stack|monotonic queue|priority queue|min heap|max heap|two heaps|heaps?\b|greedy|kadane|subarray|subsequence|knapsack|memoization|tabulation|divide\s*(?:&|and)\s*conquer|hash\s*map|hash\s*table|merge intervals?|intervals?\b|disjoint set|bellman[\s-]*ford|floyd[\s-]*warshall|kruskal|prim'?s|tarjan|kmp\b|rabin[\s-]*karp|manacher|stack\s*(?:&|and)\s*queue)\b/i;

const STUDY_KEYWORD_RE =
  /\b(?:revise|revision|study|practice|exam|quiz|test|assignment|homework|lecture|class|lab|course|tutorial|sql|database|dbms|operating system|computer networks?|system design|oops?|java|python|javascript|typescript|react|project|coding|aptitude|placement|oa\b|mock test|prep)\b/i;

const NON_LC_UNIT_AFTER_NUMBER_RE =
  /^\s*(?:[-–—]?\s*)?(?:hours?|hrs?|hr\b|mins?|minutes?|secs?|seconds?|days?|weeks?|months?|years?|credits?|sem(?:ester)?|pm\b|am\b|st\b|nd\b|rd\b|th\b|%|k\b|mb\b|gb\b|tb\b|px\b|cm\b|km\b|kg\b|rs\b|inr\b|usd\b|x\d|d\b)/i;

const NUMBER_LIST_TITLE_RE =
  /^\s*(?:(?:revise|revisit|solve|practice|redo|review|lc|leetcode)\s*[:#-]?\s*)?(#?\d{1,4}(?:\s*(?:,|\/|&|\band\b)\s*#?\d{1,4})+)\s*$/i;

const LEADING_NUMBER_TITLE_RE =
  /^\s*(?:(?:revise|revisit|solve|practice|redo|review)\s*[:#-]?\s*)?(#?)(\d{1,4})(?:\s*[-–—:·.]\s*|\s+)(.+)$/i;

const STANDALONE_LC_NUMBER_RE = /^\s*(?:lc|leetcode)\s*[:#-]?\s*(\d{1,4})\s*$/i;

function isLikelyYear(n: number): boolean {
  return n >= 1900 && n <= 2100;
}

function cleanDescription(description?: string): string | undefined {
  if (!description) return undefined;
  const cleaned = description.replace(GOOGLE_TASKS_BOILERPLATE_RE, '').trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

function isValidYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = String(dt.getUTCFullYear()).padStart(4, '0');
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function extractYmdFromDateValue(raw: string): string | null {
  const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  if (!m) return null;
  return isValidYmd(m[1]) ? m[1] : null;
}

function extractLeetCodeNumbersFromTitle(title: string, description?: string): number[] {
  const trimmed = title.trim();
  if (!trimmed) return [];

  // Never extract numbers from birthday/personal titles
  if (PERSONAL_TITLE_RE.test(trimmed)) return [];

  const found: number[] = [];
  const pushUnique = (n: number) => {
    if (Number.isSafeInteger(n) && n >= 1 && n <= 9999 && !found.includes(n)) {
      found.push(n);
    }
  };

  // 1. Explicit LC prefix with optional comma-separated list: "LC: 215, ..." or "LC 121, 146, 200"
  const lcListRe = /\b(?:lc|leetcode)\s*[:#-]?\s*(\d{1,4}(?:\s*(?:,|\/|&)\s*#?\d{1,4})*)\b/gi;
  let match: RegExpExecArray | null;
  while ((match = lcListRe.exec(trimmed)) !== null) {
    const group = match[1];
    const nums = group.match(/\d{1,4}/g);
    if (nums) {
      for (const s of nums) {
        pushUnique(Number.parseInt(s, 10));
      }
    }
  }
  if (found.length > 0) {
    return found;
  }

  // 2. Pure comma/slash/& separated number list: "121, 146, 200" or "Revise 121, 146, 200"
  const listMatch = trimmed.match(NUMBER_LIST_TITLE_RE);
  if (listMatch && listMatch[1]) {
    const nums = listMatch[1].match(/\d{1,4}/g);
    if (nums && nums.length >= 2) {
      for (const s of nums) {
        pushUnique(Number.parseInt(s, 10));
      }
      return found;
    }
  }

  // 3. Standalone "LC 146" (already covered by #1, kept as fallback)
  const standaloneLc = trimmed.match(STANDALONE_LC_NUMBER_RE);
  if (standaloneLc) {
    pushUnique(Number.parseInt(standaloneLc[1], 10));
    return found;
  }

  // 4. Leading problem number + title: "121 Best Time to Buy and Sell Stock", "146 lru cache"
  const leadingMatch = trimmed.match(LEADING_NUMBER_TITLE_RE);
  if (leadingMatch) {
    const hasHash = leadingMatch[1] === '#';
    const num = Number.parseInt(leadingMatch[2], 10);
    const rest = leadingMatch[3].trim();

    const rejectedByUnit = NON_LC_UNIT_AFTER_NUMBER_RE.test(rest);
    const rejectedByYear = !hasHash && isLikelyYear(num);
    const rejectedByMeeting = MEETING_TITLE_RE.test(trimmed);

    if (!rejectedByUnit && !rejectedByYear && !rejectedByMeeting && num >= 1 && num <= 5000 && /[a-z]/i.test(rest)) {
      pushUnique(num);
      return found;
    }
  }

  // 5. Explicit LC prefix inside clean description (never loose numbers from description)
  const cleanDesc = cleanDescription(description);
  if (cleanDesc) {
    const descLcRe = /\b(?:lc|leetcode)\s*[:#-]?\s*(\d{1,4})\b/gi;
    while ((match = descLcRe.exec(cleanDesc)) !== null) {
      pushUnique(Number.parseInt(match[1], 10));
    }
  }

  return found;
}

/**
 * Classifies a calendar event into 'dsa-reminder' | 'study' | 'meeting' | 'personal' | 'other'.
 */
export function classifyCalendarEvent(
  title: string,
  description?: string,
  eventType?: string
): CalendarEventCategory {
  const cleanTitle = (title ?? '').trim();
  const cleanDesc = cleanDescription(description) ?? '';
  const typeLower = (eventType ?? '').trim().toLowerCase();

  // 1. Explicit personal event types
  if (typeLower === 'birthday' || typeLower === 'outofoffice') {
    return 'personal';
  }

  // 2. Personal/life noise in title takes precedence over accidental numbers
  if (PERSONAL_TITLE_RE.test(cleanTitle)) {
    return 'personal';
  }

  // 3. Automatic Gmail travel/order events are personal unless explicitly DSA
  if (typeLower === 'fromgmail' && !EXPLICIT_LC_KEYWORD_RE.test(cleanTitle) && !EXPLICIT_LC_PREFIX_RE.test(cleanTitle)) {
    return 'personal';
  }

  // 4. Strong DSA reminder signals
  if (
    parseLeetCodeUrl(cleanTitle) !== null ||
    parseLeetCodeUrl(cleanDesc) !== null ||
    EXPLICIT_LC_PREFIX_RE.test(cleanTitle) ||
    EXPLICIT_LC_KEYWORD_RE.test(cleanTitle) ||
    NUMBER_LIST_TITLE_RE.test(cleanTitle) ||
    extractLeetCodeNumbersFromTitle(cleanTitle, cleanDesc).length > 0 ||
    DSA_TOPIC_KEYWORD_RE.test(cleanTitle)
  ) {
    return 'dsa-reminder';
  }

  // 5. Meeting signals
  if (MEETING_TITLE_RE.test(cleanTitle) || MEETING_DESC_RE.test(cleanDesc)) {
    return 'meeting';
  }

  // 6. General study / academic / prep signals (SQL, Aptitude, Syllogism, Mini Project, etc.)
  if (STUDY_KEYWORD_RE.test(cleanTitle) || STUDY_KEYWORD_RE.test(cleanDesc)) {
    return 'study';
  }

  return 'other';
}

/* -------------------------------------------------------------------------- */
/* RFC 5545 ICS Parser & Generator                                            */
/* -------------------------------------------------------------------------- */

function unescapeIcsText(raw: string): string {
  return raw.replace(/\\([\\,;nN])/g, (_match, ch: string) => {
    if (ch === 'n' || ch === 'N') return '\n';
    return ch;
  });
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function foldIcsLine(line: string): string {
  // RFC 5545 Section 3.1: max 75 octets per line, folded with CRLF + SPACE
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) {
    return line;
  }

  const parts: string[] = [];
  let current = '';
  let currentBytes = 0;
  let maxBytes = 75;

  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > maxBytes && current.length > 0) {
      parts.push(current);
      current = ' ' + char;
      currentBytes = 1 + charBytes;
      maxBytes = 75;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current.length > 0) {
    parts.push(current);
  }
  return parts.join('\r\n');
}

function parseIcsPropertyLine(line: string): {
  name: string;
  params: Record<string, string>;
  value: string;
} | null {
  // Find first unquoted ':' separating property name/params from value
  let inQuotes = false;
  let colonIdx = -1;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ':' && !inQuotes) {
      colonIdx = i;
      break;
    }
  }
  if (colonIdx === -1) return null;

  const left = line.slice(0, colonIdx);
  const value = line.slice(colonIdx + 1);

  // Split left by unquoted ';'
  const segments: string[] = [];
  let segStart = 0;
  inQuotes = false;
  for (let i = 0; i < left.length; i++) {
    const ch = left[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ';' && !inQuotes) {
      segments.push(left.slice(segStart, i));
      segStart = i + 1;
    }
  }
  segments.push(left.slice(segStart));

  const name = segments[0].trim().toUpperCase();
  if (!name) return null;

  const params: Record<string, string> = {};
  for (let i = 1; i < segments.length; i++) {
    const eqIdx = segments[i].indexOf('=');
    if (eqIdx === -1) continue;
    const pName = segments[i].slice(0, eqIdx).trim().toUpperCase();
    const pVal = segments[i].slice(eqIdx + 1).trim().replace(/^"|"$/g, '');
    if (pName) {
      params[pName] = pVal;
    }
  }

  return { name, params, value };
}

function parseIcsDateValue(
  rawValue: string,
  params: Record<string, string>
): { iso: string; allDay: boolean } | null {
  const val = rawValue.trim();
  const valueParam = (params.VALUE ?? '').toUpperCase();

  // All-day date: YYYYMMDD
  const dateOnlyMatch = val.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (valueParam === 'DATE' || dateOnlyMatch) {
    const m = val.match(/^(\d{4})(\d{2})(\d{2})/);
    if (!m) return null;
    const ymd = `${m[1]}-${m[2]}-${m[3]}`;
    if (!isValidYmd(ymd)) return null;
    return { iso: ymd, allDay: true };
  }

  // Date-time: YYYYMMDDTHHMMSS[Z]
  const dtMatch = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/i);
  if (dtMatch) {
    const [, y, mo, d, h, mi, s, z] = dtMatch;
    const ymd = `${y}-${mo}-${d}`;
    if (!isValidYmd(ymd)) return null;
    return {
      iso: `${ymd}T${h}:${mi}:${s}${z.toUpperCase()}`,
      allDay: false,
    };
  }

  // ISO fallback if an exporter wrote YYYY-MM-DD directly
  if (isValidYmd(val)) {
    return { iso: val, allDay: true };
  }

  return null;
}

/**
 * Parses an RFC 5545 `.ics` calendar string into normalized `CalendarEventItem[]`.
 */
export function parseIcsCalendar(icsText: string): CalendarEventItem[] {
  if (!icsText || typeof icsText !== 'string') return [];

  // RFC 5545 line unfolding: join CRLF/LF followed by a single space or tab
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const events: CalendarEventItem[] = [];
  let inEvent = false;
  let alarmDepth = 0;

  let uid = '';
  let summary = '';
  let description = '';
  let status = '';
  let url = '';
  let startParsed: { iso: string; allDay: boolean } | null = null;
  let endParsed: { iso: string; allDay: boolean } | null = null;

  const resetEvent = () => {
    uid = '';
    summary = '';
    description = '';
    status = '';
    url = '';
    startParsed = null;
    endParsed = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    const upper = line.trim().toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      inEvent = true;
      alarmDepth = 0;
      resetEvent();
      continue;
    }

    if (!inEvent) continue;

    if (upper === 'BEGIN:VALARM') {
      alarmDepth++;
      continue;
    }
    if (upper === 'END:VALARM') {
      alarmDepth = Math.max(0, alarmDepth - 1);
      continue;
    }

    if (upper === 'END:VEVENT') {
      inEvent = false;
      if (status.toUpperCase() !== 'CANCELLED' && startParsed) {
        const title = summary.trim() || '(Untitled Event)';
        const cleanDesc = cleanDescription(description);
        const start = startParsed.iso;
        const allDay = startParsed.allDay;
        const end = endParsed
          ? endParsed.iso
          : allDay
            ? addDaysYmd(start, 1)
            : start;

        const category = classifyCalendarEvent(title, cleanDesc);
        const parsedNums = extractLeetCodeNumbersFromTitle(title, cleanDesc);

        const item: CalendarEventItem = {
          id: uid.trim() || `ics-${start}-${events.length + 1}`,
          title,
          start,
          end,
          allDay,
          source: 'ics-import',
          category,
        };
        if (cleanDesc) item.description = cleanDesc;
        if (parsedNums.length > 0) item.parsedLeetCodeNumbers = parsedNums;
        const safeUrl = getSafeExternalUrl(url);
        if (safeUrl) item.htmlLink = safeUrl;

        events.push(item);
      }
      resetEvent();
      continue;
    }

    // Ignore nested VALARM properties so they do not clobber VEVENT fields
    if (alarmDepth > 0) continue;

    const prop = parseIcsPropertyLine(line);
    if (!prop) continue;

    switch (prop.name) {
      case 'UID':
        uid = prop.value.trim();
        break;
      case 'SUMMARY':
        summary = unescapeIcsText(prop.value);
        break;
      case 'DESCRIPTION':
        description = unescapeIcsText(prop.value);
        break;
      case 'STATUS':
        status = prop.value.trim();
        break;
      case 'URL':
        url = prop.value.trim();
        break;
      case 'DTSTART':
        startParsed = parseIcsDateValue(prop.value, prop.params);
        break;
      case 'DTEND':
        endParsed = parseIcsDateValue(prop.value, prop.params);
        break;
      default:
        break;
    }
  }

  return events;
}

function formatUtcTimestamp(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const mo = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const h = String(date.getUTCHours()).padStart(2, '0');
  const mi = String(date.getUTCMinutes()).padStart(2, '0');
  const s = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${mo}${d}T${h}${mi}${s}Z`;
}

function sanitizeUidPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

/**
 * Generates an RFC 5545 valid `.ics` calendar file (CRLF endings, line folding,
 * exclusive all-day DTEND) for scheduled DSA revisions.
 */
export function generateRevisionsIcs(
  items: readonly RevisionIcsItem[],
  now: Date = new Date()
): string {
  const dtStamp = formatUtcTimestamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RecallDSA//DSA Revision Tracker//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:RecallDSA Revisions',
  ];

  for (const item of items) {
    const startYmd = extractYmdFromDateValue(item.nextRevisionDate);
    if (!startYmd) continue;

    const endYmd = addDaysYmd(startYmd, 1);
    const startCompact = startYmd.replace(/-/g, '');
    const endCompact = endYmd.replace(/-/g, '');

    const summary =
      typeof item.leetcodeNumber === 'number' && Number.isSafeInteger(item.leetcodeNumber)
        ? `Revise: LC ${item.leetcodeNumber} · ${item.title}`
        : `Revise: ${item.title}`;

    const descParts: string[] = [];
    if (item.patternTrigger && item.patternTrigger.trim()) {
      descParts.push(`Trigger: ${item.patternTrigger.trim()}`);
    }
    if (Array.isArray(item.patterns) && item.patterns.length > 0) {
      const cleanPatterns = item.patterns.map((p) => p.trim()).filter(Boolean);
      if (cleanPatterns.length > 0) {
        descParts.push(`Patterns: ${cleanPatterns.join(', ')}`);
      }
    }
    if (item.url && item.url.trim()) {
      descParts.push(`Problem: ${item.url.trim()}`);
    }

    const uid = `recalldsa-${sanitizeUidPart(item.id)}-${startCompact}@recalldsa.local`;

    lines.push('BEGIN:VEVENT');
    lines.push(foldIcsLine(`UID:${uid}`));
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${startCompact}`);
    lines.push(`DTEND;VALUE=DATE:${endCompact}`);
    lines.push(foldIcsLine(`SUMMARY:${escapeIcsText(summary)}`));
    if (descParts.length > 0) {
      lines.push(foldIcsLine(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`));
    }
    if (item.url && /^https?:\/\//i.test(item.url.trim())) {
      lines.push(foldIcsLine(`URL:${item.url.trim()}`));
    }
    lines.push('CATEGORIES:DSA,Revision');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

/* -------------------------------------------------------------------------- */
/* Google Calendar JSON Normalizer                                            */
/* -------------------------------------------------------------------------- */

function extractGoogleDateField(
  field: unknown
): { value: string; allDay: boolean } | null {
  if (typeof field === 'string' && field.trim()) {
    const trimmed = field.trim();
    if (isValidYmd(trimmed)) {
      return { value: trimmed, allDay: true };
    }
    return { value: trimmed, allDay: false };
  }
  if (field && typeof field === 'object') {
    const obj = field as Record<string, unknown>;
    if (typeof obj.date === 'string' && obj.date.trim()) {
      return { value: obj.date.trim(), allDay: true };
    }
    if (typeof obj.dateTime === 'string' && obj.dateTime.trim()) {
      return { value: obj.dateTime.trim(), allDay: false };
    }
  }
  return null;
}

/**
 * Normalizes raw Google Calendar REST / `gcalendar readonly events --json` objects
 * into `CalendarEventItem[]`.
 */
export function parseGoogleCalendarJson(rawEvents: unknown[]): CalendarEventItem[] {
  if (!Array.isArray(rawEvents)) return [];

  const result: CalendarEventItem[] = [];

  for (let i = 0; i < rawEvents.length; i++) {
    const raw = rawEvents[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;

    const rec = raw as Record<string, unknown>;
    if (typeof rec.status === 'string' && rec.status.toLowerCase() === 'cancelled') {
      continue;
    }

    const startInfo = extractGoogleDateField(rec.start);
    if (!startInfo) continue;

    const endInfo = extractGoogleDateField(rec.end);
    const start = startInfo.value;
    const allDay = startInfo.allDay;
    const end = endInfo
      ? endInfo.value
      : allDay && isValidYmd(start)
        ? addDaysYmd(start, 1)
        : start;

    const rawTitle =
      typeof rec.summary === 'string'
        ? rec.summary
        : typeof rec.title === 'string'
          ? rec.title
          : '';
    const title = rawTitle.trim() || '(Untitled Event)';

    const rawDescription = typeof rec.description === 'string' ? rec.description : undefined;
    const description = cleanDescription(rawDescription);

    const eventType = typeof rec.eventType === 'string' ? rec.eventType : undefined;
    let category = classifyCalendarEvent(title, description, eventType);

    // Promote uncategorized events with external attendees to 'meeting'
    if (category === 'other') {
      const hasOtherAttendees =
        rec.hasOtherAttendees === true ||
        (Array.isArray(rec.attendees) &&
          rec.attendees.some(
            (a) => a && typeof a === 'object' && (a as Record<string, unknown>).self !== true
          ));
      if (hasOtherAttendees) {
        category = 'meeting';
      }
    }

    const parsedNums =
      category === 'dsa-reminder' ? extractLeetCodeNumbersFromTitle(title, description) : [];

    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim()
        : `gcal-${start}-${i + 1}`;

    const item: CalendarEventItem = {
      id,
      title,
      start,
      end,
      allDay,
      source: 'google-local',
      category,
    };

    if (description) item.description = description;
    if (parsedNums.length > 0) item.parsedLeetCodeNumbers = parsedNums;
    const safeHtmlLink =
      typeof rec.htmlLink === 'string' ? getSafeExternalUrl(rec.htmlLink) : null;
    if (safeHtmlLink) {
      item.htmlLink = safeHtmlLink;
    }

    result.push(item);
  }

  return result;
}

/* -------------------------------------------------------------------------- */
/* Smart DSA Reminder Candidate Extractor                                     */
/* -------------------------------------------------------------------------- */

function normalizeCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractSupplementalNote(eventTitle: string, lcNumber: number, matchedTitle?: string): string | undefined {
  // Strip leading "LC: 215," or "LC 739 ·" or "146 " prefix
  const stripped = eventTitle
    .trim()
    .replace(new RegExp(`^(?:(?:revise|revisit|solve|practice|redo|review)\\s*[:#-]?\\s*)?(?:(?:lc|leetcode)\\s*[:#-]?\\s*|#)?${lcNumber}\\b\\s*(?:[,·:\\-–—.]+\\s*)?`, 'i'), '')
    .trim();

  if (!stripped) return undefined;

  if (matchedTitle) {
    const normStripped = normalizeCompare(stripped);
    const normMatched = normalizeCompare(matchedTitle);
    if (!normStripped || normStripped === normMatched) {
      return undefined;
    }

    // Check if every word in stripped already appears in matchedTitle (e.g. "lru cache" vs "LRU Cache")
    const matchedWords = new Set(normMatched.split(' '));
    const strippedWords = normStripped.split(' ');
    const novelWords = strippedWords.filter((w) => w.length > 1 && !matchedWords.has(w));
    if (novelWords.length === 0) {
      return undefined;
    }
  }

  return stripped;
}

function extractTopicLabel(title: string): string {
  const cleaned = title
    .trim()
    .replace(/^(?:revise|revisit|review|practice|study|dsa)\s*[:\-–—]?\s*/i, '')
    .trim();
  return cleaned || title.trim();
}

/**
 * Extracts actionable DSA revision import candidates from calendar events.
 * - Splits multi-problem events (e.g. "121, 146, 200") into individual candidates.
 * - Resolves problem numbers & URLs against the local LeetCode index.
 * - Flags topic-only reminders (e.g. "Revise Dynamic Programming") as `kind: 'topic'`
 *   without inventing bogus problem numbers.
 * - Ignores non-DSA events (birthdays, meetings, general academic/SQL study).
 */
export function extractDsaReminderCandidates(
  events: readonly CalendarEventItem[],
  index: readonly LeetCodeProblemMeta[]
): DsaReminderCandidate[] {
  const candidates: DsaReminderCandidate[] = [];

  for (const event of events) {
    if (event.category !== 'dsa-reminder') continue;

    const scheduledDate = extractYmdFromDateValue(event.start);
    if (!scheduledDate) continue;

    // 1. Collect explicit numbers from pre-parsed array or title/description
    const numbers: number[] = [];
    const addNum = (n: number) => {
      if (Number.isSafeInteger(n) && n >= 1 && n <= 9999 && !numbers.includes(n)) {
        numbers.push(n);
      }
    };

    if (Array.isArray(event.parsedLeetCodeNumbers) && event.parsedLeetCodeNumbers.length > 0) {
      for (const n of event.parsedLeetCodeNumbers) addNum(n);
    } else {
      for (const n of extractLeetCodeNumbersFromTitle(event.title, event.description)) {
        addNum(n);
      }
    }

    // 2. Also check for direct LeetCode URLs in title or description
    const urlMatch = parseLeetCodeUrl(event.title) ?? (event.description ? parseLeetCodeUrl(event.description) : null);
    const urlProblem = urlMatch ? findProblemBySlug(index, urlMatch.slug) : undefined;
    if (urlProblem) {
      addNum(urlProblem.id);
    }

    // 3. Emit one candidate per extracted LeetCode problem number
    if (numbers.length > 0) {
      const hasExplicitLcPrefix =
        EXPLICIT_LC_PREFIX_RE.test(event.title) || NUMBER_LIST_TITLE_RE.test(event.title);

      for (const num of numbers) {
        const matched = findProblemByNumber(index, num);
        // Guard against false-positive numbers when the index is populated and there was no explicit LC prefix
        if (!matched && index.length > 0 && !hasExplicitLcPrefix) {
          continue;
        }

        const suggestedTitle = matched
          ? matched.title
          : numbers.length === 1
            ? extractSupplementalNote(event.title, num) ?? `LeetCode #${num}`
            : `LeetCode #${num}`;

        const extractedNote =
          numbers.length === 1
            ? extractSupplementalNote(event.title, num, matched?.title)
            : undefined;

        const candidateKey = `${event.id}::lc-${num}`;
        const candidate: DsaReminderCandidate = {
          candidateId: candidateKey,
          candidateKey,
          eventId: event.id,
          sourceEventId: event.id,
          eventTitle: event.title,
          scheduledDate,
          kind: 'problem',
          leetcodeNumber: num,
          suggestedTitle,
          confidence: matched ? 'high' : 'medium',
        };
        if (matched) {
          candidate.matchedProblem = matched;
          candidate.slug = matched.slug;
          candidate.url = buildLeetCodeUrl(matched.slug);
        }
        if (extractedNote) candidate.extractedNote = extractedNote;

        candidates.push(candidate);
      }
      continue;
    }

    // 4. URL matched a slug that wasn't in the index — preserve canonical URL & slug
    if (urlMatch) {
      const prettySlug = urlMatch.slug
        .split('-')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ');
      const candidateKey = `${event.id}::slug-${urlMatch.slug}`;
      candidates.push({
        candidateId: candidateKey,
        candidateKey,
        eventId: event.id,
        sourceEventId: event.id,
        eventTitle: event.title,
        scheduledDate,
        kind: 'problem',
        slug: urlMatch.slug,
        url: buildLeetCodeUrl(urlMatch.slug),
        suggestedTitle: prettySlug,
        confidence: 'medium',
      });
      continue;
    }

    // 5. Topic-level DSA revision reminder (e.g., "Revise Dynamic Programming")
    const topicLabel = extractTopicLabel(event.title);
    const topicSlug = normalizeCompare(topicLabel).replace(/\s+/g, '-') || 'topic';
    const candidateKey = `${event.id}::topic-${topicSlug}`;
    candidates.push({
      candidateId: candidateKey,
      candidateKey,
      eventId: event.id,
      sourceEventId: event.id,
      eventTitle: event.title,
      scheduledDate,
      kind: 'topic',
      suggestedTitle: event.title.trim(),
      topicLabel,
      confidence: 'medium',
    });
  }

  return candidates;
}
