#!/usr/bin/env node
/**
 * Builds a compact, deterministic offline GeeksforGeeks Practice problem index
 * from the public GeeksforGeeks Practice explore API (no auth required).
 *
 * Output: public/data/gfg-index.json
 * Compact v1 schema:
 * {
 *   version: 1,
 *   source: "gfg-practice-api",
 *   generatedAt: string,
 *   count: number,
 *   topics: string[],
 *   companies: string[],
 *   // Each entry: [id, title, slug, difficultyCode (0=Basic,1=Easy,2=Medium,3=Hard), topicIndices[], companyIndices[]]
 *   problems: Array<[number, string, string, 0 | 1 | 2 | 3, number[], number[]]>
 * }
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT_DIR = resolve(__dirname, '..');
const OUTPUT_PATH = resolve(ROOT_DIR, 'public', 'data', 'gfg-index.json');

const API_BASE =
  'https://practiceapi.geeksforgeeks.org/api/vr/problems/?pageMode=explore&sortBy=submissions';
const CONCURRENCY = 5;
const MAX_RETRIES = 4;

const DIFFICULTY_CODE = {
  Basic: 0,
  School: 0,
  Easy: 1,
  Medium: 2,
  Hard: 3,
};

const REQUIRED_VERIFY_SLUGS = [
  'subarray-with-given-sum-1587115621',
];

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function fetchPage(page) {
  const url = `${API_BASE}&page=${page}`;
  let lastError;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; RecallDSA-IndexBuilder/1.0)',
          Referer: 'https://www.geeksforgeeks.org/explore',
        },
      });

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        if (!retryable || attempt === MAX_RETRIES) {
          throw new Error(`HTTP ${response.status} on page ${page}`);
        }
        const backoff = Math.min(8000, 600 * 2 ** (attempt - 1));
        await sleep(backoff);
        continue;
      }

      const payload = await response.json();
      if (!payload || !Array.isArray(payload.results)) {
        throw new Error(`Unexpected response shape on page ${page}`);
      }
      return payload;
    } catch (err) {
      lastError = err;
      if (attempt === MAX_RETRIES) break;
      const backoff = Math.min(8000, 600 * 2 ** (attempt - 1));
      await sleep(backoff);
    }
  }
  throw lastError;
}

function getOrCreateDictIndex(dict, map, raw) {
  const clean = typeof raw === 'string' ? raw.trim() : '';
  if (!clean) return -1;
  const existing = map.get(clean);
  if (existing !== undefined) return existing;
  const idx = dict.length;
  dict.push(clean);
  map.set(clean, idx);
  return idx;
}

async function main() {
  console.log('Fetching GFG Practice explore catalog (page 1)...');
  const firstPage = await fetchPage(1);
  const total = Number(firstPage.total) || 0;
  const pageSize = Math.max(1, Number(firstPage.count) || firstPage.results.length || 30);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  console.log(`Reported total: ${total} problems (${totalPages} pages @ ${pageSize}/page).`);

  const pageResults = new Array(totalPages);
  pageResults[0] = firstPage.results;

  const remainingPages = [];
  for (let p = 2; p <= totalPages; p++) {
    remainingPages.push(p);
  }

  let cursor = 0;
  let fetchedPages = 1;

  async function worker() {
    while (cursor < remainingPages.length) {
      const idx = cursor++;
      const page = remainingPages[idx];
      const payload = await fetchPage(page);
      pageResults[page - 1] = payload.results;
      fetchedPages++;
      if (fetchedPages % 20 === 0 || fetchedPages === totalPages) {
        console.log(`Fetched ${fetchedPages}/${totalPages} pages...`);
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(CONCURRENCY, remainingPages.length || 1) },
    () => worker(),
  );
  await Promise.all(workers);

  const topics = [];
  const topicMap = new Map();
  const companies = [];
  const companyMap = new Map();
  const seenSlugs = new Set();
  const problems = [];
  const diffCounts = { Basic: 0, Easy: 0, Medium: 0, Hard: 0 };

  for (const list of pageResults) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const id = Number(item?.id);
      const title = typeof item?.problem_name === 'string' ? item.problem_name.trim() : '';
      const slug = typeof item?.slug === 'string' ? item.slug.trim().toLowerCase() : '';
      const rawDiff = typeof item?.difficulty === 'string' ? item.difficulty.trim() : '';
      const diffCode = DIFFICULTY_CODE[rawDiff];

      if (!Number.isSafeInteger(id) || id <= 0 || !title || !slug || diffCode === undefined) {
        continue;
      }
      if (seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);

      if (diffCode === 0) diffCounts.Basic++;
      else if (diffCode === 1) diffCounts.Easy++;
      else if (diffCode === 2) diffCounts.Medium++;
      else diffCounts.Hard++;

      const topicIndices = [];
      const seenTopicIdx = new Set();
      if (Array.isArray(item?.tags?.topic_tags)) {
        for (const t of item.tags.topic_tags) {
          const tIdx = getOrCreateDictIndex(topics, topicMap, t);
          if (tIdx >= 0 && !seenTopicIdx.has(tIdx)) {
            seenTopicIdx.add(tIdx);
            topicIndices.push(tIdx);
          }
        }
      }

      const companyIndices = [];
      const seenCompanyIdx = new Set();
      if (Array.isArray(item?.tags?.company_tags)) {
        for (const c of item.tags.company_tags) {
          const cIdx = getOrCreateDictIndex(companies, companyMap, c);
          if (cIdx >= 0 && !seenCompanyIdx.has(cIdx)) {
            seenCompanyIdx.add(cIdx);
            companyIndices.push(cIdx);
          }
        }
      }

      problems.push([id, title, slug, diffCode, topicIndices, companyIndices]);
    }
  }

  for (const requiredSlug of REQUIRED_VERIFY_SLUGS) {
    if (!seenSlugs.has(requiredSlug)) {
      throw new Error(`Verification failed: missing expected slug "${requiredSlug}"`);
    }
  }

  const output = {
    version: 1,
    source: 'gfg-practice-api',
    generatedAt: new Date().toISOString(),
    count: problems.length,
    topics,
    companies,
    problems,
  };

  const json = JSON.stringify(output);
  await mkdir(dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, json, 'utf8');

  const rawBytes = Buffer.byteLength(json, 'utf8');
  const gzBytes = gzipSync(Buffer.from(json, 'utf8'), { level: 9 }).byteLength;

  console.log(`\nWrote ${OUTPUT_PATH}`);
  console.log(
    `Count: ${problems.length} | Topics: ${topics.length} | Companies: ${companies.length}`,
  );
  console.log(
    `Difficulty: Basic=${diffCounts.Basic}, Easy=${diffCounts.Easy}, Medium=${diffCounts.Medium}, Hard=${diffCounts.Hard}`,
  );
  console.log(
    `Size: ${(rawBytes / 1024).toFixed(1)} KB raw | ${(gzBytes / 1024).toFixed(1)} KB gzip`,
  );
}

main().catch((err) => {
  console.error('Failed to build GFG index:', err);
  process.exit(1);
});
