#!/usr/bin/env node
/**
 * Builds a compact, deterministic offline LeetCode problem index
 * from LeetCode's public GraphQL metadata endpoint (no auth, no paid problem bodies).
 *
 * Output: public/data/leetcode-index.json
 * Compact v1 schema:
 * {
 *   version: 1,
 *   source: "leetcode-graphql",
 *   generatedAt: string,
 *   count: number,
 *   topics: string[],
 *   // Each entry: [id, title, slugOrEmpty, difficultyCode (1=Easy,2=Medium,3=Hard), paidFlag (0|1), topicIndices[]]
 *   // slugOrEmpty is "" when slug === slugifyTitle(title), saving ~34% raw JSON size losslessly.
 *   problems: Array<[number, string, string, 1 | 2 | 3, 0 | 1, number[]]>
 * }
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = resolve(__dirname, '..');
const OUTPUT_PATH = resolve(ROOT_DIR, 'public', 'data', 'leetcode-index.json');

const GRAPHQL_URL = 'https://leetcode.com/graphql';
const PAGE_SIZE = 100;
const CONCURRENCY = 4;
const MAX_RETRIES = 4;

const QUESTION_LIST_QUERY = `
  query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
    problemsetQuestionList: questionList(
      categorySlug: $categorySlug
      limit: $limit
      skip: $skip
      filters: $filters
    ) {
      total: totalNum
      questions: data {
        frontendQuestionId: questionFrontendId
        title
        titleSlug
        difficulty
        isPaidOnly
        topicTags {
          name
        }
      }
    }
  }
`;

const DIFFICULTY_CODE = {
  Easy: 1,
  Medium: 2,
  Hard: 3,
};

const REQUIRED_VERIFY_IDS = [1, 50, 238, 303, 304, 525, 560, 724, 829];

function slugifyTitle(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function fetchPage(skip, limit = PAGE_SIZE) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(GRAPHQL_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; RecallDSA-IndexBuilder/1.0)',
          Referer: 'https://leetcode.com/problemset/',
        },
        body: JSON.stringify({
          query: QUESTION_LIST_QUERY,
          variables: {
            categorySlug: '',
            limit,
            skip,
            filters: {},
          },
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const payload = await response.json();
      if (payload.errors?.length) {
        throw new Error(`GraphQL error: ${payload.errors[0].message}`);
      }

      const list = payload?.data?.problemsetQuestionList;
      if (!list || !Array.isArray(list.questions)) {
        throw new Error('Unexpected GraphQL response structure');
      }

      return list;
    } catch (error) {
      lastError = error;
      if (attempt < MAX_RETRIES) {
        const backoffMs = 400 * attempt * attempt;
        await sleep(backoffMs);
      }
    }
  }
  throw new Error(`Failed to fetch page skip=${skip} after ${MAX_RETRIES} attempts: ${lastError?.message}`);
}

async function fetchAllQuestions() {
  const firstPage = await fetchPage(0, PAGE_SIZE);
  const total = Number(firstPage.total) || 0;
  const allRaw = [...firstPage.questions];

  if (total <= PAGE_SIZE) {
    return allRaw;
  }

  const skips = [];
  for (let skip = PAGE_SIZE; skip < total; skip += PAGE_SIZE) {
    skips.push(skip);
  }

  let cursor = 0;
  const pageResults = new Array(skips.length);

  async function worker() {
    while (cursor < skips.length) {
      const idx = cursor++;
      const skip = skips[idx];
      const page = await fetchPage(skip, PAGE_SIZE);
      pageResults[idx] = page.questions;
      // Small courtesy pause between requests per worker
      await sleep(75);
    }
  }

  const workers = Array.from({ length: Math.min(CONCURRENCY, skips.length) }, () => worker());
  await Promise.all(workers);

  for (const questions of pageResults) {
    if (Array.isArray(questions)) {
      allRaw.push(...questions);
    }
  }

  return allRaw;
}

function buildCompactPayload(rawQuestions) {
  const byId = new Map();

  for (const q of rawQuestions) {
    const rawId = String(q?.frontendQuestionId ?? '').trim();
    if (!/^\d+$/.test(rawId)) continue;
    const id = Number.parseInt(rawId, 10);
    if (!Number.isSafeInteger(id) || id <= 0) continue;

    const title = String(q?.title ?? '').trim();
    const slug = String(q?.titleSlug ?? '').trim().toLowerCase();
    const diffCode = DIFFICULTY_CODE[q?.difficulty];
    if (!title || !slug || !diffCode) continue;

    const paidFlag = q?.isPaidOnly ? 1 : 0;
    const topics = Array.isArray(q?.topicTags)
      ? q.topicTags
          .map((t) => String(t?.name ?? '').trim())
          .filter(Boolean)
      : [];

    if (!byId.has(id)) {
      byId.set(id, { id, title, slug, diffCode, paidFlag, topics });
    }
  }

  const sorted = [...byId.values()].sort((a, b) => a.id - b.id);

  // Build deterministic sorted topic dictionary
  const topicSet = new Set();
  for (const item of sorted) {
    for (const topic of item.topics) {
      topicSet.add(topic);
    }
  }
  const topics = [...topicSet].sort((a, b) => a.localeCompare(b, 'en'));
  const topicIndexMap = new Map(topics.map((name, idx) => [name, idx]));

  const problems = sorted.map((item) => {
    const topicIds = [...new Set(item.topics.map((t) => topicIndexMap.get(t)).filter((n) => n !== undefined))].sort(
      (a, b) => a - b
    );
    const compactSlug = slugifyTitle(item.title) === item.slug ? '' : item.slug;
    return [item.id, item.title, compactSlug, item.diffCode, item.paidFlag, topicIds];
  });

  // Verify 100% lossless slug reconstruction across all entries
  for (let i = 0; i < sorted.length; i++) {
    const expectedSlug = sorted[i].slug;
    const reconstructedSlug = problems[i][2] || slugifyTitle(problems[i][1]);
    if (reconstructedSlug !== expectedSlug) {
      throw new Error(`Slug round-trip mismatch for #${sorted[i].id}: expected ${expectedSlug}, got ${reconstructedSlug}`);
    }
  }

  return {
    version: 1,
    source: 'leetcode-graphql',
    generatedAt: new Date().toISOString(),
    count: problems.length,
    topics,
    problems,
  };
}

function verifyPayload(payload) {
  if (payload.count < 2500) {
    throw new Error(`Expected 2500+ problems, got ${payload.count}`);
  }
  const idMap = new Map(payload.problems.map((row) => [row[0], row]));
  const missing = REQUIRED_VERIFY_IDS.filter((id) => !idMap.has(id));
  if (missing.length > 0) {
    throw new Error(`Missing required benchmark LeetCode IDs: ${missing.join(', ')}`);
  }
  return REQUIRED_VERIFY_IDS.map((id) => {
    const row = idMap.get(id);
    const slug = row[2] || slugifyTitle(row[1]);
    return `#${row[0]} ${row[1]} (${slug})`;
  });
}

async function main() {
  const start = Date.now();
  console.log('Fetching LeetCode problem metadata from public GraphQL endpoint...');
  const rawQuestions = await fetchAllQuestions();
  const payload = buildCompactPayload(rawQuestions);
  const verifiedSamples = verifyPayload(payload);

  const json = JSON.stringify(payload);
  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, json, 'utf8');

  const rawBytes = Buffer.byteLength(json, 'utf8');
  const gzBytes = gzipSync(json).byteLength;
  const elapsedSec = ((Date.now() - start) / 1000).toFixed(2);

  console.log(`Wrote ${OUTPUT_PATH}`);
  console.log(
    `Indexed ${payload.count} problems, ${payload.topics.length} topics in ${elapsedSec}s ` +
      `(${(rawBytes / 1024).toFixed(1)} KB raw / ${(gzBytes / 1024).toFixed(1)} KB gzip)`
  );
  console.log('Verified benchmark problems:');
  for (const line of verifiedSamples) {
    console.log(`  - ${line}`);
  }
}

main().catch((err) => {
  console.error('build-leetcode-index failed:', err);
  process.exit(1);
});
