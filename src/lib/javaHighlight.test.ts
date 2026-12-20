import { describe, expect, it } from 'vitest';
import { tokenizeJava, tokenizeJavaLines } from './javaHighlight';

describe('javaHighlight (safe zero-dep Java syntax tokenizer)', () => {
  it('losslessly tokenizes real LeetCode Java solutions with all token categories', () => {
    const code = [
      '/* Prefix sum + HashMap',
      ' * Time: O(n), Space: O(n)',
      ' */',
      '@SuppressWarnings("unused")',
      'class Solution {',
      '    private static final int MOD = 1_000_000_007;',
      '    public int subarraySum(int[] nums, int k) {',
      '        Map<Integer, Integer> freq = new HashMap<>(); // seed 0 -> 1',
      '        freq.put(0, 1);',
      '        String label = "sum = \\"k\\"";',
      "        char sep = '\\n';",
      '        long mask = 0xFFL;',
      '        double eps = 1e-9;',
      '        return freq.getOrDefault(k, 0);',
      '    }',
      '}',
    ].join('\n');

    const tokens = tokenizeJava(code);

    // Lossless invariant: concatenating all token values reproduces exact input
    expect(tokens.map((t) => t.value).join('')).toBe(code);

    expect(tokens).toContainEqual({
      type: 'comment',
      value: '/* Prefix sum + HashMap\n * Time: O(n), Space: O(n)\n */',
    });
    expect(tokens).toContainEqual({ type: 'annotation', value: '@SuppressWarnings' });
    expect(tokens).toContainEqual({ type: 'keyword', value: 'public' });
    expect(tokens).toContainEqual({ type: 'keyword', value: 'return' });
    expect(tokens).toContainEqual({ type: 'type', value: 'Solution' });
    expect(tokens).toContainEqual({ type: 'type', value: 'int' });
    expect(tokens).toContainEqual({ type: 'type', value: 'HashMap' });
    expect(tokens).toContainEqual({ type: 'type', value: 'String' });
    expect(tokens).toContainEqual({ type: 'number', value: '1_000_000_007' });
    expect(tokens).toContainEqual({ type: 'number', value: '0xFFL' });
    expect(tokens).toContainEqual({ type: 'number', value: '1e-9' });
    expect(tokens).toContainEqual({ type: 'string', value: '"sum = \\"k\\""' });
    expect(tokens).toContainEqual({ type: 'string', value: "'\\n'" });
    expect(tokens).toContainEqual({ type: 'comment', value: '// seed 0 -> 1' });

    // ALL_CAPS constant MOD should remain plain (coalesced with surrounding whitespace) rather than type
    expect(tokens.some((t) => t.type === 'type' && t.value === 'MOD')).toBe(false);
    expect(tokens.some((t) => t.type === 'plain' && t.value.includes('MOD'))).toBe(true);
  });

  it('splits multiline block comments across lines while preserving token types', () => {
    const code = '/* line 1\n * line 2\n */\nint x = 42;';
    const lines = tokenizeJavaLines(code);

    expect(lines).toHaveLength(4);
    expect(lines[0]).toEqual([{ type: 'comment', value: '/* line 1' }]);
    expect(lines[1]).toEqual([{ type: 'comment', value: ' * line 2' }]);
    expect(lines[2]).toEqual([{ type: 'comment', value: ' */' }]);
    expect(lines[3]).toEqual([
      { type: 'type', value: 'int' },
      { type: 'plain', value: ' x = ' },
      { type: 'number', value: '42' },
      { type: 'plain', value: ';' },
    ]);
  });

  it('handles empty strings, custom PascalCase types, and unclosed strings/comments gracefully', () => {
    expect(tokenizeJava('')).toEqual([]);

    const custom = tokenizeJava('TreeNode root = new TrieNode();');
    expect(custom).toContainEqual({ type: 'type', value: 'TreeNode' });
    expect(custom).toContainEqual({ type: 'type', value: 'TrieNode' });

    const unclosed = 'String s = "unclosed\n/* unclosed comment';
    const tokens = tokenizeJava(unclosed);
    expect(tokens.map((t) => t.value).join('')).toBe(unclosed);
    expect(tokens.some((t) => t.type === 'string' && t.value === '"unclosed')).toBe(
      true,
    );
    expect(
      tokens.some((t) => t.type === 'comment' && t.value === '/* unclosed comment'),
    ).toBe(true);
  });
});
