import type { TradePost } from '@drienova/shared';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Button } from '@/components/ui/button';
import { ConfirmProvider, ToastProvider, useConfirm, useToast } from '@/components/ui/feedback';
import { TradeTicket } from '@/features/trades/TradeTicket';

afterEach(cleanup);

const now = new Date('2026-12-16T00:00:00Z');
const trade: TradePost = {
  id: 't1',
  instrument: 'BTCUSDT',
  direction: 'short',
  timeframe: '1D',
  entry_price: '64000.5',
  target_prices: ['62000', '60000'],
  stop_price: '66000',
  rationale: '<img src=x onerror=alert(1)> Lower high under resistance.',
  chart_path: null,
  status: 'open',
  published_at: '2026-12-01T00:00:00Z',
  expires_at: '2026-12-31T00:00:00Z',
  created_at: '2026-12-01T00:00:00Z',
};

describe('TradeTicket', () => {
  it('states direction in words, not only colour, and lists every level', () => {
    render(<TradeTicket trade={trade} now={now} />);
    expect(screen.getByText('Short')).toBeTruthy();
    expect(screen.getByText('Target 1').nextSibling?.textContent).toBe('62000');
    expect(screen.getByText('Target 2').nextSibling?.textContent).toBe('60000');
    expect(screen.getByText('Stop').nextSibling?.textContent).toBe('66000');
    expect(screen.getByText('Reward : risk').nextSibling?.textContent).toBe('1.0 : 1');
  });

  it('renders rationale as plain text (no HTML injection)', () => {
    const { container } = render(<TradeTicket trade={trade} now={now} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeTruthy();
  });

  it('exposes the remaining feed window as an accessible meter', () => {
    render(<TradeTicket trade={trade} now={now} />);
    const meter = screen.getByRole('meter', { name: 'Time left in the member feed' });
    expect(meter.getAttribute('aria-valuenow')).toBe('50');
    expect(screen.getByText('15 days left')).toBeTruthy();
  });

  it('labels illustrative tickets as examples', () => {
    render(<TradeTicket trade={trade} example now={now} />);
    expect(screen.getByText('Example entry')).toBeTruthy();
  });
});

describe('Button', () => {
  it('disables itself and announces busy state while loading', () => {
    render(<Button loading>Pay</Button>);
    const btn = screen.getByRole('button', { name: 'Pay' }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-busy')).toBe('true');
  });
});

describe('Feedback primitives', () => {
  it('shows and dismisses an accessible toast notification', () => {
    function Trigger() {
      const toast = useToast();
      return <button type="button" onClick={() => toast.success('Saved changes', 'Details updated.')}>Trigger toast</button>;
    }
    render(<ToastProvider><Trigger /></ToastProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Trigger toast' }));
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.getByText('Saved changes')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByText('Saved changes')).toBeNull();
  });

  it('resolves ConfirmProvider promises via a custom themed dialog', async () => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
      HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };
    }
    let result: boolean | null = null;
    function Trigger() {
      const confirm = useConfirm();
      return (
        <button type="button" onClick={() => {
          void confirm({
            title: 'Discard unsaved changes?',
            description: 'Closing now will discard edits.',
            confirmLabel: 'Discard changes',
            cancelLabel: 'Keep editing',
          }).then((ok) => { result = ok; });
        }}>Ask confirm</button>
      );
    }
    render(<ConfirmProvider><Trigger /></ConfirmProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Ask confirm' }));
    expect(screen.getByText('Discard unsaved changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await Promise.resolve();
    expect(result).toBe(true);
    expect(screen.queryByText('Discard unsaved changes?')).toBeNull();
  });
});
