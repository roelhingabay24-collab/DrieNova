import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import type { Faq } from './faqs';

/** Native disclosure rows, shared with the landing page. */
export function FaqList({ items }: { items: Faq[] }) {
  return (
    <div className="divide-y divide-line border-y border-line">
      {items.map((f) => (
        <details key={f.q} className="group">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-4 font-medium [&::-webkit-details-marker]:hidden">
            <ArrowRight aria-hidden className="size-4 shrink-0 text-muted transition-transform duration-150 ease-(--ease-out) group-open:rotate-90 motion-reduce:transition-none" />
            {f.q}
          </summary>
          <div className="pb-5 pl-7 text-[15px] leading-relaxed text-muted">
            <p>{f.a}</p>
            {f.link && <Link to={f.link.to} className="mt-2 inline-block font-medium text-accent-text hover:underline">{f.link.label}</Link>}
          </div>
        </details>
      ))}
    </div>
  );
}
