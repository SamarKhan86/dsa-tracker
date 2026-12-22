import { describe, expect, it } from 'vitest';
import { tokenizePython, tokenizePythonLines } from './pythonHighlight';

describe('pythonHighlight', () => {
  it('tokenizes keywords, builtins, strings, numbers, comments, and decorators losslessly', () => {
    const sample = [
      '@lru_cache(None)',
      'def solve(nums):  # count frequencies',
      '    freq = Counter(nums)',
      '    return f"ans={freq[0] + 1}"',
    ].join('\n');

    const tokens = tokenizePython(sample);
    const reconstructed = tokens.map((t) => t.value).join('');
    expect(reconstructed).toBe(sample);

    expect(tokens).toContainEqual({ type: 'annotation', value: '@lru_cache' });
    expect(tokens).toContainEqual({ type: 'keyword', value: 'None' });
    expect(tokens).toContainEqual({ type: 'keyword', value: 'def' });
    expect(tokens).toContainEqual({ type: 'keyword', value: 'return' });
    expect(tokens).toContainEqual({ type: 'type', value: 'Counter' });
    expect(tokens).toContainEqual({ type: 'comment', value: '# count frequencies' });
    expect(tokens).toContainEqual({ type: 'string', value: 'f"ans={freq[0] + 1}"' });
  });

  it('handles triple-quoted multiline strings cleanly in tokenizePythonLines', () => {
    const sample = 'note = """line 1\nline 2"""\nx = 42';
    const lines = tokenizePythonLines(sample);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContainEqual({ type: 'string', value: '"""line 1' });
    expect(lines[1]).toContainEqual({ type: 'string', value: 'line 2"""' });
    expect(lines[2]).toContainEqual({ type: 'number', value: '42' });
  });
});
