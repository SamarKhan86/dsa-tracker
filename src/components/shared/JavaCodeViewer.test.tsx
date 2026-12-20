import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { JavaCodeViewer } from './JavaCodeViewer';

const SAMPLE_JAVA = [
  'class Solution {',
  '    public int twoSum(int[] nums) {',
  '        return 0; // ok',
  '    }',
  '}',
].join('\n');

describe('JavaCodeViewer', () => {
  it('renders syntax-highlighted Java tokens with line numbers and complexity badges', () => {
    const { container } = render(
      <JavaCodeViewer
        code={SAMPLE_JAVA}
        timeComplexity="O(n)"
        spaceComplexity="O(n)"
      />,
    );

    expect(screen.getByText('Java')).toBeInTheDocument();
    expect(screen.getByText('Time: O(n)')).toBeInTheDocument();
    expect(screen.getByText('Space: O(n)')).toBeInTheDocument();

    expect(container.querySelectorAll('.code-line')).toHaveLength(5);
    expect(container.querySelector('.java-tok-keyword')?.textContent).toBe('class');
    expect(container.querySelector('.java-tok-type')?.textContent).toBe('Solution');
    expect(container.querySelector('.java-tok-number')?.textContent).toBe('0');
    expect(container.querySelector('.java-tok-comment')?.textContent).toBe('// ok');
  });

  it('starts collapsed when defaultHidden is true and reveals code on click', () => {
    const { container } = render(
      <JavaCodeViewer code={SAMPLE_JAVA} defaultHidden compact />,
    );

    expect(screen.getByText('Java solution hidden for active recall')).toBeInTheDocument();
    expect(container.querySelector('.code-block')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Reveal Java solution/i }));
    expect(container.querySelector('.code-block')).not.toBeNull();
    expect(container.querySelectorAll('.code-line')).toHaveLength(5);
  });

  it('copies Java code to clipboard and shows Copied feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<JavaCodeViewer code={SAMPLE_JAVA} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy Java solution/i }));

    expect(writeText).toHaveBeenCalledWith(SAMPLE_JAVA);
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  it('renders an understated empty state when code is omitted', () => {
    render(<JavaCodeViewer />);
    expect(screen.getByText('No Java solution saved yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Copy/i })).toBeNull();
  });
});
