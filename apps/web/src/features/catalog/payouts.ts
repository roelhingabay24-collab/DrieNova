/**
 * The instructor's own Topstep payouts, oldest first (owner request, 2026-12-22). Each entry is a genuine
 * "Proof of Payout" card in public/media/payouts; `proof` is the public page its QR code opens.
 * Never add a payout without its card and proof id. See docs/legal/payout-card-sources.md.
 */
export interface Payout {
  /** The card's date, ISO. */
  date: string;
  /** Whole US dollars, exactly as printed on the card. */
  usd: number;
  /** The id in the card's QR code address (https://social.topstep.com/payouts/<id>): our record that it is genuine. */
  proof: string;
}

export const PAYOUTS: Payout[] = [
  { date: '2026-11-09', usd: 1185, proof: 'b1351689-c4b9-4dfa-91c5-e0534f88144a' },
  { date: '2026-11-11', usd: 1335, proof: 'c2aaa378-96c1-431c-95d0-d2b12fb69040' },
  { date: '2026-11-12', usd: 885, proof: '048a661f-c963-4c9a-b2e1-7670fb4e8c84' },
  { date: '2026-11-13', usd: 1222, proof: '65db02c3-1d1c-4b57-848f-e8f2c7108c19' },
  { date: '2026-11-13', usd: 2070, proof: 'ae7dde0b-8f82-4e02-93fb-2e33b48af577' },
  { date: '2026-11-18', usd: 1051, proof: 'c53480ab-491e-4790-a3f9-7fe0fcc1afd4' },
  { date: '2026-11-22', usd: 1046, proof: '1cc03810-eb1c-4fff-b17b-c9106fc4eed8' },
  { date: '2026-11-22', usd: 1535, proof: 'ab5b8a0a-408a-47b9-8d3f-a0004c3538f4' },
  { date: '2026-12-04', usd: 1132, proof: '9fecb29e-8a44-4cf3-9220-7235c47d44cf' },
];

/** Index of the largest payout: the figure in the heading and the card with the gold frame. */
export const LARGEST = PAYOUTS.reduce((best, p, i) => (p.usd > PAYOUTS[best]!.usd ? i : best), 0);

export const cardImage = (p: Payout, width: 480 | 960) => `/media/payouts/${p.date}-${p.usd}-${width}.webp`;

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const formatUsd = (dollars: number) => usd.format(dollars);
