import type { TradePost } from '@drienova/shared';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TradeTicket } from '@/features/trades/TradeTicket';
import { Button } from '@/components/ui/button';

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
