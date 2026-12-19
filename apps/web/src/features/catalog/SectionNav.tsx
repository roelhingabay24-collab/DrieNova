import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

export interface NavSection { id: string; label: string }

/**
 * Sticky horizontal section navigation with scroll-spy. It sits under the site header (measured, since the
 * header is taller on phones), highlights the section being read, and keeps that item scrolled into view
 * on narrow screens. Links are plain anchors, so it works without JavaScript too.
 */
export function SectionNav({ sections }: { sections: NavSection[] }) {
  const nav = useRef<HTMLElement>(null);
  const [top, setTop] = useState(56);
  const [active, setActive] = useState<string | null>(null);

  // Stick just below the header and tell the page how far anchored sections must stop from the top.
  useEffect(() => {
    const header = document.getElementById('site-header');
    const el = nav.current;
    if (!header || !el) return;
    const measure = () => {
      const h = header.getBoundingClientRect().height;
      setTop(h);
      el.closest<HTMLElement>('.landing-noir')?.style.setProperty('--landing-offset', `${h + el.getBoundingClientRect().height - 1}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(header);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Scroll-spy: the active section is the last one whose top has passed the bottom of the sticky bars.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = top + (nav.current?.offsetHeight ?? 0) + 24;
      let current: string | null = null;
      for (const s of sections) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top <= line) current = s.id;
      }
      setActive(current);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onScroll);
    return () => { removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); cancelAnimationFrame(frame); };
  }, [sections, top]);

  // On narrow screens, keep the active item visible inside the scrolling strip (without moving the page).
  useEffect(() => {
    const strip = nav.current?.querySelector<HTMLElement>('[data-strip]');
    const item = strip?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (!strip || !item) return;
    const left = item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2;
    strip.scrollTo({ left, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [active]);

  return (
    <nav ref={nav} aria-label="On this page" style={{ top }} className="sticky z-20 border-b border-line bg-bg">
      <div data-strip className="mx-auto flex max-w-6xl snap-x gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6">
        {sections.map((s) => (
          <a key={s.id} href={`#${s.id}`} data-id={s.id} aria-current={active === s.id ? 'true' : undefined}
            className={cn('relative shrink-0 snap-start whitespace-nowrap px-3 py-3.5 text-[13px] transition-colors pointer-coarse:py-4',
              'after:absolute after:inset-x-3 after:bottom-0 after:h-px after:origin-left after:bg-ink after:transition-[scale] after:duration-300',
              active === s.id ? 'text-ink after:scale-x-100' : 'text-muted hover:text-ink after:scale-x-0')}>
            {s.label}
          </a>
        ))}
      </div>
    </nav>
  );
}
