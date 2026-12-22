export type Difficulty = 'Easy' | 'Medium' | 'Hard';

export type SolveMode = 'independent' | 'hint';

export type RevisionRating = 'forgot' | 'hint' | 'remembered' | 'independent';

export type ConfidenceLevel = 1 | 2 | 3 | 4 | 5;

export type AttemptKind = 'initial' | 'revision' | 'revisit';

export interface AttemptRecord {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO-8601 timestamp
  kind: AttemptKind;
  rating?: RevisionRating;
  solveMode: SolveMode;
  timeTakenMinutes?: number;
  confidence: ConfidenceLevel;
  notes?: string;
  patternTrigger?: string;
  intervalDaysChosen?: number;
  scheduledNextDate?: string; // YYYY-MM-DD
}

export interface ProblemRecord {
  id: string;
  leetcodeNumber?: number;
  slug?: string;
  title: string;
  url: string;
  difficulty: Difficulty;
  topics: string[];
  patterns: string[];
  striverStep?: string;
  customTags: string[];
  dateSolved: string; // YYYY-MM-DD
  timeTakenMinutes?: number;
  solveMode: SolveMode;
  confidence: ConfidenceLevel;
  patternTrigger: string;
  notes: string;
  javaSolution?: string;
  timeComplexity?: string;
  spaceComplexity?: string;
  relatedProblemIds: string[];
  nextRevisionDate: string; // YYYY-MM-DD
  ladderStep: number;
  revisionCount: number;
  attempts: AttemptRecord[];
  createdAt: string; // ISO-8601 timestamp
  updatedAt: string; // ISO-8601 timestamp
}

export interface LeetCodeProblemMeta {
  id: number;
  title: string;
  slug: string;
  difficulty: Difficulty;
  topics?: string[];
  paidOnly?: boolean;
}

export type CalendarEventCategory =
  | 'dsa-reminder'
  | 'study'
  | 'meeting'
  | 'personal'
  | 'other';

export interface CalendarEventItem {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  description?: string;
  source: 'google-local' | 'ics-import';
  category: CalendarEventCategory;
  parsedLeetCodeNumbers?: number[];
  htmlLink?: string;
}

export type JavaTrickCategory =
  | 'HashMap / Map'
  | 'Arrays'
  | 'Collections / List'
  | 'Strings / StringBuilder'
  | 'Sorting / Comparator'
  | 'Queue / Heap / Stack'
  | 'Bit / Math'
  | 'Streams / Misc';

export type PythonTrickCategory =
  | 'Dict / Counter'
  | 'Lists / Slicing'
  | 'Sets / Tuples'
  | 'Strings'
  | 'Heap / Deque'
  | 'Sorting / Bisect'
  | 'Itertools / Math'
  | 'Misc';

export interface JavaTrickAttempt {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO-8601 timestamp
  rating: RevisionRating;
  intervalDaysChosen: number;
  scheduledNextDate: string; // YYYY-MM-DD
}

export interface TrickRecord<TCategory extends string = string> {
  id: string;
  method: string;
  purpose: string;
  category: TCategory;
  example?: string;
  notes?: string;
  dateAdded: string; // YYYY-MM-DD
  nextRevisionDate: string; // YYYY-MM-DD
  ladderStep: number;
  revisionCount: number;
  attempts: JavaTrickAttempt[];
  createdAt: string; // ISO-8601 timestamp
  updatedAt: string; // ISO-8601 timestamp
}

export type JavaTrickRecord = TrickRecord<JavaTrickCategory>;

export type PythonTrickRecord = TrickRecord<PythonTrickCategory>;

export interface AppSettings {
  dailyRevisionCap: number;
  showAllCalendarEvents: boolean;
  dismissedCalendarEventIds: string[];
  importedCalendarEventIds: string[];
  javaTricksSeeded?: boolean;
}

export interface ExportBundle {
  version: 1;
  exportedAt: string;
  problems: ProblemRecord[];
  settings: AppSettings;
  javaTricks?: JavaTrickRecord[];
  pythonTricks?: PythonTrickRecord[];
}

export interface LocalCalendarSnapshotResponse {
  available: boolean;
  syncedAt?: string;
  timeZone?: string;
  events: unknown[];
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  dailyRevisionCap: 6,
  showAllCalendarEvents: false,
  dismissedCalendarEventIds: [],
  importedCalendarEventIds: [],
  javaTricksSeeded: false,
};
