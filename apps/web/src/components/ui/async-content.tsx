import type { ReactElement, ReactNode } from 'react';
import { Button } from './button';
import { LoadingBlock, Notice } from './misc';

export interface AsyncContentProps<T> {
  query: { data: T | undefined; isError: boolean; isFetching: boolean };
  loadingLabel: string;
  errorMessage: string;
  onRetry?: () => void;
  retainDataOnError?: boolean;
  empty?: (data: T) => ReactElement | null;
  children: (data: T) => ReactNode;
}

/** Renders the result of an active read. Retains available data during a refresh. */
export function AsyncContent<T>({ query, loadingLabel, errorMessage, onRetry, retainDataOnError = false, empty, children }: AsyncContentProps<T>) {
  const { data, isError, isFetching } = query;
  const retry = onRetry && <Button variant="secondary" loading={isFetching} onClick={onRetry}>Try again</Button>;
  if (isError && (data === undefined || !retainDataOnError)) {
    return <Notice kind="error" title="This could not be loaded" action={retry}>{errorMessage}</Notice>;
  }
  if (data === undefined) return <LoadingBlock label={loadingLabel} />;

  return (
    <>
      {isError && <Notice kind="warn" title="Could not refresh" action={retry} className="mb-4">
        Showing the last loaded results. {errorMessage}
      </Notice>}
      {isFetching && !isError && <span role="status" className="sr-only">Refreshing results</span>}
      {empty?.(data) ?? children(data)}
    </>
  );
}
