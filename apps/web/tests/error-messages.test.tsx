import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ErrorNotice } from '@/components/ui/misc';
import { friendlyError, NOT_SET_UP } from '@/lib/supabase';

afterEach(cleanup);

// Shapes supabase-js returns: plain objects with code and message, not Error instances.
const missingTable = { code: 'PGRST205', details: null, hint: null, message: "Could not find the table 'public.chart_library' in the schema cache" };
const missingColumn = { code: '42703', details: null, hint: null, message: 'column trade_updates.chart_path does not exist' };

describe('friendlyError', () => {
  it('explains a table or column the server does not have yet (migration not applied)', () => {
    expect(friendlyError(missingTable)).toBe(NOT_SET_UP);
    expect(friendlyError(missingColumn)).toBe(NOT_SET_UP);
  });

  it('reads the message of plain error objects instead of "[object Object]"', () => {
    expect(friendlyError({ code: '23505', message: 'duplicate key value violates unique constraint' })).toBe('That already exists. Use a different value.');
    expect(friendlyError({ code: 'P0001', message: 'Pick a plan first.' })).toBe('Pick a plan first.');
  });

  it('keeps existing mappings for Error instances', () => {
    expect(friendlyError(new Error('new row violates row-level security policy'))).toBe('You do not have permission to do that.');
    expect(friendlyError(undefined)).toBe('Something went wrong. Try again.');
  });
});

describe('ErrorNotice', () => {
  it('shows why a page failed when the server is missing its table', () => {
    render(<ErrorNotice error={missingTable} />);
    expect(screen.getByText(NOT_SET_UP)).toBeTruthy();
    expect(screen.queryByText('Something went wrong.')).toBeNull();
  });
});
