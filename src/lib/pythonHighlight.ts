import type { JavaToken, JavaTokenType } from './javaHighlight';

const PYTHON_KEYWORDS = new Set([
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'False',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'None',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'True',
  'try',
  'while',
  'with',
  'yield',
]);

const PYTHON_BUILTINS_AND_TYPES = new Set([
  'abs',
  'all',
  'any',
  'bin',
  'bisect',
  'bisect_left',
  'bisect_right',
  'bool',
  'chr',
  'collections',
  'Counter',
  'defaultdict',
  'deque',
  'dict',
  'divmod',
  'enumerate',
  'float',
  'frozenset',
  'functools',
  'gcd',
  'heapify',
  'heappop',
  'heappush',
  'heapq',
  'inf',
  'int',
  'isinstance',
  'itertools',
  'len',
  'list',
  'lru_cache',
  'map',
  'math',
  'max',
  'min',
  'ord',
  'pow',
  'print',
  'range',
  'reversed',
  'round',
  'set',
  'sorted',
  'str',
  'sum',
  'tuple',
  'zip',
  'List',
  'Dict',
  'Set',
  'Tuple',
  'Optional',
  'TreeNode',
  'ListNode',
  'Solution',
]);

function pushToken(tokens: JavaToken[], type: JavaTokenType, value: string): void {
  if (!value) return;
  const last = tokens[tokens.length - 1];
  if (last && last.type === type) {
    last.value += value;
  } else {
    tokens.push({ type, value });
  }
}

function isIdentStart(ch: string): boolean {
  return /[A-Za-z_]/.test(ch);
}

function isIdentPart(ch: string): boolean {
  return /[A-Za-z0-9_]/.test(ch);
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isStringPrefix(ch: string): boolean {
  return ch === 'f' || ch === 'F' || ch === 'r' || ch === 'R' || ch === 'b' || ch === 'B' || ch === 'u' || ch === 'U';
}

/**
 * Lightweight, zero-dependency Python syntax tokenizer.
 * Reuses `JavaToken` / `.java-tok-*` CSS classes for safe React rendering
 * (no `dangerouslySetInnerHTML`).
 */
export function tokenizePython(code: string): JavaToken[] {
  const tokens: JavaToken[] = [];
  const len = code.length;
  let i = 0;

  while (i < len) {
    const ch = code[i];

    // Comments (# ...)
    if (ch === '#') {
      const start = i;
      while (i < len && code[i] !== '\n') {
        i += 1;
      }
      pushToken(tokens, 'comment', code.slice(start, i));
      continue;
    }

    // String prefix (f"...", r'...', rb"...") + quotes
    let prefixLen = 0;
    if (isStringPrefix(ch)) {
      if (i + 1 < len && (code[i + 1] === '"' || code[i + 1] === "'")) {
        prefixLen = 1;
      } else if (
        i + 2 < len &&
        isStringPrefix(code[i + 1]) &&
        (code[i + 2] === '"' || code[i + 2] === "'")
      ) {
        prefixLen = 2;
      }
    }

    const quoteStart = i + prefixLen;
    if (prefixLen > 0 || ch === '"' || ch === "'") {
      const quote = code[quoteStart];
      const isTriple = code.slice(quoteStart, quoteStart + 3) === quote.repeat(3);
      const start = i;
      i = quoteStart + (isTriple ? 3 : 1);

      while (i < len) {
        if (code[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (isTriple) {
          if (code.slice(i, i + 3) === quote.repeat(3)) {
            i += 3;
            break;
          }
          i += 1;
        } else {
          const cur = code[i];
          i += 1;
          if (cur === quote || cur === '\n') {
            break;
          }
        }
      }
      pushToken(tokens, 'string', code.slice(start, i));
      continue;
    }

    // Decorators (@lru_cache)
    if (ch === '@' && i + 1 < len && isIdentStart(code[i + 1])) {
      const start = i;
      i += 1;
      while (i < len && (isIdentPart(code[i]) || code[i] === '.')) {
        i += 1;
      }
      pushToken(tokens, 'annotation', code.slice(start, i));
      continue;
    }

    // Numbers
    if (
      isDigit(ch) ||
      (ch === '.' && i + 1 < len && isDigit(code[i + 1]))
    ) {
      const start = i;
      if (ch === '0' && i + 1 < len && /[xXbBoO]/.test(code[i + 1])) {
        i += 2;
        while (i < len && /[0-9a-fA-F_]/.test(code[i])) {
          i += 1;
        }
      } else {
        while (i < len && /[0-9_]/.test(code[i])) {
          i += 1;
        }
        if (i < len && code[i] === '.' && i + 1 < len && isDigit(code[i + 1])) {
          i += 1;
          while (i < len && /[0-9_]/.test(code[i])) {
            i += 1;
          }
        }
        if (i < len && (code[i] === 'e' || code[i] === 'E')) {
          i += 1;
          if (i < len && (code[i] === '+' || code[i] === '-')) {
            i += 1;
          }
          while (i < len && /[0-9_]/.test(code[i])) {
            i += 1;
          }
        }
      }
      pushToken(tokens, 'number', code.slice(start, i));
      continue;
    }

    // Identifiers / keywords / builtins
    if (isIdentStart(ch)) {
      const start = i;
      i += 1;
      while (i < len && isIdentPart(code[i])) {
        i += 1;
      }
      const word = code.slice(start, i);
      if (PYTHON_KEYWORDS.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (PYTHON_BUILTINS_AND_TYPES.has(word)) {
        pushToken(tokens, 'type', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  return tokens;
}

/**
 * Splits Python source into per-line token arrays for line-numbered display.
 */
export function tokenizePythonLines(code: string): JavaToken[][] {
  const flat = tokenizePython(code.replace(/\r\n/g, '\n'));
  const lines: JavaToken[][] = [[]];

  for (const token of flat) {
    if (!token.value.includes('\n')) {
      lines[lines.length - 1].push(token);
      continue;
    }
    const parts = token.value.split('\n');
    for (let idx = 0; idx < parts.length; idx += 1) {
      if (parts[idx].length > 0) {
        lines[lines.length - 1].push({ type: token.type, value: parts[idx] });
      }
      if (idx < parts.length - 1) {
        lines.push([]);
      }
    }
  }

  return lines;
}
