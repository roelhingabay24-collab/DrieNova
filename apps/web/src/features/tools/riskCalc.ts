export type CalcCurrency = 'PHP' | 'USD' | 'USDT';

export interface RiskInput {
  balance: number;
  riskPercent: number;
  entry: number;
  stop: number;
  target?: number | null;
}

export interface RiskOutput {
  direction: 'long' | 'short';
  riskAmount: number;
  stopDistance: number;
  stopDistancePct: number;
  positionUnits: number;
  positionValue: number;
  notionalMultiple: number;
  rewardAmount: number | null;
  rewardRiskRatio: number | null;
  breakevenWinRatePct: number | null;
  targetInvalid: boolean;
}

export type RiskResult =
  | { ok: true; data: RiskOutput }
  | { ok: false; error: string };

/** Pure educational position-size and R-multiple calculation. */
export function calculatePositionRisk(input: RiskInput): RiskResult {
  const { balance, riskPercent, entry, stop, target } = input;
  if (!Number.isFinite(balance) || balance <= 0) {
    return { ok: false, error: 'Enter an account balance greater than 0.' };
  }
  if (!Number.isFinite(riskPercent) || riskPercent <= 0 || riskPercent > 100) {
    return { ok: false, error: 'Risk per trade must be between 0.01% and 100%.' };
  }
  if (!Number.isFinite(entry) || entry <= 0) {
    return { ok: false, error: 'Enter an entry price greater than 0.' };
  }
  if (!Number.isFinite(stop) || stop <= 0) {
    return { ok: false, error: 'Enter a stop-loss price greater than 0.' };
  }
  if (entry === stop) {
    return { ok: false, error: 'Stop-loss price must differ from entry price.' };
  }

  const direction: 'long' | 'short' = entry > stop ? 'long' : 'short';
  const riskAmount = balance * (riskPercent / 100);
  const stopDistance = Math.abs(entry - stop);
  const stopDistancePct = (stopDistance / entry) * 100;
  const positionUnits = riskAmount / stopDistance;
  const positionValue = positionUnits * entry;
  const notionalMultiple = positionValue / balance;

  let rewardAmount: number | null = null;
  let rewardRiskRatio: number | null = null;
  let breakevenWinRatePct: number | null = null;
  let targetInvalid = false;

  if (target !== undefined && target !== null) {
    if (!Number.isFinite(target) || target <= 0) {
      targetInvalid = true;
    } else {
      const rewardDistance = direction === 'long' ? target - entry : entry - target;
      if (rewardDistance <= 0) {
        targetInvalid = true;
      } else {
        rewardAmount = rewardDistance * positionUnits;
        rewardRiskRatio = rewardDistance / stopDistance;
        breakevenWinRatePct = (1 / (1 + rewardRiskRatio)) * 100;
      }
    }
  }

  return {
    ok: true,
    data: {
      direction,
      riskAmount,
      stopDistance,
      stopDistancePct,
      positionUnits,
      positionValue,
      notionalMultiple,
      rewardAmount,
      rewardRiskRatio,
      breakevenWinRatePct,
      targetInvalid,
    },
  };
}

export function formatMoney(amount: number, currency: CalcCurrency): string {
  const formatted = new Intl.NumberFormat('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  if (currency === 'PHP') return `₱${formatted}`;
  if (currency === 'USD') return `$${formatted}`;
  return `${formatted} USDT`;
}

export function formatUnits(units: number): string {
  if (units >= 1000) return new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 }).format(units);
  if (units >= 1) return new Intl.NumberFormat('en-PH', { maximumFractionDigits: 4 }).format(units);
  return new Intl.NumberFormat('en-PH', { maximumFractionDigits: 6 }).format(units);
}
