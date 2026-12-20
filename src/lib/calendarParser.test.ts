import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  classifyCalendarEvent,
  extractDsaReminderCandidates,
  generateRevisionsIcs,
  parseGoogleCalendarJson,
  parseIcsCalendar,
} from './calendarParser';
import { hydrateLeetCodeIndex } from './leetcodeSearch';

const INDEX_PATH = resolve(process.cwd(), 'public', 'data', 'leetcode-index.json');
const fullIndex = hydrateLeetCodeIndex(JSON.parse(readFileSync(INDEX_PATH, 'utf8')));

describe('calendarParser', () => {
  describe('classifyCalendarEvent', () => {
    it('classifies DSA reminders accurately', () => {
      expect(classifyCalendarEvent('121 Best Time to Buy and Sell Stock')).toBe('dsa-reminder');
      expect(classifyCalendarEvent('146 lru cache')).toBe('dsa-reminder');
      expect(classifyCalendarEvent('121, 146, 200')).toBe('dsa-reminder');
      expect(classifyCalendarEvent('Revise Dynamic Programming')).toBe('dsa-reminder');
      expect(classifyCalendarEvent('LC 74 · Search a 2D Matrix')).toBe('dsa-reminder');
      expect(classifyCalendarEvent('739 daily temperatures')).toBe('dsa-reminder');
      expect(classifyCalendarEvent('200 number of islands')).toBe('dsa-reminder');
      expect(classifyCalendarEvent('LC: 215, revise heap, kth largest ')).toBe('dsa-reminder');
    });

    it('separates personal noise, meetings, and general study from DSA', () => {
      expect(classifyCalendarEvent("Alex's Birthday", undefined, 'birthday')).toBe('personal');
      expect(classifyCalendarEvent('Happy birthday!')).toBe('personal');
      expect(classifyCalendarEvent('Team Weekly Sync', 'Weekly online meeting')).toBe('meeting');
      expect(
        classifyCalendarEvent(
          'Database & SQL Lab',
          '2-hour relational schema lab in Docker and core SQL queries.'
        )
      ).toBe('study');
      expect(
        classifyCalendarEvent('Systems Design Study', '1-hour reading on caching and queues')
      ).toBe('study');
      expect(classifyCalendarEvent('Revise Formal Logic', undefined, 'focusTime')).toBe('study');
      expect(classifyCalendarEvent('2026 Semester Roadmap')).toBe('other');
      expect(classifyCalendarEvent('2-hour study block')).toBe('study');
      expect(classifyCalendarEvent('10 minutes break')).toBe('other');
    });
  });

  describe('parseIcsCalendar and generateRevisionsIcs', () => {
    it('generates valid RFC 5545 ICS with CRLF, exclusive all-day DTEND, and round-trips cleanly', () => {
      const ics = generateRevisionsIcs(
        [
          {
            id: 'prob-146',
            title: 'LRU Cache',
            leetcodeNumber: 146,
            nextRevisionDate: '2026-06-30',
            patternTrigger: 'Doubly linked list + HashMap; O(1) get and put',
            patterns: ['Linked List', 'Hashing'],
            url: 'https://leetcode.com/problems/lru-cache/',
          },
          {
            id: 'prob-custom',
            title: 'Morris Inorder Traversal',
            nextRevisionDate: '2026-02-28',
            patternTrigger: 'Threaded binary tree',
          },
        ],
        new Date('2026-06-15T12:00:00Z')
      );

      expect(ics).toContain('\r\n');
      expect(ics).toContain('BEGIN:VCALENDAR\r\n');
      expect(ics).toContain('DTSTAMP:20260615T120000Z\r\n');
      expect(ics).toContain('DTSTART;VALUE=DATE:20260630\r\n');
      expect(ics).toContain('DTEND;VALUE=DATE:20260701\r\n');
      expect(ics).toContain('DTSTART;VALUE=DATE:20260228\r\n');
      expect(ics).toContain('DTEND;VALUE=DATE:20260301\r\n');
      expect(ics).toContain('SUMMARY:Revise: LC 146 · LRU Cache');

      const parsed = parseIcsCalendar(ics);
      expect(parsed).toHaveLength(2);

      expect(parsed[0].title).toBe('Revise: LC 146 · LRU Cache');
      expect(parsed[0].allDay).toBe(true);
      expect(parsed[0].start).toBe('2026-06-30');
      expect(parsed[0].end).toBe('2026-07-01');
      expect(parsed[0].source).toBe('ics-import');
      expect(parsed[0].category).toBe('dsa-reminder');
      expect(parsed[0].parsedLeetCodeNumbers).toEqual([146]);
      expect(parsed[0].description).toContain('Doubly linked list + HashMap; O(1) get and put');
      expect(parsed[0].description).toContain('Patterns: Linked List, Hashing');
      expect(parsed[0].htmlLink).toBe('https://leetcode.com/problems/lru-cache/');

      expect(parsed[1].title).toBe('Revise: Morris Inorder Traversal');
      expect(parsed[1].start).toBe('2026-02-28');
      expect(parsed[1].end).toBe('2026-03-01');
    });

    it('unfolds multi-line ICS properties, ignores VALARM blocks, strips unsafe URLs, and handles timed events', () => {
      const sampleIcs = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'BEGIN:VEVENT',
        'UID:evt-folded-1',
        'DTSTART;TZID="Asia/Kolkata":20260618T193000',
        'DTEND;TZID="Asia/Kolkata":20260618T203000',
        'SUMMARY:LC 74 · Search a',
        '  2D Matrix',
        'DESCRIPTION:Line 1\\nCheck row\\, col\\; mid\\\\ok',
        'URL:javascript:alert(1)',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'DESCRIPTION:Alarm reminder should not overwrite event description',
        'END:VALARM',
        'END:VEVENT',
        'BEGIN:VEVENT',
        'UID:evt-cancelled',
        'STATUS:CANCELLED',
        'DTSTART:20260620T100000Z',
        'SUMMARY:Cancelled event',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n');

      const parsed = parseIcsCalendar(sampleIcs);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].id).toBe('evt-folded-1');
      expect(parsed[0].title).toBe('LC 74 · Search a 2D Matrix');
      expect(parsed[0].allDay).toBe(false);
      expect(parsed[0].start).toBe('2026-06-18T19:30:00');
      expect(parsed[0].end).toBe('2026-06-18T20:30:00');
      expect(parsed[0].description).toBe('Line 1\nCheck row, col; mid\\ok');
      expect(parsed[0].parsedLeetCodeNumbers).toEqual([74]);
      expect(parsed[0].htmlLink).toBeUndefined();
    });
  });

  describe('parseGoogleCalendarJson and extractDsaReminderCandidates', () => {
    it('normalizes Google Calendar events and extracts accurate DSA candidates with per-candidate keys', () => {
      const rawEvents = [
        {
          id: 'e-bday',
          summary: "Alex's Birthday",
          eventType: 'birthday',
          start: { date: '2026-06-02' },
          end: { date: '2026-06-03' },
        },
        {
          id: 'e-sql',
          summary: 'Database & SQL Lab',
          description: '2-hour SQL schema lab in Docker and relational JOINs.',
          start: { dateTime: '2026-06-04T18:00:00+05:30' },
          end: { dateTime: '2026-06-04T20:00:00+05:30' },
        },
        {
          id: 'e-logic',
          summary: 'Revise Formal Logic',
          eventType: 'focusTime',
          description:
            'Changes made to the title, description or attachments will not be saved. To make edits, please go to: https://tasks.google.com/task/abc',
          start: { dateTime: '2026-06-05T10:00:00+05:30' },
          end: { dateTime: '2026-06-05T11:00:00+05:30' },
        },
        {
          id: 'e-meeting',
          summary: 'Team Weekly Sync',
          description: 'Weekly online meeting for 10 minutes check-in in 2026',
          htmlLink: 'javascript:alert(1)',
          start: { dateTime: '2026-06-08T20:00:00+05:30' },
          end: { dateTime: '2026-06-08T21:00:00+05:30' },
        },
        {
          id: 'e-20',
          summary: '20 Valid Parentheses',
          start: { date: '2026-06-10' },
          end: { date: '2026-06-11' },
        },
        {
          id: 'e-739',
          summary: 'LC 739 · Daily Temperatures',
          start: { date: '2026-06-11' },
          end: { date: '2026-06-12' },
        },
        {
          id: 'e-multi',
          summary: '121, 146, 200',
          start: { date: '2026-06-12' },
          end: { date: '2026-06-13' },
        },
        {
          id: 'e-dp',
          summary: 'Revise Dynamic Programming',
          start: { date: '2026-06-13' },
          end: { date: '2026-06-14' },
        },
        {
          id: 'e-74',
          summary: 'LC 74 · Search a 2D Matrix',
          start: { date: '2026-06-14' },
          end: { date: '2026-06-15' },
        },
        {
          id: 'e-215',
          summary: 'LC: 215, revise heap, quickselect ',
          eventType: 'focusTime',
          description:
            'Changes made to the title, description or attachments will not be saved. To make edits, please go to: https://tasks.google.com/task/xyz',
          start: { dateTime: '2026-06-16T18:00:00+05:30' },
          end: { dateTime: '2026-06-16T19:00:00+05:30' },
        },
        {
          id: 'e-slug-only',
          summary: 'https://leetcode.com/problems/unlisted-future-problem/description/',
          start: { date: '2026-06-18' },
          end: { date: '2026-06-19' },
        },
      ];

      const normalized = parseGoogleCalendarJson(rawEvents);
      expect(normalized).toHaveLength(11);

      // Unsafe htmlLink stripped during normalization
      expect(normalized.find((e) => e.id === 'e-meeting')?.htmlLink).toBeUndefined();

      // Google Tasks boilerplate stripped
      const e215 = normalized.find((e) => e.id === 'e-215');
      expect(e215?.description).toBeUndefined();
      expect(e215?.category).toBe('dsa-reminder');
      expect(e215?.parsedLeetCodeNumbers).toEqual([215]);

      // Non-DSA categories preserved cleanly
      expect(normalized.find((e) => e.id === 'e-bday')?.category).toBe('personal');
      expect(normalized.find((e) => e.id === 'e-sql')?.category).toBe('study');
      expect(normalized.find((e) => e.id === 'e-logic')?.category).toBe('study');
      expect(normalized.find((e) => e.id === 'e-meeting')?.category).toBe('meeting');

      const candidates = extractDsaReminderCandidates(normalized, fullIndex);

      // Expected: 20, 739, (121, 146, 200), DP (topic), 74, 215, slug-only = 9 candidates
      expect(candidates).toHaveLength(9);

      const problemCandidates = candidates.filter((c) => c.kind === 'problem');
      const topicCandidates = candidates.filter((c) => c.kind === 'topic');

      expect(
        problemCandidates
          .filter((c) => c.leetcodeNumber !== undefined)
          .map((c) => c.leetcodeNumber)
      ).toEqual([20, 739, 121, 146, 200, 74, 215]);

      // Multi-problem event splits into 3 candidates with distinct candidateKeys on same date
      const multi = problemCandidates.filter((c) => c.eventId === 'e-multi');
      expect(multi).toHaveLength(3);
      expect(multi.every((c) => c.scheduledDate === '2026-06-12')).toBe(true);
      expect(multi.map((c) => c.candidateKey)).toEqual([
        'e-multi::lc-121',
        'e-multi::lc-146',
        'e-multi::lc-200',
      ]);
      expect(multi.every((c) => c.sourceEventId === 'e-multi')).toBe(true);
      expect(multi.map((c) => c.matchedProblem?.title)).toEqual([
        'Best Time to Buy and Sell Stock',
        'LRU Cache',
        'Number of Islands',
      ]);

      // LC 74 does NOT falsely extract "2" from "2D"
      const c74 = problemCandidates.filter((c) => c.eventId === 'e-74');
      expect(c74).toHaveLength(1);
      expect(c74[0].leetcodeNumber).toBe(74);
      expect(c74[0].url).toBe('https://leetcode.com/problems/search-a-2d-matrix/');

      // LC 215 preserves useful supplemental study note
      const c215 = problemCandidates.find((c) => c.eventId === 'e-215');
      expect(c215?.matchedProblem?.title).toBe('Kth Largest Element in an Array');
      expect(c215?.extractedNote).toBe('revise heap, quickselect');
      expect(c215?.scheduledDate).toBe('2026-06-16');

      // Slug-only URL candidate not in index preserves canonical URL and slug
      const cSlug = problemCandidates.find((c) => c.eventId === 'e-slug-only');
      expect(cSlug?.slug).toBe('unlisted-future-problem');
      expect(cSlug?.url).toBe('https://leetcode.com/problems/unlisted-future-problem/');
      expect(cSlug?.candidateKey).toBe('e-slug-only::slug-unlisted-future-problem');

      // Topic-only reminder flagged as topic without bogus LC number
      expect(topicCandidates).toHaveLength(1);
      expect(topicCandidates[0].eventId).toBe('e-dp');
      expect(topicCandidates[0].leetcodeNumber).toBeUndefined();
      expect(topicCandidates[0].topicLabel).toBe('Dynamic Programming');
      expect(topicCandidates[0].candidateKey).toBe('e-dp::topic-dynamic-programming');
    });
  });
});
