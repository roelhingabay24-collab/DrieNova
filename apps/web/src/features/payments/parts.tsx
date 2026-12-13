import { formatMinor } from '@drienova/shared';
import { Check, Copy, Landmark, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { db } from '@/lib/supabase';

/** A receiving account the owner configures in Admin → Payments. */
export interface PaymentAccount {
  id: string; kind: 'bank' | 'ewallet'; label: string; account_name: string; account_number: string;
  qr_path: string | null; logo_path: string | null; instructions: string; enabled: boolean; sort_order: number;
}

/** The account details stored with each proof, so old orders keep the details the buyer saw. */
export type AccountSnapshot = Pick<PaymentAccount, 'label' | 'kind' | 'account_name' | 'account_number' | 'qr_path' | 'logo_path'>;

const publicUrl = (path: string | null) => (path ? db().storage.from('public-assets').getPublicUrl(path).data.publicUrl : null);
export const qrUrl = publicUrl;
export const logoUrl = publicUrl;

export const methodSubtitle = (a: Pick<PaymentAccount, 'kind' | 'qr_path'>) =>
  a.kind === 'ewallet' ? (a.qr_path ? 'Scan QR or send to mobile number' : 'Send to mobile number')
    : (a.qr_path ? 'Scan QR or transfer to bank account' : 'Transfer to bank account');

/** The owner's uploaded logo, or a neutral badge with the method's initials. */
export function MethodLogo({ account, size = 'md', src: override }: { account: Pick<PaymentAccount, 'label' | 'kind' | 'logo_path'>; size?: 'sm' | 'md'; src?: string | null }) {
  const src = override !== undefined ? override : logoUrl(account.logo_path);
  const box = size === 'sm' ? 'size-8' : 'size-11';
  if (src) return <img src={src} alt="" width={44} height={44} className={cn(box, 'shrink-0 rounded-lg border border-line bg-white object-contain p-1')} />;
  const Icon = account.kind === 'bank' ? Landmark : Smartphone;
  return (
    <span aria-hidden className={cn(box, 'flex shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent-text')}>
      <Icon className={size === 'sm' ? 'size-4' : 'size-5'} />
    </span>
  );
}

/** Copy button with a visible label and a spoken confirmation. */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  const toast = useToast();
  return (
    <button type="button" aria-label={`Copy ${label}`}
      onClick={() => void navigator.clipboard?.writeText(value).then(() => {
        setDone(true);
        toast.success(`Copied ${label}`);
        setTimeout(() => setDone(false), 1500);
      })}
      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-xs font-medium text-muted transition-colors hover:border-muted/60 hover:text-ink pointer-coarse:h-10">
      {done ? <Check aria-hidden className="size-3.5 text-long" /> : <Copy aria-hidden className="size-3.5" />}
      <span aria-hidden>{done ? 'Copied' : 'Copy'}</span>
      <span role="status" className="sr-only">{done ? `${label} copied` : ''}</span>
    </button>
  );
}

/** Step 2 of checkout: the selected method's QR code and the details to type in manually. */
export function TransferDetails({ account, amountMinor, code, qrSrc, logoSrc }: {
  account: AccountSnapshot & { instructions?: string }; amountMinor: number; code: string;
  /** Admin preview only: local images not uploaded yet. */
  qrSrc?: string | null; logoSrc?: string | null;
}) {
  const qr = qrSrc !== undefined ? qrSrc : qrUrl(account.qr_path);
  // Copy only what members paste into their bank or e-wallet app: the destination number and the reference.
  // The name is shown to confirm the recipient, and the amount is short enough to type.
  const rows: { label: string; value: string; display?: string; strong?: boolean; mono?: boolean; copy?: boolean }[] = [
    { label: 'Account name', value: account.account_name },
    { label: account.kind === 'bank' ? 'Account number' : 'Mobile number', value: account.account_number, mono: true, copy: true },
    { label: 'Amount to pay', value: (amountMinor / 100).toFixed(2), display: formatMinor(amountMinor), strong: true, mono: true },
    { label: 'Reference code', value: code, mono: true, copy: true },
  ];
  return (
    <div className="@container rounded-xl border border-line bg-surface-2/40 p-3 @[30rem]:p-4">
      <div className={cn('grid gap-4', qr && '@[34rem]:grid-cols-[200px_minmax(0,1fr)]')}>
        {qr && (
          <figure className="flex flex-col items-center gap-2 rounded-lg border border-line bg-white p-3">
            <img src={qr} alt={`QR code for paying ${account.label}`} width={176} height={176} className="size-44 object-contain" />
            <figcaption className="flex items-center gap-1.5 text-xs font-medium text-neutral-700">
              <MethodLogo account={account} size="sm" src={logoSrc} /> {account.label}
            </figcaption>
          </figure>
        )}
        <dl className="@container min-w-0 divide-y divide-line self-center rounded-lg border border-line bg-surface">
          {rows.map((r) => (
            <div key={r.label} className="grid min-h-13 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-3 py-2.5 @[28rem]:flex pointer-coarse:min-h-15">
              <dt className="col-start-1 text-xs text-muted @[28rem]:w-32 @[28rem]:shrink-0 @[28rem]:text-sm">{r.label}</dt>
              <dd className={cn('col-start-1 row-start-2 min-w-0 break-words @[28rem]:flex-1', r.mono && 'font-mono tabular', r.strong ? 'text-lg font-semibold text-accent-text' : 'font-medium text-ink')}>
                {r.display ?? r.value}
              </dd>
              {r.copy && <div className="col-start-2 row-span-2 row-start-1 shrink-0"><CopyButton value={r.value} label={r.label.toLowerCase()} /></div>}
            </div>
          ))}
        </dl>
      </div>
      {account.instructions && <p className="mt-3 text-sm text-muted">{account.instructions}</p>}
      <p className="mt-2 text-xs text-muted">Pay the exact amount and write the reference code in the transfer note, so we can match your payment.</p>
    </div>
  );
}
