import type { ComponentProps, ReactNode } from 'react';
import { Link } from 'react-router';

const appearance = {
  compact: {
    // Phones get rows (picture left, words right), so more than one video fits on the screen.
    link: 'group grid grid-cols-[9.5rem_minmax(0,1fr)] items-start gap-3.5 rounded-lg outline-offset-4 sm:block',
    body: 'min-w-0 sm:mt-2.5',
    title: 'line-clamp-2 text-[15px] font-medium sm:text-sm leading-snug group-hover:underline',
  },
  surface: {
    link: 'motion-rise lift group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm shadow-shade/[0.03] hover:border-muted/40 hover:shadow-md',
    body: 'flex flex-1 flex-col p-5',
    title: 'text-lg font-semibold leading-snug tracking-[-0.01em] group-hover:text-accent-text',
  },
} as const;

export interface MediaCardLinkProps extends Pick<ComponentProps<typeof Link>, 'to' | 'style'> {
  title: string;
  media: ReactNode;
  children?: ReactNode;
  variant?: keyof typeof appearance;
  headingLevel?: 2 | 3;
}

/** One link per card. Provide preview media and display-only supporting content. */
export function MediaCardLink({ to, style, title, media, children, variant = 'compact', headingLevel }: MediaCardLinkProps) {
  const Title = headingLevel === 2 ? 'h2' : headingLevel === 3 ? 'h3' : 'p';
  const styles = appearance[variant];
  return (
    <Link to={to} style={style} className={styles.link}>
      {media}
      <div className={styles.body}>
        <Title className={styles.title}>{title}</Title>
        {children}
      </div>
    </Link>
  );
}
