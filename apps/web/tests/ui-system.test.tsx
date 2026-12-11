import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AsyncContent, type AsyncContentProps } from '@/components/ui/async-content';
import { FilterGroup } from '@/components/ui/filter-group';
import { MediaCardLink } from '@/components/ui/media-card-link';
import { EmptyState } from '@/components/ui/misc';

afterEach(cleanup);

const results = (query: AsyncContentProps<string[]>['query'], onRetry?: () => void, retainDataOnError = false) => (
  <AsyncContent query={query} loadingLabel="Loading lessons" errorMessage="Check your connection and try again."
    onRetry={onRetry} retainDataOnError={retainDataOnError}
    empty={(data) => data.length === 0 ? <EmptyState title="No lessons yet" /> : null}>
    {(data) => <ul aria-label="Lessons">{data.map((lesson) => <li key={lesson}>{lesson}</li>)}</ul>}
  </AsyncContent>
);

describe('AsyncContent', () => {
  it('announces loading and renders empty only after receiving data', () => {
    const { rerender } = render(results({ data: undefined, isError: false, isFetching: true }));
    expect(screen.getByRole('status').textContent).toContain('Loading lessons');
    expect(screen.queryByText('No lessons yet')).toBeNull();
    rerender(results({ data: [], isError: false, isFetching: false }));
    expect(screen.getByText('No lessons yet')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('offers a retry on the initial error and announces a pending retry', () => {
    const onRetry = vi.fn();
    const { rerender } = render(results({ data: undefined, isError: true, isFetching: false }, onRetry));
    expect(screen.getByRole('alert').textContent).toContain('Check your connection');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(results({ data: undefined, isError: true, isFetching: true }, onRetry));
    expect(screen.getByRole('button', { name: 'Try again' }).hasAttribute('disabled')).toBe(true);
  });

  it('retains the same rendered results during refresh and after a refresh error', () => {
    const data = ['Reading a candle'];
    const { rerender } = render(results({ data, isError: false, isFetching: false }));
    const lesson = screen.getByRole('listitem');
    rerender(results({ data, isError: false, isFetching: true }));
    expect(screen.getByRole('listitem')).toBe(lesson);
    expect(screen.getByRole('status').textContent).toBe('Refreshing results');
    rerender(results({ data, isError: true, isFetching: false }, undefined, true));
    expect(screen.getByRole('listitem')).toBe(lesson);
    expect(screen.getByRole('status').textContent).toContain('Showing the last loaded results');
  });

  it('hides cached data after an error unless the feature authorizes keeping it', () => {
    const data = ['Private result'];
    const { rerender } = render(results({ data, isError: false, isFetching: false }));
    expect(screen.getByText('Private result')).toBeTruthy();
    rerender(results({ data, isError: true, isFetching: false }));
    expect(screen.queryByText('Private result')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});

it('keeps filter state controlled and exposes the active filter', () => {
  const options = [{ value: 'all', label: 'All videos' }, { value: 'saved', label: 'Saved' }] as const;
  const onChange = vi.fn();
  const { rerender } = render(<FilterGroup label="Video categories" options={options} value="all" onChange={onChange} />);
  expect(screen.getByRole('group', { name: 'Video categories' })).toBeTruthy();
  const saved = screen.getByRole('button', { name: 'Saved' });
  fireEvent.click(saved);
  expect(onChange).toHaveBeenCalledWith('saved');
  expect(saved.getAttribute('aria-pressed')).toBe('false');
  rerender(<FilterGroup label="Video categories" options={options} value="saved" onChange={onChange} />);
  expect(saved.getAttribute('aria-pressed')).toBe('true');
});

it('uses one link for the media card and preserves the supplied heading', () => {
  render(<MemoryRouter><MediaCardLink to="/courses/risk" title="Risk First" headingLevel={2} variant="surface"
    media={<span>Free preview</span>}>Five lessons</MediaCardLink></MemoryRouter>);
  expect(screen.getAllByRole('link')).toHaveLength(1);
  expect(screen.getByRole('link', { name: /Risk First.*Five lessons/ }).getAttribute('href')).toBe('/courses/risk');
  expect(screen.getByRole('heading', { name: 'Risk First', level: 2 })).toBeTruthy();
});
