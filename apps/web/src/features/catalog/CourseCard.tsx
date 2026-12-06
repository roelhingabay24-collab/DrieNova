import { formatPrice } from '@drienova/shared';
import { PlayCircle } from 'lucide-react';
import { Link } from 'react-router';
import { CourseCover } from '@/components/chart/CourseCover';
import { courseStats, formatRunTime, type CourseCard as CourseCardData } from './queries';

/** A course in a storefront grid: cover, title, what it covers, how long it is, and the price. */
export function CourseCard({ course, index = 0, headingLevel = 3 }: { course: CourseCardData; index?: number; headingLevel?: 2 | 3 }) {
  const stats = courseStats(course.chapters);
  const run = formatRunTime(stats.seconds);
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <Link to={`/courses/${course.slug}`} style={{ ['--i' as string]: index }}
      className="motion-rise lift group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-sm shadow-black/[0.03] hover:border-muted/40 hover:shadow-md">
      <div className="relative aspect-[16/9] overflow-hidden">
        <CourseCover slug={course.slug} className="transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
        {stats.previews > 0 && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-md bg-black/55 px-2 py-1 text-xs font-medium text-white backdrop-blur-sm">
            <PlayCircle aria-hidden className="size-3.5" /> Free preview
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <H className="text-lg font-semibold leading-snug tracking-[-0.01em] group-hover:text-accent-text">{course.title}</H>
        <p className="mt-1.5 line-clamp-2 flex-1 text-sm leading-relaxed text-muted">{course.summary}</p>
        <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-3">
          <p className="text-[13px] text-muted">
            {stats.lessons > 0 ? <>{stats.lessons} {stats.lessons === 1 ? 'lesson' : 'lessons'}{run && <> · {run}</>}</> : 'Video course'}
          </p>
          <p className="text-base font-semibold tabular">{formatPrice(course.price_minor)}</p>
        </div>
      </div>
    </Link>
  );
}
