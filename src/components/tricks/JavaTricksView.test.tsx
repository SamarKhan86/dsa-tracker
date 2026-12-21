import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createStarterJavaTricks } from '../../lib/javaTricksEngine';
import type { JavaTrickRecord } from '../../types/models';
import { JavaTricksView } from './JavaTricksView';

const TODAY = '2026-12-21';

function makeProps(tricks: JavaTrickRecord[]) {
  return {
    tricks,
    today: TODAY,
    loading: false,
    onAddTrick: vi.fn(async (input) => ({
      status: 'created' as const,
      trick: {
        id: 'trick-new-1',
        method: input.method,
        purpose: input.purpose,
        category: input.category,
        dateAdded: input.dateAdded ?? TODAY,
        nextRevisionDate: input.nextRevisionDate ?? '2026-12-22',
        ladderStep: 0,
        revisionCount: 0,
        attempts: [],
        createdAt: '2026-12-21T10:00:00.000Z',
        updatedAt: '2026-12-21T10:00:00.000Z',
      },
    })),
    onUpdateTrick: vi.fn(async (updated: JavaTrickRecord) => updated),
    onDeleteTrick: vi.fn(async () => {}),
    onRateTrick: vi.fn(async (trickId: string) => {
      const previous = tricks.find((t) => t.id === trickId)!;
      const updated: JavaTrickRecord = {
        ...previous,
        ladderStep: 1,
        nextRevisionDate: '2026-12-24',
        revisionCount: previous.revisionCount + 1,
        attempts: [
          ...previous.attempts,
          {
            id: 'att-1',
            date: TODAY,
            timestamp: '2026-12-21T12:00:00.000Z',
            rating: 'independent',
            intervalDaysChosen: 3,
            scheduledNextDate: '2026-12-24',
          },
        ],
      };
      return { previous, updated };
    }),
    onRestoreTrick: vi.fn(async () => {}),
    onNotify: vi.fn(),
  };
}

describe('JavaTricksView', () => {
  it('displays the 5 starter methods, prevents duplicate adds, and adds new tricks', async () => {
    const tricks = createStarterJavaTricks('2026-12-20');
    const props = makeProps(tricks);
    render(<JavaTricksView {...props} />);

    expect(screen.getByText('Returns a collection of all values in a HashMap.')).toBeInTheDocument();
    expect(screen.getByText('Converts an array into its string representation.')).toBeInTheDocument();
    expect(screen.getByText('Inserts a value only if the key is absent or mapped to null.')).toBeInTheDocument();
    expect(screen.getByText('Creates an ArrayList from an existing collection.')).toBeInTheDocument();
    expect(screen.getByText('Adds an element to a list stored inside a HashMap.')).toBeInTheDocument();

    const methodInput = screen.getByPlaceholderText(/Method, e\.g\./i);
    const purposeInput = screen.getByPlaceholderText(/Purpose \(what it does\)/i);

    // Duplicate warning disables Add button
    fireEvent.change(methodInput, { target: { value: 'map.values()' } });
    expect(screen.getByText(/is already in your list/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Add$/i })).toBeDisabled();

    // Add a new trick
    fireEvent.change(methodInput, { target: { value: 'map.getOrDefault(k, 0)' } });
    fireEvent.change(purposeInput, { target: { value: 'Returns mapped value or default if absent.' } });
    fireEvent.click(screen.getByRole('button', { name: /^Add$/i }));

    await waitFor(() => {
      expect(props.onAddTrick).toHaveBeenCalledWith(
        expect.objectContaining({
          method: 'map.getOrDefault(k, 0)',
          purpose: 'Returns mapped value or default if absent.',
          category: 'HashMap / Map',
        }),
      );
    });
  });

  it('supports Recall mode hide/reveal, 1-click rating with Undo, and guarded delete', async () => {
    const tricks = createStarterJavaTricks('2026-12-20').slice(0, 2);
    const props = makeProps(tricks);
    render(<JavaTricksView {...props} />);

    // Enable Recall mode
    fireEvent.click(screen.getByRole('button', { name: /Recall mode/i }));
    expect(screen.queryByText('Returns a collection of all values in a HashMap.')).toBeNull();
    expect(screen.getAllByText('Purpose hidden')).toHaveLength(2);

    // Reveal the second sorted row (map.values() sorts after Arrays.toString(arr))
    fireEvent.click(screen.getAllByRole('button', { name: /^Reveal$/i })[1]);
    expect(screen.getByText('Returns a collection of all values in a HashMap.')).toBeInTheDocument();

    // 1-click rate first trick
    const rateGroup = screen.getByRole('group', { name: 'Rate map.values()' });
    fireEvent.click(within(rateGroup).getByRole('button', { name: 'Solved' }));

    await waitFor(() => {
      expect(props.onRateTrick).toHaveBeenCalledWith('trick-seed-1', {
        rating: 'independent',
        date: TODAY,
      });
    });

    // Undo button appears in override strip
    const undoBtn = await screen.findByRole('button', { name: /Undo/i });
    fireEvent.click(undoBtn);
    await waitFor(() => {
      expect(props.onRestoreTrick).toHaveBeenCalledWith(tricks[0]);
    });

    // Guarded delete
    fireEvent.click(screen.getByRole('button', { name: 'Delete map.values()' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Delete Java trick\?/i)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() => {
      expect(props.onDeleteTrick).toHaveBeenCalledWith('trick-seed-1');
    });
  });
});
