export interface DsaPatternDefinition {
  id: string;
  label: string;
  topics: readonly string[];
  hint: string;
}

export interface StriverStepDefinition {
  step: number;
  id: string;
  label: string;
  shortLabel: string;
}

export const DSA_TOPICS = [
  'Arrays',
  'Strings',
  'Hashing',
  'Two Pointers',
  'Sliding Window',
  'Binary Search',
  'Sorting',
  'Linked List',
  'Stack & Queue',
  'Recursion & Backtracking',
  'Bit Manipulation',
  'Trees',
  'Binary Search Trees',
  'Heaps / Priority Queue',
  'Greedy',
  'Graphs',
  'Dynamic Programming',
  'Tries',
  'Math & Number Theory',
  'Matrix / Grid',
  'Intervals',
  'Design',
] as const;

export type DsaTopic = (typeof DSA_TOPICS)[number];

export const DSA_PATTERNS: readonly DsaPatternDefinition[] = [
  {
    id: 'prefix-sum-hashmap',
    label: 'Prefix Sum + HashMap',
    topics: ['Arrays', 'Hashing', 'Matrix / Grid'],
    hint: 'Subarray sum/count/length matching target or remainder',
  },
  {
    id: 'sliding-window',
    label: 'Sliding Window (Fixed/Variable)',
    topics: ['Arrays', 'Strings', 'Sliding Window', 'Hashing'],
    hint: 'Contiguous subarray/substring optimizing length or count',
  },
  {
    id: 'two-pointers',
    label: 'Two Pointers',
    topics: ['Arrays', 'Strings', 'Two Pointers', 'Sorting'],
    hint: 'Sorted array pairs/triplets, partitioning, in-place compaction',
  },
  {
    id: 'fast-slow-pointers',
    label: 'Fast & Slow Pointers',
    topics: ['Linked List', 'Arrays', 'Two Pointers'],
    hint: 'Cycle detection, midpoint finding, duplicate cycle',
  },
  {
    id: 'binary-search-on-answer',
    label: 'Binary Search on Answer',
    topics: ['Binary Search', 'Arrays', 'Greedy'],
    hint: 'Monotonic feasibility predicate over min/max answer space',
  },
  {
    id: 'monotonic-stack-queue',
    label: 'Monotonic Stack/Queue',
    topics: ['Stack & Queue', 'Arrays', 'Sliding Window'],
    hint: 'Next greater/smaller element, histogram area, window max',
  },
  {
    id: 'kadane-subarray',
    label: 'Kadane / Subarray',
    topics: ['Arrays', 'Dynamic Programming'],
    hint: 'Maximum/minimum contiguous subarray sum or product',
  },
  {
    id: 'merge-intervals',
    label: 'Merge Intervals',
    topics: ['Intervals', 'Sorting', 'Arrays', 'Greedy'],
    hint: 'Overlapping ranges, scheduling, sweep line',
  },
  {
    id: 'linked-list-reversal',
    label: 'Linked List In-Place Reversal',
    topics: ['Linked List'],
    hint: 'Reverse k-group, sublist reversal, reorder list',
  },
  {
    id: 'bfs-level-order',
    label: 'BFS / Level Order',
    topics: ['Trees', 'Graphs', 'Matrix / Grid'],
    hint: 'Shortest unweighted path, multi-source spread, tree levels',
  },
  {
    id: 'dfs-tree-dp',
    label: 'DFS / Tree DP',
    topics: ['Trees', 'Binary Search Trees', 'Dynamic Programming'],
    hint: 'Subtree aggregation, diameter, LCA, rerooting',
  },
  {
    id: 'topological-sort',
    label: 'Topological Sort',
    topics: ['Graphs'],
    hint: 'DAG ordering, course prerequisites, Kahn BFS / cycle check',
  },
  {
    id: 'dijkstra-shortest-path',
    label: 'Dijkstra / Shortest Path',
    topics: ['Graphs', 'Heaps / Priority Queue'],
    hint: 'Weighted shortest path, 0-1 BFS, Bellman-Ford, Floyd-Warshall',
  },
  {
    id: 'union-find-dsu',
    label: 'Union-Find / DSU',
    topics: ['Graphs', 'Arrays'],
    hint: 'Dynamic connectivity, components, Kruskal MST',
  },
  {
    id: 'backtracking',
    label: 'Backtracking',
    topics: ['Recursion & Backtracking', 'Strings', 'Arrays'],
    hint: 'Subsets, permutations, combinations, N-Queens, constraint search',
  },
  {
    id: 'dp-1d',
    label: '1D DP',
    topics: ['Dynamic Programming'],
    hint: 'Linear recurrence, house robber, climb stairs, jump games',
  },
  {
    id: 'dp-2d-grid',
    label: '2D / Grid DP',
    topics: ['Dynamic Programming', 'Matrix / Grid'],
    hint: 'Grid paths, min path sum, state matrix transitions',
  },
  {
    id: 'knapsack-subset-sum',
    label: 'Knapsack / Subset Sum',
    topics: ['Dynamic Programming'],
    hint: '0/1 or unbounded pick/skip with capacity or target sum',
  },
  {
    id: 'lcs-string-dp',
    label: 'LCS / String DP',
    topics: ['Dynamic Programming', 'Strings'],
    hint: 'Edit distance, palindromic subsequence, wildcard matching',
  },
  {
    id: 'lis',
    label: 'LIS',
    topics: ['Dynamic Programming', 'Binary Search'],
    hint: 'Longest increasing subsequence, patience sorting, Russian dolls',
  },
  {
    id: 'bit-manipulation-xor',
    label: 'Bit Manipulation / XOR',
    topics: ['Bit Manipulation', 'Math & Number Theory'],
    hint: 'Single number, bitmasks, power of two, subset enumeration',
  },
  {
    id: 'trie',
    label: 'Trie',
    topics: ['Tries', 'Strings', 'Bit Manipulation'],
    hint: 'Prefix dictionary, autocomplete, max XOR pair',
  },
  {
    id: 'two-heaps-top-k',
    label: 'Two Heaps / Top-K',
    topics: ['Heaps / Priority Queue', 'Design'],
    hint: 'Running median, k-th largest, k-way merge',
  },
  {
    id: 'divide-and-conquer',
    label: 'Divide & Conquer',
    topics: ['Sorting', 'Recursion & Backtracking', 'Arrays', 'Math & Number Theory'],
    hint: 'Merge sort inversions, fast exponentiation, quickselect',
  },
  {
    id: 'greedy',
    label: 'Greedy',
    topics: ['Greedy', 'Sorting', 'Intervals'],
    hint: 'Exchange argument, local optimal choice, activity selection',
  },
  {
    id: 'recursion-math',
    label: 'Recursion / Math',
    topics: ['Math & Number Theory', 'Recursion & Backtracking'],
    hint: 'Modular arithmetic, GCD/primes, binary exponentiation, combinatorics',
  },
] as const;

export const DSA_PATTERN_LABELS: readonly string[] = DSA_PATTERNS.map((p) => p.label);

export const DSA_PATTERNS_BY_TOPIC: Record<string, readonly DsaPatternDefinition[]> =
  DSA_TOPICS.reduce<Record<string, DsaPatternDefinition[]>>((acc, topic) => {
    acc[topic] = DSA_PATTERNS.filter((pattern) => pattern.topics.includes(topic));
    return acc;
  }, {});

export function getPatternsForTopics(topics: readonly string[]): DsaPatternDefinition[] {
  if (topics.length === 0) {
    return [...DSA_PATTERNS];
  }
  const topicSet = new Set(topics);
  const matched = DSA_PATTERNS.filter((pattern) =>
    pattern.topics.some((topic) => topicSet.has(topic)),
  );
  return matched.length > 0 ? matched : [...DSA_PATTERNS];
}

export const STRIVER_A2Z_STEPS: readonly StriverStepDefinition[] = [
  { step: 1, id: 'step-1', label: 'Step 1: Learn the Basics', shortLabel: 'S1 · Basics' },
  { step: 2, id: 'step-2', label: 'Step 2: Learn Important Sorting Techniques', shortLabel: 'S2 · Sorting' },
  { step: 3, id: 'step-3', label: 'Step 3: Solve Problems on Arrays', shortLabel: 'S3 · Arrays' },
  { step: 4, id: 'step-4', label: 'Step 4: Binary Search [1D, 2D Arrays, Search Space]', shortLabel: 'S4 · Binary Search' },
  { step: 5, id: 'step-5', label: 'Step 5: Strings [Basic and Medium]', shortLabel: 'S5 · Strings' },
  { step: 6, id: 'step-6', label: 'Step 6: Learn LinkedList [Single, Double, Medium, Hard]', shortLabel: 'S6 · Linked List' },
  { step: 7, id: 'step-7', label: 'Step 7: Recursion [PatternWise]', shortLabel: 'S7 · Recursion' },
  { step: 8, id: 'step-8', label: 'Step 8: Bit Manipulation [Concepts & Problems]', shortLabel: 'S8 · Bit Manipulation' },
  { step: 9, id: 'step-9', label: 'Step 9: Stack and Queues', shortLabel: 'S9 · Stack & Queue' },
  { step: 10, id: 'step-10', label: 'Step 10: Sliding Window & Two Pointer Combined', shortLabel: 'S10 · Sliding Window' },
  { step: 11, id: 'step-11', label: 'Step 11: Heaps [Learning, Medium, Hard]', shortLabel: 'S11 · Heaps' },
  { step: 12, id: 'step-12', label: 'Step 12: Greedy Algorithms', shortLabel: 'S12 · Greedy' },
  { step: 13, id: 'step-13', label: 'Step 13: Binary Trees', shortLabel: 'S13 · Binary Trees' },
  { step: 14, id: 'step-14', label: 'Step 14: Binary Search Trees', shortLabel: 'S14 · BST' },
  { step: 15, id: 'step-15', label: 'Step 15: Graphs [Concepts & Problems]', shortLabel: 'S15 · Graphs' },
  { step: 16, id: 'step-16', label: 'Step 16: Dynamic Programming', shortLabel: 'S16 · DP' },
  { step: 17, id: 'step-17', label: 'Step 17: Tries', shortLabel: 'S17 · Tries' },
  { step: 18, id: 'step-18', label: 'Step 18: Strings [Hard]', shortLabel: 'S18 · Strings (Hard)' },
] as const;

export const STRIVER_A2Z_STEP_LABELS: readonly string[] = STRIVER_A2Z_STEPS.map(
  (s) => s.label,
);

const DSA_TOPIC_BY_LOWER = new Map<string, DsaTopic>(
  DSA_TOPICS.map((topic) => [topic.toLowerCase(), topic]),
);

const LEETCODE_TOPIC_ALIASES: Readonly<Record<string, DsaTopic>> = {
  array: 'Arrays',
  'prefix sum': 'Arrays',
  string: 'Strings',
  'string matching': 'Strings',
  'hash table': 'Hashing',
  'hash function': 'Hashing',
  'rolling hash': 'Hashing',
  'two pointers': 'Two Pointers',
  'sliding window': 'Sliding Window',
  'binary search': 'Binary Search',
  sorting: 'Sorting',
  'merge sort': 'Sorting',
  'counting sort': 'Sorting',
  'bucket sort': 'Sorting',
  quickselect: 'Sorting',
  'radix sort': 'Sorting',
  'linked list': 'Linked List',
  'doubly-linked list': 'Linked List',
  stack: 'Stack & Queue',
  queue: 'Stack & Queue',
  'monotonic stack': 'Stack & Queue',
  'monotonic queue': 'Stack & Queue',
  recursion: 'Recursion & Backtracking',
  backtracking: 'Recursion & Backtracking',
  'bit manipulation': 'Bit Manipulation',
  bitmask: 'Bit Manipulation',
  tree: 'Trees',
  'binary tree': 'Trees',
  'binary search tree': 'Binary Search Trees',
  'heap (priority queue)': 'Heaps / Priority Queue',
  'priority queue': 'Heaps / Priority Queue',
  greedy: 'Greedy',
  graph: 'Graphs',
  'breadth-first search': 'Graphs',
  'depth-first search': 'Graphs',
  'shortest path': 'Graphs',
  'topological sort': 'Graphs',
  'union find': 'Graphs',
  'minimum spanning tree': 'Graphs',
  'dynamic programming': 'Dynamic Programming',
  memoization: 'Dynamic Programming',
  trie: 'Tries',
  math: 'Math & Number Theory',
  'number theory': 'Math & Number Theory',
  combinatorics: 'Math & Number Theory',
  geometry: 'Math & Number Theory',
  matrix: 'Matrix / Grid',
  'line sweep': 'Intervals',
  intervals: 'Intervals',
  design: 'Design',
  'data stream': 'Design',
  'divide and conquer': 'Recursion & Backtracking',
  // GeeksforGeeks Practice tag aliases
  'bit magic': 'Bit Manipulation',
  bfs: 'Graphs',
  dfs: 'Graphs',
  'disjoint set': 'Graphs',
  'union-find': 'Graphs',
  'circular linked list': 'Linked List',
  'doubly linked list': 'Linked List',
  hash: 'Hashing',
  map: 'Hashing',
  set: 'Hashing',
  heap: 'Heaps / Priority Queue',
  deque: 'Stack & Queue',
  mathematics: 'Math & Number Theory',
  mathematical: 'Math & Number Theory',
  'prime number': 'Math & Number Theory',
  sieve: 'Math & Number Theory',
  combinatorial: 'Math & Number Theory',
  fibonacci: 'Math & Number Theory',
  'sliding-window': 'Sliding Window',
  'two-pointer-algorithm': 'Two Pointers',
  'pattern searching': 'Strings',
  palindrome: 'Strings',
  permutation: 'Recursion & Backtracking',
  'design-pattern': 'Design',
};

/**
 * Maps raw LeetCode / external topic tags onto canonical `DSA_TOPICS` entries,
 * deduplicating while preserving source order.
 */
export function mapLeetCodeTopicsToDsaTopics(
  lcTopics?: readonly string[],
  maxTopics?: number,
): string[] {
  if (!lcTopics || lcTopics.length === 0) {
    return [];
  }

  const mapped: string[] = [];
  const seen = new Set<string>();

  for (const raw of lcTopics) {
    const key = raw.trim().toLowerCase();
    if (!key) continue;
    const match = DSA_TOPIC_BY_LOWER.get(key) ?? LEETCODE_TOPIC_ALIASES[key];
    if (match && !seen.has(match)) {
      seen.add(match);
      mapped.push(match);
      if (maxTopics !== undefined && mapped.length >= maxTopics) {
        break;
      }
    }
  }

  return mapped;
}
