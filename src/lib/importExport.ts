import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type AttemptKind,
  type AttemptRecord,
  type ConfidenceLevel,
  type Difficulty,
  type ExportBundle,
  type JavaTrickAttempt,
  type JavaTrickCategory,
  type JavaTrickRecord,
  type ProblemRecord,
  type PythonTrickCategory,
  type PythonTrickRecord,
  type RevisionRating,
  type SolveMode,
  type TrickRecord,
} from '../types/models';
import { matchDuplicateProblem } from '../db/database';
import { addDays, getTodayDate, isValidDateString } from './dateUtils';
import { JAVA_TRICK_CATEGORIES, PYTHON_TRICK_CATEGORIES } from './javaTricksEngine';
import { suggestInitialInterval } from './revisionEngine';
import { getSafeExternalUrl } from './urlSafety';

export type JsonImportResult =
  | { ok: true; bundle: ExportBundle; warnings: string[] }
  | { ok: false; errors: string[] };

export type CsvImportResult =
  | { ok: true; problems: ProblemRecord[]; warnings: string[] }
  | { ok: false; errors: string[] };

export type ImportMergeMode = 'merge' | 'replace';

export interface MergeImportResult {
  problems: ProblemRecord[];
  addedCount: number;
  mergedCount: number;
  totalCount: number;
}

const VALID_DIFFICULTIES = new Set<Difficulty>(['Easy', 'Medium', 'Hard']);
const VALID_SOLVE_MODES = new Set<SolveMode>(['independent', 'hint']);
const VALID_ATTEMPT_KINDS = new Set<AttemptKind>([
  'initial',
  'revision',
  'revisit',
]);
const VALID_RATINGS = new Set<RevisionRating>([
  'forgot',
  'hint',
  'remembered',
  'independent',
]);
const VALID_TRICK_CATEGORIES = new Set<JavaTrickCategory>(JAVA_TRICK_CATEGORIES);
const VALID_PYTHON_TRICK_CATEGORIES = new Set<PythonTrickCategory>(
  PYTHON_TRICK_CATEGORIES,
);

const CSV_HEADERS = [
  'id',
  'leetcodeNumber',
  'slug',
  'title',
  'url',
  'difficulty',
  'topics',
  'patterns',
  'striverStep',
  'customTags',
  'dateSolved',
  'timeTakenMinutes',
  'solveMode',
  'confidence',
  'patternTrigger',
  'notes',
  'javaSolution',
  'timeComplexity',
  'spaceComplexity',
  'relatedProblemIds',
  'nextRevisionDate',
  'ladderStep',
  'revisionCount',
  'createdAt',
  'updatedAt',
  'attemptsJson',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseDifficulty(raw: unknown): Difficulty | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'easy') return 'Easy';
  if (normalized === 'medium') return 'Medium';
  if (normalized === 'hard') return 'Hard';
  return null;
}

function parseSolveMode(raw: unknown): SolveMode | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'independent') return 'independent';
  if (normalized === 'hint') return 'hint';
  return null;
}

function parseConfidence(raw: unknown): ConfidenceLevel | null {
  const num = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  if (
    typeof num === 'number' &&
    Number.isInteger(num) &&
    num >= 1 &&
    num <= 5
  ) {
    return num as ConfidenceLevel;
  }
  return null;
}

function parseOptionalPositiveInt(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }
  const num = typeof raw === 'string' ? Number(raw.trim()) : raw;
  if (typeof num === 'number' && Number.isInteger(num) && num > 0) {
    return num;
  }
  return undefined;
}

function parseOptionalNonNegNumber(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }
  const num = typeof raw === 'string' ? Number(raw.trim()) : raw;
  if (typeof num === 'number' && Number.isFinite(num) && num >= 0) {
    return num;
  }
  return undefined;
}

function parseStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter(Boolean);
}

function validateAttemptRecord(
  raw: unknown,
  label: string,
  errors: string[],
): AttemptRecord | null {
  if (!isRecord(raw)) {
    errors.push(`${label}: attempt must be an object`);
    return null;
  }

  const kind = raw.kind;
  if (typeof kind !== 'string' || !VALID_ATTEMPT_KINDS.has(kind as AttemptKind)) {
    errors.push(`${label}: invalid attempt kind "${String(kind)}"`);
    return null;
  }

  if (!isValidDateString(raw.date)) {
    errors.push(`${label}: invalid attempt date "${String(raw.date)}"`);
    return null;
  }

  const solveMode = parseSolveMode(raw.solveMode);
  if (!solveMode) {
    errors.push(`${label}: invalid attempt solveMode "${String(raw.solveMode)}"`);
    return null;
  }

  const confidence = parseConfidence(raw.confidence);
  if (!confidence) {
    errors.push(`${label}: invalid attempt confidence "${String(raw.confidence)}"`);
    return null;
  }

  let rating: RevisionRating | undefined;
  if (raw.rating !== undefined && raw.rating !== null && raw.rating !== '') {
    if (
      typeof raw.rating !== 'string' ||
      !VALID_RATINGS.has(raw.rating as RevisionRating)
    ) {
      errors.push(`${label}: invalid attempt rating "${String(raw.rating)}"`);
      return null;
    }
    rating = raw.rating as RevisionRating;
  }

  const timestamp =
    typeof raw.timestamp === 'string' && raw.timestamp.trim().length > 0
      ? raw.timestamp.trim()
      : `${raw.date}T00:00:00.000Z`;

  const id =
    typeof raw.id === 'string' && raw.id.trim().length > 0
      ? raw.id.trim()
      : generateId('att');

  const timeTakenMinutes = parseOptionalNonNegNumber(raw.timeTakenMinutes);
  const intervalDaysChosen = parseOptionalNonNegNumber(raw.intervalDaysChosen);
  const scheduledNextDate = isValidDateString(raw.scheduledNextDate)
    ? raw.scheduledNextDate
    : undefined;

  return {
    id,
    date: raw.date,
    timestamp,
    kind: kind as AttemptKind,
    ...(rating ? { rating } : {}),
    solveMode,
    ...(timeTakenMinutes !== undefined ? { timeTakenMinutes } : {}),
    confidence,
    ...(typeof raw.notes === 'string' ? { notes: raw.notes } : {}),
    ...(typeof raw.patternTrigger === 'string'
      ? { patternTrigger: raw.patternTrigger }
      : {}),
    ...(intervalDaysChosen !== undefined ? { intervalDaysChosen } : {}),
    ...(scheduledNextDate ? { scheduledNextDate } : {}),
  };
}

function validateProblemRecord(
  raw: unknown,
  index: number,
  errors: string[],
  warnings: string[],
): ProblemRecord | null {
  const label = `Problem #${index + 1}`;
  if (!isRecord(raw)) {
    errors.push(`${label}: must be an object`);
    return null;
  }

  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) {
    errors.push(`${label}: missing required "title"`);
    return null;
  }

  const difficulty = parseDifficulty(raw.difficulty);
  if (!difficulty || !VALID_DIFFICULTIES.has(difficulty)) {
    errors.push(
      `${label} ("${title}"): invalid difficulty "${String(raw.difficulty)}" (expected Easy, Medium, or Hard)`,
    );
    return null;
  }

  if (!isValidDateString(raw.dateSolved)) {
    errors.push(
      `${label} ("${title}"): invalid dateSolved "${String(raw.dateSolved)}" (expected YYYY-MM-DD)`,
    );
    return null;
  }

  if (!isValidDateString(raw.nextRevisionDate)) {
    errors.push(
      `${label} ("${title}"): invalid nextRevisionDate "${String(raw.nextRevisionDate)}" (expected YYYY-MM-DD)`,
    );
    return null;
  }

  const solveMode = parseSolveMode(raw.solveMode);
  if (!solveMode || !VALID_SOLVE_MODES.has(solveMode)) {
    errors.push(
      `${label} ("${title}"): invalid solveMode "${String(raw.solveMode)}"`,
    );
    return null;
  }

  const confidence = parseConfidence(raw.confidence);
  if (!confidence) {
    errors.push(
      `${label} ("${title}"): invalid confidence "${String(raw.confidence)}" (expected 1-5)`,
    );
    return null;
  }

  let leetcodeNumber: number | undefined;
  if (
    raw.leetcodeNumber !== undefined &&
    raw.leetcodeNumber !== null &&
    raw.leetcodeNumber !== ''
  ) {
    leetcodeNumber = parseOptionalPositiveInt(raw.leetcodeNumber);
    if (leetcodeNumber === undefined) {
      errors.push(
        `${label} ("${title}"): leetcodeNumber must be a positive integer`,
      );
      return null;
    }
  }

  const attempts: AttemptRecord[] = [];
  if (raw.attempts !== undefined) {
    if (!Array.isArray(raw.attempts)) {
      errors.push(`${label} ("${title}"): "attempts" must be an array`);
      return null;
    }
    const startErrors = errors.length;
    for (let i = 0; i < raw.attempts.length; i += 1) {
      const parsed = validateAttemptRecord(
        raw.attempts[i],
        `${label} ("${title}") attempt #${i + 1}`,
        errors,
      );
      if (parsed) {
        attempts.push(parsed);
      }
    }
    if (errors.length > startErrors) {
      return null;
    }
  } else {
    attempts.push({
      id: generateId('init'),
      date: raw.dateSolved,
      timestamp: `${raw.dateSolved}T00:00:00.000Z`,
      kind: 'initial',
      solveMode,
      confidence,
      scheduledNextDate: raw.nextRevisionDate,
    });
    warnings.push(
      `${label} ("${title}"): missing attempts array; synthesized initial attempt.`,
    );
  }

  const nowIso = new Date().toISOString();
  const createdAt =
    typeof raw.createdAt === 'string' && raw.createdAt.trim()
      ? raw.createdAt.trim()
      : `${raw.dateSolved}T00:00:00.000Z`;
  const updatedAt =
    typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
      ? raw.updatedAt.trim()
      : nowIso;

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : generateId('prob');

  const ladderStepRaw =
    typeof raw.ladderStep === 'number' && Number.isFinite(raw.ladderStep)
      ? Math.max(0, Math.min(4, Math.floor(raw.ladderStep)))
      : 0;

  const revisionCountRaw =
    typeof raw.revisionCount === 'number' &&
    Number.isFinite(raw.revisionCount) &&
    raw.revisionCount >= 0
      ? Math.floor(raw.revisionCount)
      : attempts.filter((a) => a.kind === 'revision').length;

  const timeTakenMinutes = parseOptionalNonNegNumber(raw.timeTakenMinutes);

  const rawUrl = typeof raw.url === 'string' ? raw.url.trim() : '';
  let safeUrl = '';
  if (rawUrl) {
    const validatedUrl = getSafeExternalUrl(rawUrl);
    if (validatedUrl) {
      safeUrl = validatedUrl;
    } else {
      warnings.push(
        `${label} ("${title}"): dropped unsafe or invalid URL "${rawUrl}".`,
      );
    }
  }

  return {
    id,
    ...(leetcodeNumber !== undefined ? { leetcodeNumber } : {}),
    ...(typeof raw.slug === 'string' && raw.slug.trim()
      ? { slug: raw.slug.trim() }
      : {}),
    title,
    url: safeUrl,
    difficulty,
    topics: parseStringArray(raw.topics),
    patterns: parseStringArray(raw.patterns),
    ...(typeof raw.striverStep === 'string' && raw.striverStep.trim()
      ? { striverStep: raw.striverStep.trim() }
      : {}),
    customTags: parseStringArray(raw.customTags),
    dateSolved: raw.dateSolved,
    ...(timeTakenMinutes !== undefined ? { timeTakenMinutes } : {}),
    solveMode,
    confidence,
    patternTrigger:
      typeof raw.patternTrigger === 'string' ? raw.patternTrigger : '',
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    ...(typeof raw.javaSolution === 'string'
      ? { javaSolution: raw.javaSolution }
      : {}),
    ...(typeof raw.timeComplexity === 'string' && raw.timeComplexity.trim()
      ? { timeComplexity: raw.timeComplexity.trim() }
      : {}),
    ...(typeof raw.spaceComplexity === 'string' && raw.spaceComplexity.trim()
      ? { spaceComplexity: raw.spaceComplexity.trim() }
      : {}),
    relatedProblemIds: parseStringArray(raw.relatedProblemIds),
    nextRevisionDate: raw.nextRevisionDate,
    ladderStep: ladderStepRaw,
    revisionCount: revisionCountRaw,
    attempts,
    createdAt,
    updatedAt,
  };
}

function validateSettings(
  raw: unknown,
  warnings: string[],
): AppSettings {
  if (!isRecord(raw)) {
    if (raw !== undefined) {
      warnings.push('Invalid settings object in JSON; using defaults.');
    }
    return {
      ...DEFAULT_APP_SETTINGS,
      dismissedCalendarEventIds: [],
      importedCalendarEventIds: [],
    };
  }

  const dailyRevisionCap =
    typeof raw.dailyRevisionCap === 'number' &&
    Number.isFinite(raw.dailyRevisionCap) &&
    raw.dailyRevisionCap >= 1
      ? Math.floor(raw.dailyRevisionCap)
      : DEFAULT_APP_SETTINGS.dailyRevisionCap;

  return {
    dailyRevisionCap,
    showAllCalendarEvents:
      typeof raw.showAllCalendarEvents === 'boolean'
        ? raw.showAllCalendarEvents
        : DEFAULT_APP_SETTINGS.showAllCalendarEvents,
    dismissedCalendarEventIds: parseStringArray(raw.dismissedCalendarEventIds),
    importedCalendarEventIds: parseStringArray(raw.importedCalendarEventIds),
    javaTricksSeeded:
      typeof raw.javaTricksSeeded === 'boolean'
        ? raw.javaTricksSeeded
        : Boolean(DEFAULT_APP_SETTINGS.javaTricksSeeded),
  };
}

function validateJavaTrickAttempt(
  raw: unknown,
  label: string,
  errors: string[],
): JavaTrickAttempt | null {
  if (!isRecord(raw)) {
    errors.push(`${label}: expected an attempt object.`);
    return null;
  }
  if (typeof raw.date !== 'string' || !isValidDateString(raw.date)) {
    errors.push(`${label}: invalid date "${String(raw.date)}" (expected YYYY-MM-DD).`);
    return null;
  }
  if (
    typeof raw.rating !== 'string' ||
    !VALID_RATINGS.has(raw.rating as RevisionRating)
  ) {
    errors.push(`${label}: invalid rating "${String(raw.rating)}".`);
    return null;
  }
  const intervalDaysChosen =
    typeof raw.intervalDaysChosen === 'number' &&
    Number.isFinite(raw.intervalDaysChosen) &&
    raw.intervalDaysChosen >= 0
      ? Math.floor(raw.intervalDaysChosen)
      : 1;
  const scheduledNextDate =
    typeof raw.scheduledNextDate === 'string' &&
    isValidDateString(raw.scheduledNextDate)
      ? raw.scheduledNextDate
      : addDays(raw.date, intervalDaysChosen);

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : generateId('trev'),
    date: raw.date,
    timestamp:
      typeof raw.timestamp === 'string' && raw.timestamp.trim()
        ? raw.timestamp.trim()
        : `${raw.date}T00:00:00.000Z`,
    rating: raw.rating as RevisionRating,
    intervalDaysChosen,
    scheduledNextDate,
  };
}

function validateTrickRecord<TCategory extends string>(
  raw: unknown,
  index: number,
  options: {
    labelPrefix: string;
    idPrefix: string;
    validCategories: ReadonlySet<TCategory>;
    fallbackCategory: TCategory;
  },
  errors: string[],
  warnings: string[],
): TrickRecord<TCategory> | null {
  const label = `${options.labelPrefix} #${index + 1}`;
  if (!isRecord(raw)) {
    errors.push(`${label}: expected an object.`);
    return null;
  }
  const method = typeof raw.method === 'string' ? raw.method.trim() : '';
  if (!method) {
    errors.push(`${label}: missing required "method".`);
    return null;
  }
  const purpose = typeof raw.purpose === 'string' ? raw.purpose.trim() : '';
  if (!purpose) {
    errors.push(`${label} ("${method}"): missing required "purpose".`);
    return null;
  }
  const today = getTodayDate();
  const dateAdded =
    typeof raw.dateAdded === 'string' && isValidDateString(raw.dateAdded)
      ? raw.dateAdded
      : today;
  if (typeof raw.dateAdded !== 'string' || !isValidDateString(raw.dateAdded)) {
    warnings.push(`${label} ("${method}"): missing/invalid dateAdded; defaulted to ${today}.`);
  }
  const nextRevisionDate =
    typeof raw.nextRevisionDate === 'string' &&
    isValidDateString(raw.nextRevisionDate)
      ? raw.nextRevisionDate
      : addDays(dateAdded, 1);

  const rawCategory =
    typeof raw.category === 'string' ? raw.category.trim() : '';
  const category: TCategory = options.validCategories.has(
    rawCategory as TCategory,
  )
    ? (rawCategory as TCategory)
    : options.fallbackCategory;
  if (rawCategory && !options.validCategories.has(rawCategory as TCategory)) {
    warnings.push(
      `${label} ("${method}"): unknown category "${rawCategory}"; mapped to "${options.fallbackCategory}".`,
    );
  }

  const attempts: JavaTrickAttempt[] = [];
  if (Array.isArray(raw.attempts)) {
    const startErrors = errors.length;
    for (let i = 0; i < raw.attempts.length; i += 1) {
      const validAttempt = validateJavaTrickAttempt(
        raw.attempts[i],
        `${label} ("${method}") attempt #${i + 1}`,
        errors,
      );
      if (validAttempt) {
        attempts.push(validAttempt);
      }
    }
    if (errors.length > startErrors) {
      return null;
    }
  }

  const ladderStep =
    typeof raw.ladderStep === 'number' && Number.isFinite(raw.ladderStep)
      ? Math.max(0, Math.min(4, Math.floor(raw.ladderStep)))
      : 0;
  const revisionCount =
    typeof raw.revisionCount === 'number' &&
    Number.isFinite(raw.revisionCount) &&
    raw.revisionCount >= 0
      ? Math.floor(raw.revisionCount)
      : attempts.length;
  const createdAt =
    typeof raw.createdAt === 'string' && raw.createdAt.trim()
      ? raw.createdAt.trim()
      : `${dateAdded}T00:00:00.000Z`;
  const updatedAt =
    typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
      ? raw.updatedAt.trim()
      : new Date().toISOString();

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : generateId(options.idPrefix),
    method,
    purpose,
    category,
    ...(typeof raw.example === 'string' && raw.example.length > 0
      ? { example: raw.example }
      : {}),
    ...(typeof raw.notes === 'string' && raw.notes.length > 0
      ? { notes: raw.notes }
      : {}),
    dateAdded,
    nextRevisionDate,
    ladderStep,
    revisionCount,
    attempts,
    createdAt,
    updatedAt,
  };
}

/**
 * Serializes problems, settings, and optional Java/Python tricks into a
 * versioned `ExportBundle` JSON string.
 */
export function exportToJson(
  problems: readonly ProblemRecord[],
  settings: AppSettings = DEFAULT_APP_SETTINGS,
  exportedAt: string = new Date().toISOString(),
  javaTricks?: readonly JavaTrickRecord[],
  pythonTricks?: readonly PythonTrickRecord[],
): string {
  const bundle: ExportBundle = {
    version: 1,
    exportedAt,
    problems: [...problems],
    settings: {
      dailyRevisionCap: settings.dailyRevisionCap,
      showAllCalendarEvents: settings.showAllCalendarEvents,
      dismissedCalendarEventIds: [...settings.dismissedCalendarEventIds],
      importedCalendarEventIds: [...settings.importedCalendarEventIds],
      ...(settings.javaTricksSeeded !== undefined
        ? { javaTricksSeeded: settings.javaTricksSeeded }
        : {}),
    },
    ...(javaTricks !== undefined ? { javaTricks: [...javaTricks] } : {}),
    ...(pythonTricks !== undefined ? { pythonTricks: [...pythonTricks] } : {}),
  };
  return JSON.stringify(bundle, null, 2);
}

/**
 * Strictly parses and validates an exported JSON bundle string.
 */
export function parseJsonImport(rawText: string): JsonImportResult {
  if (!rawText || !rawText.trim()) {
    return { ok: false, errors: ['JSON input is empty.'] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Syntax error';
    return { ok: false, errors: [`Invalid JSON syntax: ${message}`] };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      errors: ['Expected a top-level JSON object containing { version: 1, problems: [...] }.'],
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];

  if (parsed.version !== 1) {
    errors.push(
      `Unsupported export bundle version "${String(parsed.version)}" (expected 1).`,
    );
  }

  if (!Array.isArray(parsed.problems)) {
    errors.push('Missing or invalid "problems" array.');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const rawProblems = parsed.problems as unknown[];
  const validatedProblems: ProblemRecord[] = [];
  for (let i = 0; i < rawProblems.length; i += 1) {
    const valid = validateProblemRecord(rawProblems[i], i, errors, warnings);
    if (valid) {
      validatedProblems.push(valid);
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const settings = validateSettings(parsed.settings, warnings);

  let validatedJavaTricks: JavaTrickRecord[] | undefined;
  if (parsed.javaTricks !== undefined) {
    if (!Array.isArray(parsed.javaTricks)) {
      errors.push('Invalid "javaTricks" field (expected an array).');
      return { ok: false, errors };
    }
    validatedJavaTricks = [];
    for (let i = 0; i < parsed.javaTricks.length; i += 1) {
      const valid = validateTrickRecord(
        parsed.javaTricks[i],
        i,
        {
          labelPrefix: 'Java trick',
          idPrefix: 'trick',
          validCategories: VALID_TRICK_CATEGORIES,
          fallbackCategory: 'Streams / Misc',
        },
        errors,
        warnings,
      );
      if (valid) {
        validatedJavaTricks.push(valid);
      }
    }
    if (errors.length > 0) {
      return { ok: false, errors };
    }
  }

  let validatedPythonTricks: PythonTrickRecord[] | undefined;
  if (parsed.pythonTricks !== undefined) {
    if (!Array.isArray(parsed.pythonTricks)) {
      errors.push('Invalid "pythonTricks" field (expected an array).');
      return { ok: false, errors };
    }
    validatedPythonTricks = [];
    for (let i = 0; i < parsed.pythonTricks.length; i += 1) {
      const valid = validateTrickRecord(
        parsed.pythonTricks[i],
        i,
        {
          labelPrefix: 'Python trick',
          idPrefix: 'pytrick',
          validCategories: VALID_PYTHON_TRICK_CATEGORIES,
          fallbackCategory: 'Misc',
        },
        errors,
        warnings,
      );
      if (valid) {
        validatedPythonTricks.push(valid);
      }
    }
    if (errors.length > 0) {
      return { ok: false, errors };
    }
  }

  const exportedAt =
    typeof parsed.exportedAt === 'string' && parsed.exportedAt.trim()
      ? parsed.exportedAt.trim()
      : new Date().toISOString();

  return {
    ok: true,
    bundle: {
      version: 1,
      exportedAt,
      problems: validatedProblems,
      settings,
      ...(validatedJavaTricks !== undefined
        ? { javaTricks: validatedJavaTricks }
        : {}),
      ...(validatedPythonTricks !== undefined
        ? { pythonTricks: validatedPythonTricks }
        : {}),
    },
    warnings,
  };
}

function escapeCsvCell(value: string): string {
  if (
    value.includes(',') ||
    value.includes('"') ||
    value.includes('\n') ||
    value.includes('\r')
  ) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Exports problems to an RFC 4180 compliant CSV string, safely quoting commas,
 * double quotes, and multiline Java solutions or notes.
 */
export function exportToCsv(problems: readonly ProblemRecord[]): string {
  const lines: string[] = [CSV_HEADERS.join(',')];

  for (const p of problems) {
    const row: string[] = [
      p.id,
      p.leetcodeNumber !== undefined ? String(p.leetcodeNumber) : '',
      p.slug ?? '',
      p.title,
      p.url,
      p.difficulty,
      p.topics.join('; '),
      p.patterns.join('; '),
      p.striverStep ?? '',
      p.customTags.join('; '),
      p.dateSolved,
      p.timeTakenMinutes !== undefined ? String(p.timeTakenMinutes) : '',
      p.solveMode,
      String(p.confidence),
      p.patternTrigger,
      p.notes,
      p.javaSolution ?? '',
      p.timeComplexity ?? '',
      p.spaceComplexity ?? '',
      p.relatedProblemIds.join('; '),
      p.nextRevisionDate,
      String(p.ladderStep),
      String(p.revisionCount),
      p.createdAt,
      p.updatedAt,
      JSON.stringify(p.attempts),
    ];

    lines.push(row.map(escapeCsvCell).join(','));
  }

  return lines.join('\r\n');
}

/**
 * RFC 4180 state-machine CSV parser supporting quoted commas, escaped `""`,
 * and multiline quoted fields (CRLF and LF).
 */
export function parseRfc4180CsvRows(rawCsv: string): {
  rows: string[][];
  error?: string;
} {
  const text = rawCsv.replace(/^\uFEFF/, '');
  if (!text.trim()) {
    return { rows: [] };
  }

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
    } else if (ch === '"' && currentField.length === 0) {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else if (ch === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (inQuotes) {
    return { rows: [], error: 'Unclosed quoted field in CSV input.' };
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  // Drop completely empty trailing lines.
  const nonEmptyRows = rows.filter(
    (row) => !(row.length === 1 && row[0].trim() === ''),
  );
  return { rows: nonEmptyRows };
}

function splitDelimitedList(raw: string): string[] {
  if (!raw.trim()) {
    return [];
  }
  const delimiter = raw.includes(';') ? ';' : '|';
  return raw
    .split(delimiter)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Parses an RFC 4180 CSV export (or minimal compatible CSV) into validated `ProblemRecord[]`.
 */
export function parseCsvImport(
  csvText: string,
  today: string = getTodayDate(),
): CsvImportResult {
  const { rows, error } = parseRfc4180CsvRows(csvText);
  if (error) {
    return { ok: false, errors: [error] };
  }
  if (rows.length === 0) {
    return { ok: false, errors: ['CSV input is empty.'] };
  }
  if (rows.length === 1) {
    return { ok: false, errors: ['CSV contains headers but no data rows.'] };
  }

  const headerIndex = new Map<string, number>();
  rows[0].forEach((header, idx) => {
    headerIndex.set(header.trim().toLowerCase(), idx);
  });

  if (!headerIndex.has('title')) {
    return {
      ok: false,
      errors: ['CSV header is missing required "title" column.'],
    };
  }

  const getCell = (row: string[], ...aliases: string[]): string => {
    for (const alias of aliases) {
      const idx = headerIndex.get(alias.toLowerCase());
      if (idx !== undefined && idx < row.length) {
        return row[idx];
      }
    }
    return '';
  };

  const errors: string[] = [];
  const warnings: string[] = [];
  const problems: ProblemRecord[] = [];

  for (let rowIdx = 1; rowIdx < rows.length; rowIdx += 1) {
    const row = rows[rowIdx];
    const rowNum = rowIdx + 1;

    const title = getCell(row, 'title').trim();
    if (!title) {
      errors.push(`Row ${rowNum}: missing required "title".`);
      continue;
    }

    const rawDifficulty = getCell(row, 'difficulty').trim() || 'Medium';
    const difficulty = parseDifficulty(rawDifficulty);
    if (!difficulty) {
      errors.push(
        `Row ${rowNum} ("${title}"): invalid difficulty "${rawDifficulty}".`,
      );
      continue;
    }

    const rawLcNum = getCell(row, 'leetcodeNumber', 'lc', 'number').trim();
    let leetcodeNumber: number | undefined;
    if (rawLcNum !== '') {
      leetcodeNumber = parseOptionalPositiveInt(rawLcNum);
      if (leetcodeNumber === undefined) {
        errors.push(
          `Row ${rowNum} ("${title}"): invalid leetcodeNumber "${rawLcNum}".`,
        );
        continue;
      }
    }

    const rawDateSolved = getCell(row, 'dateSolved', 'date_solved').trim();
    const dateSolved = rawDateSolved || today;
    if (!isValidDateString(dateSolved)) {
      errors.push(
        `Row ${rowNum} ("${title}"): invalid dateSolved "${rawDateSolved}".`,
      );
      continue;
    }

    const rawSolveMode =
      getCell(row, 'solveMode', 'solve_mode').trim() || 'independent';
    const solveMode = parseSolveMode(rawSolveMode);
    if (!solveMode) {
      errors.push(
        `Row ${rowNum} ("${title}"): invalid solveMode "${rawSolveMode}".`,
      );
      continue;
    }

    const rawConfidence = getCell(row, 'confidence').trim() || '3';
    const confidence = parseConfidence(rawConfidence);
    if (!confidence) {
      errors.push(
        `Row ${rowNum} ("${title}"): invalid confidence "${rawConfidence}" (expected 1-5).`,
      );
      continue;
    }

    const defaultInit = suggestInitialInterval(solveMode, confidence);
    const rawNextDate = getCell(
      row,
      'nextRevisionDate',
      'next_revision_date',
    ).trim();
    const nextRevisionDate =
      rawNextDate || addDays(dateSolved, defaultInit.days);
    if (!isValidDateString(nextRevisionDate)) {
      errors.push(
        `Row ${rowNum} ("${title}"): invalid nextRevisionDate "${rawNextDate}".`,
      );
      continue;
    }

    const rawLadder = getCell(row, 'ladderStep', 'ladder_step').trim();
    const ladderStep =
      rawLadder !== '' && Number.isFinite(Number(rawLadder))
        ? Math.max(0, Math.min(4, Math.floor(Number(rawLadder))))
        : defaultInit.ladderStep;

    const rawTime = getCell(row, 'timeTakenMinutes', 'time_minutes').trim();
    const timeTakenMinutes = parseOptionalNonNegNumber(rawTime);

    const rawAttemptsJson = getCell(row, 'attemptsJson', 'attempts').trim();
    let attempts: AttemptRecord[] = [];
    if (rawAttemptsJson) {
      try {
        const parsedAttempts = JSON.parse(rawAttemptsJson) as unknown;
        if (!Array.isArray(parsedAttempts)) {
          errors.push(`Row ${rowNum} ("${title}"): attemptsJson must be a JSON array.`);
          continue;
        }
        const beforeErr = errors.length;
        for (let i = 0; i < parsedAttempts.length; i += 1) {
          const att = validateAttemptRecord(
            parsedAttempts[i],
            `Row ${rowNum} ("${title}") attempt #${i + 1}`,
            errors,
          );
          if (att) {
            attempts.push(att);
          }
        }
        if (errors.length > beforeErr) {
          continue;
        }
      } catch {
        errors.push(`Row ${rowNum} ("${title}"): invalid JSON in attemptsJson column.`);
        continue;
      }
    } else {
      attempts = [
        {
          id: generateId('init'),
          date: dateSolved,
          timestamp: `${dateSolved}T00:00:00.000Z`,
          kind: 'initial',
          solveMode,
          confidence,
          ...(timeTakenMinutes !== undefined ? { timeTakenMinutes } : {}),
          scheduledNextDate: nextRevisionDate,
        },
      ];
    }

    const rawRevCount = getCell(row, 'revisionCount', 'revision_count').trim();
    const revisionCount =
      rawRevCount !== '' && Number.isFinite(Number(rawRevCount)) && Number(rawRevCount) >= 0
        ? Math.floor(Number(rawRevCount))
        : attempts.filter((a) => a.kind === 'revision').length;

    const createdAt =
      getCell(row, 'createdAt').trim() || `${dateSolved}T00:00:00.000Z`;
    const updatedAt = getCell(row, 'updatedAt').trim() || createdAt;
    const id = getCell(row, 'id').trim() || generateId('prob');
    const slug = getCell(row, 'slug').trim();
    const striverStep = getCell(row, 'striverStep', 'striver_step').trim();
    const javaSolution = getCell(row, 'javaSolution', 'java_solution');
    const timeComplexity = getCell(row, 'timeComplexity', 'time_complexity').trim();
    const spaceComplexity = getCell(
      row,
      'spaceComplexity',
      'space_complexity',
    ).trim();

    const rawUrl = getCell(row, 'url').trim();
    let safeUrl = '';
    if (rawUrl) {
      const validatedUrl = getSafeExternalUrl(rawUrl);
      if (validatedUrl) {
        safeUrl = validatedUrl;
      } else {
        warnings.push(
          `Row ${rowNum} ("${title}"): dropped unsafe or invalid URL "${rawUrl}".`,
        );
      }
    }

    problems.push({
      id,
      ...(leetcodeNumber !== undefined ? { leetcodeNumber } : {}),
      ...(slug ? { slug } : {}),
      title,
      url: safeUrl,
      difficulty,
      topics: splitDelimitedList(getCell(row, 'topics')),
      patterns: splitDelimitedList(getCell(row, 'patterns')),
      ...(striverStep ? { striverStep } : {}),
      customTags: splitDelimitedList(getCell(row, 'customTags', 'tags')),
      dateSolved,
      ...(timeTakenMinutes !== undefined ? { timeTakenMinutes } : {}),
      solveMode,
      confidence,
      patternTrigger: getCell(row, 'patternTrigger', 'pattern_trigger'),
      notes: getCell(row, 'notes'),
      ...(javaSolution !== '' ? { javaSolution } : {}),
      ...(timeComplexity ? { timeComplexity } : {}),
      ...(spaceComplexity ? { spaceComplexity } : {}),
      relatedProblemIds: splitDelimitedList(
        getCell(row, 'relatedProblemIds', 'related_problem_ids'),
      ),
      nextRevisionDate,
      ladderStep,
      revisionCount,
      attempts,
      createdAt,
      updatedAt,
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, problems, warnings };
}

function mergeUniqueStrings(
  primary: readonly string[],
  secondary: readonly string[],
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of [...primary, ...secondary]) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(trimmed);
    }
  }
  return result;
}

function mergeAttempts(
  existingAttempts: readonly AttemptRecord[],
  incomingAttempts: readonly AttemptRecord[],
): AttemptRecord[] {
  const byId = new Set<string>();
  const bySignature = new Set<string>();
  const merged: AttemptRecord[] = [];

  for (const attempt of [...existingAttempts, ...incomingAttempts]) {
    const sig = `${attempt.kind}|${attempt.date}|${attempt.timestamp}|${attempt.rating ?? ''}`;
    if (byId.has(attempt.id) || bySignature.has(sig)) {
      continue;
    }
    byId.add(attempt.id);
    bySignature.add(sig);
    merged.push({ ...attempt });
  }

  merged.sort((a, b) => {
    if (a.timestamp !== b.timestamp) {
      return a.timestamp.localeCompare(b.timestamp);
    }
    return a.date.localeCompare(b.date);
  });

  return merged;
}

function mergeTwoProblems(
  existing: ProblemRecord,
  incoming: ProblemRecord,
): ProblemRecord {
  const incomingIsNewer = incoming.updatedAt > existing.updatedAt;
  const newer = incomingIsNewer ? incoming : existing;
  const older = incomingIsNewer ? existing : incoming;

  const mergedAttempts = mergeAttempts(existing.attempts, incoming.attempts);
  const revisionAttemptsCount = mergedAttempts.filter(
    (a) => a.kind === 'revision',
  ).length;

  const earliestDateSolved =
    existing.dateSolved <= incoming.dateSolved
      ? existing.dateSolved
      : incoming.dateSolved;
  const earliestCreatedAt =
    existing.createdAt <= incoming.createdAt
      ? existing.createdAt
      : incoming.createdAt;
  const latestUpdatedAt =
    existing.updatedAt >= incoming.updatedAt
      ? existing.updatedAt
      : incoming.updatedAt;

  const leetcodeNumber = newer.leetcodeNumber ?? older.leetcodeNumber;
  const slug = newer.slug || older.slug;
  const striverStep = newer.striverStep || older.striverStep;
  const javaSolution = newer.javaSolution || older.javaSolution;
  const timeComplexity = newer.timeComplexity || older.timeComplexity;
  const spaceComplexity = newer.spaceComplexity || older.spaceComplexity;
  const timeTakenMinutes = newer.timeTakenMinutes ?? older.timeTakenMinutes;
  const safeUrl =
    getSafeExternalUrl(newer.url) ?? getSafeExternalUrl(older.url) ?? '';

  return {
    id: existing.id,
    ...(leetcodeNumber !== undefined ? { leetcodeNumber } : {}),
    ...(slug ? { slug } : {}),
    title: newer.title || older.title,
    url: safeUrl,
    difficulty: newer.difficulty,
    topics: mergeUniqueStrings(existing.topics, incoming.topics),
    patterns: mergeUniqueStrings(existing.patterns, incoming.patterns),
    ...(striverStep ? { striverStep } : {}),
    customTags: mergeUniqueStrings(existing.customTags, incoming.customTags),
    dateSolved: earliestDateSolved,
    ...(timeTakenMinutes !== undefined ? { timeTakenMinutes } : {}),
    solveMode: newer.solveMode,
    confidence: newer.confidence,
    patternTrigger: newer.patternTrigger || older.patternTrigger,
    notes: newer.notes || older.notes,
    ...(javaSolution ? { javaSolution } : {}),
    ...(timeComplexity ? { timeComplexity } : {}),
    ...(spaceComplexity ? { spaceComplexity } : {}),
    relatedProblemIds: [...existing.relatedProblemIds],
    nextRevisionDate: newer.nextRevisionDate,
    ladderStep: newer.ladderStep,
    revisionCount: Math.max(
      existing.revisionCount,
      incoming.revisionCount,
      revisionAttemptsCount,
    ),
    attempts: mergedAttempts,
    createdAt: earliestCreatedAt,
    updatedAt: latestUpdatedAt,
  };
}

/**
 * Merges or replaces problems using `matchDuplicateProblem` to prevent duplicate
 * entries, regenerate colliding non-duplicate IDs, remap and sanitize
 * `relatedProblemIds`, and enforce bidirectional sibling symmetry.
 */
export function mergeImportedProblems(
  existing: readonly ProblemRecord[],
  incoming: readonly ProblemRecord[],
  mode: ImportMergeMode = 'merge',
): MergeImportResult {
  const working: ProblemRecord[] =
    mode === 'replace'
      ? []
      : existing.map((p) => ({
          ...p,
          url: getSafeExternalUrl(p.url) ?? '',
          relatedProblemIds: [...p.relatedProblemIds],
          attempts: p.attempts.map((a) => ({ ...a })),
        }));

  const usedIds = new Set<string>(working.map((p) => p.id));
  const incomingIdRemap = new Map<string, string>();
  const existingRelatedById = new Map<string, string[]>(
    working.map((p) => [p.id, [...p.relatedProblemIds]]),
  );
  const incomingRelatedByFinalId = new Map<string, string[]>();

  let addedCount = 0;
  let mergedCount = 0;

  for (const item of incoming) {
    const safeItemUrl = getSafeExternalUrl(item.url) ?? '';
    const sanitizedIncoming: ProblemRecord = {
      ...item,
      url: safeItemUrl,
    };

    const duplicate = matchDuplicateProblem(working, {
      leetcodeNumber: sanitizedIncoming.leetcodeNumber,
      slug: sanitizedIncoming.slug,
      url: sanitizedIncoming.url,
      title: sanitizedIncoming.title,
    });

    if (duplicate) {
      const idx = working.findIndex((p) => p.id === duplicate.problem.id);
      if (idx !== -1) {
        const targetId = working[idx].id;
        if (sanitizedIncoming.id) {
          incomingIdRemap.set(sanitizedIncoming.id, targetId);
        }
        working[idx] = mergeTwoProblems(working[idx], sanitizedIncoming);
        const pendingIncomingRels = incomingRelatedByFinalId.get(targetId) ?? [];
        pendingIncomingRels.push(...sanitizedIncoming.relatedProblemIds);
        incomingRelatedByFinalId.set(targetId, pendingIncomingRels);
        mergedCount += 1;
      }
    } else {
      let finalId = sanitizedIncoming.id.trim();
      if (!finalId || usedIds.has(finalId)) {
        do {
          finalId = generateId('prob');
        } while (usedIds.has(finalId));
      }
      if (sanitizedIncoming.id && sanitizedIncoming.id !== finalId) {
        incomingIdRemap.set(sanitizedIncoming.id, finalId);
      }
      usedIds.add(finalId);

      working.push({
        ...sanitizedIncoming,
        id: finalId,
        relatedProblemIds: [],
        attempts: sanitizedIncoming.attempts.map((a) => ({ ...a })),
      });
      incomingRelatedByFinalId.set(finalId, [
        ...sanitizedIncoming.relatedProblemIds,
      ]);
      addedCount += 1;
    }
  }

  // Pass 2: Remap incoming relatedProblemIds, strip self-references & dangling IDs
  const validIds = new Set<string>(working.map((p) => p.id));
  const adjacency = new Map<string, Set<string>>(
    working.map((p) => [p.id, new Set<string>()]),
  );

  for (const problem of working) {
    const relSet = adjacency.get(problem.id)!;

    const existingRels = existingRelatedById.get(problem.id) ?? [];
    for (const relId of existingRels) {
      if (relId && relId !== problem.id && validIds.has(relId)) {
        relSet.add(relId);
      }
    }

    const incomingRels = incomingRelatedByFinalId.get(problem.id) ?? [];
    for (const rawRelId of incomingRels) {
      const mapped = incomingIdRemap.get(rawRelId) ?? rawRelId;
      if (mapped && mapped !== problem.id && validIds.has(mapped)) {
        relSet.add(mapped);
      }
    }
  }

  // Pass 3: Enforce bidirectional sibling symmetry
  for (const [id, relSet] of adjacency.entries()) {
    for (const targetId of Array.from(relSet)) {
      const targetSet = adjacency.get(targetId);
      if (targetSet) {
        targetSet.add(id);
      }
    }
  }

  const normalizedProblems = working.map((p) => ({
    ...p,
    relatedProblemIds: Array.from(adjacency.get(p.id) ?? []),
  }));

  return {
    problems: normalizedProblems,
    addedCount,
    mergedCount,
    totalCount: normalizedProblems.length,
  };
}
