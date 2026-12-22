import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthScreen } from './AuthScreen';

describe('AuthScreen', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('validates password length on signup and submits register/login cleanly', async () => {
    const mockUser = {
      id: 'user-1',
      email: 'alice@example.com',
      displayName: 'Alice',
      createdAt: '2026-12-22T00:00:00.000Z',
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ user: mockUser }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const onAuthenticated = vi.fn();
    render(<AuthScreen onAuthenticated={onAuthenticated} />);

    // Switch to Create account
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    fireEvent.change(screen.getByLabelText(/Display name/i), {
      target: { value: 'Alice' },
    });
    fireEvent.change(screen.getByLabelText(/^Email$/i), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'short' },
    });

    const submitBtn = screen
      .getAllByRole('button', { name: 'Create account' })
      .find((b) => b.getAttribute('type') === 'submit')!;
    fireEvent.click(submitBtn);

    expect(
      await screen.findByText('Password must be at least 8 characters.'),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'securepass123' },
    });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onAuthenticated).toHaveBeenCalledWith(mockUser);
    });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/register',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    );
  });

  it('surfaces server auth error message on bad login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'Invalid email or password.' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    const onAuthenticated = vi.fn();
    render(<AuthScreen onAuthenticated={onAuthenticated} />);

    fireEvent.change(screen.getByLabelText(/^Email$/i), {
      target: { value: 'alice@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'wrongpass' },
    });
    const submitBtn = screen
      .getAllByRole('button', { name: 'Sign in' })
      .find((b) => b.getAttribute('type') === 'submit')!;
    fireEvent.click(submitBtn);

    expect(await screen.findByText('Invalid email or password.')).toBeInTheDocument();
    expect(onAuthenticated).not.toHaveBeenCalled();
  });
});
