export type JavaTokenType =
  | 'keyword'
  | 'type'
  | 'string'
  | 'number'
  | 'comment'
  | 'annotation'
  | 'plain';

export interface JavaToken {
  type: JavaTokenType;
  value: string;
}

const JAVA_KEYWORDS = new Set([
  'abstract',
  'assert',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'default',
  'do',
  'else',
  'enum',
  'extends',
  'false',
  'final',
  'finally',
  'for',
  'goto',
  'if',
  'implements',
  'import',
  'instanceof',
  'interface',
  'native',
  'new',
  'null',
  'package',
  'private',
  'protected',
  'public',
  'record',
  'return',
  'sealed',
  'static',
  'strictfp',
  'super',
  'switch',
  'synchronized',
  'this',
  'throw',
  'throws',
  'transient',
  'true',
  'try',
  'var',
  'void',
  'volatile',
  'while',
  'yield',
]);

const JAVA_PRIMITIVES_AND_STD_TYPES = new Set([
  'boolean',
  'byte',
  'char',
  'double',
  'float',
  'int',
  'long',
  'short',
  'Boolean',
  'Byte',
  'Character',
  'Double',
  'Float',
  'Integer',
  'Long',
  'Short',
  'Number',
  'Object',
  'String',
  'StringBuilder',
  'StringBuffer',
  'CharSequence',
  'Math',
  'Arrays',
  'Collections',
  'Comparator',
  'Comparable',
  'List',
  'ArrayList',
  'LinkedList',
  'Map',
  'HashMap',
  'TreeMap',
  'LinkedHashMap',
  'Set',
  'HashSet',
  'TreeSet',
  'LinkedHashSet',
  'Queue',
  'Deque',
  'ArrayDeque',
  'PriorityQueue',
  'Stack',
  'BitSet',
  'Optional',
  'Stream',
  'Pair',
  'TreeNode',
  'ListNode',
  'Node',
  'Solution',
]);

function isIdentStart(ch: string): boolean {
  return (
    (ch >= 'a' && ch <= 'z') ||
    (ch >= 'A' && ch <= 'Z') ||
    ch === '_' ||
    ch === '$'
  );
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function isHexDigit(ch: string): boolean {
  return (
    isDigit(ch) ||
    (ch >= 'a' && ch <= 'f') ||
    (ch >= 'A' && ch <= 'F')
  );
}

function isPascalCaseTypeName(ident: string): boolean {
  // Recognizes user-defined class/type names like `TrieNode`, `UnionFind`, `DSU`
  // while avoiding ALL_CAPS constants like `MAX_VALUE` or `MOD`.
  if (ident.length < 2) {
    return false;
  }
  const first = ident[0];
  if (first < 'A' || first > 'Z') {
    return false;
  }
  return /[a-z]/.test(ident);
}

function pushToken(
  tokens: JavaToken[],
  type: JavaTokenType,
  value: string,
): void {
  if (!value) {
    return;
  }
  const prev = tokens[tokens.length - 1];
  if (prev && prev.type === 'plain' && type === 'plain') {
    prev.value += value;
  } else {
    tokens.push({ type, value });
  }
}

/**
 * Lightweight, zero-dependency Java syntax tokenizer returning lossless typed
 * tokens suitable for safe React rendering (no `dangerouslySetInnerHTML`).
 */
export function tokenizeJava(code: string): JavaToken[] {
  const tokens: JavaToken[] = [];
  const len = code.length;
  let i = 0;

  while (i < len) {
    const ch = code[i];
    const next = code[i + 1];

    // 1. Line comment: // ...
    if (ch === '/' && next === '/') {
      const start = i;
      i += 2;
      while (i < len && code[i] !== '\n' && code[i] !== '\r') {
        i += 1;
      }
      pushToken(tokens, 'comment', code.slice(start, i));
      continue;
    }

    // 2. Block / Javadoc comment: /* ... */
    if (ch === '/' && next === '*') {
      const start = i;
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
        i += 1;
      }
      if (i < len) {
        i += 2;
      }
      pushToken(tokens, 'comment', code.slice(start, i));
      continue;
    }

    // 3. Java text block: """ ... """
    if (ch === '"' && next === '"' && code[i + 2] === '"') {
      const start = i;
      i += 3;
      while (i < len) {
        if (code[i] === '\\') {
          i += 2;
          continue;
        }
        if (code[i] === '"' && code[i + 1] === '"' && code[i + 2] === '"') {
          i += 3;
          break;
        }
        i += 1;
      }
      pushToken(tokens, 'string', code.slice(start, i));
      continue;
    }

    // 4. String literal ("...") or char literal ('...')
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const start = i;
      i += 1;
      while (i < len && code[i] !== '\n' && code[i] !== '\r') {
        if (code[i] === '\\') {
          i += 2;
          continue;
        }
        if (code[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      pushToken(tokens, 'string', code.slice(start, i));
      continue;
    }

    // 5. Annotations: @Override, @SuppressWarnings
    if (ch === '@' && next && isIdentStart(next)) {
      const start = i;
      i += 1;
      while (i < len && (isIdentPart(code[i]) || code[i] === '.')) {
        i += 1;
      }
      pushToken(tokens, 'annotation', code.slice(start, i));
      continue;
    }

    // 6. Numeric literals (decimal, hex, binary, floats, scientific, underscores, L/f/d suffix)
    if (isDigit(ch) || (ch === '.' && next !== undefined && isDigit(next))) {
      const start = i;
      if (ch === '0' && (next === 'x' || next === 'X')) {
        i += 2;
        while (i < len && (isHexDigit(code[i]) || code[i] === '_')) {
          i += 1;
        }
      } else if (ch === '0' && (next === 'b' || next === 'B')) {
        i += 2;
        while (i < len && (code[i] === '0' || code[i] === '1' || code[i] === '_')) {
          i += 1;
        }
      } else {
        while (i < len && (isDigit(code[i]) || code[i] === '_')) {
          i += 1;
        }
        if (code[i] === '.' && code[i + 1] !== undefined && isDigit(code[i + 1])) {
          i += 1;
          while (i < len && (isDigit(code[i]) || code[i] === '_')) {
            i += 1;
          }
        }
        if (code[i] === 'e' || code[i] === 'E') {
          const expIdx = i;
          i += 1;
          if (code[i] === '+' || code[i] === '-') {
            i += 1;
          }
          if (i < len && isDigit(code[i])) {
            while (i < len && (isDigit(code[i]) || code[i] === '_')) {
              i += 1;
            }
          } else {
            i = expIdx;
          }
        }
      }

      if (
        i < len &&
        (code[i] === 'L' ||
          code[i] === 'l' ||
          code[i] === 'F' ||
          code[i] === 'f' ||
          code[i] === 'D' ||
          code[i] === 'd')
      ) {
        i += 1;
      }

      pushToken(tokens, 'number', code.slice(start, i));
      continue;
    }

    // 7. Identifiers: keywords, primitive/std types, PascalCase types, or plain identifiers
    if (isIdentStart(ch)) {
      const start = i;
      i += 1;
      while (i < len && isIdentPart(code[i])) {
        i += 1;
      }
      const word = code.slice(start, i);

      if (JAVA_KEYWORDS.has(word)) {
        pushToken(tokens, 'keyword', word);
      } else if (
        JAVA_PRIMITIVES_AND_STD_TYPES.has(word) ||
        isPascalCaseTypeName(word)
      ) {
        pushToken(tokens, 'type', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      continue;
    }

    // 8. Everything else (whitespace, operators, delimiters)
    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  return tokens;
}

/**
 * Tokenizes Java code into per-line token arrays while preserving token types
 * across multiline block comments and text blocks.
 */
export function tokenizeJavaLines(code: string): JavaToken[][] {
  const flatTokens = tokenizeJava(code);
  const lines: JavaToken[][] = [[]];

  for (const token of flatTokens) {
    if (!token.value.includes('\n')) {
      lines[lines.length - 1].push(token);
      continue;
    }

    const segments = token.value.split('\n');
    for (let idx = 0; idx < segments.length; idx += 1) {
      const segment = segments[idx].replace(/\r$/, '');
      if (segment.length > 0) {
        lines[lines.length - 1].push({ type: token.type, value: segment });
      }
      if (idx < segments.length - 1) {
        lines.push([]);
      }
    }
  }

  return lines;
}
